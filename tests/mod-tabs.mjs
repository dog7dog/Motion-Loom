// MOD API: タブ（AnimationApp.tabs）の回帰テスト。
//   node mod-tabs.mjs [engine]
import { openApp } from './lib.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const engine = process.argv[2] || 'chromium';
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const P = (fn, arg) => page.evaluate(fn, arg);
await P(() => {
  window.__mk = (id, perms) => { mlcModGuard.register({ id, permissions: perms }); return mlcModGuard.scopedApi(id); };
  window.__err = fn => { try { return fn(); } catch (e) { return e.name; } };
  window.__log = [];
});

await test('登録: タブが組み込みのタブの後ろに並び、一覧・現在のタブに出る。重複・組み込みのid・不正なidは拒否', async () => {
  const r = await P(() => {
    const api = __mk('tb_mod', ['tabs', 'events']);
    const ok = api.tabs.register({ id: 'tb_mod_a', title: '試験タブ', icon: 'ti-star', tooltip: '説明',
      render(c) { __log.push('render'); c.innerHTML = '<p id="tb-hello">こんにちは</p>'; },
      onShow(c, info) { __log.push('show:' + info.id + '<' + info.previous); }, onHide() { __log.push('hide'); } });
    const dup = api.tabs.register({ id: 'tb_mod_a', title: 'dup' });
    const bad = ['coding', '1abc', 'a b', ''].map(id => __err(() => AnimationApp.tabs.register({ id, title: 'x' })));
    const ns = __err(() => api.tabs.register({ id: 'coding', title: 'x' }));
    const bar = [...document.querySelectorAll('#view-tabs > button')].map(b => b.dataset.view || b.dataset.modTab);
    const list = api.tabs.list();
    return { ok, dup, bad, ns, bar, list: list.map(x => x.id + (x.builtin ? '' : '*') + (x.active ? '!' : '')), active: api.tabs.getActive(), btn: document.querySelector('[data-mod-tab="tb_mod_a"]').textContent.trim(), tip: document.querySelector('[data-mod-tab="tb_mod_a"]').title };
  });
  assert.equal(r.ok, true); assert.equal(r.dup, false); assert.deepEqual(r.bad, ['TypeError', 'TypeError', 'TypeError', 'TypeError']); assert.equal(r.ns, 'ModNamespaceError');
  assert.deepEqual(r.bar, ['design', 'coding', 'editor', 'canvas', 'tb_mod_a']);
  assert.deepEqual(r.list, ['design!', 'coding', 'editor', 'canvas', 'tb_mod_a*']); assert.equal(r.active, 'design');
  assert.equal(r.btn, '試験タブ'); assert.equal(r.tip, '説明');
});

await test('開く: 専用の画面が出て（render は初回だけ・onShow は毎回）、デザイン画面は隠れる。ボタンのクリックでも開く', async () => {
  const r = await P(() => {
    const api = mlcModGuard.scopedApi('tb_mod'); const out = {};
    out.open = api.tabs.open('tb_mod_a');
    out.view = document.body.dataset.view; out.ws = getComputedStyle(document.getElementById('workspace')).display;
    const panel = document.querySelector('[data-mod-tab-panel="tb_mod_a"]'); const r = panel.getBoundingClientRect();
    out.panel = getComputedStyle(panel).display; out.fill = r.width > 300 && r.height > 200; out.hello = !!panel.querySelector('#tb-hello');
    out.cls = document.querySelector('[data-mod-tab="tb_mod_a"]').classList.contains('active') && !document.getElementById('tab-design').classList.contains('active');
    out.bad = api.tabs.open('nope');
    return out;
  });
  assert.equal(r.open, true); assert.equal(r.view, 'tb_mod_a'); assert.equal(r.ws, 'none'); assert.equal(r.panel, 'flex'); assert.equal(r.fill, true); assert.equal(r.hello, true); assert.equal(r.cls, true); assert.equal(r.bad, false);
  await page.click('#tab-canvas'); await page.waitForTimeout(200);
  await page.click('[data-mod-tab="tb_mod_a"]'); await page.waitForTimeout(100);
  const log = await P(() => __log.slice());
  assert.deepEqual(log, ['render', 'show:tb_mod_a<design', 'hide', 'show:tb_mod_a<canvas']);
});

await test('切り替えの通知: tabs.onChange と on("tabChange") に { id, previous } が届き、解除できる', async () => {
  const r = await P(async () => {
    const api = mlcModGuard.scopedApi('tb_mod'); const a = [], b = [];
    const off = api.tabs.onChange(e => a.push(e.previous + '>' + e.id)); api.on('tabChange', e => b.push(e.type));
    mpShowView('canvas'); mpShowView('design'); mpShowView('design'); api.tabs.open('tb_mod_a');
    off(); mpShowView('design');
    return { a, b: b.length, active: api.tabs.getActive() };
  });
  assert.deepEqual(r.a, ['tb_mod_a>canvas', 'canvas>design', 'design>tb_mod_a']); assert.equal(r.b, 4, '同じタブを開き直したときは通知しない'); assert.equal(r.active, 'design');
});

await test('権限と名前空間: tabs が必要（一覧・現在のタブは不要。onChange は events）。idは MOD名で始める', async () => {
  const r = await P(() => {
    const ev = __mk('tb_ev', ['events']); const none = __mk('tb_none', ['data']); const ns = __mk('tb_ns', ['tabs']);
    return {
      noTabs: __err(() => ev.tabs.register({ id: 'tb_ev_x', title: 'x' })), open: __err(() => ev.tabs.open('design')),
      freeRead: [ev.tabs.getActive(), ev.tabs.list().length], onChangeOk: typeof ev.tabs.onChange(() => {}),
      noEvents: __err(() => ns.tabs.onChange(() => {})), nsBad: __err(() => ns.tabs.register({ id: 'other_tab', title: 'x' })), nsOk: ns.tabs.register({ id: 'tb_ns_tab', title: 'x' }),
      free: [none.tabs.getActive(), none.tabs.list().length]
    };
  });
  assert.equal(r.noTabs, 'ModPermissionError'); assert.equal(r.open, 'ModPermissionError'); assert.deepEqual(r.freeRead, ['design', 5]); assert.equal(r.onChangeOk, 'function');
  assert.equal(r.noEvents, 'ModPermissionError'); assert.equal(r.nsBad, 'ModNamespaceError'); assert.equal(r.nsOk, true);
});

