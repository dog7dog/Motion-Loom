// MOD API: コーディングブロックの拡張（AnimationApp.blocks）の回帰テスト。
//   node mod-blocks.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const P = (fn, arg) => page.evaluate(fn, arg);

// Blockly を読み込む前に登録（普通のMODと同じ。あとから defineMlcBlocks が拾う）
await test('登録: カテゴリ・動作・値・条件・イベント（読み込み前でもよい）と、不正な登録の拒否', async () => {
  const r = await P(() => {
    const b = AnimationApp.blocks, o = {};
    o.cat = b.registerCategory('mod_t', { name: 'テストMOD', colour: 160 });
    o.catDup = b.registerCategory('mod_t', { name: 'dup' });
    o.action = b.register('mod_t_log', { kind: 'action', category: 'mod_t', parts: ['記録する', { text: 'MSG', def: 'hi' }, { checkbox: 'LOUD', def: true }, '大きく'],
      runtime: 'function modTLog(m, loud) { globalThis.__modLog = (globalThis.__modLog || []).concat(loud ? String(m).toUpperCase() : m); }',
      code: c => 'modTLog(' + c.json(c.field('MSG')) + ', ' + c.checked('LOUD') + ');' });
    o.value = b.register('mod_t_double', { kind: 'value', category: 'mod_t', output: 'Number', parts: ['2倍', { value: 'V', check: 'Number' }], code: c => '(' + c.value('V', 0) + ') * 2' });
    o.cond = b.register('mod_t_big', { kind: 'condition', category: 'mod_t', parts: [{ value: 'V', check: 'Number' }, 'が10より大きい'], code: c => c.value('V', 0) + ' > 10' });
    o.event = b.register('mod_t_when', { kind: 'event', parts: ['テストが始まったとき'], wrap: c => '(async function () {\n' + c.body + '})();' });
    o.badKind = b.register('mod_t_bad1', { kind: 'nope', parts: ['x'], code: () => '' });
    o.badName = b.register('1bad', { kind: 'action', parts: ['x'], code: () => '' });
    o.noCode = b.register('mod_t_bad2', { kind: 'action', parts: ['x'] });
    o.noCat = b.register('mod_t_bad3', { kind: 'action', category: 'nothing', parts: ['x'], code: () => '' });
    o.dupType = b.register('mod_t_log', { kind: 'action', parts: ['x'], code: () => '' });
    o.clash = b.register('mlc_wait', { kind: 'action', parts: ['x'], code: () => '' });
    o.badRuntime = b.register('mod_t_bad4', { kind: 'action', parts: ['x'], runtime: 'function (', code: () => '' });
    return o;
  });
  assert.deepEqual([r.cat, r.catDup, r.action, r.value, r.cond, r.event], [true, false, true, true, true, true]);
  assert.deepEqual([r.badKind, r.badName, r.noCode, r.noCat, r.dupType, r.clash, r.badRuntime], [false, false, false, false, false, false, false]);
});

await page.evaluate(({ base }) => { const d = JSON.parse(JSON.stringify(base)); d.shapes = []; d.docW = 880; d.docH = 520; d.blockly = {}; d.interactions = []; deserializeProject(d); }, { base });
await openCoding(page);
const build = blocks => P(b => { Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: b } }, mlcBlocklyWorkspace); regenerateInteractionsFromBlockly(); return generateBlocklyProgramJs(); }, blocks);
const num = n => ({ block: { type: 'math_number', fields: { NUM: n } } });

await test('Blockly: ブロックが定義され、MODのカテゴリと、イベントはトリガーに並ぶ', async () => {
  const r = await P(() => {
    const tb = mlcToolboxJson().contents; const cat = tb.find(c => c.name === 'テストMOD');
    const trig = tb.find(c => c.name === 'トリガー').contents.map(b => b.type);
    return { defined: ['mod_t_log', 'mod_t_double', 'mod_t_big', 'mod_t_when'].every(t => !!Blockly.Blocks[t]), cat: cat && cat.contents.map(b => b.type), trig: trig.includes('mod_t_when'), colour: cat && cat.colour,
      missing: !!Blockly.Blocks.mlc_mod_missing && !!Blockly.Blocks.mlc_mod_missing_value };
  });
  assert.equal(r.defined, true); assert.deepEqual(r.cat, ['mod_t_log', 'mod_t_double', 'mod_t_big']); assert.equal(r.trig, true); assert.equal(r.colour, '160'); assert.equal(r.missing, true);
});

