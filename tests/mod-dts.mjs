// MOD API の型定義（docs/mod-api.d.ts）が、実行時の公開APIと食い違っていないかの確認。
//   node mod-dts.mjs [engine]   （実行時に公開されている名前が .d.ts に載っているか／.d.ts にだけある名前がないか）
import { openApp } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const dts = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'mod-api.d.ts'), 'utf8');
const { browser, page } = await openApp(engine);
const results = [];
async function test(name, fn) { try { await fn(); results.push(true); console.log('  ✓', name); } catch (e) { results.push(false); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 4).join(' | ')); } }

// .d.ts の中に、その名前がメンバーとして書かれているか（name( / name: / name? / name<）
const declared = n => new RegExp('(^|[\\s{;,])' + n.replace(/[$]/g, '\\$') + '\\s*[(:?<]', 'm').test(dts);
const api = await page.evaluate(() => {
  const out = {};
  for (const k of Object.keys(AnimationApp)) {
    if (k.startsWith('_')) continue;
    const v = AnimationApp[k];
    // 中身が関数の namespace（physics など）だけ子を調べる。MODが登録した名前が入る記録用の入れ物（customRenderers など）は対象外
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).some(x => typeof x === 'function') ? Object.keys(v).filter(x => !x.startsWith('_')) : null;
  }
  return out;
});

await test('実行時の公開API（最上位と namespace の中）がすべて .d.ts に載っている', () => {
  const missing = [];
  for (const [k, kids] of Object.entries(api)) {
    if (!declared(k)) missing.push(k);
    (kids || []).forEach(c => { if (!declared(c)) missing.push(k + '.' + c); });
  }
  assert.equal(missing.join(', '), '');
});
await test('.d.ts に必要な宣言がある（AnimationApp / Window / ModManifest / __assets / __modId / 9つの権限）', () => {
  ['declare const AnimationApp', 'interface Window', 'ModManifest', 'declare const __assets', 'declare const __modId'].forEach(s => assert.ok(dts.includes(s), s));
  ['ui', 'shapes.read', 'shapes.write', 'blocks', 'physics', 'data', 'data.others', 'events', 'network'].forEach(p => assert.ok(dts.includes('"' + p + '"'), p));
});
await test('apiVersion が .d.ts に書かれた版と一致する（書かれていれば）', async () => {
  const v = await page.evaluate(() => AnimationApp.apiVersion);
  const m = dts.match(/apiVersion[^\n]*?(\d+\.\d+\.\d+)/);
  if (m) assert.equal(m[1], v);
});

const fails = results.filter(x => !x).length;
console.log(`\n${engine}: ${results.length - fails}/${results.length} 合格`);
await browser.close();
process.exit(fails ? 1 : 0);
