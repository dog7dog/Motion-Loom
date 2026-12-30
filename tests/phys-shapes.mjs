// 三角形・多角形・直線・文字・グループにも物理演算がつくことの確認。
//   node phys-shapes.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const ph = (o = {}) => ({ mode: 'dynamic', bounce: .1, friction: .6, density: .3, ...o });
const common = { layerId: 'layer-1', rot: 0, opa: 100, fill: true, sw: 2, color: '#8ab4f8', engine: 'canvas2d' };
const rect = (id, x, y, w, h, o = {}) => ({ ...common, type: 'rect', id, name: id, x, y, w, h, rr: 0, ...o });
const FLOOR = 480;
const floor = () => rect('floor', 0, FLOOR, 880, 30, { physics: ph({ mode: 'fixed' }) });
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);

async function load(shapes) {
  await page.evaluate(({ base, shapes }) => { const d = JSON.parse(JSON.stringify(base)); d.shapes = shapes; d.docW = 880; d.docH = 520; d.blockly = {}; d.interactions = []; deserializeProject(d); }, { base, shapes });
  await openCoding(page);
}
const run = async () => {
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  await page.waitForTimeout(500);
};
const info = () => page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo());
const sim = async ms => { const t = (await info()).simTime; await page.waitForFunction(([t, ms]) => document.getElementById('mlc-stage').wamPhysicsInfo().simTime >= t + ms, [t, ms], { timeout: 30000 }); };
// 見た目の下端（画面上）と床の上端
const geom = sel => page.evaluate(sel => {
  const stage = document.getElementById('mlc-stage'), z = Number(stage.style.zoom) || 1;
  const st = stage.getBoundingClientRect();
  const el = stage.querySelector(sel);
  const ln = el.querySelector('line');
  if (ln) { // 回転した線は外接の四角が不正確なので、端点を画面座標へ写して測る
    const m = ln.getScreenCTM(), svg = ln.ownerSVGElement, hw = (Number(ln.getAttribute('stroke-width')) || 0) / 2;
    const ys = ['1', '2'].map(k => { const p = svg.createSVGPoint(); p.x = +ln.getAttribute('x' + k); p.y = +ln.getAttribute('y' + k); return p.matrixTransform(m).y; });
    return { bottom: (Math.max(...ys) - st.top) / z + hw, top: (Math.min(...ys) - st.top) / z - hw };
  }
  const rs = [...el.querySelectorAll('svg *, .mlc-el-inner')].filter(n => !n.closest('.wam-cracks')).map(n => n.getBoundingClientRect()).filter(r => r.width > 0);
  const r = rs.length ? rs : [el.getBoundingClientRect()];
  return { bottom: (Math.max(...r.map(q => q.bottom)) - st.top) / z, top: (Math.min(...r.map(q => q.top)) - st.top) / z };
}, sel);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false, error: e.message.split('\n')[0] }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const tri = (id, cx, cy, r, o = {}) => ({ ...common, type: 'triangle', id, name: id, cx, cy, r, ...o });
const poly = (id, cx, cy, r, sides, o = {}) => ({ ...common, type: 'polygon', id, name: id, cx, cy, r, sides, ...o });
const line = (id, x1, y1, x2, y2, o = {}) => ({ ...common, type: 'line', id, name: id, x1, y1, x2, y2, sw: 6, ...o });
const text = (id, x, y, o = {}) => ({ ...common, type: 'text', id, name: id, x, y, w: 160, h: 50, text: 'Hello', fontSize: 28, ...o });

