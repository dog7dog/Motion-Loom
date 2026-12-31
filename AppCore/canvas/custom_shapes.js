// ══════════════════════════════════════════════════════════════
// MODが registerShapeType で登録した「カスタム図形」を、
// キャンバスタブ（プレビュー）と HTML 書き出しに出すための土台。
//
//   renderer に書ける項目（draw 以外はすべて省略可。上にあるものが優先）
//     toHTML(shape, info)      図形の中身を HTML 文字列で返す（<div> など。枠いっぱいに広がる）
//     toSVG(shape, info)       図形の中身を SVG の断片で返す（座標は図形の中心が原点）
//     （どちらも無いとき）      draw(ctx, shape) の見た目を画像にして出す（動かない）
//     css(shape, selector)     この図形に使う CSS を返す（@keyframes など。書き出しにも入る）
//     mount(el, shape, info)   プレビュー・書き出しページで、要素ができたあとに1回呼ばれる。
//                              タイマーやイベントで動かすときに使う。書き出しではこの関数の
//                              「ソースコード」だけが埋め込まれるので、MODの外の変数・関数・
//                              AnimationApp は使えない（自己完結させる）。
//   info = { id, cls, width, height }（id は図形の id、cls は要素のクラス名）
//
//   プレビューと書き出しは同じ HTML/CSS/JS を使う（見た目がズレないように）。
// ══════════════════════════════════════════════════════════════

const MLC_BUILTIN_SHAPE_TYPES = ['rect', 'circle', 'triangle', 'polygon', 'line', 'pen', 'brush', 'mod-brush', 'text', 'image', 'webgl-image', 'ai-code'];

function mlcCustomRenderer(s) {
  if (!s || MLC_BUILTIN_SHAPE_TYPES.includes(s.type)) return null;
  const r = window.AnimationApp?.customRenderers?.[s.type];
  return r && typeof r === 'object' ? r : null;
}

// 'html' | 'svg' | 'snap' | null（登録がない）
function mlcCustomShapeKind(s) {
  const r = mlcCustomRenderer(s);
  if (!r) return null;
  if (typeof r.toHTML === 'function') return 'html';
  if (typeof r.toSVG === 'function') return 'svg';
  return typeof r.draw === 'function' ? 'snap' : null;
}

function _mlcCustomInfo(s, i) {
  const b = getBounds(s);
  const id = safeCssIdent(s.id || ('s' + i));
  return { id: s.id || ('s' + i), cls: 'el-' + id, width: Math.max(1, Math.round(b.w)), height: Math.max(1, Math.round(b.h)) };
}

// draw() の結果を画像にする（動かない図形用の保険）。同じ見た目は使い回す
const _mlcSnapCache = new Map();
function _mlcCustomSnapshot(s, r) {
  const b = getBounds(s);
  if (!(b.w >= 1 && b.h >= 1)) return '';
  const scale = Math.max(.25, Math.min(2, 4096 / Math.max(b.w, b.h), Math.sqrt(16e6 / (b.w * b.h))));
  let key;
  try { key = s.type + '|' + scale + '|' + JSON.stringify(s); } catch (_) { key = ''; }
  if (key && _mlcSnapCache.has(key)) return _mlcSnapCache.get(key);
  let url = '';
  try {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(b.w * scale)); cv.height = Math.max(1, Math.ceil(b.h * scale));
    const ctx = cv.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(-b.x, -b.y);
    // 不透明度は外側の要素が持つので、二重にかからないよう 100 で描く
    r.draw(ctx, { ...s, opa: 100 });
    url = cv.toDataURL('image/png');
  } catch (_) { url = ''; }
  if (key) { if (_mlcSnapCache.size >= 64) _mlcSnapCache.delete(_mlcSnapCache.keys().next().value); _mlcSnapCache.set(key, url); }
  return url;
}

// 外側の div の中に入れる HTML（kind が 'html' か 'snap' のとき）
function mlcCustomShapeContent(s, i) {
  const r = mlcCustomRenderer(s), kind = mlcCustomShapeKind(s);
  if (!r) return '';
  if (kind === 'html') {
    let html = '';
    try { html = r.toHTML(JSON.parse(JSON.stringify(s)), _mlcCustomInfo(s, i)); } catch (_) { html = ''; }
    return typeof html === 'string' ? html : '';
  }
  const url = _mlcCustomSnapshot(s, r);
  return url ? '<img class="mlc-custom-snap" src="' + url + '" alt="" draggable="false" style="width:100%;height:100%;display:block;pointer-events:none">' : '';
}

