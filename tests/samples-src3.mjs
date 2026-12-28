// ══════════════════════════════════════════════════════════════
// 追加サンプル（RC3）: 物理演算・マテリアル・破壊表現 17作品
//   examples/ にあった 7 作品（そのまま取り込み）+ 新規 10 作品。
//   物理の図形（長方形・円）は、素材と物理演算の設定を持たせている。
//   動きは Blockly のブロックだけで作っている。
// ══════════════════════════════════════════════════════════════
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rect, circ, text, ctext, project } from './samples-src.mjs';
export const SAMPLES3 = [];
const push = o => SAMPLES3.push(o);

// ── 取り込み（examples/*.mlc）───────────────────────────────
const EX = [
  ['material-lab', 1, 'material', ['素材', '見た目', '比較'], '素材ラボ',
    'ガラス・木・金属・ゴムなど素材ごとの見た目と物理の違いを並べて見比べる作品。素材を変えると、重さ・弾み・壊れ方が変わります。',
    ['素材を選ぶと見た目と物理が変わる', '素材と物理演算ダイアログの使い方']],
  ['physics-blocks', 1, 'physics', ['物理ブロック', '重力', '爆発'], '物理ブロック入門',
    'ブロックだけで重力・速度・爆発・固定を操作する入門作品。クリックやキーで物体を動かせます。',
    ['物理演算ブロックの基本', 'クリックやキーで物体を動かす']],
  ['physics-playground', 1, 'physics', ['物理', 'あそび', '重力'], '物理の遊び場',
    'ゴム・木・金属の球が弾む遊び場。つかんで投げたり、重力の向きを変えたりして遊べます。',
    ['弾み方の違い', 'つかんで投げる', '重力を変える']],
  ['rope-fracture', 2, 'physics', ['ロープ', '切断', '破壊'], 'ロープで吊った箱',
    'ロープで吊った箱を、ロープを切って落とし、衝撃で割る作品。ロープは好きな位置で切れます。',
    ['ロープでつなぐ・切る', '落下の衝撃で壊す']],
  ['glass-cut', 2, 'destruction', ['ガラス', 'ロープ', '破壊'], 'ガラス板を落とす',
    'ガラス板をロープで吊って、切ると落ちて砕ける作品。ひびの入り方と破片の飛び方に注目。',
    ['ガラスの破片', '落下の速さで壊れる']],
  ['mass-strength', 3, 'destruction', ['質量', '強度', '比較'], '重さと強さの比べっこ',
    '重さの違う球を同じ板に落とし、質量と素材の強度でどう壊れるかを比べる作品。',
    ['質量と衝撃の関係', '強度の設定']],
  ['durability', 3, 'destruction', ['耐久力', 'ひび', '欠け'], '耐久力とひび割れ',
    '衝撃を重ねるとひびが広がり、欠けて、最後に砕ける。耐久力のゲージで残りが見えます。',
    ['耐久力と残量ゲージ', 'ひび→欠け→全壊の進み方']]
];
for (const [id, level, category, tags, title, desc, learn] of EX) {
  const file = fileURLToPath(new URL('../examples/' + id + '.mlc', import.meta.url));
  const loaded = JSON.parse(fs.readFileSync(file, 'utf8'));
  push({ id, level, category, tags, title, desc, learn, project: { name: title, data: loaded.data } });
}

// ── 新規作品のための部品 ─────────────────────────────────────
// 素材ごとの（反発, 摩擦, 密度）。materials.js の wamMaterials と同じ値。
const MAT = { rubber: [86, 85, 24], steel: [18, 32, 95], glass: [8, 15, 55], wood: [34, 55, 18], stone: [5, 80, 68],
  brick: [6, 70, 62], plastic: [55, 35, 20], ceramic: [10, 30, 58], paper: [5, 60, 6], marble: [6, 25, 72], gold: [12, 30, 100],
  copper: [14, 35, 88], foam: [18, 55, 3], concrete: [4, 75, 70], carbon: [25, 40, 30] };
