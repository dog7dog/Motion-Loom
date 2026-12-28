// 既存プロジェクトの互換性検証: 読み込み → 編集 → 保存 → 再読み込み → プレビュー → HTML書き出し → 書き出しHTMLの実行
//   使い方: node compat.mjs [chromium|webkit|firefox]   （結果は tests/compat-results.json）
//   ・「実ファイル」= 利用者の過去作品（~/Downloads の .mlc を一時フォルダへコピーして使用。元ファイルは変更しない。内容は出力しない）
//   ・「実MOD」   = git履歴に残っていた過去の同梱MOD（tests/fixtures/old-mods）
//   ・「生成データ」= このスクリプトが作ったテスト用データ（旧形式・巨大・特殊文字など）
import { openApp, download } from './lib.mjs';
import { SAMPLES } from './samples-src.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const engine = process.argv[2] || 'chromium';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wam-compat-'));
const rect = (i, x, y) => ({ type: 'rect', id: 'r' + i, name: '四角' + i, x, y, w: 60, h: 40, color: '#3B8AE6', fill: true, hidden: false, layerId: 'layer-1', opa: 100, rot: 0, dash: '0', sw: 0, rr: 0 });
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const wrap = (name, data) => JSON.stringify({ name, data });
const fx = [];
// 実ファイル（コピーして使う。存在しなければ「未実施」と記録）
const DL = path.join(os.homedir(), 'Downloads');
const realFiles = fs.existsSync(DL) ? fs.readdirSync(DL).filter(f => f.endsWith('.mlc')) : [];
realFiles.forEach((f, i) => { const c = path.join(TMP, 'real' + i + '.mlc'); fs.copyFileSync(path.join(DL, f), c); fx.push({ kind: '実ファイル', name: '利用者の過去作品 #' + (i + 1), text: fs.readFileSync(c, 'utf8') }); });
// 生成データ
fx.push({ kind: '生成データ', name: '最古形式（shapesだけ・layers/blockly/schemaVersion無し）', text: wrap('old', { app: 'Magic Paint', version: '1.0.0', shapes: [rect(1, 10, 10), rect(2, 100, 100)] }) });
fx.push({ kind: '生成データ', name: 'schemaVersion 1 + layers無し + canvasBg無し', text: wrap('old2', { app: 'Magic Paint', version: '2.0.0', schemaVersion: 1, shapes: [rect(1, 10, 10)], color: '#ff0000' }) });
fx.push({ kind: '生成データ', name: '旧形式: 動き(interactions)だけでBlocklyなし', text: wrap('legacy-int', { app: 'Magic Paint', version: '2.5.0', schemaVersion: 2, shapes: [rect(1, 100, 100), rect(2, 300, 100)], interactions: [{ id: 'i1', trigger: { type: 'click', el: 'r1' }, actions: [{ type: 'scale', el: 'r2', params: { to: 2 }, duration: 0.4 }] }] }) });
fx.push({ kind: '生成データ', name: '画像を含む（data URL）', text: wrap('img', { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: [{ type: 'image', id: 'im1', name: '画像', x: 50, y: 50, w: 200, h: 120, rot: 0, src: png, naturalW: 1, naturalH: 1, color: '#fff', sw: 0, dash: '0', fill: false, opa: 100, hidden: false, layerId: 'layer-1' }, rect(1, 300, 50)] }) });
fx.push({ kind: '生成データ', name: 'AI生成コード（正常）を含む', text: wrap('ai', { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: [{ type: 'ai-code', id: 'ai1', name: 'AI', x: 0, y: 0, w: 400, h: 300, code: 'ctx.fillStyle="#f43f5e";ctx.beginPath();ctx.arc(100+Math.sin(t)*40,100,30,0,7);ctx.fill();', hidden: false, layerId: 'layer-1', opa: 100, color: '#fff' }, rect(1, 300, 300)] }) });
fx.push({ kind: '生成データ', name: 'AI生成コード（無限ループ）を含む', text: wrap('ai-loop', { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: [{ type: 'ai-code', id: 'ai2', name: 'AI暴走', x: 0, y: 0, w: 400, h: 300, code: 'while(true){}', hidden: false, layerId: 'layer-1', opa: 100, color: '#fff' }, rect(1, 300, 300)] }) });
fx.push({ kind: '生成データ', name: '未導入MODを要求する作品', text: wrap('mods', { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: [rect(1, 10, 10), { type: 'star', id: 's1', name: '星', cx: 200, cy: 200, r: 50, color: '#fc0', fill: true, hidden: false, layerId: 'layer-1', opa: 100 }], mods: ['ghost_mod'] }) });
fx.push({ kind: '生成データ', name: '大量の図形（3000個）', text: wrap('big', { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: Array.from({ length: 3000 }, (_, i) => rect(i, (i % 60) * 20, Math.floor(i / 60) * 14)), docW: 1280, docH: 720 }) });
fx.push({ kind: '生成データ', name: '日本語・絵文字・特殊文字（</script>・引用符・改行）', text: wrap('作品🎬 "q" <b>', { app: 'Magic Paint', version: '3.0.0', schemaVersion: 3, shapes: [{ ...rect(1, 50, 50), name: '図形🎨 <img src=x onerror=alert(1)> "\'' }, { type: 'text', id: 't1', name: '文字', x: 100, y: 200, w: 500, h: 80, text: '絵文字😀と</script><script>alert(1)</script>と\n改行&amp;', fontFamily: 'sans-serif', fontSize: 28, color: '#fff', hidden: false, layerId: 'layer-1', opa: 100 }] }) });
// 現行サンプル（Blockly付き）: 同梱の .mlc をそのまま
for (const sm of SAMPLES.slice(0, 3)) fx.push({ kind: '同梱サンプル', name: sm.id, text: fs.readFileSync(path.resolve('..', 'samples', sm.id + '.mlc'), 'utf8') });

