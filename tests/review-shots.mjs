// 目視確認用: 各サンプルを書き出し → 単独のHTMLとして開き、スクロールしながら全体を撮る
import { openApp, download } from './lib.mjs';
import fs from 'node:fs';
const SP = '/private/tmp/claude-501/s/240420053511/scratchpad/';
const only = process.argv.slice(2);
const { browser, ctx, page } = await openApp('chromium');
const ids = await page.evaluate(() => WAM_SAMPLES.map(s => s.id));
for (const id of ids.filter(i => !only.length || only.includes(i))) {
  await page.evaluate(() => markClean()); await page.evaluate(i => openSample(i), id); await page.waitForTimeout(900);
  const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
  fs.writeFileSync(SP + id + '.html', html.text);
  const o = await ctx.newPage(); await o.setViewportSize({ width: 1280, height: 720 });
  await o.goto('file://' + SP + id + '.html'); await o.waitForTimeout(1200);
  const h = await o.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 250) { await o.evaluate(y => window.scrollTo(0, y), y); await o.waitForTimeout(350); }
  await o.waitForTimeout(1200);
  await o.evaluate(() => window.scrollTo(0, 0)); await o.waitForTimeout(300);
  await o.screenshot({ path: SP + 'rv-' + id + '.png', fullPage: true });
  await o.close();
}
await browser.close();
