// ══════════════════════════════════════════════════════════════
// AIコードの安全装置（ai_apply.js より前に読み込む）
//
// 【何ができるか】
//  1. 実行前の「試走」: コードを Web Worker（別スレッド）で数フレーム実行し、
//     制限時間内に戻らなければ worker.terminate() で強制終了する。
//     無限ループはこの時点で見つかり、メインスレッド（アプリ本体）は固まらない。
//  2. 実行中の監視: 1フレームが重すぎる図形・例外を出し続ける図形を自動で無効化する。
//  3. 異常終了からの復旧: 実行直前に印（localStorage）を付け、正常に動いたら外す。
//     印が残ったまま再起動した場合は「AIコード停止モード」で起動する。
//  4. ?noai=1 でAIコードを実行せずに起動できる。
//
// 【できないこと】（docs/KNOWN_ISSUES.md にも記載）
//  試走と本番で挙動が変わるコード（Math.random や時刻で分岐して初めてループに入る等）の
//  無限ループは、試走をすり抜ける可能性がある。その場合は 3. の復旧で次回起動時に止める。
//  メインスレッドで動いている最中のコードを外から止める手段はブラウザにない。
// ══════════════════════════════════════════════════════════════
const AI_GUARD_KEY = 'wamAiRunMarker';
const AI_PROBE_TIMEOUT_MS = 1500;
const AI_FRAME_BUDGET_MS = 250;   // 1フレームがこれを超えたら「重い」と数える
const AI_MAX_STRIKES = 3;

let wamAiPaused = false;          // ユーザーが「AIコードを一時停止」した
let wamAiSafeMode = false;        // 異常終了の疑い／?noai=1 で起動した
let wamAiSafeReason = '';
(function initAiSafeMode() {
  try {
    if (/[?&]noai=1\b/.test(location.search)) { wamAiSafeMode = true; wamAiSafeReason = 'URLで指定'; }
    else if (localStorage.getItem(AI_GUARD_KEY)) {
      wamAiSafeMode = true; wamAiSafeReason = '前回のAIコード実行中に異常終了した可能性';
      localStorage.removeItem(AI_GUARD_KEY);
    }
  } catch (e) { /* localStorage不可なら印は使えない */ }
})();

const _AI_WORKER_SRC = `
self.onmessage = function (ev) {
  var d = ev.data, out = { ok: true };
  try {
    var noop = function () {};
    var api = new Proxy({}, { get: function () { return noop; } });
    var cv = (typeof OffscreenCanvas === 'function') ? new OffscreenCanvas(d.w, d.h) : null;
    var ctx = cv ? cv.getContext('2d') : new Proxy({}, { get: function () { return noop; }, set: function () { return true; } });
    var fn = new Function('ctx', 'canvas', 'width', 'height', 'api', 't', '"use strict";\\n' + d.code);
    for (var i = 0; i < 6; i++) {
      var t0 = performance.now();
      ctx.save(); fn(ctx, cv || {}, d.w, d.h, api, i / 30); ctx.restore();
      var dt = performance.now() - t0;
      if (dt > d.slow) { out = { ok: false, kind: 'slow', message: '1フレームの処理に ' + Math.round(dt) + 'ms かかりました' }; break; }
    }
  } catch (e) { out = { ok: false, kind: 'error', message: String(e && e.message || e) }; }
  self.postMessage(out);
};`;

// 戻り値: Promise<{ok:boolean, kind:'ok'|'hang'|'error'|'slow'|'skipped', message:string}>
function aiProbe(code, w, h) {
  return new Promise(resolve => {
    let worker, url, done = false;
    const finish = r => {
      if (done) return; done = true;
      try { worker && worker.terminate(); } catch (e) {}
      try { url && URL.revokeObjectURL(url); } catch (e) {}
      resolve(r);
    };
    try {
      url = URL.createObjectURL(new Blob([_AI_WORKER_SRC], { type: 'text/javascript' }));
      worker = new Worker(url);
    } catch (e) {
      // Workerが使えない環境では試走できない（制限事項）。実行は止めず、監視側に任せる。
      return finish({ ok: true, kind: 'skipped', message: 'この環境では事前チェックを実行できません' });
    }
    const timer = setTimeout(() => finish({ ok: false, kind: 'hang',
      message: 'コードが ' + (AI_PROBE_TIMEOUT_MS / 1000) + ' 秒以内に終わりませんでした（無限ループの可能性）' }), AI_PROBE_TIMEOUT_MS);
    worker.onmessage = ev => { clearTimeout(timer); finish(ev.data.ok ? { ok: true, kind: 'ok', message: '' } : ev.data); };
    worker.onerror = ev => { clearTimeout(timer); finish({ ok: false, kind: 'error', message: ev.message || '実行エラー' }); };
    worker.postMessage({ code, w: w || 640, h: h || 360, slow: AI_FRAME_BUDGET_MS });
  });
}

