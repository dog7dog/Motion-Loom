import { chromium, webkit, firefox } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_URL = 'file://' + path.join(ROOT, 'index.html');
// chrome = 実機の Google Chrome（インストールされている場合）
export const engines = { chromium, webkit, firefox, chrome: { launch: o => chromium.launch({ channel: 'chrome', ...o }) } };

export async function openApp(engineName = 'chromium', opts = {}) {
  const browser = await engines[engineName].launch();
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ')));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  if (opts.skipWelcome !== false) await page.addInitScript(() => { try { localStorage.setItem('wamWelcomeSeen', '1'); localStorage.setItem('wamTutorialDone', '1'); } catch (e) {} });
  await page.goto(opts.url || APP_URL);
  await page.waitForFunction(() => typeof shapes !== 'undefined' && typeof syncAll === 'function');
  return { browser, ctx, page, errors };
}

export async function drag(page, x1, y1, x2, y2) {
  const box = await page.locator('#cv').boundingBox();
  await page.mouse.move(box.x + x1, box.y + y1);
  await page.mouse.down();
  await page.mouse.move(box.x + (x1 + x2) / 2, box.y + (y1 + y2) / 2, { steps: 4 });
  await page.mouse.move(box.x + x2, box.y + y2, { steps: 4 });
  await page.mouse.up();
}

export async function openCoding(page) {
  await page.click('#tab-coding');
  await page.waitForFunction(() => typeof mlcBlocklyWorkspace !== 'undefined' && !!mlcBlocklyWorkspace, null, { timeout: 20000 });
}
// シンプルなルールを1つ追加: trigger(click等) on triggerId → action on targetId
export async function addRule(page, { trig = 'mlc_when_click', triggerId, act = 'mlc_action_scale', targetId, fields = {}, x = 20, y = 20 }) {
  await page.evaluate(({ trig, triggerId, act, targetId, fields, x, y }) => {
    const tf = {}; if (triggerId) tf.TRIGGER_EL = triggerId;
    const af = { TARGET_EL: targetId, ...fields };
    Blockly.serialization.blocks.append({ type: trig, x, y, fields: tf, next: { block: { type: act, fields: af } } }, mlcBlocklyWorkspace);
  }, { trig, triggerId, act, targetId, fields, x, y });
  await page.waitForTimeout(400);
}
export async function download(page, trigger) {
  const [d] = await Promise.all([page.waitForEvent('download'), trigger()]);
  const p = await d.path();
  const fs = await import('node:fs');
  return { name: d.suggestedFilename(), text: fs.readFileSync(p, 'utf8'), path: p };
}
