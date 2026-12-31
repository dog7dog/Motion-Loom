// ══════════════════════════════════════════════════════════════
// Blockly → 命令的JSの生成
//   分岐・繰り返し・変数・関数が入ったスタックは、CSSルールだけでは
//   表現できない（「いつ・何回・どの条件で」を書く必要がある）。
//   そこでBlockly標準のJavaScript生成器を使って手続きコードを出す。
//
//   ただし「どう動くか」は引き続きCSS側に置く:
//     アクションブロックは対応するCSSクラスを付けるだけのコードになり、
//     transition/@keyframes による実際のアニメーションはCSSが担当する。
//   これは実際のWeb制作と同じ分担で、書き出したコードもそのまま読める。
//
//   アクションだけの単純なスタックは従来どおり宣言的な経路
//   (codegen-css.js / codegen-js.js)のままで、こちらは通らない。
// ══════════════════════════════════════════════════════════════

// 生成コードが使う小さなヘルパー。命令的なコードを出すときだけ添える。
const MLC_JS_RUNTIME = [
  '// ランタイム（クラスの付け外しとページ操作の小さな補助）',
  'function mlcQ(sel) { return document.querySelector(sel); }',
  'function mlcSet(sel, cls, on) {',
  '  var el = mlcQ(sel);',
  '  if (el) el.classList.toggle(cls, on !== false);',
  '}',
  'function mlcReset(sel) {',
  '  var el = mlcQ(sel);',
  '  if (!el) return;',
  '  Array.prototype.slice.call(el.classList).forEach(function (c) {',
  '    if (c.indexOf("mlc-active-") === 0) el.classList.remove(c);',
  '  });',
  '}',
  'function mlcWait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }',
  '// ループが画面を固めないための見張り。ループの1周ごとに呼ばれ、12ms以上続けて動いたら次のフレームまで譲る',
  'var mlcGen = window.__mlcRunGen, mlcLoopT = 0, mlcLoopEvery = {};',
  'function mlcLoopTick() { var n = performance.now(); if (!mlcLoopT) mlcLoopT = n; return n - mlcLoopT > 12; }',
  '// 「くり返す（条件）」は1周ごとに次のフレームまで待つ（1フレームに1周）。回数の決まったくり返しは時間で区切る',
  'function mlcLoopStep(id) { return mlcLoopEvery[id] === true || mlcLoopTick(); }',
  '// 実行時の注意。同じ内容は1回だけ、コンソールに出す（プレビューではステータスにも出る）',
  'var mlcWarned = {};',
  'function mlcWarn(msg) {',
  '  if (mlcWarned[msg]) return;',
  '  mlcWarned[msg] = true;',
  '  console.warn("[Motion Loom] " + msg);',
  '  if (typeof window.__mlcOnWarn === "function") window.__mlcOnWarn(msg);',
  '}',
  '// 動きの実行中のエラー（async の中）。ページを止めずに報告する',
  'function mlcFail(e) { console.error("[Motion Loom] 動きの実行中にエラー:", e); }',
  'function mlcLoopYield() {',
  '  return new Promise(function (r) {',
  '    requestAnimationFrame(function () {',
  '      mlcLoopT = performance.now();',
  '      if (window.__mlcRunGen === mlcGen) r(); // プレビューを閉じたり作り直したら、古いループはここで止まる',
  '    });',
  '  });',
  '}',
  'function mlcScrollTo(sel) {',
  '  var el = mlcQ(sel);',
  '  if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });',
  '}',
  'function mlcScrollTop() { window.scrollTo({ top: 0, behavior: "smooth" }); }',
  'function mlcOpen(url) { if (url) window.open(url, "_blank", "noopener"); }',
  '// 入力の状態（マウス・キー）。最初に1度だけ見張りを付ける',
  'var mlcInput = window.__mlcInput;',
  'if (!mlcInput) {',
  '  mlcInput = window.__mlcInput = { down: false, keys: {}, hits: {}, x: 0, y: 0, cx: -1, cy: -1 };',
  '  window.addEventListener("mousedown", function () { mlcInput.down = true; }, true);',
  '  window.addEventListener("mouseup", function () { mlcInput.down = false; }, true);',
  '  window.addEventListener("blur", function () { mlcInput.down = false; mlcInput.keys = {}; mlcInput.hits = {}; });',
  '  window.addEventListener("keydown", function (e) { var k = String(e.key).toLowerCase(); mlcInput.keys[k] = true; if (!e.repeat) mlcInput.hits[k] = true; }, true);',
  '  window.addEventListener("keyup", function (e) { mlcInput.keys[String(e.key).toLowerCase()] = false; }, true);',
  '  window.addEventListener("mousemove", function (e) {',
  '    mlcInput.cx = e.clientX; mlcInput.cy = e.clientY;',
  '    var st = document.getElementById("mlc-stage");',
  '    if (st) { var r = st.getBoundingClientRect(), k = r.width / (st.offsetWidth || r.width) || 1; mlcInput.x = Math.round((e.clientX - r.left) / k); mlcInput.y = Math.round((e.clientY - r.top) / k); }',
  '  }, true);',
  '}',
  'function mlcKey(k) { return !!mlcInput.keys[k]; }',
  '// キーを押した瞬間に1回だけ true（押しっぱなしでは続かない）',
  'function mlcKeyHit(k) { var h = !!mlcInput.hits[k]; mlcInput.hits[k] = false; return h; }',
  'function mlcPointerOver(sel) {',
  '  var list = document.querySelectorAll(sel);',
  '  for (var i = 0; i < list.length; i++) { var r = list[i].getBoundingClientRect(); if (mlcInput.cx >= r.left && mlcInput.cx <= r.right && mlcInput.cy >= r.top && mlcInput.cy <= r.bottom) return true; }',
  '  return false;',
  '}',
  'function mlcTouching(a, b) {',
  '  var as = document.querySelectorAll(a), bs = document.querySelectorAll(b);',
  '  for (var i = 0; i < as.length; i++) for (var j = 0; j < bs.length; j++) {',
  '    if (as[i] === bs[j]) continue;',
  '    var r = as[i].getBoundingClientRect(), q = bs[j].getBoundingClientRect();',
  '    if (r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top) return true;',
  '  }',
  '  return false;',
  '}',
  '// 物理の値を読む。対象が無い・物理の対象外なら 0 / false',
  'function wamGet(key, id) {',
  '  var i = wamInfo && wamInfo(), b = i && i.bodies && i.bodies[id];',
  '  if (!i) mlcWarn("物理演算が動いていません。物理演算の値は、キャンバスタブ（プレビュー）や書き出したページで動いている間だけ読めます");',
  '  else if (!b) mlcWarn("物理演算の対象「" + id + "」が見つかりません（図形が無い、または物理演算を設定していません）");',
  '  if (!b) return (key === "broken" || key === "fixed") ? false : 0;',
  '  switch (key) {',
  '    case "percent": return b.maxHealth ? b.health / b.maxHealth * 100 : 100;',
  '    case "speed": return Math.hypot(b.vx, b.vy);',
  '    case "angle": return b.angle * 180 / Math.PI;',
  '    case "spin": return b.spin * 180 / Math.PI;',
  '    case "mass": return isFinite(b.mass) ? b.mass : (b.massDyn || 0);',
  '    default: return b[key];',
  '  }',
  '}'
].join('\n');

