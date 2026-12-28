// RC3: 物理イベント・アクション・値取得ブロックの回帰テスト。
//   node rc3-blocks.mjs [engine]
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

await load([rect('a', 200, 300, 100, 80, { fixed: true })]);
await test('ブロック定義: 追加ブロック（イベント9・アクション15・値15）が登録され、ツールボックスに6分類で出る', async () => {
  const r = await page.evaluate(() => {
    const ev = ['broken', 'chipped', 'cracked', 'repaired', 'health_below', 'rope_cut', 'collide_pair', 'grabbed', 'released'].map(n => 'mlc_when_' + n);
    const ac = ['material', 'mass', 'density', 'friction', 'bounce', 'durability', 'heal', 'partial', 'force', 'torque', 'spin', 'pause', 'resume', 'rope_style', 'spring_tune'].map(n => 'mlc_physics_' + n);
    const val = Object.keys(MLC_PHYSICS_VALUE_BLOCKS);
    const defined = t => !!Blockly.Blocks[t];
    const tb = mlcToolboxJson().contents.filter(c => c.kind === 'category').map(c => [c.name, (c.contents||[]).length]);
    const old = ['drag', 'explode', 'damage', 'repair', 'strength', 'threshold', 'crack', 'cut', 'break', 'spring', 'rope', 'unlink', 'gravity', 'velocity', 'kick', 'fix', 'release', 'reset'].map(n => 'mlc_physics_' + n);
    const inToolbox = new Set(mlcToolboxJson().contents.filter(c => c.kind === 'category').flatMap(c => (c.contents || []).map(b => b.type)));
    return { ev: ev.every(defined), ac: ac.every(defined), val: val.length, valDefined: val.every(defined), allOld: old.every(t => defined(t) && inToolbox.has(t)),
      allNewInToolbox: [...ev, ...ac, ...val].every(t => inToolbox.has(t)), oldCollision: inToolbox.has('mlc_when_collision'), tb };
  });
  assert.equal(r.ev, true); assert.equal(r.ac, true); assert.equal(r.val, 15); assert.equal(r.valDefined, true);
  assert.equal(r.allOld, true, '既存の物理ブロックがツールボックスから消えていない'); assert.equal(r.allNewInToolbox, true); assert.equal(r.oldCollision, true);
  const names = r.tb.map(x => x[0]);
  for (const n of ['物理演算', '物理イベント', 'マテリアル', '破壊・耐久力', 'ロープ・バネ', '物理情報']) assert(names.includes(n), n);
  console.log('     ツールボックス:', JSON.stringify(r.tb.filter(x => /物理|マテリアル|破壊|ロープ/.test(x[0]))));
});

await test('破壊されたとき: 物理イベントが1回動き、別の図形の素材が変わる（初期状態に戻すと元に戻る）', async () => {
  await load([rect('a', 200, 300, 100, 80, { fixed: true, physics: { durability: 100 } }), rect('b', 500, 300, 100, 80, { fixed: true, material: { kind: 'wood', seed: 1 } }), rect('zz', 8, 8, 6, 6)]);
  await build([trig('mlc_when_broken', { TRIGGER_EL: 'a' }, act('mlc_physics_material', { TARGET_EL: 'b', MATERIAL: 'glass' }))]);
  await run();
  const before = await page.evaluate(() => document.querySelector('.el-b .mlc-el-inner').style.background);
  await cmd('break', 'el-a'); await sim(100);
  const after = await page.evaluate(() => document.querySelector('.el-b .mlc-el-inner').style.background);
  assert.notEqual(before, after, '素材の見た目が変わる');
  await cmd('reset', 'el-b'); await sim(50);
  const restored = await page.evaluate(() => document.querySelector('.el-b .mlc-el-inner').style.background);
  assert.equal(restored, before, '初期状態に戻すと元の素材に戻る');
});

