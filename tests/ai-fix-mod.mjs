// AIの「エラーを自動で直す」と「MODを隔離・最小権限で入れる」の確認。
//   node ai-fix-mod.mjs [engine]
//   ネットワークのAIは使わず、OpenAI互換のエンドポイントを模擬サーバーに差し替えて試す。
import { openApp } from './lib.mjs';
import assert from 'node:assert/strict';

const engine = process.argv[2] || 'chromium';
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(20000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false, error: e.message.split('\n')[0] }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const analyze = code => page.evaluate(c => aiAnalyzeMod(c), code);

const SB_OK = `const api = window.AnimationApp;
api.registerMod({ id: 'sbok', name: 'sbok', version: '1.0.0' });
api.on('selectionChange', async () => { const s = await api.getSelected(); api.toast('ti-check', 'sel'); });`;

// ── 解析 ──
await test('解析: 隔離できるコードは、使うAPIの最小の権限だけが出る', async () => {
  const r = await analyze(SB_OK);
  assert.ok(r.sandboxable, JSON.stringify(r));
  assert.deepEqual(r.perms, ['events', 'shapes.read']);
  const r2 = await analyze(`const api = window.AnimationApp; api.physics.on('collision', async e => { await api.physics.setVelocity('a', {x:0,y:-5}); }); api.toast('i','x');`);
  assert.ok(r2.sandboxable, JSON.stringify(r2));
  assert.deepEqual(r2.perms, ['events', 'physics']);
  const r3 = await analyze(`const api = window.AnimationApp; (async()=>{ await api.addShape({type:'rect'}); await api.data.set('m','k',1); })();`);
  assert.deepEqual(r3.perms, ['data', 'shapes.write']);
  const r4 = await analyze(`const A = window.AnimationApp; A.toast('i','x'); A.setStatus('y');`);
  assert.ok(r4.sandboxable && r4.perms.length === 0, JSON.stringify(r4));
});
await test('解析: 画面・通信・ctx・隔離で使えないAPIは「隔離できない」', async () => {
  const cases = {
    'registerUI': `const api = window.AnimationApp; api.registerUI({ id:'x' });`,
    'document': `const api = window.AnimationApp; document.body.style.background='red';`,
    'fetch': `const api = window.AnimationApp; fetch('https://example.com');`,
    'ctx': `ctx.fillRect(0,0,10,10); const api = window.AnimationApp; api.registerMod({id:'a'});`,
    'blocks': `const api = window.AnimationApp; api.registerActionBlock('x', {});`,
    'localStorage': `const api = window.AnimationApp; localStorage.setItem('a','b');`,
    '分割代入': `const api = window.AnimationApp; const { addShape } = api;`,
    '動的': `const api = window.AnimationApp; api['add'+'Shape']({});`
  };
  for (const [k, code] of Object.entries(cases)) {
    const r = await analyze(code);
    assert.ok(!r.sandboxable && r.reasons.length, k + ' が隔離できると判定された: ' + JSON.stringify(r));
  }
});
await test('解析: 文字列やコメントの中の document / fetch は無視する', async () => {
  const r = await analyze(`const api = window.AnimationApp;\n// document を使わない\napi.toast('i', 'fetch と document');`);
  assert.ok(r.sandboxable, JSON.stringify(r));
});
await test('解析: await の付け忘れの疑いを見つける（付けていれば出ない）', async () => {
  const bad = await analyze(`const api = window.AnimationApp; const sel = api.getSelected(); api.getSelected().x;`);
  assert.ok(bad.awaitWarnings.length >= 1, JSON.stringify(bad));
  const good = await analyze(`const api = window.AnimationApp; (async()=>{ const sel = await api.getSelected(); const q = (await api.scene.find({})).length; })();`);
  assert.deepEqual(good.awaitWarnings, [], JSON.stringify(good));
});
await test('構文チェック: エラーは見つかり、トップレベル await と const api は許す', async () => {
  const r = await page.evaluate(() => ({ bad: aiSyntaxError('const = ;'), ok: aiSyntaxError('const a = await Promise.resolve(1); ctx.fillRect(0,0,a,a);'), mod: aiSyntaxError('const api = window.AnimationApp; api.toast("i","x");') }));
  assert.ok(r.bad && r.ok === null && r.mod === null, JSON.stringify(r));
});

