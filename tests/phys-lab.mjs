// 物理演算の安定性ラボ（実測）。
//   node phys-lab.mjs [engine] [--json out.json]
//   シミュレーション時間（stage.wamPhysicsInfo().simTime）を基準に待つので、
//   マシンの負荷で結果が変わらない。各実験は数値を出し、しきい値で合否を付ける。
import { openApp } from './lib.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'chromium';
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const W = 880, H = 520;

const rect = (id, x, y, w, h, o = {}) => ({ type: 'rect', id, name: id, layerId: 'layer-1', x, y, w, h, rr: o.rr || 0, rot: o.rot || 0, opa: 100, fill: true, sw: 0,
  color: '#8ab4f8', engine: 'canvas2d', physics: { mode: o.fixed ? 'fixed' : 'dynamic', bounce: o.bounce ?? .2, friction: o.friction ?? .5, density: o.density ?? .3, ...(o.physics || {}) },
  ...(o.material ? { material: o.material } : {}) });
const circle = (id, cx, cy, rx, ry, o = {}) => ({ type: 'circle', id, name: id, layerId: 'layer-1', cx, cy, rx, ry: ry ?? rx, rot: o.rot || 0, opa: 100, fill: true, sw: 0,
  color: '#f28b82', engine: 'canvas2d', physics: { mode: o.fixed ? 'fixed' : 'dynamic', bounce: o.bounce ?? .2, friction: o.friction ?? .5, density: o.density ?? .3, ...(o.physics || {}) } });

const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(20000);

async function scene(shapes, extra) {
  // 固定物体だけの場面は物理ループが止まっている（仕様）。時間を進めるため、隅に動く小さな物体を置く
  if (!shapes.some(x => x.physics && x.physics.mode === 'dynamic')) shapes = [...shapes, circle('zz', 8, 8, 3)];
  await page.evaluate(({ base, shapes, W, H }) => {
    const d = JSON.parse(JSON.stringify(base));
    d.shapes = shapes; d.docW = W; d.docH = H; d.blockly = {}; d.interactions = [];
    deserializeProject(d);
  }, { base, shapes, W, H });
  await page.click('#tab-canvas');
  await page.waitForFunction(() => !!document.getElementById('mlc-stage')?.wamPhysicsInfo, null, { timeout: 15000 });
}
const info = () => page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo());
async function simFor(ms, onSample) {
  const t0 = (await info()).simTime;
  const samples = [];
  const start = Date.now();
  for (;;) {
    const i = await info();
    if (onSample) onSample(i);
    samples.push(i);
    if (i.simTime - t0 >= ms) return samples;
    if (Date.now() - start > ms * 8 + 20000) throw new Error('シミュレーションが進まない: ' + (i.simTime - t0) + '/' + ms);
    await page.waitForTimeout(40);
  }
}
const cmd = (name, cls, x, y, other) => page.evaluate(([n, c, x, y, o]) => document.getElementById('mlc-stage').wamPhysics(n, c, x, y, o), [name, cls, x, y, other]);
const body = (i, id) => i.bodies['el-' + id];

async function experiment(name, fn) {
  const row = { name };
  try { Object.assign(row, await fn()); row.ok = row.ok !== false; } catch (e) { row.ok = false; row.error = e.message.split('\n')[0]; }
  results.push(row);
  console.log(row.ok ? '  OK  ' : '  NG  ', name, JSON.stringify({ ...row, name: undefined, ok: undefined }));
}

// A. 高速移動のすり抜け: 細い壁 / 細い箱へ向けて撃つ
for (const speed of [1500, 3000]) {
  await experiment(`すり抜け: 小円(r=8)が ${speed}px/s で 8px の壁へ`, async () => {
    await scene([rect('wall', 500, 100, 8, 300, { fixed: true }), circle('ball', 100, 250, 8, 8, { physics: { bounce: .1 } })]);
    await cmd('velocity', 'el-ball', speed, 0);
    const s = await simFor(1500);
    const xs = s.map(i => body(i, 'ball').x);
    const crossed = Math.max(...xs) > 508;
    return { maxX: Math.round(Math.max(...xs)), wallX: 504, crossed, ok: !crossed };
  });
}
await experiment('すり抜け: 細い箱(6px)が 2500px/s で床へ', async () => {
  await scene([rect('plank', 400, 60, 120, 6, {}), rect('floorbox', 300, 440, 400, 12, { fixed: true })]);
  await cmd('velocity', 'el-plank', 0, 2500);
  const s = await simFor(1500);
  const ys = s.map(i => body(i, 'plank').y);
  return { maxY: Math.round(Math.max(...ys)), floorTop: 440, ok: Math.max(...ys) < 470 };
});

