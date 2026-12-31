// ══════════════════════════════════════════════════════════════
// AI Framework v2: ai_apply.js
// 生成コードの 危険ワードチェック → プレビュー → 適用 / MOD化 / エディタ送り
//
// 適用は type:'ai-code' のカスタム図形として shapes に追加され、
// 毎フレーム (ctx, canvas, width, height, api, t) 付きで実行される。
// ══════════════════════════════════════════════════════════════

// ── 危険ワード簡易チェック ────────────────────────────────────
const AI_DANGER_WORDS = [
  'fetch', 'XMLHttpRequest', 'localStorage', 'sessionStorage',
  'document.cookie', 'eval(', 'new Function', 'importScripts',
  'import(', 'WebSocket', 'indexedDB', 'navigator.sendBeacon'
];

function aiCheckDangerWords(code) {
  const found = [];
  for (const w of AI_DANGER_WORDS) {
    if (code.includes(w)) found.push(w.replace('(', ''));
  }
  return found;
}

async function aiConfirmDanger(code) {
  const found = aiCheckDangerWords(code);
  if (!found.length) return true;
  return mlcConfirm({
    title: '⚠ 注意が必要なコードです',
    message: '生成コードに次のワードが含まれています:\n\n  ' + found.join(', ') + '\n\n外部通信やデータ保存を行う可能性があります。\n内容を確認済みの場合のみ実行してください。実行しますか？',
    okLabel: '実行する', cancelLabel: 'やめる', danger: true });
}

function aiCompile(code) {
  return new Function('ctx', 'canvas', 'width', 'height', 'api', 't', '"use strict";\n' + code);
}

// ── ai-codeへ渡すapiの「状態を作る」呼び出しを、図形ごとに最初の1回だけに絞る ──
//   ai-codeのdraw()は毎フレーム呼ばれ続ける前提（GSAPのアニメーションで
//   セットアップをループの外に書くのと同じ感覚で、AIも「api.addShapeで
//   1個置いてからctxで動かす」のようなコードを書くことがある）。
//   ガード無しで毎フレーム api.addShape() 等を素通しすると、呼ぶたびに
//   図形が増え続けてタブがフリーズする（実際にヘッドレスブラウザで
//   1秒あたり数百個ペースで増殖することを確認した）。
//   図形1個につき最初の1回だけ本物のapiを渡し、以降は同じ形の
//   「何もしないapi」に差し替えることで、意図した「最初の1回」の
//   セットアップは動かしつつ暴走だけを防ぐ。
const AI_ONE_SHOT_API_METHODS = [
  'addShape', 'addObject', 'createLayer', 'removeObject', 'updateObject',
  'registerShapeType', 'registerBrush', 'registerTool', 'registerUI',
  'registerFileMenuItem', 'registerTriggerBlock', 'registerActionBlock', 'registerMod'
];

function _aiGatedApiFor(shape, api) {
  if (!api) return api;
  if (!shape._apiFired) {
    shape._apiFired = true;
    return api;
  }
  if (!shape._apiNoop) {
    const noop = Object.create(api);
    AI_ONE_SHOT_API_METHODS.forEach(m => {
      if (typeof api[m] === 'function') noop[m] = () => undefined;
    });
    shape._apiNoop = noop;
  }
  return shape._apiNoop;
}

