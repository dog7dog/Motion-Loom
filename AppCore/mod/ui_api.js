// ══════════════════════════════════════════════════════════════
// MODの設定とダイアログ: window.AnimationApp.settings / window.AnimationApp.dialog
//
//   settings … MODの設定項目を宣言すると、MOD一覧に「設定」ボタンが出て、本体のデザインで編集できる。
//              値は利用者のブラウザ（localStorage）に、MODごとに保存される（作品ファイルには入らない）。
//              作品ごとに持たせたいデータは api.data を使う。
//   dialog   … alert / confirm / prompt / form。window.alert などの代わりに、アプリのデザインで出す。
//
//   どちらも「modId を最初の引数に取る」形が本体のAPIで、MODの窓口（guard.js）を通すと modId は自動で入る
//   （api.settings.get('key') のように書ける）。
// ══════════════════════════════════════════════════════════════
(function () {
  const KEY = 'wamModSettings';
  const TYPES = ['boolean', 'number', 'range', 'string', 'select', 'color'];
  const declared = Object.create(null);   // modId -> { title, fields:[...] }
  const listeners = Object.create(null);  // modId -> Set<fn>
  const esc = s => (window.mlcEscapeHtml ? mlcEscapeHtml(s) : String(s));

  function loadAll() { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  function saveAll(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 保存できなくても動作は続ける */ } }
  const idOk = id => typeof id === 'string' && id && !['__proto__', 'constructor', 'prototype'].includes(id);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // 項目の宣言を検査して整える。おかしい項目は理由つきで例外にする
  function normalizeField(f, i) {
    if (!f || typeof f !== 'object') throw new TypeError('fields[' + i + '] はオブジェクトで指定してください');
    if (typeof f.key !== 'string' || !f.key || ['__proto__', 'constructor', 'prototype'].includes(f.key)) throw new TypeError('fields[' + i + '].key は文字列で指定してください（__proto__ などは使えません）');
    const type = f.type || (typeof f.default === 'boolean' ? 'boolean' : typeof f.default === 'number' ? 'number' : 'string');
    if (!TYPES.includes(type)) throw new TypeError('fields[' + i + '].type「' + type + '」は使えません（' + TYPES.join(' / ') + '）');
    const out = { key: f.key, type, label: String(f.label != null ? f.label : f.key), description: f.description ? String(f.description) : '' };
    if (type === 'number' || type === 'range') {
      out.min = Number.isFinite(f.min) ? f.min : (type === 'range' ? 0 : undefined);
      out.max = Number.isFinite(f.max) ? f.max : (type === 'range' ? 100 : undefined);
      out.step = Number.isFinite(f.step) && f.step > 0 ? f.step : undefined;
    }
    if (type === 'select') {
      if (!Array.isArray(f.options) || !f.options.length) throw new TypeError('fields[' + i + '].options に選択肢を1つ以上書いてください');
      out.options = f.options.map(o => (o && typeof o === 'object' ? { value: o.value, label: String(o.label != null ? o.label : o.value) } : { value: o, label: String(o) }));
    }
    if (type === 'string') out.maxLength = Number.isInteger(f.maxLength) && f.maxLength > 0 ? Math.min(f.maxLength, 10000) : 1000;
    out.default = f.default !== undefined ? coerce(out, f.default) : defaultOf(out);
    return out;
  }
  function defaultOf(f) {
    switch (f.type) {
      case 'boolean': return false;
      case 'number': case 'range': return f.min != null ? f.min : 0;
      case 'select': return f.options[0].value;
      case 'color': return '#ffffff';
      default: return '';
    }
  }
  // 型と範囲に合わせて値を整える（範囲外は丸める、型違いは変換する）
  function coerce(f, v) {
    switch (f.type) {
      case 'boolean': return v === true || v === 'true' || v === 1;
      case 'number': case 'range': {
        let n = Number(v); if (!Number.isFinite(n)) n = defaultOf(f);
        if (f.min != null) n = Math.max(f.min, n);
        if (f.max != null) n = Math.min(f.max, n);
        if (f.step) { const base = f.min != null ? f.min : 0; n = base + Math.round((n - base) / f.step) * f.step; n = Number(n.toFixed(10)); if (f.max != null) n = Math.min(f.max, n); }
        return n;
      }
      case 'select': { const hit = f.options.find(o => o.value === v || String(o.value) === String(v)); return hit ? hit.value : f.options[0].value; }
      case 'color': return /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v).toLowerCase() : '#ffffff';
      default: return String(v == null ? '' : v).slice(0, f.maxLength || 1000);
    }
  }
  const fieldOf = (modId, key) => (declared[modId] ? declared[modId].fields.find(f => f.key === key) : null);
  function valueOf(modId, key) {
    const f = fieldOf(modId, key), saved = loadAll()[modId];
    if (saved && own(saved, key)) return f ? coerce(f, saved[key]) : saved[key];
    return f ? f.default : undefined;
  }
  function notify(modId, key, value, old) {
    (listeners[modId] ? [...listeners[modId]] : []).forEach(fn => { try { fn({ key, value, oldValue: old, modId }); } catch (e) { if (window.AnimationApp && AnimationApp._modError) AnimationApp._modError(modId, e, 'settings.onChange'); else console.error(e); } });
  }
  function setValue(modId, key, val) {
    const f = fieldOf(modId, key);
    let v = f ? coerce(f, val) : val;
    if (!f) { if (v === undefined) throw new TypeError('undefined は保存できません（reset で消せます）'); try { v = JSON.parse(JSON.stringify(v)); } catch (e) { throw new TypeError('JSONにできない値は保存できません'); } }
    const old = valueOf(modId, key);
    const all = loadAll(); const mine = all[modId] && typeof all[modId] === 'object' ? all[modId] : (all[modId] = {});
    mine[key] = v; saveAll(all);
    if (JSON.stringify(old) !== JSON.stringify(v)) notify(modId, key, v, old);
    return v;
  }

  // 設定項目から入力欄を作る（dialog.form と settings.open の共通部分）
  function formHtml(fields, values) {
    const rows = fields.map((f, i) => {
      const id = 'mlc-form-' + i, v = values[f.key];
      let input;
      if (f.type === 'boolean') input = '<input type="checkbox" id="' + id + '"' + (v ? ' checked' : '') + '>';
      else if (f.type === 'select') input = '<select class="mlc-input" id="' + id + '">' + f.options.map(o => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(v) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select>';
      else if (f.type === 'range') input = '<input type="range" id="' + id + '" min="' + f.min + '" max="' + f.max + '" step="' + (f.step || 1) + '" value="' + esc(v) + '" style="flex:1"><output style="min-width:3em;text-align:right">' + esc(v) + '</output>';
      else if (f.type === 'number') input = '<input class="mlc-input" type="number" id="' + id + '"' + (f.min != null ? ' min="' + f.min + '"' : '') + (f.max != null ? ' max="' + f.max + '"' : '') + (f.step ? ' step="' + f.step + '"' : '') + ' value="' + esc(v) + '" style="width:8em">';
      else if (f.type === 'color') input = '<input type="color" id="' + id + '" value="' + esc(v) + '">';
      else input = '<input class="mlc-input" type="text" id="' + id + '" maxlength="' + f.maxLength + '" value="' + esc(v) + '" autocomplete="off" spellcheck="false" style="width:100%">';
      return '<div style="margin:0 0 12px"><label for="' + id + '" style="display:block;margin-bottom:4px;font-weight:600">' + esc(f.label) + '</label><div style="display:flex;align-items:center;gap:8px">' + input + '</div>'
        + (f.description ? '<div style="opacity:.7;font-size:12px;margin-top:3px">' + esc(f.description) + '</div>' : '') + '</div>';
    }).join('');
    return '<div class="mlc-form">' + rows + '</div>';
  }
  function readForm(overlay, fields) {
    const out = {};
    fields.forEach((f, i) => { const el = overlay.querySelector('#mlc-form-' + i); out[f.key] = coerce(f, f.type === 'boolean' ? el.checked : el.value); });
    return out;
  }
  function openForm({ title, message, fields, values, okLabel }) {
    let captured = null;
    return mlcDialog({
      title: title || '設定',
      html: (message ? '<p style="margin:0 0 12px">' + esc(message).replace(/\n/g, '<br>') + '</p>' : '') + formHtml(fields, values),
      buttons: [{ label: 'キャンセル', value: null, cancel: true }, { label: okLabel || 'OK', value: '__ok__', kind: 'primary', onClick: ov => { captured = readForm(ov, fields); } }],
      onOpen: ov => {
        ov.querySelectorAll('input[type=range]').forEach(r => r.addEventListener('input', () => { const o = r.parentNode.querySelector('output'); if (o) o.textContent = r.value; }));
        const first = ov.querySelector('.mlc-form input, .mlc-form select'); if (first) setTimeout(() => first.focus(), 10);
      }
    }).then(v => (v === '__ok__' ? captured : null));
  }

  // ── 公開: settings（modId を最初の引数に取る）──────────────
  const settings = {
    declare(modId, schema, opts) {
      if (!idOk(modId)) throw new TypeError('modId は文字列で指定してください');
      const arr = Array.isArray(schema) ? schema : (schema && Array.isArray(schema.fields) ? schema.fields : null);
      if (!arr) throw new TypeError('設定項目は配列で指定してください: [{ key, type, label, default, ... }]');
      const fields = arr.map(normalizeField);
      const keys = new Set(); fields.forEach(f => { if (keys.has(f.key)) throw new TypeError('key「' + f.key + '」が重複しています'); keys.add(f.key); });
      declared[modId] = { title: (opts && opts.title) || (schema && schema.title) || '', fields };
      return fields.length;
    },
    has: modId => !!declared[modId],
    getSchema: modId => (declared[modId] ? JSON.parse(JSON.stringify(declared[modId].fields)) : null),
    get(modId, key) { if (!idOk(modId)) throw new TypeError('modId は文字列で指定してください'); return valueOf(modId, key); },
    getAll(modId) {
      if (!idOk(modId)) throw new TypeError('modId は文字列で指定してください');
      const out = {}; (declared[modId] ? declared[modId].fields : []).forEach(f => { out[f.key] = valueOf(modId, f.key); });
      const saved = loadAll()[modId]; if (saved) Object.keys(saved).forEach(k => { if (!(k in out)) out[k] = saved[k]; });
      return out;
    },
    set(modId, key, val) { if (!idOk(modId) || typeof key !== 'string' || !key || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new TypeError('modId と key は文字列で指定してください'); return setValue(modId, key, val); },
    reset(modId, key) {
      if (!idOk(modId)) throw new TypeError('modId は文字列で指定してください');
      const all = loadAll(), mine = all[modId]; if (!mine) return;
      const keys = key === undefined ? Object.keys(mine) : [key];
      keys.forEach(k => { if (own(mine, k)) { const old = valueOf(modId, k); delete mine[k]; const now = (saveAll(all), valueOf(modId, k)); if (JSON.stringify(old) !== JSON.stringify(now)) notify(modId, k, now, old); } });
      if (!Object.keys(mine).length) { delete all[modId]; saveAll(all); }
    },
    onChange(modId, fn) {
      if (!idOk(modId) || typeof fn !== 'function') throw new TypeError('onChange(modId, fn) の形で指定してください');
      (listeners[modId] || (listeners[modId] = new Set())).add(fn);
      return () => { listeners[modId] && listeners[modId].delete(fn); };
    },
    // 設定ダイアログを開く。OKなら変更を保存して {key: value} を返す。キャンセルは null
    async open(modId) {
      if (!idOk(modId)) throw new TypeError('modId は文字列で指定してください');
      const d = declared[modId];
      if (!d) { await mlcAlert({ title: 'MODの設定', message: 'このMODには設定項目がありません。' }); return null; }
      const values = {}; d.fields.forEach(f => { values[f.key] = valueOf(modId, f.key); });
      const r = await openForm({ title: (d.title || modId) + ' の設定', fields: d.fields, values });
      if (r) d.fields.forEach(f => { if (JSON.stringify(r[f.key]) !== JSON.stringify(values[f.key])) setValue(modId, f.key, r[f.key]); });
      return r;
    },
    // 窓口（guard.js）用: modId を自動で入れた版
    _bind(modId) {
      return {
        declare: (schema, opts) => settings.declare(modId, schema, opts),
        has: () => settings.has(modId), getSchema: () => settings.getSchema(modId),
        get: key => settings.get(modId, key), getAll: () => settings.getAll(modId),
        set: (key, val) => settings.set(modId, key, val), reset: key => settings.reset(modId, key),
        onChange: fn => settings.onChange(modId, fn), open: () => settings.open(modId)
      };
    }
  };

  // ── 公開: dialog ─────────────────────────────────────────
  const text = (v, n) => (v == null ? undefined : String(v).slice(0, n || 2000));
  const dialog = {
    alert(opts) { const o = typeof opts === 'string' ? { message: opts } : (opts || {}); return mlcAlert({ title: text(o.title, 200), message: text(o.message) }); },
    confirm(opts) { const o = typeof opts === 'string' ? { message: opts } : (opts || {}); return mlcConfirm({ title: text(o.title, 200), message: text(o.message), okLabel: text(o.okLabel, 50), cancelLabel: text(o.cancelLabel, 50), danger: !!o.danger }); },
    prompt(opts) { const o = typeof opts === 'string' ? { message: opts } : (opts || {}); return mlcPrompt({ title: text(o.title, 200), message: text(o.message), value: text(o.value), placeholder: text(o.placeholder, 200), okLabel: text(o.okLabel, 50) }); },
    // 入力フォーム。fields は settings.declare と同じ書き方。values で初期値を渡す。OKなら {key: value}、キャンセルは null
    form(opts) {
      const o = opts || {};
      if (!Array.isArray(o.fields) || !o.fields.length) return Promise.reject(new TypeError('fields に項目を1つ以上書いてください'));
      const fields = o.fields.map(normalizeField);
      const values = {}; fields.forEach(f => { values[f.key] = o.values && own(o.values, f.key) ? coerce(f, o.values[f.key]) : f.default; });
      return openForm({ title: text(o.title, 200) || '入力', message: text(o.message), fields, values, okLabel: text(o.okLabel, 50) });
    }
  };

  window.AnimationApp.settings = settings;
  window.AnimationApp.dialog = dialog;
})();