await test('コード生成: 動作・値・条件・イベントが組み合わさり、補助コード付きで動く', async () => {
  const js = await build([{ type: 'mod_t_when', x: 20, y: 20, next: { block: {
    type: 'mod_t_log', fields: { MSG: 'start', LOUD: 'FALSE' }, next: { block: {
      type: 'controls_if', inputs: {
        IF0: { block: { type: 'mod_t_big', inputs: { V: { block: { type: 'mod_t_double', inputs: { V: num(6) } } } } } },
        DO0: { block: { type: 'mod_t_log', fields: { MSG: 'big', LOUD: 'TRUE' } } } } } } } } }]);
  assert.ok(js.includes('function modTLog'), '補助コードが入る');
  assert.ok(js.includes('try {') && js.includes('modTLog("start", false)'));
  await P(js => { globalThis.__modLog = []; new Function('document', 'IntersectionObserver', 'window', 'setInterval', js)(document, IntersectionObserver, window, setInterval); }, js);
  await page.waitForTimeout(100);
  assert.deepEqual(await P(() => globalThis.__modLog), ['start', 'BIG'], '12 > 10 なので分岐の中が動く');
  const js2 = await build([{ type: 'mod_t_when', x: 20, y: 20, next: { block: { type: 'controls_if', inputs: {
    IF0: { block: { type: 'mod_t_big', inputs: { V: { block: { type: 'mod_t_double', inputs: { V: num(2) } } } } } },
    DO0: { block: { type: 'mod_t_log', fields: { MSG: 'no', LOUD: 'FALSE' } } } } } } }]);
  await P(js => { globalThis.__modLog = []; new Function('document', 'IntersectionObserver', 'window', 'setInterval', js)(document, IntersectionObserver, window, setInterval); }, js2);
  await page.waitForTimeout(100);
  assert.deepEqual(await P(() => globalThis.__modLog), [], '4 > 10 は偽');
});

await test('補助コードは、そのMODのブロックを使ったときだけ入る', async () => {
  assert.ok(!(await build([{ type: 'mlc_when_load', x: 20, y: 20, next: { block: { type: 'mlc_wait', fields: { SEC: 1 } } } }])).includes('modTLog'));
});

await test('壊れたコード: 構文エラー・例外・式の例外でも他は止まらず、警告が出る', async () => {
  await P(() => {
    const b = AnimationApp.blocks;
    b.register('mod_t_syntax', { kind: 'action', category: 'mod_t', parts: ['構文エラー'], code: () => 'if (' });
    b.register('mod_t_throw', { kind: 'action', category: 'mod_t', parts: ['生成で例外'], code: () => { throw new Error('gen boom'); } });
    b.register('mod_t_rt', { kind: 'action', category: 'mod_t', parts: ['実行で例外'], code: () => 'null.x;' });
    b.register('mod_t_badexpr', { kind: 'value', category: 'mod_t', output: 'Number', parts: ['壊れた式'], code: () => '1 +' });
    b.register('mod_t_rtexpr', { kind: 'value', category: 'mod_t', output: 'Number', parts: ['実行で例外の式'], code: () => 'null.y' });
  });
  const js = await build([{ type: 'mod_t_when', x: 20, y: 20, next: { block: { type: 'mod_t_syntax', next: { block: { type: 'mod_t_throw', next: { block: { type: 'mod_t_rt', next: { block: {
    type: 'mod_t_log', fields: { MSG: 'survived', LOUD: 'FALSE' } } } } } } } } } }]);
  await P(js => { globalThis.__modLog = []; globalThis.__errs = []; const ce = console.error; console.error = (...a) => { globalThis.__errs.push(a.join(' ')); }; new Function('document', 'IntersectionObserver', 'window', 'setInterval', js)(document, IntersectionObserver, window, setInterval); setTimeout(() => { console.error = ce; }, 80); }, js);
  await page.waitForTimeout(150);
  assert.deepEqual(await P(() => globalThis.__modLog), ['survived'], '壊れたブロックの後ろのブロックは動く');
  assert.ok((await P(() => globalThis.__errs)).some(e => e.includes('mod_t_rt')), '実行時の例外は握りつぶさずコンソールへ');
  const warns = await P(() => findModBlockProblems(mlcBlocklyWorkspace).map(w => w.message));
  assert.ok(warns.some(w => w.includes('mod_t_syntax') && w.includes('構文エラー')), JSON.stringify(warns));
  const v = await build([{ type: 'mlc_when_load', x: 20, y: 20, next: { block: { type: 'variables_set', fields: { VAR: { id: 'v1' } }, inputs: { VALUE: { block: { type: 'mod_t_badexpr' } } } } } }]);
  assert.ok(v.includes('= 0') || v.includes('=0'), '壊れた式は既定値(0)に置き換わる: ' + v.slice(-120));
});

