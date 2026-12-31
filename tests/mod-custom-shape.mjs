// MOD API: カスタム図形（registerShapeType）のプレビュー・HTML書き出しの回帰テスト。
//   node mod-custom-shape.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import assert from 'node:assert/strict';

const engine = process.argv[2] || 'chromium';
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const P = (fn, arg) => page.evaluate(fn, arg);
const common = { layerId: 'layer-1', opa: 100, color: '#ff8800', sw: 2, fill: true, engine: 'canvas2d' };
const move = (s, dx, dy) => { s.x += dx; s.y += dy; };
await P(() => {
  const box = { getBounds: s => ({ x: s.x, y: s.y, w: s.w, h: s.h }), getCenter: s => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 }) };
  // draw だけ（動かない図形 → 画像になる）
  AnimationApp.registerShapeType('cs_draw', { ...box, draw(ctx, s) { ctx.fillStyle = '#00ff00'; ctx.fillRect(s.x, s.y, s.w, s.h); } });
  // toSVG（中心が原点）
  AnimationApp.registerShapeType('cs_svg', { ...box, draw() {}, toSVG(s) { return '<circle cx="0" cy="0" r="' + (s.w / 2) + '" fill="#0000ff"/>'; } });
  // toHTML + css + mount（書き出しにも入る）
  AnimationApp.registerShapeType('cs_html', { ...box, draw() {},
    toHTML(s, info) { return '<div class="cs-badge" data-id="' + info.id + '" style="width:100%;height:100%;background:' + s.color + '">' + s.label + '</div>'; },
    css(s, sel) { return sel + ' .cs-badge{color:#fff;font-weight:700}\n@keyframes cs-spin{to{opacity:.5}}'; },
    mount(el, s, info) { el.setAttribute('data-mounted', info.id + ':' + s.label); } });
  window.__load = shapes => {
    const d = JSON.parse(JSON.stringify(serializeProject())); d.shapes = shapes; d.blockly = {}; d.interactions = []; d.docW = 600; d.docH = 400;
    deserializeProject(d);
  };
});
const sh = (type, id, x, y, o = {}) => ({ ...common, type, id, name: id, x, y, w: 80, h: 60, ...o });
async function preview() {
  await openCoding(page);
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.querySelector('#mlc-stage'));
  await page.waitForTimeout(300);
}

