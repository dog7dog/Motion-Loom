// ══════════════════════════════════════════════════════════════
// MOD API: タブ（AnimationApp.tabs）
//   画面上部のタブ（デザイン / コーディング / テキストエディタ / キャンバス）に、MODが独自のタブを足せます。
//   足したタブを開くと、画面いっぱいの専用の場所（コンテナ）が出るので、そこに好きな画面を作れます。
//
//     tabs.register({ id, title, icon, tooltip, after, render(container), onShow(container, info), onHide(container) })
//     tabs.unregister(id)        自分が足したタブを消す（開いていたらデザインに戻る）
//     tabs.open(id)              タブを開く（組み込みのタブも可: 'design' 'coding' 'editor' 'canvas'）
//     tabs.getActive()           いま開いているタブの id
//     tabs.list()                組み込みと独自のタブの一覧
//     tabs.onChange(fn)          タブが切り替わったとき fn({ id, previous })。解除する関数を返す
//     tabs.getContainer(id)      自分が足したタブのコンテナ（DOM）
//
//   render は初めて開くときに1回、onShow は開くたび、onHide は離れるたびに呼ばれます。
//   独自のタブを開いている間は、デザイン画面のショートカットは効きません（コーディング等と同じ）。
// ══════════════════════════════════════════════════════════════
(function () {
  const BUILTIN = ['design', 'coding', 'editor', 'canvas'];
  const ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
  const TABS = new Map();   // id -> { id, owner, title, icon, btn, panel, body, rendered, spec }
  const bar = () => document.getElementById('view-tabs');
  const active = () => document.body.dataset.view || 'design';
  const fail = (modId, where, err) => { if (window.AnimationApp && AnimationApp._modError && modId) AnimationApp._modError(modId, err, where); else console.error('[MOD tabs] ' + where, err); };
  const call = (t, fn, where, ...a) => { if (typeof fn !== 'function') return; try { return fn.apply(t.spec, a); } catch (err) { fail(t.owner, 'tabs.' + where, err); } };

  function register(owner, spec) {
    if (!spec || typeof spec !== 'object') throw new TypeError('tabs.register({ id, title, ... }) の形で指定してください');
    const id = spec.id;
    if (typeof id !== 'string' || !ID_RE.test(id)) throw new TypeError('タブの id は英字から始まる半角の英数字・_・- で、64文字以内にしてください');
    if (BUILTIN.includes(id)) throw new TypeError('「' + id + '」は組み込みのタブの id です');
    if (TABS.has(id)) return false;
    const host = bar(); if (!host) return false;
    const title = typeof spec.title === 'string' && spec.title.trim() ? spec.title.trim().slice(0, 30) : id;
    const icon = /^ti-[a-z0-9-]{1,40}$/.test(spec.icon || '') ? spec.icon : 'ti-puzzle';

    const btn = document.createElement('button');
    btn.className = 'view-tab'; btn.type = 'button'; btn.dataset.modTab = id;
    if (spec.tooltip) btn.title = String(spec.tooltip).slice(0, 200);
    const i = document.createElement('i'); i.className = 'ti ' + icon; btn.appendChild(i);
    btn.appendChild(document.createTextNode(' ' + title));
    btn.addEventListener('click', () => window.mpShowView && window.mpShowView(id));
    const prev = typeof spec.after === 'string' ? host.querySelector('[data-view="' + CSS.escape(spec.after) + '"], [data-mod-tab="' + CSS.escape(spec.after) + '"]') : null;
    if (prev) prev.after(btn); else host.appendChild(btn);

    const panel = document.createElement('div');
    panel.className = 'mod-tab-panel'; panel.dataset.modTabPanel = id;
    const body = document.createElement('div'); body.className = 'mod-tab-body'; panel.appendChild(body);
    document.body.appendChild(panel);

    TABS.set(id, { id, owner: owner || '', title, icon, btn, panel, body, rendered: false, spec });
    return true;
  }

  function open(id) {
    if (!BUILTIN.includes(id) && !TABS.has(id)) return false;
    if (typeof window.mpShowView !== 'function') return false;
    window.mpShowView(id);
    return active() === id;
  }

  function unregister(owner, id) {
    const t = TABS.get(id);
    if (!t || t.owner !== (owner || '')) return false;
    if (active() === id) open('design');
    TABS.delete(id);
    t.btn.remove(); t.panel.remove();
    return true;
  }

  // showView（editor.js）から呼ばれる。いま開くタブ（独自でなければ null）に合わせて、独自タブの表示を切り替える
  function apply(nextId, prevId) {
    TABS.forEach(t => {
      const on = t.id === nextId;
      t.btn.classList.toggle('active', on);
      t.panel.classList.toggle('active', on);
    });
    const was = TABS.get(prevId), now = nextId ? TABS.get(nextId) : null;
    if (was && was !== now) call(was, was.spec.onHide, 'onHide', was.body);
    if (now) {
      if (!now.rendered) { now.rendered = true; call(now, now.spec.render, 'render', now.body); }
      if (now !== was) call(now, now.spec.onShow, 'onShow', now.body, { id: now.id, previous: prevId });
    }
  }

  const builtinInfo = id => {
    const b = document.getElementById('tab-' + id);
    return { id, title: b ? b.textContent.trim() : id, icon: b && b.querySelector('i') ? (b.querySelector('i').className.match(/ti-[a-z0-9-]+/) || [''])[0] : '', builtin: true, owner: '' };
  };
  function list() {
    const cur = active();
    return BUILTIN.map(builtinInfo).concat([...TABS.values()].map(t => ({ id: t.id, title: t.title, icon: t.icon, builtin: false, owner: t.owner })))
      .map(x => ({ ...x, active: x.id === cur }));
  }
  function onChange(fn) {
    if (typeof fn !== 'function') throw new TypeError('onChange(fn) には関数を渡してください');
    return window.AnimationApp.on('tabChange', fn);
  }
  const container = (owner, id) => { const t = TABS.get(id); return t && t.owner === (owner || '') ? t.body : null; };

  const tabs = {
    register: spec => register('', spec),
    unregister: id => unregister('', id),
    open, getActive: active, list, onChange,
    getContainer: id => container('', id),
    // 窓口（guard.js）用: 持ち主（MOD）を自動で入れた版
    _bind(modId) {
      return {
        register: spec => register(modId, spec), unregister: id => unregister(modId, id),
        open, getActive: active, list, onChange, getContainer: id => container(modId, id)
      };
    },
    _removeOwned(modId) { [...TABS.values()].filter(t => t.owner === modId).forEach(t => unregister(modId, t.id)); }
  };

  window.mlcModTabs = { has: id => TABS.has(id), apply, list };
  window.AnimationApp.tabs = tabs;
})();