// ── 隔離して入れる（実際に動かす） ──
const dlg = async (label) => {
  await page.waitForSelector('.mlc-modal-overlay');
  const btn = page.locator('.mlc-modal-overlay .mlc-btn', { hasText: label });
  await btn.first().click();
};
const startInstall = (code) => page.evaluate(c => { window.__inst = aiInstallAsMod(c); }, code);
await page.evaluate(async () => { await AIClient.saveKey('openai', 'sk-test-0000', ''); aiBuildPanel(); aiTogglePanel(true); await aiRefreshProviders(); });

await test('隔離して入れる: サンドボックス・最小権限で入り、図形を足すMODが本当に動く', async () => {
  const code = `const api = window.AnimationApp;
api.registerMod({ id: 'ai_sb1', name: 'ai_sb1', version: '1.0.0' });
(async () => { await api.addShape({ type: 'rect', x: 10, y: 10, w: 50, h: 50, color: '#ff0000', sw: 2, fill: true, opa: 100, name: 'sbshape' }); })();`;
  const n0 = await page.evaluate(() => shapes.length);
  await startInstall(code);
  await page.waitForSelector('.mlc-modal-overlay input');
  await page.click('.mlc-modal-overlay .mlc-btn.primary');   // ID（ai_sb1 の推測のまま）
  await page.waitForFunction(() => /隔離して入れます/.test(document.querySelector('.mlc-modal-overlay')?.textContent || ''));
  const text = await page.evaluate(() => document.querySelector('.mlc-modal-overlay').textContent);
  assert.match(text, /図形・レイヤーを作る/);
  assert.ok(!/コーディングブロック|外部ライブラリ/.test(text), '余計な権限が出ている');
  await dlg('隔離して入れる');
  await page.evaluate(() => window.__inst);
  const m = await page.evaluate(() => { const z = LoadedZipMods.find(x => x.id === 'ai_sb1'); return { iso: z.isolation, perms: z.permissions, running: mlcModSandbox.isRunning('ai_sb1') }; });
  assert.equal(m.iso, 'sandbox'); assert.deepEqual(m.perms, ['shapes.write']); assert.ok(m.running);
  await page.waitForFunction(n => shapes.length === n + 1, n0);
  assert.ok(await page.evaluate(() => shapes.some(s => s.name === 'sbshape')));
});
await test('隔離MOD: 宣言していない権限の操作は止まる（本体の検査）', async () => {
  const code = `const api = window.AnimationApp;
api.registerMod({ id: 'ai_sb2', name: 'ai_sb2', version: '1.0.0' });
(async () => { await api.addShape({ type: 'rect', x: 1, y: 1, w: 5, h: 5, name: 'forbidden' }); })();`;
  const n0 = await page.evaluate(() => shapes.length);
  // 権限なし（空）で入れる = 解析を通さず直接 installMod
  await page.evaluate(c => AIClient.installMod({ mod_id: 'ai_sb2', main_js: c, isolation: 'sandbox', permissions: [], overwrite: true }), code);
  await page.waitForTimeout(1200);
  const r = await page.evaluate(() => ({ n: shapes.length, logs: AnimationApp.getModLogs('ai_sb2').filter(l => l.level === 'error').map(l => l.msg) }));
  assert.equal(r.n, n0, '権限が無いのに図形が増えた');
  assert.ok(r.logs.some(l => /shapes\.write/.test(l)), JSON.stringify(r.logs));
});
await test('隔離MOD: 本体の画面（document）には触れない', async () => {
  const code = `const api = window.AnimationApp;
api.registerMod({ id: 'ai_sb3', name: 'ai_sb3', version: '1.0.0' });
try { document.title = 'HACKED'; } catch (e) { api.setStatus('blocked:' + e.name); }`;
  await page.evaluate(c => AIClient.installMod({ mod_id: 'ai_sb3', main_js: c, isolation: 'sandbox', permissions: [], overwrite: true }), code);
  await page.waitForTimeout(1000);
  assert.notEqual(await page.title(), 'HACKED');
});
await test('入れた直後のエラーを集め、「AIに直してもらう」ボタンが出る', async () => {
  const code = `const api = window.AnimationApp;
api.registerMod({ id: 'ai_sb4', name: 'ai_sb4', version: '1.0.0' });
(async () => { throw new Error('boom-mod'); })();`;
  await startInstall(code);
  await page.waitForSelector('.mlc-modal-overlay input');
  await page.click('.mlc-modal-overlay .mlc-btn.primary');
  await dlg('隔離して入れる');
  await page.evaluate(() => window.__inst);
  await page.waitForSelector('#ai-log .ai-fix-offer');
  const t = await page.textContent('#ai-log .ai-fix-offer');
  assert.match(t, /boom-mod/);
  assert.match(t, /AIに直してもらう/);
});