await test('三角形・多角形・直線・文字が落ちて、床の上で止まる（見た目の下端が床の上端に着く）', async () => {
  await load([floor(),
    tri('t', 100, 100, 50, { physics: ph() }), poly('p', 300, 100, 45, 6, { physics: ph() }),
    line('l', 450, 80, 560, 120, { physics: ph() }), text('x', 650, 80, { physics: ph() })]);
  await run(); await sim(3500);
  const inf = await info();
  for (const id of ['t', 'p', 'l', 'x']) {
    const b = inf.bodies['el-' + id];
    assert(b, id + ' が物体になっている');
    assert(b.y > 200, id + ' が落ちている y=' + b.y);
    const g = await geom('.el-' + id);
    assert(Math.abs(g.bottom - FLOOR) < 6, id + ' の下端が床に着く bottom=' + g.bottom.toFixed(1));
  }
});
await test('固定した三角形は動かず、その上に四角が乗る（足場になる）', async () => {
  await load([floor(), tri('t', 300, 400, 80, { rot: 180, physics: ph({ mode: 'fixed' }) }),
    rect('r', 280, 100, 40, 40, { physics: ph() })]);
  await run();
  const y0 = (await info()).bodies['el-t'].y;
  await sim(3000);
  const inf = await info();
  assert.equal(inf.bodies['el-t'].y, y0); assert(inf.bodies['el-t'].fixed);
  const g = await geom('.el-r'), t = await geom('.el-t');
  assert(g.bottom <= t.top + 25 && g.bottom > t.top - 5, '四角は三角形の頂点付近で止まる rect.bottom=' + g.bottom + ' tri.top=' + t.top);
});
await test('グループが1つの物体として落ち、床で止まる（メンバーの位置関係は保たれる）', async () => {
  await load([floor(),
    rect('a', 100, 100, 120, 30, { groupId: 'g1', physics: ph() }),
    tri('b', 160, 60, 30, { groupId: 'g1', physics: ph() })]);
  await run();
  const before = await page.evaluate(() => { const r = n => document.querySelector(n).getBoundingClientRect(); return r('.el-b').left - r('.el-a').left; });
  await sim(3500);
  const inf = await info();
  const b = inf.bodies['grp-g1'];
  assert(b && b.y > 200, 'グループが落ちている');
  const ga = await geom('.el-a');
  assert(Math.abs(ga.bottom - FLOOR) < 6 || Math.abs((await geom('.grp-g1')).bottom - FLOOR) < 12, 'グループが床の上にある a.bottom=' + ga.bottom);
  const after = await page.evaluate(() => { const r = n => document.querySelector(n).getBoundingClientRect(); return { dx: r('.el-b').left - r('.el-a').left, dy: r('.el-b').top - r('.el-a').top }; });
  assert(Math.hypot(after.dx, after.dy) > 0);
  assert(Math.abs(Math.abs(after.dx) - Math.abs(before)) < 60, 'メンバー間の距離が保たれる');
});
await test('壊れる設定の三角形が、速く当たると砕けて破片が出る（破片は図形の色）', async () => {
  await load([floor(), tri('t', 300, 300, 60, { physics: ph({ breakSpeed: 200, durability: 0, cracks: true }) })]);
  await run();
  await page.evaluate(() => document.getElementById('mlc-stage').wamPhysics('velocity', 'el-t', 0, 1500));
  await sim(1500);
  const r = await page.evaluate(() => ({ hidden: document.querySelector('.el-t').hidden, frags: document.querySelectorAll('[data-fragment-of="el-t"]').length,
    bg: [...document.querySelectorAll('[data-fragment-of="el-t"]')].map(n => n.style.backgroundColor)[0] }));
  assert(r.hidden || r.frags > 0, '砕けた hidden=' + r.hidden + ' frags=' + r.frags);
  assert(r.frags > 0 && r.bg && r.bg !== 'rgba(0, 0, 0, 0)', '破片に色がある ' + r.bg);
});
await test('画面: 三角形・文字・グループを選ぶと「素材と物理演算」が使え、グループの動きも選べる', async () => {
  await load([floor(), tri('t', 100, 100, 50), text('x', 300, 100),
    rect('a', 500, 100, 60, 30, { groupId: 'g1' }), rect('b', 570, 100, 60, 30, { groupId: 'g1' })]);
  await page.evaluate(() => { selected = shapes.find(s => s.id === 't'); multiSelected = [];  });
  const vis = async id => page.evaluate(id => { selected = shapes.find(s => s.id === id); multiSelected = []; (typeof updatePropsPanel === 'function' ? updatePropsPanel : () => {})(); return !document.getElementById('wm-open').hidden; }, id);
  assert(await vis('t'), '三角形'); assert(await vis('x'), '文字'); assert(await vis('a'), 'グループ内の図形');
  await page.evaluate(() => { selected = shapes.find(s => s.id === 'a'); multiSelected = []; editWamMaterial(); });
  const st = await page.evaluate(() => { const f = document.querySelector('#wam-material form'); return { mode: f.mode.disabled, count: document.querySelector('.wm-count').textContent }; });
  await page.selectOption('#wam-material select[name=mode]', 'dynamic');
  await page.click('#wam-material button[value=apply]');
  await page.waitForFunction(() => !document.querySelector('#wam-material'));
  st.ps = await page.evaluate(() => shapes.filter(s => s.groupId === 'g1').map(s => s.physics?.mode));
  assert.equal(st.mode, false, 'グループでも「動き」を選べる');
  assert.deepEqual(st.ps, ['dynamic', 'dynamic'], 'グループの全メンバーに設定される ' + JSON.stringify(st.ps));
  const opts = await page.evaluate(() => mlcPhysicsOptions.call({}).map(o => o[1]));
  assert(opts.includes('grp:g1'), '物理ブロックの対象にグループが出る ' + JSON.stringify(opts));
});
await test('旧作品の四角・円は従来どおり（当たり判定の形・回転）', async () => {
  await load([floor(), rect('r', 300, 100, 60, 60, { rot: 30, physics: ph() }), { ...common, type: 'circle', id: 'c', name: 'c', cx: 500, cy: 100, rx: 30, ry: 30, physics: ph() }]);
  const items = await page.evaluate(() => wamBodies().map(i => ({ cls: i.cls, poly: !!i.poly, circle: i.circle })));
  assert.deepEqual(items.filter(i => i.cls !== 'el-floor').map(i => i.poly), [false, false]);
  await run(); await sim(2500);
  const inf = await info();
  assert(inf.bodies['el-r'].y > 400 && inf.bodies['el-c'].y > 400);
});
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
