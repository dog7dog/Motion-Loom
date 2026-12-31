// AIが「作品そのもの」（図形・物理・素材・ブロック）を作れることの確認。
//   node ai-scene.mjs [engine]
//   ネットワークのAIは使わず、OpenAI互換のエンドポイントを模擬サーバーに差し替えて試す。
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

const GOOD = {
  motionLoomScene: 1,
  shapes: [
    { ref: 'ball', type: 'circle', name: 'ボール', cx: 300, cy: 80, rx: 30, ry: 30, color: '#e8505b', physics: { mode: 'dynamic', bounce: 80 }, material: { kind: 'rubber' } },
    { ref: 'floor', type: 'rect', name: '床', x: 100, y: 380, w: 600, h: 30, color: '#555555', physics: { mode: 'fixed' } },
    { ref: 'tri', type: 'triangle', cx: 500, cy: 100, r: 40, physics: { mode: 'dynamic' } },
    { ref: 'a', type: 'rect', x: 600, y: 50, w: 40, h: 40, physics: { mode: 'dynamic' } },
    { ref: 'b', type: 'circle', cx: 640, cy: 50, rx: 20, ry: 20, physics: { mode: 'dynamic' } },
    { ref: 'label', type: 'text', x: 20, y: 20, w: 200, h: 40, text: 'Hello', fontSize: 24 }
  ],
  groups: [{ ref: 'pair', members: ['a', 'b'] }],
  blocks: [
    { type: 'mlc_when_click', fields: { TRIGGER_EL: 'ball' }, next: [{ type: 'mlc_physics_kick', fields: { TARGET_EL: 'ball', X: 0, Y: -700 } }] },
    { type: 'mlc_when_click', fields: { TRIGGER_EL: 'label' }, next: [{ type: 'mlc_action_scale', fields: { TARGET_EL: 'label', TO: 2, DURATION: 0.5, EASING: 'linear' } }, { type: 'mlc_physics_explode', fields: { TARGET_EL: 'grp:pair', X: 200, Y: 500 } }] }
  ]
};
const clone = o => JSON.parse(JSON.stringify(o));
const validate = spec => page.evaluate(s => { const r = aiValidateScene(s); return { ok: r.ok, errors: r.errors, warnings: r.warnings, summary: r.summary }; }, spec);

await test('プロンプトに製品の説明・ブロック一覧・現在の作品が入る', async () => {
  const p = await page.evaluate(() => aiSystemPrompt());
  for (const w of ['Motion Loom', 'motionLoomScene', 'mlc_when_click', 'mlc_physics_kick', 'mlc_physics_material', 'rubber', '現在の作品', 'api.tabs.register', 'registerShapeType'])
    assert.ok(p.includes(w), w + ' が無い');
  assert.ok(!p.includes('2D/3Dアニメーションツール'), '古い説明が残っている');
  assert.ok(p.length < 24000, 'プロンプトが大きすぎる: ' + p.length);
  console.log('     (プロンプト ' + p.length + '文字)');
});
await test('ブロック一覧は全ブロックの項目名を持つ（MODのブロックは除く）', async () => {
  const r = await page.evaluate(() => { const c = aiBlockCatalog(); return { n: Object.keys(c).length, noFields: Object.entries(c).filter(([t, e]) => e.role === 'action' && !e.fields.length).map(([t]) => t), kick: c.mlc_physics_kick.fields.map(f => f.name) }; });
  assert.ok(r.n > 60, 'ブロックが少ない: ' + r.n);
  assert.deepEqual(r.kick, ['TARGET_EL', 'X', 'Y']);
});
await test('正しい仕様は検証を通る', async () => {
  const r = await validate(GOOD);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.match(r.summary.join(' '), /図形 6個.*物理演算あり 5個/);
});
await test('誤った仕様を弾く（種類・ref・素材・ブロック・物理なしの対象・範囲・URL）', async () => {
  const bad = (mut, re) => async () => {};
  const cases = [
    [s => { s.shapes[0].type = 'star'; }, /type が使えません/],
    [s => { s.shapes[1].ref = 'ball'; }, /重複/],
    [s => { s.shapes[0].material = { kind: 'unobtainium' }; }, /素材/],
    [s => { s.blocks[0].next[0].type = 'mlc_evil'; }, /存在しません/],
    [s => { s.blocks[0].next[0].fields.TARGET_EL = 'label'; }, /physics がありません/],
    [s => { s.blocks[0].next[0].fields.TARGET_EL = 'nobody'; }, /ありません/],
    [s => { s.blocks[1].next[0].fields.EASING = 'wobble9'; }, /使えない値/],
    [s => { s.blocks[0].type = 'mlc_action_scale'; }, /トリガー/],
    [s => { s.blocks.push({ type: 'mlc_open_url', fields: {} }); }, /トリガー/],
    [s => { s.groups[0].members = ['a']; }, /2つ以上/],
    [s => { s.shapes[0].physics.mode = 'flying'; }, /mode/],
    [s => { delete s.shapes; delete s.blocks; }, /追加するものがありません/],
    [s => { s.blocks[0].next[0].fields.Y = 'abc'; }, /数値/]
  ];
  for (const [mut, re] of cases) {
    const s = clone(GOOD); mut(s);
    const r = await validate(s);
    assert.ok(!r.ok && r.errors.some(e => re.test(e)), re + ' を期待: ' + JSON.stringify(r.errors));
  }
  const r2 = await validate(Object.assign(clone(GOOD), { blocks: [{ type: 'mlc_when_load', fields: {}, next: [{ type: 'mlc_open_url', fields: { URL: 'javascript:alert(1)' } }] }] }));
  assert.ok(!r2.ok && r2.errors.some(e => /http/.test(e)), 'javascript: のリンクを弾く: ' + JSON.stringify(r2.errors));
  const r3 = await page.evaluate(() => aiValidateScene(aiParseScene('{"motionLoomScene":1,"shapes":[')));
  assert.ok(!r3.ok);
});
await test('数値は範囲内に直され、注意として知らせる', async () => {
  const s = clone(GOOD); s.blocks[0].next[0].fields.Y = -999999;
  const r = await validate(s);
  assert.ok(r.ok && r.warnings.some(w => /範囲内/.test(w)), JSON.stringify(r));
});

