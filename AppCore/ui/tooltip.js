// ══════════════════════════════════════════════════════════════
// 共通ツールチップ
//  ・title / data-tip を持つ要素すべてに、同じ見た目・同じ表示速度のツールチップを出す
//  ・title の末尾にある "Ctrl+Z" "V" 等のショートカット表記を、Mac は ⌘Z、Windows は Ctrl+Z に整える
//  ・実際に存在するショートカットだけを表示する（WAM_TIP_KEYS は events.js の割り当てと対応）
//  ・画面端ではみ出さない。キーボードフォーカスでも表示。Esc・スクロール・クリックで消える
//  ・ブラウザ標準の title は二重表示を避けるため外し、aria-label に写す
// ══════════════════════════════════════════════════════════════
(function () {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const MOD = isMac ? '⌘' : 'Ctrl+';
  const SHIFT = isMac ? '⇧' : 'Shift+';

  // id → 実在するショートカット（titleに書かれていない分の補完）。キー表記は "mod+shift+z" 形式
  const WAM_TIP_KEYS = {
    'redo-btn': 'mod+shift+z'
  };

  function fmtKey(spec) {
    const parts = spec.toLowerCase().split('+').filter(Boolean);
    let out = '';
    parts.forEach((p, i) => {
      const last = i === parts.length - 1;
      if (p === 'mod' || p === 'ctrl' || p === 'cmd' || p === '⌘') out += MOD;
      else if (p === 'shift') out += SHIFT;
      else if (p === 'alt') out += isMac ? '⌥' : 'Alt+';
      else out += last ? (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)) : p;
    });
    return out;
  }

  // "元に戻す Ctrl+Z" / "選択 V" / "選択した図形を削除 (Delete)" → { label, key }
  function parseTitle(raw) {
    let t = String(raw).trim(), key = '';
    let m = t.match(/\s*[（(]\s*((?:Ctrl|Cmd|⌘|Shift|Alt)(?:\s*\+\s*[^\s)）]+)+|Delete|Esc|Enter|[A-Z?])\s*[）)]\s*$/);
    if (!m) m = t.match(/\s+((?:Ctrl|Cmd|⌘)(?:\+[^\s]+)+|[A-Z])$/);
    if (m) { key = m[1].replace(/\s+/g, ''); t = t.slice(0, m.index).trim(); }
    return { label: t, key };
  }

  let tip, timer, cur;
  function ensureTip() {
    if (tip) return tip;
    tip = document.createElement('div');
    tip.id = 'wam-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
    document.body.appendChild(tip);
    return tip;
  }
  function hide() { clearTimeout(timer); cur = null; if (tip) tip.hidden = true; }

  function build(el) {
    const raw = el.dataset.tip;
    if (!raw) return null;
    const { label, key } = parseTitle(raw);
    const id = el.id && WAM_TIP_KEYS[el.id];
    const k = key ? (/^(Delete|Esc|Enter)$/.test(key) ? key : fmtKey(key.replace(/Ctrl|Cmd/g, 'mod'))) : (id ? fmtKey(id) : '');
    return { label, k, desc: el.dataset.tipDesc || '' };
  }

  function show(el) {
    const d = build(el); if (!d) return;
    const t = ensureTip();
    t.innerHTML = '';
    const a = document.createElement('span'); a.className = 'wam-tip-label'; a.textContent = d.label; t.appendChild(a);
    if (d.k) { const kb = document.createElement('kbd'); kb.textContent = d.k; t.appendChild(kb); }
    if (d.desc) { const p = document.createElement('div'); p.className = 'wam-tip-desc'; p.textContent = d.desc; t.appendChild(p); }
    t.hidden = false; t.style.left = '0px'; t.style.top = '0px';
    const r = el.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight, pad = 8;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(pad, Math.min(x, window.innerWidth - w - pad));
    let y = r.bottom + 8;
    if (y + h > window.innerHeight - pad) y = Math.max(pad, r.top - h - 8);
    t.style.left = Math.round(x) + 'px'; t.style.top = Math.round(y) + 'px';
    cur = el;
  }

  // title を data-tip へ移し、aria-label を補う
  function adopt(el) {
    if (!el.getAttribute) return;
    if (el.closest && el.closest('svg, .blocklyWidgetDiv, .blocklyToolboxDiv, .monaco-editor')) return;
    const t = el.getAttribute('title');
    if (t == null || t === '') return;
    el.dataset.tip = t;
    el.removeAttribute('title');
    if (!el.getAttribute('aria-label') && !(el.textContent || '').trim()) el.setAttribute('aria-label', parseTitle(t).label);
  }
  function adoptAll(root) {
    if (root.nodeType !== 1) return;
    adopt(root);
    root.querySelectorAll && root.querySelectorAll('[title]').forEach(adopt);
  }

  function init() {
    adoptAll(document.body);
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === 'attributes') adopt(m.target);
        else m.addedNodes.forEach(adoptAll);
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });

    document.addEventListener('mouseover', e => {
      const el = e.target.closest && e.target.closest('[data-tip]');
      if (!el || el === cur) return;
      clearTimeout(timer);
      timer = setTimeout(() => show(el), tip && !tip.hidden ? 60 : 450);
    });
    document.addEventListener('mouseout', e => {
      const el = e.target.closest && e.target.closest('[data-tip]');
      if (el && !el.contains(e.relatedTarget)) hide();
    });
    document.addEventListener('focusin', e => {
      const el = e.target.closest && e.target.closest('[data-tip]');
      if (el && el.matches(':focus-visible')) show(el);
    });
    document.addEventListener('focusout', hide);
    document.addEventListener('mousedown', hide, true);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); }, true);
    window.addEventListener('blur', hide);
  }
  window.wamFormatKey = fmtKey;
  window.wamParseTitle = parseTitle;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
