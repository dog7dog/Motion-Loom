// MOD: 権限・名前空間・エラー隔離・ログ・依存関係・APIバージョンの回帰テスト。
//   node mod-guard.mjs [engine]
import { openApp } from './lib.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const JSZip = require('jszip');

const engine = process.argv[2] || 'chromium';
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const P = (fn, arg) => page.evaluate(fn, arg);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wam-mod-'));
async function makeZip(name, manifest, main) {
  const z = new JSZip(); z.file('mod.json', JSON.stringify(manifest)); z.file('main.js', main);
  const p = path.join(tmp, name + '.zip'); fs.writeFileSync(p, await z.generateAsync({ type: 'nodebuffer' })); return p;
}
// UI経由で入れる。権限の確認ダイアログが出たら okPerm に従う
async function install(zipPath, { okPerm = true } = {}) {
  // MOD一覧を開く直後は、ファイル選択の受け付けが整うまで少しかかることがある（WebKitで確認）。出なければ開き直して1回だけ再試行する
  for (let attempt = 0; ; attempt++) {
    await closeDialogs();
    await P(() => showModsModal());
    await page.waitForSelector('#zip-mod-input', { state: 'attached' }); await page.waitForTimeout(300);
    await page.setInputFiles('#zip-mod-input', zipPath);
    try { await page.waitForSelector('#zip-sec-ok', { timeout: 6000 }); break; } catch (e) { if (attempt >= 1) throw e; }
  }
  await page.click('#zip-sec-ok');
  await page.waitForTimeout(700);
  const dlg = await page.locator('.mlc-modal-overlay').last().innerText().catch(() => '');
  return dlg;
}
const closeDialogs = async () => { for (let i = 0; i < 3; i++) { if (await page.locator('.mlc-modal-overlay').count()) await page.keyboard.press('Escape'); await page.waitForTimeout(100); } };
const mod = id => P(id => { const m = LoadedZipMods.find(x => x.id === id); return m ? { enabled: m.enabled, off: m._off || null, reason: m._reason || null, suspended: m._suspended || null, error: m.error || null } : null; }, id);

await test('バージョン範囲の判定', async () => {
  const r = await P(() => { const s = mlcModGuard.satisfies; return [s('1.2.0', '*'), s('1.2.0', '^1.0'), s('1.2.0', '>=1.3'), s('1.2.0', '>=1.0 <2'), s('1.2.0', '~1.2'), s('1.2.0', '~1.1'), s('1.2.0', '1'), s('1.2.0', '2'), s('1.2.0', '1.2.0'), s('1.2.0', '<1.2.0')]; });
  assert.deepEqual(r, [true, true, false, true, true, false, true, false, true, false]);
  assert.equal(await P(() => AnimationApp.apiVersion), '1.5.0');
});

await test('従来形式（permissions なし）のMOD: 全機能が使え、ログとエラー隔離も効く', async () => {
  const z = await makeZip('legacy', { id: 'legacy_mod', name: 'Legacy', version: '1.0.0', scripts: ['main.js'] },
    `const api = window.AnimationApp; api.registerMod({id:'legacy_mod'});
     api.registerTool({ id: 'tool_without_prefix', name: 'T', icon: 'x', onClick(){ throw new Error('tool boom'); } });
     api.log.info('hello', {a:1});
     window.__legacyApi = api;`);
  await install(z); await closeDialogs();
  assert.deepEqual((await mod('legacy_mod')).enabled, true);
  const r = await P(() => ({ id: __legacyApi.modId, logs: AnimationApp.getModLogs('legacy_mod').map(l => l.msg), info: AnimationApp.getModInfo('legacy_mod'), real: window.AnimationApp === __legacyApi }));
  assert.equal(r.id, 'legacy_mod'); assert.ok(r.logs.some(m => m.includes('hello')), JSON.stringify(r.logs)); assert.equal(r.info.strict, false); assert.equal(r.real, false, '実行が終わったら window.AnimationApp は本物に戻る');
});

