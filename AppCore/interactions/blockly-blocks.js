// ══════════════════════════════════════════════════════════════
// Trigger→Animation/Action: Blocklyのブロック定義と変換
//   ブロックの組み方は「トリガー(帽子) → その下にアクションを繋ぐ」。
//
//   アクションは4分類:
//     action   … 状態を1つ変える（拡大・ぼかし・傾け…）
//     entrance … 出現演出。開始状態を params.from に持つ
//     exit     … 退場演出。消えた状態で止まる
//     loop     … ずっと繰り返す演出。時間の欄は1周の秒数になる
//
//     [ボタン▾ をクリックしたとき]
//       └ [まる▾ を 1.5 倍にする  0.4秒 ease-out▾]
//
//   ワークスペース → InteractionRule[] の変換は、Blockly標準のコード生成器で
//   テキストを作って読み直すのではなく、ブロックのフィールド値を直接読む
//   （構造化データ→構造化データ。テキストを介さないぶん壊れにくい）。
//
//   ブロックはSPECテーブル駆動。parts に「文字列(ラベル)」か
//   「フィールド定義」を並べるだけで1種類増やせる。
//     { el: 'NAME' }                      … 図形のドロップダウン
//     { num: 'NAME', def, min, max, step } … 数値入力
//     { menu: 'NAME', options: [[表示, 値]] } … 選択
//     { text: 'NAME', def }                … 文字入力（URLなど）
// ══════════════════════════════════════════════════════════════

// 制御構造の中でだけ意味を持つブロック（CSSでは表現できないのでJS生成側で扱う）
//   group: ツールボックスでの置き場所（'time' = 時間、'page' = ページ操作）
// 物理演算の対象を指すクラス名。グループ（'grp:<id>'）は 'grp-…'、図形は 'el-…'
function mlcPhysCls(id) {
  const raw = String(id || '');
  return raw.startsWith('grp:') ? 'grp-' + safeCssIdent(raw.slice(4)) : 'el-' + safeCssIdent(raw);
}
function mlcPhysicsOptions() {
  const options = mlcShapeDropdownOptionsAll();
  const classes = new Set(wamBodies().map(item => item.cls));
  const ids = new Set(options.map(([,id]) => id).filter(id => id && classes.has(mlcPhysCls(id))));
  const bodies = options.filter(([,id])=>ids.has(id));
  // Keep missing targets inert instead of silently selecting the first other body on load.
  const current = this?.wamSavedId || this?.getValue?.();
  if (current && !ids.has(current)) bodies.push(['対象外・削除済み ('+String(current).slice(-4)+')',current]);
  return bodies.length ? bodies : [['（未設定）','']];
}

function physicsVector(y,limit,step) {
  return ['X', {num:'X',def:0,min:-limit,max:limit,step},
          'Y', {num:'Y',def:y,min:-limit,max:limit,step}];
}

const MLC_FLOW_BLOCKS = {
  mlc_physics_drag: {group:'physics',command:'drag',parts:[{physics:'TARGET_EL'},'をつかんで投げられるようにする'],
    tooltip:'ページ表示時につなぎます。固定中の物体は先に固定を解除してください。'},
  mlc_physics_explode: {group:'physics',command:'explode',parts:[{physics:'TARGET_EL'},'を中心に爆発　半径',
    {num:'X',def:300,min:1,max:5000,step:1},'px　強さ',{num:'Y',def:900,min:1,max:3000,step:1}],
    tooltip:'近くの動く物体を外向きに押し出します。中心にした物体自身は動きません（押されません）。押したい物体は、別の物体を中心に爆発させてください。'},
  mlc_physics_damage: {group:'physics',command:'damage',parts:[{physics:'TARGET_EL'},'に',{num:'X',def:20,min:1,max:10000,step:1},'ダメージを与える'],
    tooltip:'素材と物理演算で耐久力を1以上に設定してください。'},
  mlc_physics_repair: {group:'physics',command:'repair',parts:[{physics:'TARGET_EL'},'の耐久力と欠けを修復する'],
    tooltip:'位置を保って修復します。全壊した物体は「初期状態に戻す」で復元します。'},
  mlc_physics_strength: {group:'physics',command:'strength',parts:[{physics:'TARGET_EL'},'の素材の強度を',{num:'X',def:100,min:1,max:10000,step:1},'にする'],
    tooltip:'質量と強度による破壊判定に切り替えます。値が大きいほど壊れにくくなります。'},
  mlc_physics_threshold: {group:'physics',command:'threshold',parts:[{physics:'TARGET_EL'},'の自動破壊速度を',{num:'X',def:600,min:0,max:5000,step:1},'px/秒にする'],
    tooltip:'0で自動破壊を無効にします。ガラスは設定値の40%でひびが入ります。'},
  mlc_physics_crack: {group:'physics',command:'crack',parts:[{physics:'TARGET_EL'},'にひびを入れる']},
  mlc_physics_cut: {group:'physics',command:'cut',parts:[{physics:'TARGET_EL'},'から',{physics:'OTHER_EL'},'へのロープを',{num:'X',def:50,min:1,max:99,step:1},'% で切る'],
    tooltip:'最初の物体から指定した割合に最も近い節で切ります。再接続するにはロープをつなぎ直します。'},
  mlc_physics_break: {group:'physics',command:'break',parts:[{physics:'TARGET_EL'},'を破壊する'],
    tooltip:'破片は3秒で消えます。物理の初期状態に戻すブロックで復元できます。'},
  mlc_physics_spring: {group:'physics',command:'spring',parts:[{physics:'TARGET_EL'},'と',{physics:'OTHER_EL'},
    'をバネでつなぐ　自然長',{num:'X',def:150,min:1,max:5000,step:1},'px　硬さ',{num:'Y',def:4,min:1,max:100,step:1},'%']},
  mlc_physics_rope: {group:'physics',command:'rope',parts:[{physics:'TARGET_EL'},'と',{physics:'OTHER_EL'},
    'をロープでつなぐ　長さ',{num:'X',def:200,min:1,max:5000,step:1},'px']},
  mlc_physics_unlink: {group:'physics',command:'unlink',parts:[{physics:'TARGET_EL'},'のバネ・ロープをすべて外す']},
  mlc_physics_gravity: {group:'physics', command:'gravity', parts:['重力を', ...physicsVector(1,5,0.1),'にする'],
    tooltip:'全体の重力。Y は下が正、上が負。X と Y がともに 0 なら無重力です。'},
  mlc_physics_velocity: {group:'physics', command:'velocity', parts:[{physics:'TARGET_EL'},'の速度を',...physicsVector(-600,3000,1),'にする'],
    tooltip:'単位は px/秒。右と下が正です。固定中は先に固定を解除してください。'},
  mlc_physics_kick: {group:'physics', command:'kick', parts:[{physics:'TARGET_EL'},'の速度に',...physicsVector(-400,3000,1),'を加える'],
    tooltip:'現在の速度に加算します（px/秒）。上向きに跳ばすには Y を負にします。'},
  mlc_physics_fix: {group:'physics',command:'fix',parts:[{physics:'TARGET_EL'},'をその場に固定する']},
  mlc_physics_release: {group:'physics',command:'release',parts:[{physics:'TARGET_EL'},'の固定を解除する']},
  mlc_physics_reset: {group:'physics',command:'reset',parts:[{physics:'TARGET_EL'},'の位置・角度・固定を初期状態に戻す']},

  // ── RC3: 素材・質量・耐久力・力・ロープの見た目 ──
  mlc_physics_material: {group:'physics',command:'material',parts:[{physics:'TARGET_EL'},'の素材を',
    {menu:'MATERIAL',options:'WAM_MATERIAL_OPTIONS'},'に変える'],
    tooltip:'見た目と、反発・摩擦・密度・強度をその素材の標準にします。「初期状態に戻す」で元の素材に戻ります。'},
  mlc_physics_mass: {group:'physics',command:'mass',parts:[{physics:'TARGET_EL'},'の質量を',{num:'X',def:10,min:0,max:10000,step:0.5},'にする（0で自動）'],
    tooltip:'相対値です。大きいほど動かしにくく、ぶつかった相手を強く押します。'},
  mlc_physics_density: {group:'physics',command:'density',parts:[{physics:'TARGET_EL'},'の密度を',{num:'X',def:40,min:1,max:100,step:1},'%にする'],
    tooltip:'質量を自動にしているときの重さの元です。'},
  mlc_physics_friction: {group:'physics',command:'friction',parts:[{physics:'TARGET_EL'},'の摩擦を',{num:'X',def:50,min:0,max:100,step:1},'%にする']},
  mlc_physics_bounce: {group:'physics',command:'bounce',parts:[{physics:'TARGET_EL'},'の反発を',{num:'X',def:50,min:0,max:100,step:1},'%にする']},
  mlc_physics_durability: {group:'physics',command:'durability',parts:[{physics:'TARGET_EL'},'の耐久力を',{num:'X',def:100,min:0,max:10000,step:1},'にする（満タンにする）'],
    tooltip:'最大値と現在の値の両方を決めます。0にすると耐久力なし（一撃で壊れる設定）になります。'},
  mlc_physics_heal: {group:'physics',command:'heal',parts:[{physics:'TARGET_EL'},'の耐久力を',{num:'X',def:20,min:1,max:10000,step:1},'回復する'],
    tooltip:'満タンになると、ひび・欠けも元に戻ります。'},
  mlc_physics_partial: {group:'physics',command:'partial',parts:[{physics:'TARGET_EL'},'を部分的に壊す（ひび＋欠け）'],
    tooltip:'角が欠けて、当たり判定と質量も変わります。全部は壊れません。'},
  mlc_physics_force: {group:'physics',command:'force',parts:[{physics:'TARGET_EL'},'に力を加える',...physicsVector(-500,50000,10),],
    tooltip:'瞬間的に押します。質量が大きいほど動きません（力1000で質量25の物体が秒速約400px）。'},
  mlc_physics_torque: {group:'physics',command:'torque',parts:[{physics:'TARGET_EL'},'に回転力',{num:'X',def:500,min:-100000,max:100000,step:10},'を加える（＋で右回り）'],
    tooltip:'回転する設定の物体だけに効きます。'},
  mlc_physics_spin: {group:'physics',command:'spin',parts:[{physics:'TARGET_EL'},'の角速度を',{num:'X',def:180,min:-3600,max:3600,step:5},'度/秒にする'],
    tooltip:'＋で右回り。回転しない設定の物体には効きません。'},
  mlc_physics_lock: {group:'physics',command:'lock',parts:[{physics:'TARGET_EL'},'の動き方を',
    {menu:'MODE',options:[['自由','free'],['回転しない','norot'],['左右にだけ動く（回転しない）','h'],['上下にだけ動く（回転しない）','v'],['その場で回るだけ','pin']]},'にする'],
    tooltip:'自由=ふつうに動く／回転しない=位置は自由で傾かない／左右・上下=レールの上だけを動く／その場で回るだけ=位置は動かず回転だけする。「初期状態に戻す」で自由に戻ります。'},
  mlc_physics_pause: {group:'physics',command:'pausePhysics',parts:['物理演算を一時停止する'],
    tooltip:'物体の動きが止まります。「再開する」までそのままです。'},
  mlc_physics_resume: {group:'physics',command:'resumePhysics',parts:['物理演算を再開する']},
  mlc_physics_rope_style: {group:'physics',command:'ropeStyle',parts:[{physics:'TARGET_EL'},'と',{physics:'OTHER_EL'},'のロープ　太さ',
    {num:'X',def:6,min:1,max:24,step:1},'px　色',{menu:'COLOR',options:[['麻色','#eab878'],['赤','#e05252'],['青','#4a90e2'],['黒','#222222'],['白','#f2f2f2'],['金','#e6b93a'],['緑','#4caf6a']]}],
    tooltip:'ロープをつなぐ前でも後でも設定できます。つなぎ直しても引き継がれます。'},
  mlc_physics_spring_tune: {group:'physics',command:'springTune',parts:[{physics:'TARGET_EL'},'と',{physics:'OTHER_EL'},'のバネ　硬さ',
    {num:'X',def:4,min:1,max:100,step:1},'%　減衰',{num:'Y',def:5,min:0,max:100,step:1},'%'],
    tooltip:'硬いほど強く引き戻し、減衰が大きいほど揺れがすぐ収まります。'},

  mlc_wait: { group: 'time', parts: [{ num: 'SEC', def: 0.5, min: 0, max: 600, step: 0.05 }, '秒待つ'] },
  mlc_wait_frame: { group: 'time', parts: ['次のフレームまで待つ'],
    tooltip: '画面が1回描き直されるまで待ちます（約1/60秒）。くり返しの中に置くと「1フレームに1回」の動きになります。' },
  mlc_reset: { group: 'time', parts: [{ el: 'TARGET_EL' }, 'を元に戻す'] },
  mlc_scroll_to: { group: 'page', parts: [{ el: 'TARGET_EL' }, 'までスクロールする'] },
  mlc_scroll_top: { group: 'page', parts: ['ページの先頭へ戻る'] },
  mlc_open_url: {
    group: 'page',
    parts: ['リンク', { text: 'URL', def: 'https://example.com' }, ' を開く']
  }
};