// SVG の断片（kind が 'svg' のとき。buildShapeSVGElement から呼ぶ）
function mlcCustomShapeSvg(s, i) {
  const r = mlcCustomRenderer(s);
  if (!r || typeof r.toSVG !== 'function') return '';
  let out = '';
  try {
    const b = getBounds(s), c = getCenter(s);
    out = r.toSVG(s, { ...(_mlcCustomInfo(s, i)), x: b.x, y: b.y, w: b.w, h: b.h, cx: c.x, cy: c.y });
  } catch (_) { out = ''; }
  return typeof out === 'string' ? out : '';
}

function mlcCustomShapeCss(s, i) {
  const r = mlcCustomRenderer(s);
  if (!r || typeof r.css !== 'function') return '';
  let css = '';
  try { css = r.css(JSON.parse(JSON.stringify(s)), '.el-' + safeCssIdent(s.id || ('s' + i))); } catch (_) { css = ''; }
  // <style> を閉じる文字列は入れない
  return typeof css === 'string' ? css.replace(/<\/style/gi, '<\\/style') : '';
}

// 関数のソースを、式として埋め込める形にする（メソッド記法 mount(el){} も受ける）。
// 登録時にガードが包んだ関数は、元の関数のソースを使う。使えない形なら ''。
function mlcFunctionSource(fn) {
  if (typeof fn !== 'function') return '';
  try {
    let src = Function.prototype.toString.call(fn.__modOrig || fn).trim();
    if (/\{\s*\[native code\]\s*\}\s*$/.test(src)) return '';
    src = src.replace(/^(async\s+)?(?!function\b|async\b)([A-Za-z_$][\w$]*)\s*\(/, '$1function $2(');
    new Function('return (' + src + ')');   // 構文だけ確かめる（実行はしない）
    return src;
  } catch (_) { return ''; }
}

// ── プレビュー: mount を呼ぶ ──────────────────────────────────
let _mlcCustomCleanups = [];
function mlcMountCustomShapes(stage) {
  const old = _mlcCustomCleanups; _mlcCustomCleanups = [];
  old.forEach(fn => { try { fn(); } catch (_) {} });
  if (!stage || typeof shapes === 'undefined') return;
  shapes.forEach((s, i) => {
    const r = mlcCustomRenderer(s);
    if (!r || typeof r.mount !== 'function' || !_mirrorShapeVisible(s)) return;
    const el = stage.querySelector('.el-' + safeCssIdent(s.id || ('s' + i)));
    if (!el) return;
    try {
      const out = r.mount(el, JSON.parse(JSON.stringify(s)), _mlcCustomInfo(s, i));
      if (typeof out === 'function') _mlcCustomCleanups.push(out);
    } catch (_) {}
  });
}

// ── 書き出し: mount のソースを埋め込む ────────────────────────
function buildCustomShapeRuntimeJs() {
  if (typeof shapes === 'undefined') return '';
  const byType = new Map();
  shapes.forEach((s, i) => {
    const r = mlcCustomRenderer(s);
    if (!r || typeof r.mount !== 'function' || !_mirrorShapeVisible(s)) return;
    if (!byType.has(s.type)) byType.set(s.type, { src: mlcFunctionSource(r.mount), items: [] });
    byType.get(s.type).items.push({ cls: _mlcCustomInfo(s, i).cls, info: _mlcCustomInfo(s, i), shape: JSON.parse(JSON.stringify(s)) });
  });
  const blocks = [];
  byType.forEach(({ src, items }) => {
    if (!src) return;
    const data = JSON.stringify(items).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
    blocks.push('  try {\n    var mount = (' + src.replace(/<\/script/gi, '<\\/script') + ');\n    ' + data
      + '.forEach(function (it) {\n      var el = document.querySelector("." + it.cls);\n      if (el) { try { mount(el, it.shape, it.info); } catch (e) {} }\n    });\n  } catch (e) {}');
  });
  return blocks.length ? '// ── カスタム図形（MOD） ──\n(function () {\n' + blocks.join('\n') + '\n})();\n' : '';
}
