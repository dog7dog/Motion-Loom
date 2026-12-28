// READMEのスクリーンショットを撮る（見栄えのよいサンプル作品を使用。APIキーなどは写さない）
//   使い方: node readme-shots.mjs   → docs/images/*.jpg
import { chromium } from 'playwright';
import { APP_URL, ROOT } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path';
const OUT = path.join(ROOT, 'docs', 'images'); fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const page = await ctx.newPage(); page.on('dialog', d => d.accept());
await page.addInitScript(() => { localStorage.setItem('wamWelcomeSeen', '1'); localStorage.setItem('wamTutorialDone', '1'); });
await page.goto(APP_URL); await page.waitForFunction(() => typeof shapes !== 'undefined'); await page.waitForTimeout(1500);
const shot = async (name, o = {}) => { await page.waitForTimeout(o.wait || 600); await page.screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: 86, ...o.shot }); console.log('shot', name); };
const open = async id => { await page.evaluate(() => markClean()); await page.evaluate(i => openSample(i), id); await page.waitForTimeout(1200); };
// MODを入れておく（MOD管理画面の撮影用。サンプルMODのみ）
await page.click('#mods-btn'); await page.setInputFiles('#zip-mod-input', path.join(ROOT, 'mod-samples', 'neon_mod.zip')); await page.waitForSelector('#zip-sec-ok'); await page.click('#zip-sec-ok');
await page.waitForFunction(() => LoadedZipMods.some(m => m.id === 'neon_mod'), null, { timeout: 8000 }); await page.waitForTimeout(800); if (await page.locator('.mlc-modal-overlay').count()) await page.keyboard.press('Escape');
await page.waitForTimeout(500);
// 8 MOD管理
await page.evaluate(() => showModsModal()); await shot('08-mod-manager', { wait: 1200 }); await page.keyboard.press('Escape');
// 1 アプリ全体 / 2 デザイン
await open('cosmetics-brand'); await page.evaluate(() => { selected = shapes.find(s => s.id === 'bt'); syncAll(); }); await shot('01-app-overview');
await open('cafe-site'); await page.evaluate(() => { selected = shapes.find(s => s.id === 'cup'); syncAll(); }); await shot('02-design');
// 3 Blocklyコーディング
await open('app-promo'); await page.click('#tab-coding'); await page.waitForFunction(() => typeof mlcBlocklyWorkspace !== 'undefined' && mlcBlocklyWorkspace && mlcBlocklyWorkspace.getAllBlocks().length > 5, null, { timeout: 30000 }); await page.waitForTimeout(1000); await shot('03-blockly-coding');
// 4 Monacoエディタ
await page.click('#tab-editor'); await page.waitForTimeout(3500); await shot('04-text-editor', { wait: 1200 });
// 5 アニメーションプレビュー（キャンバスタブ。スクロールして見せる）
await open('app-promo'); await page.click('#tab-canvas'); await page.waitForTimeout(3500);
 await shot('05-animation-preview', { wait: 800 });
// 6 サンプル一覧
await page.click('#tab-design'); await page.evaluate(() => openSampleGallery()); await page.waitForTimeout(1500); await shot('06-sample-gallery'); await page.keyboard.press('Escape');
// 7 AI機能（パネルを開いて、プレビュー付きのコードを見せる。キーは未登録のまま）
await open('bubble-field'); await page.evaluate(() => aiTogglePanel(true)); await page.waitForTimeout(800);
await page.evaluate(() => { const ta = document.getElementById('ai-input'); if (ta) { ta.value = '夜空に流れ星が横切るアニメーションを作って'; ta.dispatchEvent(new Event('input')); } });
await shot('07-ai-assistant', { wait: 800 });
await browser.close();
for (const f of fs.readdirSync(OUT)) console.log(f, Math.round(fs.statSync(path.join(OUT, f)).size / 1024) + 'KB');