const MLC_FLOW_COLOUR = { time: 20, page: 260, physics: 175 };

// アクションの分類ごとのブロックの色
const MLC_CATEGORY_COLOUR = { action: 210, entrance: 160, exit: 340, loop: 120 };
const MLC_VALUE_COLOUR = 230; // 値ブロック（計算と同じ色）

// ── 値ブロック（数を返す）────────────────────────────────────
// 動きのブロックに直接は挿せないが、分岐・繰り返し・変数・計算と
// 組み合わせて「500pxより下までスクロールしていたら…」が書ける。
// 読むのはその場の値なので、「◯秒ごとに」やスクロール系のトリガーと
// 合わせて使う。
const MLC_VALUE_BLOCKS = {
  mlc_value_scroll_px: {
    parts: ['スクロールしたpx'],
    tooltip: 'ページの先頭から、今どれだけ下へスクロールしたか（px）。先頭は0',
    toCode: () => 'window.scrollY'
  },
  mlc_value_scroll_pages: {
    parts: ['スクロールしたページ数',
      { menu: 'MODE', options: [['（整数）', 'floor'], ['（小数あり）', 'raw']] }],
    tooltip: '画面1つ分を1ページとして、今どれだけスクロールしたか。先頭は0。'
      + '「小数あり」は1.5ページぶんのような途中の値も返します。',
    toCode: b => (b.getFieldValue('MODE') === 'raw'
      ? '(window.scrollY / window.innerHeight)'
      : 'Math.floor(window.scrollY / window.innerHeight)')
  },
  mlc_value_screen_height: {
    parts: ['画面の高さ(px)'],
    tooltip: '見ている人の画面1つ分の高さ。1ページの長さと同じです',
    toCode: () => 'window.innerHeight'
  }
};

// ── 入力（マウス・キー・位置）を調べる「はい/いいえ」「数」ブロック ─────────────
// 「もし」「かつ/または」「ではない」「比較」とそのまま組み合わせられる。読むのはその時点の状態。
const MLC_KEY_OPTIONS = [['Enter', 'enter'], ['スペース', ' '], ['↑', 'arrowup'], ['↓', 'arrowdown'], ['←', 'arrowleft'], ['→', 'arrowright'],
  ['Shift', 'shift'], ['Ctrl', 'control'], ['Esc', 'escape'], ...'abcdefghijklmnopqrstuvwxyz'.split('').map(c => [c.toUpperCase(), c]),
  ...'0123456789'.split('').map(c => [c, c])];
const MLC_INPUT_BLOCKS = {
  mlc_in_mouse_down: { bool: true, parts: ['マウスのボタンが押されている'], tooltip: 'マウスのボタンを押している間は「はい」。',
    toCode: () => 'mlcInput.down' },
  mlc_in_key_hit: { bool: true, parts: [{ menu: 'KEY', options: MLC_KEY_OPTIONS }, 'キーが押された瞬間'], tooltip: '押した瞬間に1回だけ「はい」。押しっぱなしでは続きません（押している間ずっと、なら「キーが押されている」）。',
    toCode: b => 'mlcKeyHit(' + JSON.stringify(b.getFieldValue('KEY')) + ')' },
  mlc_in_key_down: { bool: true, parts: [{ menu: 'KEY', options: MLC_KEY_OPTIONS }, 'キーが押されている'], tooltip: 'そのキーを押している間は「はい」。',
    toCode: b => 'mlcKey(' + JSON.stringify(b.getFieldValue('KEY')) + ')' },
  mlc_in_pointer_over: { bool: true, parts: ['マウスポインターが', { el: 'TARGET_EL' }, 'の上にある'], tooltip: 'ポインターが図形に重なっている間は「はい」。',
    toCode: b => 'mlcPointerOver(' + JSON.stringify(interactionTargetSelector(b.getFieldValue('TARGET_EL'))) + ')' },
  mlc_in_touching: { bool: true, parts: [{ el: 'TARGET_EL' }, 'が', { el: 'OTHER_EL' }, 'に触れている'], tooltip: '2つの図形が重なっている間は「はい」（図形を囲む四角形で判定）。',
    toCode: b => 'mlcTouching(' + JSON.stringify(interactionTargetSelector(b.getFieldValue('TARGET_EL'))) + ', ' + JSON.stringify(interactionTargetSelector(b.getFieldValue('OTHER_EL'))) + ')' },
  mlc_in_mouse_x: { parts: ['マウスのX座標'], tooltip: 'キャンバス（ページ）の左端からの位置(px)。', toCode: () => 'mlcInput.x' },
  mlc_in_mouse_y: { parts: ['マウスのY座標'], tooltip: 'キャンバス（ページ）の上端からの位置(px)。', toCode: () => 'mlcInput.y' }
};
function defineMlcInputBlocks() {
  if (typeof Blockly === 'undefined') return;
  Object.entries(MLC_INPUT_BLOCKS).forEach(([type, spec]) => {
    Blockly.Blocks[type] = {
      init: function () {
        _mlcAppendParts(this, this.appendDummyInput(), spec.parts);
        this.setOutput(true, spec.bool ? 'Boolean' : 'Number');
        this.setColour(MLC_VALUE_COLOUR);
        this.setTooltip(spec.tooltip || '');
      }
    };
  });
}