const phys = (s, kind, mode, o = {}) => {
  const [b, f, d] = MAT[kind] || [20, 40, 40];
  return { ...s, material: { kind, seed: o.seed || 32 }, physics: { mode, bounce: b / 100, friction: f / 100, density: d / 100, ...(o.p || {}) } };
};
const dyn = (s, kind, o) => phys(s, kind, 'dynamic', o);
const fix = (s, kind, o) => phys(s, kind, 'fixed', o);
let _bid = 0;
const bid = () => 'b' + (++_bid);
// ブロック: B(type, fields, ...次のブロック)
const B = (type, fields, ...rest) => {
  const blk = { type, id: bid(), fields };
  let next = null;
  for (const n of rest.reverse()) { if (next) n.next = { block: next }; next = n; }
  if (next) blk.next = { block: next };
  return blk;
};
const top = (blk, x, y) => ({ ...blk, x, y });
const when = (type, fields, y, ...acts) => top(B(type, fields, ...acts), 20, y);
const T = id => ({ TARGET_EL: id });
const proj = (title, shapes, rules, bg = '#0f172a') => project(title, { bg, shapes, rules });
const floor = (c = '#1e293b') => fix(rect('floor', '床', 0, 640, 1280, 80, { c }), 'concrete');
const walls = (c = '#1e293b') => [fix(rect('wallL', '左の壁', -40, 0, 40, 720, { c }), 'concrete'), fix(rect('wallR', '右の壁', 1280, 0, 40, 720, { c }), 'concrete')];
const head = (t, s) => [ctext('title', 'タイトル', 640, 36, t, { size: 38, c: '#f8fafc' }), ctext('sub', '説明', 640, 90, s, { size: 18, c: '#94a3b8' })];

// ── 1. ドミノ倒し ───────────────────────────────────────────
{
  const s = [...head('ドミノ倒し', '傾いた最初のドミノをクリックすると、ぱたぱたと倒れていきます'), floor()];
  const hues = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];
  for (let i = 0; i < 28; i++) {
    const d = rect('d' + i, 'ドミノ' + (i + 1), 100 + i * 40, 520, 12, 120, { c: hues[i % 8], rr: 3, rot: i === 0 ? 20 : 0 });
    s.push((i === 0 ? fix : dyn)(d, 'plastic', { p: { bounce: .05, friction: .7, density: .45 } }));
  }
  push({ id: 'domino', level: 1, category: 'physics', tags: ['ドミノ', '倒れる', 'クリック'], title: 'ドミノ倒し',
    desc: '28枚のドミノが並んでいます。傾いた最初の1枚をクリックすると、手を離したようにぱたぱたと倒れます。', learn: ['「固定を解除する」で動かし始める', '物体の摩擦と重さ'],
    project: proj('ドミノ倒し', s, [when('mlc_when_click', { TRIGGER_EL: 'd0' }, 20, B('mlc_physics_release', T('d0')))]) });
}

// ── 2. 振り子 ───────────────────────────────────────────────
{
  const s = [...head('振り子', 'ボールをつかんで離すと、ロープで吊られて揺れ続けます'), floor(),
    fix(circ('pin', '支点', 640, 150, 10, { c: '#94a3b8' }), 'steel'),
    dyn(circ('ball', '鉄の球', 440, 400, 44, { c: '#cbd5e1' }), 'steel', { p: { friction: .1, bounce: .3 } })];
  push({ id: 'pendulum', level: 1, category: 'physics', tags: ['振り子', 'ロープ', 'つかむ'], title: '振り子',
    desc: '支点から鉄の球をロープで吊った振り子。球をつかんで引っ張り、離すと揺れます。', learn: ['ロープでつなぐ', '「つかんで投げられる」'],
    project: proj('振り子', s, [when('mlc_when_load', {}, 20, B('mlc_physics_rope', { ...T('pin'), OTHER_EL: 'ball', X: 330 }), B('mlc_physics_drag', T('ball')))]) });
}

