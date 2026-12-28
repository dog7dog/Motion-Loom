// RC3: 新しい物理サンプル10作品が、説明どおりに動くことの確認。
//   node rc3-samples.mjs [engine]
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




const open_ = async id => {
  await page.evaluate(() => markClean());
  await page.evaluate(i => openSample(i), id);
  await page.waitForFunction(i => shapes.length > 1, id);
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  await page.waitForTimeout(700);
};
const click = id => page.evaluate(i => document.querySelector('.el-' + i).click(), id);
const bodies = async () => (await info()).bodies;

await test('ドミノ倒し: 最初の1枚を押すと、最後の1枚まで倒れる', async () => {
  await open_('domino'); await sim(800);
  assert(Math.abs((await body('d27')).angle) < .2 && Math.abs((await body('d5')).angle) < .2, '最初は立っている');
  await click('d0'); await sim(12000);
  assert(Math.abs((await body('d27')).angle) > .5, '最後が倒れる angle=' + (await body('d27')).angle.toFixed(2));
});
await test('振り子: ロープ1本で吊られ、揺れ続ける', async () => {
  await open_('pendulum'); await sim(300);
  assert.equal((await info()).links, 1);
  const xs = []; for (let i = 0; i < 12; i++) { await sim(250); xs.push((await body('ball')).x); }
  assert(Math.max(...xs) - Math.min(...xs) > 120, '横に揺れる ' + (Math.max(...xs) - Math.min(...xs)).toFixed(0));
});
await test('ニュートンのゆりかご: 5本のロープ。左の球が当たると右端の球が持ち上がる', async () => {
  await open_('newtons-cradle'); await sim(200);
  assert.equal((await info()).links, 5);
  let best = 0; const rest = 780;
  for (let i = 0; i < 24; i++) { await sim(100); best = Math.max(best, (await body('c4')).x - rest); }
  assert(best > 40, '右端が持ち上がる ' + best.toFixed(0));
});
await test('崩れるレンガの壁: 鉄球を当てると壁が崩れる（崩れる前は静止している）', async () => {
  await open_('brick-wall'); await sim(2500);
  const b0 = await bodies(); const ids = Object.keys(b0).filter(k => k.startsWith('el-br'));
  assert(ids.length > 40, 'レンガの数 ' + ids.length);
  const moved0 = ids.filter(k => Math.abs(b0[k].x - b0['el-br0_0'].x) > 9999).length;
  const snap = Object.fromEntries(ids.map(k => [k, [b0[k].x, b0[k].y]]));
  await sim(1500);
  const b1 = await bodies(); assert(ids.filter(k => Math.hypot(b1[k].x - snap[k][0], b1[k].y - snap[k][1]) > 4).length < 4, '壁は静止している');
  await click('ball'); await sim(3500);
  const b2 = await bodies();
  const changed = ids.filter(k => b2[k].broken || Math.hypot(b2[k].x - snap[k][0], b2[k].y - snap[k][1]) > 40).length;
  assert(changed >= 12, '崩れたレンガ ' + changed);
});
await test('バネのボタン: 押すと下がって戻ってくる', async () => {
  await open_('spring-button'); await sim(2500);
  assert.equal((await info()).links, 1);
  const y0 = (await body('btn')).y; await click('btn'); let maxy = y0; for (let i = 0; i < 6; i++) { await sim(80); maxy = Math.max(maxy, (await body('btn')).y); }
  assert(maxy > y0 + 15, '下に押される ' + (maxy - y0).toFixed(0));
  await sim(6000); assert(Math.abs((await body('btn')).y - y0) < 25, '元の高さに戻る');
});
await test('投げられるロゴ: 5つのパーツが物理演算の対象で、つかめる設定になっている', async () => {
  await open_('throwable-logo'); await sim(1500);
  for (const id of ['l1', 'l2', 'l3', 'l4', 'l5']) assert(!(await body(id)).fixed, id);
  const blocks = await page.evaluate(() => JSON.stringify(serializeProject().blockly).split('mlc_physics_drag').length - 1);
  assert.equal(blocks, 5);
});
await test('ガラスのタイトル: クリックで砕け、破片が飛ぶ', async () => {
  await open_('glass-title'); await sim(100).catch(() => {}); 
  await click('pane'); await page.waitForTimeout(600);
  assert.equal((await body('pane')).broken, true);
  assert((await info()).debris > 8, '破片 ' + (await info()).debris);
});
await test('爆発するページ: ボタンでカードが吹き飛ぶ', async () => {
  await open_('exploding-page');
  const p0 = await bodies(); await click('bomb'); await page.waitForTimeout(1200);
  const p1 = await bodies();
  const moved = Object.keys(p0).filter(k => k.startsWith('el-card') && Math.hypot(p1[k].x - p0[k].x, p1[k].y - p0[k].y) > 80).length;
  assert(moved >= 4, '動いたカード ' + moved);
});
await test('素材の耐久力くらべ: 落とすと板が傷み、紙は壊れ、Enterで元に戻る', async () => {
  await open_('material-durability');
  await click('go'); await sim(4000);
  const b = await bodies();
  assert(b['el-pl0'].broken || b['el-pl0'].health < b['el-pl0'].maxHealth, '紙の板が傷む');
  assert(b['el-pl5'].health > b['el-pl0'].health || b['el-pl0'].broken, '金属は紙より強い');
  await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  const a = await bodies();
  assert.equal(a['el-pl0'].broken, false); assert.equal(a['el-pl0'].health, a['el-pl0'].maxHealth);
});
await test('ロープで吊った看板: 片方を切ると片側でぶら下がり、両方切ると落ちる', async () => {
  await open_('rope-sign'); await sim(2000);
  const y0 = (await body('sign')).y;
  await click('pinL'); await sim(2000);
  const sx = (await body('sign')).x; assert(sx > 770, '右のロープの真下へ振れる x=' + sx.toFixed(0));
  assert((await body('sign')).y < 560, 'まだ落ちていない');
  await click('pinR'); await sim(2500);
  assert((await body('sign')).y > 560, '落ちた ' + (await body('sign')).y.toFixed(0));
});
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