// ── RC3: 物理の値を読むブロック ─────────────────────────────
// 分岐・比較・変数・計算とそのまま組み合わせられる。読むのはその時点の値。
// 対象の図形が消えている・物理の対象外のときは、数は0、はい/いいえは「いいえ」になる。
function _wamGetCode(key) {
  // グループ（'grp:…'）も指せる。'el-' を決め打ちすると、グループの値は常に0になってしまう
  return b => 'wamGet(' + JSON.stringify(key) + ', ' + JSON.stringify(mlcPhysCls(b.getFieldValue('TARGET_EL') || '')) + ')';
}
const MLC_PHYSICS_VALUE_BLOCKS = {
  mlc_pvalue_health: { text:'現在の耐久力', key:'health', tooltip:'いまの耐久力。耐久力を設定していない物体は0。' },
  mlc_pvalue_maxhealth: { text:'最大耐久力', key:'maxHealth' },
  mlc_pvalue_healthpct: { text:'耐久力の割合(%)', key:'percent', tooltip:'満タンが100、全壊が0。耐久力のない物体は100。' },
  mlc_pvalue_mass: { text:'現在の質量', key:'mass', tooltip:'固定中も、動くときの質量を返します。' },
  mlc_pvalue_speed: { text:'現在の速さ(px/秒)', key:'speed' },
  mlc_pvalue_vx: { text:'X方向の速度(px/秒)', key:'vx', tooltip:'右が＋' },
  mlc_pvalue_vy: { text:'Y方向の速度(px/秒)', key:'vy', tooltip:'下が＋' },
  mlc_pvalue_angle: { text:'現在の角度(度)', key:'angle' },
  mlc_pvalue_spin: { text:'角速度(度/秒)', key:'spin' },
  mlc_pvalue_hitspeed: { text:'直前の衝突の強さ(px/秒)', key:'lastSpeed', tooltip:'いちばん最近の衝突の、ぶつかる速さ。' },
  mlc_pvalue_hitenergy: { text:'直前の衝突エネルギー', key:'lastEnergy', tooltip:'質量と速さから計算した相対値。「素材の強度」と比べられます。' },
  mlc_pvalue_x: { text:'現在のX座標', key:'x' },
  mlc_pvalue_y: { text:'現在のY座標', key:'y' },
  mlc_pvalue_broken: { text:'は破壊されている', key:'broken', bool:true },
  mlc_pvalue_fixed: { text:'は固定されている', key:'fixed', bool:true }
};
function defineMlcPhysicsValueBlocks() {
  if (typeof Blockly === 'undefined') return;
  Object.entries(MLC_PHYSICS_VALUE_BLOCKS).forEach(([type, spec]) => {
    Blockly.Blocks[type] = {
      init: function () {
        const input = this.appendDummyInput();
        _mlcAppendParts(this, input, [{ physics: 'TARGET_EL' }, spec.bool ? spec.text : 'の' + spec.text]);
        this.setOutput(true, spec.bool ? 'Boolean' : 'Number');
        this.setColour(MLC_VALUE_COLOUR);
        this.setTooltip(spec.tooltip || '');
      }
    };
  });
}

// 動きの緩急。cubic-bezier / linear() はそのままCSSに書ける形にしてある。
//   行き過ぎて戻る … 目標を少し超えてから戻る（ポップな印象）
//   ばね           … 減衰するばね y(t)=1-e^(-6.5t)cos(11.5t) を22点で近似
//   勢いよく飛ぶ   … いったん引いてから飛び出す
const MLC_EASING_OPTIONS = [
  ['なめらか(出だし速め)', 'ease-out'],
  ['なめらか', 'ease'],
  ['ゆっくり始まる', 'ease-in'],
  ['ゆっくり始まり終わる', 'ease-in-out'],
  ['一定速度', 'linear'],
  ['行き過ぎて戻る', 'cubic-bezier(0.34, 1.56, 0.64, 1)'],
  ['勢いよく飛び出す', 'cubic-bezier(0.36, 0, 0.66, -0.56)'],
  ['ばねのように揺れて止まる',
    'linear(0, 0.355, 0.722, 0.999, 1.152, 1.197, 1.17, 1.11, 1.048, 1.001, 0.974,'
    + ' 0.967, 0.971, 0.981, 0.992, 1, 1.004, 1.006, 1.005, 1.003, 1.001, 1, 1)'],
  ['カクカク（5段階）', 'steps(5, end)']
];

// 動きの指定は「横◯px 縦◯px」に統一する。
//   横: 右が＋ / 左が−
//   縦: 下が＋ / 上が−
// 動かす向きと量を1か所で読めるようにするため、方向メニューは使わない。
function _mlcMoveParts(label, defDx, defDy, tail) {
  return [{ el: 'TARGET_EL' }, label,
    ' 横', { num: 'DX', def: defDx, min: -4000, max: 4000, step: 1 }, 'px',
    ' 縦', { num: 'DY', def: defDy, min: -4000, max: 4000, step: 1 }, 'px', tail];
}

function _mlcMoveValues(b) {
  return { dx: Number(b.getFieldValue('DX')), dy: Number(b.getFieldValue('DY')) };
}

// ── 変形（パワポのモーフのように、別の図形の形へ寄せる）──────────
// 対象idから、位置・大きさ・角度を取り出す。グループにも対応する。
function _mlcShapeGeometry(targetId) {
  const raw = String(targetId || '');
  if (!raw || typeof shapes === 'undefined') return null;

  if (raw.startsWith('grp:')) {
    const gid = raw.slice(4);
    const b = typeof getGroupBounds === 'function' ? getGroupBounds(gid) : null;
    return b ? { x: b.x, y: b.y, w: b.w, h: b.h, rot: 0 } : null;
  }
  const s = shapes.find(sh => sh.id === raw);
  if (!s || typeof getBounds !== 'function') return null;
  const b = getBounds(s);
  return { x: b.x, y: b.y, w: b.w, h: b.h, rot: Number(s.rot) || 0 };
}

// 「AをBの位置・大きさに」の差分を、移動・回転・伸ばしの3つに分けて返す。
// 行き先が見つからないときは、何も動かない値を返す（ブロックを置いた直後や、
// 目印の図形を消したあとでも、生成が壊れないように）。
function _mlcMorphActions(block) {
  const from = _mlcShapeGeometry(block.getFieldValue('TARGET_EL'));
  const to = _mlcShapeGeometry(block.getFieldValue('TO_EL'));
  const round = (v, d) => Math.round(v * d) / d;

  let dx = 0, dy = 0, sx = 1, sy = 1, deg = 0;
  const missingRef = !(from && to && from.w > 0 && from.h > 0);
  if (!missingRef) {
    dx = round((to.x + to.w / 2) - (from.x + from.w / 2), 1);
    dy = round((to.y + to.h / 2) - (from.y + from.h / 2), 1);
    sx = round(to.w / from.w, 1000);
    sy = round(to.h / from.h, 1000);
    deg = round(to.rot - from.rot, 10);
  }
  return [
    // 行き先が見つからないときは印を付けて、コーディングタブで知らせる
    { type: 'move', params: missingRef ? { dx, dy, missingRef } : { dx, dy } },
    { type: 'stretch', params: { sx, sy } },
    { type: 'rotate', params: { deg } }
  ];
}