// ── 隔離できないコード ──
let lastBodies = [];
const reply = content => page.route('https://api.openai.com/**', async route => {
  lastBodies.push(JSON.parse(route.request().postData()));
  const c = typeof content === 'function' ? content(lastBodies.length) : content;
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ choices: [{ message: { content: c } }] }) });
});
const setReply = async content => { await page.unroute('https://api.openai.com/**').catch(() => {}); lastBodies = []; await reply(content); };
const lastUser = () => { const ms = lastBodies[lastBodies.length - 1].messages; return ms[ms.length - 1].content; };

await test('隔離できないコード: 理由が出て、「AIに書き直してもらう」で理由つきの依頼が送られる', async () => {
  await setReply('隔離できる形に直しました。\n```javascript\nconst api = window.AnimationApp;\napi.registerMod({ id: "ai_fixed", name: "x", version: "1.0.0" });\n```');
  const code = `const api = window.AnimationApp;\napi.registerMod({ id: 'ai_ui1', name: 'x', version: '1.0.0' });\napi.registerUI({ id: 'ai_ui1_p' });`;
  await startInstall(code);
  await page.waitForSelector('.mlc-modal-overlay input');
  await page.click('.mlc-modal-overlay .mlc-btn.primary');
  await page.waitForFunction(() => /隔離して入れられません/.test(document.querySelector('.mlc-modal-overlay')?.textContent || ''));
  const t = await page.evaluate(() => document.querySelector('.mlc-modal-overlay').textContent);
  assert.match(t, /registerUI/);
  await dlg('AIに隔離できる形へ書き直してもらう');
  await page.evaluate(() => window.__inst);
  await page.waitForTimeout(800);
  assert.ok(lastBodies.length >= 1, '依頼が送られていない');
  assert.match(lastUser(), /隔離MODにできない理由.*registerUI/s);
});
await test('隔離できないコード: 「隔離せず入れる」は従来のMOD（全権限）として入る', async () => {
  const code = `const api = window.AnimationApp;\napi.registerMod({ id: 'ai_legacy1', name: 'x', version: '1.0.0' });\napi.registerUI({ id: 'ai_legacy1_p', label: 'x', render: () => '' });`;
  await startInstall(code);
  await page.waitForSelector('.mlc-modal-overlay input');
  await page.click('.mlc-modal-overlay .mlc-btn.primary');
  await dlg('隔離せず入れる');
  await page.evaluate(() => window.__inst);
  const m = await page.evaluate(() => { const z = LoadedZipMods.find(x => x.id === 'ai_legacy1'); return z && { iso: z.isolation || null, perms: z.permissions || null }; });
  assert.deepEqual(m, { iso: null, perms: null });
});

// ── 自動で直す ──
const BAD_SCENE = { motionLoomScene: 1, shapes: [{ ref: 'a', type: 'rect', x: 10, y: 10, w: 50, h: 50 }], blocks: [{ type: 'mlc_when_click', fields: { TRIGGER_EL: 'a' }, next: [{ type: 'mlc_nope' }] }] };
const GOOD_SCENE = { motionLoomScene: 1, shapes: [{ ref: 'a', type: 'rect', x: 10, y: 10, w: 50, h: 50 }], blocks: [{ type: 'mlc_when_click', fields: { TRIGGER_EL: 'a' }, next: [{ type: 'mlc_action_scale', fields: { TARGET_EL: 'a', TO: 2, DURATION: 0.5, EASING: 'linear' } }] }] };
const fence = o => '```json\n' + JSON.stringify(o) + '\n```';
const send = async text => { await page.evaluate(() => aiNewChat()); await page.fill('#ai-input', text); await page.click('#ai-send-btn'); };
const blocks = () => page.evaluate(() => document.querySelectorAll('#ai-log .ai-code-block').length);

