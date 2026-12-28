// 全マテリアルのテクスチャを並べて撮影し、生成時間・再現性・タイルのつながりを確認する。
//   node mat-sheet.mjs [engine] [out.png]
import { openApp } from './lib.mjs';
const engine = process.argv[2] || 'chromium';
const out = process.argv[3] || '/tmp/wam-materials.png';
const { browser, page, errors } = await openApp(engine, { viewport: { width: 1200, height: 900 } });
const r = await page.evaluate(() => {
  const kinds = Object.keys(wamMaterials).filter(k => k !== 'plain');
  const times = {}, same = {};
  document.body.insertAdjacentHTML('beforeend', '<div id="sheet" style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:10px;background:#111;position:fixed;inset:0;z-index:99999;overflow:auto;font:12px sans-serif;color:#ddd"></div>');
  const sheet = document.getElementById('sheet');
  for (const k of kinds) {
    wamTiles.clear();
    const t0 = performance.now();
    const t = wamTile({ kind: k, seed: 32 });
    times[k] = Math.round((performance.now() - t0) * 10) / 10;
    wamTiles.clear();
    const t2 = wamTile({ kind: k, seed: 32 });
    same[k] = t.url === t2.url;
    const box = document.createElement('div');
    // 2x2 に並べて、タイルの継ぎ目が目立たないか見る
    box.innerHTML = '<div style="height:190px;border-radius:6px;background:url(' + t.url + ') 0 0/160px"></div><div style="margin-top:3px">' + wamMaterials[k].name + ' (' + k + ') ' + times[k] + 'ms ' + Math.round(t.url.length / 1024) + 'KB ' + (t.translucent ? 'PNG' : 'JPG') + '</div>';
    sheet.append(box);
  }
  return { times, same, kinds: kinds.length };
});
console.log(JSON.stringify(r));
await page.screenshot({ path: out });
console.log('errors', errors.length, errors.slice(0, 3));
await browser.close();