let record;
await test('適用: 図形・グループ・物理・素材・ブロックが作品に入り、1回のUndoで図形が戻る', async () => {
  await openCoding(page);
  const before = await page.evaluate(() => shapes.length);
  const out = await page.evaluate(s => { const r = aiValidateScene(s); const o = aiApplyScene(r); return { ids: o.shapeIds, stacks: o.stacks }; }, GOOD);
  assert.equal(out.ids.length, 6);
  const st = await page.evaluate(() => ({
    n: shapes.length, ball: shapes.find(s => s.name === 'ボール'), grp: shapes.filter(s => s.groupId).length,
    gid: new Set(shapes.filter(s => s.groupId).map(s => s.groupId)).size,
    tops: mlcBlocklyWorkspace.getTopBlocks(false).map(b => b.type + ':' + b.getFieldValue('TRIGGER_EL'))
  }));
  assert.equal(st.n, before + 6);
  assert.equal(st.ball.physics.mode, 'dynamic');
  assert.equal(st.ball.physics.bounce, 0.8);
  assert.equal(st.ball.material.kind, 'rubber');
  assert.equal(st.grp, 2); assert.equal(st.gid, 1);
  assert.equal(st.tops.length, 2);
  assert.ok(st.tops.every(t => !t.endsWith(':null') && !t.endsWith(':')), st.tops.join(','));
  await page.waitForTimeout(500);
  const rules = await page.evaluate(() => ({ r: interactions.length, warn: document.getElementById('coding-warnings')?.textContent || '' }));
  assert.ok(rules.r >= 1, 'ルールが生成されていない');
  assert.ok(!/見つかりません|存在しません/.test(rules.warn), rules.warn);
  // ⌘Z で図形は1回で戻る
  await page.evaluate(() => undo());
  assert.equal(await page.evaluate(() => shapes.length), before);
  await page.evaluate(() => redo());
  assert.equal(await page.evaluate(() => shapes.length), before + 6);
});
await test('キャンバスで物理が動き、AIが作ったクリックのブロックが効く', async () => {
  await page.click('#tab-canvas');
  await page.waitForFunction(() => document.getElementById('mlc-stage')?.wamPhysicsInfo);
  const cls = await page.evaluate(() => 'el-' + safeCssIdent(shapes.find(s => s.name === 'ボール').id));
  const grp = await page.evaluate(() => 'grp-' + safeCssIdent(shapes.find(s => s.groupId).groupId));
  const y0 = await page.evaluate(c => document.getElementById('mlc-stage').wamPhysicsInfo().bodies[c].y, cls);
  await page.waitForTimeout(1500);
  const bodies = await page.evaluate(() => Object.keys(document.getElementById('mlc-stage').wamPhysicsInfo().bodies));
  assert.ok(bodies.includes(cls) && bodies.includes(grp), 'ボールとグループが物体になっていない: ' + bodies);
  const y1 = await page.evaluate(c => document.getElementById('mlc-stage').wamPhysicsInfo().bodies[c].y, cls);
  assert.ok(y1 > y0 + 50, '落ちていない: ' + y0 + '→' + y1);
  await page.waitForTimeout(1500);
  await page.locator('#mlc-stage .' + cls).click({ force: true });
  await page.waitForTimeout(150);
  const vy = await page.evaluate(c => document.getElementById('mlc-stage').wamPhysicsInfo().bodies[c].vy, cls);
  assert.ok(vy < -100, 'クリックで跳ね上がらない vy=' + vy);
});
await test('取り消し: 図形もブロックも適用前に戻る', async () => {
  await page.click('#tab-coding');
  const r = await page.evaluate(() => { const before = { n: shapes.length }; aiUndoScene(); return { n: shapes.length, blocks: mlcBlocklyWorkspace.getAllBlocks(false).length, before }; });
  assert.equal(r.n, r.before.n - 6);
  assert.equal(r.blocks, 0);
});