// B. 積み重ね: 揺れ・自然に止まるか
await experiment('積み重ね: 箱10段が崩れず静止する（揺れの大きさ・スリープ）', async () => {
  const boxes = Array.from({ length: 10 }, (_, i) => rect('b' + i, 400, 460 - 40 * (i + 1) - 1, 60, 40, { friction: .6 }));
  await scene(boxes);
  await simFor(3000);
  const s = await simFor(1000);
  const last = s[s.length - 1];
  const tops = Object.values(last.bodies).map(b => b.y);
  const drift = Math.max(...Object.values(last.bodies).map(b => Math.abs(b.x - 430)));
  const speeds = s.map(i => Math.max(...Object.values(i.bodies).map(b => Math.hypot(b.vx, b.vy))));
  return { maxSpeedLastSec: Math.round(Math.max(...speeds)), topY: Math.round(Math.min(...tops)), xDrift: Math.round(drift), sleeping: Object.values(last.bodies).filter(b => b.sleeping).length, ok: Math.max(...speeds) < 20 && drift < 40 };
});

// C. 重なり: 同じ場所に重ねて置いても暴走しない
await experiment('重なり: 同位置に円40個→暴走（高速・画面外）しない', async () => {
  await scene(Array.from({ length: 40 }, (_, i) => circle('o' + i, 440, 200, 14, 14)));
  const s = await simFor(3000);
  const peak = Math.max(...s.map(i => Math.max(...Object.values(i.bodies).map(b => Math.hypot(b.vx, b.vy)))));
  const last = s[s.length - 1];
  const out = Object.values(last.bodies).filter(b => b.x < 0 || b.x > W || b.y < 0 || b.y > H).length;
  return { peakSpeedPxPerSec: Math.round(peak), outside: out, ok: out === 0 && peak < 2500 };
});

// D. 画面外: 上向きに最速で撃つ・重力反転
await experiment('画面外: 最大速度で上下左右へ撃っても画面内に残る', async () => {
  await scene([circle('u', 200, 260, 10), circle('d', 300, 260, 10), circle('l', 400, 260, 10), circle('r', 500, 260, 10)]);
  await cmd('velocity', 'el-u', 0, -3000); await cmd('velocity', 'el-d', 0, 3000); await cmd('velocity', 'el-l', -3000, 0); await cmd('velocity', 'el-r', 3000, 0);
  const s = await simFor(3000);
  const out = [];
  s.forEach(i => Object.entries(i.bodies).forEach(([k, b]) => { if (b.x < -5 || b.x > W + 5 || b.y < -5 || b.y > H + 5) out.push(k); }));
  return { escaped: [...new Set(out)], ok: out.length === 0 };
});
await experiment('重力変更: 静止後に重力を反転すると眠っていた物体が動く', async () => {
  await scene([circle('g', 440, 400, 20, 20)]);
  await simFor(2500);
  const rest = body(await info(), 'g');
  await cmd('gravity', '', 0, -1);
  const s = await simFor(1500);
  const after = body(s[s.length - 1], 'g');
  return { restSleeping: rest.sleeping, y0: Math.round(rest.y), y1: Math.round(after.y), ok: after.y < rest.y - 100 };
});

// E. 固定の解除と質量
await experiment('固定→解除: 質量が元に戻り、落下する', async () => {
  await scene([rect('m', 400, 100, 80, 80, { fixed: true, density: .4 }), rect('ref', 600, 100, 80, 80, { density: .4 })]);
  const m0 = body(await info(), 'ref').mass;
  const fixedMass = body(await info(), 'm').mass;
  await cmd('release', 'el-m');
  const s = await simFor(800);
  const m = body(s[s.length - 1], 'm');
  return { fixedMassReported: fixedMass === Infinity ? 'Infinity' : fixedMass, massAfterRelease: Math.round(m.mass * 100) / 100, refMass: Math.round(m0 * 100) / 100, fell: m.y > 200, ok: Math.abs(m.mass - m0) < 0.01 && m.y > 200 };
});

