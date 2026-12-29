// RC3: 「触れたとき」ブロックとクリックの当たり判定の回帰テスト。
//   node rc3-touch.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const rect = (id, x, y, w, h, o = {}) => ({ type: 'rect', id, name: id, layerId: 'layer-1', x, y, w, h, rr: 0, rot: 0, opa: 100, fill: true, sw: 0, color: '#8ab4f8', engine: 'canvas2d',
  ...(o.material ? { material: o.material } : {}), physics: { mode: o.fixed ? 'fixed' : 'dynamic', bounce: .2, friction: .5, density: .3, ...(o.physics || {}) } });
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);

async function load(shapes) {
  await page.evaluate(({ base, shapes }) => { const d = JSON.parse(JSON.stringify(base)); d.shapes = shapes; d.docW = 880; d.docH = 520; d.blockly = {}; d.interactions = []; deserializeProject(d); }, { base, shapes });
  await openCoding(page);
}
const build = blocks => page.evaluate(b => {
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: b } }, mlcBlocklyWorkspace);
  regenerateInteractionsFromBlockly();
  return generateBlocklyProgramJs();
}, blocks);
const run = async () => {
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  await page.waitForTimeout(700); // 開いた直後の世界の作り直しが終わるのを待つ
};
const info = () => page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo());
const cmd = (...a) => page.evaluate(a => document.getElementById('mlc-stage').wamPhysics(...a), a);
const sim = async ms => { const t = (await info()).simTime; await page.waitForFunction(([t, ms]) => document.getElementById('mlc-stage').wamPhysicsInfo().simTime >= t + ms, [t, ms]); };
const body = async id => (await info()).bodies['el-' + id];
const trig = (type, fields, ...stack) => { let next; for (const s of stack.reverse()) next = { ...s, ...(next ? { next: { block: next } } : {}) }; return { type, fields, x: 20, y: 20 + Math.random() * 400, ...(next ? { next: { block: next } } : {}) }; };
const act = (type, fields) => ({ type, fields });
const cmpIf = (key, op, n, ...then) => { let next; for (const s of then.reverse()) next = { ...s, ...(next ? { next: { block: next } } : {}) };
  return { type: 'controls_if', inputs: { IF0: { block: { type: 'logic_compare', fields: { OP: op }, inputs: { A: { block: { type: key.type, fields: key.fields } }, B: { block: { type: 'math_number', fields: { NUM: n } } } } } }, DO0: { block: next } } }; };

async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false, error: e.message.split('\n')[0] }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}