// ── 3. ニュートンのゆりかご ─────────────────────────────────
{
  const s = [...head('ニュートンのゆりかご', '左の球をつかんで持ち上げて離すと、反対側の球が跳ね上がります'), floor()];
  const blocks = [];
  for (let i = 0; i < 5; i++) {
    const x = 500 + i * 70, bx = i === 0 ? 330 : x, by = i === 0 ? 340 : 410;
    s.push(fix(circ('p' + i, '支点' + (i + 1), x, 170, 6, { c: '#64748b' }), 'steel'));
    s.push(dyn(circ('c' + i, '球' + (i + 1), bx, by, 34, { c: '#e2e8f0' }), 'steel', { p: { bounce: 1, friction: 0, density: .95 } }));
    blocks.push(B('mlc_physics_rope', { ...T('p' + i), OTHER_EL: 'c' + i, X: 240 }));
  }
  blocks.push(B('mlc_physics_drag', T('c0')));
  push({ id: 'newtons-cradle', level: 2, category: 'physics', tags: ['振り子', '衝突', 'ロープ'], title: 'ニュートンのゆりかご',
    desc: '5つの鉄の球を並べた、おなじみの振り子。端の球を引いて離すと、衝突が次々と伝わります。', learn: ['弾み(反発)の設定', 'ロープを5本つなぐ'],
    project: proj('ニュートンのゆりかご', s, [when('mlc_when_load', {}, 20, ...blocks)]) });
}

// ── 4. 崩れるレンガの壁 ─────────────────────────────────────
{
  const s = [...head('崩れるレンガの壁', '鉄球をクリックすると、壁に向かって飛んでいきます'), floor(), ...walls(),
    fix(circ('ball', '鉄球', 120, 560, 40, { c: '#cbd5e1' }), 'steel', { p: { mass: 60 } })];
  const rows = 8, cols = 7, bw = 80, bh = 40;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const off = r % 2 ? bw / 2 : 0, x = 560 + c * bw + off - (r % 2 ? 0 : 0);
    if (x + bw > 1240) continue;
    s.push(dyn(rect('br' + r + '_' + c, 'レンガ' + r + '-' + c, x, 640 - (r + 1) * bh, bw - 2, bh - 1, { c: '#b45309', rr: 0 }), 'brick',
      { p: { bounce: .06, friction: .7, durability: 60, damageMode: 'energy', strength: 150 } }));
  }
  push({ id: 'brick-wall', level: 2, category: 'destruction', tags: ['レンガ', '壁', '崩れる'], title: '崩れるレンガの壁',
    desc: 'レンガを積んだ壁に鉄球をぶつけます。当たった所からひびが入り、崩れ落ちます。', learn: ['耐久力(衝撃を受けると減る)', '固定→解除して動かす'],
    project: proj('崩れるレンガの壁', s, [when('mlc_when_click', { TRIGGER_EL: 'ball' }, 20, B('mlc_physics_release', T('ball')), B('mlc_physics_velocity', { ...T('ball'), X: 1800, Y: -100 }))]) });
}

// ── 5. バネのボタン ─────────────────────────────────────────
{
  const s = [...head('バネのボタン', 'ボタンをクリックすると、ぐっと押されてバネで戻ってきます'), floor(),
    fix(circ('anchor', 'バネの根元', 640, 170, 12, { c: '#94a3b8' }), 'steel'),
    dyn(rect('btn', 'ボタン', 540, 380, 200, 90, { c: '#ef4444', rr: 28 }), 'plastic', { p: { bounce: .3 } })];
  push({ id: 'spring-button', level: 1, category: 'physics', tags: ['バネ', 'ボタン', 'クリック'], title: 'バネのボタン',
    desc: 'バネで吊ったボタン。クリックで下に押すと、ぷるぷる揺れて戻ります。バネの硬さを変えて違いを試せます。', learn: ['バネでつなぐ(硬さ・減衰)', '速度を加える'],
    project: proj('バネのボタン', s, [
      when('mlc_when_load', {}, 20, B('mlc_physics_spring', { ...T('anchor'), OTHER_EL: 'btn', X: 200, Y: 2 }), B('mlc_physics_spring_tune', { ...T('anchor'), OTHER_EL: 'btn', X: 2, Y: 3 })),
      when('mlc_when_click', { TRIGGER_EL: 'btn' }, 200, B('mlc_physics_kick', { ...T('btn'), X: 0, Y: 900 }))]) });
}

