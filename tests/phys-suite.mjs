// 物理系の個別テスト（examples/ を使う7本）を、エンジン×回数で実行して結果を記録する。
//   node phys-suite.mjs [回数=1] [エンジン,...] [出力.json]
//   一度でも失敗した組み合わせは、再実行で合格しても「flaky」として残す。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const runs = Number(process.argv[2] || 1);
const engines = (process.argv[3] || 'chromium,webkit,firefox').split(',');
const out = process.argv[4] || HERE + 'phys-results.json';
const files = ['materials','physics-blocks','physics-playground','rope-fracture','glass-cut','mass-strength','durability'];
const res = [];
for (const f of files) for (const e of engines) {
  const row = { test: f, engine: e, pass: 0, fail: 0, errors: [] };
  for (let i = 0; i < runs; i++) {
    const r = spawnSync('node', [f + '.mjs', e], { cwd: HERE, encoding: 'utf8', timeout: 150000 });
    if (r.status === 0) row.pass++;
    else { row.fail++; row.errors.push(((r.stderr || '') + (r.stdout || '')).split('\n').filter(l => /Error|assert|expected|actual/i.test(l)).slice(0, 4).join(' | ').slice(0, 400) || ('status ' + r.status)); }
  }
  console.log(row.fail ? 'FAIL' : 'PASS', f, e, `${row.pass}/${runs}`, row.errors[0] || '');
  res.push(row);
}
fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log('DONE', JSON.stringify({ pass: res.reduce((a, r) => a + r.pass, 0), fail: res.reduce((a, r) => a + r.fail, 0) }));
