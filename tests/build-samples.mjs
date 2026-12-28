// サンプル作品を作る: 図形+ブロック → アプリで読み込み → ブロックを整列 → .mlc / samples.js / サムネイル
//   使い方: cd tests && node build-samples.mjs
import { openApp } from './lib.mjs';
import { SAMPLES } from './samples-src.mjs';
import { SAMPLES2 } from './samples-src2.mjs';
import { SAMPLES3 } from './samples-src3.mjs';

// 既存10作品のカテゴリ・タグ（samples-src.mjs は変更せず、ここで付ける）
const META1 = {
  'click-scale-button': ['ui', ['ボタン', 'クリック', '拡大']], 'hover-cards': ['ui', ['カード', 'ホバー']], 'fade-in-title': ['motion', ['タイトル', 'フェード']],
  'loading-icons': ['motion', ['ローダー', '回転', 'ループ']], 'hamburger-menu': ['ui', ['メニュー', 'スマホ']], 'faq-accordion': ['ui', ['FAQ', 'アコーディオン']],
  'scroll-reveal': ['scroll', ['スクロール', '出現']], 'product-page': ['web', ['商品', 'ランディング']], 'parallax-landing': ['scroll', ['パララックス', 'ランディング']], 'portfolio-site': ['web', ['ポートフォリオ', 'ナビ']]
};
for (const sm of SAMPLES) { const m = META1[sm.id]; if (m) { sm.category = m[0]; sm.tags = m[1]; } }
const ALL = [...SAMPLES, ...SAMPLES2, ...SAMPLES3];
// ONLY=id1,id2 で一部だけ作り直せる（samples.js は全体を保ったまま、その作品の項目だけ差し替える）
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';

const OUT = path.join(ROOT, 'samples');
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'thumbs'), { recursive: true });
const { browser, page, errors } = await openApp('chromium', { viewport: { width: 1500, height: 1000 } });
page.on('dialog', d => d.accept());
const result = [];
let failed = 0;

for (const sm of ALL) {
  if (ONLY && !ONLY.has(sm.id)) continue;
  const text = JSON.stringify(sm.project);
  const ok = await page.evaluate(t => loadProjectFromText(t, 'x'), text);
  if (!ok) { console.error('LOAD FAIL', sm.id); failed++; continue; }
  // ブロックを整列して保存し直す
  await page.click('#tab-coding');
  await page.waitForFunction(() => !!mlcBlocklyWorkspace);
  await page.waitForTimeout(500);
  const info = await page.evaluate(() => {
    mlcBlocklyWorkspace.cleanUp();
    regenerateInteractionsFromBlockly();
    return {
      blocks: mlcBlocklyWorkspace.getAllBlocks().length, rules: interactions.length,
      warn: [...document.querySelectorAll('#coding-warnings div')].map(d => d.textContent)
    };
  });
  // ドロップダウンの値が図形に当たっているか（外れていると空になる）
  const bad = await page.evaluate(() => mlcBlocklyWorkspace.getAllBlocks().flatMap(b => b.inputList.flatMap(i => i.fieldRow)
    .filter(f => f.name && /_EL$/.test(f.name) && f.getValue() && !shapes.some(s => s.id === f.getValue()) && !String(f.getValue()).startsWith('grp:'))
    .map(f => b.type + ':' + f.name + '=' + f.getValue())));
  console.log(sm.id.padEnd(20), 'blocks', info.blocks, 'rules', info.rules, 'warnings', JSON.stringify(info.warn), bad.length ? 'BAD:' + bad : '');
  if (bad.length) failed++;
  const saved = await page.evaluate(() => JSON.parse(JSON.stringify({ name: _projectFileName(), data: serializeProject() })));
  saved.name = sm.project.name;
  // サムネイル: キャンバスタブの実DOM
  await page.click('#tab-canvas');
  await page.waitForTimeout(3800);
  const png = await page.evaluate(() => { const st = document.getElementById('mlc-stage'); st.parentElement.scrollTop = 0; return null; });
  const box = await page.locator('#mlc-stage').boundingBox();
  const k = Math.min(1, 1 / (await page.evaluate(() => Number(document.getElementById('mlc-stage').style.zoom || 1)) || 1));
  const buf = await page.screenshot({ clip: { x: box.x, y: box.y, width: Math.min(box.width, 1280), height: Math.min(box.width * 9 / 16, box.height) } });
  fs.writeFileSync(path.join(OUT, sm.id + '.png'), buf);
  const thumb = await page.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = 480; c.height = 270;
    c.getContext('2d').drawImage(img, 0, 0, 480, 270);
    return c.toDataURL('image/jpeg', 0.82);
  }, buf.toString('base64'));
  if (process.env.FULL) {
    // 目視確認用: 最後までスクロールして「画面に入ったとき」の動きを発動させ、ページ全体を撮る
    await page.evaluate(async () => { const w = document.getElementById('mlc-stage-wrap'); for (let y = 0; y < w.scrollHeight; y += 300) { w.scrollTop = y; await new Promise(r => setTimeout(r, 250)); } await new Promise(r => setTimeout(r, 1500)); w.scrollTop = 0; });
    await page.waitForTimeout(500);
    await page.locator('#mlc-stage').screenshot({ path: process.env.FULL + '/full-' + sm.id + '.png' });
  }
  fs.writeFileSync(path.join(OUT, sm.id + '.mlc'), JSON.stringify(saved));
  fs.writeFileSync(path.join(OUT, 'thumbs', sm.id + '.jpg'), Buffer.from(thumb.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(OUT, 'data', sm.id + '.js'), '// 自動生成: tests/build-samples.mjs\n(window.WAM_SAMPLE_DATA = window.WAM_SAMPLE_DATA || {})[' + JSON.stringify(sm.id) + '] = ' + JSON.stringify(saved) + ';\n');
  result.push({ id: sm.id, level: sm.level, category: sm.category, tags: sm.tags || [], recommended: sm.level === 1, title: sm.title, desc: sm.desc, learn: sm.learn, thumb: 'samples/thumbs/' + sm.id + '.jpg', shapes: saved.data.shapes.length, blocks: info.blocks });
  await page.click('#tab-design');
}

const header = '// 自動生成: tests/build-samples.mjs（手で編集しないでください）\n// 一覧用のメタ情報だけ。作品の中身は samples/data/<id>.js を開いたときに読み込みます（起動を軽くするため）。\n';
let finalList = result;
if (ONLY) {
  // 一部だけ作り直したときは、既存の一覧に差し替え・追加する
  const old = fs.existsSync(path.join(OUT, 'samples.js')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'samples.js'), 'utf8').replace(/^[\s\S]*?window\.WAM_SAMPLES = /, '').replace(/;\s*$/, '')) : [];
  const byId = new Map(old.map(o => [o.id, o]));
  for (const r of result) byId.set(r.id, r);
  finalList = ALL.map(a => byId.get(a.id)).filter(Boolean);
}
fs.writeFileSync(path.join(OUT, 'samples.js'), header + 'window.WAM_SAMPLES = ' + JSON.stringify(finalList) + ';\n');
console.log('page errors:', errors);
console.log('wrote', result.length, 'samples; failed', failed);
await browser.close();
process.exit(failed ? 1 : 0);
