import { chromium } from 'playwright';
import path from 'node:path';
const ids = process.argv.slice(3), out = process.argv[2];
const T = path.resolve('..', 'samples', 'thumbs');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: Math.ceil(ids.length / 2) * 405 } });
import fs from 'node:fs';
const hp = out + '.html'; fs.writeFileSync(hp, '<body style="margin:0;background:#222;display:grid;grid-template-columns:720px 720px">' + ids.map(i => `<img src="file://${T}/${i}.jpg" style="width:720px;height:405px">`).join(''));
await p.goto('file://' + hp);
await p.waitForTimeout(500); await p.screenshot({ path: out }); await b.close();
