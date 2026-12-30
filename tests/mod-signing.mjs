// MODのチェックサム・署名（ECDSA P-256）・更新の確認の回帰テスト（tools/mod-sign.mjs で署名したZIPを実際にインストールする）。
//   node mod-signing.mjs [engine]
import { openApp } from './lib.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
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


const TOOL = fileURLToPath(new URL('../tools/mod-sign.mjs', import.meta.url));
const run = (...a) => execFileSync(process.execPath, [TOOL, ...a], { cwd: tmp, encoding: 'utf8' });
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// 署名つきZIPを作る（フォルダ → tools/mod-sign.mjs sign）。key を省くと署名なし
async function mk(name, manifest, { key, publisher = 'テスト発行元', main = 'window.__ran_' + name + ' = 1;' } = {}) {
  const dir = path.join(tmp, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'mod.json'), JSON.stringify({ scripts: ['main.js'], ...manifest })); fs.writeFileSync(path.join(dir, 'main.js'), main);
  if (key) { run('sign', name, '--key', key + '.private.pem', '--publisher', publisher, '--out', name + '.zip'); return path.join(tmp, name + '.zip'); }
  const z = new JSZip(); z.file('mod.json', fs.readFileSync(path.join(dir, 'mod.json'))); z.file('main.js', main);
  const p = path.join(tmp, name + '.zip'); fs.writeFileSync(p, await z.generateAsync({ type: 'nodebuffer' })); return p;
}
const dialogText = () => page.locator('.mlc-modal-overlay').last().innerText().catch(() => '');
const clickPrimary = async () => { await page.locator('.mlc-modal-actions .mlc-btn.primary, .mlc-modal-actions .mlc-btn.danger').last().click(); await page.waitForTimeout(700); };
const cancel = async () => { await page.locator('.mlc-modal-actions .mlc-btn').filter({ hasText: 'キャンセル' }).last().click(); await page.waitForTimeout(500); };
const meta = id => P(id => { const m = LoadedZipMods.find(x => x.id === id); return m ? { version: m.version, fp: m._meta && m._meta.signer && m._meta.signer.fingerprint, sha: m._meta && m._meta.sha256, enabled: m.enabled } : null; }, id);

run('keygen', 'key1'); run('keygen', 'key2');
const fp1 = JSON.parse(fs.readFileSync(path.join(tmp, 'key1.public.json'), 'utf8')).fingerprint;
const fp2 = JSON.parse(fs.readFileSync(path.join(tmp, 'key2.public.json'), 'utf8')).fingerprint;

await test('署名つきMOD: 署名が正しいと表示され、SHA-256 がツールの値と一致し、発行元を信頼できる', async () => {
  const z = await mk('sg', { id: 'sg_mod', name: '署名MOD', version: '1.0.0' }, { key: 'key1' });
  const t = await install(z);
  assert.ok(t.includes('署名: 正しい'), t); assert.ok(t.includes('テスト発行元')); assert.ok(t.includes(sha(z)), 'SHA-256 が違う');
  assert.ok(t.includes(fp1.slice(0, 16).toUpperCase().match(/.{4}/g).join(' ')), '指紋が出ていない'); assert.ok(t.includes('初めて見る発行元'));
  await page.check('#mod-trust-pub'); await clickPrimary();
  const m = await meta('sg_mod'); assert.equal(m.fp, fp1); assert.equal(m.sha, sha(z)); assert.equal(m.enabled, true);
  assert.equal(await P(fp => mlcModSign.isTrusted(fp), fp1), true); assert.equal(await P(() => window.__ran_sg), 1);
  await closeDialogs();
});

await test('改ざんされたZIP（署名後に中身を変更）は、インストールを止める', async () => {
  const z = await mk('tp', { id: 'tp_mod', name: '改ざん', version: '1.0.0' }, { key: 'key1' });
  const zip = await JSZip.loadAsync(fs.readFileSync(z)); zip.file('main.js', 'window.__evil = 1;');
  const bad = path.join(tmp, 'tp-bad.zip'); fs.writeFileSync(bad, await zip.generateAsync({ type: 'nodebuffer' }));
  const t = await install(bad); assert.ok(t.includes('署名が正しくありません') && t.includes('一致しません'), t);
  await closeDialogs();
  assert.equal(await meta('tp_mod'), null); assert.equal(await P(() => !!window.__evil), false);
  // 公開鍵だけ差し替えた偽署名も不正になる
  const z2 = await mk('tp2', { id: 'tp2_mod', name: '偽装', version: '1.0.0' }, { key: 'key1' });
  const zz = await JSZip.loadAsync(fs.readFileSync(z2)); const s = JSON.parse(await zz.file('signature.json').async('text'));
  s.publicKey = JSON.parse(fs.readFileSync(path.join(tmp, 'key2.public.json'), 'utf8')).publicKey; zz.file('signature.json', JSON.stringify(s));
  const bad2 = path.join(tmp, 'tp2-bad.zip'); fs.writeFileSync(bad2, await zz.generateAsync({ type: 'nodebuffer' }));
  assert.ok((await install(bad2)).includes('署名が正しくありません')); await closeDialogs(); assert.equal(await meta('tp2_mod'), null);
});