// ── トリガー ─────────────────────────────────────────────────
//   noElement: トリガー元の図形を持たないもの（ページ表示・キー入力）。
//   この場合は繋がれたアクションの対象図形をトリガー元として扱う。
const MLC_TRIGGER_BLOCKS = {
  mlc_when_collision: {trigger:'collision', parts:[{physics:'TRIGGER_EL'},'が衝突したとき'],
    tooltip:'他の物体やページの端に触れ始めたときに実行します。'},
  // ── RC3: 物理イベント（常に命令的なコードで動く）──
  mlc_when_broken: {trigger:'broken', physics:true, parts:[{physics:'TRIGGER_EL'},'が破壊されたとき'],
    tooltip:'全壊したときに1回実行します。'},
  mlc_when_chipped: {trigger:'chipped', physics:true, parts:[{physics:'TRIGGER_EL'},'が部分的に壊れたとき（欠けたとき）'],
    tooltip:'角が欠けるたびに実行します。'},
  mlc_when_cracked: {trigger:'cracked', physics:true, parts:[{physics:'TRIGGER_EL'},'にひびが入ったとき']},
  mlc_when_repaired: {trigger:'repaired', physics:true, parts:[{physics:'TRIGGER_EL'},'が修復されたとき'],
    tooltip:'「初期状態に戻す」や耐久力の全回復でも実行されます。'},
  mlc_when_health_below: {trigger:'healthbelow', physics:true, parts:[{physics:'TRIGGER_EL'},'の耐久力が',{num:'X',def:30,min:1,max:100,step:1},'%以下になったとき'],
    tooltip:'下回った瞬間に1回だけ実行します。修復して上回ると、また実行できるようになります。'},
  mlc_when_rope_cut: {trigger:'ropecut', physics:true, parts:[{physics:'TRIGGER_EL'},'につながるロープが切れたとき']},
  mlc_when_collide_pair: {trigger:'collidepair', physics:true, parts:[{physics:'TRIGGER_EL'},'が',{physics:'OTHER_EL'},'に衝突したとき'],
    tooltip:'この2つが触れ合ったときだけ実行します。'},
  mlc_when_grabbed: {trigger:'grabbed', physics:true, parts:[{physics:'TRIGGER_EL'},'をつかんだとき'],
    tooltip:'「つかんで投げられるようにする」を設定した物体が対象です。'},
  mlc_when_released: {trigger:'released', physics:true, parts:[{physics:'TRIGGER_EL'},'を離したとき']},
  mlc_when_click: {
    trigger: 'click', toggleMode: 'toggle',
    parts: [{ el: 'TRIGGER_EL' }, 'をクリックしたとき']
  },
  mlc_when_hover: {
    trigger: 'hover', toggleMode: 'hold',
    parts: [{ el: 'TRIGGER_EL' }, 'にマウスを乗せている間']
  },
  mlc_when_touch: {
    trigger: 'touch', toggleMode: 'once', imperative: true,
    parts: ['マウスポインターが', { el: 'TRIGGER_EL' }, 'に触れたとき'],
    tooltip: 'ポインターが図形に入った瞬間に1回動きます（触れるたびに動きます）。タッチ画面では指が触れたときです。'
  },
  mlc_when_overlap: {
    trigger: 'overlap', toggleMode: 'once', imperative: true,
    parts: [{ el: 'TRIGGER_EL' }, 'が', { el: 'OTHER_EL' }, 'に触れたとき'],
    tooltip: '2つの図形が重なった瞬間に1回動きます（離れてからもう一度重なると、また動きます）。判定は図形を囲む四角形で行うので、回転した図形では少し広めです。物理演算の衝突は「物理イベント」の「衝突したとき」を使います。'
  },
  mlc_when_inview: {
    trigger: 'inview', toggleMode: 'toggle',
    parts: [{ el: 'TRIGGER_EL' }, 'が画面に入ったとき']
  },
  mlc_when_load: {
    trigger: 'load', toggleMode: 'once', noElement: true,
    parts: ['ページが表示されたとき']
  },
  mlc_when_key: {
    trigger: 'key', toggleMode: 'toggle', noElement: true,
    parts: [{ menu: 'KEY', options: [['Enter', 'Enter'], ['スペース', ' '], ['↑', 'ArrowUp'], ['↓', 'ArrowDown'], ['←', 'ArrowLeft'], ['→', 'ArrowRight']] }, 'キーが押されたとき'],
    toTriggerParams: b => ({ key: b.getFieldValue('KEY') })
  },
  mlc_when_dblclick: {
    trigger: 'dblclick', toggleMode: 'toggle',
    parts: [{ el: 'TRIGGER_EL' }, 'をダブルクリックしたとき']
  },
  // 押している間だけ（CSSの :active）。指を離すと自動で戻る。
  mlc_when_press: {
    trigger: 'press', toggleMode: 'hold',
    parts: [{ el: 'TRIGGER_EL' }, 'を押している間']
  },
  mlc_when_scroll: {
    trigger: 'scroll', toggleMode: 'toggle', noElement: true,
    parts: ['ページを', { num: 'PX', def: 200, min: 0, max: 20000, step: 10 }, 'px スクロールしたとき'],
    toTriggerParams: b => ({ px: Number(b.getFieldValue('PX')) })
  },
  // 画面1つ分を「1ページ」として、その倍数を通過するたびに切り替わる
  mlc_when_scroll_page: {
    trigger: 'scrollpage', toggleMode: 'toggle', noElement: true,
    parts: [{ num: 'PAGES', def: 1, min: 0.1, max: 50, step: 0.1 }, 'ページごとにスクロールしたとき'],
    toTriggerParams: b => ({ pages: Number(b.getFieldValue('PAGES')) })
  },
  // スクロールに合わせて、動きの途中が進む（止めると途中で止まる）
  mlc_when_scroll_view: {
    trigger: 'scrollview', toggleMode: 'scrub',
    parts: [{ el: 'TRIGGER_EL' }, 'が画面を通り過ぎるのに合わせて'],
    tooltip: 'その図形が画面に入ってから出ていくまでの進み具合で、下の動きが進みます。'
      + '時間ではなくスクロール量で進むので、止めれば途中で止まります。'
  },
  mlc_when_scroll_progress: {
    trigger: 'scrollprogress', toggleMode: 'scrub', noElement: true,
    parts: ['ページのスクロールに合わせて'],
    tooltip: 'ページ全体のスクロール量（先頭で0%、最後で100%）で下の動きが進みます。'
  },
  // スクロールするたびに見直す。「もし スクロールしたpx > ◯ なら」のように
  // 分岐と組み合わせて使う。動きのブロックを直接つないだ場合は
  // 「少しでもスクロールしていたら」という意味になる。
  mlc_when_scroll_any: {
    trigger: 'scrollany', toggleMode: 'toggle', noElement: true,
    parts: ['スクロールするたびに'],
    tooltip: '分岐と組み合わせて使います。'
      + '例: もし「スクロールしたページ数」＝1 なら → 拡大する'
  },
  mlc_when_timer: {
    trigger: 'timer', toggleMode: 'toggle', noElement: true,
    parts: [{ num: 'SEC', def: 2, min: 0.1, max: 600, step: 0.1 }, '秒ごとに'],
    toTriggerParams: b => ({ sec: Number(b.getFieldValue('SEC')) })
  }
};

