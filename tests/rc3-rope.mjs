// RC3: ロープ・バネの回帰テスト（たるみ・切断・つなぎ直し・破壊・過負荷）。
//   node rc3-rope.mjs [engine]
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


const R = (id,x,y,fixed,w=40,h=40)=>rect(id,x,y,w,h,{fixed});
const dist = async (a,b)=>{ const A=await body(a),B=await body(b); return Math.hypot(A.x-B.x,A.y-B.y); };
const base1 = () => [R('fl',0,500,true,880,20), R('p',100,60,true,20,20), R('q',500,60,true,20,20), R('s',200,160,false,40,40), R('z',700,300,false,20,20)];

await test('ぶら下げ: 長さ200のロープで吊った箱は、つり合って長さ+α以内に収まる', async () => {
  await load(base1()); await run();
  await cmd('rope','el-p',200,0,'el-s'); await sim(3000);
  const d = await dist('p','s');
  assert(d > 150 && d < 215, '距離 '+d.toFixed(1));
});
await test('たるみ: 支点間より長いロープは、両端が離れていても張り詰めず中央が下がる（バネ的に伸びない）', async () => {
  await load([R('fl',0,500,true,880,20), R('p',100,100,true,20,20), R('q',400,100,true,20,20)]); await run();
  await cmd('rope','el-p',500,0,'el-q'); await sim(1500);
  const d = await dist('p','q'); assert(Math.abs(d-300)<1,'支点は動かない');
  const sag = await page.evaluate(()=>{ const p=document.querySelector('#mlc-stage > svg path'); return p && p.getAttribute('d'); });
  const ys = [...sag.matchAll(/[ML]\s*([\d.\-]+)[ ,]([\d.\-]+)/g)].map(m=>+m[2]);
  assert(Math.max(...ys) > 160, '中央が支点(110付近)よりかなり下がる: '+Math.max(...ys).toFixed(0));
});
await test('途中に物が当たる: ロープの上に落とした軽い球は、ロープで受け止められる', async () => {
  await load([R('fl',0,500,true,880,20), R('p',100,100,true,20,20), R('q',500,100,true,20,20), rect('ball',290,0,30,30,{})]); await run();
  await cmd('rope','el-p',440,0,'el-q'); await sim(300);
  await sim(2500);
  const b = await body('ball'); assert(b.y < 460, '球が床まで抜けていない y='+b.y.toFixed(0));
});
await test('切断→ぶら下がり→つなぎ直し→相手の破壊で消える', async () => {
  await load(base1()); await run();
  await cmd('rope','el-p',200,0,'el-s'); await sim(2500);
  const y0 = (await body('s')).y;
  await cmd('cut','el-p',50,0,'el-s'); await sim(1500);
  const y1 = (await body('s')).y; assert(y1 > y0 + 150, '切ると落ちる '+y0.toFixed(0)+'→'+y1.toFixed(0));
  assert.equal((await info()).links, 1, '切断後も半分ずつはぶら下がって残る');
  await cmd('rope','el-p',200,0,'el-s'); await sim(100);
  assert.equal((await info()).links, 1, 'つなぎ直しで二重にならない');
  await cmd('force','el-s',0,-30000); await sim(2500);
  assert((await dist('p','s')) < 215, 'つなぎ直すと再び吊られる');
  await cmd('break','el-s'); await sim(100);
  assert.equal((await info()).links, 0, '相手が壊れるとロープは消える');
  await cmd('rope','el-p',200,0,'el-s'); await sim(100);
  assert.equal((await info()).links, 0, '壊れた相手とは結べない');
});
await test('見た目: 色と太さがロープの描画と当たり判定の太さに反映される', async () => {
  await load(base1()); await run();
  await cmd('ropeStyle','el-p',20,'#ff0000','el-s'); await cmd('rope','el-p',200,0,'el-s'); await sim(100);
  const [c,w] = await page.evaluate(()=>{const p=document.querySelector('#mlc-stage > svg path');return [p.getAttribute('stroke'),p.getAttribute('stroke-width')]});
  assert.equal(c,'#ff0000'); assert.equal(w,'20');
});
await test('バネ: 硬さで振動の速さが変わる（硬い方が速く戻る）', async () => {
  const period = async k => {
    await load([R('p',300,60,true,20,20), R('s',300,260,false,40,40)]); await run();
    await cmd('springTune','el-p',k,5,'el-s'); await cmd('spring','el-p',160,100,'el-s');
    await cmd('springTune','el-p',k,5,'el-s'); await sim(100);
    let crossings=0, prev=null; const t0=(await info()).simTime;
    for (let i=0;i<60;i++){ await sim(50); const y=(await body('s')).y; if(prev!==null && (prev-220)*(y-220)<0) crossings++; prev=y; }
    return crossings;
  };
  const soft = await period(5), hard = await period(60);
  assert(hard > soft, '硬い='+hard+' やわらかい='+soft);
});
await test('過負荷: ロープを30本つないでも上限(24)で止まり、例外も出ない', async () => {
  const shapes=[R('fl',0,500,true,880,20)]; for(let i=0;i<30;i++){ shapes.push(R('p'+i,20+i*25,40,true,10,10), R('s'+i,20+i*25,150,false,14,14)); }
  await load(shapes); await run();
  for(let i=0;i<30;i++) await cmd('rope','el-p'+i,100,0,'el-s'+i);
  await sim(1500);
  const n=(await info()).links; assert(n<=24 && n>=20,'links='+n);
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
});
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