await test('当たり判定: 円・回転した長方形・三角形は、見た目の形に合わせて選ばれる', async () => {
  const r = await page.evaluate(() => {
    const circ = { type: 'circle', cx: 100, cy: 100, rx: 50, ry: 50 };
    const rect = { type: 'rect', x: 300, y: 100, w: 200, h: 20, rot: 90 };        // 中心(400,110)で縦向きに
    const tri = { type: 'triangle', cx: 600, cy: 100, r: 50, rot: 0, scaleX: 1, scaleY: 1 };
    const line = { type: 'line', x1: 700, y1: 100, x2: 800, y2: 100, sw: 2 };
    return {
      circCenter: hitTest(circ, 100, 100), circCornerOutside: hitTest(circ, 140, 140), circEdge: hitTest(circ, 149, 100), circJustOut: hitTest(circ, 158, 100),
      rotInside: hitTest(rect, 400, 20), rotOldBox: hitTest(rect, 320, 110),
      triCenter: hitTest(tri, 600, 110), triCornerOfBox: hitTest(tri, 548, 62),
      lineOn: hitTest(line, 750, 103), lineFar: hitTest(line, 750, 115)
    };
  });
  assert.equal(r.circCenter, true); assert.equal(r.circEdge, true);
  assert.equal(r.circCornerOutside, false, '円の四角い角の外側は選ばれない');
  assert.equal(r.circJustOut, false, '円の外 8px は選ばれない');
  assert.equal(r.rotInside, true, '回転した長方形の見た目の上');
  assert.equal(r.rotOldBox, false, '回転前の四角形の位置は選ばれない');
  assert.equal(r.triCenter, true); assert.equal(r.triCornerOfBox, false, '三角形の外接四角形の隅は選ばれない');
  assert.equal(r.lineOn, true); assert.equal(r.lineFar, false);
});
await test('ブロック: 「触れたとき」と「図形が図形に触れたとき」が選べ、書き出しHTMLにも入る', async () => {
  await load([rect('a', 100, 100, 100, 100, { fixed: true }), rect('b', 500, 100, 100, 100, { fixed: true }), rect('t', 100, 400, 50, 50, { fixed: true })]);
  const types = await page.evaluate(() => ['mlc_when_touch', 'mlc_when_overlap'].map(t => !!Blockly.Blocks[t]));
  assert.deepEqual(types, [true, true]);
  const inToolbox = await page.evaluate(() => JSON.stringify(mlcToolboxJson()).includes('mlc_when_touch') && JSON.stringify(mlcToolboxJson()).includes('mlc_when_overlap'));
  assert.equal(inToolbox, true);
});
await test('マウスポインターが触れたとき: 触れるたびに1回動く（離れて触れ直すと、もう1回）', async () => {
  await load([rect('a', 100, 100, 100, 100, { fixed: true }), rect('t', 500, 400, 50, 50, { fixed: true })]);
  await build([trig('mlc_when_touch', { TRIGGER_EL: 'a' }, act('mlc_physics_mass', { TARGET_EL: 't', X: 7 }))]);
  await page.click('#tab-canvas'); await page.waitForTimeout(700);
  const mass = () => page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().bodies['el-t'].massDyn);
  assert.notEqual(Math.round(await mass()), 7);
  const box = await page.locator('.el-a').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(150);
  assert.equal(Math.round(await mass()), 7, '触れたら動く');
  await page.evaluate(() => document.getElementById('mlc-stage').wamPhysics('mass', 'el-t', 1));
  await page.mouse.move(5, 5); await page.waitForTimeout(100);
  assert.notEqual(Math.round(await mass()), 7, '離れただけでは動かない');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(150);
  assert.equal(Math.round(await mass()), 7, '触れ直すとまた動く');
});
await test('図形Aが図形Bに触れたとき: 重なった瞬間に1回。離れてまた重なるともう1回', async () => {
  await load([rect('a', 100, 100, 100, 100, { fixed: true }), rect('b', 700, 100, 100, 100, { fixed: true }), rect('t', 100, 500, 50, 50, { fixed: true })]);
  await build([trig('mlc_when_overlap', { TRIGGER_EL: 'a', OTHER_EL: 'b' }, act('mlc_physics_mass', { TARGET_EL: 't', X: 77 }))]);
  await page.click('#tab-canvas'); await page.waitForTimeout(700);
  const mass = () => page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().bodies['el-t'].massDyn);
  const cmd2 = (...a) => page.evaluate(a => document.getElementById('mlc-stage').wamPhysics(...a), a);
    assert.notEqual(Math.round(await mass()), 77, '離れている間は動かない ' + (await mass()) + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.el-a,.el-b')].map(e => [e.className, JSON.stringify(e.getBoundingClientRect())]))));
  await page.evaluate(() => { const a = document.querySelector('.el-a'); a.style.marginLeft = '600px'; });
  await page.waitForTimeout(300);
  assert.equal(Math.round(await mass()), 77, '重なったら動く');
  await cmd2('mass', 'el-t', 1);
  await page.waitForTimeout(300);
  assert.notEqual(Math.round(await mass()), 77, '重なったままでは繰り返さない');
  await page.evaluate(() => { document.querySelector('.el-a').style.marginLeft = '0px'; }); await page.waitForTimeout(200);
  await page.evaluate(() => { document.querySelector('.el-a').style.marginLeft = '600px'; }); await page.waitForTimeout(300);
  assert.equal(Math.round(await mass()), 77, '離れて重なり直すともう1回');
});
await test('書き出したHTML単独でも「触れたとき」が動く', async () => {
  await load([rect('a', 100, 100, 100, 100, { fixed: true }), rect('t', 500, 400, 50, 50, { fixed: true })]);
  await build([trig('mlc_when_touch', { TRIGGER_EL: 'a' }, act('mlc_physics_mass', { TARGET_EL: 't', X: 7 }))]);
  const html = await page.evaluate(async () => { await ensureBlocklyForCodegen(); return buildSiteHtml(); });
  const v = await page.context().newPage(); const ve = []; v.on('pageerror', e => ve.push(e.message));
  await v.setContent(html); await v.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo); await v.waitForTimeout(300);
  const b = await v.locator('.el-a').boundingBox(); await v.mouse.move(b.x + 40, b.y + 40); await v.waitForTimeout(200);
  assert.equal(Math.round(await v.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().bodies['el-t'].massDyn)), 7);
  assert.deepEqual(ve, []); await v.close();
});
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