// ── アクション ───────────────────────────────────────────────
//   category: 'action'(通常) / 'entrance'(出現演出。開始状態fromを持つ)
const MLC_ACTION_BLOCKS = {
  mlc_action_scale: {
    action: 'scale', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'を', { num: 'TO', def: 1.2, min: 0, max: 20, step: 0.1 }, '倍にする'],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  mlc_action_fade: {
    action: 'fade', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'の濃さを', { num: 'TO', def: 0.3, min: 0, max: 1, step: 0.05 }, 'にする'],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  mlc_action_move: {
    action: 'move', category: 'action',
    parts: _mlcMoveParts('を', 100, 0, ' 動かす'),
    toParams: _mlcMoveValues
  },
  mlc_action_rotate: {
    action: 'rotate', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'を', { num: 'DEG', def: 45, min: -3600, max: 3600, step: 1 }, '度 回す'],
    toParams: b => ({ deg: Number(b.getFieldValue('DEG')) })
  },
  mlc_action_show: {
    action: 'show', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'を表示する'],
    toParams: () => ({})
  },
  mlc_action_hide: {
    action: 'hide', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'を隠す'],
    toParams: () => ({})
  },
  // パワポの「変形」に近いもの。行き先の図形を目印にして、
  // 位置・大きさ・角度をまとめて合わせにいく。
  // 目印はレイヤーパネルで非表示にしておける（位置だけ使われる）。
  mlc_action_morph: {
    action: 'move', category: 'action', duration: 0.8, easing: 'ease-in-out',
    parts: [{ el: 'TARGET_EL' }, 'を', { el: 'TO_EL', includeHidden: true }, 'の位置・大きさに変形する'],
    tooltip: '行き先の図形を目印にして、位置・大きさ・角度をまとめて合わせます。'
      + '目印はレイヤーパネルで非表示にしておけます。',
    toActions: _mlcMorphActions
  },
  mlc_action_skew: {
    action: 'skew', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'を 横', { num: 'DX', def: 10, min: -80, max: 80, step: 1 },
      ' 縦', { num: 'DY', def: 0, min: -80, max: 80, step: 1 }, ' 度 傾ける'],
    toParams: b => ({ dx: Number(b.getFieldValue('DX')), dy: Number(b.getFieldValue('DY')) })
  },
  mlc_action_flip: {
    action: 'flip', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'を', { menu: 'AXIS', options: [['左右', 'x'], ['上下', 'y']] }, 'に反転する'],
    toParams: b => (b.getFieldValue('AXIS') === 'y' ? { x: 1, y: -1 } : { x: -1, y: 1 })
  },
  mlc_action_blur: {
    action: 'blur', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'を', { num: 'TO', def: 4, min: 0, max: 50, step: 0.5 }, 'px ぼかす'],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  mlc_action_brightness: {
    action: 'brightness', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'の明るさを', { num: 'TO', def: 1.4, min: 0, max: 5, step: 0.1 }, '倍にする'],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  mlc_action_grayscale: {
    action: 'grayscale', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'を白黒にする 強さ', { num: 'TO', def: 1, min: 0, max: 1, step: 0.05 }],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  mlc_action_saturate: {
    action: 'saturate', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'の鮮やかさを', { num: 'TO', def: 1.6, min: 0, max: 5, step: 0.1 }, '倍にする'],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  mlc_action_hue: {
    action: 'hue', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'の色合いを', { num: 'DEG', def: 90, min: -360, max: 360, step: 5 }, '度 ずらす'],
    toParams: b => ({ deg: Number(b.getFieldValue('DEG')) })
  },
  mlc_action_glow: {
    action: 'glow', category: 'action',
    parts: [{ el: 'TARGET_EL' }, 'に', { num: 'TO', def: 12, min: 0, max: 100, step: 1 }, 'px の影をつける'],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  // 出現演出: 開始状態(from)を持つので、ページ表示や画面内進入と組み合わせる
  mlc_action_fade_in: {
    action: 'fade', category: 'entrance',
    parts: [{ el: 'TARGET_EL' }, 'をフェードインさせる'],
    toParams: () => ({ to: 1, from: { to: 0 } })
  },
  // ずれた位置から元の位置へ滑り込ませる（既定は40px下から）
  mlc_action_slide_in: {
    action: 'slide', category: 'entrance',
    parts: _mlcMoveParts('を', 0, 40, ' の所から出す'),
    toParams: b => ({ dx: 0, dy: 0, from: _mlcMoveValues(b) })
  },
  mlc_action_zoom_in: {
    action: 'scale', category: 'entrance',
    parts: [{ el: 'TARGET_EL' }, 'を大きくしながら出す'],
    toActions: () => ([
      { type: 'scale', params: { to: 1, from: { to: 0.6 } } },
      { type: 'fade', params: { to: 1, from: { to: 0 } } }
    ])
  },
  mlc_action_pop_in: {
    action: 'scale', category: 'entrance', duration: 0.5,
    parts: [{ el: 'TARGET_EL' }, 'をポンと出す'],
    toActions: () => ([{ type: 'scale', params: { to: 1, from: { to: 0 } } }])
  },
  mlc_action_rotate_in: {
    action: 'rotate', category: 'entrance', duration: 0.6,
    parts: [{ el: 'TARGET_EL' }, 'を回しながら出す'],
    toActions: () => ([
      { type: 'rotate', params: { deg: 0, from: { deg: -180 } } },
      { type: 'fade', params: { to: 1, from: { to: 0 } } }
    ])
  },
  mlc_action_flip_in: {
    action: 'flip', category: 'entrance', duration: 0.6,
    parts: [{ el: 'TARGET_EL' }, 'をめくって出す'],
    toActions: () => ([{ type: 'flip', params: { x: 1, y: 1, from: { x: -1, y: 1 } } }])
  },
  mlc_action_blur_in: {
    action: 'blur', category: 'entrance', duration: 0.7,
    parts: [{ el: 'TARGET_EL' }, 'をぼやけから出す'],
    toActions: () => ([
      { type: 'blur', params: { to: 0, from: { to: 12 } } },
      { type: 'fade', params: { to: 1, from: { to: 0 } } }
    ])
  },

  // 退場演出: 出現の逆。終わった状態（消えた状態）を保つ。
  mlc_action_fade_out: {
    action: 'fade', category: 'exit',
    parts: [{ el: 'TARGET_EL' }, 'をフェードアウトさせる'],
    toParams: () => ({ to: 0 })
  },
  mlc_action_zoom_out: {
    action: 'scale', category: 'exit',
    parts: [{ el: 'TARGET_EL' }, 'を縮めて消す'],
    toActions: () => ([
      { type: 'scale', params: { to: 0.6 } },
      { type: 'fade', params: { to: 0 } }
    ])
  },
  mlc_action_slide_out: {
    action: 'slide', category: 'exit',
    parts: _mlcMoveParts('を', 0, 80, ' 動かして消す'),
    toActions: b => ([
      { type: 'slide', params: _mlcMoveValues(b) },
      { type: 'fade', params: { to: 0 } }
    ])
  },

  // ずっと繰り返す演出。時間の欄は「1周にかかる秒数」になる。
  mlc_loop_pulse: {
    action: 'pulse', category: 'loop', duration: 1.2, easing: 'ease-in-out',
    parts: [{ el: 'TARGET_EL' }, 'をふわふわ拡大縮小させる 最大',
      { num: 'TO', def: 1.1, min: 0.1, max: 5, step: 0.05 }, '倍'],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  mlc_loop_spin: {
    action: 'spin', category: 'loop', duration: 2, easing: 'linear',
    parts: [{ el: 'TARGET_EL' }, 'をくるくる回し続ける 1周',
      { num: 'DEG', def: 360, min: -3600, max: 3600, step: 10 }, '度'],
    toParams: b => ({ deg: Number(b.getFieldValue('DEG')) })
  },
  mlc_loop_float: {
    action: 'float', category: 'loop', duration: 2.4, easing: 'ease-in-out',
    parts: _mlcMoveParts('を', 0, -12, ' まで ゆらゆら動かす'),
    toParams: _mlcMoveValues
  },
  mlc_loop_shake: {
    action: 'shake', category: 'loop', duration: 0.5, easing: 'ease-in-out',
    parts: _mlcMoveParts('を', 8, 0, ' の幅で 揺らし続ける'),
    toParams: _mlcMoveValues
  },
  mlc_loop_swing: {
    action: 'swing', category: 'loop', duration: 1.6, easing: 'ease-in-out',
    parts: [{ el: 'TARGET_EL' }, 'を振り子のように揺らす',
      { num: 'DEG', def: 8, min: 1, max: 180, step: 1 }, '度'],
    toParams: b => ({ deg: Number(b.getFieldValue('DEG')) })
  },
  mlc_loop_blink: {
    action: 'blink', category: 'loop', duration: 1, easing: 'ease-in-out',
    parts: [{ el: 'TARGET_EL' }, 'を点滅させる いちばん薄いとき',
      { num: 'TO', def: 0.2, min: 0, max: 1, step: 0.05 }],
    toParams: b => ({ to: Number(b.getFieldValue('TO')) })
  },
  // 線に沿って動かす。ペンや直線で描いた線を軌道として使う。
  // 線はレイヤーパネルで非表示にしておける（形だけが使われる）。
  mlc_loop_path: {
    action: 'path', category: 'loop', duration: 3, easing: 'linear',
    parts: [{ el: 'TARGET_EL' }, 'を', { line: 'PATH_EL' }, 'に沿って動かす'],
    tooltip: 'ペンや直線で描いた線を軌道にします。線はレイヤーパネルで非表示にしておけます。'
      + '「くり返し 1回」にすれば、一度だけ通ります。',
    toActions: _mlcPathActions
  },
  mlc_loop_bounce: {
    action: 'bounce', category: 'loop', duration: 1, easing: 'ease-out',
    parts: _mlcMoveParts('を', 0, -20, ' まで 跳ねさせる'),
    toParams: _mlcMoveValues
  }
};

// 図形のドロップダウン候補。Blocklyは空配列を許さないのでフォールバックを返す。
//   includeHidden: 非表示の図形も候補に入れる。
//     「変形」の行き先のように、見た目ではなく位置だけを使う欄で必要になる
//     （目印を非表示にしておきたいことが多いため）。
function mlcShapeDropdownOptions(includeHidden) {
  if (typeof ensureShapeIds === 'function') ensureShapeIds();
  const list = (typeof shapes !== 'undefined' ? shapes : []) || [];
  const opts = [];

  // グループは1つのオブジェクトとして選べるようにする
  // （拡大・移動などがグループ全体にまとまって効く）
  const groupCounts = new Map();
  list.forEach(s => {
    if (!s.groupId || (s.hidden && !includeHidden)) return;
    groupCounts.set(s.groupId, (groupCounts.get(s.groupId) || 0) + 1);
  });
  groupCounts.forEach((count, gid) => {
    opts.push([typeof groupLabel === 'function' ? groupLabel(gid, count) : 'グループ ' + count + '個 (' + String(gid).slice(-4) + ')', 'grp:' + gid]);
  });

  list.filter(s => includeHidden || !s.hidden).forEach(s => {
    const label = (s.name || s.type)
      + (s.groupId ? '（グループ内）' : '')
      + (s.hidden ? '（非表示）' : '')
      + ' (' + String(s.id || '').slice(-4) + ')';
    opts.push([label, String(s.id)]);
  });

  return opts.length ? opts : [['(図形がありません)', '']];
}

// ── 軌道（線に沿って動かす）────────────────────────────────
// 軌道に使えるのは線として描いたもの。目印にすることが多いので非表示も出す。
const MLC_PATH_SHAPE_TYPES = ['pen', 'line', 'brush'];
const MLC_PATH_MAX_POINTS = 36; // CSSに書くコマ数の上限（多すぎても見た目は変わらない）

function mlcLineDropdownOptions() {
  const list = (typeof shapes !== 'undefined' ? shapes : []) || [];
  const opts = list
    .filter(s => MLC_PATH_SHAPE_TYPES.includes(s.type))
    .map(s => [(s.name || s.type) + (s.hidden ? '（非表示）' : '') + ' (' + String(s.id || '').slice(-4) + ')', String(s.id)]);
  return opts.length ? opts : [['(線がありません)', '']];
}

// 線の形から、通る点を取り出す（多すぎるときは間引く）
function _mlcLinePoints(shape) {
  if (!shape) return [];
  if (shape.type === 'line') {
    return [{ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 }];
  }
  const pts = Array.isArray(shape.pts) ? shape.pts : [];
  if (pts.length <= MLC_PATH_MAX_POINTS) return pts.slice();
  const out = [];
  for (let i = 0; i < MLC_PATH_MAX_POINTS; i++) {
    out.push(pts[Math.round((i / (MLC_PATH_MAX_POINTS - 1)) * (pts.length - 1))]);
  }
  return out;
}

// 「AをBの線に沿って動かす」。線の上の点を、Aの中心からのずれに直して持つ。
// ずれで持つので、あとから図形を動かしても軌道の形は崩れない。
function _mlcPathActions(block) {
  const from = _mlcShapeGeometry(block.getFieldValue('TARGET_EL'));
  const lineId = block.getFieldValue('PATH_EL');
  const line = (typeof shapes !== 'undefined' ? shapes : []).find(s => s.id === lineId);
  const pts = _mlcLinePoints(line);
  // 線が見つからない（消された・まだ選んでいない）ときは印を付ける
  if (!from || pts.length < 2) return [{ type: 'path', params: { points: [], missingRef: true } }];

  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  const points = pts.map(p => [Math.round(p.x - cx), Math.round(p.y - cy)]);
  return [{ type: 'path', params: { points } }];
}

// 非表示の図形も含めた候補（Blocklyへは関数のまま渡すので、別名で用意する）
function mlcShapeDropdownOptionsAll() {
  return mlcShapeDropdownOptions(true);
}

// parts の並びをブロックの入力行に流し込む
function _mlcAppendParts(block, input, parts) {
  parts.forEach(part => {
    if (typeof part === 'string') { input.appendField(part); return; }
    if (part.__checkbox) { input.appendField(new Blockly.FieldCheckbox(part.__checkbox.def ? 'TRUE' : 'FALSE'), part.__checkbox.checkbox); return; }
    if (part.physics) {
      const field = new Blockly.FieldDropdown(mlcPhysicsOptions);
      const load = field.loadState;
      field.loadState = function(value) {
        this.wamSavedId = value;
        try { load.call(this,value); } finally { delete this.wamSavedId; }
      };
      input.appendField(field,part.physics);
      return;
    }
    if (part.line) { input.appendField(new Blockly.FieldDropdown(mlcLineDropdownOptions), part.line); return; }
    if (part.el) {
      const options = part.includeHidden ? mlcShapeDropdownOptionsAll : mlcShapeDropdownOptions;
      input.appendField(new Blockly.FieldDropdown(options), part.el);
      return;
    }
    if (part.num) { input.appendField(new Blockly.FieldNumber(part.def, part.min, part.max, part.step), part.num); return; }
    if (part.menu) {
      const options = part.options === 'WAM_MATERIAL_OPTIONS'
        ? Object.entries(wamMaterials).map(([k, m]) => [m.name, k]) : part.options;
      input.appendField(new Blockly.FieldDropdown(options), part.menu);
      return;
    }
    if (part.text) { input.appendField(new Blockly.FieldTextInput(part.def || ''), part.text); return; }
  });
}

// トリガーブロック1個ぶんの定義。defineMlcBlocks() の一括登録と、
// MODが後から1個だけ足す registerMlcTriggerBlock() の両方から呼ばれる。
function _mlcDefineTriggerBlock(type, spec) {
  if (spec.modDefine) { spec.modDefine(type); return; } // MODの独自イベントブロック（blocks_api.js）
  Blockly.Blocks[type] = {
    init: function () {
      _mlcAppendParts(this, this.appendDummyInput(), spec.parts);
      this.setNextStatement(true, null);
      this.setColour(45);
      this.setTooltip(spec.tooltip || 'この下につないだ動きが実行されます');
    }
  };
}

// アクションブロック1個ぶんの定義。上と同じ理由で分けてある。
function _mlcDefineActionBlock(type, spec) {
  Blockly.Blocks[type] = {
    init: function () {
      _mlcAppendParts(this, this.appendDummyInput(), spec.parts);
      // ずっと動く系にとっての「時間」は1周にかかる秒数なので、そう見せる
      this.appendDummyInput()
        .appendField(spec.category === 'loop' ? '1周' : '時間')
        .appendField(new Blockly.FieldNumber(spec.duration ?? 0.4, 0, 60, 0.05), 'DURATION')
        .appendField('秒 遅れ')
        .appendField(new Blockly.FieldNumber(0, 0, 60, 0.05), 'DELAY')
        .appendField('秒')
        .appendField(new Blockly.FieldDropdown(MLC_EASING_OPTIONS), 'EASING')
        .appendField('ずらし')
        .appendField(new Blockly.FieldNumber(0, 0, 10, 0.05), 'STAGGER')
        .appendField('秒');
      if (spec.easing) this.setFieldValue(spec.easing, 'EASING');
      // ずっと動く系だけ、くり返し方を選べるようにする
      if (spec.category === 'loop') {
        this.appendDummyInput()
          .appendField('くり返し')
          .appendField(new Blockly.FieldNumber(0, 0, 9999, 1), 'REPEAT')
          .appendField('回（0でずっと）')
          .appendField(new Blockly.FieldDropdown([['片道', 'normal'], ['往復', 'alternate']]), 'DIRECTION');
      }
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setColour(MLC_CATEGORY_COLOUR[spec.category] ?? MLC_CATEGORY_COLOUR.action);
      this.setTooltip(spec.tooltip || (spec.category === 'loop'
        ? 'トリガーがクリックなら「動き出す/止まる」の切り替えになります'
        : '動かす対象は、トリガーとは別の図形も選べます'));
    }
  };
}

function defineMlcBlocks() {
  if (typeof Blockly === 'undefined') return;
  defineMlcFlowBlocks();
  defineMlcValueBlocks();
  defineMlcPhysicsValueBlocks();
  defineMlcInputBlocks();

  Object.entries(MLC_TRIGGER_BLOCKS).forEach(([type, spec]) => _mlcDefineTriggerBlock(type, spec));
  Object.entries(MLC_ACTION_BLOCKS).forEach(([type, spec]) => _mlcDefineActionBlock(type, spec));
  if (typeof mlcModBlocksDefineAll === 'function') mlcModBlocksDefineAll(); // MODの独自ブロックと「MOD未導入」の印
}

// ══════════════════════════════════════════════════════════════
// MODからのブロック追加
//   MOD は既存のトリガー/アクションの語彙（INTERACTION_TRIGGER_TYPES /
//   INTERACTION_ACTION_TYPES）に乗った「新しい見た目・新しい組み合わせ」の
//   ブロックだけを追加できる。中身がCSS変数を1個増やすような全く新しい
//   アクション種別は対象外（コーディングタブ以外の広い範囲に手が入るため）。
//
//   登録したブロックは MLC_TRIGGER_BLOCKS / MLC_ACTION_BLOCKS に間借りする
//   ので、ツールボックス・CSS/JS生成・警告チェックなど既存の仕組みに
//   そのまま乗る（MOD側で追加の登録は要らない）。
//
//   window.AnimationApp.registerTriggerBlock / registerActionBlock から呼ばれる。
// ══════════════════════════════════════════════════════════════

// Blocklyが既に読み込み済み（コーディングタブを開いたことがある）なら、
// その場でブロック定義とツールボックスを更新する。
// MODは通常アプリ起動時＝Blocklyより先に読み込まれるので、大抵は
// defineMlcBlocks() の一括登録が後から拾ってくれるが、ZIP MODを
// コーディングタブを開いた後にインストールした場合はこちらが効く。
function _mlcRefreshBlockRegistration(type, kind) {
  if (typeof Blockly === 'undefined') return;
  if (kind === 'trigger') _mlcDefineTriggerBlock(type, MLC_TRIGGER_BLOCKS[type]);
  else _mlcDefineActionBlock(type, MLC_ACTION_BLOCKS[type]);
  if (typeof mlcBlocklyWorkspace !== 'undefined' && mlcBlocklyWorkspace) {
    try { mlcBlocklyWorkspace.updateToolbox(mlcToolboxJson()); }
    catch (e) { console.warn('[MOD] ツールボックスの更新に失敗しました', e); }
  }
}

// MODのトリガーブロックを追加する。
//   spec: {
//     trigger,       必須。INTERACTION_TRIGGER_TYPES のいずれか（click/hover/scroll等）
//     toggleMode,    必須。INTERACTION_TOGGLE_MODES のいずれか（once/hold/toggle/scrub）
//     noElement,     省略可。true なら「どの図形で」を持たない（load/timer等と同じ扱い）
//     parts,         必須。ブロックの見た目（_mlcAppendParts と同じ書式）
//     tooltip,       省略可。ツールチップ文言
//     toTriggerParams(block)  省略可。trigger.params を組み立てる関数
//   }
function registerMlcTriggerBlock(type, spec) {
  if (!type || typeof type !== 'string') {
    console.warn('[MOD] registerTriggerBlock: type（ブロックの識別子）が必要です');
    return false;
  }
  if (MLC_TRIGGER_BLOCKS[type] || MLC_ACTION_BLOCKS[type] || MLC_FLOW_BLOCKS[type] || MLC_VALUE_BLOCKS[type]) {
    console.warn('[MOD] registerTriggerBlock: 既に使われている type です: ' + type
      + '（MOD間で重ならない名前にしてください。例: "mod_<あなたのMOD名>_..."）');
    return false;
  }
  if (!spec || !INTERACTION_TRIGGER_TYPES.includes(spec.trigger)) {
    console.warn('[MOD] registerTriggerBlock: trigger が未対応です: ' + spec?.trigger
      + '（' + INTERACTION_TRIGGER_TYPES.join(' / ') + ' のいずれかを指定してください）');
    return false;
  }
  if (!INTERACTION_TOGGLE_MODES.includes(spec.toggleMode)) {
    console.warn('[MOD] registerTriggerBlock: toggleMode が未対応です: ' + spec.toggleMode
      + '（' + INTERACTION_TOGGLE_MODES.join(' / ') + ' のいずれかを指定してください）');
    return false;
  }
  if (!Array.isArray(spec.parts) || !spec.parts.length) {
    console.warn('[MOD] registerTriggerBlock: parts（ブロックの見た目）が必要です: ' + type);
    return false;
  }

  MLC_TRIGGER_BLOCKS[type] = { ...spec };
  _mlcRefreshBlockRegistration(type, 'trigger');
  return true;
}

// MODのアクションブロックを追加する。
//   spec: {
//     action,        必須。INTERACTION_ACTION_TYPES のいずれか（scale/move/fade等）。
//                    toActions で複数のアクションに展開する場合も、代表として1つ指定する。
//     category,      省略可。'action'(既定) / 'entrance' / 'exit' / 'loop'
//     duration,      省略可。時間欄の既定値（秒）
//     easing,        省略可。動きの緩急欄の既定値
//     parts,         必須。ブロックの見た目（_mlcAppendParts と同じ書式）
//     tooltip,       省略可。ツールチップ文言
//     toParams(block)   省略可。action 用の params を組み立てる関数
//     toActions(block)  省略可。複数のアクション [{type, params}, ...] を組み立てる関数
//                        （toParams と toActions のどちらか一方は必須）
//   }
function registerMlcActionBlock(type, spec) {
  if (!type || typeof type !== 'string') {
    console.warn('[MOD] registerActionBlock: type（ブロックの識別子）が必要です');
    return false;
  }
  if (MLC_TRIGGER_BLOCKS[type] || MLC_ACTION_BLOCKS[type] || MLC_FLOW_BLOCKS[type] || MLC_VALUE_BLOCKS[type]) {
    console.warn('[MOD] registerActionBlock: 既に使われている type です: ' + type
      + '（MOD間で重ならない名前にしてください。例: "mod_<あなたのMOD名>_..."）');
    return false;
  }
  if (!spec || !INTERACTION_ACTION_TYPES.includes(spec.action)) {
    console.warn('[MOD] registerActionBlock: action が未対応です: ' + spec?.action
      + '（' + INTERACTION_ACTION_TYPES.join(' / ') + ' のいずれかを指定してください）');
    return false;
  }
  if (!Array.isArray(spec.parts) || !spec.parts.length) {
    console.warn('[MOD] registerActionBlock: parts（ブロックの見た目）が必要です: ' + type);
    return false;
  }
  if (typeof spec.toParams !== 'function' && typeof spec.toActions !== 'function') {
    console.warn('[MOD] registerActionBlock: toParams か toActions のどちらかが必要です: ' + type);
    return false;
  }

  MLC_ACTION_BLOCKS[type] = { ...spec };
  _mlcRefreshBlockRegistration(type, 'action');
  return true;
}

// 値ブロック。数を返すだけなので、置ける場所はBlockly側が決めてくれる。
function defineMlcValueBlocks() {
  if (typeof Blockly === 'undefined') return;
  Object.entries(MLC_VALUE_BLOCKS).forEach(([type, spec]) => {
    Blockly.Blocks[type] = {
      init: function () {
        _mlcAppendParts(this, this.appendDummyInput(), spec.parts);
        this.setOutput(true, 'Number');
        this.setColour(MLC_VALUE_COLOUR);
        this.setTooltip(spec.tooltip || '');
      }
    };
  });
}

function defineMlcFlowBlocks() {
  if (typeof Blockly === 'undefined') return;
  Object.entries(MLC_FLOW_BLOCKS).forEach(([type, spec]) => {
    Blockly.Blocks[type] = {
      init: function () {
        _mlcAppendParts(this, this.appendDummyInput(), spec.parts);
        this.setPreviousStatement(true, null);
        this.setNextStatement(true, null);
        if (spec.tooltip) this.setTooltip(spec.tooltip);
        this.setColour(MLC_FLOW_COLOUR[spec.group] ?? 20);
      }
    };
  });
}

const MLC_PHYSICS_TOOLBOX = {
  motion: ['mlc_physics_drag','mlc_physics_gravity','mlc_physics_velocity','mlc_physics_kick','mlc_physics_force','mlc_physics_torque',
    'mlc_physics_spin','mlc_physics_lock','mlc_physics_explode','mlc_physics_fix','mlc_physics_release','mlc_physics_reset','mlc_physics_pause','mlc_physics_resume'],
  events: ['mlc_when_collision','mlc_when_collide_pair','mlc_when_broken','mlc_when_chipped','mlc_when_cracked','mlc_when_repaired',
    'mlc_when_health_below','mlc_when_rope_cut','mlc_when_grabbed','mlc_when_released'],
  material: ['mlc_physics_material','mlc_physics_mass','mlc_physics_density','mlc_physics_friction','mlc_physics_bounce'],
  destruction: ['mlc_physics_damage','mlc_physics_repair','mlc_physics_durability','mlc_physics_heal','mlc_physics_partial','mlc_physics_break',
    'mlc_physics_crack','mlc_physics_strength','mlc_physics_threshold'],
  links: ['mlc_physics_spring','mlc_physics_rope','mlc_physics_cut','mlc_physics_unlink','mlc_physics_rope_style','mlc_physics_spring_tune'],
  info: Object.keys(MLC_PHYSICS_VALUE_BLOCKS)
};

function mlcToolboxJson() {
  const blocksIn = (table, pred) => Object.entries(table)
    .filter(([, spec]) => (pred ? pred(spec) : true))
    .map(([type]) => ({ kind: 'block', type }));
  const b = types => types.map(type => ({ kind: 'block', type }));

  return {
    kind: 'categoryToolbox',
    contents: [
      { kind: 'category', name: 'トリガー', colour: '45', contents: blocksIn(MLC_TRIGGER_BLOCKS) },
      { kind: 'category', name: 'アクション', colour: String(MLC_CATEGORY_COLOUR.action), contents: blocksIn(MLC_ACTION_BLOCKS, s => s.category === 'action') },
      { kind: 'category', name: '出現', colour: String(MLC_CATEGORY_COLOUR.entrance), contents: blocksIn(MLC_ACTION_BLOCKS, s => s.category === 'entrance') },
      { kind: 'category', name: '退場', colour: String(MLC_CATEGORY_COLOUR.exit), contents: blocksIn(MLC_ACTION_BLOCKS, s => s.category === 'exit') },
      { kind: 'category', name: 'ずっと動く', colour: String(MLC_CATEGORY_COLOUR.loop), contents: blocksIn(MLC_ACTION_BLOCKS, s => s.category === 'loop') },
      // 物理演算は用途ごとに6つに分ける（ブロックIDは変えない。置き場所だけ）
      { kind: 'category', name: '物理演算', colour: String(MLC_FLOW_COLOUR.physics), contents: b(MLC_PHYSICS_TOOLBOX.motion) },
      { kind: 'category', name: '物理イベント', colour: '45', contents: b(MLC_PHYSICS_TOOLBOX.events) },
      { kind: 'category', name: 'マテリアル', colour: '300', contents: b(MLC_PHYSICS_TOOLBOX.material) },
      { kind: 'category', name: '破壊・耐久力', colour: '0', contents: b(MLC_PHYSICS_TOOLBOX.destruction) },
      { kind: 'category', name: 'ロープ・バネ', colour: '35', contents: b(MLC_PHYSICS_TOOLBOX.links) },
      { kind: 'category', name: '物理情報', colour: String(MLC_VALUE_COLOUR), contents: b(MLC_PHYSICS_TOOLBOX.info) },
      { kind: 'category', name: '入力', colour: String(MLC_VALUE_COLOUR), contents: b(Object.keys(MLC_INPUT_BLOCKS)) },
      { kind: 'category', name: '時間', colour: String(MLC_FLOW_COLOUR.time), contents: blocksIn(MLC_FLOW_BLOCKS, s => s.group === 'time') },
      { kind: 'category', name: 'ページ', colour: String(MLC_FLOW_COLOUR.page),
        contents: blocksIn(MLC_FLOW_BLOCKS, s => s.group === 'page').concat(blocksIn(MLC_VALUE_BLOCKS)) },
      // MODが registerCategory / blocks.register で足したカテゴリ
      ...(typeof mlcModBlocksToolbox === 'function' ? mlcModBlocksToolbox() : []),
      // ここから下はBlockly標準のブロック（分岐・繰り返し・計算・変数・関数）
      { kind: 'category', name: '分岐', colour: '210', contents: b(['controls_if', 'logic_compare', 'logic_operation', 'logic_negate', 'logic_boolean']) },
      { kind: 'category', name: '繰り返し', colour: '120', contents: [
        { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: { shadow: { type: 'math_number', fields: { NUM: 3 } } } } },
        { kind: 'block', type: 'controls_whileUntil' },
        { kind: 'block', type: 'controls_for', inputs: {
            FROM: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
            TO: { shadow: { type: 'math_number', fields: { NUM: 5 } } },
            BY: { shadow: { type: 'math_number', fields: { NUM: 1 } } } } },
        { kind: 'block', type: 'controls_flow_statements' }
      ] },
      { kind: 'category', name: '計算', colour: '230', contents: [
        { kind: 'block', type: 'math_number' },
        { kind: 'block', type: 'math_arithmetic' },
        { kind: 'block', type: 'math_random_int', inputs: {
            FROM: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
            TO: { shadow: { type: 'math_number', fields: { NUM: 100 } } } } },
        { kind: 'block', type: 'text' }
      ] },
      { kind: 'category', name: '変数', colour: '330', custom: 'VARIABLE' },
      { kind: 'category', name: '関数', colour: '290', custom: 'PROCEDURE' }
    ]
  };
}