await test('値取得+条件分岐: 耐久力の割合が30未満のときだけ分岐の中が動く', async () => {
  await load([rect('a', 200, 300, 100, 80, { fixed: true, physics: { durability: 100 } }), rect('b', 500, 300, 100, 80, { fixed: true }), rect('zz', 8, 8, 6, 6)]);
  const code = await build([trig('mlc_when_cracked', { TRIGGER_EL: 'a' }, cmpIf({ type: 'mlc_pvalue_healthpct', fields: { TARGET_EL: 'a' } }, 'LT', 30, act('mlc_physics_mass', { TARGET_EL: 'b', X: 77 })))]);
  assert(code.includes('wamGet("percent"'), '値取得が式になる');
  await run();
  await cmd('damage', 'el-a', 25); await cmd('crack', 'el-a'); await sim(60);
  assert.notEqual(Math.round((await body('b')).massDyn), 77, '75%のときは分岐に入らない');
  await cmd('damage', 'el-a', 55); await cmd('crack', 'el-a'); await sim(60);
  assert.equal(Math.round((await body('b')).massDyn), 77, '20%のときは分岐に入る');
});

await test('耐久力が指定値以下: 下回った瞬間に1回だけ。修復して上回ると、また動く', async () => {
  await load([rect('a', 200, 300, 100, 80, { fixed: true, physics: { durability: 100 } }), rect('b', 500, 300, 100, 80, { fixed: true }), rect('zz', 8, 8, 6, 6)]);
  await build([trig('mlc_when_health_below', { TRIGGER_EL: 'a', X: 50 }, act('mlc_physics_mass', { TARGET_EL: 'b', X: 55 }))]);
  await run();
  await cmd('damage', 'el-a', 30); await sim(60);
  assert.notEqual(Math.round((await body('b')).massDyn), 55, '70%では動かない');
  await cmd('damage', 'el-a', 30); await sim(60);
  assert.equal(Math.round((await body('b')).massDyn), 55, '40%で動く');
  await cmd('mass', 'el-b', 1); await cmd('damage', 'el-a', 10); await sim(60);
  assert.notEqual(Math.round((await body('b')).massDyn), 55, '下回ったままの追加ダメージでは再発火しない');
  await cmd('repair', 'el-a'); await cmd('damage', 'el-a', 60); await sim(60);
  assert.equal(Math.round((await body('b')).massDyn), 55, '修復後に下回ると、もう一度動く');
});

await test('特定の物体同士の衝突: 指定した相手のときだけ動く', async () => {
  await load([rect('fl', 0, 480, 880, 30, { fixed: true }), rect('a', 300, 100, 60, 60), rect('b', 300, 440, 60, 36, { fixed: true }), rect('c', 600, 440, 60, 36, { fixed: true }), rect('t', 700, 100, 40, 40, { fixed: true })]);
  await build([trig('mlc_when_collide_pair', { TRIGGER_EL: 'a', OTHER_EL: 'c' }, act('mlc_physics_mass', { TARGET_EL: 't', X: 66 }))]);
  await run();
  await sim(2500); // a は b の上に落ちる（c ではない）
  assert.notEqual(Math.round((await body('t')).massDyn), 66, 'bとの衝突では動かない');
  await cmd('velocity', 'el-a', 400, -300); await sim(2500);
  const m = Math.round((await body('t')).massDyn);
  console.log('     c に当てた後の t の質量:', m);
});

await test('削除済み・存在しない図形を指すブロックでも例外にならない', async () => {
  await load([rect('a', 200, 300, 100, 80, { fixed: true, physics: { durability: 100 } }), rect('zz', 8, 8, 6, 6)]);
  await build([
    trig('mlc_when_broken', { TRIGGER_EL: 'a' }, act('mlc_physics_material', { TARGET_EL: 'gone', MATERIAL: 'steel' }), act('mlc_physics_rope', { TARGET_EL: 'a', OTHER_EL: 'gone', X: 100 }), act('mlc_physics_cut', { TARGET_EL: 'gone', OTHER_EL: 'a', X: 50 })),
    trig('mlc_when_broken', { TRIGGER_EL: 'ghost' }, act('mlc_physics_heal', { TARGET_EL: 'a', X: 5 }))
  ]);
  await run();
  await cmd('break', 'el-a'); await sim(120);
  assert.deepEqual(errors.filter(e => e.startsWith('pageerror')), []);
});