// ── 6. 投げられるロゴ ───────────────────────────────────────
{
  const s = [...head('投げられるロゴ', 'ロゴのパーツをつかんで、投げたり積んだりして遊べます'), floor(), ...walls()];
  const parts = [['l1', 460, 300, 120, 120, '#ef4444', 'rubber', 'c'], ['l2', 600, 300, 150, 90, '#3b82f6', 'plastic', 'r'], ['l3', 780, 280, 90, 150, '#22c55e', 'wood', 'r'],
    ['l4', 600, 460, 100, 100, '#eab308', 'foam', 'r'], ['l5', 760, 470, 170, 80, '#a855f7', 'ceramic', 'r']];
  const blocks = [];
  for (const [id, x, y, w, h, c, m, k] of parts) {
    s.push(dyn(k === 'c' ? circ(id, 'ロゴ' + id, x + w / 2, y + h / 2, w / 2, { c }) : rect(id, 'ロゴ' + id, x, y, w, h, { c, rr: 16 }), m));
    blocks.push(B('mlc_physics_drag', T(id)));
  }
  push({ id: 'throwable-logo', level: 1, category: 'physics', tags: ['ロゴ', 'つかむ', '投げる'], title: '投げられるロゴ',
    desc: 'ロゴを作るカラフルなパーツを、つかんで投げられます。素材ごとに重さや弾みが違います。', learn: ['「つかんで投げられる」ブロック', '素材ごとの重さ・弾み'],
    project: proj('投げられるロゴ', s, [when('mlc_when_load', {}, 20, ...blocks)]) });
}

// ── 7. クリックで割れるガラスのタイトル ─────────────────────
{
  const s = [...head('', ''), ctext('big', 'タイトル', 640, 270, 'SHATTER', { size: 120, c: '#f8fafc' }), ctext('hint', 'ヒント', 640, 470, 'ガラスをクリックして割ってみよう', { size: 22, c: '#94a3b8' }),
    floor('#0b1220'), fix(rect('pane', 'ガラス板', 240, 200, 800, 260, { c: '#9bd7f5', rr: 6 }), 'glass', { p: { breakSpeed: 0 } })];
  s.splice(0, 2);
  push({ id: 'glass-title', level: 1, category: 'destruction', tags: ['ガラス', 'タイトル', 'クリック'], title: 'クリックで割れるガラスのタイトル',
    desc: 'タイトルの前に立てたガラス板。クリックすると砕けて、後ろの文字があらわれます。', learn: ['「壊す」ブロック', 'ガラスの砕け方'],
    project: proj('クリックで割れるガラスのタイトル', s, [when('mlc_when_click', { TRIGGER_EL: 'pane' }, 20, B('mlc_physics_break', T('pane')))]) });
}

// ── 8. 爆発するページ ───────────────────────────────────────
{
  const s = [floor('#0b1220'), ...walls(), fix(rect('bar', 'ヘッダー', 140, 60, 1000, 70, { c: '#334155', rr: 12 }), 'carbon'),
    ctext('hint', 'ヒント', 640, 680, '赤いボタンをクリックすると、ページが爆発します', { size: 20, c: '#94a3b8' })];
  const ids = ['bar'];
  const cols = ['#3b82f6', '#22c55e', '#f97316', '#a855f7', '#06b6d4', '#ec4899'];
  for (let i = 0; i < 6; i++) { const id = 'card' + i; ids.push(id); s.push(fix(rect(id, 'カード' + (i + 1), 160 + (i % 3) * 330, 160 + Math.floor(i / 3) * 190, 300, 160, { c: cols[i], rr: 16 }), i % 2 ? 'plastic' : 'wood')); }
  s.push(fix(circ('bomb', '爆発ボタン', 640, 580, 44, { c: '#ef4444' }), 'rubber'));
  push({ id: 'exploding-page', level: 2, category: 'destruction', tags: ['爆発', 'ページ', 'クリック'], title: '爆発するページ',
    desc: 'ふつうのWebページ風のレイアウトが、ボタンを押すと吹き飛びます。', learn: ['固定を解除する', '爆発ブロック'],
    project: proj('爆発するページ', s, [when('mlc_when_click', { TRIGGER_EL: 'bomb' }, 20, ...ids.map(i => B('mlc_physics_release', T(i))), B('mlc_physics_explode', { ...T('bomb'), X: 900, Y: 1300 }))]) });
}