// 「ページが表示されたとき」の中でスクロールの値を見ている組み方を見つける。
// 読み込んだ時の1回しか判定されないので、スクロールしても何も起きない。
// 黙って動かないと原因が分からないので、コーディングタブで知らせる。
function findScrollValueMisuse(ws) {
  const workspace = ws || (typeof mlcBlocklyWorkspace !== 'undefined' ? mlcBlocklyWorkspace : null);
  if (!workspace) return [];

  const scrollValues = ['mlc_value_scroll_px', 'mlc_value_scroll_pages'];
  const onceOnly = ['load', 'click', 'dblclick', 'key'];
  const warnings = [];

  workspace.getTopBlocks(true).forEach(top => {
    const spec = MLC_TRIGGER_BLOCKS[top.type];
    if (!spec || !onceOnly.includes(spec.trigger)) return;
    const uses = top.getDescendants(false).some(b => scrollValues.includes(b.type));
    if (!uses) return;
    warnings.push({
      kind: 'scroll-value-once',
      message: '「' + top.toString().split('\n')[0] + '」の中でスクロールの値を見ています。'
        + 'そのときの1回しか判定しないので、スクロールしても変わりません。'
        + 'トリガーを「スクロールするたびに」に変えてください。'
    });
  });
  return warnings;
}