// ── チャットパネル経由（模擬サーバー） ──
let lastBody = null;
await page.route('https://api.openai.com/**', async route => {
  lastBody = JSON.parse(route.request().postData());
  const reply = '玉が落ちて跳ねる作品です。キャンバスで再生してください。\n```json\n' + JSON.stringify(GOOD) + '\n```';
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ message: { content: reply } }] }) });
});
await test('チャット: JSONの回答に「作品に追加」ボタンが出て、押すと追加され、元に戻せる', async () => {
  await page.evaluate(async () => { await AIClient.saveKey('openai', 'sk-test-0000', ''); aiBuildPanel(); aiTogglePanel(true); await aiRefreshProviders(); });
  await page.fill('#ai-input', 'ボールが跳ねて、クリックで飛ぶ作品を作って');
  await page.click('#ai-send-btn');
  await page.waitForSelector('#ai-log .ai-code-block');
  const sys = lastBody.messages[0].content;
  assert.ok(sys.includes('mlc_when_click') && sys.includes('現在の作品'));
  const head = await page.textContent('#ai-log .ai-code-head');
  assert.match(head, /作品の仕様.*図形 6個/);
  const n0 = await page.evaluate(() => shapes.length);
  await page.click('#ai-log .ai-code-btns .ai-btn.accent');
  await page.waitForSelector('.mlc-modal-overlay');
  await page.click('.mlc-modal-overlay .mlc-btn.primary');
  await page.waitForFunction(n => shapes.length === n + 6, n0);
  await page.waitForFunction(() => [...document.querySelectorAll('#ai-log .ai-code-btns .ai-btn')].some(b => /元に戻す/.test(b.textContent) && b.style.display !== 'none'));
  await page.evaluate(() => [...document.querySelectorAll('#ai-log .ai-code-btns .ai-btn')].find(b => /元に戻す/.test(b.textContent)).click());
  await page.waitForFunction(n => shapes.length === n, n0);
});
await test('チャット: エラーのある仕様は適用ボタンが無効で、直してもらうボタンがある', async () => {
  const bad = clone(GOOD); bad.blocks[0].next[0].type = 'mlc_nope';
  await page.evaluate(() => localStorage.setItem('wamAiAutoFix', '0'));   // 自動修正は ai-fix-mod.mjs で確認する
  await page.unroute('https://api.openai.com/**');
  await page.route('https://api.openai.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ message: { content: '```json\n' + JSON.stringify(bad) + '\n```' } }] }) }));
  await page.fill('#ai-input', 'もう一度');
  await page.click('#ai-send-btn');
  await page.waitForFunction(() => document.querySelectorAll('#ai-log .ai-code-block').length >= 2);
  const info = await page.evaluate(() => { const w = [...document.querySelectorAll('#ai-log .ai-code-block')].pop(); return { dis: w.querySelector('.ai-btn.accent').disabled, fix: [...w.querySelectorAll('.ai-btn')].some(b => /直してもらう/.test(b.textContent)), txt: w.textContent }; });
  assert.ok(info.dis && info.fix && /存在しません/.test(info.txt), JSON.stringify(info).slice(0, 200));
});
await test('通常のコード回答は従来どおりのボタン（プレビュー/適用）', async () => {
  await page.unroute('https://api.openai.com/**');
  await page.route('https://api.openai.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ message: { content: '```javascript\nctx.fillRect(0,0,10,10);\n```' } }] }) }));
  await page.fill('#ai-input', '四角');
  await page.click('#ai-send-btn');
  await page.waitForFunction(() => document.querySelectorAll('#ai-log .ai-code-block').length >= 3);
  const t = await page.evaluate(() => [...document.querySelectorAll('#ai-log .ai-code-block')].pop().textContent);
  assert.ok(/プレビュー/.test(t) && /適用/.test(t));
});
await test('コンソールにエラーが出ていない', async () => {
  const real = errors.filter(e => !/Failed to load resource|net::ERR|favicon/.test(e));
  assert.deepEqual(real, []);
});

await browser.close();
const ok = results.filter(r => r.ok).length;
console.log(`\n${ok}/${results.length} 合格`);
process.exit(ok === results.length ? 0 : 1);
