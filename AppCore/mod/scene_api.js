// ══════════════════════════════════════════════════════════════
// MOD API: 図形・レイヤーの一括操作（AnimationApp.scene）
//   検索・一括更新・複製・グループ化・レイヤー移動と、複数の操作を
//   「1回のUndo」にまとめる transaction() を提供します。
//   既存のAPI（addShape / addObject / updateObject …）は変更しません（追加のみ）。
//   targets には 図形オブジェクト・図形のid・それらの配列・判定関数 (shape)=>boolean を渡せます。
// ══════════════════════════════════════════════════════════════
(function () {
  const rnd = () => Math.random().toString(36).slice(2, 8);
  const stripSnap = (k, v) => (k === 'snap' || k === '_orig' ? undefined : v);
  const cloneShape = s => JSON.parse(JSON.stringify(s, stripSnap));

  function resolve(t) {
    if (typeof ensureShapeIds === 'function') ensureShapeIds();
    if (t == null) return [];
    if (typeof t === 'function') return shapes.filter(s => { try { return !!t(s); } catch (e) { return false; } });
    const list = Array.isArray(t) ? t : [t];
    const out = [];
    for (const x of list) {
      const s = typeof x === 'object' ? (shapes.includes(x) ? x : shapes.find(q => q.id === x.id)) : shapes.find(q => q.id === x);
      if (s && !out.includes(s)) out.push(s);
    }
    return out;
  }

  // ── まとめてUndo ───────────────────────────────────────────
  let depth = 0;
  function transaction(fn, label) {
    if (typeof fn !== 'function') throw new TypeError('transaction(fn) には関数を渡してください');
    if (depth > 0) return fn(); // 入れ子は外側にまとめる
    const realSave = window.saveState;
    const before = snapshot();
    const undoLen = undoStack.length;
    realSave();
    const pushed = undoStack.length > undoLen;
    depth++;
    window.saveState = function () { if (typeof markDirty === 'function') markDirty(); }; // 中の saveState は積まない
    let result;
    try {
      result = fn();
      if (result && typeof result.then === 'function') console.warn('[MOD scene] transaction は同期処理だけをまとめます（Promiseは待ちません）');
    } catch (err) {
      window.saveState = realSave; depth--;
      restore(before); // 途中までの変更は取り消す
      if (pushed) undoStack.pop();
      throw err;
    }
    window.saveState = realSave; depth--;
    if (pushed && snapshot() === before) undoStack.pop(); // 何も変わらなかったら履歴に積まない
    if (label && typeof setStatus === 'function') setStatus(label);
    if (typeof syncAll === 'function') syncAll();
    return result;
  }
  // 単発の操作も同じ仕組みで1回のUndoにする
  const op = (fn, label) => transaction(fn, label);

  function matches(s, q) {
    if (q.type && s.type !== q.type) return false;
    if (q.types && !q.types.includes(s.type)) return false;
    if (q.name !== undefined) { if (q.name instanceof RegExp ? !q.name.test(s.name || '') : s.name !== q.name) return false; }
    if (q.nameIncludes && !String(s.name || '').includes(q.nameIncludes)) return false;
    if (q.layerId && (s.layerId || 'layer-1') !== q.layerId) return false;
    if (q.groupId && s.groupId !== q.groupId) return false;
    if (q.modId && s.modId !== q.modId) return false;
    if (q.engine && (s.engine || 'canvas2d') !== q.engine) return false;
    if (q.hidden !== undefined && !!s.hidden !== q.hidden) return false;
    if (q.selected !== undefined) {
      const isSel = selected === s || (multiSelected || []).includes(s.id);
      if (isSel !== q.selected) return false;
    }
    if (typeof q.where === 'function') { try { if (!q.where(s)) return false; } catch (e) { return false; } }
    return true;
  }

  const scene = {
    transaction,

    // ── 検索 ─────────────────────────────────────
    // query: { type, types[], name(文字列/RegExp), nameIncludes, layerId, groupId, modId, engine, hidden, selected, where(fn) }
    find(query) {
      if (typeof ensureShapeIds === 'function') ensureShapeIds();
      const q = query || {};
      return shapes.filter(s => matches(s, q));
    },
    get(idOrShape) { return resolve(idOrShape)[0] || null; },

    // ── 追加・更新・削除 ─────────────────────────
    add(list) {
      const items = (Array.isArray(list) ? list : [list]).filter(Boolean);
      return op(() => items.map(src => {
        const s = {
          id: 'shape_' + Date.now().toString(36) + '_' + rnd(),
          color, strokeColor, sw, opa, dash, fill: doFill, keyframes: [], hidden: false,
          name: src.name || src.type || 'MOD図形', modId: src.modId || src.type || null,
          engine: src.engine || 'canvas2d', layerId: getDrawableActiveLayerId(), ...src
        };
        shapes.push(s);
        return s;
      }));
    },
    update(targets, patchOrFn) {
      const list = resolve(targets);
      return op(() => { list.forEach(s => {
        const patch = typeof patchOrFn === 'function' ? patchOrFn(s) : patchOrFn;
        if (patch && typeof patch === 'object') Object.assign(s, patch);
      }); return list; });
    },
    remove(targets) {
      const list = resolve(targets);
      if (!list.length) return 0;
      return op(() => {
        const set = new Set(list);
        shapes.splice(0, shapes.length, ...shapes.filter(s => !set.has(s)));
        if (selected && set.has(selected)) selected = null;
        multiSelected = (multiSelected || []).filter(id => shapes.some(s => s.id === id));
        return list.length;
      });
    },
    move(targets, dx, dy) {
      const list = resolve(targets);
      return op(() => { list.forEach(s => moveShape(s, Number(dx) || 0, Number(dy) || 0)); return list; });
    },
    duplicate(targets, opts) {
      const list = resolve(targets), o = opts || {};
      if (!list.length) return [];
      return op(() => {
        const gmap = {};
        const copies = list.map(src => {
          const c = cloneShape(src);
          c.id = 'shape_dup_' + rnd();
          if (c.groupId) { gmap[c.groupId] = gmap[c.groupId] || ('grp_dup_' + rnd()); c.groupId = gmap[c.groupId]; }
          if (o.layerId) c.layerId = o.layerId;
          moveShape(c, o.dx != null ? o.dx : 16, o.dy != null ? o.dy : 16);
          if (c.type === 'brush' && typeof rebuildBrushSnap === 'function') rebuildBrushSnap(c);
          shapes.push(c);
          return c;
        });
        return copies;
      });
    },

    // ── グループ ─────────────────────────────────
    // name を渡すとグループに名前が付く（ブロックの図形選びなどに表示される）
    group(targets, name) {
      const list = resolve(targets);
      if (list.length < 2) return null;
      const gid = 'group_' + rnd();
      const nm = typeof name === 'string' ? name.trim().slice(0, 40) : '';
      return op(() => { list.forEach(s => { s.groupId = gid; if (nm) s.groupName = nm; }); return gid; });
    },
    // targets に図形を渡すとその図形だけ、グループのid文字列（'group_…'）を渡すとそのグループ全員を解除
    ungroup(targets) {
      let list;
      if (typeof targets === 'string' && shapes.some(s => s.groupId === targets)) list = shapes.filter(s => s.groupId === targets);
      else list = resolve(targets).filter(s => s.groupId);
      if (!list.length) return 0;
      return op(() => { list.forEach(s => { delete s.groupId; delete s.groupName; }); return list.length; });
    },
    getGroupMembers(groupId) { return shapes.filter(s => s.groupId === groupId); },

    // ── 選択 ─────────────────────────────────────
    getSelection() {
      if (typeof ensureShapeIds === 'function') ensureShapeIds();
      const ids = new Set(multiSelected || []);
      if (selected && selected.id) ids.add(selected.id);
      return shapes.filter(s => ids.has(s.id));
    },
    select(targets) {
      const list = resolve(targets);
      selected = list.length ? list[list.length - 1] : null;
      multiSelected = list.length > 1 ? list.map(s => s.id) : [];
      if (typeof syncAll === 'function') syncAll();
      return list;
    },

    // ── レイヤー ─────────────────────────────────
    moveToLayer(targets, layerId) {
      const layer = layers.find(l => l.id === layerId);
      if (!layer || layer.type === 'folder') throw new Error('図形を置けるレイヤーを指定してください: ' + layerId);
      const list = resolve(targets);
      return op(() => { list.forEach(s => { s.layerId = layerId; }); return list; });
    },
    updateLayer(layerId, patch) {
      const layer = layers.find(l => l.id === layerId);
      if (!layer || !patch) return null;
      const allowed = ['name', 'color', 'visible', 'locked', 'opacity', 'blendMode', 'collapsed'];
      return op(() => { allowed.forEach(k => { if (k in patch) layer[k] = patch[k]; }); return layer; });
    },
    // to: 並び順の位置（0 = いちばん下）。parentId: 入れるフォルダ（null で外へ）
    moveLayer(layerId, opts) {
      const o = opts || {};
      const idx = layers.findIndex(l => l.id === layerId);
      if (idx < 0) return false;
      if (o.parentId !== undefined && o.parentId !== null) {
        const p = layers.find(l => l.id === o.parentId);
        if (!p || p.type !== 'folder' || p.id === layerId) throw new Error('入れ先にはフォルダを指定してください');
        for (let q = p; q; q = layers.find(l => l.id === q.parentId)) if (q.id === layerId) throw new Error('自分の中には入れられません');
      }
      return op(() => {
        const layer = layers[idx];
        if (o.parentId !== undefined) layer.parentId = o.parentId;
        if (Number.isInteger(o.to)) {
          layers.splice(idx, 1);
          layers.splice(Math.max(0, Math.min(layers.length, o.to)), 0, layer);
        }
        return true;
      });
    }
  };

  const app = (window.AnimationApp = window.AnimationApp || {});
  app.scene = scene;
})();
