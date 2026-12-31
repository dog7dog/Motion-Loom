// 「くり返す」系ブロックが終わらない条件でもページを固めないことの確認。
//   node loop-freeze.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import assert from 'node:assert/strict';
const engine = process.argv[2] || 'chromium';
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(20000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false, error: e.message.split('\n')[0] }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const ph = o => ({ mode: 'dynamic', bounce: .3, friction: .5, density: .3, ...o });
const common = { layerId: 'layer-1', rot: 0, opa: 100, fill: true, sw: 2, color: '#8ab4f8', engine: 'canvas2d' };
async function setup(blocks) {
  await page.evaluate(({ common, ph }) => {
    const mk = (o) => ({ ...common, ...o });
    shapes.length = 0;
    shapes.push(mk({ type: 'circle', id: 'c1', name: '円', cx: 200, cy: 100, rx: 30, ry: 30, physics: ph }));
    shapes.push(mk({ type: 'rect', id: 'floor', name: '床', x: 0, y: 450, w: 880, h: 30, physics: { mode: 'fixed' } }));
    shapes.push(mk({ type: 'rect', id: 'g1', name: 'a', x: 600, y: 100, w: 40, h: 40, groupId: 'grpX', physics: ph }));
    shapes.push(mk({ type: 'rect', id: 'g2', name: 'b', x: 650, y: 100, w: 40, h: 40, groupId: 'grpX', physics: ph }));
    syncAll();
  }, { common, ph: ph() });
  await openCoding(page);
  await page.evaluate(b => { mlcBlocklyWorkspace.clear(); Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: b } }, mlcBlocklyWorkspace); regenerateInteractionsFromBlockly(); }, blocks);
}
// スクショと同じ: ページが表示されたとき → 円.X = グループ.X になるまで繰り返す → もしAキーなら速度を与える
const untilNeverEqual = [{ type: 'mlc_when_load', next: { block: {
  type: 'controls_whileUntil', fields: { MODE: 'UNTIL' },
  inputs: {
    BOOL: { block: { type: 'logic_compare', fields: { OP: 'EQ' }, inputs: {
      A: { block: { type: 'mlc_pvalue_x', fields: { TARGET_EL: 'c1' } } },
      B: { block: { type: 'mlc_pvalue_x', fields: { TARGET_EL: 'grp:grpX' } } } } } },
    DO: { block: { type: 'controls_if', inputs: {
      IF0: { block: { type: 'mlc_in_key_down', fields: { KEY: 'a' } } },
      DO0: { block: { type: 'mlc_physics_velocity', fields: { TARGET_EL: 'c1', X: 300, Y: 0 } } } } } } } } } }];

await test('終わらない「くり返す：終わる条件」でもページが固まらない', async () => {
  await setup(untilNeverEqual);
  const js = await page.evaluate(() => generateInteractionCode().js);
  assert.ok(/mlcLoopTick\(\)/.test(js), '見張りが生成コードに入っていない');
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  // 固まっていれば evaluate が返らない（またはとても遅い）
  const t0 = Date.now();
  for (let i = 0; i < 5; i++) await page.evaluate(() => 1);
  assert.ok(Date.now() - t0 < 2000, '応答が遅い: ' + (Date.now() - t0) + 'ms');
  // 物理も進んでいる
  const s0 = await page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().simSteps);
  await page.waitForTimeout(600);
  const s1 = await page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().simSteps);
  assert.ok(s1 > s0 + 10, '物理が進んでいない');
});
await test('ループの中でキーを押すと反応する（入力を読める）', async () => {
  await page.keyboard.down('a');
  await page.waitForTimeout(500);
  const vx = await page.evaluate(() => { const b = document.getElementById('mlc-stage').wamPhysicsInfo().bodies; return b['el-c1'].vx; });
  await page.keyboard.up('a');
  assert.ok(vx > 50, 'Aキーで速度が付かない vx=' + vx);
});
// 条件なしで命令をくり返す（キーを押さなくても毎周命令が走る）
const forever = (cmd) => [{ type: 'mlc_when_load', next: { block: { type: 'controls_whileUntil', fields: { MODE: 'UNTIL' },
  inputs: { BOOL: { block: { type: 'logic_boolean', fields: { BOOL: 'FALSE' } } }, DO: { block: cmd } } } } }];