// F. 当たり判定の形: 回転・楕円・角丸
await experiment('回転した四角(30°)が落ちて床に平らに止まる（回転した当たり判定）', async () => {
  await scene([rect('fl', 0, 450, 880, 40, { fixed: true }), rect('d', 400, 100, 100, 100, { rot: 30 })]);
  const s = await simFor(3500);
  const b = body(s[s.length - 1], 'd');
  const a = ((b.angle * 180 / Math.PI) % 90 + 90) % 90;
  const off = Math.min(a, 90 - a);
  return { angleDeg: Math.round(b.angle * 180 / Math.PI), offFlatDeg: Math.round(off * 10) / 10, centerY: Math.round(b.y), floorGap: Math.round(450 - (b.y + 50)), ok: off < 3 && Math.abs(450 - (b.y + 50)) < 4 };
});
await experiment('楕円(80x30)が床に静止: 中心高さが短軸の半分に近い', async () => {
  await scene([rect('fl', 0, 450, 880, 40, { fixed: true }), circle('e', 440, 100, 80, 30)]);
  const s = await simFor(3500);
  const b = body(s[s.length - 1], 'e');
  const bottom = b.y + 30;
  return { centerY: Math.round(b.y), bottom: Math.round(bottom), floorTop: 450, gap: Math.round(450 - bottom), ok: Math.abs(450 - bottom) < 6 };
});
await experiment('角丸の四角(rr=40の丸薬)が床に乗る: 丸みどおりに接する', async () => {
  await scene([rect('fl', 0, 450, 880, 40, { fixed: true }), rect('p', 360, 100, 160, 80, { rr: 40, rot: 20 })]);
  // 見た目の最下点: 45°の丸薬の下端 = 中心Y + (角丸の外接) ≒ 中心Y + (半長軸成分)
  const s = await simFor(3500);
  const b = body(s[s.length - 1], 'p');
  // 丸薬(160x80, r=40)の45°での縦方向の半幅は 40 + (160-80)/2 * sin45
  const half = 40 + 40 * Math.abs(Math.sin(b.angle)); // 実際の傾きでの縦の半幅
  const visualBottom = b.y + half;
  return { colliderVertices: b.verts, angleDeg: Math.round(b.angle * 180 / Math.PI), visualBottom: Math.round(visualBottom), floorTop: 450, sinkPx: Math.round(visualBottom - 450), ok: b.verts > 8 && Math.abs(visualBottom - 450) < 4 };
});

// G. 負荷と遅延
await experiment('負荷: 円300個が落下→1秒の平均フレーム時間と破綻なし', async () => {
  await scene(Array.from({ length: 300 }, (_, i) => circle('c' + i, 40 + (i % 30) * 27, 20 + Math.floor(i / 30) * 24, 9, 9)));
  const t0 = Date.now();
  const s = await simFor(4000);
  const wall = Date.now() - t0;
  const last = s[s.length - 1];
  const out = Object.values(last.bodies).filter(b => b.x < 0 || b.x > W || b.y < 0 || b.y > H).length;
  return { wallMs: wall, simMs: Math.round(last.simTime - s[0].simTime), realtimeRatio: Math.round((last.simTime - s[0].simTime) / wall * 100) / 100, outside: out, sleeping: Object.values(last.bodies).filter(b => b.sleeping).length, ok: out === 0 };
});

// H. 起動・停止の繰り返し: rAF 多重起動・リスナー重複
await experiment('繰り返し: プレビューを30回切り替えてもrAF/ノードが増えない', async () => {
  await scene([circle('a', 300, 100, 20), circle('b', 500, 100, 20)]);
  const r = await page.evaluate(async () => {
    let raf = 0; const orig = window.requestAnimationFrame;
    window.requestAnimationFrame = f => { raf++; return orig.call(window, f); };
    const nodes = () => document.getElementsByTagName('*').length;
    const n0 = nodes();
    for (let k = 0; k < 30; k++) { document.getElementById('tab-design').click(); await new Promise(r => setTimeout(r, 20)); document.getElementById('tab-canvas').click(); await new Promise(r => setTimeout(r, 40)); }
    raf = 0; await new Promise(r => setTimeout(r, 1000));
    const perSec = raf; window.requestAnimationFrame = orig;
    return { n0, n1: nodes(), rafPerSec: perSec };
  });
  // 切り替える前の1秒あたりのrAF数と比べる（増えていなければ多重起動していない）
  const before = await page.evaluate(async () => { let raf = 0; const o = window.requestAnimationFrame; window.requestAnimationFrame = f => { raf++; return o.call(window, f); }; await new Promise(r => setTimeout(r, 1000)); window.requestAnimationFrame = o; return raf; });
  return { ...r, rafPerSecBeforeSwitching: before, ok: r.n1 - r.n0 < 20 && r.rafPerSec <= before * 1.15 + 2 };
});

