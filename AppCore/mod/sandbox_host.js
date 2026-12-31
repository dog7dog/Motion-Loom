// ══════════════════════════════════════════════════════════════
// サンドボックスMOD（本物の隔離）
//
//   mod.json に "isolation": "sandbox" と "permissions": [...] を書いたMODは、本体のページとは別の場所で動きます。
//
//     本体のページ ──(postMessage)── 隔離したiframe（sandbox="allow-scripts"・通信を禁止するCSP）
//                                      └─ Worker … MODのコードはここで動く
//
//   ・MODのコードは Worker の中で動くので、window / document（本体の画面）にも、localStorage にも、
//     本体の変数にも触れません（iframe は origin が「null」の隔離状態で、親のDOMにも届きません）。
//   ・iframe に付けた CSP（default-src 'none'）により、fetch / XMLHttpRequest / WebSocket / importScripts などの
//     通信は、ブラウザが止めます。eval と new Function も使えません。
//   ・MODができるのは、本体が許可した MOD API の呼び出し（postMessage の依頼）だけです。依頼は、許可リストの確認と
//     権限（permissions）の確認を通ります。結果は複製して返すので、MODが本物のオブジェクトを握ることはありません。
//   ・無限ループなどで応答が止まっても、Worker だけが固まります。5秒応答がなければ、本体が Worker ごと止めます。
//
//   できないこと: 画面への描画（registerUI / registerTool / registerShapeType など）・ブロックの追加・外部ライブラリ・
//   アセットや style の同梱。API の戻り値は、すべて Promise になります。
//   ※ WebRTC など、CSPでは止められない通信手段がブラウザにはあります。安全の度合いは大きく上がりますが、
//     「絶対に安全」ではありません（信頼できないMODは入れないのが基本です）。
// ══════════════════════════════════════════════════════════════
(function () {
  const TOP_OK = new Set(['registerMod', 'toast', 'setStatus', 'redraw', 'getBounds', 'getCenter', 'getSelected', 'getLayers', 'getObjectsByLayer', 'getObjectsByEngine',
    'getSceneSnapshot', 'isLayerVisible', 'isLayerLocked', 'addShape', 'addObject', 'removeObject', 'updateObject', 'setSelectedPatch', 'createLayer',
    'on', 'once', 'registerFileMenuItem', 'getModInfo']);
  const NS_OK = new Set(['physics', 'data', 'settings', 'dialog', 'scene']);
  const UNSUB = new Set(['on', 'once', 'physics.on', 'settings.onChange']);   // 解除する関数を返すもの
  const LIMITS = { perSecond: 3000, maxJson: 1000000, hungMs: 5000, callbacks: 500 };
  const SANDBOXES = new Map();

  // ── Worker の中で動く窓口（文字列）──────────────────────────
  const WORKER_STUB = `(function () {
  'use strict';
  var META = __META__, cbs = Object.create(null), nextCb = 1, pend = Object.create(null), nextId = 1;
  var UNSUB = { 'on': 1, 'once': 1, 'physics.on': 1, 'settings.onChange': 1 };
  var post = function (m) { self.postMessage(m); };
  function enc(v, d) {
    if (typeof v === 'function') { var id = nextCb++; cbs[id] = v; return { __cb: id }; }
    if (!v || typeof v !== 'object' || d > 6) return v;
    if (Array.isArray(v)) return v.map(function (x) { return enc(x, d + 1); });
    var o = {}; Object.keys(v).forEach(function (k) { o[k] = enc(v[k], d + 1); }); return o;
  }
  function call(path, args) {
    var cb = 0;
    var p = new Promise(function (resolve, reject) {
      var id = nextId++; pend[id] = { resolve: resolve, reject: reject };
      var wire = args.map(function (a) { var e = enc(a, 0); if (e && e.__cb && !cb) cb = e.__cb; return e; });
      post({ t: 'call', id: id, path: path, args: wire, cb: UNSUB[path] ? cb : 0 });
    });
    p.cb = cb; return p;
  }
  function node(prefix) {
    return new Proxy(function () {}, {
      get: function (_, k) {
        if (typeof k !== 'string' || k === 'then') return undefined;
        if (!prefix && Object.prototype.hasOwnProperty.call(META.consts, k)) return META.consts[k];
        if (!prefix && k === 'log') return LOG;
        return node(prefix ? prefix + '.' + k : k);
      },
      apply: function (_, th, args) {
        var p = prefix, r = call(p, args);
        if (UNSUB[p]) {   // 解除する関数は、すぐに受け取れるようにする
          var cbId = r.cb;
          r.catch(function () {});
          return function () { post({ t: 'unsub', id: cbId }); delete cbs[cbId]; };
        }
        return r;
      }
    });
  }
  var LOG = {}; ['debug', 'info', 'warn', 'error'].forEach(function (lv) {
    LOG[lv] = function () { var a = Array.prototype.slice.call(arguments).map(function (x) { if (typeof x === 'string') return x; try { return JSON.stringify(x); } catch (e) { return String(x); } }); post({ t: 'log', level: lv, msg: a.join(' ') }); };
  });
  self.addEventListener('message', function (e) {
    var m = e.data; if (!m || typeof m !== 'object') return;
    if (m.t === 'ret') { var p = pend[m.id]; if (!p) return; delete pend[m.id]; if (m.ok) p.resolve(m.value); else { var er = new Error(m.error && m.error.message || 'error'); er.name = m.error && m.error.name || 'Error'; p.reject(er); } }
    else if (m.t === 'cb') { var f = cbs[m.id]; if (f) { try { var r = f.apply(null, m.args || []); if (r && typeof r.then === 'function') r.then(undefined, function (er) { post({ t: 'err', where: 'callback', message: String(er && er.message || er) }); }); } catch (er) { post({ t: 'err', where: 'callback', message: String(er && er.message || er) }); } } }
  });
  setInterval(function () { post({ t: 'hb' }); }, 1000);
  self.AnimationApp = node('');
  self.window = self;   // window.AnimationApp と書いたコードも動くように（画面のwindowではなく、この隔離された場所自身）
  self.addEventListener('error', function (e) { post({ t: 'err', where: 'main', message: String(e.message) }); });
  self.addEventListener('unhandledrejection', function (e) { post({ t: 'err', where: 'promise', message: String(e.reason && e.reason.message || e.reason) }); });
})();
`;

  // ── iframe の中で動く中継役（MODのコードは入らない。信頼できる固定のコード）──
  const BRIDGE = `(function () {
  var worker = null, lastHb = 0, lastCheck = performance.now(), HUNG = __HUNG__;
  window.addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var m = e.data;
    if (m && m.t === 'init' && !worker) {
      worker = new Worker(URL.createObjectURL(new Blob([m.script], { type: 'text/javascript' })));
      worker.onmessage = function (ev) { var d = ev.data; if (d && d.t === 'hb') { lastHb = performance.now(); return; } parent.postMessage({ from: 'w', m: d }, '*'); };
      worker.onerror = function (ev) { parent.postMessage({ from: 'b', t: 'error', message: String(ev.message || 'エラー') }, '*'); if (ev.preventDefault) ev.preventDefault(); };
      lastHb = performance.now();
    } else if (worker) worker.postMessage(m);
  });
  setInterval(function () {
    var now = performance.now(), gap = now - lastCheck; lastCheck = now;
    if (gap > 2500) { lastHb = now; return; }   // タブが裏に回ってタイマーが遅れたときは、数え直す
    if (worker && now - lastHb > HUNG) { worker.terminate(); worker = null; parent.postMessage({ from: 'b', t: 'hung' }, '*'); }
  }, 1000);
  parent.postMessage({ from: 'b', t: 'ready' }, '*');
})();`;

  const plain = v => {
    if (v === undefined) return undefined;
    const s = JSON.stringify(v, (k, x) => (typeof Node !== 'undefined' && x instanceof Node ? undefined : x));
    if (s === undefined) return undefined;
    if (s.length > LIMITS.maxJson) throw new RangeError('値が大きすぎます（上限 1MB）');
    return JSON.parse(s);
  };
  const clean = (v, d) => {          // 受け取った引数から、危険なキーを落とす
    if (!v || typeof v !== 'object' || d > 8) return v;
    if (Array.isArray(v)) return v.map(x => clean(x, d + 1));
    const o = {}; Object.keys(v).forEach(k => { if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') o[k] = clean(v[k], d + 1); }); return o;
  };
  const log = (modId, lv, msg) => { if (window.AnimationApp && AnimationApp._modLog) AnimationApp._modLog(modId, lv, msg); };

  function start(manifest, source) {
    const modId = manifest.id;
    stop(modId);
    const guard = window.mlcModGuard, api = guard.scopedApi(modId);
    const st = { modId, iframe: null, unsub: Object.create(null), cbFns: Object.create(null), n: 0, t0: Date.now(), stopped: false };
    SANDBOXES.set(modId, st);

    const post = m => { if (!st.stopped && st.iframe && st.iframe.contentWindow) st.iframe.contentWindow.postMessage(m, '*'); };
    const revive = (v, d) => {
      if (!v || typeof v !== 'object' || d > 8) return v;
      if (Array.isArray(v)) return v.map(x => revive(x, d + 1));
      const keys = Object.keys(v);
      if (keys.length === 1 && keys[0] === '__cb' && Number.isInteger(v.__cb)) {
        const id = v.__cb;
        if (!st.cbFns[id]) {
          if (Object.keys(st.cbFns).length >= LIMITS.callbacks) throw new RangeError('登録できるコールバックが多すぎます');
          st.cbFns[id] = (...a) => { try { post({ t: 'cb', id, args: a.map(x => plain(x)) }); } catch (e) { log(modId, 'warn', 'コールバックの値を渡せませんでした: ' + e.message); } };
        }
        return st.cbFns[id];
      }
      const o = {}; keys.forEach(k => { if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') o[k] = revive(v[k], d + 1); }); return o;
    };
    const fail = (reason) => { guard.suspend(modId, reason); };

    async function onCall(m) {
      const reply = (ok, value, error) => post({ t: 'ret', id: m.id, ok, value, error });
      try {
        const path = String(m.path || '');
        if (!/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)?$/.test(path)) throw new TypeError('APIの名前が正しくありません');
        const [a, b] = path.split('.');
        let owner, fn;
        if (!b) { if (!TOP_OK.has(a)) throw unsupported(path); owner = api; fn = api[a]; }
        else { if (!NS_OK.has(a)) throw unsupported(path); owner = api[a]; fn = owner && owner[b]; }
        if (typeof fn !== 'function' || b === '_bind') throw unsupported(path);
        if (path === 'registerMod') return reply(true, true);
        let args = (Array.isArray(m.args) ? m.args : []).map(x => revive(clean(x, 0), 0));
        if (path === 'registerFileMenuItem') args = [safeMenuItem(args[0])];
        const out = fn.apply(owner, args);
        if (UNSUB.has(path) && typeof out === 'function' && Number.isInteger(m.cb) && m.cb > 0) st.unsub[m.cb] = out;
        reply(true, plain(await out));
      } catch (err) { reply(false, undefined, { name: err && err.name || 'Error', message: String(err && err.message || err) }); }
    }
    const unsupported = path => { const e = new Error('サンドボックスのMODでは使えないAPIです: ' + path); e.name = 'ModSandboxUnsupported'; return e; };
    // ファイルメニューの項目は、文字だけを受け取って本体側で作る（HTMLやクラス名は渡さない）
    const safeMenuItem = it => {
      if (!it || typeof it !== 'object') return null;
      const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
      return { id: str(it.id, 80), label: str(it.label, 80), icon: /^ti-[a-z0-9-]{1,40}$/.test(it.icon || '') ? it.icon : '', onClick: typeof it.onClick === 'function' ? it.onClick : null };
    };

    const onMessage = e => {
      if (!st.iframe || e.source !== st.iframe.contentWindow || st.stopped) return;
      const d = e.data; if (!d || typeof d !== 'object') return;
      if (d.from === 'b') {
        if (d.t === 'hung') fail('MODが ' + LIMITS.hungMs / 1000 + ' 秒以上応答しませんでした（無限ループなど）。隔離した環境ごと止めました');
        else if (d.t === 'error') { log(modId, 'error', 'MODの読み込み・実行でエラー: ' + d.message); guard.report(modId, new Error(String(d.message)), 'sandbox'); }
        else if (d.t === 'ready') {
          const consts = { modId, apiVersion: guard.API_VERSION, eventTypes: (AnimationApp.eventTypes || []).slice() };
          st.iframe.contentWindow.postMessage({ t: 'init', script: WORKER_STUB.replace('__META__', () => JSON.stringify({ consts })) + '\n;(function () {\n' + source + '\n}).call(self);\n' }, '*');
        }
        return;
      }
      const m = d.m; if (!m || typeof m !== 'object') return;
      if (++st.n > LIMITS.perSecond) { fail('メッセージが多すぎます（1秒に ' + LIMITS.perSecond + ' 件まで）'); return; }
      if (m.t === 'call') onCall(m);
      else if (m.t === 'unsub') { const off = st.unsub[m.id]; delete st.unsub[m.id]; delete st.cbFns[m.id]; if (typeof off === 'function') { try { off(); } catch (er) { /* noop */ } } }
      else if (m.t === 'log') log(modId, ['debug', 'info', 'warn', 'error'].includes(m.level) ? m.level : 'info', String(m.msg).slice(0, 2000));
      else if (m.t === 'err') guard.report(modId, new Error(String(m.message).slice(0, 500)), 'sandbox ' + String(m.where || ''));
    };
    st.onMessage = onMessage; st.rate = setInterval(() => { st.n = 0; }, 1000);
    window.addEventListener('message', onMessage);

    const csp = "default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:";
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');      // allow-same-origin を付けない = origin が null の隔離状態
    iframe.setAttribute('aria-hidden', 'true'); iframe.tabIndex = -1; iframe.dataset.modSandbox = modId;
    iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none';
    iframe.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + csp + '"><script>' + BRIDGE.replace('__HUNG__', String(LIMITS.hungMs)) + '<\/script>';
    st.iframe = iframe; document.body.appendChild(iframe);
    guard.addCleanup(modId, () => stop(modId));
    log(modId, 'info', 'サンドボックスで実行します（画面・通信・本体の変数には触れません）');
    return st;
  }

  function stop(modId) {
    const st = SANDBOXES.get(modId); if (!st) return;
    st.stopped = true; clearInterval(st.rate); window.removeEventListener('message', st.onMessage);
    Object.values(st.unsub).forEach(off => { try { off(); } catch (e) { /* noop */ } });
    if (st.iframe) st.iframe.remove();
    SANDBOXES.delete(modId);
  }

  // サンドボックスのMODから呼べるAPIか（path は 'addShape' や 'physics.on'）
  function supports(path) {
    const [a, b] = String(path).split('.');
    return b ? NS_OK.has(a) : TOP_OK.has(a);
  }

  window.mlcModSandbox = { start, stop, supports, isRunning: id => SANDBOXES.has(id), ids: () => [...SANDBOXES.keys()], LIMITS };
})();