await test('権限を宣言したMOD: 入れる前に確認が出て、宣言した操作だけ通り、宣言のない操作・名前空間違反は止まる', async () => {
  const z = await makeZip('strict', { id: 'strict_mod', name: 'Strict', version: '1.0.0', apiVersion: '>=1.1', permissions: ['shapes.read', 'events'], scripts: ['main.js'] },
    `const api = window.AnimationApp; const out = {};
     const t = f => { try { f(); return 'ok'; } catch (e) { return e.name + ': ' + e.message.slice(0, 80); } };
     out.read = t(() => api.getLayers());
     out.on = t(() => api.on('projectLoad', () => {}));
     out.write = t(() => api.addShape({ type: 'rect', x: 0, y: 0, w: 5, h: 5 }));
     out.physics = t(() => api.physics.isRunning());
     out.dataOwn = t(() => api.data.get('strict_mod', 'k'));
     out.blocks = t(() => api.blocks.register('mod_strict_x', { kind: 'action', parts: ['x'], code: () => '' }));
     out.lib = t(() => api.libraries.load('x'));
     out.free = t(() => { api.toast('ti-check', 'x'); api.redraw(); api.log.info('free'); });
     window.__strictOut = out;`);
  const dlg = await install(z);
  assert.ok(dlg.includes('次の操作を行うと宣言') && dlg.includes('図形・レイヤーを読む') && dlg.includes('本体の出来事'), '求める権限が見える: ' + dlg.slice(0, 200));
  await page.getByRole('button', { name: 'インストール' }).last().click().catch(() => {}); await page.waitForTimeout(800); await closeDialogs();
  assert.equal((await mod('strict_mod')).enabled, true);
  const o = await P(() => __strictOut);
  assert.equal(o.read, 'ok'); assert.equal(o.on, 'ok'); assert.equal(o.free, 'ok');
  for (const k of ['write', 'physics', 'dataOwn', 'blocks', 'lib']) assert.ok(o[k].startsWith('ModPermissionError'), k + ' → ' + o[k]);
  const logs = await P(() => AnimationApp.getModLogs('strict_mod').map(l => l.msg));
  assert.ok(logs.some(m => m.includes('shapes.write')), '権限エラーがそのMODのログに残る');
  assert.equal((await P(() => shapes.length)), 0, '止められた addShape は実行されていない');
});

await test('名前空間: 権限を宣言したMODは、id がMOD名で始まらないと登録できない', async () => {
  const z = await makeZip('ns', { id: 'ns_mod', name: 'NS', version: '1.0.0', permissions: ['ui', 'blocks', 'data'], scripts: ['main.js'] },
    `const api = window.AnimationApp; const out = {};
     const t = f => { try { f(); return 'ok'; } catch (e) { return e.name; } };
     out.toolBad = t(() => api.registerTool({ id: 'other_tool', name: 'x', icon: 'x' }));
     out.toolOk = t(() => api.registerTool({ id: 'ns_mod_tool', name: 'x', icon: 'x' }));
     out.blockBad = t(() => api.blocks.register('plain_block', { kind: 'action', parts: ['x'], code: () => '' }));
     out.blockOk = t(() => api.blocks.register('mod_ns_mod_block', { kind: 'action', parts: ['x'], code: () => '' }));
     out.catOk = t(() => api.blocks.registerCategory('ns_mod_cat', { name: 'c' }));
     out.dataOther = t(() => api.data.get('someone_else', 'k'));
     out.dataOwn = t(() => api.data.set('ns_mod', 'k', 1));
     window.__nsOut = out;`);
  await install(z); await page.getByRole('button', { name: 'インストール' }).last().click().catch(() => {}); await page.waitForTimeout(800); await closeDialogs();
  const o = await P(() => __nsOut);
  assert.deepEqual(o, { toolBad: 'ModNamespaceError', toolOk: 'ok', blockBad: 'ModNamespaceError', blockOk: 'ok', catOk: 'ok', dataOther: 'ModPermissionError', dataOwn: 'ok' });
  const info = await P(() => AnimationApp.blocks.get('mod_ns_mod_block'));
  assert.equal(info.modId, 'ns_mod', 'ブロックにMODの名前が付く');
});

await test('エラー隔離: コールバックの例外は本体に出ず、MODごとに数え、続くと購読を解除して停止する', async () => {
  const z = await makeZip('boom', { id: 'boom_mod', name: 'Boom', version: '1.0.0', permissions: ['events'], scripts: ['main.js'] },
    `const api = window.AnimationApp; window.__boomCalls = 0;
     api.on('shapeAdd', () => { window.__boomCalls++; throw new Error('handler boom'); });
     window.__boomApi = api;`);
  await install(z); await page.getByRole('button', { name: 'インストール' }).last().click().catch(() => {}); await page.waitForTimeout(800); await closeDialogs();
  const before = errors.length;
  await P(async () => { for (let i = 0; i < 8; i++) { saveState(); shapes.push({ type: 'rect', id: 'b' + i, name: 'b', x: i, y: 0, w: 5, h: 5, layerId: 'layer-1', engine: 'canvas2d' }); syncAll(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); } });
  const r = await P(() => ({ calls: __boomCalls, info: AnimationApp.getModInfo('boom_mod'), z: LoadedZipMods.find(m => m.id === 'boom_mod')._suspended }));
  assert.equal(r.info.suspended, true, '停止した'); assert.ok(r.calls <= 5, '5回で止まる（呼び出し: ' + r.calls + '）'); assert.ok(r.z);
  assert.equal(errors.slice(before).filter(e => e.startsWith('pageerror')).length, 0, 'MODの例外が本体のエラーとして出ない');
  assert.equal((await mod('strict_mod')).suspended, null, '他のMODは止まらない');
  const logs = await P(() => AnimationApp.getModLogs('boom_mod').map(l => l.msg));
  assert.ok(logs.some(m => m.includes('停止')));
  await P(() => { shapes.length = 0; });
});

