// 物理演算の性能測定。node phys-perf.mjs <アプリのフォルダ> <出力.json> [engine] [個数,...]
//   同じシナリオを RC3 前（比較用に展開したフォルダ）と RC3 で測り、数字を並べて比べる。
//   測るもの: フレーム間隔(平均・P95)・実FPS・スクリプト時間・レイアウト/スタイル時間・JSヒープ（CDPが使える Chromium のみ）・書き出し時間とサイズ。
import { chromium, webkit, firefox } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const [root, out, engineName = 'chromium', counts = '10,50,100,300,500,1000'] = process.argv.slice(2);
const engine = { chromium, webkit, firefox }[engineName];
const N_LIST = counts.split(',').map(Number);
const browser = await engine.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.addInitScript(() => { try { localStorage.setItem('wamWelcomeSeen', '1'); localStorage.setItem('wamTutorialDone', '1'); } catch (e) {} });
const errors = []; page.on('pageerror', e => errors.push(e.message));
await page.goto('file://' + path.join(root, 'index.html'));
await page.waitForFunction(() => typeof shapes !== 'undefined' && typeof syncAll === 'function');
const cdp = engineName === 'chromium' ? await ctx.newCDPSession(page) : null;
if (cdp) await cdp.send('Performance.enable');
const metrics = async () => { if (!cdp) return null; const { metrics } = await cdp.send('Performance.getMetrics'); return Object.fromEntries(metrics.map(m => [m.name, m.value])); };

const results = {};
async function scenario(name, n, ropes = 0) {
  await page.evaluate(({ n, ropes }) => {
    let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const mk = (type, id, o) => ({ type, id, name: id, layerId: 'layer-1', rot: 0, opa: 100, fill: true, sw: 0, engine: 'canvas2d', hidden: false, dash: '0', strokeColor: null, scaleX: 1, scaleY: 1, ...o });
    const phys = (mode, o = {}) => ({ mode, bounce: .3, friction: .5, density: .4, ...o });
    const list = [mk('rect', 'fl', { x: 0, y: 700, w: 1280, h: 20, rr: 0, color: '#444', physics: phys('fixed') }),
      mk('rect', 'wl', { x: -20, y: 0, w: 20, h: 720, rr: 0, color: '#444', physics: phys('fixed') }), mk('rect', 'wr', { x: 1280, y: 0, w: 20, h: 720, rr: 0, color: '#444', physics: phys('fixed') })];
    for (let i = 0; i < n; i++) {
      const s = 14 + Math.floor(rnd() * 16), x = 40 + rnd() * 1180, y = -rnd() * 1500;
      list.push(i % 2 ? mk('circle', 'b' + i, { cx: x, cy: y, rx: s / 2, ry: s / 2, color: '#3b82f6', physics: phys('dynamic') })
        : mk('rect', 'b' + i, { x, y, w: s, h: s, rr: 2, color: '#f97316', physics: phys('dynamic') }));
    }
    const proj = { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, layers: [{ id: 'layer-1', name: 'L', type: 'normal', parentId: null, visible: true, locked: false, opacity: 1, blendMode: 'source-over', color: null, collapsed: false }],
      activeLayerId: 'layer-1', shapes: list, color: '#3B8AE6', canvasBg: '#101829', docW: 1280, docH: 720, pageSnap: false, blockly: { blocks: { languageVersion: 0, blocks: [] } }, interactions: [], mods: [] };
    deserializeProject(proj);
  }, { n, ropes });
  const t0 = Date.now();
  await page.click('#tab-canvas');
  await page.waitForSelector('#mlc-stage .el-fl');
  const setupMs = Date.now() - t0;
  const window_ = async ms => {
    const m0 = await metrics(); const w0 = Date.now();
    const f = await page.evaluate(ms => new Promise(res => { const d = []; let last = performance.now(); const end = last + ms;
      const tick = t => { d.push(t - last); last = t; t < end ? requestAnimationFrame(tick) : res(d); }; requestAnimationFrame(tick); }), ms);
    const m1 = await metrics(); const wall = (Date.now() - w0) / 1000;
    f.shift(); f.sort((a, b) => a - b);
    const avg = f.reduce((a, b) => a + b, 0) / f.length;
    const r = { fps: +(1000 / avg).toFixed(1), frameAvgMs: +avg.toFixed(1), frameP95Ms: +f[Math.floor(f.length * .95)].toFixed(1), frameMaxMs: +f[f.length - 1].toFixed(1) };
    if (m0) {
      r.scriptMsPerSec = Math.round((m1.ScriptDuration - m0.ScriptDuration) / wall * 1000);
      r.layoutStyleMsPerSec = Math.round(((m1.LayoutDuration - m0.LayoutDuration) + (m1.RecalcStyleDuration - m0.RecalcStyleDuration)) / wall * 1000);
      r.cpuBusyPct = Math.round((m1.TaskDuration - m0.TaskDuration) / wall * 100);
      r.heapMB = +(m1.JSHeapUsedSize / 1048576).toFixed(1);
    }
    return r;
  };
  let active;
  if (process.env.PROFILE && n === +process.env.PROFILE) {
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
    active = await window_(3000);
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map(); const dt = profile.timeDeltas; const byId = new Map(profile.nodes.map(x => [x.id, x]));
    profile.samples.forEach((id, i) => { const nd = byId.get(id); const k = nd.callFrame.functionName + ' ' + nd.callFrame.url.split('/').pop() + ':' + nd.callFrame.lineNumber; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
    const tot = [...self.values()].reduce((a, b) => a + b, 0);
    console.log([...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => (v / tot * 100).toFixed(1) + '% ' + k).join('\n'));
  } else active = await window_(3000);
  await page.waitForTimeout(+(process.env.SETTLE || 5000));
  const settled = await window_(2000);
  settled.awake = await page.evaluate(() => { const i = document.getElementById('mlc-stage').wamPhysicsInfo?.(); return i ? i.awake : null; });
  const exp = await page.evaluate(() => { const t = performance.now(); const h = buildSiteHtml(); return { ms: Math.round(performance.now() - t), kb: Math.round(h.length / 1024) }; });
  await page.click('#tab-design');
  results[name + ':' + n] = { n, setupMs, active, settled, export: exp };
  console.log(name, n, JSON.stringify(results[name + ':' + n]));
}
for (const n of N_LIST) await scenario('heap', n);
fs.writeFileSync(out, JSON.stringify({ root, engine: engineName, results, errors }, null, 1));
console.log('errors', errors.slice(0, 3));
await browser.close();
