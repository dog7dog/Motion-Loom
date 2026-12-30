// ══════════════════════════════════════════════════════════════
// MOD API: MOD専用データ（AnimationApp.data）
//   MODごとの設定やデータを .mlc ファイルの中（modData）に保存・復元します。
//   ・値は JSON にできるものだけ（関数や循環参照は保存できません）。
//   ・MODごとの上限は 1MB。超える set() は例外になります（保存が壊れるのを防ぐため）。
//   ・MODが入っていない環境で開いても、データは捨てずに保持し、保存し直すとそのまま残ります。
//   ・registerMigration() で「今のデータ形式のバージョン」と移行処理を登録できます。
//   ・Undo/Redo の対象外です（図形などとは別に保存されます）。
//   既存のAPIと .mlc の既存の項目は変更しません（modData が無いファイルもそのまま開けます）。
// ══════════════════════════════════════════════════════════════
(function () {
  const LIMIT = 1024 * 1024;
  let store = Object.create(null);   // modId -> { version, data }
  const migrations = Object.create(null);     // modId -> { version, migrate }

  const clone = v => {
    if (v === undefined) return undefined;
    const json = JSON.stringify(v);
    if (json === undefined) throw new TypeError('JSONにできない値（関数など）は保存できません');
    return JSON.parse(json);
  };
  const entryOf = (id, create) => {
    if (!store[id] && create) store[id] = { version: (migrations[id] && migrations[id].version) || 1, data: {} };
    return store[id];
  };
  const checkId = id => { if (typeof id !== 'string' || !id) throw new TypeError('modId は文字列で指定してください'); };
  const touch = () => { if (typeof markDirty === 'function') markDirty(); };
  const check = (id, data) => {
    let json;
    try { json = JSON.stringify(data); } catch (e) { throw new TypeError('JSONにできない値は保存できません: ' + e.message); }
    if (json && json.length > LIMIT) throw new RangeError('MOD「' + id + '」のデータが上限(1MB)を超えます');
  };

  function runMigration(id) {
    const e = store[id], m = migrations[id];
    if (!e || !m || !(e.version < m.version)) return;
    const from = e.version;
    try {
      const out = m.migrate(clone(e.data), from);
      if (out && typeof out === 'object') { check(id, out); e.data = clone(out); e.version = m.version; touch(); }
      else throw new Error('migrate() はオブジェクトを返してください');
    } catch (err) {
      console.error('[MOD data] ' + id + ' の移行に失敗しました（元のデータは残しています）', err);
      if (typeof toast === 'function') toast('ti-alert-triangle', 'MOD「' + id + '」の保存データを新しい形式に移せませんでした', 'warn');
    }
  }

  const data = {
    get(modId, key, fallback) {
      checkId(modId);
      const e = store[modId];
      if (!e) return fallback;
      if (key === undefined) return clone(e.data);
      return key in e.data ? clone(e.data[key]) : fallback;
    },
    set(modId, key, value) {
      checkId(modId);
      if (typeof key !== 'string' || !key) throw new TypeError('key は文字列で指定してください');
      const e = entryOf(modId, true);
      const next = { ...e.data, [key]: clone(value) };
      check(modId, next);
      e.data = next; e.version = (migrations[modId] && migrations[modId].version) || e.version;
      touch();
    },
    setAll(modId, obj) {
      checkId(modId);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new TypeError('setAll にはオブジェクトを渡してください');
      check(modId, obj);
      const e = entryOf(modId, true);
      e.data = clone(obj); e.version = (migrations[modId] && migrations[modId].version) || e.version;
      touch();
    },
    remove(modId, key) {
      checkId(modId);
      const e = store[modId];
      if (!e || !(key in e.data)) return false;
      delete e.data[key];
      touch();
      return true;
    },
    clear(modId) { checkId(modId); if (store[modId]) { delete store[modId]; touch(); return true; } return false; },
    has: (modId, key) => !!(store[modId] && (key === undefined || key in store[modId].data)),
    list: () => Object.keys(store),
    getVersion: modId => (store[modId] ? store[modId].version : null),
    // この MOD の「今のデータ形式」のバージョンと、古いデータを新しくする関数を登録する。
    //   migrate(data, fromVersion) → 新しい data。失敗したら元のデータはそのまま残る。
    registerMigration(modId, spec) {
      checkId(modId);
      if (!spec || !Number.isInteger(spec.version) || spec.version < 1 || typeof spec.migrate !== 'function') {
        throw new TypeError('registerMigration(modId, { version: 整数, migrate(data, fromVersion) })');
      }
      migrations[modId] = { version: spec.version, migrate: spec.migrate };
      runMigration(modId);
    },
    // 'ok' | 'needsMigration'（移行処理が未登録の古いデータ）| 'newer'（このMODより新しい形式）| 'missingMod' | 'none'
    status(modId) {
      const e = store[modId];
      if (!e) return 'none';
      if (!isLoaded(modId)) return 'missingMod';
      const cur = migrations[modId] ? migrations[modId].version : e.version;
      if (e.version > cur) return 'newer';
      if (e.version < cur) return 'needsMigration';
      return 'ok';
    },
    // この作品が必要とするのに、いま入っていないMODのID
    getMissingMods() { return (typeof _lastMissingMods !== 'undefined' ? _lastMissingMods : []).slice(); }
  };

  function isLoaded(id) {
    const ids = [].concat((typeof LoadedMods !== 'undefined' ? LoadedMods : []).map(m => m.id),
      (typeof LoadedZipMods !== 'undefined' ? LoadedZipMods : []).map(m => m.id));
    return ids.includes(id);
  }

  // ── 本体（project.js）から使う入口 ─────────────────────────────
  window.mlcModDataExport = function () {
    const ids = Object.keys(store).filter(id => Object.keys(store[id].data).length);
    if (!ids.length) return undefined;
    const out = {};
    ids.forEach(id => { out[id] = { version: store[id].version, data: clone(store[id].data) }; });
    return out;
  };
  window.mlcModDataImport = function (raw) {
    store = Object.create(null);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const id of Object.keys(raw)) {
        const e = raw[id];
        if (!e || typeof e !== 'object' || typeof e.data !== 'object' || e.data === null || Array.isArray(e.data)) continue; // 壊れた項目は無視
        store[id] = { version: Number.isInteger(e.version) && e.version >= 1 ? e.version : 1, data: clone(e.data) };
      }
    }
    Object.keys(store).forEach(runMigration);
  };
  window.mlcModDataIds = () => Object.keys(store);

  const app = (window.AnimationApp = window.AnimationApp || {});
  app.data = data;
})();
