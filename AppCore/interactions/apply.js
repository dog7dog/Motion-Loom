// ══════════════════════════════════════════════════════════════
// Trigger→Animation/Action: 生成コードのライブ適用
//   interactions → codegen-css / codegen-js → 実DOMへ注入する。
//   「アプリ内でだけ動く独自の再生処理」は作らず、
//   書き出すのと同じCSS/JSをそのまま実行するのが要点。
//
//   適用先は キャンバスタブのDOM/CSSミラー(#mlc-stage)。
//   タブを表示している間だけ有効にし、離れたら注入したCSSを外す
//   （デザイン面の編集や他タブの表示に影響を残さないため）。
//
//   注意: ミラーは syncDomMirror() で innerHTML ごと作り直すため、
//   要素に付けたリスナーは毎回失われる。作り直した直後に
//   reattachInteractionListeners() を呼んで貼り直している
//   （「作り直してから実行する」順序なのでリスナーの重複は起きない）。
// ══════════════════════════════════════════════════════════════

let _interactionPreviewActive = false;

function isInteractionPreviewActive() {
  return _interactionPreviewActive;
}

function generateInteractionCode(rules) {
  const list = rules || (typeof interactions !== 'undefined' ? interactions : []) || [];
  const declarativeJs = typeof generateInteractionJS === 'function' ? generateInteractionJS(list) : '';
  // 分岐・繰り返し・変数・関数を含むスタックは命令的なJSとして生成される
  const programJs = typeof generateBlocklyProgramJs === 'function' ? generateBlocklyProgramJs() : '';
  return {
    css: typeof generateInteractionCSS === 'function' ? generateInteractionCSS(list) : '',
    js: [declarativeJs, programJs].filter(s => s && s.trim()).join('\n\n')
  };
}

function _interactionStyleEl() {
  let el = document.getElementById('mlc-interactions-style');
  if (!el) {
    el = document.createElement('style');
    el.id = 'mlc-interactions-style';
    document.head.appendChild(el);
  }
  return el;
}

// 生成JSが document / window に付けたリスナーと、作ったIntersectionObserver、
// 動かし始めたタイマー。
// 要素に付けたリスナーはミラーの作り直しでノードごと消えるが、
// document や window に付けたもの(キー入力・スクロールなど)は消えずに
// 積み重なってしまうため、ここで控えておいて貼り直しの前に外す。
let _interactionDocListeners = [];
let _interactionObservers = [];
// window に付けたリスナー（スクロール検知）と setInterval（一定間隔のトリガー）。
// これらもノードの作り直しでは消えないので、同じように控えて外す。
let _interactionWinListeners = [];
let _interactionTimers = [];

// 生成JSの async 関数の中で起きたエラー（Promiseの拒否）は、try/catch では拾えない。
// プレビュー中だけ unhandledrejection を見て、ステータスとコンソールに出す。
// （ブラウザ既定のコンソール出力はそのまま残す）
function _onGeneratedRejection(ev) {
  const r = ev && ev.reason;
  const msg = r && r.message ? r.message : String(r);
  if (typeof setStatus === 'function') setStatus('動きの実行中にエラー: ' + msg);
  if (typeof console !== 'undefined') console.error('[interactions] 実行中のエラー（非同期）', r);
}
let _rejectionHookOn = false;

function _teardownGeneratedJs() {
  window.__mlcRunGen = (window.__mlcRunGen || 0) + 1; // 動き続けているループを止める
  if (_rejectionHookOn) { window.removeEventListener('unhandledrejection', _onGeneratedRejection); _rejectionHookOn = false; }
  // 登録時と同じ capture で外す（キー入力などは capture:true で付けるため、合わないと外れない）
  _interactionDocListeners.forEach(([type, fn, capture]) => document.removeEventListener(type, fn, capture));
  _interactionDocListeners = [];
  _interactionObservers.forEach(io => { try { io.disconnect(); } catch (e) { /* noop */ } });
  _interactionObservers = [];
  _interactionWinListeners.forEach(([host, type, fn, capture]) => host.removeEventListener(type, fn, capture));
  _interactionWinListeners = [];
  _interactionTimers.forEach(id => clearInterval(id));
  _interactionTimers = [];
}

// プレビューでスクロールするのはページ全体ではなくステージの外枠なので、
// 生成コードの window.scrollY / window.addEventListener('scroll') は
// そちらへ向け直す。書き出したページではそのまま window に当たる。
function _interactionScrollHost() {
  return document.getElementById('mlc-stage-wrap') || window;
}

const _captureOf = opts => (typeof opts === 'boolean' ? opts : !!(opts && opts.capture));