await test('依存関係とAPIバージョン: 満たさないMODは入れられず、起動時は理由つきで止まり、並び順は依存先が先', async () => {
  const bad1 = await makeZip('needapi', { id: 'needapi_mod', version: '1.0.0', apiVersion: '>=9.0', scripts: ['main.js'] }, 'window.__needapi = 1;');
  const bad2 = await makeZip('needdep', { id: 'needdep_mod', version: '1.0.0', dependencies: { nothere_mod: '>=1.0.0' }, scripts: ['main.js'] }, 'window.__needdep = 1;');
  const unk = await makeZip('unkperm', { id: 'unkperm_mod', version: '1.0.0', permissions: ['teleport'], scripts: ['main.js'] }, 'window.__unk = 1;');
  for (const z of [bad1, bad2, unk]) { await install(z); }
  const t = await page.locator('.mlc-modal-overlay').last().innerText().catch(() => '');
  await closeDialogs();
  assert.equal(await P(() => !!(window.__needapi || window.__needdep || window.__unk)), false, '実行されていない');
  assert.equal(await P(() => ['needapi_mod', 'needdep_mod', 'unkperm_mod'].some(id => LoadedZipMods.some(m => m.id === id))), false, '取り込まれていない');
  // 正常な依存
  const base = await makeZip('basemod', { id: 'base_mod', version: '1.2.0', scripts: ['main.js'] }, '(window.__order = window.__order || []).push("base");');
  const dep = await makeZip('depmod', { id: 'dep_mod', version: '1.0.0', dependencies: { base_mod: '^1.0' }, scripts: ['main.js'] }, '(window.__order = window.__order || []).push("dep");');
  const depBad = await makeZip('depbad', { id: 'depbad_mod', version: '1.0.0', dependencies: { base_mod: '>=2.0' }, scripts: ['main.js'] }, 'window.__depbad = 1;');
  await install(dep); await closeDialogs();
  assert.equal(await P(() => LoadedZipMods.some(m => m.id === 'dep_mod')), false, '依存先が無いと入れられない');
  await install(base); await closeDialogs(); await install(dep); await closeDialogs(); await install(depBad); await closeDialogs();
  assert.equal(await P(() => LoadedZipMods.some(m => m.id === 'dep_mod' && m.enabled)), true);
  assert.equal(await P(() => LoadedZipMods.some(m => m.id === 'depbad_mod')), false, 'バージョンが合わないと入れられない');
  assert.deepEqual(await P(() => mlcModGuard.dependentsOf('base_mod')), ['dep_mod']);
  // 再読み込み: 依存先が先に動く／依存先を無効にすると依存するMODは理由つきで止まる
  await P(() => { localStorage.removeItem('wamDisabledMods'); });
  await page.reload(); await page.waitForTimeout(2500);
  assert.deepEqual(await P(() => window.__order), ['base', 'dep'], '依存先が先に動く');
  await P(() => setModEnabled('base_mod', false));
  await page.reload(); await page.waitForTimeout(2500);
  const m = await mod('dep_mod');
  assert.equal(m.enabled, false); assert.equal(m.off, 'dep'); assert.ok(m.reason && m.reason.includes('base_mod'), m.reason);
  await P(() => localStorage.removeItem('wamDisabledMods'));
});

await test('権限の確認でキャンセルすると、入らない（同じIDの既存MODも消えない）', async () => {
  const z = await makeZip('cancel', { id: 'strict_mod', name: 'Replace', version: '9.9.9', permissions: ['shapes.read'], scripts: ['main.js'] }, 'window.__replaced = 1;');
  await install(z);
  await page.getByRole('button', { name: 'キャンセル' }).last().click(); await page.waitForTimeout(500); await closeDialogs();
  assert.equal(await P(() => !!window.__replaced), false);
  assert.equal(await P(() => LoadedZipMods.find(m => m.id === 'strict_mod').version), '1.0.0', '元のMODのまま');
});

await test('MOD一覧: 理由・権限・ログが見える', async () => {
  await page.reload(); await page.waitForTimeout(2500);
  await P(() => showModsModal());
  const text = await page.locator('#mod-modal').innerText();
  assert.ok(text.includes('権限宣言あり') && text.includes('権限宣言なし'), '権限の有無');
  assert.ok(text.includes('エラーで停止中') === false, '再読み込みで停止は解除される');
  await page.locator('.mod-log-btn').first().click(); await page.waitForTimeout(200);
  assert.ok((await page.locator('.mlc-modal-overlay').last().innerText()).includes('MODのログ'));
  await closeDialogs();
});

await test('従来のMOD（実MOD zip）も、そのまま入れて動かせる', async () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'old-mods');
  const zips = fs.readdirSync(dir).filter(f => f.endsWith('.zip')).sort();
  for (const z of zips) { await install(path.join(dir, z)); await closeDialogs(); }
  const bad = await P(zs => LoadedZipMods.filter(m => m.error || (!m.enabled && m._off !== 'user')).map(m => m.id + ':' + (m.error || m._reason || m._off)).filter(x => !x.startsWith('base_mod') && !x.startsWith('dep_mod')), zips);
  assert.deepEqual(bad, []);
});

fs.rmSync(tmp, { recursive: true, force: true });
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
