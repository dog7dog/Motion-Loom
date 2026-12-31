// 「くり返す」系ブロックが終わらない条件でもページを固めないことの確認。
//   node loop-freeze.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import assert from 'node:assert/strict';
const engine = process.argv[2] || 'chromium';
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(20000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false, error: e.message.split('\n')[0] }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const ph = o => ({ mode: 'dynamic', bounce: .3, friction: .5, density: .3, ...o });
const common = { layerId: 'layer-1', rot: 0, opa: 100, fill: true, sw: 2, color: '#8ab4f8', engine: 'canvas2d' };
async function setup(blocks) {
  await page.evaluate(({ common, ph }) => {
    const mk = (o) => ({ ...common, ...o });
    shapes.length = 0;
    shapes.push(mk({ type: 'circle', id: 'c1', name: '円', cx: 200, cy: 100, rx: 30, ry: 30, physics: ph }));
    shapes.push(mk({ type: 'rect', id: 'floor', name: '床', x: 0, y: 450, w: 880, h: 30, physics: { mode: 'fixed' } }));
    shapes.push(mk({ type: 'rect', id: 'g1', name: 'a', x: 600, y: 100, w: 40, h: 40, groupId: 'grpX', physics: ph }));
    shapes.push(mk({ type: 'rect', id: 'g2', name: 'b', x: 650, y: 100, w: 40, h: 40, groupId: 'grpX', physics: ph }));
    syncAll();
  }, { common, ph: ph() });
  await openCoding(page);
  await page.evaluate(b => { mlcBlocklyWorkspace.clear(); Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: b } }, mlcBlocklyWorkspace); regenerateInteractionsFromBlockly(); }, blocks);
}
// スクショと同じ: ページが表示されたとき → 円.X = グループ.X になるまで繰り返す → もしAキーなら速度を与える
const untilNeverEqual = [{ type: 'mlc_when_load', next: { block: {
  type: 'controls_whileUntil', fields: { MODE: 'UNTIL' },
  inputs: {
    BOOL: { block: { type: 'logic_compare', fields: { OP: 'EQ' }, inputs: {
      A: { block: { type: 'mlc_pvalue_x', fields: { TARGET_EL: 'c1' } } },
      B: { block: { type: 'mlc_pvalue_x', fields: { TARGET_EL: 'grp:grpX' } } } } } },
    DO: { block: { type: 'controls_if', inputs: {
      IF0: { block: { type: 'mlc_in_key_down', fields: { KEY: 'a' } } },
      DO0: { block: { type: 'mlc_physics_velocity', fields: { TARGET_EL: 'c1', X: 300, Y: 0 } } } } } } } } } }];

await test('終わらない「くり返す：終わる条件」でもページが固まらない', async () => {
  await setup(untilNeverEqual);
  const js = await page.evaluate(() => generateInteractionCode().js);
  assert.ok(/mlcLoopTick\(\)/.test(js), '見張りが生成コードに入っていない');
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  // 固まっていれば evaluate が返らない（またはとても遅い）
  const t0 = Date.now();
  for (let i = 0; i < 5; i++) await page.evaluate(() => 1);
  assert.ok(Date.now() - t0 < 2000, '応答が遅い: ' + (Date.now() - t0) + 'ms');
  // 物理も進んでいる
  const s0 = await page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().simSteps);
  await page.waitForTimeout(600);
  const s1 = await page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().simSteps);
  assert.ok(s1 > s0 + 10, '物理が進んでいない');
});
await test('ループの中でキーを押すと反応する（入力を読める）', async () => {
  await page.keyboard.down('a');
  await page.waitForTimeout(500);
  const vx = await page.evaluate(() => { const b = document.getElementById('mlc-stage').wamPhysicsInfo().bodies; return b['el-c1'].vx; });
  await page.keyboard.up('a');
  assert.ok(vx > 50, 'Aキーで速度が付かない vx=' + vx);
});
await test('別のタブへ移ると、動き続けていたループが止まる', async () => {
  const g0 = await page.evaluate(() => window.__mlcRunGen);
  await page.click('#tab-coding');
  await page.waitForTimeout(300);
  const g1 = await page.evaluate(() => window.__mlcRunGen);
  assert.ok(g1 > g0, '世代が進んでいない');
});
await test('回数の決まったくり返しは、これまでどおり一瞬で終わる', async () => {
  await setup([{ type: 'mlc_when_load', next: { block: { type: 'controls_repeat_ext', inputs: {
    TIMES: { shadow: { type: 'math_number', fields: { NUM: 3000 } } },
    DO: { block: { type: 'mlc_physics_kick', fields: { TARGET_EL: 'c1', X: 0, Y: 0 } } } } } } }]);
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  const t0 = Date.now();
  await page.evaluate(() => 1);
  assert.ok(Date.now() - t0 < 1000);
});
await test('書き出したHTMLにも見張りが入る', async () => {
  const html = await page.evaluate(() => (typeof buildSiteParts === 'function' ? JSON.stringify(buildSiteParts()) : ''));
  assert.ok(/mlcLoopYield/.test(html), 'export に見張りが無い');
});
await test('コンソールにエラーが出ていない', async () => {
  assert.deepEqual(errors.filter(e => !/Failed to load resource|net::ERR|favicon/.test(e)), []);
});
await browser.close();
const ok = results.filter(r => r.ok).length;
console.log(`\n${ok}/${results.length} 合格`);
process.exit(ok === results.length ? 0 : 1);
