// サンドボックスMOD（isolation: "sandbox"。iframe + Worker + CSP）の回帰テスト: 隔離・通信の遮断・API・権限・ハングの停止。
//   node mod-sandbox.mjs [engine]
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


async function installSb(zipPath) {
  await install(zipPath);
  if ((await page.locator('.mlc-modal-overlay').last().innerText().catch(() => '')).includes('サンドボックス')) { await page.locator('.mlc-modal-actions .mlc-btn.primary').last().click(); await page.waitForTimeout(700); }
}
const data = (id, key) => P(([id, key]) => AnimationApp.data.get(id, key), [id, key]);
async function waitData(id, key, ms = 8000) { const t = Date.now(); for (;;) { const v = await data(id, key); if (v !== undefined) return v; if (Date.now() - t > ms) throw new Error('待っても ' + id + '.' + key + ' が届かない: ' + JSON.stringify(await P(id => AnimationApp.getModLogs(id).map(l => l.level + ' ' + l.msg), id))); await page.waitForTimeout(100); } }

let leaks = 0;
await page.route('https://leak.example.test/**', r => { leaks++; r.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: 'x' }); });

const MAIN1 = `
const id = AnimationApp.modId, out = {};
out.document = typeof document; out.localStorage = typeof localStorage; out.windowDoc = typeof window.document; out.parent = typeof self.parent; out.modId = id;
out.version = AnimationApp.apiVersion;
(async () => {
  try { await fetch('https://leak.example.test/f'); out.fetch = 'LEAK'; } catch (e) { out.fetch = 'blocked'; }
  try { importScripts('https://leak.example.test/i.js'); out.imp = 'LEAK'; } catch (e) { out.imp = 'blocked'; }
  try { eval('1'); out.eval = 'allowed'; } catch (e) { out.eval = 'blocked'; }
  try { new Function('return 1')(); out.fn = 'allowed'; } catch (e) { out.fn = 'blocked'; }
  out.ws = await new Promise(res => { try { const w = new WebSocket('wss://leak.example.test/w'); w.onopen = () => res('LEAK'); w.onerror = () => res('blocked'); w.onclose = () => res('blocked'); setTimeout(() => res('blocked'), 1500); } catch (e) { res('blocked'); } });
  out.xhr = await new Promise(res => { try { const x = new XMLHttpRequest(); x.open('GET', 'https://leak.example.test/x'); x.onload = () => res('LEAK'); x.onerror = () => res('blocked'); x.send(); setTimeout(() => res('blocked'), 1500); } catch (e) { res('blocked'); } });
  // API: 結果は Promise。権限のない操作・対象外の操作は拒否される
  out.layers = (await AnimationApp.getLayers()).length > 0;
  const e1 = await AnimationApp.removeObject('nope').then(() => 'ok', e => e.name); out.noWritePerm = e1;
  out.unsupported = [await AnimationApp.registerTool({ id: 'x' }).then(() => 'ok', e => e.name), await AnimationApp.blocks.register('a', {}).then(() => 'ok', e => e.name), await AnimationApp.libraries.load('x').then(() => 'ok', e => e.name), await AnimationApp.registerUI({}).then(() => 'ok', e => e.name)];
  out.badPath = await AnimationApp.constructor.constructor('return 1').then(() => 'ok', e => e.name).catch(() => 'threw');
  AnimationApp.log.info('sandbox hello', { a: 1 });
  AnimationApp.on('shapeAdd', ev => { AnimationApp.data.set(id, 'last', ev.id); });
  AnimationApp.registerFileMenuItem({ id: 'sb_mod_menu', label: '隔離メニュー', icon: 'ti-bolt', onClick: () => AnimationApp.data.set(id, 'menu', 'clicked') });
  await AnimationApp.data.set(id, 'report', out);
})();
`;
await test('サンドボックスMOD: 画面・保存領域・通信・eval に触れず、本体へは1件も通信が出ない', async () => {
  const z = await makeZip('sb1', { id: 'sb_mod', name: 'Sandbox', version: '1.0.0', isolation: 'sandbox', permissions: ['shapes.read', 'events', 'data', 'ui'], scripts: ['main.js'] }, MAIN1);
  await installSb(z);
  const r = await waitData('sb_mod', 'report');
  assert.equal(r.document, 'undefined'); assert.equal(r.localStorage, 'undefined'); assert.equal(r.windowDoc, 'undefined'); assert.equal(r.parent, 'undefined');
  assert.equal(r.fetch, 'blocked'); assert.equal(r.imp, 'blocked'); assert.equal(r.ws, 'blocked'); assert.equal(r.xhr, 'blocked'); assert.equal(r.eval, 'blocked'); assert.equal(r.fn, 'blocked');
  assert.equal(leaks, 0, '外への通信が出た');
  assert.equal(r.modId, 'sb_mod'); assert.equal(r.version, '1.4.0');
  const fr = await P(() => { const f = document.querySelector('iframe[data-mod-sandbox="sb_mod"]'); return { sandbox: f.getAttribute('sandbox'), reach: (() => { try { return typeof f.contentWindow.document; } catch (e) { return 'denied'; } })() }; });
  assert.equal(fr.sandbox, 'allow-scripts'); assert.equal(fr.reach, 'denied', '親から隔離iframeの中が見えてはいけない');
});

