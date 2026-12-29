// MOD API: window.AnimationApp.physics の回帰テスト。
//   node mod-physics-api.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const rect = (id, x, y, w, h, o = {}) => ({ type: 'rect', id, name: id, layerId: 'layer-1', x, y, w, h, rr: 0, rot: 0, opa: 100, fill: true, sw: 0, color: '#8ab4f8', engine: 'canvas2d',
  physics: { mode: o.fixed ? 'fixed' : 'dynamic', bounce: .2, friction: .5, density: .3, ...(o.physics || {}) } });
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const P = (fn, arg) => page.evaluate(fn, arg);

await test('キャンバスを開く前は何も起きず、例外も出ない', async () => {
  assert.equal(await P(() => typeof AnimationApp.physics), 'object');
  assert.equal(await P(() => AnimationApp.physics.isRunning()), false);
  assert.equal(await P(() => AnimationApp.physics.getInfo()), null);
  assert.deepEqual(await P(() => AnimationApp.physics.getBodies()), []);
  assert.equal(await P(() => AnimationApp.physics.setVelocity('a', 1, 1)), false);
});

await page.evaluate(({ base }) => { const d = JSON.parse(JSON.stringify(base)); d.docW = 880; d.docH = 520; d.blockly = {}; d.interactions = [];
  d.shapes = [{ type: 'rect', id: 'a', name: 'a', layerId: 'layer-1', x: 200, y: 100, w: 50, h: 50, rr: 0, rot: 0, opa: 100, fill: true, sw: 0, color: '#8ab4f8', engine: 'canvas2d', physics: { mode: 'dynamic', bounce: .2, friction: .5, density: .3, durability: 30 } },
    { type: 'rect', id: 'b', name: 'b', layerId: 'layer-1', x: 500, y: 100, w: 50, h: 50, rr: 0, rot: 0, opa: 100, fill: true, sw: 0, color: '#f88', engine: 'canvas2d', physics: { mode: 'fixed' } },
    { type: 'rect', id: 'floor', name: 'floor', layerId: 'layer-1', x: 0, y: 480, w: 880, h: 40, rr: 0, rot: 0, opa: 100, fill: true, sw: 0, color: '#555', engine: 'canvas2d', physics: { mode: 'fixed' } }];
  deserializeProject(d); }, { base });
await openCoding(page);
await page.click('#tab-canvas');
await page.waitForFunction(() => AnimationApp.physics.isRunning());
await page.waitForTimeout(700);

await test('読み取り: getInfo / getBody / getBodies（id・cls・位置・固定）', async () => {
  const info = await P(() => AnimationApp.physics.getInfo());
  assert.equal(info.bodyCount, 3);
  const a = await P(() => AnimationApp.physics.getBody('a'));
  assert.equal(a.id, 'a'); assert.equal(a.cls, 'el-a'); assert.equal(a.fixed, false);
  assert.equal((await P(() => AnimationApp.physics.getBody({ id: 'b' }))).fixed, true, '図形オブジェクトでも指定できる');
  assert.equal((await P(() => AnimationApp.physics.getBody('el-b'))).fixed, true, 'el-id でも指定できる');
  assert.equal(await P(() => AnimationApp.physics.getBody('nothing')), null);
  assert.equal((await P(() => AnimationApp.physics.getBodies())).length, 3);
});

await test('操作: 速度・力・固定/解除・動き方', async () => {
  await P(() => AnimationApp.physics.setVelocity('a', 600, -300));
  await page.waitForTimeout(150);
  const a = await P(() => AnimationApp.physics.getBody('a'));
  assert.ok(a.vx > 0 || a.x > 210, '速度が入る');
  await P(() => AnimationApp.physics.fix('a')); await page.waitForTimeout(100);
  assert.equal((await P(() => AnimationApp.physics.getBody('a'))).fixed, true);
  await P(() => AnimationApp.physics.release('a')); await page.waitForTimeout(100);
  assert.equal((await P(() => AnimationApp.physics.getBody('a'))).fixed, false);
  await P(() => AnimationApp.physics.setLock('a', 'h')); await page.waitForTimeout(50);
  await P(() => AnimationApp.physics.setLock('a', 'free'));
  await P(() => AnimationApp.physics.setMass('a', 77)); await page.waitForTimeout(100);
  assert.equal(Math.round((await P(() => AnimationApp.physics.getBody('a'))).massDyn), 77);
  assert.equal(await P(() => AnimationApp.physics.command('fix', 'a')), true, '汎用 command も使える');
  await P(() => AnimationApp.physics.release('a'));
});

await test('イベント: on() で受け取れ、解除でき、target で絞れる', async () => {
  await P(() => {
    window.__ev = []; window.__evB = [];
    window.__off = AnimationApp.physics.on('health', e => window.__ev.push(e));
    AnimationApp.physics.on('health', e => window.__evB.push(e.id), { target: 'b' });
    AnimationApp.physics.on('grab', e => window.__ev.push(e));
  });
  await P(() => AnimationApp.physics.damage('a', 5)); await page.waitForTimeout(150);
  const ev = await P(() => window.__ev);
  assert.ok(ev.length >= 1 && ev[0].type === 'health' && ev[0].id === 'a' && ev[0].cls === 'el-a', JSON.stringify(ev));
  assert.ok(typeof ev[0].detail.health === 'number', 'detail に health が入る');
  assert.deepEqual(await P(() => window.__evB), [], 'target 以外は届かない');
  const n = ev.length;
  await P(() => window.__off());
  await P(() => AnimationApp.physics.damage('a', 5)); await page.waitForTimeout(150);
  assert.equal((await P(() => window.__ev)).length, n, '解除後は届かない');
});

await test('イベント: 破壊・修復と、キャンバスの開き直し後も購読が残る', async () => {
  await P(() => { window.__t = []; for (const t of ['broken', 'repaired']) AnimationApp.physics.on(t, e => window.__t.push(e.type + ':' + e.id)); });
  await P(() => AnimationApp.physics.shatter('a')); await page.waitForTimeout(200);
  assert.ok((await P(() => window.__t)).includes('broken:a'));
  await page.click('#tab-design'); await page.click('#tab-canvas');
  await page.waitForFunction(() => AnimationApp.physics.isRunning()); await page.waitForTimeout(700);
  await P(() => AnimationApp.physics.shatter('a')); await page.waitForTimeout(200);
  assert.ok((await P(() => window.__t.filter(x => x === 'broken:a').length)) >= 2, '開き直し後も届く');
});

await test('既存のAPIはそのまま使える', async () => {
  assert.equal(await P(() => ['addShape', 'getSelected', 'registerMod', 'getObjectsByLayer', 'libraries'].every(k => k in AnimationApp)), true);
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
