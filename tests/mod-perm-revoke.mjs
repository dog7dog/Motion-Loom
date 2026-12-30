// MODの権限を、あとから利用者が外せること（宣言したMOD・従来のMOD）の回帰テスト。
//   node mod-perm-revoke.mjs [engine]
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
await P(() => { localStorage.removeItem('wamModGrants'); window.__try = (api, fn) => { try { fn(api); return 'ok'; } catch (e) { return e.name; } }; });

await test('宣言したMOD: 外した権限は使えなくなり、外した権限の購読はすぐ解除される。戻すと使える', async () => {
  const r = await P(() => {
    mlcModGuard.register({ id: 'rv_strict', permissions: ['shapes.read', 'shapes.write', 'events'] });
    const api = mlcModGuard.scopedApi('rv_strict'); let n = 0;
    api.on('shapeAdd', () => { n++; });
    const out = { before: __try(api, a => a.addShape({ type: 'rect', x: 1, y: 1, w: 10, h: 10 })) };
    mlcModEmit('shapeAdd', { id: 'q1' }); out.n1 = n;
    mlcModGuard.setGrants('rv_strict', ['shapes.read']);                 // shapes.write と events を外す
    out.after = __try(api, a => a.addShape({ type: 'rect', x: 1, y: 1, w: 10, h: 10 }));
    out.read = __try(api, a => a.getLayers());
    mlcModEmit('shapeAdd', { id: 'q2' }); out.n2 = n;                      // 購読は解除済み
    out.on = __try(api, a => a.on('shapeAdd', () => {}));
    out.info = mlcModGuard.permInfo('rv_strict'); out.msg = mlcModGuard.info('rv_strict').logs.map(l => l.msg).filter(m => m.includes('許可していない')).length;
    out.saved = JSON.parse(localStorage.getItem('wamModGrants')).rv_strict;
    mlcModGuard.setGrants('rv_strict', null);
    out.back = __try(api, a => a.getLayers()) + '/' + __try(api, a => a.on('shapeAdd', () => {})); out.cleared = !('rv_strict' in JSON.parse(localStorage.getItem('wamModGrants') || '{}'));
    return out;
  });
  assert.equal(r.before, 'ok'); assert.equal(r.n1, 1); assert.equal(r.after, 'ModPermissionError'); assert.equal(r.read, 'ok');
  assert.equal(r.n2, 1, '外した後も購読が生きている'); assert.equal(r.on, 'ModPermissionError');
  assert.deepEqual(r.info.granted, ['shapes.read']); assert.deepEqual(r.info.declared, ['shapes.read', 'shapes.write', 'events']); assert.ok(r.msg >= 1);
  assert.deepEqual(r.saved, ['shapes.read']); assert.equal(r.back, 'ok/ok'); assert.equal(r.cleared, true);
});

await test('従来のMOD（宣言なし）: 全部使える状態から、権限を外すとその操作だけ止まる（図形は読み取り専用の複製になる）', async () => {
  const r = await P(() => {
    mlcModGuard.register({ id: 'rv_legacy' });
    const api = mlcModGuard.scopedApi('rv_legacy'); const out = {};
    out.free = [__try(api, a => a.addShape({ type: 'rect', x: 1, y: 1, w: 10, h: 10 })), __try(api, a => { a.libraries.list(); })].join();
    const all = Object.keys(mlcModGuard.PERM_LABELS);
    mlcModGuard.setGrants('rv_legacy', all.filter(p => p !== 'network' && p !== 'shapes.write'));
    out.addShape = __try(api, a => a.addShape({ type: 'rect', x: 1, y: 1, w: 10, h: 10 }));
    out.network = __try(api, a => a.libraries.load('x'));
    out.others = __try(api, a => a.getLayers()) + '/' + __try(api, a => a.toast('ti-check', 'x'));
    const l = api.getLayers(); out.copy = l !== AnimationApp.getLayers();
    out.info = mlcModGuard.permInfo('rv_legacy').restricted;
    mlcModGuard.setGrants('rv_legacy', all);                               // すべて許可 = 制限なしに戻る
    out.restored = __try(api, a => a.addShape({ type: 'rect', x: 1, y: 1, w: 10, h: 10 })) + '/' + mlcModGuard.permInfo('rv_legacy').restricted;
    return out;
  });
  assert.equal(r.free, 'ok,ok'); assert.equal(r.addShape, 'ModPermissionError'); assert.equal(r.network, 'ModPermissionError');
  assert.equal(r.others, 'ok/ok'); assert.equal(r.copy, true); assert.equal(r.info, true); assert.equal(r.restored, 'ok/false');
});

await test('保存した権限は、読み込み直し（register）でも効く。MOD一覧の「権限」ボタンから変えられる', async () => {
  await P(() => { localStorage.setItem('wamModGrants', JSON.stringify({ rv_again: ['ui'] })); mlcModGuard.register({ id: 'rv_again', permissions: ['ui', 'physics'] }); LoadedZipMods.push({ id: 'rv_again', name: 'Again', version: '1.0.0', permissions: ['ui', 'physics'], _isZip: true, enabled: true }); });
  const info = await P(() => mlcModGuard.permInfo('rv_again')); assert.deepEqual(info.granted, ['ui']);
  await P(() => showModsModal());
  await page.waitForSelector('.mod-perm-btn[data-zip-id="rv_again"]');
  await page.click('.mod-perm-btn[data-zip-id="rv_again"]');
  await page.waitForSelector('input[data-perm="physics"]');
  assert.equal(await page.locator('input[data-perm="physics"]').isChecked(), false);
  assert.equal(await page.locator('input[data-perm="network"]').isDisabled(), true, '宣言していない権限は選べない');
  await page.check('input[data-perm="physics"]'); await page.uncheck('input[data-perm="ui"]');
  await page.locator('.mlc-modal-actions .mlc-btn.primary').last().click(); await page.waitForTimeout(200);
  assert.deepEqual((await P(() => mlcModGuard.permInfo('rv_again'))).granted, ['physics']);
  await P(() => { LoadedZipMods.splice(LoadedZipMods.findIndex(m => m.id === 'rv_again'), 1); localStorage.removeItem('wamModGrants'); });
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