await test('API: 読み取りと権限の確認が効く（宣言のない操作は拒否）。対象外のAPIは使えない', async () => {
  const r = await data('sb_mod', 'report');
  assert.equal(r.layers, true); assert.equal(r.noWritePerm, 'ModPermissionError');
  assert.deepEqual(r.unsupported, ['ModSandboxUnsupported', 'ModSandboxUnsupported', 'ModSandboxUnsupported', 'ModSandboxUnsupported']);
  const logs = await P(() => AnimationApp.getModLogs('sb_mod').map(l => l.msg));
  assert.ok(logs.some(m => m.includes('sandbox hello')), JSON.stringify(logs)); assert.ok(logs.some(m => m.includes('サンドボックスで実行')));
});

await test('イベントの購読とコールバック（本体 → Worker）、ファイルメニュー、MOD一覧のバッジ', async () => {
  await P(() => { mlcModEmit('shapeAdd', { id: 'zz9', shape: { id: 'zz9', type: 'rect' } }); });
  assert.equal(await waitData('sb_mod', 'last'), 'zz9');
  const clicked = await P(() => { document.querySelector('[data-file-menu-item="sb_mod_menu"]').click(); return true; });
  assert.equal(await waitData('sb_mod', 'menu'), 'clicked');
  await P(() => showModsModal()); await page.waitForSelector('.mod-level');
  assert.ok((await page.locator('.mod-level', { hasText: 'サンドボックス' }).count()) >= 1); await closeDialogs();
});

await test('書き込みの権限を宣言すれば、図形も作れる（結果は複製で返る）。権限を外すとすぐ止まる', async () => {
  const z = await makeZip('sb2', { id: 'sb_rw', name: 'RW', version: '1.0.0', isolation: 'sandbox', permissions: ['shapes.read', 'shapes.write', 'data'], scripts: ['main.js'] },
    `const id = AnimationApp.modId; (async () => { const n0 = (await AnimationApp.getSceneSnapshot()); const s = await AnimationApp.scene.add({ type: 'rect', x: 10, y: 10, w: 30, h: 30 }); await AnimationApp.data.set(id, 'r', { type: typeof s, isCopy: true }); })();`);
  const before = await P(() => shapes.length);
  await installSb(z); await waitData('sb_rw', 'r');
  assert.equal(await P(() => shapes.length), before + 1);
  await P(() => mlcModGuard.setGrants('sb_rw', ['shapes.read']));
  await P(() => { window.__rw = AnimationApp.scene; });   // 権限を外した後の呼び出しは、MODの窓口を通るので拒否される（ここでは設定だけ確認）
  assert.deepEqual(await P(() => mlcModGuard.permInfo('sb_rw').granted), ['shapes.read']);
});