// ── ai-code カスタム図形の登録 ────────────────────────────────
(function registerAiCodeShape() {
  const api = window.AnimationApp;
  if (!api || typeof api.registerShapeType !== 'function') {
    console.warn('[AI] AnimationApp が見つかりません（読み込み順を確認）');
    return;
  }
  api.registerShapeType('ai-code', {
    draw(ctx2, s) {
      if (s.hidden || !aiShapeRunnable(s)) return;
      if (!s._fn) {
        try { s._fn = aiCompile(s.code || ''); }
        catch (e) { s._fn = null; s._err = e.message; return; }
      }
      ctx2.save();
      try {
        ctx2.translate(s.x || 0, s.y || 0);
        ctx2.globalAlpha = (s.opa == null ? 100 : s.opa) / 100;
        // タイムライン(animT)は廃止したので、ページ表示からの経過秒数で動かす
        const t = (typeof mpElapsedSeconds === 'function') ? mpElapsedSeconds() : 0;
        const t0 = performance.now();
        s._fn(ctx2, cv, cv.width, cv.height, _aiGatedApiFor(s, window.AnimationApp), t);
        aiReportFrame(s, performance.now() - t0, false);
      } catch (e) {
        aiReportFrame(s, 0, true);
        if (!s._err) {
          s._err = e.message;
          console.error('[AI code error]', e);
          toast('ti-alert-triangle', 'AIコード実行エラー: ' + e.message);
        }
        s._fn = null;
      }
      ctx2.restore();
    },
    getBounds(s) {
      return {
        x: s.x || 0, y: s.y || 0,
        w: s.w || (typeof cv !== 'undefined' ? cv.width : 300),
        h: s.h || (typeof cv !== 'undefined' ? cv.height : 300)
      };
    }
  });
})();

// ── ai-code の継続的な再描画 ──────────────────────────────────
//   デザインタブは編集操作をきっかけに redraw() する「イベント駆動」で、
//   タイムライン廃止に伴い常時のアニメーションループを持たない。
//   ai-codeは t（経過秒数）を使って動く前提（AIのシステムプロンプトでも
//   そう案内している）なので、これが無いと生成した動きが完全に静止して
//   見えてしまう。
//
//   ai-code図形が追加された瞬間だけでなく、.mlc読み込みや⌘Z/⌘⇧Zで
//   後から現れることもあるため、個別のタイミングを狙って起こすのではなく、
//   ずっと動かしておいて毎フレーム「今どうか」を見るだけにする
//   （無い間の判定はshapes配列を舐めるだけなので、ほぼ無視できるコスト）。
function _aiAnimTick() {
  const hasAnimated = Array.isArray(shapes) && shapes.some(s => s && s.type === 'ai-code' && !s.hidden);
  if (hasAnimated) {
    const workspace = document.getElementById('workspace');
    // デザインタブを表示している間だけ描き直す（他のタブでの無駄な再描画を避ける）
    if (workspace && workspace.style.display !== 'none' && typeof redraw === 'function') {
      redraw();
    }
  }
  requestAnimationFrame(_aiAnimTick);
}
requestAnimationFrame(_aiAnimTick);

// ── ai-code をキャンバスタブ（DOM/CSSミラー）でも動かす ─────────
//   ミラーはCSS/SVGだけで組み立てているが、ai-codeは任意のCanvas 2D
//   描画コードなのでSVGへ変換できない。dom-mirror.js側で図形ごとに
//   専用の<canvas class="mlc-ai-canvas">を差し込んであるので、ここから
//   継続的に描き直す（書き出したページ側は site_export.js が同じ仕組みを
//   自己完結した形で埋め込む）。
function _aiRunOnMirrorCanvas(canvasEl, s, api, t) {
  if (!aiShapeRunnable(s)) return;
  if (!s._fn) {
    try { s._fn = aiCompile(s.code || ''); }
    catch (e) { s._fn = null; return; }
  }
  const ctx2 = canvasEl.getContext('2d');
  ctx2.save();
  try {
    const t0 = performance.now();
    s._fn(ctx2, canvasEl, canvasEl.width, canvasEl.height, _aiGatedApiFor(s, api), t);
    aiReportFrame(s, performance.now() - t0, false);
  } catch (e) {
    aiReportFrame(s, 0, true);
    s._fn = null;
  }
  ctx2.restore();
}

function _aiMirrorTick() {
  if (typeof isInteractionPreviewActive === 'function' && isInteractionPreviewActive()) {
    const canvases = document.querySelectorAll('#mlc-stage .mlc-ai-canvas');
    if (canvases.length && Array.isArray(shapes)) {
      const t = (typeof mpElapsedSeconds === 'function') ? mpElapsedSeconds() : 0;
      const api = window.AnimationApp;
      canvases.forEach(canvasEl => {
        const id = canvasEl.dataset.aiShapeId;
        const s = shapes.find(sh => sh && !sh.hidden && safeCssIdent(sh.id || '') === id);
        if (s) _aiRunOnMirrorCanvas(canvasEl, s, api, t);
      });
    }
  }
  requestAnimationFrame(_aiMirrorTick);
}
requestAnimationFrame(_aiMirrorTick);