// 生成JSを実行する。
//   生成されるコード自体は「実サイトへそのまま貼れる自然な形」にしておきたいので
//   コードには手を入れず、実行時に document / window / IntersectionObserver /
//   setInterval だけ差し替えて、後片付けできるように登録を横取りする。
//   差し替えるのは「横取りしたい物」だけで、それ以外（document.readyState、
//   window.requestAnimationFrame、window.__mlcRunGen など）は本物へそのまま
//   つなぐ（Proxy）。生成コードが本物のdocument/windowを前提にしていても動く。
function _runGeneratedJs(js) {
  _teardownGeneratedJs();
  window.addEventListener('unhandledrejection', _onGeneratedRejection);
  _rejectionHookOn = true;

  const documentOwn = {
    addEventListener(type, fn, opts) {
      _interactionDocListeners.push([type, fn, _captureOf(opts)]);
      document.addEventListener(type, fn, opts);
    },
    removeEventListener(type, fn, opts) { document.removeEventListener(type, fn, opts); }
  };
  const forward = (real, own) => new Proxy(own, {
    get(target, key) {
      if (key in target) return Reflect.get(target, key, target);
      const v = real[key];
      return (typeof v === 'function' && typeof key === 'string' && /^[a-z]/.test(key)) ? v.bind(real) : v;
    },
    set(target, key, value) { target[key] = value; return true; },
    has(target, key) { return key in target || key in real; }
  });
  const documentShim = forward(document, documentOwn);

  const ObserverShim = typeof IntersectionObserver !== 'undefined'
    ? function (cb, opts) {
        const io = new IntersectionObserver(cb, opts);
        _interactionObservers.push(io);
        return io;
      }
    : undefined;

  const windowOwn = {
    addEventListener(type, fn, opts) {
      const host = type === 'scroll' ? _interactionScrollHost() : window;
      _interactionWinListeners.push([host, type, fn, _captureOf(opts)]);
      host.addEventListener(type, fn, opts);
    },
    removeEventListener(type, fn, opts) {
      (type === 'scroll' ? _interactionScrollHost() : window).removeEventListener(type, fn, opts);
    },
    get scrollY() {
      const host = _interactionScrollHost();
      return host === window ? window.scrollY : host.scrollTop;
    },
    get scrollX() {
      const host = _interactionScrollHost();
      return host === window ? window.scrollX : host.scrollLeft;
    },
    // 「1ページ＝画面1つ分」の高さも、プレビューではステージの外枠で測る
    get innerHeight() {
      const host = _interactionScrollHost();
      return host === window ? window.innerHeight : host.clientHeight;
    },
    get innerWidth() {
      const host = _interactionScrollHost();
      return host === window ? window.innerWidth : host.clientWidth;
    },
    // 「ページの先頭へ戻る」もステージの外枠に向ける
    scrollTo(...args) { _interactionScrollHost().scrollTo(...args); },
    // 「リンクを開く」はプレビューでも素直に新しいタブを開く
    open(...args) { return window.open(...args); },
    // 実行時の注意（物理演算の対象が無いなど）をステータスに出す。書き出したページには無いので何も起きない
    __mlcOnWarn(msg) { if (typeof setStatus === 'function') setStatus('⚠ ' + msg); }
  };
  const windowShim = forward(window, windowOwn);

  const setIntervalShim = (fn, ms) => {
    const id = setInterval(fn, ms);
    _interactionTimers.push(id);
    return id;
  };

  new Function('document', 'IntersectionObserver', 'window', 'setInterval', js)(
    documentShim, ObserverShim, windowShim, setIntervalShim
  );
}

// ミラーを作り直した直後に呼ばれ、生成JSを実行してリスナーを貼り直す。
// 生成JS自体は「実サイトへコピーしても自然に読める形」を優先して
// 要素ごとの addEventListener にしてある。
function reattachInteractionListeners() {
  if (!_interactionPreviewActive) { _teardownGeneratedJs(); return; }
  const { js } = generateInteractionCode();
  if (!js.trim()) { _teardownGeneratedJs(); return; }
  try {
    _runGeneratedJs(js);
  } catch (e) {
    console.error('[interactions] 生成JSの実行に失敗しました', e);
    if (typeof setStatus === 'function') setStatus('インタラクション: JS実行エラー');
  }
}

// 直前に反映した内容の署名。同じ内容の反映を重ねてミラー（と物理演算）を
// 作り直さないための目印。
let _lastAppliedSig = null;

// opts.ifChanged: 前回と同じ内容なら何もしない（自動の再反映用）
function applyInteractions(opts) {
  const { css, js } = generateInteractionCode();
  const sig = css + '\u0000' + js;
  if (opts && opts.ifChanged && _interactionPreviewActive && sig === _lastAppliedSig) return { css, js };
  _lastAppliedSig = sig;
  window._wamLastProgram = js; // 物理演算が「マテリアルを変更する」の素材表を作るのに使う
  _interactionStyleEl().textContent = _interactionPreviewActive ? css : '';

  // ミラーを作り直す → 古いリスナーはノードごと破棄され、
  // syncDomMirror() の末尾から新しいノードへ貼り直される。
  if (_interactionPreviewActive && typeof syncDomMirror === 'function') syncDomMirror();

  return { css, js };
}

function setInteractionPreviewActive(on) {
  // 「変形」は図形の今の位置から差分を出しているので、プレビューに入る前に
  // ブロックからルールを作り直して、目印を動かしたあとでもズレないようにする。
  // （まだプレビュー中ではないので、この呼び出しから applyInteractions は走らない）
  if (on && !_interactionPreviewActive && typeof regenerateInteractionsFromBlockly === 'function') {
    regenerateInteractionsFromBlockly();
  }
  const _wasPreview = _interactionPreviewActive;
  _interactionPreviewActive = !!on;
  if (typeof mlcModEmit === 'function' && _wasPreview !== _interactionPreviewActive) mlcModEmit(_interactionPreviewActive ? 'previewStart' : 'previewStop', {});

  if (!_interactionPreviewActive) {
    _lastAppliedSig = null;
    _interactionStyleEl().textContent = '';
    // 状態クラスはミラーの作り直しで消える
    if (typeof syncDomMirror === 'function') syncDomMirror();
    return { css: '', js: '' };
  }

  return applyInteractions();
}