await test('MOD未導入の印: 保存・再読み込みでも中身が残り、MODが入ると元に戻る', async () => {
  const state = await P(() => {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'mod_t_when', x: 10, y: 10, next: { block: { type: 'mod_ghost_a', fields: { SPEED: 7 }, next: { block: { type: 'mod_t_log', fields: { MSG: 'after', LOUD: 'FALSE' } } } } } },
      { type: 'mlc_when_load', x: 10, y: 200, next: { block: { type: 'controls_if', inputs: { IF0: { block: { type: 'logic_compare', fields: { OP: 'GT' }, inputs: { A: { block: { type: 'mod_ghost_v' } }, B: { block: { type: 'math_number', fields: { NUM: 1 } } } } } } } } } }] } }, mlcBlocklyWorkspace);
    return null;
  }).catch(() => 'threw');
  assert.equal(state, 'threw', '前処理なしで未知のブロックを読むと失敗する（これが前処理が必要な理由）');
  const r = await P(() => {
    const st = { blocks: { languageVersion: 0, blocks: [{ type: 'mod_t_when', x: 10, y: 10, next: { block: { type: 'mod_ghost_a', fields: { SPEED: 7 }, next: { block: { type: 'mod_t_log', fields: { MSG: 'after', LOUD: 'FALSE' } } } } } },
      { type: 'mlc_when_load', x: 10, y: 200, next: { block: { type: 'controls_if', inputs: { IF0: { block: { type: 'logic_compare', fields: { OP: 'GT' }, inputs: { A: { block: { type: 'mod_ghost_v', fields: { Q: 'z' } } }, B: { block: { type: 'math_number', fields: { NUM: 1 } } } } } } } } } }] } };
    const o = {};
    restoreBlocklyState(st);
    o.types = mlcBlocklyWorkspace.getAllBlocks(false).map(b => b.type).filter(t => t.startsWith('mlc_mod_missing'));
    o.warn = findModBlockProblems(mlcBlocklyWorkspace).map(w => w.message).filter(m => m.includes('mod_ghost'));
    o.code = generateBlocklyProgramJs().includes('modTLog("after"');
    const saved = serializeBlocklyState();
    o.savedMissing = JSON.stringify(saved).includes('mod_ghost_a') && JSON.stringify(saved).includes('mod_ghost_v');
    // MODが入った
    AnimationApp.blocks.register('mod_ghost_a', { kind: 'action', category: 'mod_t', parts: ['速さ', { num: 'SPEED', def: 1 }], code: c => 'globalThis.__ghost = ' + c.number('SPEED') + ';' });
    AnimationApp.blocks.register('mod_ghost_v', { kind: 'value', category: 'mod_t', output: 'Number', parts: ['値', { text: 'Q', def: '' }], code: c => c.json(c.field('Q')).length });
    restoreBlocklyState(saved);
    const blocks = mlcBlocklyWorkspace.getAllBlocks(false);
    o.restored = blocks.filter(b => b.type.startsWith('mod_ghost')).map(b => b.type + ':' + (b.getFieldValue('SPEED') ?? b.getFieldValue('Q')));
    o.stillMissing = blocks.filter(b => b.type.startsWith('mlc_mod_missing')).length;
    o.next = mlcBlocklyWorkspace.getAllBlocks(false).some(b => b.type === 'mod_t_log');
    return o;
  });
  assert.deepEqual(r.types.sort(), ['mlc_mod_missing', 'mlc_mod_missing_value']);
  assert.equal(r.warn.length, 2, '未導入を知らせる警告が出る'); assert.equal(r.code, true, '印の後ろのブロックは動く'); assert.equal(r.savedMissing, true, '保存しても元の情報が残る');
  assert.deepEqual(r.restored.sort(), ['mod_ghost_a:7', 'mod_ghost_v:z'], '入れ直すと値ごと元に戻る'); assert.equal(r.stillMissing, 0); assert.equal(r.next, true);
});