// ── プレビュー（コード編集可能） ──────────────────────────────
let _aiPreviewRAF = null;

async function aiPreviewCode(code) {
  if (!await aiConfirmDanger(code)) return;
  aiClosePreview();

  const w = (typeof cv !== 'undefined' && cv.width) ? cv.width : 640;
  const h = (typeof cv !== 'undefined' && cv.height) ? cv.height : 400;

  const overlay = document.createElement('div');
  overlay.id = 'ai-preview-overlay';
  overlay.innerHTML = `
    <div id="ai-preview-box">
      <div id="ai-preview-head">
        <span><i class="ti ti-eye"></i> AIコード プレビュー</span>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="ai-btn" id="ai-preview-edit"><i class="ti ti-edit"></i> 編集</button>
          <button class="ai-btn" id="ai-preview-restart"><i class="ti ti-refresh"></i> 再生</button>
          <button id="ai-preview-close" title="閉じる"><i class="ti ti-x"></i></button>
        </div>
      </div>
      <div id="ai-preview-body">
        <canvas id="ai-preview-cv" width="${w}" height="${h}"></canvas>
        <textarea id="ai-preview-editor" spellcheck="false" style="display:none"></textarea>
      </div>
      <div id="ai-preview-err"></div>
      <div id="ai-preview-foot">
        <button class="ai-btn danger" id="ai-preview-discard"><i class="ti ti-x"></i> 破棄</button>
        <button class="ai-btn accent" id="ai-preview-apply"><i class="ti ti-check"></i> 適用</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
  const _escClose = e => { if (e.key === 'Escape') { document.removeEventListener('keydown', _escClose, true); aiClosePreview(); } };
  document.addEventListener('keydown', _escClose, true);

  const pcv = overlay.querySelector('#ai-preview-cv');
  const pctx = pcv.getContext('2d');
  const errEl = overlay.querySelector('#ai-preview-err');
  const editor = overlay.querySelector('#ai-preview-editor');
  editor.value = code;

  let currentCode = code;
  let fn = null;
  const bg = (typeof canvasBg !== 'undefined') ? canvasBg : '#111111';
  let start = performance.now();

  let probeSeq = 0;
  function recompile() {
    fn = null;
    try { aiCompile(currentCode); } catch (e) { errEl.textContent = '構文エラー: ' + e.message; return; }
    // 別スレッドで試走してから、問題がなければ本番のプレビューを動かす（無限ループでも画面が固まらない）
    const seq = ++probeSeq;
    errEl.textContent = '安全確認中…';
    aiProbe(currentCode, pcv.width, pcv.height).then(r => {
      if (seq !== probeSeq) return;
      if (!r.ok) { errEl.textContent = '⚠ 実行を見送りました: ' + r.message; return; }
      try { fn = aiCompile(currentCode); errEl.textContent = ''; start = performance.now(); }
      catch (e) { errEl.textContent = '構文エラー: ' + e.message; }
    });
  }
  recompile();

  function frame() {
    pctx.setTransform(1, 0, 0, 1, 0, 0);
    pctx.fillStyle = bg;
    pctx.fillRect(0, 0, pcv.width, pcv.height);
    if (fn) {
      pctx.save();
      try {
        const t = (performance.now() - start) / 1000;
        fn(pctx, pcv, pcv.width, pcv.height, window.AnimationApp, t);
      } catch (e) {
        errEl.textContent = '実行時エラー: ' + e.message;
        fn = null;
      }
      pctx.restore();
    }
    _aiPreviewRAF = requestAnimationFrame(frame);
  }
  frame();

  overlay.querySelector('#ai-preview-edit').onclick = () => {
    const editing = editor.style.display !== 'none';
    if (editing) {
      currentCode = editor.value;
      editor.style.display = 'none';
      pcv.style.display = 'block';
      recompile();
    } else {
      editor.style.display = 'block';
      pcv.style.display = 'none';
    }
  };
  overlay.querySelector('#ai-preview-restart').onclick = () => {
    if (editor.style.display !== 'none') currentCode = editor.value;
    recompile();
  };
  overlay.querySelector('#ai-preview-close').onclick = aiClosePreview;
  overlay.querySelector('#ai-preview-discard').onclick = aiClosePreview;
  overlay.querySelector('#ai-preview-apply').onclick = () => {
    if (editor.style.display !== 'none') currentCode = editor.value;
    aiClosePreview();
    aiApplyCode(currentCode, { skipConfirm: true });
  };
  overlay.addEventListener('click', e => { if (e.target === overlay) aiClosePreview(); });
}

function aiClosePreview() {
  if (_aiPreviewRAF) { cancelAnimationFrame(_aiPreviewRAF); _aiPreviewRAF = null; }
  const el = document.getElementById('ai-preview-overlay');
  if (el) el.remove();
}

// ── 適用 ─────────────────────────────────────────────────────
async function aiApplyCode(code, opts) {
  opts = opts || {};
  if (!opts.skipConfirm && !await aiConfirmDanger(code)) return;
  if (wamAiSafeMode) { toast('ti-shield-check', 'AIコード停止モード中のため適用できません。帯の「AIコードを再開」を押してください', 'warn'); return; }
  // 実行前の自動バックアップ（直前の状態へ ⌘Z で戻せるほか、復旧用に控えも残す）
  try { if (typeof mpDoAutosave === 'function') mpDoAutosave(); } catch (e) {}
  const warns = aiStaticWarnings(code);
  setStatus('AIコードを安全確認中…');
  const probe = await aiProbe(code, (typeof cv !== 'undefined' && cv.width) || 640, (typeof cv !== 'undefined' && cv.height) || 360);
  if (!probe.ok) {
    const go = await mlcConfirm({ title: 'このAIコードは適用しない方がよさそうです',
      message: '事前チェックで問題が見つかりました:\n\n' + probe.message + (warns.length ? '\n\n注意: ' + warns.join(' / ') : '') + '\n\n適用しても、問題が続く場合は自動で停止されます。それでも適用しますか？',
      okLabel: '適用する', cancelLabel: 'やめる', danger: true });
    if (!go) {
      setStatus('AIコードの適用を中止しました');
      if (typeof aiLogFixOffer === 'function') aiLogFixOffer('AIコードの事前チェックで問題が見つかりました', [probe.message]);
      return;
    }
  } else if (warns.length) {
    const go = await mlcConfirm({ title: '注意が必要な記述があります', message: warns.join('\n') + '\n\n事前チェックは通りましたが、適用しますか？', okLabel: '適用する', cancelLabel: 'やめる' });
    if (!go) return;
  }

  const api = window.AnimationApp;
  const usesApi = /\bapi\s*\.\s*(addShape|addObject|createLayer|setSelectedPatch|removeObject|updateObject|registerShapeType|registerBrush|registerTool|registerUI)\b/.test(code);
  const usesCtx = /\bctx\s*\./.test(code);

  if (usesApi && !usesCtx) {
    try {
      const fn = aiCompile(code);
      fn(ctx, cv, cv.width, cv.height, api, 0);
      redraw();
      _aiWriteEditorFile(code, 'ai-run-' + Date.now().toString(36) + '.js');
      toast('ti-sparkles', 'AIコードを実行しました');
      setStatus('AIコード実行');
    } catch (e) {
      toast('ti-alert-triangle', '実行エラー: ' + e.message);
      if (typeof aiLogFixOffer === 'function') aiLogFixOffer('AIコードの実行でエラーが出ました', ['実行エラー: ' + e.message]);
    }
    return;
  }

  try { aiCompile(code); }
  catch (e) {
    toast('ti-alert-triangle', '構文エラー: ' + e.message);
    if (typeof aiLogFixOffer === 'function') aiLogFixOffer('AIコードに構文エラーがあります', ['JavaScriptの構文エラー: ' + e.message]);
    return;
  }

  saveState();
  const shape = {
    type: 'ai-code', name: 'AIコード', code,
    x: 0, y: 0, w: cv.width, h: cv.height,
    color, sw, opa: 100, dash: '0', fill: false,
    keyframes: [], hidden: false,
    layerId: getDrawableActiveLayerId()
  };
  shapes.push(shape);
  if (typeof ensureShapeIds === 'function') ensureShapeIds();
  selected = shape;
  syncAll();
  // 適用した内容をテキストエディタのファイル一覧にも自動で反映する。
  // 「エディタへ」を別途押さなくても、あとから何を適用したか確認できるように。
  _aiWriteEditorFile(code, 'ai-code-' + (shape.id || Date.now().toString(36)) + '.js');
  toast('ti-sparkles', 'AIコードをレイヤーに追加しました');
  setStatus('AIコード適用');
}

// ── テキストエディタのファイル一覧へ書き込む（タブ移動なし） ────
//   aiApplyCode() からの自動反映と、aiSendToEditor() の明示的な
//   「エディタへ」ボタンの両方がこれを使う。
function _aiWriteEditorFile(code, suggestedName) {
  if (typeof window.__jeUserFiles === 'undefined') return null;
  let name = suggestedName || ('ai-' + Date.now().toString(36) + '.js');
  if (window.__jeUserFiles[name] !== undefined && typeof uniqueJeFileName === 'function') {
    name = uniqueJeFileName(name);
  }
  window.__jeUserFiles[name] = code;
  if (typeof persistJeUserFiles === 'function') persistJeUserFiles();
  if (typeof renderJeFiles === 'function') renderJeFiles();
  return name;
}

// ── JSエディタへコードを送る（明示的なボタン。タブを開いて表示する） ──
function aiSendToEditor(code, suggestedName) {
  const name = _aiWriteEditorFile(code, suggestedName);
  if (!name) {
    toast('ti-alert-triangle', 'エディタが初期化されていません。テキストエディタタブを一度開いてください');
    return;
  }
  // エディタタブへ切替
  document.getElementById('tab-editor')?.click();
  setTimeout(() => {
    if (typeof openCustomFile === 'function') openCustomFile(name);
  }, 120);
  toast('ti-check', `エディタに ${name} を追加しました`);
}

// ── AI生成コードをMODとしてインストール ───────────────────────
//   隔離できるコード（画面・通信に触れず、隔離で使えるAPIだけ）は、サンドボックスで・使う権限だけで入れる。
//   隔離できないコードは、理由を見せたうえで、AIに隔離できる形へ書き直してもらうか、従来どおり（全権限）で入れるかを選ぶ。
async function aiInstallAsMod(code) {
  // registerMod の id を推測
  let guessId = '';
  const m = code.match(/registerMod\s*\(\s*\{[\s\S]*?id\s*:\s*["']([a-zA-Z0-9_]+)["']/);
  if (m) guessId = m[1].toLowerCase();

  let modId = await mlcPrompt({ title: 'MODとして保存', message: 'MODのID（英小文字・数字・_のみ）', value: guessId || 'ai_mod', okLabel: '次へ' });
  if (!modId) return;
  modId = modId.trim().toLowerCase();
  if (!/^[a-z0-9_]{1,40}$/.test(modId)) {
    toast('ti-alert-triangle', 'IDは英小文字・数字・アンダースコアのみ使用できます');
    return;
  }

  // registerMod呼び出しが無ければ雛形で包む
  let mainJs = code;
  if (!/registerMod\s*\(/.test(mainJs)) {
    mainJs =
      `const api = window.AnimationApp;\n` +
      `api.registerMod({ id: "${modId}", name: "${modId}", version: "1.0.0", description: "AI生成MOD" });\n\n` +
      mainJs;
  }

  const an = aiAnalyzeMod(mainJs);
  const e = mlcEscapeHtml;
  const labels = (window.mlcModGuard && mlcModGuard.PERM_LABELS) || {};
  let mode;
  if (an.sandboxable) {
    const permHtml = an.perms.length ? an.perms.map(p => '・' + e(labels[p] || p)).join('<br>') : '・（特別な権限は要りません）';
    const warnHtml = an.awaitWarnings.length
      ? '<div style="margin-top:8px;color:#e8b04a">⚠ 隔離したMODでは、APIの戻り値は Promise です。await が足りない可能性があります:<br>' + an.awaitWarnings.map(w => '・' + e(w)).join('<br>') + '</div>' : '';
    const buttons = [{ label: 'やめる', value: null, cancel: true }];
    if (an.awaitWarnings.length) buttons.push({ label: 'AIに直してもらう', value: 'fix' });
    buttons.push({ label: '隔離して入れる', value: 'sandbox', kind: 'primary' });
    mode = await mlcDialog({
      title: 'MOD「' + modId + '」を隔離して入れます',
      html: '<div>このMODは、本体の画面・通信・変数から切り離された場所で動きます。使えるのは、次の権限だけです。</div>'
        + '<div class="mod-meta" style="margin-top:8px">' + permHtml + '</div>' + warnHtml
        + '<div class="mod-meta" style="margin-top:8px">権限はあとから MOD一覧の「権限」で外せます。</div>',
      buttons
    });
    if (mode === 'fix') {
      aiAskFix(an.awaitWarnings.map(w => 'await が足りない可能性: ' + w), 'MODを隔離して入れようとしました。');
      return;
    }
  } else {
    mode = await mlcDialog({
      title: 'このコードは隔離して入れられません',
      html: '<div>次の理由で、隔離（サンドボックス）では動かせません:</div>'
        + '<div class="mod-meta" style="margin-top:8px">' + an.reasons.map(r => '・' + e(r)).join('<br>') + '</div>'
        + '<div style="margin-top:8px">「AIに隔離できる形へ書き直してもらう」と、画面への追加などが要らない場合は、安全な形に直してくれます。'
        + '「隔離せず入れる」は、本体の全機能を使える従来のMODとして入れます（内容を確認したコードだけにしてください）。</div>',
      buttons: [
        { label: 'やめる', value: null, cancel: true },
        { label: '隔離せず入れる', value: 'legacy', kind: 'danger' },
        { label: 'AIに隔離できる形へ書き直してもらう', value: 'fix', kind: 'primary' }
      ]
    });
    if (mode === 'fix') {
      aiAskFix(an.reasons.map(r => '隔離MODにできない理由: ' + r),
        'このMODを、隔離MOD（サンドボックス）として動く形に書き直してください。画面への追加やブロックの登録など、隔離では実現できない機能が必要な場合は、書き直せない理由を答えてください。');
      return;
    }
    if (mode === 'legacy' && !await aiConfirmDanger(code)) return;
  }
  if (!mode) return;

  const base = { mod_id: modId, name: modId, description: 'AIが生成したMOD', main_js: mainJs };
  if (mode === 'sandbox') { base.isolation = 'sandbox'; base.permissions = an.perms; }

  let res;
  try {
    res = await AIClient.installMod({ ...base, overwrite: false });
  } catch (err) {
    if (!err.exists) { toast('ti-alert-triangle', err.message); return; }
    if (!await mlcConfirm({ title: 'MODの上書き', message: `MOD「${modId}」は既に存在します。上書きしますか？`, okLabel: '上書き', danger: true })) return;
    try { res = await AIClient.installMod({ ...base, overwrite: true }); }
    catch (e2) { toast('ti-alert-triangle', e2.message); return; }
  }
  toast('ti-check', `MOD「${res.name}」を${mode === 'sandbox' ? '隔離して' : ''}インストールしました`);
  setStatus('AI MODインストール完了: ' + res.id + (mode === 'sandbox' ? '（隔離）' : ''));

  // 入れた直後のエラーを集めて、AIに直してもらえるようにする
  const problems = await aiWatchMod(res.id);
  if (problems.length && typeof aiLogFixOffer === 'function') aiLogFixOffer('MOD「' + res.id + '」の実行中にエラーが出ました', problems);
}

window.aiPreviewCode = aiPreviewCode;
window.aiApplyCode = aiApplyCode;
window.aiCheckDangerWords = aiCheckDangerWords;
window.aiSendToEditor = aiSendToEditor;
window.aiInstallAsMod = aiInstallAsMod;
