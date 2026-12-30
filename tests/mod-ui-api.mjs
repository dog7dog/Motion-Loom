// MOD API: 窓口の固定（非同期でも権限が効く）・settings（設定）・dialog（ダイアログ）の回帰テスト。
//   node mod-ui-api.mjs [engine]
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


// 権限を宣言したMODは、確認ダイアログ（MODが求める権限）にも答える
async function installStrict(zipPath) {
  await install(zipPath);
  const ok = page.locator('.mlc-modal-actions .mlc-btn.primary').last();
  if ((await page.locator('.mlc-modal-overlay').last().innerText().catch(() => '')).includes('MODが求める権限')) { await ok.click(); await page.waitForTimeout(700); }
}

await test('AnimationApp という名前そのものが窓口に固定される（setTimeout の先でも権限が効く／const AnimationApp と書いても動く）', async () => {
  const z1 = await makeZip('late', { id: 'late_mod', name: 'Late', version: '1.0.0', permissions: ['ui'], scripts: ['main.js'] },
    `AnimationApp.registerMod({id:'late_mod'});
     setTimeout(() => { try { AnimationApp.addShape({}); window.__late = 'NO-ERROR'; } catch (e) { window.__late = e.name; } }, 30);
     (async () => { await new Promise(r => setTimeout(r, 60)); try { AnimationApp.getLayers(); window.__late2 = 'NO-ERROR'; } catch (e) { window.__late2 = e.name; } })();`);
  await installStrict(z1); await closeDialogs();
  const z2 = await makeZip('shadow', { id: 'shadow_mod', name: 'Shadow', version: '1.0.0', scripts: ['main.js'] },
    `const AnimationApp = window.AnimationApp; AnimationApp.registerMod({id:'shadow_mod'}); window.__shadowId = AnimationApp.modId;`);
  await install(z2); await closeDialogs();
  await page.waitForTimeout(300);
  const r = await P(() => ({ late: window.__late, late2: window.__late2, shadow: window.__shadowId }));
  assert.equal(r.late, 'ModPermissionError'); assert.equal(r.late2, 'ModPermissionError'); assert.equal(r.shadow, 'shadow_mod');
  assert.equal((await mod('shadow_mod')).enabled, true);
});

