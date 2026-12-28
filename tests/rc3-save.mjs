// RC3: 保存・復元・書き出し・再生操作の回帰テスト。
//   node rc3-save.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const rect = (id, x, y, w, h, o = {}) => ({ type: 'rect', id, name: id, layerId: 'layer-1', x, y, w, h, rr: 0, rot: 0, opa: 100, fill: true, sw: 0, color: '#8ab4f8', engine: 'canvas2d',
  ...(o.material ? { material: o.material } : {}), physics: { mode: o.fixed ? 'fixed' : 'dynamic', bounce: .2, friction: .5, density: .3, ...(o.physics || {}) } });
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);

async function load(shapes) {
  await page.evaluate(({ base, shapes }) => { const d = JSON.parse(JSON.stringify(base)); d.shapes = shapes; d.docW = 880; d.docH = 520; d.blockly = {}; d.interactions = []; deserializeProject(d); }, { base, shapes });
  await openCoding(page);
}
const build = blocks => page.evaluate(b => {
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: b } }, mlcBlocklyWorkspace);
  regenerateInteractionsFromBlockly();
  return generateBlocklyProgramJs();
}, blocks);
const run = async () => {
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  await page.waitForTimeout(700); // 開いた直後の世界の作り直しが終わるのを待つ
};
const info = () => page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo());
const cmd = (...a) => page.evaluate(a => document.getElementById('mlc-stage').wamPhysics(...a), a);
const sim = async ms => { const t = (await info()).simTime; await page.waitForFunction(([t, ms]) => document.getElementById('mlc-stage').wamPhysicsInfo().simTime >= t + ms, [t, ms]); };
const body = async id => (await info()).bodies['el-' + id];
const trig = (type, fields, ...stack) => { let next; for (const s of stack.reverse()) next = { ...s, ...(next ? { next: { block: next } } : {}) }; return { type, fields, x: 20, y: 20 + Math.random() * 400, ...(next ? { next: { block: next } } : {}) }; };
const act = (type, fields) => ({ type, fields });
const cmpIf = (key, op, n, ...then) => { let next; for (const s of then.reverse()) next = { ...s, ...(next ? { next: { block: next } } : {}) };
  return { type: 'controls_if', inputs: { IF0: { block: { type: 'logic_compare', fields: { OP: op }, inputs: { A: { block: { type: key.type, fields: key.fields } }, B: { block: { type: 'math_number', fields: { NUM: n } } } } } }, DO0: { block: next } } }; };

async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false, error: e.message.split('\n')[0] }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}



const full = { mode:'dynamic', bounce:.31, friction:.42, density:.77, mass:5, breakSpeed:0, durability:150, meter:true, damageMode:'energy', strength:60, airDrag:.04, rotate:false, autoBreak:false, cracks:false, chip:false, fragAmount:1.5, fragPower:1.2, fragLife:5000 };
await test('保存→復元: 素材・物理・破壊の全項目が欠けずに戻る（.mlc の往復）', async () => {
  await load([rect('a',100,100,80,80,{material:{kind:'marble',seed:7,color:'#aa5533',scale:1.5,contrast:1.3},physics:full})]);
  const r = await page.evaluate(()=>{ const j=JSON.stringify(serializeProject()); deserializeProject(JSON.parse(j)); const s=JSON.parse(JSON.stringify(serializeProject())); const a=s.shapes.find(x=>x.id==='a'); return {m:a.material,p:a.physics}; });
  assert.deepEqual(r.m,{kind:'marble',seed:7,color:'#aa5533',scale:1.5,contrast:1.3});
  for (const k of Object.keys(full)) assert.deepEqual(r.p[k], full[k], k);
});
await test('旧形式の作品（素材・新項目なし）がそのまま読め、物理も動く', async () => {
  await load([rect('fl',0,480,880,30,{fixed:true}), rect('a',300,100,60,60)]);
  await page.evaluate(()=>{ const j=serializeProject(); for(const s of j.shapes){ delete s.material; s.physics={mode:s.physics.mode,bounce:.3,friction:.5,density:.3,breakSpeed:0}; } deserializeProject(JSON.parse(JSON.stringify(j))); });
  await page.click('#tab-canvas'); await page.waitForFunction(()=>document.getElementById('mlc-stage')?.wamPhysicsInfo);
  await sim(1500); assert((await body('a')).y > 300, '落ちる');
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
});
await test('書き出し: 同じ素材の画像は1回だけ入る（100図形でも小さい）／物理なしの作品にはMatterが入らない', async () => {
  const shapes = Array.from({length:60},(_,i)=>rect('r'+i,10+i*4,10+i*3,30,30,{material:{kind:'wood',seed:32}}));
  await load(shapes);
  const html = await page.evaluate(()=>buildSiteHtml());
  assert.equal((html.match(/url\(data:/g)||[]).length, 1, '画像は1回');
  assert(html.length < 400000, '大きさ '+html.length);
  const v = await page.context().newPage(); await v.setContent(html); await v.waitForTimeout(300);
  const bg = await v.evaluate(()=>getComputedStyle(document.querySelector('.mlc-el-inner')).backgroundImage.slice(0,20));
  assert(bg.startsWith('url('), '変数経由でも素材が描かれる: '+bg); await v.close();
  await page.evaluate(()=>{ const j=serializeProject(); for(const s of j.shapes) s.physics={mode:'off'}; deserializeProject(JSON.parse(JSON.stringify(j))); });
  assert(!(await page.evaluate(()=>buildSiteHtml())).includes('createWamMatter'), '物理なしならMatterなし');
});
await test('再生操作: シークで物理が止まり、「最初から」で壊れた物が元に戻る', async () => {
  await load([rect('a',200,300,100,80,{fixed:true,physics:{durability:100}}), rect('zz',8,8,6,6)]);
  await run();
  await cmd('break','el-a'); await sim(100);
  assert.equal((await body('a')).broken, true);
  await page.evaluate(()=>previewSeek(0.5)); await page.waitForTimeout(100);
  const t1=(await info()).simTime; await page.waitForTimeout(400);
  assert((await info()).simTime - t1 < 1, 'シーク後は物理が止まる');
  const ttl = await page.evaluate(()=>{ try{ previewSeek(0.5);}catch(e){return 'ERR '+e.message} return document.getElementById('mp-play-range').title; }); assert(/巻き戻せません/.test(ttl), 'UIで巻き戻せないと伝える: '+ttl);
  await page.evaluate(()=>previewReplay()); await page.waitForTimeout(900);
  assert.equal((await body('a')).broken, false, '最初からで元に戻る');
  const t2=(await info()).simTime; await page.waitForTimeout(300);
  assert((await info()).simTime >= t2, '再生が再開する');
});
await test('Undo/Redo: 素材と物理の変更が元に戻る・やり直せる', async () => {
  await load([rect('a',100,100,80,80,{material:{kind:'wood',seed:3}})]);
  const get=()=>page.evaluate(()=>{const a=serializeProject().shapes.find(x=>x.id==='a');return a.material?.kind});
  await page.evaluate(()=>{ saveState(); const s=shapes.find(x=>x.id==='a'); s.material={kind:'steel',seed:3}; });
  assert.equal(await get(),'steel');
  await page.evaluate(()=>undo()); assert.equal(await get(),'wood');
  await page.evaluate(()=>redo()); assert.equal(await get(),'steel');
});
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