await test('更新: 新しい版は「ver A → ver B（新しい版）」と出て警告なし。同じ鍵ならそのまま更新できる', async () => {
  const z = await mk('sg11', { id: 'sg_mod', name: '署名MOD', version: '1.1.0' }, { key: 'key1' });
  const t = await install(z);
  assert.ok(t.includes('ver 1.0.0 → ver 1.1.0') && t.includes('新しい版'), t); assert.ok(!t.includes('⚠'), t); assert.ok(t.includes('信頼済み'));
  assert.ok(await page.locator('.mlc-modal-actions .mlc-btn.primary').last().innerText().then(x => x.includes('更新する')));
  await clickPrimary(); assert.equal((await meta('sg_mod')).version, '1.1.0'); await closeDialogs();
});

await test('署名の消えた更新・鍵が変わった更新・古い版への戻しは、警告が出る（キャンセルすると入らない）', async () => {
  let t = await install(await mk('sg12u', { id: 'sg_mod', name: '署名MOD', version: '1.2.0' }));       // 署名なし
  assert.ok(t.includes('以前の版は署名付きでしたが'), t); await cancel(); assert.equal((await meta('sg_mod')).version, '1.1.0'); await closeDialogs();
  t = await install(await mk('sg12k', { id: 'sg_mod', name: '署名MOD', version: '1.2.0' }, { key: 'key2', publisher: '別の人' }));
  assert.ok(t.includes('発行元の鍵が、以前の版と違います'), t); assert.ok(t.includes(fp2.slice(0, 4).toUpperCase())); await cancel(); assert.equal((await meta('sg_mod')).fp, fp1); await closeDialogs();
  t = await install(await mk('sg09', { id: 'sg_mod', name: '署名MOD', version: '0.9.0' }, { key: 'key1' }));
  assert.ok(t.includes('古い版に戻ります') && t.includes('より古い版です'), t); await cancel(); assert.equal((await meta('sg_mod')).version, '1.1.0'); await closeDialogs();
});

await test('署名なし・権限宣言なしの新しいMODは、これまでどおり確認なしで入る', async () => {
  await install(await mk('plain', { id: 'plain_mod', name: '従来', version: '1.0.0' }));
  assert.ok(!(await dialogText()).includes('MODのインストール確認'), '余計な確認が出た');
  await closeDialogs(); assert.equal((await meta('plain_mod')).enabled, true); assert.equal((await meta('plain_mod')).fp, null); assert.ok((await meta('plain_mod')).sha);
});

await test('MOD一覧: 署名バッジ・情報（SHA-256・指紋・信頼の切り替え）・更新の確認', async () => {
  await P(() => { const m = LoadedZipMods.find(x => x.id === 'plain_mod'); m.updateUrl = 'https://example.test/u.json'; const b = LoadedZipMods.find(x => x.id === 'sg_mod'); b.updateUrl = 'http://insecure.test/u.json'; });
  await P(() => showModsModal());
  await page.waitForSelector('.mod-info-btn[data-zip-id="sg_mod"]');
  assert.ok((await page.locator('.mod-level', { hasText: '署名・信頼済み' }).count()) >= 1);
  await page.click('.mod-info-btn[data-zip-id="sg_mod"]');
  let t = await dialogText(); assert.ok(t.includes(fp1) && t.includes('ZIPのSHA-256'), t); assert.ok(t.includes('信頼を外す'));
  await page.locator('.mlc-modal-actions .mlc-btn').filter({ hasText: '信頼を外す' }).click(); await page.waitForTimeout(300);
  assert.equal(await P(fp => mlcModSign.isTrusted(fp), fp1), false); await closeDialogs();
  // 更新の確認: https の確認先だけ。通信は利用者が確認してから
  await page.route('https://example.test/u.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ version: '2.0.0', notes: '新機能', url: 'https://example.test/plain.zip', sha256: 'ab'.repeat(32) }) }));
  await P(() => showModsModal()); await page.waitForSelector('.mod-update-btn[data-zip-id="plain_mod"]');
  await page.click('.mod-update-btn[data-zip-id="plain_mod"]'); assert.ok((await dialogText()).includes('問い合わせます'));
  await clickPrimary(); await page.waitForTimeout(500); t = await dialogText();
  assert.ok(t.includes('新しい版があります') && t.includes('2.0.0') && t.includes('新機能') && t.includes('ab'.repeat(32)), t); await closeDialogs();
  await P(() => showModsModal()); await page.waitForSelector('.mod-update-btn[data-zip-id="sg_mod"]');
  await page.click('.mod-update-btn[data-zip-id="sg_mod"]'); await page.waitForTimeout(300);
  assert.ok((await dialogText()).includes('https のURLだけ'), await dialogText()); await closeDialogs();
});

fs.rmSync(tmp, { recursive: true, force: true });
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
