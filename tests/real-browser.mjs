// 実機ブラウザ（インストール済みの Google Chrome）での画面確認: 5サイズ × 主要画面。
//   使い方: node real-browser.mjs [出力フォルダ]   ※Playwright同梱ブラウザではなく、/Applications の Chrome を使う
import { chromium } from 'playwright';
import { APP_URL } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path';
const OUT = process.argv[2] || './shots-real'; fs.mkdirSync(OUT, { recursive: true });
const SIZES = (process.env.SIZES ? process.env.SIZES.split(',').map(x => x.split('x').map(Number)) : [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1024, 768]]);
const browser = await chromium.launch({ channel: 'chrome' });
console.log('Chrome', browser.version());
const report = [];
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  const shot = async (name, issues = []) => {
    const m = await page.evaluate(name => {
      const bad = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('横スクロールが出る');
      // 画面外にはみ出ている可視のボタン/メニュー
      document.querySelectorAll('button, .mlc-modal, .wam-popmenu, #file-menu, .mlc-modal-actions').forEach(e => {
        if (name !== '07-ai' && e.closest('[id^="ai-"], [class*="ai-panel"], #ai-root, #ai-panel, aside')) return;
        const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
        if (r.width && cs.visibility !== 'hidden' && cs.display !== 'none' && (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1) && !e.closest('#cv-wrap, #mlc-stage-wrap, .blocklyToolboxDiv, #je-files, .monaco-editor, .wam-sample-grid, .mlc-modal-body, #layer-panel, #right-panel')) bad.push('はみ出し: ' + (e.id || e.className || e.tagName).toString().slice(0, 40));
      });
      // アイコンフォントの欠落（.ti が幅を持たない）
      const ti = [...document.querySelectorAll('.ti')].filter(e => e.getBoundingClientRect().width > 0);
      const noGlyph = ti.filter(e => { const c = getComputedStyle(e, '::before').content; return !c || c === 'none' || c === 'normal'; }).length;
      if (noGlyph) bad.push('アイコン欠落の疑い: ' + noGlyph);
      const faces = [...document.fonts].filter(f => /tabler/i.test(f.family)); if (!faces.some(f => f.status === 'loaded')) bad.push('アイコンフォント未読込 (' + faces.map(f => f.status).join(',') + ')');
      return bad;
    }, name);
    await page.screenshot({ path: path.join(OUT, `${W}x${H}-${name}.png`) });
    if (process.env.DBG) console.log(name, await page.evaluate(() => [document.body.dataset.view, document.getElementById('help-btn').getBoundingClientRect().width]));
    report.push({ size: `${W}x${H}`, screen: name, issues: [...m, ...issues] });
  };
  // 初回起動（ようこそ画面）
  await page.goto(APP_URL); await page.waitForFunction(() => typeof shapes !== 'undefined'); await page.waitForTimeout(1800);
  await shot('01-welcome');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  // サンプルを開いてデザイン画面
  await page.evaluate(() => { markClean(); openSample('product-page'); }); await page.waitForTimeout(1200);
  await shot('02-design');
  await page.click('#tab-coding'); await page.waitForFunction(() => typeof mlcBlocklyWorkspace !== 'undefined' && !!mlcBlocklyWorkspace, null, { timeout: 25000 }); await page.waitForTimeout(800); await shot('03-coding');
  await page.click('#tab-editor'); await page.waitForTimeout(2500); await shot('04-editor');
  await page.click('#tab-canvas'); await page.waitForTimeout(1500); await shot('05-canvas');
  await page.click('#tab-design'); await page.waitForTimeout(300);
  await page.evaluate(() => showModsModal()); await page.waitForTimeout(400); await shot('06-mods'); await page.keyboard.press('Escape');
  await page.evaluate(() => aiTogglePanel(true)); await page.waitForTimeout(600); await shot('07-ai'); await page.evaluate(() => aiTogglePanel(false)); await page.keyboard.press('Escape'); await page.click('#tab-design').catch(() => {}); await page.waitForTimeout(300);
  await page.evaluate(() => openSampleGallery && openSampleGallery()); await page.waitForTimeout(700); await shot('08-gallery'); await page.keyboard.press('Escape');
  console.log(W, 'view before help:', await page.evaluate(() => [JSON.stringify(document.getElementById('help-btn').getBoundingClientRect()), document.querySelector('#ai-panel,#ai-root') && getComputedStyle(document.querySelector('#ai-panel,#ai-root')).display, document.body.dataset.view, !!document.querySelector('.mlc-modal-overlay'), getComputedStyle(document.querySelector('.topbar, #topbar')).display]));
  await page.click('#help-btn'); await page.waitForTimeout(250); await shot('09-help-menu'); await page.keyboard.press('Escape');
  await page.click('#file-btn'); await page.waitForTimeout(250); await shot('10-file-menu'); await page.keyboard.press('Escape');
  await page.evaluate(() => { markClean(); _createNewProject(1280, 720); }); await page.waitForTimeout(300);
  await page.evaluate(() => startTutorial()); await page.waitForTimeout(600); await shot('11-tutorial'); await page.evaluate(() => document.querySelector('#wam-tut .wam-tut-x, #wam-tut [data-t="close"]')?.click());
  await page.keyboard.press('Escape');
  await page.evaluate(() => openCanvasSizeModal({ mode: 'resize' })); await page.waitForTimeout(300); await shot('12-canvas-size-modal'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await shot('13-empty-hint');
  await page.evaluate(() => { wamTutorialActive && 0; });
  report.push({ size: `${W}x${H}`, screen: 'コンソールエラー', issues: errs.filter(e => !/favicon|ERR_|Failed to load resource/.test(e)) });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
const bad = report.filter(r => r.issues.length);
bad.forEach(r => console.log(r.size, r.screen, JSON.stringify(r.issues)));
console.log(`${report.length - bad.length}/${report.length} 画面で問題なし`);