function _mlcJsGen() {
  return (typeof Blockly !== 'undefined' && Blockly.JavaScript) ? Blockly.JavaScript : null;
}

// 自前ブロックのJS生成を登録する
function registerMlcJsGenerators() {
  const gen = _mlcJsGen();
  if (!gen) return;
  const put = (type, fn) => {
    if (gen.forBlock) gen.forBlock[type] = fn;
    else gen[type] = fn;
  };

  // アクション: 対応するCSSクラスを付ける（見た目の変化はCSSが担当）
  Object.keys(MLC_ACTION_BLOCKS).forEach(type => {
    put(type, function (block) {
      const targetId = block.getFieldValue('TARGET_EL');
      if (!targetId) return '';
      const sel = interactionTargetSelector(targetId);
      const cls = 'mlc-active-' + mlcRuleIdForBlock(block);
      return 'mlcSet(' + JSON.stringify(sel) + ', ' + JSON.stringify(cls) + ', true);\n';
    });
  });

  put('mlc_wait_frame', function () { return 'await mlcLoopYield();\n'; });

  put('mlc_wait', function (block) {
    const sec = Number(block.getFieldValue('SEC')) || 0;
    return 'await mlcWait(' + Math.round(sec * 1000) + ');\n';
  });

  for (const [type,spec] of Object.entries(MLC_FLOW_BLOCKS)) {
    if (spec.group !== 'physics') continue;
    put(type, function(block) {
      const id = block.getFieldValue('TARGET_EL');
      const global = ['gravity','pausePhysics','resumePhysics'].includes(spec.command);
      if (!id && !global) return '';
      const args = [spec.command, id ? mlcPhysCls(id) : ''];
      if (block.getField('MATERIAL')) args.push(block.getFieldValue('MATERIAL'));
      else if (block.getField('MODE')) args.push(block.getFieldValue('MODE'));
      else if (block.getField('COLOR')) args.push(Number(block.getFieldValue('X')), block.getFieldValue('COLOR'));
      else if (block.getField('X')) args.push(Number(block.getFieldValue('X')),Number(block.getFieldValue('Y')));
      if (block.getField('OTHER_EL')) {
        const other = block.getFieldValue('OTHER_EL');
        if (!other || other === id) return '';
        args.push(mlcPhysCls(other));
      }
      return 'wamCommand?.(' + args.map(v=>JSON.stringify(v)).join(', ') + ');\n';
    });
  }

  put('mlc_reset', function (block) {
    const targetId = block.getFieldValue('TARGET_EL');
    if (!targetId) return '';
    return 'mlcReset(' + JSON.stringify(interactionTargetSelector(targetId)) + ');\n';
  });

  put('mlc_scroll_to', function (block) {
    const targetId = block.getFieldValue('TARGET_EL');
    if (!targetId) return '';
    return 'mlcScrollTo(' + JSON.stringify(interactionTargetSelector(targetId)) + ');\n';
  });

  put('mlc_scroll_top', function () {
    return 'mlcScrollTop();\n';
  });

  put('mlc_open_url', function (block) {
    return 'mlcOpen(' + JSON.stringify(block.getFieldValue('URL') || '') + ');\n';
  });

  // 物理の値ブロック: 実行時の状態を読む式（分岐・比較・計算の中で使う）
  Object.entries(MLC_PHYSICS_VALUE_BLOCKS).forEach(([type, spec]) => {
    put(type, function (block) {
      return [_wamGetCode(spec.key)(block), gen.ORDER_FUNCTION_CALL ?? gen.ORDER_ATOMIC ?? 0];
    });
  });

  // 入力ブロック（マウス・キー・位置）
  Object.entries(MLC_INPUT_BLOCKS).forEach(([type, spec]) => {
    put(type, function (block) {
      return [spec.toCode(block), gen.ORDER_FUNCTION_CALL ?? gen.ORDER_ATOMIC ?? 0];
    });
  });

  // 値ブロック: そのまま読める式を返す（分岐や計算の中で使われる）
  Object.entries(MLC_VALUE_BLOCKS).forEach(([type, spec]) => {
    put(type, function (block) {
      return [spec.toCode(block), gen.ORDER_ATOMIC ?? 0];
    });
  });

  // トリガー(帽子)ブロック本体はここでは何も出さない。
  // 下に繋がった処理をイベントリスナーで包む形は
  // generateBlocklyProgramJs() 側が組み立てる。
  Object.keys(MLC_TRIGGER_BLOCKS).forEach(type => put(type, () => ''));

  if (typeof mlcModBlocksRegisterGenerators === 'function') mlcModBlocksRegisterGenerators(put, gen); // MODの独自ブロック

  _mlcPatchProcedureCalls(gen, put);
}