await test('連携: list / get / onRegister と、別MODの値ブロックを共通の型名でつなげる', async () => {
  const r = await P(() => {
    const b = AnimationApp.blocks, o = {}, seen = [];
    const off = b.onRegister(e => seen.push(e.type));
    b.registerCategory('mod_t2', { name: 'テスト2', colour: 30 });
    b.register('mod_vecmod_make', { kind: 'value', category: 'mod_t2', output: 'mod_vecmod:Vector', parts: ['ベクトル', { num: 'X', def: 1 }], code: c => '{ x: ' + c.number('X') + ' }' });
    b.register('mod_usermod_len', { kind: 'value', category: 'mod_t2', output: 'Number', parts: ['長さ', { value: 'V', check: 'mod_vecmod:Vector' }], code: c => '(' + c.value('V', '{x:0}') + ').x' });
    off(); b.register('mod_t2_after', { kind: 'action', category: 'mod_t2', parts: ['x'], code: () => '' });
    o.seen = seen; o.get = b.get('mod_vecmod_make'); o.list = b.list({ category: 'mod_t2' }).map(x => x.type); o.cats = b.listCategories().some(c => c.id === 'mod_t2');
    const w = mlcBlocklyWorkspace; w.clear();
    const a = w.newBlock('mod_vecmod_make'), u = w.newBlock('mod_usermod_len');
    u.getInput('V').connection.connect(a.outputConnection);
    o.connected = u.getInputTargetBlock('V') === a;
    const bad = w.newBlock('math_number'); const u2 = w.newBlock('mod_usermod_len');
    try { u2.getInput('V').connection.connect(bad.outputConnection); o.mismatch = u2.getInputTargetBlock('V') === bad; } catch (e) { o.mismatch = false; }
    return o;
  });
  assert.deepEqual(r.seen, ['mod_vecmod_make', 'mod_usermod_len']); assert.equal(r.get.kind, 'value'); assert.equal(r.get.output, 'mod_vecmod:Vector');
  assert.deepEqual(r.list.sort(), ['mod_t2_after', 'mod_usermod_len', 'mod_vecmod_make']); assert.equal(r.cats, true);
  assert.equal(r.connected, true, '共通の型名なら別MODのブロックにつながる'); assert.equal(r.mismatch, false, '型が違えばつながらない');
});

await test('既存のブロック・保存形式はそのまま（MODブロックを使わない作品の生成コードは変わらない）', async () => {
  const js = await build([{ type: 'mlc_when_load', x: 20, y: 20, next: { block: { type: 'mlc_wait', fields: { SEC: 1 } } } }]);
  assert.ok(!js.includes('MODブロック')); assert.ok(js.includes('mlcWait'));
  assert.equal(await P(() => ['registerTriggerBlock', 'registerActionBlock', 'physics', 'data', 'scene', 'on'].every(k => k in AnimationApp)), true);
});


await test('書き出したHTMLの中でも動く（補助コード込み・アプリ本体なしで）', async () => {
  await build([{ type: 'mod_t_when', x: 20, y: 20, next: { block: { type: 'mod_t_log', fields: { MSG: 'exported', LOUD: 'TRUE' } } } }]);
  const html = await P(async () => { await ensureBlocklyForCodegen(); return buildSiteHtml(); });
  assert.ok(html.includes('function modTLog') && !html.includes('AnimationApp'), '補助コードは入り、アプリ本体には依存しない');
  const v = await page.context().newPage(); const ve = []; v.on('pageerror', e => ve.push(e.message));
  await v.setContent(html); await v.waitForTimeout(300);
  assert.deepEqual(await v.evaluate(() => globalThis.__modLog), ['EXPORTED']); assert.deepEqual(ve, []); await v.close();
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
