// グループに名前を付けられることの確認。
//   node group-name.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import assert from 'node:assert/strict';
const engine = process.argv[2] || 'chromium';
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false, error: e.message.split('\n')[0] }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const common = { layerId: 'layer-1', rot: 0, opa: 100, fill: true, sw: 2, color: '#8ab4f8', engine: 'canvas2d' };
await page.evaluate(common => {
  shapes.length = 0;
  ['a', 'b', 'c'].forEach((id, i) => shapes.push({ ...common, type: 'rect', id, name: id, x: 50 + i * 100, y: 50, w: 60, h: 60, physics: { mode: 'dynamic' } }));
  syncAll();
}, common);
const dialogInput = async (value, button) => {
  await page.waitForSelector('.mlc-modal-overlay');
  if (value != null) await page.fill('.mlc-modal-overlay input', value);
  await page.click('.mlc-modal-overlay .mlc-btn' + (button || '.primary'));
};
const options = () => page.evaluate(() => mlcShapeDropdownOptionsAll().filter(o => String(o[1]).startsWith('grp:')).map(o => o[0]));

await test('グループ化すると名前を聞かれ、既定は「グループ 1」', async () => {
  await page.evaluate(() => { selected = shapes[0]; multiSelected = ['b']; groupSelectedShapes(); });
  await page.waitForSelector('.mlc-modal-overlay');
  assert.equal(await page.inputValue('.mlc-modal-overlay input'), 'グループ 1');
  await dialogInput('ボール2つ');
  await page.waitForFunction(() => shapes[0].groupId);
  const r = await page.evaluate(() => ({ n: shapes.filter(s => s.groupName === 'ボール2つ').length, other: shapes[2].groupId || null }));
  assert.equal(r.n, 2); assert.equal(r.other, null);
});
await test('ブロックの図形選び・物理の対象選びに、付けた名前が出る', async () => {
  assert.deepEqual(await options(), ['ボール2つ']);
  assert.deepEqual(await page.evaluate(() => mlcPhysicsOptions.call({}).map(o => o[0]).filter(l => /ボール2つ/.test(l))), ['ボール2つ']);
});
await test('キャンセルならグループ化しない', async () => {
  await page.evaluate(() => { selected = shapes[2]; multiSelected = ['a']; groupSelectedShapes(); });
  // a は既にグループ。c と a を選び直す代わりに、cとbで
  await page.waitForSelector('.mlc-modal-overlay');
  await dialogInput(null, ':not(.primary)');
  await page.waitForFunction(() => !document.querySelector('.mlc-modal-overlay'));
  assert.equal(await page.evaluate(() => shapes[2].groupId || null), null);
});
await test('名前の変更（右クリックメニューと同じ関数）。取り消しで元の名前に戻る', async () => {
  await page.evaluate(() => { selected = shapes[0]; multiSelected = []; renameSelectedGroup(); });
  assert.equal(await page.inputValue('.mlc-modal-overlay input').catch(async () => { await page.waitForSelector('.mlc-modal-overlay'); return page.inputValue('.mlc-modal-overlay input'); }), 'ボール2つ');
  await dialogInput('新しい名前');
  await page.waitForFunction(() => shapes[0].groupName === '新しい名前' && shapes[1].groupName === '新しい名前');
  assert.deepEqual(await options(), ['新しい名前']);
  await page.evaluate(() => undo());
  assert.equal(await page.evaluate(() => shapes[0].groupName), 'ボール2つ');
});
await test('名前を空にすると「グループ N個 (xxxx)」の表示に戻る', async () => {
  await page.evaluate(() => { selected = shapes[0]; renameSelectedGroup(); });
  await dialogInput('');
  await page.waitForFunction(() => !shapes[0].groupName);
  assert.match((await options())[0], /^グループ 2個 \(\w{4}\)$/);
});
await test('MOD API: scene.group(targets, name) と、解除で名前も消える', async () => {
  const r = await page.evaluate(() => {
    const gid = AnimationApp.scene.group([shapes[1], shapes[2]], '  API名  ');
    const named = shapes.filter(s => s.groupId === gid && s.groupName === 'API名').length;
    AnimationApp.scene.ungroup(gid);
    return { named, left: shapes.filter(s => s.groupName).length };
  });
  assert.equal(r.named, 2); assert.equal(r.left, 0);
});
await test('AIの作品仕様: groups の name が付く', async () => {
  const r = await page.evaluate(() => {
    const spec = { motionLoomScene: 1, shapes: [{ ref: 'p', type: 'rect', x: 10, y: 10, w: 20, h: 20, physics: { mode: 'dynamic' } }, { ref: 'q', type: 'rect', x: 50, y: 10, w: 20, h: 20, physics: { mode: 'dynamic' } }],
      groups: [{ ref: 'pq', name: '車', members: ['p', 'q'] }], blocks: [{ type: 'mlc_when_click', fields: { TRIGGER_EL: 'p' }, next: [{ type: 'mlc_physics_explode', fields: { TARGET_EL: 'grp:pq' } }] }] };
    const v = aiValidateScene(spec); if (!v.ok) return { err: v.errors };
    aiApplyScene(v);
    return { names: shapes.filter(s => s.groupName === '車').length };
  });
  assert.equal(r.names, 2, JSON.stringify(r));
});
await test('作品を保存して開き直しても名前が残る', async () => {
  const r = await page.evaluate(() => { const d = JSON.parse(JSON.stringify(serializeProject())); shapes.length = 0; deserializeProject(d); return shapes.filter(s => s.groupName === '車').length; });
  assert.equal(r, 2);
});
await test('コンソールにエラーが出ていない', async () => {
  assert.deepEqual(errors.filter(e => !/Failed to load resource|net::ERR|favicon/.test(e)), []);
});
await browser.close();
const ok = results.filter(r => r.ok).length;
console.log(`\n${ok}/${results.length} 合格`);
process.exit(ok === results.length ? 0 : 1);