// 静的な簡易チェック（試走の補助。これだけでは安全とは見なさない）
function aiStaticWarnings(code) {
  const out = [];
  if (/while\s*\(\s*(true|1)\s*\)|for\s*\(\s*;\s*;\s*\)/.test(code)) out.push('無限ループになりうる記述（while(true) / for(;;)）');
  if (/setInterval\s*\(/.test(code)) out.push('setInterval（毎フレーム実行されるため、タイマーが増え続ける恐れ）');
  if (/new\s+Array\s*\(\s*\d{7,}/.test(code)) out.push('非常に大きな配列の確保');
  return out;
}

function aiMarkRunning() { try { localStorage.setItem(AI_GUARD_KEY, String(Date.now())); } catch (e) {} }
function aiClearRunning() { try { localStorage.removeItem(AI_GUARD_KEY); } catch (e) {} }

// 図形ごとの状態: s._aiState = undefined | 'probing' | 'ok' | 'blocked'
// 保存される印: s.aiDisabled = true（問題のある図形だけを無効にする）
function aiShapeRunnable(s) {
  if (wamAiSafeMode || wamAiPaused || s.aiDisabled) return false;
  if (s._aiState === 'ok') return true;
  if (s._aiState === 'probing' || s._aiState === 'blocked') return false;
  s._aiState = 'probing';
  const w = (typeof cv !== 'undefined' && cv.width) || 640, h = (typeof cv !== 'undefined' && cv.height) || 360;
  aiProbe(s.code || '', w, h).then(r => {
    if (r.ok) {
      s._aiState = 'ok';
      aiMarkRunning();
      // 2回描画しても生きていれば正常とみなして印を外す。固まれば外れず、次回起動で停止モードになる。
      setTimeout(aiClearRunning, 1500);
    } else {
      s._aiState = 'blocked'; s.aiDisabled = true; s._err = r.message;
      if (typeof toast === 'function') toast('ti-alert-triangle', 'AIコード「' + (s.name || 'AIコード') + '」を停止しました: ' + r.message, 'warn');
      if (typeof markDirty === 'function') markDirty();
    }
    if (typeof redraw === 'function') redraw();
  });
  return false;
}

// 実行時間の監視。重すぎる／例外が続く図形を無効化する。
function aiReportFrame(s, ms, threw) {
  if (threw) s._aiErrCount = (s._aiErrCount || 0) + 1;
  if (ms > AI_FRAME_BUDGET_MS) s._aiSlow = (s._aiSlow || 0) + 1; else if (s._aiSlow) s._aiSlow--;
  if ((s._aiSlow || 0) >= AI_MAX_STRIKES || (s._aiErrCount || 0) >= AI_MAX_STRIKES) {
    s.aiDisabled = true; s._aiState = 'blocked';
    if (typeof toast === 'function') toast('ti-alert-triangle', 'AIコード「' + (s.name || 'AIコード') + '」が重い/エラーのため停止しました', 'warn');
    if (typeof markDirty === 'function') markDirty();
  }
}

function aiSetPaused(v) {
  wamAiPaused = !!v;
  if (typeof toast === 'function') toast(v ? 'ti-player-pause' : 'ti-player-play', v ? 'AIコードを一時停止しました' : 'AIコードを再開しました');
  wamAiRenderBanner();
  if (typeof redraw === 'function') redraw();
}
function aiReenableAll() {
  wamAiSafeMode = false; wamAiPaused = false;
  (typeof shapes !== 'undefined' ? shapes : []).forEach(s => { if (s && s.type === 'ai-code') { s.aiDisabled = false; s._aiState = undefined; s._aiErrCount = 0; s._aiSlow = 0; s._err = null; } });
  wamAiRenderBanner();
  if (typeof redraw === 'function') redraw();
}

// 画面上部の帯: 停止中であることと、再開の入口を常に見せる
function wamAiRenderBanner() {
  let el = document.getElementById('wam-ai-banner');
  const on = wamAiSafeMode || wamAiPaused;
  if (!on) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'wam-ai-banner'; document.body.appendChild(el); }
  el.innerHTML = '<span><i class="ti ti-shield-check"></i> AIコードは停止中です'
    + (wamAiSafeMode ? '（' + wamAiSafeReason + '）' : '（一時停止）') + '。作品の他の部分は通常どおり編集できます。</span>'
    + '<button class="mlc-btn" id="wam-ai-resume">AIコードを再開</button>';
  el.querySelector('#wam-ai-resume').onclick = () => aiReenableAll();
}
document.addEventListener('DOMContentLoaded', wamAiRenderBanner);
