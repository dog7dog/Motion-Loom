// 素材ごとの「ひび割れ」と「破壊」の見た目を並べて撮影する（目視確認用）。
//   node break-gallery.mjs [engine] [outPrefix]
import { openApp } from './lib.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const engine = process.argv[2] || 'chromium';
const out = process.argv[3] || '/tmp/wam-break';
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const kinds = ['glass', 'wood', 'stone', 'brick', 'ceramic', 'steel', 'ice', 'concrete', 'marble', 'plastic', 'rubber', 'foam'];
const { browser, page } = await openApp(engine, { viewport: { width: 1500, height: 900 } });
const shapes = kinds.map((k, i) => ({ type: 'rect', id: k, name: k, layerId: 'layer-1', x: 30 + (i % 4) * 215, y: 40 + Math.floor(i / 4) * 170, w: 170, h: 120, rr: 0, rot: 0, opa: 100, fill: true, sw: 0, color: '#888', engine: 'canvas2d',
  material: { kind: k, seed: 11 }, physics: { mode: 'fixed', bounce: .2, friction: .5, density: .3, durability: 100 } }));
shapes.push({ type: 'circle', id: 'zz', name: 'zz', layerId: 'layer-1', cx: 8, cy: 8, rx: 3, ry: 3, rot: 0, opa: 100, fill: true, sw: 0, color: '#888', engine: 'canvas2d', physics: { mode: 'dynamic', bounce: .2, friction: .5, density: .3 } });
await page.evaluate(({ base, shapes }) => { const d = JSON.parse(JSON.stringify(base)); d.shapes = shapes; d.docW = 880; d.docH = 560; d.blockly = {}; d.interactions = []; deserializeProject(d); }, { base, shapes });
await page.click('#tab-canvas');
await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
const cmd = (n, c, x) => page.evaluate(([n, c, x]) => document.getElementById('mlc-stage').wamPhysics(n, c, x), [n, c, x]);
await page.waitForTimeout(300);
// 3回に分けて衝撃を与える: 耐久力 80% → 60% → 35%
for (const dmg of [22, 22, 30]) for (const k of kinds) await cmd('damage', 'el-' + k, dmg);
await page.waitForTimeout(250);
const stage = page.locator('#mlc-stage');
await stage.screenshot({ path: out + '-1-damaged.png' });
for (const k of kinds.slice(0, 12)) await cmd('break', 'el-' + k);
await page.waitForTimeout(260);
await stage.screenshot({ path: out + '-2-broken.png' });
await browser.close();