const kick = (x = 0, y = 0) => ({ type: 'mlc_physics_kick', fields: { TARGET_EL: 'c1', X: x, Y: y } });
const spyQuery = () => page.evaluate(() => { if (window.__spy) { window.__q = 0; return; } window.__spy = true; window.__q = 0; const o = document.querySelector.bind(document); document.querySelector = s => { if (s === '#mlc-stage') window.__q++; return o(s); }; });
const toCanvas = async () => { await page.click('#tab-canvas'); await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo); };

await test('「くり返す（条件）」は1フレームに1周（命令が1フレームで何千回も走らない）', async () => {
  await setup(forever(kick()));
  await spyQuery();
  await toCanvas();
  await page.waitForTimeout(1000);
  const q = await page.evaluate(() => window.__q);
  // 1周で querySelector は数回。60fpsなら1秒に数百回まで（以前は数百万回）
  assert.ok(q > 20 && q < 1500, '1秒あたりの実行が多すぎる/少なすぎる: ' + q);
});
await test('別のタブへ移ると、動き続けていたループが実際に止まる（実行回数が増えなくなる）', async () => {
  await spyQuery();
  await page.click('#tab-coding');
  await page.waitForTimeout(300);
  const q0 = await page.evaluate(() => window.__q);
  await page.waitForTimeout(600);
  const q1 = await page.evaluate(() => window.__q);
  assert.equal(q1, q0, 'タブを離れても古いループが動いている: ' + q0 + '→' + q1);
});
await test('プレビューを連続で作り直しても、動いているループは1つだけ', async () => {
  await spyQuery();
  for (let i = 0; i < 4; i++) { await toCanvas(); await page.waitForTimeout(100); await page.click('#tab-coding'); await page.waitForTimeout(60); }
  await toCanvas();
  await page.evaluate(() => { window.__q = 0; });
  await page.waitForTimeout(1000);
  const q = await page.evaluate(() => window.__q);
  assert.ok(q < 1500, '古いループが重なって動いている: ' + q + '/秒');
});
await test('プレビューを何度作り直しても、古いループもリスナーも増えない', async () => {
  const count = () => page.evaluate(() => window.__listeners || 0);
  await page.evaluate(() => {
    window.__listeners = 0;
    const add = window.addEventListener.bind(window), rem = window.removeEventListener.bind(window);
    window.addEventListener = (t, f, o) => { window.__listeners++; return add(t, f, o); };
    window.removeEventListener = (t, f, o) => { window.__listeners--; return rem(t, f, o); };
  });
  for (let i = 0; i < 4; i++) { await page.click('#tab-canvas'); await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo); await page.waitForTimeout(150); await page.click('#tab-coding'); await page.waitForTimeout(100); }
  const afterLeave = await count();
  // 毎回追加と解除が釣り合っていれば、離れた状態で残るのはブラウザ側のものだけ（回を重ねても増えない）
  for (let i = 0; i < 3; i++) { await page.click('#tab-canvas'); await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo); await page.waitForTimeout(150); await page.click('#tab-coding'); await page.waitForTimeout(100); }
  const after2 = await count();
  assert.ok(after2 <= afterLeave, 'リスナーが残り続けている: ' + afterLeave + '→' + after2);
});
await test('回数の決まったくり返しは、これまでどおり一瞬で終わる', async () => {
  await setup([{ type: 'mlc_when_load', next: { block: { type: 'controls_repeat_ext', inputs: {
    TIMES: { shadow: { type: 'math_number', fields: { NUM: 3000 } } },
    DO: { block: { type: 'mlc_physics_kick', fields: { TARGET_EL: 'c1', X: 0, Y: 0 } } } } } } }]);
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  const t0 = Date.now();
  await page.evaluate(() => 1);
  assert.ok(Date.now() - t0 < 1000);
});
await test('グループを指す物理の値（現在のX座標など）を読める', async () => {
  await setup(untilNeverEqual);
  const js = await page.evaluate(() => generateInteractionCode().js);
  assert.ok(js.includes('wamGet("x", "grp-grpX")'), 'グループのクラス名になっていない: ' + (js.match(/wamGet\("x"[^)]*\)/g) || []).join(' '));
  await toCanvas();
  const v = await page.evaluate(() => { const b = document.getElementById('mlc-stage').wamPhysicsInfo().bodies; return { grp: b['grp-grpX'] && b['grp-grpX'].x }; });
  assert.ok(v.grp > 100, 'グループが物体になっていない: ' + JSON.stringify(v));
});
await test('物理演算の対象が無い・物理が動いていないときは、警告が出る（黙って何も起きない、をやめる）', async () => {
  const warns = []; page.on('console', m => { if (m.type() === 'warning') warns.push(m.text()); });
  await setup([{ type: 'mlc_when_load', next: { block: { type: 'mlc_physics_kick', fields: { TARGET_EL: 'c1', X: 0, Y: 0 } } } }]);
  await page.evaluate(() => { shapes.find(s => s.id === 'c1').physics = { mode: 'dynamic' }; });
  await page.click('#tab-canvas');
  await page.waitForTimeout(500);
  // 床だけ消して対象を無くす（物理演算は動いているが、対象が見つからない状態）
  await page.click('#tab-coding');
  await page.evaluate(() => { shapes.find(s => s.id === 'c1').physics = { mode: 'fixed' }; shapes.forEach(s => { if (s.id !== 'c1') delete s.physics; }); delete shapes.find(s => s.id === 'c1').physics; syncAll(); });
  await page.click('#tab-canvas');
  await page.waitForTimeout(700);
  assert.ok(warns.some(w => /Motion Loom.*物理演算/.test(w)), '警告が出ていない: ' + JSON.stringify(warns));
  const st = await page.evaluate(() => document.getElementById('status-text')?.textContent || document.body.innerText.match(/⚠[^\n]*/)?.[0] || '');
  console.log('     (警告: ' + (warns.find(w => /Motion Loom/.test(w)) || '').slice(0, 70) + ')');
});
await test('キーを押した瞬間にだけ命令が走る（押しっぱなしで増え続けない）', async () => {
  await setup([{ type: 'mlc_when_load', next: { block: { type: 'controls_whileUntil', fields: { MODE: 'UNTIL' }, inputs: {
    BOOL: { block: { type: 'logic_boolean', fields: { BOOL: 'FALSE' } } },
    DO: { block: { type: 'controls_if', inputs: { IF0: { block: { type: 'mlc_in_key_hit', fields: { KEY: 'a' } } }, DO0: { block: kick(100, 0) } } } } } } } }]);
  await toCanvas();
  await page.waitForTimeout(300);
  await page.keyboard.down('a');
  await page.waitForTimeout(800);
  const vx = await page.evaluate(() => document.getElementById('mlc-stage').wamPhysicsInfo().bodies['el-c1'].vx);
  await page.keyboard.up('a');
  assert.ok(vx > 40 && vx < 160, '1回分(約100)のはず: vx=' + vx);
});
await test('async の中で起きたエラーが、ステータスとコンソールに出る', async () => {
  await page.evaluate(() => { window.__msg = ''; const o = setStatus; window.__setStatus = o; setStatus = m => { window.__msg = m; return o(m); }; });
  await toCanvas();
  await page.evaluate(() => { Promise.reject(new Error('boom-test')); });
  await page.waitForTimeout(300);
  assert.match(await page.evaluate(() => window.__msg), /boom-test/);
  await page.evaluate(() => { setStatus = window.__setStatus; });
});
await test('時間のブロック「次のフレームまで待つ」が使える', async () => {
  await setup(forever({ type: 'mlc_wait_frame' }));
  const js = await page.evaluate(() => generateInteractionCode().js);
  assert.ok(/await mlcLoopYield\(\);/.test(js));
});
await test('書き出したHTMLにも見張りが入る', async () => {
  const html = await page.evaluate(() => (typeof buildSiteParts === 'function' ? JSON.stringify(buildSiteParts()) : ''));
  for (const w of ['mlcLoopYield', 'mlcLoopStep', 'mlcKeyHit', 'mlcWarn', 'mlcFail']) assert.ok(html.includes(w), 'export に ' + w + ' が無い');
});
await test('コンソールにエラーが出ていない', async () => {
  assert.deepEqual(errors.filter(e => !/Failed to load resource|net::ERR|favicon|boom-test|実行中のエラー（非同期）/.test(e)), []);
});
await browser.close();
const ok = results.filter(r => r.ok).length;
console.log(`\n${ok}/${results.length} 合格`);
process.exit(ok === results.length ? 0 : 1);