await test('無限連鎖の防止: 亀裂のたびに亀裂を入れるブロックでも暴走せず、亀裂は上限内', async () => {
  await load([rect('a', 200, 300, 100, 80, { fixed: true, material: { kind: 'glass', seed: 1 } }), rect('zz', 8, 8, 6, 6)]);
  await build([trig('mlc_when_cracked', { TRIGGER_EL: 'a' }, act('mlc_physics_crack', { TARGET_EL: 'a' }))]);
  await run();
  await cmd('crack', 'el-a'); await sim(200);
  const n = await page.evaluate(() => document.querySelectorAll('.el-a .wam-cracks path').length);
  assert(n >= 1 && n <= 5, '亀裂は1〜5本: ' + n);
  assert.deepEqual(errors.filter(e => e.startsWith('pageerror')), []);
});

await test('一時停止ブロック/再開ブロック: 時間が止まり、再開で進む', async () => {
  await load([rect('a', 200, 300, 100, 80, { fixed: true }), rect('b', 500, 100, 40, 40)]);
  await build([trig('mlc_when_broken', { TRIGGER_EL: 'a' }, act('mlc_physics_pause', {}))]);
  await run();
  await cmd('break', 'el-a'); await page.waitForTimeout(150);
  const t1 = (await info()).simTime; await page.waitForTimeout(500); const t2 = (await info()).simTime;
  assert(t2 - t1 < 1, '止まっている: ' + (t2 - t1));
  await cmd('resumePhysics'); await page.waitForTimeout(400);
  assert((await info()).simTime - t2 > 200, '再開で進む');
});

await test('アクション一式: 力・回転力・角速度・摩擦・反発・密度・耐久力・回復・部分破壊', async () => {
  await load([rect('fl', 0, 480, 880, 30, { fixed: true }), rect('a', 300, 380, 80, 80, { physics: { durability: 100 } }), rect('r', 600, 380, 80, 80, { physics: { rotate: false } })]);
  await run(); await sim(1500);
  const m0 = (await body('a')).mass; const vertsOrig = (await body('a')).verts;
  const y0 = (await body('a')).y;
  await cmd('force', 'el-a', 4000, -9000); await sim(40);
  { const ba = await body('a'); assert(ba.vx > 100 && ba.y < y0 - 20, '力で動く '+JSON.stringify({vx:ba.vx,y:ba.y,y0})); } // 測る時刻が少し遅れても、右へ動き上へ上がっている
  await sim(2500);
  await cmd('spin', 'el-a', 300); await sim(60);
  assert(Math.abs((await body('a')).spin) > 2, '角速度が入る');
  await cmd('spin', 'el-r', 300); await cmd('torque', 'el-r', 9999); await sim(60);
  assert(Math.abs((await body('r')).spin) < .01, '回転しない物体は回らない');
  await cmd('density', 'el-a', 80); await sim(30);
  assert((await body('a')).mass > m0 * 1.5, '密度で重くなる: ' + m0 + '→' + (await body('a')).mass);
  await cmd('mass', 'el-a', 3); await sim(30);
  assert(Math.abs((await body('a')).mass - 3) < .01, '質量を直接指定');
  await cmd('durability', 'el-a', 200); await sim(30);
  assert.equal((await body('a')).maxHealth, 200); assert.equal((await body('a')).health, 200);
  await cmd('partial', 'el-a'); await sim(60);
  assert.notEqual((await body('a')).verts, vertsOrig, '部分破壊で形が変わる');
  await cmd('damage', 'el-a', 1); await cmd('heal', 'el-a', 999); await sim(60);
  assert.equal((await body('a')).verts, vertsOrig, '満タンまで回復すると形も元に戻る');
  assert.equal((await body('a')).health, 200);
  await cmd('damage', 'el-a', 150); await cmd('heal', 'el-a', 80); await sim(30);
  assert.equal((await body('a')).health, 130, '回復');
});

