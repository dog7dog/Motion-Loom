// ══════════════════════════════════════════════════════════════
// MODの権限・名前空間・エラー隔離・ログ・依存関係・APIバージョン
//
//   ■ 大事な前提（できること／できないこと）
//     MODは利用者が自分で入れるJavaScriptで、ブラウザ上では本体と同じ権限で動きます。
//     ここでの「権限」は、MODが使う AnimationApp（MOD API）の入口で止める仕組みで、
//     ・MODが何をするつもりかを宣言させ、入れる前に利用者に見せる
//     ・宣言していない操作を、うっかり／想定外に行ったときに止める
//     ためのものです。**悪意あるコードを閉じ込める安全な隔離（サンドボックス）ではありません**
//     （MODが window や document を直接触ることまでは止められません）。信頼できるMODだけ入れてください。
//
//   ■ 仕組み
//     MODの main.js を実行している間だけ、window.AnimationApp と AnimationApp を「そのMOD専用の窓口」に
//     差し替えます。窓口は本物のAPIをそのまま呼びますが、
//       ・権限（mod.json の permissions）の確認
//       ・名前空間（idは MOD名で始める）の確認
//       ・MODが渡したコールバックの例外を捕まえ、MODごとに数える
//       ・エラーが続いたMODを止める（購読の解除・以後のコールバック停止）
//       ・MOD専用のログ（api.log）
//     を挟みます。mod.json に permissions を書いていない従来のMODは、これまでどおり全機能を使えます
//     （権限と名前空間の確認だけ行わない。エラーの隔離とログは同じように効きます）。
// ══════════════════════════════════════════════════════════════
(function () {
  const real = window.AnimationApp;
  const API_VERSION = '1.5.0';
  real.apiVersion = API_VERSION;

  // ── バージョン範囲 ───────────────────────────────────────
  const parseV = v => { const m = String(v).trim().replace(/^v/, '').match(/^(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?/); return m ? [Number(m[1]), m[2] == null || /[x*]/.test(m[2]) ? null : Number(m[2]), m[3] == null || /[x*]/.test(m[3]) ? null : Number(m[3])] : null; };
  const cmp = (a, b) => { for (let i = 0; i < 3; i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
  function satisfies(version, range) {
    const v = parseV(version);
    if (!v) return false;
    const r = String(range == null ? '*' : range).trim();
    if (!r || r === '*' || r === 'x') return true;
    return r.split(/\s+/).every(tok => {
      const m = tok.match(/^(\^|~|>=|<=|>|<|=)?(.+)$/);
      const t = parseV(m[2]); if (!t) return false;
      const full = [t[0], t[1] == null ? 0 : t[1], t[2] == null ? 0 : t[2]];
      switch (m[1]) {
        case '^': return cmp(v, full) >= 0 && v[0] === t[0];
        case '~': return cmp(v, full) >= 0 && v[0] === t[0] && v[1] === (t[1] == null ? v[1] : t[1]);
        case '>=': return cmp(v, full) >= 0;
        case '>': return cmp(v, full) > 0;
        case '<=': return cmp(v, full) <= 0;
        case '<': return cmp(v, full) < 0;
        default: return v[0] === t[0] && (t[1] == null || v[1] === t[1]) && (t[2] == null || v[2] === t[2]);
      }
    });
  }

  // ── 権限 ────────────────────────────────────────────────
  const PERM_LABELS = {
    'ui': '画面にボタン・パネル・メニュー・ツールを足す',
    'shapes.read': '図形・レイヤーを読む',
    'shapes.write': '図形・レイヤーを作る・変える・消す',
    'blocks': 'コーディングブロックを足す',
    'physics': '物理演算を操作・読み取りする',
    'data': '自分のデータを作品に保存する',
    'data.others': '他のMODのデータを読み書きする',
    'events': '本体の出来事（保存・図形の変更など）を受け取る',
    'network': '外部ライブラリ（ネットワーク上のスクリプト）を読み込む',
    'tabs': '画面上部に独自のタブを足す・タブを切り替える'
  };
  const TOP_PERM = {
    registerUI: 'ui', registerFileMenuItem: 'ui', registerTool: 'ui', registerBrush: 'ui', getUIArea: 'ui',
    registerShapeType: 'shapes.write', registerThreeRenderer: 'shapes.write', addShape: 'shapes.write', addObject: 'shapes.write',
    removeObject: 'shapes.write', updateObject: 'shapes.write', setSelectedPatch: 'shapes.write', createLayer: 'shapes.write',
    getSelected: 'shapes.read', getObjectsByLayer: 'shapes.read', getObjectsByEngine: 'shapes.read', getLayers: 'shapes.read',
    isLayerVisible: 'shapes.read', isLayerLocked: 'shapes.read', getSceneSnapshot: 'shapes.read',
    registerTriggerBlock: 'blocks', registerActionBlock: 'blocks',
    on: 'events', off: 'events', once: 'events'
  };
  const FREE_TOP = new Set(['registerMod', 'redraw', 'toast', 'setStatus', 'getBounds', 'getCenter', 'getAsset', 'getModInfo', 'getModLogs', 'listMods']);
  const SCENE_READ = new Set(['find', 'get', 'getGroupMembers', 'getSelection']);
  const NESTED_PERM = { physics: () => 'physics', data: () => 'data', blocks: () => 'blocks', settings: () => null, dialog: () => 'ui', tabs: p => (['getActive', 'list'].includes(p) ? null : p === 'onChange' ? 'events' : 'tabs'), scene: p => (SCENE_READ.has(p) ? 'shapes.read' : 'shapes.write'), libraries: p => (['has', 'list'].includes(p) ? null : 'network') };
  const NS_CHECKED = { registerTool: o => o && o.id, registerBrush: o => o && o.id, registerUI: o => o && o.id, registerFileMenuItem: o => o && o.id };

  // ── MODごとの記録 ────────────────────────────────────────
  const MODS = Object.create(null);   // 'constructor' などのidでも安全に引けるよう、原型なしにする
  const LOG_MAX = 200, ERR_LIMIT = 5, ERR_WINDOW = 10000;
  const SLOW_MS = 250;                 // コールバック1回がこれより長いと「遅い」と数える
  const LOG_RATE = 100;                // 1秒あたりに記録できるログ数（超えた分は捨てる）
  function rec(modId) { return MODS[modId] || (MODS[modId] = { id: modId, strict: false, perms: new Set(), manifest: null, errors: [], suspended: false, reason: '', cleanups: [], logs: [], declared: new Set(), limit: null }); }
  // 権限を確認する対象か（宣言したMOD、または利用者が権限を絞った従来のMOD）
  const restricted = m => m.strict || !!m.limit;
  // 実際に使える権限 = 宣言した権限 ∩ 利用者が許可した権限（従来のMODは、利用者が許可した権限だけ）
  function applyPerms(m) { m.perms = new Set(m.strict ? [...m.declared].filter(p => !m.limit || m.limit.has(p)) : (m.limit ? [...m.limit] : [])); }
  // 利用者が許可した権限の保存（MOD一覧の「権限」から変える）
  const GRANTS_KEY = 'wamModGrants';
  const loadGrants = () => { try { const o = JSON.parse(localStorage.getItem(GRANTS_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  const saveGrants = o => { try { localStorage.setItem(GRANTS_KEY, JSON.stringify(o)); } catch (e) { /* noop */ } };
  function addLog(modId, level, msg) {
    const m = rec(modId);
    // ログの出しすぎ（無限ループなど）で画面やメモリを潰さないよう、1秒あたりの件数を絞る
    const sec = Math.floor(Date.now() / 1000);
    if (m._logSec !== sec) { m._logSec = sec; m._logN = 0; if (m._logDropped) { const n = m._logDropped; m._logDropped = 0; m.logs.push({ t: Date.now(), level: 'warn', msg: 'ログが多すぎるため ' + n + ' 件を省略しました' }); } }
    if (++m._logN > LOG_RATE) { m._logDropped = (m._logDropped || 0) + 1; return; }
    m.logs.push({ t: Date.now(), level, msg: String(msg) });
    if (m.logs.length > LOG_MAX) m.logs.shift();
    (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)('[MOD ' + modId + ']', msg);
  }
  function suspend(modId, reason) {
    const m = rec(modId);
    if (m.suspended) return;
    m.suspended = true; m.reason = reason;
    m.cleanups.splice(0).forEach(off => { try { off(); } catch (e) { /* noop */ } });
    addLog(modId, 'error', 'MODを停止しました: ' + reason);
    if (typeof toast === 'function') toast('ti-alert-triangle', 'MOD「' + modId + '」をエラーのため停止しました（MOD一覧で確認・再読み込みで復帰）', 'warn');
    if (typeof LoadedZipMods !== 'undefined') { const z = LoadedZipMods.find(x => x.id === modId); if (z) z._suspended = reason; }
  }
  function report(modId, err, where) {
    const m = rec(modId), now = Date.now();
    addLog(modId, 'error', (where ? where + ': ' : '') + (err && err.message || err));
    m.errors = m.errors.filter(t => now - t < ERR_WINDOW); m.errors.push(now);
    if (m.errors.length >= ERR_LIMIT) suspend(modId, 'エラーが短時間に' + ERR_LIMIT + '回続きました');
  }
  // MODのコールバックを守る。同期の例外・非同期の失敗（Promiseのreject）・極端に遅い処理を、MODごとに数える
  // 購読の解除関数を預かる。権限が外されたら、その権限で作った購読をすぐ解除する
  function pushCleanup(modId, off, perms) { const f = () => off(); f.perms = perms; rec(modId).cleanups.push(f); }
  // MOD一覧の「権限」から呼ぶ。list = 許可する権限の配列、null で初期状態（宣言どおり／従来のMODは制限なし）
  function setGrants(modId, list) {
    const m = rec(modId), all = loadGrants();
    const valid = Array.isArray(list) ? list.filter(x => PERM_LABELS[x]) : null;
    const full = m.strict ? [...m.declared] : Object.keys(PERM_LABELS);
    // すべて許可なら「制限なし」と同じなので、記録を消す
    if (!valid || full.every(p => valid.includes(p))) { delete all[modId]; m.limit = null; } else { all[modId] = valid; m.limit = new Set(valid); }
    saveGrants(all); applyPerms(m);
    // 外した権限で作った購読は、すぐ解除する（UIの部品などは再読み込みで消える）
    const keep = [];
    m.cleanups.forEach(f => { if ((f.perms || []).some(p => !m.perms.has(p) && restricted(m))) { try { f(); } catch (e) { /* noop */ } } else keep.push(f); });
    m.cleanups = keep;
    addLog(modId, 'info', '権限を変更しました: ' + ([...m.perms].join(', ') || 'なし'));
    return permInfo(modId);
  }
  function permInfo(modId) {
    const m = rec(modId);
    return { strict: m.strict, declared: m.strict ? [...m.declared] : Object.keys(PERM_LABELS), granted: m.strict || m.limit ? [...m.perms] : Object.keys(PERM_LABELS), restricted: restricted(m) && (!!m.limit) };
  }

  const guard = (modId, fn, where) => {
    const wrapped = function () {
      if (rec(modId).suspended) return undefined;
      const t0 = performance.now();
      try {
        const out = fn.apply(this, arguments);
        if (out && typeof out.then === 'function') { out.then(undefined, err => report(modId, err, where + '（非同期）')); }
        else slowCheck(modId, t0, where);
        return out;
      } catch (err) { report(modId, err, where); return undefined; }
    };
    wrapped.__modOrig = fn.__modOrig || fn;   // 書き出しに埋め込む関数のソースを取るため
    return wrapped;
  };
  function slowCheck(modId, t0, where) {
    const ms = performance.now() - t0;
    if (ms > SLOW_MS) report(modId, new Error('処理に ' + Math.round(ms) + 'ms かかりました（画面が固まる原因になります）'), where);
  }
  const guardProps = (modId, obj, where) => {
    if (!obj || typeof obj !== 'object') return typeof obj === 'function' ? guard(modId, obj, where) : obj;
    Object.keys(obj).forEach(k => { if (typeof obj[k] === 'function') obj[k] = guard(modId, obj[k], where + '.' + k); });
    return obj;
  };

  const nsOk = (modId, id) => typeof id === 'string' && (id === modId || id.startsWith(modId + '_') || id.startsWith(modId + '.') || id.startsWith(modId + ':') || id.startsWith(modId + '-')
    || id.startsWith('mod_' + modId + '_') || id.startsWith('mod_' + modId + '.') || id.startsWith('mod_' + modId + ':'));
  function need(modId, perm, what) {
    const m = rec(modId);
    if (!restricted(m) || !perm || m.perms.has(perm)) return;
    const msg = m.strict && m.declared.has(perm)
      ? 'この操作（' + what + '）は、利用者が権限「' + perm + '」を許可していないため使えません（MOD一覧の「権限」で変えられます）'
      : m.strict ? 'この操作（' + what + '）には権限「' + perm + '」が必要です。mod.json の permissions に追加してください'
      : 'この操作（' + what + '）は、利用者が権限「' + perm + '」を許可していないため使えません（MOD一覧の「権限」で変えられます）';
    addLog(modId, 'error', msg);
    const e = new Error('MOD「' + modId + '」: ' + msg); e.name = 'ModPermissionError'; throw e;
  }
  function needNs(modId, id, what) {
    if (!rec(modId).strict) return;
    if (!nsOk(modId, id)) {
      const msg = what + ' の id「' + id + '」は、MOD名「' + modId + '」で始めてください（例: ' + modId + '_xxx / mod_' + modId + '_xxx）';
      addLog(modId, 'error', msg); const e = new Error('MOD「' + modId + '」: ' + msg); e.name = 'ModNamespaceError'; throw e;
    }
  }

  // ── 読み取り専用の複製 ───────────────────────────────────
  // 「図形を読む」権限だけのMODに本物のオブジェクトを渡すと、書き換えられてしまう。
  // 書き込み権限のない（権限を宣言した）MODには、読んだ結果を複製して渡す。
  const readOnly = modId => { const m = rec(modId); return restricted(m) && !m.perms.has('shapes.write'); };
  function snap(v, depth, seen) {
    if (v == null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
    if (typeof Node !== 'undefined' && v instanceof Node) return undefined;
    if (depth > 8 || seen.has(v)) return undefined;
    seen.add(v);
    const out = Array.isArray(v) ? v.map(x => snap(x, depth + 1, seen)) : Object.fromEntries(Object.keys(v).map(k => [k, snap(v[k], depth + 1, seen)]));
    seen.delete(v);
    return out;
  }
  const view = (modId, v) => (readOnly(modId) ? snap(v, 0, new Set()) : v);
  const SCENE_READ_FNS = new Set(['find', 'get', 'getGroupMembers', 'getSelection']);

  // ── MOD専用の窓口 ────────────────────────────────────────
  // 窓口を通した「代入・削除・定義」。本物のAPIを他のMODごと書き換えられないようにする
  function blockWrite(modId, name) {
    const m = rec(modId);
    if (m.strict) {
      const msg = 'API「' + name + '」は書き換えられません（本体のAPIは全MODで共有されています）';
      addLog(modId, 'error', msg); const e = new Error('MOD「' + modId + '」: ' + msg); e.name = 'ModPermissionError'; throw e;
    }
    addLog(modId, 'warn', 'API「' + name + '」を書き換えました（権限を宣言していない従来のMODなので許可。permissions を宣言すると禁止されます）');
  }
  const writeTraps = (modId, prefix, extra) => ({
    set(t, prop, val) {
      const key = String(prop);
      if (key in t) { blockWrite(modId, prefix + key); return Reflect.set(t, prop, val); }
      if (rec(modId).strict) { extra[key] = val; return true; }   // 新しい名前はそのMOD専用の置き場へ
      return Reflect.set(t, prop, val);
    },
    defineProperty(t, prop, desc) { if (String(prop) in t) blockWrite(modId, prefix + String(prop)); return Reflect.defineProperty(t, prop, desc); },
    deleteProperty(t, prop) { if (String(prop) in t) blockWrite(modId, prefix + String(prop)); return Reflect.deleteProperty(t, prop); }
  });
  function logApi(modId) {
    const f = lv => (...a) => addLog(modId, lv, a.map(x => (typeof x === 'string' ? x : (() => { try { return JSON.stringify(x); } catch (e) { return String(x); } })())).join(' '));
    return { debug: f('debug'), info: f('info'), warn: f('warn'), error: f('error') };
  }
  function nestedScoped(modId, name, obj) {
    const bound = (name === 'blocks' || name === 'settings' || name === 'tabs') && obj._bind ? obj._bind(modId) : null;
    const extra = {};
    return new Proxy(obj, {
      ...writeTraps(modId, name + '.', extra),
      get(t, prop) {
        if (typeof prop === 'string' && prop in extra && !(prop in t)) return extra[prop];
        const v = t[prop];
        if (typeof prop === 'symbol' || typeof v !== 'function') return v;
        if (name === 'blocks' && bound && bound[prop]) {
          return (...a) => { need(modId, 'blocks', 'blocks.' + prop); if (['registerCategory', 'register'].includes(prop)) needNs(modId, a[0], 'blocks.' + prop); return bound[prop](...a.map((x, i) => (i === 1 && x && typeof x === 'object' ? guardSpec(modId, x) : x))); };
        }
        if (name === 'tabs' && bound && bound[prop]) {
          return (...a) => {
            need(modId, NESTED_PERM.tabs(prop), 'tabs.' + prop);
            if (rec(modId).suspended) return undefined;
            if (prop === 'register') { needNs(modId, a[0] && a[0].id, 'tabs.register'); if (a[0] && typeof a[0] === 'object') a[0] = guardSpec(modId, { ...a[0] }); }
            if (prop === 'onChange' && typeof a[0] === 'function') a[0] = guard(modId, a[0], 'tabs.onChange');
            const out = bound[prop](...a);
            if (prop === 'register' && out === true) { const tid = a[0].id; pushCleanup(modId, () => bound.unregister(tid), ['tabs']); }
            if (prop === 'onChange' && typeof out === 'function') pushCleanup(modId, out, ['events']);
            return out;
          };
        }
        if (name === 'settings' && bound && bound[prop]) {
          return (...a) => {
            if (rec(modId).suspended) return undefined;
            if (prop === 'onChange' && typeof a[0] === 'function') a[0] = guard(modId, a[0], 'settings.onChange');
            const out = bound[prop](...a);
            if (prop === 'onChange' && typeof out === 'function') pushCleanup(modId, out, []);
            return out;
          };
        }
        return function (...a) {
          const perm = NESTED_PERM[name] ? NESTED_PERM[name](prop) : null;
          if (name === 'physics' && prop === 'on') { need(modId, 'physics', 'physics.on'); need(modId, 'events', 'physics.on'); }
          else need(modId, perm, name + '.' + prop);
          if (name === 'data' && restricted(rec(modId)) && typeof a[0] === 'string' && a[0] !== modId && !rec(modId).perms.has('data.others')) need(modId, 'data.others', 'data.' + prop + '（他のMODのデータ）');
          if (rec(modId).suspended) return undefined;
          if (name === 'physics' && prop === 'on' && typeof a[1] === 'function') a[1] = guard(modId, a[1], 'physics.on');
          if (name === 'data' && prop === 'registerMigration' && a[1] && typeof a[1].migrate === 'function') a[1] = { ...a[1], migrate: guard(modId, a[1].migrate, 'data.migrate') };
          const out = v.apply(t, a);
          if (name === 'physics' && prop === 'on' && typeof out === 'function') pushCleanup(modId, out, ['physics', 'events']);
          return name === 'scene' && SCENE_READ_FNS.has(prop) ? view(modId, out) : out;
        };
      }
    });
  }
  const guardSpec = (modId, spec) => { Object.keys(spec).forEach(k => { if (typeof spec[k] === 'function') spec[k] = guard(modId, spec[k], 'block.' + k); }); return spec; };

  function scopedApi(modId) {
    const m = rec(modId);
    const nested = {}, extra = {};
    return new Proxy(real, {
      ...writeTraps(modId, 'AnimationApp.', extra),
      get(t, prop) {
        if (prop === 'modId') return modId;
        if (typeof prop === 'string' && prop in extra && !(prop in t)) return extra[prop];
        if (prop === 'log') return nested.log || (nested.log = logApi(modId));
        if (typeof prop === 'symbol') return t[prop];
        const v = t[prop];
        if (NESTED_PERM[prop] && v && typeof v === 'object') return nested[prop] || (nested[prop] = nestedScoped(modId, prop, v));
        if (typeof v !== 'function') return v;
        return function (...a) {
          if (m.strict && !FREE_TOP.has(prop) && !(prop in TOP_PERM) && !prop.startsWith('_')) {
            const msg = 'API「' + prop + '」は権限の分類がないため、permissions を宣言したMODからは使えません'; addLog(modId, 'error', msg); throw new Error('MOD「' + modId + '」: ' + msg);
          }
          need(modId, TOP_PERM[prop], prop);
          if (m.suspended && !FREE_TOP.has(prop)) return undefined;
          if (NS_CHECKED[prop]) needNs(modId, NS_CHECKED[prop](a[0]), prop);
          if (prop === 'registerShapeType' || prop === 'registerTriggerBlock' || prop === 'registerActionBlock') needNs(modId, a[0], prop);
          // MODが渡すコールバックは例外を捕まえて、MODごとに数える
          if (/^register(Tool|Brush|UI|FileMenuItem|ThreeRenderer)$/.test(prop)) a[0] = guardProps(modId, a[0], prop);
          else if (prop === 'registerShapeType') a[1] = guardProps(modId, a[1], prop);
          else if (prop === 'registerTriggerBlock' || prop === 'registerActionBlock') a[1] = guardProps(modId, a[1], prop);
          else if (['on', 'once'].includes(prop) && typeof a[1] === 'function') {
            const g = guard(modId, a[1], prop + '(' + a[0] + ')');
            a[1] = function (ev) { return g.call(this, view(modId, ev)); };   // 書き込み権限のないMODには複製を渡す
          }
          const out = v.apply(t, a);
          if (['on', 'once'].includes(prop) && typeof out === 'function') pushCleanup(modId, out, ['events']);
          return TOP_PERM[prop] === 'shapes.read' ? view(modId, out) : out;
        };
      }
    });
  }

  // main.js を実行している間だけ、window.AnimationApp をそのMODの窓口にする
  function runAsMod(modId, fn) {
    const scoped = scopedApi(modId);
    const desc = Object.getOwnPropertyDescriptor(window, 'AnimationApp');
    Object.defineProperty(window, 'AnimationApp', { configurable: true, enumerable: true, get: () => scoped, set: () => {} });
    try { return fn(scoped); }
    finally { Object.defineProperty(window, 'AnimationApp', desc && 'value' in desc ? desc : { configurable: true, enumerable: true, writable: true, value: real }); }
  }

  // ── mod.json の検査 ─────────────────────────────────────
  function normalizeDeps(d) {
    if (!d) return {};
    if (Array.isArray(d)) return Object.fromEntries(d.map(x => [String(x), '*']));
    if (typeof d === 'object') return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v || '*')]));
    return {};
  }
  function validatePermissions(p) {
    if (p === undefined) return { strict: false, list: [], unknown: [] };
    if (!Array.isArray(p)) return { error: 'permissions は文字列の配列で書いてください' };
    const unknown = p.filter(x => !PERM_LABELS[x]);
    return { strict: true, list: p.filter(x => PERM_LABELS[x]), unknown };
  }
  // 入れられるか／起動してよいか。installed: 入っていて有効なMOD [{id, version}]
  function checkManifest(manifest, installed) {
    const p = validatePermissions(manifest.permissions);
    if (p.error) return { ok: false, reason: p.error };
    if (manifest.isolation != null) {
      if (manifest.isolation !== 'sandbox') return { ok: false, reason: 'isolation は "sandbox" だけ指定できます' };
      if (!p.strict) return { ok: false, reason: 'isolation: "sandbox" のMODは、使う操作を permissions で宣言してください' };
      if (p.list.includes('network')) return { ok: false, reason: 'サンドボックスのMODは通信できないため、権限 network は使えません' };
    }
    if (p.unknown.length) return { ok: false, reason: '未知の権限があります: ' + p.unknown.join(', ') + '（使える権限: ' + Object.keys(PERM_LABELS).join(', ') + '）' };
    if (manifest.apiVersion != null && !satisfies(API_VERSION, manifest.apiVersion)) {
      return { ok: false, reason: 'このMODは MOD API「' + manifest.apiVersion + '」を必要としますが、この本体のMOD APIは ' + API_VERSION + ' です' };
    }
    const deps = normalizeDeps(manifest.dependencies);
    for (const [id, range] of Object.entries(deps)) {
      const have = (installed || []).find(x => x.id === id);
      if (!have) return { ok: false, reason: '依存するMOD「' + id + '」が入っていない（または有効でない）ため動かせません' };
      if (have.version != null && !satisfies(have.version, range)) return { ok: false, reason: '依存するMOD「' + id + '」のバージョンが合いません（必要: ' + range + '、いま: ' + have.version + '）' };
    }
    return { ok: true, strict: p.strict, permissions: p.list, dependencies: deps };
  }
  // 依存先が先になる順に並べる。循環や欠けは後ろへ回し、検査で理由が付く
  function sortByDependencies(records) {
    const byId = new Map(records.map(r => [r.manifest.id, r])), out = [], state = new Map();
    const visit = r => {
      const id = r.manifest.id; if (state.get(id) === 2) return; if (state.get(id) === 1) { r.__cycle = true; return; }
      state.set(id, 1);
      Object.keys(normalizeDeps(r.manifest.dependencies)).forEach(d => { const x = byId.get(d); if (x) visit(x); });
      state.set(id, 2); out.push(r);
    };
    records.forEach(visit);
    return out;
  }
  function dependentsOf(id) {
    return (typeof LoadedZipMods !== 'undefined' ? LoadedZipMods : []).filter(m => m.id !== id && Object.keys(normalizeDeps(m.dependencies)).includes(id)).map(m => m.id);
  }
  function register(manifest) {
    const m = rec(manifest.id);
    const p = validatePermissions(manifest.permissions);
    m.manifest = manifest; m.strict = !!p.strict; m.declared = new Set(p.list || []);
    const g = loadGrants()[manifest.id]; m.limit = Array.isArray(g) ? new Set(g.filter(x => PERM_LABELS[x])) : null;
    applyPerms(m);
    m.suspended = false; m.reason = ''; m.errors = [];
    addLog(manifest.id, 'info', '読み込み開始（' + (m.strict ? '権限: ' + ([...m.perms].join(', ') || 'なし') : m.limit ? '権限の宣言なし。利用者が許可した権限: ' + ([...m.perms].join(', ') || 'なし') : '権限の宣言なし＝従来どおり全機能') + (m.strict && m.limit && m.perms.size < m.declared.size ? '。利用者が外した権限: ' + [...m.declared].filter(x => !m.perms.has(x)).join(', ') : '') + '）');
    return m;
  }

  // 公開（本体・loader用の内部入口と、MOD向けの参照API）
  real._modLog = addLog;
  real._modError = report;
  real.getModInfo = id => { const m = MODS[id]; return m ? { id, strict: m.strict, permissions: [...m.perms], declaredPermissions: [...m.declared], restricted: restricted(m), suspended: m.suspended, reason: m.reason, errorCount: m.errors.length, logCount: m.logs.length } : null; };
  real.getModLogs = id => (MODS[id] ? MODS[id].logs.map(x => ({ ...x })) : []);
  real.listMods = () => Object.keys(MODS);
  // 「このAPIを呼ぶのに必要な権限」を返す（AIが作ったMODに、必要最小限の権限を割り当てるために使う）。path は 'addShape' や 'physics.on'
  function permsForPath(path) {
    const [a, b] = String(path).split('.');
    if (!b) return TOP_PERM[a] ? [TOP_PERM[a]] : [];
    if (!NESTED_PERM[a]) return [];
    if (a === 'physics' && b === 'on') return ['physics', 'events'];
    const p = NESTED_PERM[a](b);
    return p ? [p] : [];
  }
  window.mlcModGuard = { API_VERSION, PERM_LABELS, permsForPath, satisfies, checkManifest, sortByDependencies, dependentsOf, register, runAsMod, scopedApi, info: id => MODS[id] || null, normalizeDeps, suspend, report, setGrants, permInfo, addCleanup: (id, fn) => pushCleanup(id, fn, []), compareVersions: (a, b) => { const x = parseV(a), y = parseV(b); return x && y ? Math.sign(cmp([x[0], x[1] || 0, x[2] || 0], [y[0], y[1] || 0, y[2] || 0])) : null; } };
})();