await test('draw だけの図形が、プレビューに画像として出る（位置と大きさが枠どおり）', async () => {
  await P(sh => __load(sh), [sh('cs_draw', 'd1', 100, 50)]);
  await preview();
  const r = await P(() => { const el = document.querySelector('.el-d1'); const img = el?.querySelector('img.mlc-custom-snap'); const b = el?.getBoundingClientRect(); const st = document.getElementById('mlc-stage').getBoundingClientRect(); return { has: !!img, w: b?.width, h: b?.height, x: b && b.left - st.left, y: b && b.top - st.top, src: img?.src.slice(0, 22) }; });
  assert(r.has && r.src.startsWith('data:image/png'), '画像が出る ' + JSON.stringify(r));
  assert(Math.abs(r.w - 80) < 1.5 && Math.abs(r.h - 60) < 1.5 && Math.abs(r.x - 100) < 1.5 && Math.abs(r.y - 50) < 1.5, '位置と大きさ ' + JSON.stringify(r));
  // 画像の中身: 緑で塗られている
  const px = await P(async () => { const img = document.querySelector('.el-d1 img'); await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return [...x.getImageData(c.width / 2, c.height / 2, 1, 1).data]; });
  assert.deepEqual(px.slice(0, 3), [0, 255, 0], '中身が緑 ' + px);
});
await test('toSVG の図形が、プレビューに出る（従来どおり）', async () => {
  await P(sh => __load(sh), [sh('cs_svg', 's1', 200, 100)]);
  await preview();
  const r = await P(() => { const c = document.querySelector('.el-s1 circle'); const b = c?.getBoundingClientRect(), st = document.getElementById('mlc-stage').getBoundingClientRect(); return c && { cx: b.left + b.width / 2 - st.left, cy: b.top + b.height / 2 - st.top }; });
  assert(r && Math.abs(r.cx - 240) < 2 && Math.abs(r.cy - 130) < 2, '中心が図形の中心 ' + JSON.stringify(r));
});
await test('toHTML・css・mount: プレビューに HTML が出て、CSS が入り、mount が呼ばれる', async () => {
  await P(sh => __load(sh), [sh('cs_html', 'h1', 50, 40, { label: 'HELLO' })]);
  await preview();
  const r = await P(() => { const el = document.querySelector('.el-h1'); return { html: el.querySelector('.cs-badge')?.textContent, id: el.querySelector('.cs-badge')?.dataset.id, mounted: el.getAttribute('data-mounted'),
    css: document.getElementById('mlc-shapes-style').textContent.includes('.el-h1 .cs-badge{color:#fff'), color: getComputedStyle(el.querySelector('.cs-badge')).color }; });
  assert.equal(r.html, 'HELLO'); assert.equal(r.id, 'h1'); assert.equal(r.mounted, 'h1:HELLO'); assert(r.css, 'CSSが入る'); assert.equal(r.color, 'rgb(255, 255, 255)');
});
await test('HTML 書き出し: 3種類とも出て、mount のコードが埋め込まれ、書き出したページで動く', async () => {
  await P(sh => __load(sh), [sh('cs_html', 'h1', 50, 40, { label: 'HELLO' }), sh('cs_draw', 'd1', 200, 50), sh('cs_svg', 's1', 350, 50)]);
  const html = await P(() => buildSiteHtml());
  assert(html.includes('class="cs-badge"') && html.includes('HELLO'), 'toHTML');
  assert(html.includes('mlc-custom-snap') && html.includes('data:image/png'), '画像');
  assert(html.includes('fill="#0000ff"'), 'toSVG');
  assert(html.includes('.el-h1 .cs-badge{color:#fff'), 'css');
  assert(html.includes('カスタム図形（MOD）') && html.includes('data-mounted'), 'mount のソース');
  // 書き出したページを別のページとして開き、MOD なしで動くことを確かめる
  const ctx = page.context(); const p2 = await ctx.newPage();
  const errs = []; p2.on('pageerror', e => errs.push(e.message));
  await p2.setContent(html, { waitUntil: 'load' });
  await p2.waitForTimeout(300);
  const r = await p2.evaluate(() => ({ mounted: document.querySelector('.el-h1')?.getAttribute('data-mounted'), has: !!document.querySelector('.el-d1 img'), svg: !!document.querySelector('.el-s1 circle') }));
  await p2.close();
  assert.equal(r.mounted, 'h1:HELLO'); assert(r.has && r.svg); assert.deepEqual(errs, []);
});
await test('厳格なMODから登録しても動く（ガードで包まれた mount も、元のソースで書き出される）', async () => {
  const html = await P(() => {
    mlcModGuard.register({ id: 'csm', permissions: ['shapes.write'] });
    const api = mlcModGuard.scopedApi('csm');
    api.registerShapeType('csm_box', { getBounds: s => ({ x: s.x, y: s.y, w: s.w, h: s.h }), getCenter: s => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 }), draw() {},
      toHTML: s => '<i class="csm-i" style="display:block;width:100%;height:100%"></i>', mount(el) { el.setAttribute('data-csm', 'ok'); } });
    __load([{ type: 'csm_box', id: 'c1', name: 'c1', layerId: 'layer-1', x: 10, y: 10, w: 50, h: 50, opa: 100, color: '#fff', sw: 2, engine: 'canvas2d' }]);
    return buildSiteHtml();
  });
  assert(html.includes('data-csm') && html.includes('csm-i'));
  await preview();
  assert.equal(await P(() => document.querySelector('.el-c1')?.getAttribute('data-csm')), 'ok');
});
await test('登録のない型・mount が壊れた図形でも、書き出しとプレビューは止まらない', async () => {
  const r = await P(() => {
    AnimationApp.registerShapeType('cs_bad', { getBounds: s => ({ x: s.x, y: s.y, w: s.w, h: s.h }), getCenter: s => ({ x: 0, y: 0 }), draw() { throw new Error('x'); }, toHTML() { throw new Error('y'); }, mount() { throw new Error('z'); } });
    __load([{ type: 'cs_bad', id: 'b1', layerId: 'layer-1', x: 0, y: 0, w: 40, h: 40, opa: 100, color: '#fff' }, { type: 'cs_missing', id: 'b2', layerId: 'layer-1', x: 0, y: 0, w: 40, h: 40, opa: 100, color: '#fff' },
      { type: 'rect', id: 'ok', layerId: 'layer-1', x: 100, y: 100, w: 50, h: 50, opa: 100, color: '#fff', fill: true, sw: 0, rr: 0, rot: 0 }]);
    try { return { ok: buildSiteHtml().includes('el-ok') }; } catch (e) { return { err: String(e) }; }
  });
  assert(r.ok, JSON.stringify(r));
  await preview();
  assert(await P(() => !!document.querySelector('.el-ok')));
});
await test('既存の図形（四角・三角形・文字）の書き出しは変わらず、カスタム図形の JS も混ざらない', async () => {
  const html = await P(() => { __load([{ type: 'rect', id: 'r', layerId: 'layer-1', x: 10, y: 10, w: 50, h: 50, opa: 100, color: '#fff', fill: true, sw: 0, rr: 0, rot: 0 },
    { type: 'triangle', id: 't', layerId: 'layer-1', cx: 200, cy: 100, r: 40, opa: 100, color: '#0f0', fill: true, sw: 2, rot: 0 }]); return buildSiteHtml(); });
  assert(!html.includes('カスタム図形（MOD）') && html.includes('<polygon'));
});
await test('サンプル custom_badge: プレビューに出て、クリックで文字が変わり、書き出しても動く', async () => {
  const fs = await import('node:fs');
  const dir = new URL('../mod-samples/custom_badge/', import.meta.url);
  const man = JSON.parse(fs.readFileSync(new URL('mod.json', dir), 'utf8')), src = fs.readFileSync(new URL('main.js', dir), 'utf8');
  await P(({ src, man }) => { __load([]); mlcModGuard.register(man); mlcModGuard.runAsMod(man.id, () => new Function(src)()); }, { src, man });
  const types = await P(() => shapes.map(s => s.type));
  assert.deepEqual(types, ['custom_badge_badge']);
  await preview();
  await page.click('.cb-badge', { force: true });
  assert.equal(await P(() => document.querySelector('.cb-badge').textContent), '★1');
  const html = await P(() => buildSiteHtml());
  assert(html.includes('cb-glow') && html.includes('cb-badge'));
  const p2 = await page.context().newPage(); await p2.setContent(html, { waitUntil: 'load' });
  await p2.click('.cb-badge', { force: true });
  assert.equal(await p2.evaluate(() => document.querySelector('.cb-badge').textContent), '★1');
  await p2.close();
});
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