// スクロール連動のトリガーに、繰り返しや分岐をつないでいる組み方を見つける。
// なめらかに進むのはCSSの仕事で、繰り返し・分岐が入ると命令的なコードになり、
// 「スクロールするたびに実行」に変わる。見た目が変わらず戸惑いやすいので知らせる。
function findScrubWithControlFlow(ws) {
  const workspace = ws || (typeof mlcBlocklyWorkspace !== 'undefined' ? mlcBlocklyWorkspace : null);
  if (!workspace) return [];

  const warnings = [];
  workspace.getTopBlocks(true).forEach(top => {
    const spec = MLC_TRIGGER_BLOCKS[top.type];
    if (!spec || spec.toggleMode !== 'scrub') return;
    if (!mlcStackIsImperative(top)) return;
    warnings.push({
      kind: 'scrub-imperative',
      message: '「' + top.toString().split('\n')[0] + '」に繰り返しや分岐をつないでいます。'
        + 'この場合はスクロール位置に合わせて少しずつ進むのではなく、'
        + '「スクロールするたびに実行」になります。'
        + 'なめらかに進めたいときは、動きのブロックを直接つないでください。'
    });
  });
  return warnings;
}

// ワークスペース → InteractionRule[]
//   ルールidはブロックidから決定的に作る。こうすると編集のたびに作り直しても
//   同じブロックには同じCSSクラス名が割り当てられ、再生成が冪等になる。
// トリガーの下に、アクション以外のブロック（分岐・繰り返し・変数・待つ等）が
// 含まれているか。含まれていれば、そのスタックはCSSだけでは表現できないので
// 命令的なJS（blockly-codegen.js）で駆動する。
function mlcStackIsImperative(top) {
  if (top.type === 'mlc_when_collision' || MLC_TRIGGER_BLOCKS[top.type]?.physics || MLC_TRIGGER_BLOCKS[top.type]?.imperative) return true;
  let b = top.getNextBlock();
  while (b) {
    if (!MLC_ACTION_BLOCKS[b.type]) return true;
    b = b.getNextBlock();
  }
  return false;
}