// 「◯秒待つ」が await を使うため、ユーザー定義関数の呼び出しも await する。
// 定義側を async にするのは生成後のコード整形(_mlcPolish)で行う
// （Blocklyのバンドルは圧縮済みで、定義の格納経路には手を入れにくいため）。
let _mlcCallPatched = false;
function _mlcPatchProcedureCalls(gen, put) {
  if (_mlcCallPatched) return;
  ['procedures_callnoreturn', 'procedures_callreturn'].forEach(type => {
    const orig = gen.forBlock ? gen.forBlock[type] : gen[type];
    if (!orig) return;
    put(type, function (block, generator) {
      const out = orig.call(this, block, generator || gen);
      if (Array.isArray(out)) return ['await ' + out[0], out[1]];
      return String(out).replace(/^(\s*)/, '$1await ');
    });
  });
  _mlcCallPatched = true;
}

// ワークスペース上の関数名 → 生成コード中の名前 の対応表。
// Blocklyは日本語などを _E5_85_89… のように潰すが、JSの識別子は日本語も使えるので
// 書き出したコードが読めるように戻す。
function _mlcProcedureNameMap(ws) {
  const map = new Map();
  if (typeof Blockly === 'undefined' || !Blockly.Procedures || !Blockly.JavaScript) return map;
  const gen = Blockly.JavaScript;
  const used = new Set();

  const all = Blockly.Procedures.allProcedures(ws);
  [].concat(all[0] || [], all[1] || []).forEach(tuple => {
    const display = tuple && tuple[0];
    if (!display) return;
    let generated;
    try {
      generated = gen.getProcedureName ? gen.getProcedureName(display)
        : (gen.nameDB_ ? gen.nameDB_.getName(display, 'PROCEDURE') : null);
    } catch (e) { return; }
    if (!generated || generated === display) return;

    let readable = String(display).replace(/[^\p{L}\p{N}_$]/gu, '_');
    if (/^\p{N}/u.test(readable)) readable = '_' + readable;
    if (!readable || used.has(readable)) return;
    used.add(readable);
    map.set(generated, readable);
  });
  return map;
}

