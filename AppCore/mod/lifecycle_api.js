// ══════════════════════════════════════════════════════════════
// MOD API: ライフサイクルイベント（AnimationApp.on / off / once）
//   本体の出来事（作品の新規・保存・読み込み、図形の追加・変更・削除、選択の変更、
//   プレビューと書き出しの開始・終了、MODの有効化・無効化）を MOD から購読できます。
//   既存のAPIは変更しません（追加のみ）。購読者がいなければ、本体の処理は増えません。
//   ハンドラーの例外は握りつぶさずコンソールに出し、他のハンドラーや本体には波及させません。
// ══════════════════════════════════════════════════════════════
(function () {
  const TYPES = [
    'projectNew', 'projectLoad', 'projectSave',
    'shapeAdd', 'shapeChange', 'shapeRemove', 'selectionChange',
    'previewStart', 'previewStop', 'exportStart', 'exportEnd',
    'modEnable', 'modDisable',
    'dataChange', 'tabChange'
  ];
  const listeners = new Map(TYPES.map(t => [t, new Set()]));
  const SHAPE_EVENTS = ['shapeAdd', 'shapeChange', 'shapeRemove'];

  function emit(type, detail) {
    const set = listeners.get(type);
    if (!set || !set.size) return;
    for (const fn of [...set]) {
      try { fn({ type, ...(detail || {}) }); }
      catch (err) { console.error('[MOD event] ' + type + ' のハンドラーでエラー', err); }
    }
  }

  function on(type, fn) {
    if (!listeners.has(type)) { console.warn('[MOD event] 未対応のイベント: ' + type + '（使えるもの: ' + TYPES.join(', ') + '）'); return () => {}; }
    if (typeof fn !== 'function') return () => {};
    listeners.get(type).add(fn);
    if (SHAPE_EVENTS.includes(type) || type === 'selectionChange') arm();
    return () => off(type, fn);
  }
  function off(type, fn) { const set = listeners.get(type); if (set) set.delete(fn); }
  function once(type, fn) { const stop = on(type, e => { stop(); fn(e); }); return stop; }

  // ── 図形・選択の変化は、描き直しのあとに差分で見つける（購読者がいるときだけ） ──
  const sigOf = s => { try { return JSON.stringify(s, (k, v) => (k === 'snap' || k === '_orig' ? undefined : v)); } catch (e) { return ''; } };
  let known = null;        // id -> { sig, ref }
  let lastSel = null;
  let queued = false;
  let rebase = true;

  const wantShapes = () => SHAPE_EVENTS.some(t => listeners.get(t).size);
  const wantSelection = () => listeners.get('selectionChange').size > 0;

  function schedule() {
    if (queued || (!wantShapes() && !wantSelection())) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; check(); });
  }

  function selectionKey() {
    const ids = new Set(typeof multiSelected !== 'undefined' ? multiSelected : []);
    if (typeof selected !== 'undefined' && selected && selected.id) ids.add(selected.id);
    return { primary: (typeof selected !== 'undefined' && selected && selected.id) || null, ids: [...ids].sort() };
  }

  function check() {
    if (typeof shapes === 'undefined') return;
    if (wantSelection()) {
      const k = selectionKey(), key = k.primary + '|' + k.ids.join(',');
      if (lastSel === null) lastSel = key;
      else if (key !== lastSel) { lastSel = key; emit('selectionChange', { selected: k.primary, ids: k.ids }); }
    }
    if (!wantShapes()) { known = null; return; }
    const next = new Map();
    for (const s of shapes) if (s && s.id != null) next.set(s.id, { sig: sigOf(s), ref: s });
    if (!known || rebase) { known = next; rebase = false; return; } // 読み込み直後などは基準を取り直すだけ
    for (const [id, cur] of next) {
      const prev = known.get(id);
      if (!prev) emit('shapeAdd', { id, shape: cur.ref });
      else if (prev.sig !== cur.sig) {
        let changed = [];
        try { const a = JSON.parse(prev.sig), b = JSON.parse(cur.sig); changed = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])); } catch (e) { /* noop */ }
        emit('shapeChange', { id, shape: cur.ref, changed });
      }
    }
    for (const [id, prev] of known) if (!next.has(id)) emit('shapeRemove', { id, shape: prev.ref });
    known = next;
  }

  let armed = false;
  function arm() {
    if (armed) return;
    armed = true;
    // 描き直し・同期のたびに差分を見る。ラップは呼び出し結果を変えない。
    for (const name of ['syncAll', 'redraw', 'syncLayers']) {
      const orig = window[name];
      if (typeof orig !== 'function') continue;
      window[name] = function () { const r = orig.apply(this, arguments); schedule(); return r; };
    }
    rebase = true; known = null; lastSel = null;
    schedule();
  }

  // 本体側の出来事から呼ぶ入口（存在しないときは何もしない）
  window.mlcModEmit = function (type, detail) {
    if (type === 'projectNew' || type === 'projectLoad') { rebase = true; known = null; lastSel = null; }
    emit(type, detail);
  };

  const app = (window.AnimationApp = window.AnimationApp || {});
  app.on = on; app.off = off; app.once = once;
  app.eventTypes = TYPES.slice();
})();