await test('settings: 宣言・既定値・範囲の丸め・変更通知・保存・不正な宣言の拒否', async () => {
  const r = await P(() => {
    mlcModGuard.register({ id: 'st_mod', permissions: ['ui'] }); const api = mlcModGuard.scopedApi('st_mod');
    localStorage.removeItem('wamModSettings');
    const n = api.settings.declare([
      { key: 'speed', type: 'number', label: '速さ', default: 5, min: 1, max: 10, step: 1 },
      { key: 'on', type: 'boolean', label: '有効', default: true },
      { key: 'mode', type: 'select', label: '方式', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
      { key: 'name', type: 'string', label: '名前', default: 'x', maxLength: 5 },
      { key: 'col', type: 'color', label: '色', default: '#ff0000' }
    ]);
    const ev = []; const off = api.settings.onChange(e => ev.push([e.key, e.value]));
    const out = { n, def: api.settings.getAll(), has: api.settings.has() };
    api.settings.set('speed', 99); api.settings.set('name', 'abcdefgh'); api.settings.set('mode', 'zzz'); api.settings.set('col', 'red'); api.settings.set('on', false);
    out.after = api.settings.getAll(); out.saved = JSON.parse(localStorage.getItem('wamModSettings')).st_mod;
    off(); api.settings.set('speed', 3); out.evCount = ev.length; out.ev = ev;
    api.settings.reset('speed'); out.reset = api.settings.get('speed'); api.settings.reset(); out.resetAll = api.settings.getAll();
    const bad = []; for (const s of [[{ key: 'k', type: 'nope' }], [{ type: 'string' }], [{ key: 's', type: 'select' }], [{ key: 'a' }, { key: 'a' }], 'x']) { try { api.settings.declare(s); bad.push('ok'); } catch (e) { bad.push(e.name); } }
    out.bad = bad; api.settings.declare([{ key: 'speed', type: 'number', default: 5, min: 1, max: 10 }]); return out;
  });
  assert.equal(r.n, 5); assert.equal(r.has, true);
  assert.deepEqual(r.def, { speed: 5, on: true, mode: 'a', name: 'x', col: '#ff0000' });
  assert.deepEqual(r.after, { speed: 10, on: false, mode: 'a', name: 'abcde', col: '#ffffff' });
  assert.equal(r.saved.speed, 10); assert.equal(r.evCount, 4, JSON.stringify(r.ev));
  assert.equal(r.reset, 5); assert.deepEqual(r.resetAll, { speed: 5, on: true, mode: 'a', name: 'x', col: '#ff0000' });
  assert.deepEqual(r.bad, ['TypeError', 'TypeError', 'TypeError', 'TypeError', 'TypeError']);
});

await test('MOD一覧の「設定」ボタンから開いて保存でき、キャンセルでは変わらない。本体のAPIでは modId を渡す', async () => {
  const z = await makeZip('uimod', { id: 'ui_mod', name: 'UI', version: '1.0.0', permissions: ['ui'], scripts: ['main.js'] },
    `AnimationApp.registerMod({id:'ui_mod'});
     AnimationApp.settings.declare({ title: 'UIテスト', fields: [{ key: 'speed', type: 'number', label: '速さ', default: 5, min: 1, max: 10 }, { key: 'on', type: 'boolean', label: '有効', default: false }, { key: 'col', type: 'range', label: '量', default: 20, min: 0, max: 100, step: 5 }] });
     window.__uiChanges = []; AnimationApp.settings.onChange(e => window.__uiChanges.push(e.key + '=' + e.value));`);
  await installStrict(z); await closeDialogs();
  await P(() => showModsModal());
  await page.waitForSelector('.mod-settings-btn[data-zip-id="ui_mod"]');
  await page.click('.mod-settings-btn[data-zip-id="ui_mod"]');
  await page.waitForSelector('#mlc-form-0');
  await page.fill('#mlc-form-0', '7'); await page.check('#mlc-form-1');
  await page.locator('.mlc-modal-actions .mlc-btn').filter({ hasText: 'キャンセル' }).last().click();
  assert.equal(await P(() => AnimationApp.settings.get('ui_mod', 'speed')), 5, 'キャンセルで変わった');
  await page.click('.mod-settings-btn[data-zip-id="ui_mod"]');
  await page.waitForSelector('#mlc-form-0');
  await page.fill('#mlc-form-0', '7'); await page.check('#mlc-form-1');
  await page.locator('.mlc-modal-actions .mlc-btn.primary').last().click(); await page.waitForTimeout(200);
  const r = await P(() => ({ all: AnimationApp.settings.getAll('ui_mod'), ch: window.__uiChanges }));
  assert.deepEqual(r.all, { speed: 7, on: true, col: 20 }); assert.deepEqual(r.ch.sort(), ['on=true', 'speed=7']);
  await closeDialogs();
});

await test('dialog: 権限 ui が必要。confirm / prompt / form が値を返す。表示される文字はHTMLとして解釈されない', async () => {
  const perm = await P(() => { mlcModGuard.register({ id: 'dlg_noui', permissions: ['events'] }); try { mlcModGuard.scopedApi('dlg_noui').dialog.alert('x'); return 'NO-ERROR'; } catch (e) { return e.name; } });
  assert.equal(perm, 'ModPermissionError');
  await P(() => { mlcModGuard.register({ id: 'dlg_ui', permissions: ['ui'] }); window.__dlg = mlcModGuard.scopedApi('dlg_ui').dialog; window.__res = {}; });
  const ok = () => page.locator('.mlc-modal-actions .mlc-btn.primary, .mlc-modal-actions .mlc-btn.danger').last().click();
  await P(() => { __dlg.confirm({ title: 'T', message: '<img src=x onerror="window.__xss=1"> 消す？' }).then(v => { __res.confirm = v; }); });
  await page.waitForSelector('.mlc-modal-overlay'); assert.equal(await P(() => !!window.__xss), false); assert.equal(await page.locator('.mlc-modal-body img').count(), 0);
  await ok(); await page.waitForTimeout(100);
  await P(() => { __dlg.prompt({ message: '名前', value: 'abc' }).then(v => { __res.prompt = v; }); });
  await page.waitForSelector('#mlc-prompt-input'); await page.fill('#mlc-prompt-input', 'hello'); await ok(); await page.waitForTimeout(100);
  await P(() => { __dlg.form({ title: 'F', fields: [{ key: 'n', type: 'number', label: 'N', default: 1, min: 0, max: 5 }, { key: 'b', type: 'boolean', label: 'B' }], values: { n: 2 } }).then(v => { __res.form = v; }); });
  await page.waitForSelector('#mlc-form-0'); await page.fill('#mlc-form-0', '99'); await page.check('#mlc-form-1'); await ok(); await page.waitForTimeout(100);
  await P(() => { __dlg.prompt('x').then(v => { __res.cancel = v; }); });
  await page.waitForSelector('#mlc-prompt-input'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  const r = await P(() => __res);
  assert.equal(r.confirm, true); assert.equal(r.prompt, 'hello'); assert.deepEqual(r.form, { n: 5, b: true }); assert.equal(r.cancel, null);
});

fs.rmSync(tmp, { recursive: true, force: true });
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