// 生成コードの仕上げ
function _mlcPolish(code, ws) {
  let out = String(code || '');
  // ユーザー定義関数は await を含みうるので async にする
  out = out.replace(/(^|\n)([ \t]*)function ([A-Za-z_$][\w$]*)\s*\(/g, '$1$2async function $3(');
  // 呼び出し側のパッチと重なった場合の保険
  out = out.replace(/await\s+await\s+/g, 'await ');
  // 潰れた関数名を読める名前に戻す
  _mlcProcedureNameMap(ws).forEach((readable, generated) => {
    out = out.replace(new RegExp('\\b' + generated + '\\b', 'g'), readable);
  });
  return out;
}

function _mlcIndent(code, pad) {
  return String(code || '')
    .split('\n')
    .map(line => (line.trim() ? pad + line : line))
    .join('\n');
}

// 図形に直接付けられるトリガーと、対応するDOMイベント
const MLC_TRIGGER_DOM_EVENT = {
  collision: 'wam-collision', broken: 'wam-broken', chipped: 'wam-chipped', cracked: 'wam-cracked', repaired: 'wam-repaired',
  healthbelow: 'wam-health', ropecut: 'wam-cut', collidepair: 'wam-collision', grabbed: 'wam-grab', released: 'wam-release',
  click: 'click', dblclick: 'dblclick', hover: 'mouseenter', press: 'mousedown', touch: 'pointerenter'
};

// トリガーの種類ごとに、処理をどう起動するかを組み立てる
function _mlcWrapTrigger(spec, top, body) {
  if (spec.modWrap) return spec.modWrap(top, body); // MODの独自イベントブロック
  const inner = _mlcIndent(body, '    ');

  if (spec.noElement && spec.trigger === 'load') {
    // すでに読み込みが終わっていると DOMContentLoaded は二度と来ない。
    // プレビューは表示中のページへあとから流し込むので、待つだけだと
    // 一度も動かない。読み込み済みならその場で実行する。
    return '(function () {\n'
      + '  async function run() {\n'
      + _mlcIndent(body, '    ')
      + '  }\n'
      + '  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);\n'
      + '  else run().catch(mlcFail);\n'
      + '})();\n';
  }

  // スクロール連動（scrollview / scrollprogress）を、繰り返しや分岐と
  // 組み合わせた場合。なめらかに進むのはCSSの仕事で、命令的なコードには
  // 「途中まで進める」概念がないので、スクロールのたびに実行する形にする。
  // （コーディングタブでもその旨を知らせる）
  if (spec.trigger === 'scrollview' || spec.trigger === 'scrollprogress'
      || (spec.noElement && spec.trigger === 'scrollany')) {
    // スクロールするたびに中身を見直す。読み込み直後にも1回見る。
    return '(function () {\n'
      + '  async function run() {\n'
      + _mlcIndent(body, '    ')
      + '  }\n'
      + '  window.addEventListener("scroll", run, { passive: true });\n'
      + '  run().catch(mlcFail);\n'
      + '})();\n';
  }

  if (spec.noElement && spec.trigger === 'key') {
    const key = (spec.toTriggerParams ? spec.toTriggerParams(top).key : 'Enter') || 'Enter';
    return 'document.addEventListener("keydown", async function (e) {\n'
      + '  if (e.key !== ' + JSON.stringify(key) + ') return;\n'
      + _mlcIndent(body, '  ') + '});\n';
  }

  const params = spec.toTriggerParams ? spec.toTriggerParams(top) : {};

  if (spec.noElement && spec.trigger === 'scroll') {
    // 通り過ぎるたびに何度も走らないよう、一度発火したら
    // 指定位置より上へ戻るまで止めておく。
    const px = Number(params.px ?? 200);
    return '(function () {\n'
      + '  var fired = false;\n'
      + '  function check() {\n'
      + '    if (window.scrollY < ' + px + ') { fired = false; return; }\n'
      + '    if (fired) return;\n'
      + '    fired = true;\n'
      + '    (async function () {\n'
      + _mlcIndent(body, '      ')
      + '    })();\n'
      + '  }\n'
      + '  window.addEventListener("scroll", check, { passive: true });\n'
      + '  check();\n'
      + '})();\n';
  }

  if (spec.noElement && spec.trigger === 'scrollpage') {
    const pages = Math.max(0.1, Number(params.pages ?? 1));
    return '(function () {\n'
      + '  var last = null;\n'
      + '  function check() {\n'
      + '    var page = window.innerHeight * ' + pages + ';\n'
      + '    if (!page) return;\n'
      + '    var index = Math.floor(window.scrollY / page);\n'
      + '    if (last === null) { last = index; return; }\n'
      + '    if (index === last) return;\n'
      + '    last = index;\n'
      + '    (async function () {\n'
      + _mlcIndent(body, '      ')
      + '    })();\n'
      + '  }\n'
      + '  window.addEventListener("scroll", check, { passive: true });\n'
      + '  check();\n'
      + '})();\n';
  }

  if (spec.noElement && spec.trigger === 'timer') {
    const sec = Math.max(0.05, Number(params.sec ?? 2));
    return 'setInterval(async function () {\n'
      + _mlcIndent(body, '  ') + '}, ' + Math.round(sec * 1000) + ');\n';
  }

  const triggerEl = top.getFieldValue('TRIGGER_EL');
  if (!triggerEl) {
    // ここに来るのは、図形を持たないトリガーに受け皿を書き忘れたとき。
    // クリック待ちに落ちると、当たる要素が無く黙って動かなくなるので、
    // 読み込み後に1回だけ実行しておく（少なくとも何かは起きる）。
    return '(function () {\n'
      + '  async function run() {\n'
      + _mlcIndent(body, '    ')
      + '  }\n'
      + '  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);\n'
      + '  else run().catch(mlcFail);\n'
      + '})();\n';
  }
  const sel = interactionTargetSelector(triggerEl);
  const selJson = JSON.stringify(sel);

  if (spec.trigger === 'inview') {
    return '(function () {\n'
      + '  var el = mlcQ(' + selJson + ');\n'
      + '  if (!el || typeof IntersectionObserver === "undefined") return;\n'
      + '  var io = new IntersectionObserver(async function (entries) {\n'
      + '    if (!entries.some(function (en) { return en.isIntersecting; })) return;\n'
      + _mlcIndent(body, '    ')
      + '  }, { threshold: 0.3 });\n'
      + '  io.observe(el);\n'
      + '})();\n';
  }

  // 図形Aが図形Bに触れたとき（重なった瞬間に1回。離れて、また重なればもう1回）
  if (spec.trigger === 'overlap') {
    const other = top.getFieldValue('OTHER_EL');
    if (!other || other === triggerEl) return '';
    return '(function () {\n'
      + '  var A = ' + selJson + ', B = ' + JSON.stringify(interactionTargetSelector(other)) + ', was = false, busy = false;\n'
      + '  function check() {\n'
      + '    if (!document.hidden) {\n'
      + '      var as = document.querySelectorAll(A), bs = document.querySelectorAll(B), now = false;\n'
      + '      for (var i = 0; i < as.length && !now; i++) for (var j = 0; j < bs.length; j++) { var r = as[i].getBoundingClientRect(), q = bs[j].getBoundingClientRect(); if (as[i] !== bs[j] && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top) { now = true; break; } }\n'
      + '      if (now && !was && !busy) {\n'
      + '        busy = true;\n'
      + '        (async function () {\n'
      + '          try {\n'
      + _mlcIndent(body, '            ')
      + '          } catch (err) { console.warn(err); } finally { busy = false; }\n'
      + '        })();\n'
      + '      }\n'
      + '      was = now;\n'
      + '    }\n'
      + '  }\n'
      + '  setInterval(check, 33);\n'
      + '})();\n';
  }

  const domEvent = MLC_TRIGGER_DOM_EVENT[spec.trigger] || 'click';

  // 物理イベント: 実行中に同じ処理が重ならないように・暴走しないようにする。
  //   busy   … 前の実行が終わるまで、次の発火は無視する（多重発火・無限連鎖の防止）
  //   n      … 1秒間に20回を超える発火は無視する
  if (spec.physics) {
    let cond = '';
    if (spec.trigger === 'healthbelow') {
      const pct = Math.max(1, Math.min(100, Number(top.getFieldValue('X')) || 30));
      cond = '    if (e.detail.percent > ' + pct + ') { was = false; return; }\n    if (was) return;\n    was = true;\n';
    } else if (spec.trigger === 'collidepair') {
      const other = top.getFieldValue('OTHER_EL');
      if (!other) return '';
      cond = '    if ((e.detail || {}).other !== ' + JSON.stringify(mlcPhysCls(other)) + ') return;\n';
    }
    return 'document.querySelectorAll(' + selJson + ').forEach(function (el) {\n'
      + '  var busy = false, n = 0, t0 = 0, was = false;\n'
      + '  el.addEventListener(' + JSON.stringify(domEvent) + ', async function (e) {\n'
      + cond
      + '    if (busy) return;\n'
      + '    var now = Date.now(); if (now - t0 > 1000) { t0 = now; n = 0; } if (++n > 20) return;\n'
      + '    busy = true;\n'
      + '    try {\n'
      + _mlcIndent(body, '      ')
      + '    } catch (err) { console.warn(err); } finally { busy = false; }\n'
      + '  });\n'
      + '});\n';
  }

  return 'document.querySelectorAll(' + selJson + ').forEach(function (el) {\n'
    + '  el.addEventListener(' + JSON.stringify(domEvent) + ', async function () {\n'
    + inner
    + '  });\n'
    + '});\n';
}

// ワークスペース全体から命令的JSを組み立てる。
// 制御構造を含まないスタックは宣言的な経路が担当するので、ここでは飛ばす。
function generateBlocklyProgramJs(ws) {
  const gen = _mlcJsGen();
  const workspace = ws || (typeof mlcWorkspaceForCodegen === 'function' ? mlcWorkspaceForCodegen() : null);
  if (!gen || !workspace) return '';

  registerMlcJsGenerators();
  // 「くり返す」系ブロックは、1周ごとに見張りを呼ぶ（終わらない条件でもページが固まらないように）
  gen.INFINITE_LOOP_TRAP = 'if (mlcLoopStep(%1)) await mlcLoopYield();\n';
  gen.init(workspace);
  if (typeof mlcModBlocksBeginCodegen === 'function') mlcModBlocksBeginCodegen();

  let out = '';
  let hasImperative = false;

  workspace.getTopBlocks(true).forEach(top => {
    const spec = MLC_TRIGGER_BLOCKS[top.type];

    if (!spec) {
      // 関数定義などトリガー以外の最上位ブロック。
      // 生成器を通すことで関数定義が gen の定義一覧に登録される。
      if (typeof mlcModBlockTypes === 'function' && mlcModBlockTypes().includes(top.type)) return; // どのイベントにもつながっていないMODブロックは動かさない
      out += gen.blockToCode(top) || '';
      return;
    }

    if (!mlcStackIsImperative(top)) return; // 宣言的な経路が担当する

    const first = top.getNextBlock();
    const body = first ? gen.blockToCode(first) : '';
    if (!String(body).trim()) return;

    hasImperative = true;
    out += _mlcWrapTrigger(spec, top, body) + '\n';
  });

  // 変数宣言と関数定義を先頭に付けてから、仕上げ（async化・名前の復元）をする
  let code = _mlcPolish(gen.finish(out), workspace).trim();
  if (!code) return '';
  // 「くり返す（条件）」は1フレームに1周にする（キーを押している間などに、命令が1フレームで何千回も走らないように）
  const everyFrame = workspace.getAllBlocks(false).filter(b => b.type === 'controls_whileUntil').map(b => JSON.stringify(b.id) + ': true');
  if (everyFrame.length) code = 'mlcLoopEvery = Object.assign(mlcLoopEvery, { ' + everyFrame.join(', ') + ' });\n' + code;

  // Capture this simulation so delayed blocks cannot affect a replay or another project.
  const runtime = MLC_JS_RUNTIME + (typeof mlcModBlocksRuntimeFor === 'function' ? mlcModBlocksRuntimeFor(workspace) : '');
  if (code.includes('wamCommand?.(') || code.includes('wamGet(')) {
    // 命令は、物理演算が動いていない・対象が無いときに黙って消えず、警告を出す
    const guard = 'var wamCommandRaw = wamCommand;\n'
      + 'wamCommand = function (action, cls) {\n'
      + '  var i = wamInfo && wamInfo();\n'
      + '  if (!i) { mlcWarn("物理演算が動いていません。物理演算の命令は、キャンバスタブ（プレビュー）や書き出したページで動いている間だけ効きます"); return; }\n'
      + '  if (cls && !i.bodies[cls]) { mlcWarn("物理演算の対象「" + cls + "」が見つかりません（図形が無い、または物理演算を設定していません）"); return; }\n'
      + '  return wamCommandRaw.apply(null, arguments);\n'
      + '};\n';
    return '(function(wamCommand, wamInfo){\n' + runtime + '\n' + guard + code
      + '\n})(function () { var s = document.querySelector("#mlc-stage"); return s && s.wamPhysics ? s.wamPhysics.apply(s, arguments) : undefined; }, function () { var s = document.querySelector("#mlc-stage"); return s && s.wamPhysicsInfo ? s.wamPhysicsInfo() : null; });\n';
  }
  return (hasImperative ? runtime + '\n\n' : '') + code + '\n';
}