await test('持ち主: 他のMODのタブは消せず、コンテナも取れない。自分のタブを消すと、開いていればデザインに戻る', async () => {
  const r = await P(() => {
    const mine = mlcModGuard.scopedApi('tb_mod'), other = __mk('tb_other', ['tabs']);
    const out = { foreign: other.tabs.unregister('tb_mod_a'), foreignBody: other.tabs.getContainer('tb_mod_a'), myBody: mine.tabs.getContainer('tb_mod_a') instanceof HTMLElement };
    mine.tabs.open('tb_mod_a'); out.open = document.body.dataset.view;
    out.removed = mine.tabs.unregister('tb_mod_a'); out.view = document.body.dataset.view; out.ws = getComputedStyle(document.getElementById('workspace')).display;
    out.dom = !!document.querySelector('[data-mod-tab="tb_mod_a"], [data-mod-tab-panel="tb_mod_a"]'); out.again = mine.tabs.unregister('tb_mod_a');
    return out;
  });
  assert.equal(r.foreign, false); assert.equal(r.foreignBody, null); assert.equal(r.myBody, true); assert.equal(r.open, 'tb_mod_a');
  assert.equal(r.removed, true); assert.equal(r.view, 'design'); assert.equal(r.ws, 'flex'); assert.equal(r.dom, false); assert.equal(r.again, false);
});

await test('エラー隔離: render / onShow の例外は本体に出ず、MODのエラーとして数えられる', async () => {
  const r = await P(() => {
    const api = __mk('tb_err', ['tabs']);
    api.tabs.register({ id: 'tb_err_a', title: 'e', render() { throw new Error('render boom'); }, onShow() { throw new Error('show boom'); } });
    api.tabs.open('tb_err_a'); const view = document.body.dataset.view; mpShowView('design');
    return { view, logs: mlcModGuard.info('tb_err').logs.filter(l => l.level === 'error').map(l => l.msg) };
  });
  assert.equal(r.view, 'tb_err_a'); assert.ok(r.logs.some(m => m.includes('render boom')) && r.logs.some(m => m.includes('show boom')), JSON.stringify(r.logs));
});

await test('停止・権限の取り消しで、そのMODのタブは消える（開いていればデザインに戻る）', async () => {
  const r = await P(() => {
    const a = __mk('tb_s1', ['tabs']), b = __mk('tb_s2', ['tabs', 'events']); a.tabs.register({ id: 'tb_s1_t', title: 'a' }); b.tabs.register({ id: 'tb_s2_t', title: 'b' });
    a.tabs.open('tb_s1_t'); const open1 = document.body.dataset.view;
    mlcModGuard.suspend('tb_s1', 'テスト'); const afterSuspend = { view: document.body.dataset.view, has: !!document.querySelector('[data-mod-tab="tb_s1_t"]') };
    const before = !!document.querySelector('[data-mod-tab="tb_s2_t"]'); mlcModGuard.setGrants('tb_s2', ['events']);
    return { open1, afterSuspend, before, afterRevoke: !!document.querySelector('[data-mod-tab="tb_s2_t"]') };
  });
  assert.equal(r.open1, 'tb_s1_t'); assert.deepEqual(r.afterSuspend, { view: 'design', has: false }); assert.equal(r.before, true); assert.equal(r.afterRevoke, false);
});

await test('従来のMOD（権限の宣言なし）も使え、独自のタブを開いている間はデザインのショートカットが効かない', async () => {
  const r = await P(() => {
    mlcModGuard.register({ id: 'tb_legacy' }); const api = mlcModGuard.scopedApi('tb_legacy');
    api.tabs.register({ id: 'whatever_id', title: '従来' }); api.tabs.open('whatever_id');
    const out = { view: currentView(), shortcut: typeof designShortcutsEnabled === 'function' ? designShortcutsEnabled() : null };
    api.tabs.unregister('whatever_id'); return out;
  });
  assert.equal(r.view, 'whatever_id'); if (r.shortcut !== null) assert.equal(r.shortcut, false);
});

await test('同梱のサンプル（mod-samples/tab_notes）が、タブを足し、メモを保存して、元に戻せる', async () => {
  const dir = new URL('../mod-samples/tab_notes/', import.meta.url);
  const src = fs.readFileSync(new URL('main.js', dir), 'utf8'), man = JSON.parse(fs.readFileSync(new URL('mod.json', dir), 'utf8'));
  await P(({ src, man }) => { mlcModGuard.register(man); mlcModGuard.runAsMod(man.id, () => new Function(src)()); }, { src, man });
  await P(() => { AnimationApp.tabs.open('tab_notes_tab'); });
  await page.waitForSelector('#tn-text');
  await page.fill('#tn-text', 'こんにちは');
  assert.equal(await P(() => AnimationApp.data.get('tab_notes', 'text')), 'こんにちは');
  await page.waitForTimeout(700); await page.fill('#tn-text', 'こんにちは世界');
  await P(() => undo()); await page.waitForTimeout(100);
  assert.equal(await page.inputValue('#tn-text'), 'こんにちは');
  await P(() => mpShowView('design'));
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
