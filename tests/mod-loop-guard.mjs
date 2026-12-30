// MODのブロックが作るコードの「ループの暴走止め」（loop_guard.js）の回帰テスト。
//   node mod-loop-guard.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(30000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const P = (fn, arg) => page.evaluate(fn, arg);

await test('差し込み: while / for(a;b;c) の条件だけに入り、文字列・コメント・正規表現・for…of・メソッド名は触らない', async () => {
  const r = await P(() => {
    const g = mlcModLoopGuard.instrument, out = {};
    out.w = g('while (true) { x++; }'); out.f = g('for (;;) {}'); out.f3 = g('for (let i=0;i<10;i++) { s += "while(1)"; }');
    out.of = g('for (const a of b) {} for await (const x of y) {}'); out.str = g('const s = "for (;;)"; // while(x)\n/* while(1) */ y = 1;');
    out.dw = g('do { a() } while (n > 0);'); out.prop = g('x.while(1); y = a.for(2);'); out.re = g('const re = /while\\(/; while (re.test(s)) {}');
    out.semi = g('for (let i = 0, j = (1, 2); i < f(";", `${";"}`); i++) {}');
    out.twice = g(g('while (a) {}').code); out.bad = g('while (a) { "unterminated');
    return out;
  });
  assert.equal(r.w.count, 1); assert.ok(r.w.code.includes('__modLp("') && r.w.code.includes('(true)'));
  assert.equal(r.f.count, 1); assert.ok(r.f.code.includes(', true)'));
  assert.equal(r.f3.count, 1); assert.ok(r.f3.code.includes('"while(1)"'));
  assert.equal(r.of.count, 0); assert.equal(r.str.count, 0); assert.equal(r.dw.count, 1); assert.equal(r.prop.count, 0);
  assert.equal(r.re.count, 1); assert.ok(r.re.code.startsWith('const re = /while\\(/;')); assert.equal(r.semi.count, 1);
  assert.equal(r.twice.count, 0, '二重に差し込まない'); assert.equal(r.bad.ok, false); assert.ok(r.bad.code.includes('"unterminated'));
});

await test('実行: 終わらないループは止まり、await を含む長いループ・有限の重いループは止まらない', async () => {
  const r = await P(async () => {
    const lg = mlcModLoopGuard, prelude = lg.PRELUDE.replace('> 3000', '> 250');     // テストは短い制限で
    const run = (src, async_) => new Function(prelude + '\nreturn (async function () {\n' + lg.instrument(src).code + '\n})();')();
    const out = {}; let t = performance.now();
    try { await run('while (true) {}'); out.spin = 'no-throw'; } catch (e) { out.spin = e.message.includes('止めました') ? 'stopped' : e.message; }
    out.spinMs = Math.round(performance.now() - t);
    try { await run('for (;;) { if (globalThis.__never) break; }'); out.spin2 = 'no-throw'; } catch (e) { out.spin2 = 'stopped'; }
    t = performance.now();
    await run('const end = performance.now() + 900; let n = 0; while (performance.now() < end) { await null; n++; } globalThis.__awaited = n;');
    out.awaitMs = Math.round(performance.now() - t); out.awaited = globalThis.__awaited > 100;
    await run('let s = 0; for (let i = 0; i < 3e6; i++) { s += i; } globalThis.__sum = s;'); out.sum = globalThis.__sum;
    return out;
  });
  assert.equal(r.spin, 'stopped'); assert.ok(r.spinMs < 2500, '止まるのが遅い: ' + r.spinMs); assert.equal(r.spin2, 'stopped');
  assert.ok(r.awaitMs >= 800 && r.awaited, 'await のあるループが止められた'); assert.equal(r.sum, 4499998500000);
});

await test('MODのブロック: code・wrap・runtime に差し込まれ、補助関数も一緒に出力される', async () => {
  await P(() => {
    const b = AnimationApp.blocks;
    b.registerCategory('lg_t', { name: 'ループ試験', colour: 20 });
    b.register('lg_t_spin', { kind: 'action', category: 'lg_t', parts: ['回し続ける'], runtime: 'function lgRun() { while (globalThis.__lgGo) { globalThis.__lgN = (globalThis.__lgN || 0) + 1; } }', code: () => 'while (globalThis.__lgGo !== false) { }' });
    b.register('lg_t_val', { kind: 'value', category: 'lg_t', output: 'Number', parts: ['数える'], code: () => '(function () { let n = 0; for (;;) { if (++n > 5) break; } return n; })()' });
    b.register('lg_t_when', { kind: 'event', parts: ['試験開始'], wrap: c => '(async function () {\n' + c.body + '})();' });
  });
  await P(({ base }) => { const d = JSON.parse(JSON.stringify(base)); d.shapes = []; d.docW = 880; d.docH = 520; d.blockly = {}; d.interactions = []; deserializeProject(d); }, { base });
  await openCoding(page);
  const js = await P(() => {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'lg_t_when', x: 20, y: 20, next: { block: { type: 'lg_t_spin', next: { block: { type: 'mlc_wait', fields: { SEC: 0 } } } } } }] } }, mlcBlocklyWorkspace);
    regenerateInteractionsFromBlockly(); return generateBlocklyProgramJs();
  });
  assert.ok(js.includes('var __modLp'), '補助関数がない');
  assert.ok(/while \(__modLp\("L\d+", \(globalThis\.__lgGo !== false\)\)\)/.test(js), 'code に差し込まれていない');
  assert.ok(/while \(__modLp\("L\d+", \(globalThis\.__lgGo\)\)\)/.test(js), 'runtime に差し込まれていない');
  const polished = await P(() => { try { new Function(generateBlocklyProgramJs()); return true; } catch (e) { return e.message; } });
  assert.equal(polished, true);
});

await test('使っていない作品には、補助関数は入らない（MODブロックなし）', async () => {
  const js = await P(() => {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [] } }, mlcBlocklyWorkspace);
    regenerateInteractionsFromBlockly(); return generateBlocklyProgramJs();
  });
  assert.ok(!js.includes('__modLp'));
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