const { browser, ctx, page } = await openApp(engine);
page.on('dialog', d => d.accept());
const results = [];
for (const f of fx) {
  const r = { kind: f.kind, name: f.name, steps: {}, notes: [] };
  const t0 = Date.now();
  try {
    const errs = []; const onerr = e => errs.push(e.message); page.on('pageerror', onerr);
    await page.evaluate(() => markClean());
    const ok = await page.evaluate(t => loadProjectFromText(t, 'x'), f.text);
    r.steps['読み込み'] = ok;
    const n0 = await page.evaluate(() => shapes.length); r.shapes = n0;
    const iRules = await page.evaluate(() => interactions.length);
    await page.waitForTimeout(f.name.includes('AI生成コード') ? 2500 : 300);
    // 編集 → 保存
    await page.evaluate(() => { saveState(); shapes.push({ type: 'rect', id: 'edit1', name: '追加', x: 5, y: 5, w: 30, h: 30, color: '#0f0', fill: true, hidden: false, layerId: (layers[0] || {}).id || 'layer-1', opa: 100, rot: 0, dash: '0', sw: 0, rr: 0 }); syncAll(); });
    const saved = await page.evaluate(() => JSON.stringify({ name: _projectFileName(), data: serializeProject() }));
    r.steps['編集・保存'] = JSON.parse(saved).data.shapes.length === n0 + 1;
    // 再読み込み（保存したものを開く）
    await page.evaluate(() => markClean());
    await page.evaluate(t => loadProjectFromText(t, 'x'), saved);
    r.steps['再読み込み'] = (await page.evaluate(() => shapes.length)) === n0 + 1 && (await page.evaluate(() => interactions.length)) === iRules;
    if (!r.steps['再読み込み']) r.notes.push('図形数/動きの数が一致しない');
    // プレビュー
    await page.click('#tab-canvas'); await page.waitForTimeout(f.name.includes('3000') ? 1500 : 500);
    r.steps['プレビュー'] = (await page.evaluate(() => document.querySelectorAll('#mlc-stage > *').length)) > 0 || n0 === 0;
    // 書き出し → 実行
    await page.click('#tab-design');
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    const hp = path.join(TMP, 'out-' + results.length + '.html'); fs.writeFileSync(hp, html.text);
    const out = await ctx.newPage(); const eo = []; out.on('pageerror', e => eo.push(e.message));
    let hung = false; await out.goto('file://' + hp, { timeout: 20000 }).catch(() => { hung = true; });
    await out.waitForTimeout(700); await out.mouse.click(60, 60).catch(() => {});
    r.steps['書き出しHTMLの実行'] = !hung && eo.length === 0; if (eo.length) r.notes.push('出力HTMLのエラー: ' + eo[0].slice(0, 80));
    r.htmlKB = Math.round(html.text.length / 1024); await out.close();
    if (errs.length) { r.notes.push('アプリのエラー: ' + errs[0].slice(0, 80)); r.steps['アプリのエラー無し'] = false; } else r.steps['アプリのエラー無し'] = true;
    // 追加確認
    if (f.name.includes('無限ループ')) { const d = await page.evaluate(() => shapes.find(s => s.id === 'ai2')?.aiDisabled); r.notes.push('無限ループ図形は自動停止: ' + (d ? 'はい' : 'いいえ')); r.steps['暴走コードを止めた'] = !!d; }
    if (f.name.includes('旧形式: 動き')) r.notes.push('旧形式の動きを保持: ' + (iRules > 0 ? 'はい' : 'いいえ'));
    page.off('pageerror', onerr);
  } catch (e) { r.steps['例外'] = false; r.notes.push(String(e.message).slice(0, 120)); }
  r.ms = Date.now() - t0; r.pass = Object.values(r.steps).every(v => v === true);
  results.push(r);
  console.log((r.pass ? '✓ ' : '✗ ') + `[${r.kind}] ${r.name}`, r.notes.join(' / '));
}
fs.writeFileSync('compat-results.json', JSON.stringify({ engine, date: new Date().toISOString(), results }, null, 1));
await browser.close();
const bad = results.filter(r => !r.pass);
console.log(`\n${results.length - bad.length}/${results.length} 合格`);
process.exit(bad.length ? 1 : 0);
