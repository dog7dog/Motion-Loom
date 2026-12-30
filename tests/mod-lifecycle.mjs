// MOD API: ライフサイクルイベント（on/off）・MOD専用データ（data）・図形一括操作（scene）の回帰テスト。
//   node mod-lifecycle.mjs [engine]
import { openApp, openCoding } from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const base = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../examples/material-lab.mlc', import.meta.url)), 'utf8')).data;
const rect = (id, x, y, o = {}) => ({ type: 'rect', id, name: id, layerId: 'layer-1', x, y, w: 40, h: 40, rr: 0, rot: 0, opa: 100, fill: true, sw: 0, color: '#8ab4f8', engine: 'canvas2d', ...o });
const results = [];
const { browser, page, errors } = await openApp(engine);
page.setDefaultTimeout(15000);
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗', name, '\n     ', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const P = (fn, arg) => page.evaluate(fn, arg);
const load = shapes => page.evaluate(({ base, shapes }) => { const d = JSON.parse(JSON.stringify(base)); d.shapes = shapes; d.docW = 880; d.docH = 520; d.blockly = {}; d.interactions = []; delete d.modData; deserializeProject(d); }, { base, shapes });
const frames = (n = 3) => page.evaluate(n => new Promise(r => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

// ── ④ イベント ─────────────────────────────────────────
await test('イベント: on/off/once と未対応イベント、例外の隔離', async () => {
  const r = await P(() => {
    const out = {}; const got = [];
    const off = AnimationApp.on('projectNew', e => got.push('a'));
    AnimationApp.on('projectNew', () => { throw new Error('boom'); });
    AnimationApp.once('projectNew', () => got.push('once'));
    mlcModEmit('projectNew', {}); mlcModEmit('projectNew', {});
    out.first = got.slice(); off(); got.length = 0; mlcModEmit('projectNew', {}); out.after = got.slice();
    out.bad = typeof AnimationApp.on('nope', () => {});
    out.types = AnimationApp.eventTypes.length;
    return out;
  });
  assert.deepEqual(r.first, ['a', 'once', 'a'], '例外が出ても他のハンドラーは動き、once は1回だけ');
  assert.deepEqual(r.after, []);
  assert.equal(r.bad, 'function'); assert.equal(r.types, 15);
});

await test('イベント: projectLoad / projectNew / projectSave', async () => {
  await P(() => { window.__e = []; for (const t of ['projectLoad', 'projectNew', 'projectSave']) AnimationApp.on(t, e => window.__e.push(e.type)); });
  await load([rect('a', 100, 100)]);
  await P(() => _createNewProject(600, 400));
  await P(() => { const orig = URL.createObjectURL; URL.createObjectURL = () => 'blob:x'; HTMLAnchorElement.prototype.click = function () {}; saveProject(); });
  assert.deepEqual(await P(() => window.__e), ['projectLoad', 'projectNew', 'projectSave']);
});

await test('イベント: 図形の追加・変更・削除と選択（読み込み直後は発火しない）', async () => {
  await load([rect('a', 100, 100), rect('b', 200, 100)]);
  await P(() => { window.__s = []; for (const t of ['shapeAdd', 'shapeChange', 'shapeRemove', 'selectionChange']) AnimationApp.on(t, e => window.__s.push([e.type, e.id || e.selected, (e.changed || []).join()])); });
  await frames(); assert.deepEqual(await P(() => window.__s), [], '購読直後・読み込み直後に既存の図形で発火しない');
  await P(() => { saveState(); shapes.push({ type: 'rect', id: 'c', name: 'c', x: 5, y: 5, w: 10, h: 10, layerId: 'layer-1', engine: 'canvas2d' }); syncAll(); }); await frames();
  await P(() => { saveState(); shapes.find(s => s.id === 'a').x = 300; syncAll(); }); await frames();
  await P(() => { saveState(); shapes.splice(shapes.findIndex(s => s.id === 'b'), 1); syncAll(); }); await frames();
  await P(() => { selected = shapes.find(s => s.id === 'c'); redraw(); }); await frames();
  const ev = await P(() => window.__s);
  assert.deepEqual(ev.map(e => e[0]), ['shapeAdd', 'shapeChange', 'shapeRemove', 'selectionChange'], JSON.stringify(ev));
  assert.equal(ev[1][2], 'x'); assert.equal(ev[3][1], 'c');
});

await test('イベント: プレビューの開始・終了と書き出しの開始・終了', async () => {
  await load([rect('a', 100, 100)]);
  await P(() => { window.__p = []; for (const t of ['previewStart', 'previewStop', 'exportStart', 'exportEnd']) AnimationApp.on(t, e => window.__p.push(e.type + (e.ok === undefined ? '' : ':' + e.ok))); });
  await page.click('#tab-canvas'); await page.waitForTimeout(300);
  await page.click('#tab-design'); await page.waitForTimeout(200);
  await P(() => { HTMLAnchorElement.prototype.click = function () {}; return exportSiteHtml(); });
  await page.waitForTimeout(300);
  assert.deepEqual(await P(() => window.__p), ['previewStart', 'previewStop', 'exportStart', 'exportEnd:true']);
});

await test('イベント: modEnable / modDisable', async () => {
  const r = await P(() => { const got = []; AnimationApp.on('modDisable', e => got.push(e.type + ':' + e.id)); AnimationApp.on('modEnable', e => got.push(e.type + ':' + e.id)); setModEnabled('zz', false); setModEnabled('zz', true); localStorage.removeItem('wamDisabledMods'); return got; });
  assert.deepEqual(r, ['modDisable:zz', 'modEnable:zz']);
});

// ── ③ データ ───────────────────────────────────────────
await test('データ: set/get/remove と JSON以外・上限の拒否', async () => {
  await load([rect('a', 1, 1)]);
  const r = await P(() => {
    const d = AnimationApp.data, o = {};
    d.set('m1', 'cfg', { a: 1, list: [1, 2] }); d.set('m1', 'n', 5);
    o.get = d.get('m1', 'cfg'); o.all = d.get('m1'); o.def = d.get('m1', 'zz', 'dflt');
    const cfg = d.get('m1', 'cfg'); cfg.a = 99; o.isolated = d.get('m1', 'cfg').a;
    o.rm = d.remove('m1', 'n'); o.has = [d.has('m1'), d.has('m1', 'n')];
    try { d.set('m1', 'f', () => 1); o.fn = 'saved'; } catch (e) { o.fn = e.constructor.name; }
    try { const c = {}; c.c = c; d.set('m1', 'c', c); o.cyc = 'saved'; } catch (e) { o.cyc = e.constructor.name; }
    try { d.set('m1', 'big', 'x'.repeat(1100000)); o.big = 'saved'; } catch (e) { o.big = e.constructor.name; }
    o.afterFail = Object.keys(d.get('m1'));
    return o;
  });
  assert.deepEqual(r.get, { a: 1, list: [1, 2] }); assert.equal(r.def, 'dflt'); assert.equal(r.isolated, 1, '取得した値を書き換えても保存内容は変わらない');
  assert.equal(r.rm, true); assert.deepEqual(r.has, [true, false]);
  assert.equal(r.fn, 'TypeError');
  assert.equal(r.cyc, 'TypeError'); assert.equal(r.big, 'RangeError');
  assert.deepEqual(r.afterFail, ['cfg'], '失敗した set は何も残さない');
});

await test('データ: .mlc に保存・復元され、無い項目のファイルも開ける', async () => {
  await load([rect('a', 1, 1)]);
  await P(() => { AnimationApp.data.clear('m1'); AnimationApp.data.set('m2', 'k', { v: 'ほげ' }); });
  const saved = await P(() => JSON.parse(JSON.stringify(serializeProject())));
  assert.deepEqual(saved.modData, { m2: { version: 1, data: { k: { v: 'ほげ' } } } });
  assert.ok(saved.mods.includes('m2'), '必要なMODとして数える');
  await P(() => AnimationApp.data.clear('m2'));
  assert.equal((await P(() => serializeProject())).modData, undefined, '空なら項目ごと出さない');
  await P(d => deserializeProject(d), saved);
  assert.deepEqual(await P(() => AnimationApp.data.get('m2', 'k')), { v: 'ほげ' });
  assert.equal(await P(() => AnimationApp.data.status('m2')), 'missingMod', 'MODが入っていないと分かる');
  assert.ok((await P(() => AnimationApp.data.getMissingMods())).includes('m2'));
  const again = await P(() => JSON.parse(JSON.stringify(serializeProject())));
  assert.deepEqual(again.modData, saved.modData, '入っていないMODのデータも保存し直すと残る');
  await load([rect('a', 1, 1)]); // modData の無いデータで開くと空になる
  assert.deepEqual(await P(() => AnimationApp.data.list()), []);
  await P(d => { d.modData = { bad1: 'x', bad2: { version: 1, data: [] }, ok: { version: 1, data: { z: 1 } } }; deserializeProject(d); }, saved);
  assert.deepEqual(await P(() => AnimationApp.data.list()), ['ok'], '壊れた項目は無視する');
});

await test('データ: 移行（registerMigration）と失敗時の保全、新規作成での消去', async () => {
  await P(d => { d.modData = { mig: { version: 1, data: { old: 3 } }, bad: { version: 1, data: { keep: 1 } }, fut: { version: 9, data: { q: 1 } } }; deserializeProject(d); }, JSON.parse(JSON.stringify(base)));
  const r = await P(() => {
    const d = AnimationApp.data, o = {};
    d.registerMigration('mig', { version: 3, migrate: (data, from) => ({ renamed: data.old, from }) });
    o.mig = [d.get('mig'), d.getVersion('mig')];
    d.registerMigration('bad', { version: 2, migrate: () => { throw new Error('x'); } });
    o.bad = [d.get('bad'), d.getVersion('bad')];
    d.registerMigration('fut', { version: 2, migrate: x => x });
    o.fut = [d.status('fut'), d.getVersion('fut')];
    return o;
  });
  assert.deepEqual(r.mig, [{ renamed: 3, from: 1 }, 3]);
  assert.deepEqual(r.bad, [{ keep: 1 }, 1], '失敗したら元のデータのまま');
  assert.equal(r.fut[1], 9, '新しい形式のデータには触れない'); assert.ok(['newer', 'missingMod'].includes(r.fut[0]));
  await P(() => _createNewProject(600, 400));
  assert.deepEqual(await P(() => AnimationApp.data.list()), [], '新規作成でMODデータも空になる');
});

// ── ⑤ scene ────────────────────────────────────────────
await test('scene: find / update / move / remove と、検索条件', async () => {
  await load([rect('a1', 10, 10, { name: 'box A' }), rect('a2', 60, 10, { name: 'box B', hidden: true }), { ...rect('c1', 0, 0, { name: 'dot' }), type: 'circle', cx: 100, cy: 100, r: 10 }]);
  const r = await P(() => {
    const s = AnimationApp.scene, o = {};
    o.byType = s.find({ type: 'rect' }).map(x => x.id);
    o.byName = [s.find({ name: /box/ }).length, s.find({ nameIncludes: 'dot' }).length, s.find({ hidden: true }).map(x => x.id)];
    o.where = s.find({ where: x => x.x > 30 }).map(x => x.id);
    s.update(['a1', 'a2'], x => ({ color: '#ff0000', tag: x.id }));
    o.upd = [shapes.find(x => x.id === 'a1').color, shapes.find(x => x.id === 'a2').tag];
    s.move(x => x.type === 'rect', 5, 7);
    o.mv = [shapes.find(x => x.id === 'a1').x, shapes.find(x => x.id === 'a1').y, shapes.find(x => x.id === 'c1').cx];
    o.rm = s.remove('a2'); o.left = shapes.map(x => x.id);
    return o;
  });
  assert.deepEqual(r.byType, ['a1', 'a2']); assert.deepEqual(r.byName, [2, 1, ['a2']]); assert.deepEqual(r.where, ['a2']);
  assert.deepEqual(r.upd, ['#ff0000', 'a2']); assert.deepEqual(r.mv, [15, 17, 100]); assert.equal(r.rm, 1); assert.deepEqual(r.left, ['a1', 'c1']);
});

await test('scene: duplicate（グループは新しい1組になる）/ group / ungroup / select', async () => {
  await load([rect('g1', 10, 10), rect('g2', 80, 10), rect('s', 200, 10)]);
  const r = await P(() => {
    const s = AnimationApp.scene, o = {};
    o.gid = typeof s.group(['g1', 'g2']); o.members = s.getGroupMembers(shapes[0].groupId).length;
    const gid = shapes[0].groupId;
    const copies = s.duplicate(['g1', 'g2'], { dx: 100, dy: 0 });
    o.copies = copies.length; o.copyGroupNew = copies[0].groupId && copies[0].groupId !== gid && copies[0].groupId === copies[1].groupId;
    o.copyX = copies[0].x; o.idsUnique = new Set(shapes.map(x => x.id)).size === shapes.length;
    o.ungroup = s.ungroup(gid); o.afterUn = shapes.filter(x => x.groupId === gid).length;
    o.single = s.group(['s']);
    s.select(['g1', 'g2']); o.sel = s.getSelection().map(x => x.id);
    return o;
  });
  assert.equal(r.gid, 'string'); assert.equal(r.members, 2); assert.equal(r.copies, 2); assert.equal(r.copyGroupNew, true);
  assert.equal(r.copyX, 110); assert.equal(r.idsUnique, true); assert.equal(r.ungroup, 2); assert.equal(r.afterUn, 0);
  assert.equal(r.single, null, '1個ではグループにしない'); assert.deepEqual(r.sel, ['g1', 'g2']);
});

await test('scene: transaction は1回のUndoにまとまり、失敗すると元に戻る', async () => {
  await load([rect('t1', 10, 10)]);
  const r = await P(() => {
    const s = AnimationApp.scene, o = {};
    const u0 = undoStack.length;
    s.transaction(() => { s.add({ type: 'rect', id: 'n1', name: 'n1', x: 0, y: 0, w: 5, h: 5 }); s.add({ type: 'rect', id: 'n2', name: 'n2', x: 9, y: 9, w: 5, h: 5 }); s.move('t1', 100, 0); s.duplicate('t1'); });
    o.count = shapes.length; o.pushed = undoStack.length - u0;
    undo(); o.afterUndo = shapes.map(x => x.id); o.x = shapes[0].x;
    redo(); o.afterRedo = shapes.length;
    undo();
    try { s.transaction(() => { s.add({ type: 'rect', id: 'n3', name: 'n3', x: 0, y: 0, w: 5, h: 5 }); s.move('t1', 50, 0); throw new Error('stop'); }); o.err = 'none'; } catch (e) { o.err = e.message; }
    o.rolled = [shapes.length, shapes[0].x, undoStack.length - u0];
    const u1 = undoStack.length; s.transaction(() => {}); o.noop = undoStack.length - u1;
    o.nested = (() => { const b = undoStack.length; s.transaction(() => { s.transaction(() => s.move('t1', 1, 0)); s.move('t1', 1, 0); }); return undoStack.length - b; })();
    o.saveRestored = saveState === window.saveState && typeof saveState === 'function';
    return o;
  });
  assert.equal(r.count, 4); assert.equal(r.pushed, 1, '4つの操作が1回のUndo'); assert.deepEqual(r.afterUndo, ['t1']); assert.equal(r.x, 10); assert.equal(r.afterRedo, 4);
  assert.equal(r.err, 'stop'); assert.deepEqual(r.rolled, [1, 10, 0], '失敗したら図形も履歴も元のまま');
  assert.equal(r.noop, 0, '何も変えないtransactionは履歴に積まない'); assert.equal(r.nested, 1, '入れ子は外側の1回にまとまる');
});

await test('scene: レイヤーの移動・編集と図形のレイヤー移動', async () => {
  await load([rect('l1', 10, 10)]);
  const r = await P(() => {
    const s = AnimationApp.scene, o = {};
    const a = AnimationApp.createLayer({ name: 'A' }), b = AnimationApp.createLayer({ name: 'B' }), f = AnimationApp.createLayer({ name: 'F', type: 'folder' });
    s.moveToLayer('l1', a.id); o.layer = shapes[0].layerId === a.id;
    try { s.moveToLayer('l1', f.id); o.toFolder = 'ok'; } catch (e) { o.toFolder = 'err'; }
    s.updateLayer(b.id, { name: 'B2', opacity: 0.5, visible: false, bogus: 1 });
    o.edit = [layers.find(l => l.id === b.id).name, layers.find(l => l.id === b.id).opacity, layers.find(l => l.id === b.id).visible, 'bogus' in layers.find(l => l.id === b.id)];
    s.moveLayer(b.id, { parentId: f.id }); o.parent = layers.find(l => l.id === b.id).parentId === f.id;
    try { s.moveLayer(f.id, { parentId: b.id }); o.cycle = 'ok'; } catch (e) { o.cycle = 'err'; }
    try { s.moveLayer(a.id, { parentId: b.id }); o.notFolder = 'ok'; } catch (e) { o.notFolder = 'err'; }
    s.moveLayer(b.id, { to: 0 }); o.order = layers.findIndex(l => l.id === b.id);
    undo(); o.undo = layers.findIndex(l => l.id === b.id) !== 0;
    return o;
  });
  assert.equal(r.layer, true); assert.equal(r.toFolder, 'err'); assert.deepEqual(r.edit, ['B2', 0.5, false, false]);
  assert.equal(r.parent, true); assert.equal(r.cycle, 'err'); assert.equal(r.notFolder, 'err'); assert.equal(r.order, 0); assert.equal(r.undo, true);
});

await test('既存のAPIとイベントなしの動作はそのまま', async () => {
  assert.equal(await P(() => ['addShape', 'addObject', 'updateObject', 'getObjectsByLayer', 'physics', 'libraries'].every(k => k in AnimationApp)), true);
  assert.equal(await P(() => (typeof serializeProject().modData)), 'undefined');
});

const fails = results.filter(r => !r.ok);
console.log(`\n${engine}: ${results.length - fails.length}/${results.length} 合格`, errors.filter(e => e.startsWith('pageerror')).slice(0, 3));
await browser.close();
process.exit(fails.length ? 1 : 0);
