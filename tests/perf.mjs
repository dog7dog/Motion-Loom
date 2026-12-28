// 性能測定: 同じ条件で複数回測り、中央値とP95を出す。
//   使い方: APP_DIR=<index.html のあるフォルダ> node perf.mjs <出力json> [回数]
//   修正前(作業開始時の複製)と修正後で同じスクリプトを実行して比較する。
import { chromium } from 'playwright';
import fs from 'node:fs'; import path from 'node:path';
const DIR = path.resolve(process.env.APP_DIR || '..'); const URL = 'file://' + DIR + '/index.html';
const RUNS = Number(process.argv[3] || 5); const OUT = process.argv[2] || 'perf-out.json';
const portfolio = fs.readFileSync(path.resolve('..', 'samples', 'portfolio-site.mlc'), 'utf8');
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)]; };
const samples = {}; const add = (k, v) => (samples[k] = samples[k] || []).push(v);
const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
for (let run = 0; run < RUNS; run++) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => { localStorage.setItem('wamWelcomeSeen', '1'); localStorage.setItem('wamTutorialDone', '1'); });
  const t0 = Date.now(); await page.goto(URL); await page.waitForFunction(() => typeof shapes !== 'undefined' && typeof syncAll === 'function' && document.readyState === 'complete', null, { polling: 'raf' });
  add('起動(ms) 読み込み完了まで', Date.now() - t0);
  await page.waitForTimeout(800);
  for (const N of [100, 500, 1000, 3000]) {
    const r = await page.evaluate(async N => {
      const mk = i => ({ type: i % 3 ? 'rect' : 'circle', ...(i % 3 ? { x: (i % 60) * 20, y: Math.floor(i / 60) * 14, w: 16, h: 10 } : { cx: (i % 60) * 20 + 8, cy: Math.floor(i / 60) * 14 + 5, rx: 7, ry: 5 }), color: '#' + ((i * 99991) % 0xffffff).toString(16).padStart(6, '0'), fill: true, sw: 1, rot: 0, opa: 100, rr: 0, layerId: 'layer-1', dash: '0', hidden: false, name: 's' + i, id: 'p' + i });
      const text = JSON.stringify({ name: 'perf', data: { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: Array.from({ length: N }, (_, i) => mk(i)), docW: 1280, docH: Math.max(720, Math.ceil(N / 60) * 14 + 40) } });
      markClean && markClean();
      let t = performance.now(); loadProjectFromText(text, 'perf'); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const load = performance.now() - t;
      t = performance.now(); for (let i = 0; i < 10; i++) { redraw(); } const redrawMs = (performance.now() - t) / 10;
      t = performance.now(); selected = shapes[Math.floor(N / 2)]; syncAll(); const select = performance.now() - t; selected = null;
      t = performance.now(); syncDomMirror(); const mirror = performance.now() - t;
      t = performance.now(); buildSiteHtml(); const exp = performance.now() - t;
      t = performance.now(); saveState(); shapes[0].x += 5; saveState(); const snap = (performance.now() - t) / 2;
      t = performance.now(); undo(); redo(); const ur = (performance.now() - t) / 2;
      // フレーム時間（rAF 30回の平均）
      const ft = []; let last = performance.now(); for (let i = 0; i < 30; i++) { await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); ft.push(n - last); last = n; }
      const heap = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0;
      return { load, redrawMs, select, mirror, exp, snap, ur, frame: ft.reduce((a, b) => a + b, 0) / ft.length, heap };
    }, N);
    for (const [k, v] of Object.entries(r)) add(`${N}個 ${{ load: '読み込み(ms)', redrawMs: '再描画(ms)', select: '選択(ms)', mirror: 'DOMミラー生成(ms)', exp: 'HTML書き出し(ms)', snap: 'Undo履歴保存(ms)', ur: 'Undo/Redo(ms)', frame: 'フレーム時間(ms)', heap: 'JSヒープ(MB)' }[k]}`, Math.round(v * 10) / 10);
  }
  // ドラッグ（1000個の状態で選択した図形を実マウスで動かす）
  await page.evaluate(() => { markClean && markClean(); });
  // タブ切り替え（1000個）
  await page.evaluate(() => { const mk = i => ({ type: 'rect', x: (i % 60) * 20, y: Math.floor(i / 60) * 14, w: 16, h: 10, color: '#38bdf8', fill: true, sw: 0, rot: 0, opa: 100, rr: 0, layerId: 'layer-1', dash: '0', hidden: false, name: 'r' + i, id: 'q' + i }); loadProjectFromText(JSON.stringify({ name: 'p', data: { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: Array.from({ length: 1000 }, (_, i) => mk(i)), docW: 1280, docH: 720 } }), 'p'); });
  await page.waitForTimeout(400);
  let t = Date.now(); await page.click('#tab-canvas'); await page.waitForFunction(() => document.querySelectorAll('#mlc-stage > *').length >= 900, null, { polling: 'raf' }); add('タブ切替 デザイン→キャンバス(1000個)(ms)', Date.now() - t);
  t = Date.now(); await page.click('#tab-design'); await page.waitForFunction(() => document.body.dataset.view === 'design' || !document.body.dataset.view, null, { polling: 'raf' }); add('タブ切替 キャンバス→デザイン(ms)', Date.now() - t);
  // ドラッグ: 図形を1つ置いて、実マウスで30ステップ動かす
  const box = await page.locator('#cv').boundingBox();
  await page.mouse.move(box.x + 100, box.y + 100); await page.mouse.down();
  t = Date.now(); for (let i = 1; i <= 30; i++) await page.mouse.move(box.x + 100 + i * 8, box.y + 100 + i * 4); add('ドラッグ 30ステップ(ms, 1000個)', Date.now() - t); await page.mouse.up();
  // 大量Blocklyブロック（ポートフォリオ: 62ブロック）: コーディングタブを開いて再生成
  await page.evaluate(() => markClean());
  const tb = await page.evaluate(async txt => { loadProjectFromText(txt, 'pf'); const t = performance.now(); await new Promise(r => setTimeout(r, 50)); return t; }, portfolio);
  t = Date.now(); await page.click('#tab-coding'); await page.waitForFunction(() => typeof mlcBlocklyWorkspace !== 'undefined' && mlcBlocklyWorkspace && mlcBlocklyWorkspace.getAllBlocks().length > 50, null, { polling: 'raf', timeout: 30000 }); add('コーディングタブを開く(Blockly初回,62ブロック)(ms)', Date.now() - t);
  const regen = await page.evaluate(() => { const t = performance.now(); for (let i = 0; i < 5; i++) regenerateInteractionsFromBlockly(); return (performance.now() - t) / 5; }); add('動きの再生成 62ブロック(ms)', Math.round(regen * 10) / 10);
  // 画像を含むプロジェクト（20枚）
  await page.click('#tab-design');
  const img = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d'); for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i * 7},70%,50%)`; g.fillRect((i * 37) % 600, (i * 53) % 400, 40, 30); } const src = c.toDataURL('image/png'); markClean(); const sh = Array.from({ length: 20 }, (_, i) => ({ type: 'image', id: 'im' + i, name: '画像' + i, x: (i % 5) * 240, y: Math.floor(i / 5) * 170, w: 220, h: 150, rot: 0, src, naturalW: 600, naturalH: 400, color: '#fff', sw: 0, dash: '0', fill: false, opa: 100, hidden: false, layerId: 'layer-1' })); const text = JSON.stringify({ name: 'img', data: { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: sh, docW: 1280, docH: 720 } }); let t = performance.now(); loadProjectFromText(text, 'img'); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const load = performance.now() - t; t = performance.now(); const html = buildSiteHtml(); return { load, exp: performance.now() - t, kb: html.length / 1024 }; });
  add('画像20枚 読み込み(ms)', Math.round(img.load)); add('画像20枚 HTML書き出し(ms)', Math.round(img.exp * 10) / 10);
  await ctx.close();
}
await browser.close();
const out = {}; for (const [k, a] of Object.entries(samples)) out[k] = { median: pct(a, 50), p95: pct(a, 95), n: a.length };
fs.writeFileSync(OUT, JSON.stringify({ dir: DIR, runs: RUNS, date: new Date().toISOString(), metrics: out }, null, 1));
console.log('wrote', OUT, Object.keys(out).length, 'metrics');