await test('自動修正: エラーのある仕様を返されたら、自動でAIに直させ、直った版が出る', async () => {
  await page.evaluate(() => localStorage.removeItem('wamAiAutoFix'));
  await setReply(n => fence(n === 1 ? BAD_SCENE : GOOD_SCENE));
  await send('作って');
  await page.waitForFunction(() => document.querySelectorAll('#ai-log .ai-code-block').length >= 2);
  await page.waitForTimeout(300);
  assert.equal(lastBodies.length, 2, '送信回数: ' + lastBodies.length);
  assert.match(lastUser(), /直前の回答に、次の問題がありました/);
  assert.match(lastUser(), /mlc_nope/);
  const last = await page.evaluate(() => { const w = [...document.querySelectorAll('#ai-log .ai-code-block')].pop(); return { dis: w.querySelector('.ai-btn.accent').disabled, head: w.querySelector('.ai-code-head').textContent }; });
  assert.ok(!last.dis && /図形 1個/.test(last.head), JSON.stringify(last));
  assert.ok(await page.evaluate(() => /自動で直してもらいます/.test(document.getElementById('ai-log').textContent)));
});
await test('自動修正: 直らなくても最大2回まででやめ、手動のボタンが残る', async () => {
  await setReply(fence(BAD_SCENE));
  await send('作って');
  await page.waitForFunction(() => /自動で直せるのは/.test(document.getElementById('ai-log').textContent));
  assert.equal(lastBodies.length, 3, '送信回数: ' + lastBodies.length);
  assert.ok(await page.evaluate(() => !!document.querySelector('#ai-log .ai-fix-offer .ai-btn')));
});
await test('自動修正: JavaScriptの構文エラーも自動で直させる', async () => {
  await setReply(n => n === 1 ? '```javascript\nconst = ;\n```' : '```javascript\nctx.fillRect(0,0,10,10);\n```');
  await send('四角');
  await page.waitForFunction(() => document.querySelectorAll('#ai-log .ai-code-block').length >= 2);
  await page.waitForTimeout(300);
  assert.equal(lastBodies.length, 2);
  assert.match(lastUser(), /構文エラー/);
});
await test('自動修正: 設定で切ると、自動では送らず、手動ボタンで直せる', async () => {
  await page.evaluate(() => { document.getElementById('ai-autofix').click(); });
  assert.equal(await page.evaluate(() => localStorage.getItem('wamAiAutoFix')), '0');
  await setReply('```javascript\nconst = ;\n```');
  await send('四角');
  await page.waitForFunction(() => document.querySelectorAll('#ai-log .ai-code-block').length >= 1);
  await page.waitForTimeout(500);
  assert.equal(lastBodies.length, 1, '切っているのに自動で送られた');
  const t = await page.evaluate(() => document.querySelector('#ai-log .ai-code-block').textContent);
  assert.match(t, /構文エラー/);
  await setReply('```javascript\nctx.fillRect(0,0,10,10);\n```');
  await page.evaluate(() => [...document.querySelectorAll('#ai-log .ai-code-block .ai-btn')].find(b => /直してもらう/.test(b.textContent)).click());
  await page.waitForFunction(() => document.querySelectorAll('#ai-log .ai-code-block').length >= 2);
  assert.match(lastUser(), /JavaScriptの構文エラー/);
  await page.evaluate(() => { document.getElementById('ai-autofix').click(); });
  assert.equal(await page.evaluate(() => localStorage.getItem('wamAiAutoFix')), '1');
});
await test('正常な回答は自動修正を起こさない（送信は1回）', async () => {
  await setReply(fence(GOOD_SCENE));
  await send('作って');
  await page.waitForFunction(() => document.querySelectorAll('#ai-log .ai-code-block').length >= 1);
  await page.waitForTimeout(500);
  assert.equal(lastBodies.length, 1);
});

// ── 再読み込み後も隔離で動く ──
await test('再読み込みしても、隔離MODは隔離のまま権限どおりに動く', async () => {
  await page.reload();
  await page.waitForFunction(() => typeof mlcModSandbox !== 'undefined' && mlcModSandbox.isRunning('ai_sb1'), null, { timeout: 15000 });
  const m = await page.evaluate(() => { const z = LoadedZipMods.find(x => x.id === 'ai_sb1'); return { iso: z.isolation, perms: z.permissions, info: AnimationApp.getModInfo('ai_sb1') }; });
  assert.equal(m.iso, 'sandbox');
  assert.deepEqual(m.info.permissions, ['shapes.write']);
});
await test('コンソールに想定外のエラーが出ていない', async () => {
  const real = errors.filter(e => !/Failed to load resource|net::ERR|favicon|boom-mod|ai_sb|権限|ModPermission|shapes\.write|MOD /.test(e));
  assert.deepEqual(real, []);
});

await browser.close();
const ok = results.filter(r => r.ok).length;
console.log(`\n${ok}/${results.length} 合格`);
process.exit(ok === results.length ? 0 : 1);
