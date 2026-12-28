import { chromium } from 'playwright';
const SP = '/private/tmp/claude-501/s/240420053511/scratchpad/';
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('file://' + SP + process.argv[2] + '.html'); await p.waitForTimeout(1200);
const h = await p.evaluate(() => document.documentElement.scrollHeight);
let i = 0;
for (const f of [0, 0.35, 0.7, 1]) { await p.evaluate(y => window.scrollTo(0, y), (h - 720) * f); await p.waitForTimeout(1500); await p.screenshot({ path: SP + 'ss' + (i++) + '.png' }); }
await b.close();