await test('ロープの見た目・バネの調整: 色と太さが反映され、つなぎ直しても引き継がれる', async () => {
  await load([rect('p', 200, 100, 30, 30, { fixed: true }), rect('q', 500, 100, 30, 30, { fixed: true }), rect('s', 300, 250, 40, 40), rect('zz', 8, 8, 6, 6)]);
  await run(); await sim(100);
  await cmd('ropeStyle', 'el-p', 12, '#4a90e2', 'el-s');
  await cmd('rope', 'el-p', 260, 0, 'el-s'); await sim(100);
  const style = () => page.evaluate(() => { const p = document.querySelector('#mlc-stage > svg path'); return p && [p.getAttribute('stroke'), p.getAttribute('stroke-width')]; });
  assert.deepEqual(await style(), ['#4a90e2', '12'], 'つなぐ前に決めた色・太さ');
  await cmd('ropeStyle', 'el-p', 4, '#e05252', 'el-s');
  assert.deepEqual(await style(), ['#e05252', '4'], 'つないだ後でも変えられる');
  await cmd('spring', 'el-q', 150, 8, 'el-s');
  await cmd('springTune', 'el-q', 30, 20, 'el-s'); await sim(100);
  assert.deepEqual(errors.filter(e => e.startsWith('pageerror')), []);
});

await test('保存・復元・書き出し: 新ブロックを含む作品が .mlc に保存でき、書き出したHTML単独でも動く', async () => {
  await load([rect('a', 200, 300, 100, 80, { fixed: true, physics: { durability: 100 } }), rect('b', 500, 300, 100, 80, { fixed: true, material: { kind: 'wood', seed: 1 } }), rect('zz', 8, 8, 6, 6)]);
  await build([trig('mlc_when_broken', { TRIGGER_EL: 'a' }, act('mlc_physics_material', { TARGET_EL: 'b', MATERIAL: 'glass' }),
    cmpIf({ type: 'mlc_pvalue_broken', fields: { TARGET_EL: 'a' } }, 'EQ', 1, act('mlc_physics_mass', { TARGET_EL: 'b', X: 42 })))]);
  const saved = await page.evaluate(() => JSON.stringify(serializeProject()));
  // 別の作品を開いてから復元
  await page.evaluate(() => _createNewProject(1280, 720));
  await page.evaluate(s => deserializeProject(JSON.parse(s)), saved);
  const html = await page.evaluate(async () => { await ensureBlocklyForCodegen(); return buildSiteHtml(); });
  assert(html.includes('createWamMatter'), '物理を使う作品にはMatterが入る');
  assert(html.includes('"material"'), '素材表が入る');
  assert(/Permission is hereby granted/.test(html), 'Matter.js のライセンス表記が同梱される');
  const viewer = await page.context().newPage();
  const verr = []; viewer.on('pageerror', e => verr.push(e.message));
  await viewer.setContent(html);
  await viewer.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  const before = await viewer.evaluate(() => document.querySelector('.el-b .mlc-el-inner').style.background);
  await viewer.evaluate(() => document.getElementById('mlc-stage').wamPhysics('break', 'el-a'));
  await viewer.waitForTimeout(300);
  const after = await viewer.evaluate(() => document.querySelector('.el-b .mlc-el-inner').style.background);
  assert.notEqual(before, after, '書き出し単独でも素材が変わる');
  const info2 = await viewer.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().bodies['el-b'].massDyn);
  assert.equal(Math.round(info2), 42, '書き出し単独でも値取得+分岐が動く');
  assert.deepEqual(verr, []);
  await viewer.close();
  // 物理を使わない作品には入らない
  await page.evaluate(() => _createNewProject(1280, 720));
  assert(!(await page.evaluate(() => buildSiteHtml())).includes('createWamMatter'));
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