// ── 9. 素材の耐久力くらべ ───────────────────────────────────
{
  const kinds = [['paper', '紙', '#f2efe4'], ['glass', 'ガラス', '#9bd7f5'], ['ceramic', '陶器', '#f1ece0'], ['wood', '木材', '#ab602b'], ['brick', 'レンガ', '#a8553d'], ['steel', '金属', '#a9b3c1']];
  const s = [...head('素材の耐久力くらべ', '「落とす」をクリックすると同じ球が落ち、素材ごとの壊れ方が比べられます（Enterキーで元に戻す）'), floor('#0b1220'),
    fix(rect('go', '落とすボタン', 560, 660, 160, 40, { c: '#22c55e', rr: 10 }), 'plastic')];
  const rel = [], rst = [];
  kinds.forEach(([k, n, c], i) => {
    const x = 90 + i * 190;
    s.push(fix(rect('pl' + i, n + 'の板', x, 470, 170, 28, { c, rr: 4 }), k, { p: { durability: 100, damageMode: 'energy', strength: undefined, meter: true } }));
    s.push(fix(circ('ba' + i, n + 'に落とす球', x + 85, 250, 34, { c: '#94a3b8' }), 'steel', { p: { mass: 10 } }));
    rel.push(B('mlc_physics_release', T('ba' + i)));
    rst.push(B('mlc_physics_reset', T('ba' + i)), B('mlc_physics_reset', T('pl' + i)));
  });
  s.push(ctext('go_t', '落とす', 640, 666, '落とす', { size: 20, c: '#052e16' }));
  for (const sh of s) if (sh.physics) delete sh.physics.strength;
  push({ id: 'material-durability', level: 2, category: 'material', tags: ['素材', '耐久力', '比較'], title: '素材の耐久力くらべ',
    desc: '紙・ガラス・陶器・木・レンガ・金属の板に、同じ鉄球を落として壊れ方を比べます。ゲージで残りの耐久力が見えます。', learn: ['素材ごとの強さの違い', '修復と初期化'],
    project: proj('素材の耐久力くらべ', s, [when('mlc_when_click', { TRIGGER_EL: 'go' }, 20, ...rel), when('mlc_when_key', { KEY: 'Enter' }, 220, ...rst)]) });
}

// ── 10. ロープで吊った看板 ──────────────────────────────────
{
  const s = [...head('ロープで吊った看板', '左右のピンをクリックすると、そのロープが切れます'), floor(),
    fix(circ('pinL', '左のピン', 440, 160, 16, { c: '#ef4444' }), 'steel'), fix(circ('pinR', '右のピン', 840, 160, 16, { c: '#3b82f6' }), 'steel'),
    dyn(rect('sign', '看板', 460, 340, 360, 130, { c: '#e6b93a', rr: 14 }), 'gold', { p: { friction: .6 } })];
  push({ id: 'rope-sign', level: 2, category: 'physics', tags: ['看板', 'ロープ', '切る'], title: 'ロープで吊った看板',
    desc: '2本のロープで吊った看板。片方を切ると片側だけでぶら下がり、両方切ると落ちます。', learn: ['ロープを切る', '2本でつなぐ'],
    project: proj('ロープで吊った看板', s, [
      when('mlc_when_load', {}, 20, B('mlc_physics_rope', { ...T('pinL'), OTHER_EL: 'sign', X: 340 }), B('mlc_physics_rope', { ...T('pinR'), OTHER_EL: 'sign', X: 340 })),
      when('mlc_when_click', { TRIGGER_EL: 'pinL' }, 200, B('mlc_physics_cut', { ...T('pinL'), OTHER_EL: 'sign', X: 50 })),
      when('mlc_when_click', { TRIGGER_EL: 'pinR' }, 330, B('mlc_physics_cut', { ...T('pinR'), OTHER_EL: 'sign', X: 50 }))]) });
}