// アクションブロック → そのアクション用のCSSクラス名の元になるルールid
function mlcRuleIdForBlock(block) {
  return 'ir_' + String(block.id).replace(/[^a-zA-Z0-9_-]/g, '');
}

// 「ずらし」が指定されていて、対象がグループなら、メンバーごとのルールに分ける。
// 遅れを少しずつ増やすだけなので、出現・退場・ずっと動く のどれでも使える。
function _mlcStaggeredRules(opts, stagger) {
  const targetId = String(opts.targetId || '');
  if (!(stagger > 0) || !targetId.startsWith('grp:')) return [createInteractionRule(opts)];

  const members = (typeof getGroupMembers === 'function' ? getGroupMembers(targetId.slice(4)) : []) || [];
  const usable = members.filter(m => m && m.id && !m.hidden);
  if (usable.length < 2) return [createInteractionRule(opts)];

  return usable.map((m, i) => createInteractionRule({
    ...opts,
    id: opts.id + '_s' + i,
    targetId: m.id,
    delay: (Number(opts.delay) || 0) + stagger * i
  }));
}

function blocklyWorkspaceToInteractions(ws) {
  const rules = [];
  // 宣言的な経路で扱い終えたブロック。ルールidではなくブロックidで覚える
  // （「ずらし」でメンバーごとに分けると、ルールidが元のままではなくなるため）。
  const handledBlocks = new Set();
  if (!ws) return rules;

  ws.getTopBlocks(true).forEach(top => {
    const tSpec = MLC_TRIGGER_BLOCKS[top.type];
    if (!tSpec) return;

    // ページ表示・キー入力はトリガー元の図形を持たないので、
    // 動かす対象の図形をそのままトリガー元として扱う
    const triggerElementId = tSpec.noElement ? null : top.getFieldValue('TRIGGER_EL');
    if (!tSpec.noElement && !triggerElementId) return;
    const triggerParams = tSpec.toTriggerParams ? tSpec.toTriggerParams(top) : {};

    // 制御構造入りのスタックは、実行の順番や条件をJS側が決めるので
    // ここではリスナーを作らない。アクションのCSSは後段でまとめて用意する。
    if (mlcStackIsImperative(top)) return;

    let block = top.getNextBlock();
    while (block) {
      const aSpec = MLC_ACTION_BLOCKS[block.type];
      if (aSpec) {
        const targetId = block.getFieldValue('TARGET_EL');
        if (targetId) {
          handledBlocks.add(block.id);
          rules.push(..._mlcStaggeredRules({
            id: mlcRuleIdForBlock(block),
            triggerElementId: triggerElementId || targetId,
            targetId,
            triggerType: tSpec.trigger,
            triggerParams,
            toggleMode: tSpec.toggleMode,
            actionType: aSpec.action,
            actionParams: aSpec.toParams ? aSpec.toParams(block) : {},
            actions: aSpec.toActions ? aSpec.toActions(block) : null,
            duration: Number(block.getFieldValue('DURATION')),
            delay: Number(block.getFieldValue('DELAY')),
            easing: block.getFieldValue('EASING'),
            repeat: Number(block.getFieldValue('REPEAT')) || 0,
            direction: block.getFieldValue('DIRECTION') || 'normal'
          }, Number(block.getFieldValue('STAGGER')) || 0));
        }
      }
      block = block.getNextBlock();
    }
  });

  // 宣言的な経路で拾えなかったアクション（制御構造の中、関数定義の中など）にも
  // CSSルールだけは用意する。実行はJS側(blockly-codegen.js)が担当するので
  // リスナーは作らせない(jsDriven)。
  ws.getAllBlocks(false).forEach(block => {
    const aSpec = MLC_ACTION_BLOCKS[block.type];
    if (!aSpec) return;
    if (handledBlocks.has(block.id)) return;
    const id = mlcRuleIdForBlock(block);
    const targetId = block.getFieldValue('TARGET_EL');
    if (!targetId) return;

    const rule = createInteractionRule({
      id,
      triggerElementId: targetId,
      targetId,
      triggerType: 'click',
      toggleMode: 'toggle',
      actionType: aSpec.action,
      actionParams: aSpec.toParams ? aSpec.toParams(block) : {},
      actions: aSpec.toActions ? aSpec.toActions(block) : null,
      duration: Number(block.getFieldValue('DURATION')),
      delay: Number(block.getFieldValue('DELAY')),
      easing: block.getFieldValue('EASING'),
      repeat: Number(block.getFieldValue('REPEAT')) || 0,
      direction: block.getFieldValue('DIRECTION') || 'normal'
    });
    rule.jsDriven = true;
    rules.push(rule);
    handledBlocks.add(block.id);
  });

  return rules;
}