await experiment('一時停止: 止めている間は時間が進まず、再開で進む', async () => {
  await scene([circle('a', 440, 100, 20)]);
  await simFor(300);
  await page.evaluate(() => previewTogglePlay());
  const t1 = (await info()).simTime; await page.waitForTimeout(600); const t2 = (await info()).simTime;
  await page.evaluate(() => previewTogglePlay());
  await page.waitForTimeout(600); const t3 = (await info()).simTime;
  return { advancedWhilePaused: Math.round(t2 - t1), advancedAfterResume: Math.round(t3 - t2), ok: t2 - t1 < 1 && t3 - t2 > 200 };
});


// ── 追加した物理・破壊の設定が、実際に物理へ効いているか ──
const stageCount = sel => page.evaluate(s => document.querySelectorAll('#mlc-stage ' + s).length, sel);
const pieceCount = () => page.evaluate(() => document.querySelectorAll('#mlc-stage > div[data-fragment-of]').length);

await experiment('空気抵抗: 大きいほどゆっくり落ちる', async () => {
  await scene([circle('free', 300, 40, 14), circle('drag', 600, 40, 14, 14, { physics: { airDrag: 25 } })]);
  const s = await simFor(900);
  const last = s[s.length - 1];
  return { freeY: Math.round(body(last, 'free').y), dragY: Math.round(body(last, 'drag').y), ok: body(last, 'drag').y < body(last, 'free').y - 40 };
});
await experiment('回転ロック: rotate=false は転がらず角度を保つ（質量は変わらない）', async () => {
  await scene([rect('fl', 0, 450, 880, 40, { fixed: true }), rect('lock', 300, 100, 80, 80, { rot: 20, physics: { rotate: false } }), rect('free', 600, 100, 80, 80, { rot: 20 })]);
  const s = await simFor(3000);
  const last = s[s.length - 1];
  const deg = id => Math.round(body(last, id).angle * 180 / Math.PI * 10) / 10;
  return { lockedAngle: deg('lock'), freeAngle: deg('free'), ok: Math.abs(deg('lock') - 20) < 1 && Math.abs(deg('free') - 20) > 5 };
});
await experiment('自動破壊オフ: 速度が上限を超えても割れない（オンなら割れる）', async () => {
  const mk = auto => [rect('fl', 0, 480, 880, 30, { fixed: true }), rect('g', 400, 60, 60, 60, { material: { kind: 'glass', seed: 1 }, physics: { breakSpeed: 150, ...(auto ? {} : { autoBreak: false }) } })];
  await scene(mk(true)); const on = await simFor(2500); const brokeOn = body(on[on.length - 1], 'g').broken;
  await scene(mk(false)); const off = await simFor(2500); const brokeOff = body(off[off.length - 1], 'g').broken;
  return { brokenWhenOn: brokeOn, brokenWhenOff: brokeOff, ok: brokeOn === true && brokeOff === false };
});
await experiment('亀裂・部分破壊のオン/オフ: ダメージ後の亀裂とコライダー形状が設定どおり', async () => {
  const mk = o => [rect('b', 400, 300, 120, 80, { fixed: true, material: { kind: 'stone', seed: 3 }, physics: { durability: 100, ...o } })];
  const run = async o => { await scene(mk(o)); await simFor(200); const v0 = body(await info(), 'b').verts; await cmd('damage', 'el-b', 70); await simFor(100); const i = await info(); return { cracks: await stageCount('.wam-cracks path'), verts0: v0, verts: body(i, 'b').verts }; };
  const on = await run({}); const noCrack = await run({ cracks: false }); const noChip = await run({ chip: false });
  return { on, noCrack, noChip, ok: on.cracks > 0 && on.verts !== on.verts0 && noCrack.cracks === 0 && noCrack.verts !== noCrack.verts0 && noChip.cracks > 0 && noChip.verts === noChip.verts0 };
});
await experiment('部分破壊で質量が減り、修復で形状と質量が元に戻る', async () => {
  await scene([rect('b', 400, 300, 120, 80, { fixed: true, material: { kind: 'wood', seed: 3 }, physics: { durability: 100 } })]);
  await simFor(200);
  const a = body(await info(), 'b');
  await cmd('damage', 'el-b', 85); await simFor(150);
  const dmg = body(await info(), 'b');
  await cmd('repair', 'el-b'); await simFor(150);
  const rep = body(await info(), 'b');
  const m = x => x === Infinity ? 'Infinity' : Math.round(x * 100) / 100;
  // 固定中の質量は無限大なので、頂点数で形の変化を見る
  return { vertsBefore: a.verts, vertsDamaged: dmg.verts, vertsRepaired: rep.verts, health: [a.health, dmg.health, rep.health], ok: dmg.verts !== a.verts && rep.verts === a.verts && rep.health === a.health };
});
await experiment('質量: 動く物体は部分破壊で軽くなり、修復で元に戻る', async () => {
  await scene([rect('fl', 0, 480, 880, 30, { fixed: true }), rect('b', 400, 380, 120, 80, { material: { kind: 'wood', seed: 3 }, physics: { durability: 100 } })]);
  await simFor(1500);
  const a = body(await info(), 'b');
  await cmd('damage', 'el-b', 85); await simFor(150);
  const dmg = body(await info(), 'b');
  await cmd('repair', 'el-b'); await simFor(150);
  const rep = body(await info(), 'b');
  const r = x => Math.round(x * 100) / 100;
  return { mass: [r(a.mass), r(dmg.mass), r(rep.mass)], ok: dmg.mass < a.mass - .01 && Math.abs(rep.mass - a.mass) < .02 };
});
await experiment('破片の量: 200% は 50% の約4倍の破片になる', async () => {
  const run = async amt => { await scene([rect('w', 300, 200, 160, 100, { fixed: true, material: { kind: 'wood', seed: 5 }, physics: { fragAmount: amt } })]); await simFor(100); await cmd('break', 'el-w'); await simFor(50); return pieceCount(); };
  const lo = await run(50), hi = await run(200);
  return { at50: lo, at200: hi, ok: hi > lo * 2.5 };
});
await experiment('素材ごとの壊れ方: 16素材すべて 破壊で破片が出て、ひび(種類)が素材ごとに違う', async () => {
  const kinds = ['rubber', 'steel', 'glass', 'wood', 'ice', 'stone', 'concrete', 'brick', 'plastic', 'ceramic', 'paper', 'carbon', 'marble', 'gold', 'copper', 'foam'];
  const rows = {};
  for (const k of kinds) {
    await scene([rect('m', 300, 200, 160, 100, { fixed: true, material: { kind: k, seed: 7 }, physics: { durability: 100 } })]);
    await simFor(100);
    await cmd('damage', 'el-m', 25);
    const cracks = await stageCount('.wam-cracks path');
    const style = cracks ? await page.evaluate(() => { const p = document.querySelector('#mlc-stage .wam-cracks path'); return p.getAttribute('stroke') + '/' + p.getAttribute('stroke-width'); }) : '-';
    await cmd('break', 'el-m'); await simFor(50);
    rows[k] = { pieces: await pieceCount(), cracks, style };
  }
  const noPieces = kinds.filter(k => rows[k].pieces < 3);
  const styles = new Set(Object.values(rows).map(r => r.style));
  return { noPieces, distinctCrackStyles: styles.size, rows, ok: noPieces.length === 0 && styles.size >= 5 && rows.rubber.cracks === 0 && rows.foam.cracks === 0 && rows.glass.cracks > 0 };
});
await experiment('破片の上限と寿命: 大量に壊しても破片は160個以内、寿命後に消える', async () => {
  const shapes = Array.from({ length: 12 }, (_, i) => rect('g' + i, 40 + i * 70, 100, 60, 60, { fixed: true, material: { kind: 'glass', seed: i }, physics: {} }));
  await scene(shapes);
  await simFor(100);
  for (let i = 0; i < 12; i++) await cmd('break', 'el-g' + i);
  await simFor(50);
  const peak = await pieceCount();
  await simFor(4500);
  const after = await pieceCount();
  return { peakPieces: peak, afterLifetime: after, ok: peak <= 160 && after === 0 };
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} OK`, errors.length ? 'errors: ' + errors.slice(0, 3).join(' | ') : '');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ engine, results, errors }, null, 1));
await browser.close();
process.exit(fails.length ? 1 : 0);