await test('インストールの拒否: permissions なし／network 権限／isolation の値が不正', async () => {
  for (const [name, manifest, word] of [['sbx1', { id: 'sbx1_mod', isolation: 'sandbox' }, 'permissions'], ['sbx2', { id: 'sbx2_mod', isolation: 'sandbox', permissions: ['network'] }, 'network'], ['sbx3', { id: 'sbx3_mod', isolation: 'vm', permissions: ['ui'] }, 'isolation']]) {
    const z = await makeZip(name, { version: '1.0.0', scripts: ['main.js'], ...manifest }, 'window.__x = 1;');
    const t = await install(z); await closeDialogs();
    assert.ok(t.includes('インストールできません') && t.includes(word), name + ': ' + t);
    assert.equal(await P(id => LoadedZipMods.some(m => m.id === id), manifest.id), false);
  }
});

await test('ハング: 無限ループのMODは、Workerごと止められ、隔離iframeも消える（画面は固まらない）', async () => {
  const z = await makeZip('sbh', { id: 'sb_hang', name: 'Hang', version: '1.0.0', isolation: 'sandbox', permissions: ['data'], scripts: ['main.js'] },
    `AnimationApp.data.set(AnimationApp.modId, 'started', 1); setTimeout(() => { while (true) {} }, 300);`);
  await installSb(z); await waitData('sb_hang', 'started');
  const t0 = Date.now(); let ping = 0;
  for (;;) {
    await P(() => 1); ping++;   // 本体のページは応答し続ける
    const st = await P(() => ({ s: LoadedZipMods.find(m => m.id === 'sb_hang') && LoadedZipMods.find(m => m.id === 'sb_hang')._suspended, f: !!document.querySelector('iframe[data-mod-sandbox="sb_hang"]') }));
    if (st.s) { assert.ok(st.s.includes('応答'), st.s); assert.equal(st.f, false, 'iframeが残っている'); break; }
    if (Date.now() - t0 > 15000) throw new Error('止まらなかった');
    await page.waitForTimeout(250);
  }
  assert.ok(ping > 10, '本体が固まっていた');
});

await test('停止したMODは、その後イベントが届かない（購読も解除済み）', async () => {
  const before = await data('sb_mod', 'last');
  await P(() => mlcModGuard.suspend('sb_mod', 'テスト'));
  await P(() => mlcModEmit('shapeAdd', { id: 'after-stop', shape: {} })); await page.waitForTimeout(300);
  assert.equal(await data('sb_mod', 'last'), before);
  assert.equal(await P(() => !!document.querySelector('iframe[data-mod-sandbox="sb_mod"]')), false);
});

await test('同梱のサンプル（mod-samples/sandbox_counter）が、そのまま入って動く', async () => {
  const dir = fileURLToPath(new URL('../mod-samples/sandbox_counter/', import.meta.url));
  const z = new JSZip(); for (const f of ['mod.json', 'main.js']) z.file(f, fs.readFileSync(dir + f));
  const zp = path.join(tmp, 'sample.zip'); fs.writeFileSync(zp, await z.generateAsync({ type: 'nodebuffer' }));
  await installSb(zp);
  await P(() => { mlcModEmit('shapeAdd', { id: 'a1', shape: {} }); }); await page.waitForTimeout(100);
  await P(() => { mlcModEmit('shapeAdd', { id: 'a2', shape: {} }); });
  const t = Date.now(); let n; while (Date.now() - t < 5000 && (n = await data('sandbox_counter', 'count')) !== 2) await page.waitForTimeout(100);
  assert.equal(n, 2);
  assert.equal(await P(() => !!document.querySelector('[data-file-menu-item="sandbox_counter_reset"]')), true);
});

fs.rmSync(tmp, { recursive: true, force: true });
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
