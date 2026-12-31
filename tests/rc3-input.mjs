// RC3: 動き方ブロックと入力（真偽）ブロックの回帰テスト。
//   node rc3-input.mjs [engine]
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





const ifb = (cond, ...then) => { let next; for (const s of then.reverse()) next = { ...s, ...(next ? { next: { block: next } } : {}) };
  return { type: 'controls_if', inputs: { IF0: { block: cond }, DO0: { block: next } } }; };
const mass = id => page.evaluate(i => document.getElementById('mlc-stage').wamPhysicsInfo().bodies['el-' + i].massDyn, id);
const clickEl = id => page.evaluate(i => document.querySelector('.el-' + i).click(), id);
const cmd2 = (...a) => page.evaluate(a => document.getElementById('mlc-stage').wamPhysics(...a), a);
const floorScene = () => [rect('fl', 0, 480, 880, 30, { fixed: true }), rect('a', 300, 380, 80, 80, {}), rect('zz', 800, 8, 6, 6, { fixed: true })];

await test('動き方ブロック: 定義とツールボックス（物理演算）・入力カテゴリがある', async () => {
  await load(floorScene());
  const r = await page.evaluate(() => { const j = JSON.stringify(mlcToolboxJson()); return { lock: j.includes('mlc_physics_lock'), cat: j.includes('"入力"'), n: Object.keys(MLC_INPUT_BLOCKS).length, defined: Object.keys(MLC_INPUT_BLOCKS).every(t => !!Blockly.Blocks[t]) && !!Blockly.Blocks.mlc_physics_lock }; });
  assert.deepEqual(r, { lock: true, cat: true, n: 7, defined: true }); // 7 = 6 + 「キーが押された瞬間」
});
await test('動き方: 左右にだけ／上下にだけ／回転しない／その場で回るだけ／自由に戻す', async () => {
  await load(floorScene()); await run(); await sim(1500);
  const b0 = await body('a');
  // 左右のみ: 縦には動かない（上へ蹴っても高さは変わらない）
  await cmd2('lock', 'el-a', 'h'); await cmd2('velocity', 'el-a', 300, -800); await sim(800);
  let b = await body('a'); assert(Math.abs(b.y - b0.y) < 1.5, '縦は動かない ' + (b.y - b0.y).toFixed(1)); assert(b.x > b0.x + 15, '横には動く '+(b.x-b0.x).toFixed(0)); assert(Math.abs(b.angle) < .01, '回らない');
  // 上下のみ
  await cmd2('lock', 'el-a', 'v'); const x1 = (await body('a')).x; await cmd2('velocity', 'el-a', 400, -600); await sim(800);
  b = await body('a'); assert(Math.abs(b.x - x1) < 1.5, '横は動かない ' + (b.x - x1).toFixed(1)); assert(Math.abs(b.y - b0.y) > 30, '縦には動く');
  // 自由に戻す → 動ける
  await cmd2('lock', 'el-a', 'free'); await sim(2500); const x2 = (await body('a')).x; await cmd2('velocity', 'el-a', 300, 0); await sim(500);
  assert((await body('a')).x > x2 + 30, '自由に戻ると横に動く');
  // 回転しない
  await cmd2('lock', 'el-a', 'norot'); await cmd2('spin', 'el-a', 400); await sim(600);
  assert(Math.abs((await body('a')).angle) < .02, '回転しない: ' + (await body('a')).angle.toFixed(3));
  // その場で回るだけ
  await cmd2('lock', 'el-a', 'free'); await cmd2('velocity', 'el-a', 0, -700); await sim(250); // 床から浮かせてから（床の上では回れない）
  await cmd2('lock', 'el-a', 'pin'); const p0 = await body('a'); await cmd2('velocity', 'el-a', 500, -500); await cmd2('spin', 'el-a', 200); await sim(600);
  b = await body('a'); assert(Math.hypot(b.x - p0.x, b.y - p0.y) < 1.5, '位置は動かない'); assert(Math.abs(b.angle) > .3, '回転はする ' + b.angle.toFixed(2));
  // 自由に戻すと回転できる
  await cmd2('lock', 'el-a', 'free'); await cmd2('spin', 'el-a', 300); await sim(300);
  assert(Math.abs((await body('a')).spin) > 1, '回転が戻る');
});
await test('動き方ブロック: ブロックから使え、「初期状態に戻す」で自由に戻る', async () => {
  await load(floorScene());
  await build([trig('mlc_when_click', { TRIGGER_EL: 'zz' }, act('mlc_physics_lock', { TARGET_EL: 'a', MODE: 'h' }))]);
  await run(); await sim(1200); const y0 = (await body('a')).y;
  await clickEl('zz'); await sim(100);
  await cmd2('velocity', 'el-a', 0, -800); await sim(600);
  assert(Math.abs((await body('a')).y - y0) < 1.5, 'ブロックで左右のみになる');
  await cmd2('reset', 'el-a'); await sim(100); await cmd2('velocity', 'el-a', 0, -800); await sim(300);
  assert((await body('a')).y < y0 - 20 || (await body('a')).vy < -100, '初期状態に戻すと自由に戻る');
});
await test('真偽ブロック: キーが押されている／マウスが押されている／ポインターが上にある／触れている', async () => {
  await load([rect('go', 600, 400, 60, 60, { fixed: true }), rect('p', 100, 100, 120, 120, { fixed: true }), rect('q', 150, 150, 120, 120, { fixed: true }), rect('r', 600, 100, 80, 80, { fixed: true }),
    rect('t', 300, 400, 50, 50, { fixed: true })]);
  const mk = (cond, x) => ifb(cond, act('mlc_physics_mass', { TARGET_EL: 't', X: x }));
  await build([trig('mlc_when_click', { TRIGGER_EL: 'go' },
    mk({ type: 'mlc_in_key_down', fields: { KEY: 'a' } }, 71),
    mk({ type: 'mlc_in_mouse_down' }, 72),
    mk({ type: 'mlc_in_pointer_over', fields: { TARGET_EL: 'r' } }, 73),
    mk({ type: 'mlc_in_touching', fields: { TARGET_EL: 'p', OTHER_EL: 'q' } }, 74))]);
  await page.click('#tab-canvas'); await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo); await page.waitForTimeout(700);
  const m = async () => Math.round(await mass('t'));
  const reset = async () => { await cmd2('mass', 'el-t', 1); };
  // 触れている(p,q は重なっている)だけが「はい」
  await page.mouse.move(5, 5); await clickEl('go'); await page.waitForTimeout(100);
  assert.equal(await m(), 74, '最後に動いたのは「触れている」');
  // キー
  await reset(); await page.keyboard.down('a'); await clickEl('go'); await page.keyboard.up('a'); await page.waitForTimeout(100);
  const withKey = await m();
  assert.equal(withKey, 74); // 最後のブロックが上書きするので、キー単独は下の検証で見る
  await reset(); await cmd2('mass', 'el-t', 1);
  // 単独で確かめる: 条件ごとにワークスペースを作り直す
  const one = async (cond, setup, teardown) => {
    await load([rect('go', 600, 400, 60, 60, { fixed: true }), rect('r', 600, 100, 80, 80, { fixed: true }), rect('p', 100, 100, 120, 120, { fixed: true }), rect('q', 600, 300, 50, 50, { fixed: true }), rect('t', 300, 400, 50, 50, { fixed: true })]);
    await build([trig('mlc_when_click', { TRIGGER_EL: 'go' }, mk(cond, 71))]);
    await page.click('#tab-canvas'); await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo); await page.waitForTimeout(700);
    await clickEl('go'); await page.waitForTimeout(100); const off = await m();
    await setup(); await clickEl('go'); await page.waitForTimeout(100); const on = await m(); await teardown();
    return [off, on];
  };
  let [off, on] = await one({ type: 'mlc_in_key_down', fields: { KEY: 'a' } }, () => page.keyboard.down('a'), () => page.keyboard.up('a'));
  assert.notEqual(off, 71, 'キーを押していない'); assert.equal(on, 71, 'キーを押している');
  [off, on] = await one({ type: 'mlc_in_mouse_down' }, () => page.mouse.down(), () => page.mouse.up());
  assert.notEqual(off, 71, 'マウスを押していない'); assert.equal(on, 71, 'マウスを押している');
  [off, on] = await one({ type: 'mlc_in_pointer_over', fields: { TARGET_EL: 'r' } }, async () => { const bx = await page.locator('.el-r').boundingBox(); await page.mouse.move(bx.x + 40, bx.y + 40); }, async () => {});
  assert.notEqual(off, 71, 'ポインターは上にない'); assert.equal(on, 71, 'ポインターが上にある');
  [off, on] = await one({ type: 'mlc_in_touching', fields: { TARGET_EL: 'r', OTHER_EL: 'q' } }, () => page.evaluate(() => { document.querySelector('.el-q').style.marginTop = '-150px'; }), async () => {});
  assert.notEqual(off, 71, '離れている'); assert.equal(on, 71, '重なっている');
});
await test('入力の値ブロック: マウスのX座標・Y座標が比較に使える／書き出しHTMLでも動く', async () => {
  await load([rect('go', 600, 400, 60, 60, { fixed: true }), rect('t', 300, 400, 50, 50, { fixed: true })]);
  await build([trig('mlc_when_click', { TRIGGER_EL: 'go' }, ifb({ type: 'logic_compare', fields: { OP: 'GT' }, inputs: { A: { block: { type: 'mlc_in_mouse_x' } }, B: { block: { type: 'math_number', fields: { NUM: 500 } } } } },
    act('mlc_physics_mass', { TARGET_EL: 't', X: 75 })))]);
  const html = await page.evaluate(async () => { await ensureBlocklyForCodegen(); return buildSiteHtml(); });
  const v = await page.context().newPage(); const ve = []; v.on('pageerror', e => ve.push(e.message));
  await v.setContent(html); await v.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo); await v.waitForTimeout(300);
  const mm = () => v.evaluate(() => Math.round(document.getElementById('mlc-stage').wamPhysicsInfo().bodies['el-t'].massDyn));
  await v.mouse.move(100, 100); await v.evaluate(() => document.querySelector('.el-go').click()); await v.waitForTimeout(100);
  assert.notEqual(await mm(), 75, '左のときは動かない');
  const st = await v.locator('#mlc-stage').boundingBox(); await v.mouse.move(st.x + 800, st.y + 100); await v.evaluate(() => document.querySelector('.el-go').click()); await v.waitForTimeout(100);
  assert.equal(await mm(), 75, '右(X>500)のときは動く');
  assert.deepEqual(ve, []); await v.close();
});

await test('固定中の図形を「つかんだとき」で解除してそのまま掴める', async () => {
  await load([rect('g', 300, 100, 80, 80, { fixed: true }), rect('floor', 0, 480, 880, 40, { fixed: true })]);
  await build([trig('mlc_when_grabbed', { TRIGGER_EL: 'g' }, act('mlc_physics_release', { TARGET_EL: 'g' })),
    trig('mlc_when_load', {}, act('mlc_physics_drag', { TARGET_EL: 'g' }))]);
  await run();
  assert.equal((await body('g')).fixed, true);
  const b = await page.locator('.el-g').boundingBox();
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.waitForTimeout(150);
  assert.equal((await body('g')).fixed, false, '掴んだら固定が外れる');
  await page.mouse.move(cx + 120, cy + 20, { steps: 8 }); await page.waitForTimeout(200);
  assert.ok((await body('g')).x > 340, '掴んだまま動く');
  await page.mouse.up();
});
const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
