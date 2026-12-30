// MODデータ（api.data）の Undo/Redo・まとめ・dataChange イベントの回帰テスト。
//   node mod-data-undo.mjs [engine]
import { openApp } from './lib.mjs';
import assert from 'node:assert/strict';

const engine = process.argv[2] || 'chromium';
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const P = (fn, arg) => page.evaluate(fn, arg);
const reset = () => P(() => { undoStack.length = 0; redoStack.length = 0; AnimationApp.data.clear('um'); undoStack.length = 0; redoStack.length = 0; window.__ev = []; });
await P(() => { AnimationApp.on('dataChange', e => window.__ev.push(e.modId + ':' + e.key + ':' + e.source)); });

await test('set は Undo / Redo できる（間隔があけば別の操作、同じキーの連続は1回にまとまる）', async () => {
  await reset();
  await P(() => { AnimationApp.data.set('um', 'a', 1); AnimationApp.data.set('um', 'a', 2); AnimationApp.data.set('um', 'a', 3); });   // 連続 → 1回
  await page.waitForTimeout(700);
  await P(() => AnimationApp.data.set('um', 'a', 9));
  const get = () => P(() => AnimationApp.data.get('um', 'a'));
  assert.equal(await get(), 9);
  await P(() => undo()); assert.equal(await get(), 3);
  await P(() => undo()); assert.equal(await get(), undefined);
  await P(() => redo()); assert.equal(await get(), 3);
  await P(() => redo()); assert.equal(await get(), 9);
});

await test('scene.transaction の中の data 変更は図形の変更と一緒に1回の Undo にまとまる', async () => {
  await reset();
  const r = await P(() => {
    const n0 = shapes.length;
    AnimationApp.scene.transaction(() => {
      AnimationApp.data.set('um', 'x', 1); AnimationApp.data.set('um', 'y', 2);
      AnimationApp.scene.add({ type: 'rect', x: 10, y: 10, w: 40, h: 40 });
    });
    const during = { n: shapes.length - n0, x: AnimationApp.data.get('um', 'x'), stack: undoStack.length };
    undo();
    return { during, after: { n: shapes.length - n0, x: AnimationApp.data.get('um', 'x'), y: AnimationApp.data.get('um', 'y') } };
  });
  assert.equal(r.during.n, 1); assert.equal(r.during.x, 1); assert.equal(r.during.stack, 1, 'まとまっていない');
  assert.equal(r.after.n, 0); assert.equal(r.after.x, undefined); assert.equal(r.after.y, undefined);
});

await test('{ undo: false } は Undo に積まない／同じ値の set は何も起こさない', async () => {
  await reset();
  const r = await P(() => {
    AnimationApp.data.set('um', 'p', 1, { undo: false });
    const s1 = undoStack.length;
    AnimationApp.data.set('um', 'p', 1);
    const s2 = undoStack.length;
    return { s1, s2, ev: window.__ev.slice() };
  });
  assert.equal(r.s1, 0); assert.equal(r.s2, 0); assert.deepEqual(r.ev, ['um:p:set']);
});

await test('remove / clear / setAll も Undo でき、dataChange（source: set / remove / clear / setAll / undo）が届く', async () => {
  await reset();
  await page.waitForTimeout(700);
  const r = await P(async () => {
    const d = AnimationApp.data, w = ms => new Promise(r => setTimeout(r, ms));
    d.setAll('um', { a: 1, b: 2 }); await w(700);
    d.remove('um', 'a'); await w(700);
    const afterRemove = JSON.stringify(d.get('um'));
    undo(); const afterUndo1 = JSON.stringify(d.get('um'));
    d.clear('um'); const cleared = d.has('um');
    undo(); const afterUndo2 = JSON.stringify(d.get('um'));
    return { afterRemove, afterUndo1, cleared, afterUndo2, ev: window.__ev.slice() };
  });
  assert.equal(r.afterRemove, '{"b":2}'); assert.equal(r.afterUndo1, '{"a":1,"b":2}'); assert.equal(r.cleared, false); assert.equal(r.afterUndo2, '{"a":1,"b":2}');
  assert.deepEqual(r.ev.map(x => x.split(':')[2]), ['setAll', 'remove', 'undo', 'clear', 'undo']);
});

await test('保存した作品に入り、Undo の履歴は図形の Undo とも混ざらない（図形だけを戻してもデータは残る）', async () => {
  await reset();
  const r = await P(async () => {
    AnimationApp.data.set('um', 'k', 'v'); await new Promise(r => setTimeout(r, 700));
    const shape = AnimationApp.scene.add({ type: 'rect', x: 5, y: 5, w: 20, h: 20 });
    undo();   // 図形の追加だけを戻す
    return { k: AnimationApp.data.get('um', 'k'), n: shapes.length, saved: JSON.stringify(serializeProject()).includes('"um"') };
  });
  assert.equal(r.k, 'v'); assert.equal(r.saved, true);
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
