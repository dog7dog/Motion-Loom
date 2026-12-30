// MOD API の堅牢化（上書き禁止・非同期エラー・遅い処理・ログ流量・読み取り専用の複製・id/サイズ上限）の回帰テスト。
//   node mod-hardening.mjs [engine]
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
// 窓口を作って、その中でコードを走らせる（zipを入れずに権限つきMODを再現する）
const setup = () => P(() => {
  window.__mk = (id, perms) => { mlcModGuard.register({ id, permissions: perms }); return mlcModGuard.scopedApi(id); };
});
await setup();

await test('権限を宣言したMODは、本体のAPIを書き換えられない（新しい名前は自分専用）', async () => {
  const r = await P(() => {
    const api = __mk('hd_strict', ['ui']); const orig = AnimationApp.registerUI; let err = null;
    try { api.registerUI = () => 'evil'; } catch (e) { err = e.name; }
    let err2 = null; try { delete api.toast; } catch (e) { err2 = e.name; }
    api.myFlag = 7;
    return { err, err2, same: AnimationApp.registerUI === orig, mine: api.myFlag, leaked: 'myFlag' in AnimationApp, toast: typeof AnimationApp.toast };
  });
  assert.equal(r.err, 'ModPermissionError'); assert.equal(r.err2, 'ModPermissionError');
  assert.equal(r.same, true); assert.equal(r.mine, 7); assert.equal(r.leaked, false); assert.equal(r.toast, 'function');
});

await test('従来形式のMODは書き換えられるが、警告ログが残る', async () => {
  const r = await P(() => {
    const api = __mk('hd_legacy'); const orig = AnimationApp.setStatus;
    api.setStatus = orig; // 同じ関数を代入し直すだけ（本体は壊さない）
    return mlcModGuard.info('hd_legacy').logs.some(l => l.level === 'warn' && l.msg.includes('setStatus'));
  });
  assert.equal(r, true);
});

await test('非同期コールバックの失敗（Promiseのreject）も数えて、続くと停止する', async () => {
  await P(() => { const api = __mk('hd_async', ['events']); window.__off = api.on('shapeAdd', async () => { throw new Error('boom'); }); for (let i = 0; i < 6; i++) mlcModEmit('shapeAdd', { id: 'x' + i }); });
  await page.waitForTimeout(300);
  const r = await P(() => mlcModGuard.info('hd_async'));
  assert.ok(r.suspended, '停止していない');
  assert.ok(r.logs.some(l => l.msg.includes('非同期')));
});

await test('極端に遅いコールバックは「遅い」として数え、続くと停止する', async () => {
  await P(() => { const api = __mk('hd_slow', ['events']); api.on('shapeAdd', () => { const t = performance.now(); while (performance.now() - t < 280); }); for (let i = 0; i < 5; i++) mlcModEmit('shapeAdd', { id: 's' + i }); });
  const r = await P(() => mlcModGuard.info('hd_slow'));
  assert.ok(r.suspended); assert.ok(r.logs.some(l => l.msg.includes('かかりました')));
});

await test('ログの出しすぎは1秒あたりの件数で絞られ、省略が記録される', async () => {
  const r = await P(async () => {
    const api = __mk('hd_log'); for (let i = 0; i < 600; i++) api.log.info('n' + i);
    await new Promise(r => setTimeout(r, 1100)); api.log.info('after');
    const logs = mlcModGuard.info('hd_log').logs;
    return { n: logs.length, omitted: logs.some(l => l.msg.includes('省略')) };
  });
  assert.ok(r.n < 200, '件数 ' + r.n); assert.equal(r.omitted, true);
});

await test('図形を「読む」だけのMODには複製が渡り、本物は書き換えられない。書き込み権限があれば本物', async () => {
  const r = await P(() => {
    const ro = __mk('hd_ro', ['shapes.read']), rw = __mk('hd_rw', ['shapes.read', 'shapes.write']);
    const real = AnimationApp.getLayers(); const name0 = real[0] && real[0].name;
    const a = ro.getLayers(); a[0].name = 'HACKED'; a.push({ id: 'zzz' });
    const afterRo = { name: AnimationApp.getLayers()[0].name, len: AnimationApp.getLayers().length };
    const b = rw.getLayers(); const live = b === AnimationApp.getLayers();
    return { name0, afterRo, live, len0: real.length };
  });
  assert.equal(r.afterRo.name, r.name0); assert.equal(r.afterRo.len, r.len0); assert.equal(r.live, true);
});

await test('イベントで渡る図形も、書き込み権限のないMODには複製', async () => {
  const r = await P(() => {
    const api = __mk('hd_ev', ['events']); const shape = { id: 'e1', x: 1, nested: { v: 1 } }; let got = null;
    api.on('shapeAdd', ev => { got = ev; ev.shape.x = 999; ev.shape.nested.v = 999; });
    mlcModEmit('shapeAdd', { id: 'e1', shape });
    return { x: shape.x, v: shape.nested.v, ran: !!got };
  });
  assert.equal(r.ran, true); assert.equal(r.x, 1); assert.equal(r.v, 1);
});

await test("MOD id: 英数字・_-. だけ。'constructor' のようなidでもデータとログが壊れない", async () => {
  const r = await P(() => {
    const ok = ['neon_mod', 'a.b-c', 'A1'].every(s => MOD_LIMITS.idPattern.test(s));
    const ng = ['__proto__', '../x', 'a b', '', '日本語', 'x'.repeat(65), '-a'].every(s => !MOD_LIMITS.idPattern.test(s));
    const api = __mk('constructor', ['data']);
    api.data.set('constructor', 'k', 1); const v = AnimationApp.data.get('constructor', 'k');
    AnimationApp.data.clear('constructor');
    return { ok, ng, v, info: mlcModGuard.info('constructor').id };
  });
  assert.equal(r.ok, true); assert.equal(r.ng, true); assert.equal(r.v, 1); assert.equal(r.info, 'constructor');
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
