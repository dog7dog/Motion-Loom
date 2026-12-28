// ══════════════════════════════════════════════════════════════
// 共通ダイアログ（確認・通知・選択）
//   ブラウザ標準の confirm()/alert() の代わりに、アプリのデザインで出す。
//   すべて Promise を返す。Esc / 背景クリックは「キャンセル（最後の cancel ボタン）」扱い。
//
//   mlcDialog({ title, message, html, buttons:[{label, value, kind}] })
//     kind: 'primary' | 'danger' | 'ghost'（既定）
//   mlcConfirm({ title, message, okLabel, cancelLabel, danger }) → boolean
//   mlcAlert({ title, message }) → void
// ══════════════════════════════════════════════════════════════
function mlcEscapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function mlcDialog(opts) {
  opts = opts || {};
  return new Promise(resolve => {
    const prevFocus = document.activeElement;
    const overlay = document.createElement('div');
    overlay.className = 'mlc-modal-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    const buttons = (opts.buttons && opts.buttons.length) ? opts.buttons : [{ label: 'OK', value: true, kind: 'primary' }];
    overlay.innerHTML =
      '<div class="mlc-modal' + (opts.wide ? ' wide' : '') + '">'
      + (opts.title ? '<div class="mlc-modal-title"><span>' + mlcEscapeHtml(opts.title) + '</span><button type="button" class="mlc-modal-x" aria-label="閉じる"><i class="ti ti-x"></i></button></div>' : '')
      + '<div class="mlc-modal-body">'
      + (opts.html != null ? opts.html : mlcEscapeHtml(opts.message || '').replace(/\n/g, '<br>'))
      + '</div>'
      + '<div class="mlc-modal-actions"></div>'
      + '</div>';
    const actions = overlay.querySelector('.mlc-modal-actions');
    let done = false;
    const finish = value => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      try { if (prevFocus && prevFocus.focus) prevFocus.focus(); } catch (e) { /* noop */ }
      resolve(value);
    };
    const cancelBtn = buttons.slice().reverse().find(b => b.cancel) || buttons[0];
    buttons.forEach(b => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'mlc-btn' + (b.kind ? ' ' + b.kind : '');
      if (b.id) el.id = b.id;
      el.textContent = b.label;
      el.addEventListener('click', () => { if (typeof b.onClick === 'function') b.onClick(overlay); finish(b.value); });
      actions.appendChild(el);
      b._el = el;
    });
    const xBtn = overlay.querySelector('.mlc-modal-x');
    if (xBtn) xBtn.addEventListener('click', () => finish(cancelBtn.value));
    function onKey(e) {
      if (e.key === 'Enter' && !e.isComposing && e.target && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
        const ok = buttons.find(b => b.kind === 'primary' || b.kind === 'danger');
        if (ok) { e.preventDefault(); ok._el.click(); }
      } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(cancelBtn.value); }
      else if (e.key === 'Tab') {
        const f = [...overlay.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKey, true);
    overlay._finish = finish;
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) finish(cancelBtn.value); });
    document.body.appendChild(overlay);
    const primary = buttons.find(b => b.kind === 'primary') || buttons.find(b => b.kind === 'danger') || buttons[buttons.length - 1];
    setTimeout(() => (primary._el || actions.lastChild).focus(), 0);
    if (typeof opts.onOpen === 'function') opts.onOpen(overlay, finish);
  });
}

function mlcConfirm(opts) {
  opts = opts || {};
  return mlcDialog({
    title: opts.title,
    message: opts.message,
    html: opts.html,
    buttons: [
      { label: opts.cancelLabel || 'キャンセル', value: false, cancel: true },
      { label: opts.okLabel || 'OK', value: true, kind: opts.danger ? 'danger' : 'primary' }
    ]
  });
}

// 1行の文字入力。キャンセルは null
function mlcPrompt(opts) {
  opts = opts || {};
  let captured = null;
  return mlcDialog({
    title: opts.title || '入力',
    html: (opts.message ? '<p style="margin:0 0 10px">' + mlcEscapeHtml(opts.message).replace(/\n/g, '<br>') + '</p>' : '')
      + '<input class="mlc-input" id="mlc-prompt-input" type="text" autocomplete="off" spellcheck="false" style="width:100%" value="' + mlcEscapeHtml(opts.value || '') + '" placeholder="' + mlcEscapeHtml(opts.placeholder || '') + '">',
    buttons: [
      { label: 'キャンセル', value: null, cancel: true },
      { label: opts.okLabel || 'OK', value: '__ok__', kind: 'primary', onClick: ov => { captured = ov.querySelector('#mlc-prompt-input').value; } }
    ],
    onOpen: ov => { const i = ov.querySelector('#mlc-prompt-input'); setTimeout(() => { i.focus(); i.select(); }, 10); ov._input = i; }
  }).then(v => v === '__ok__' ? captured : null);
}

function mlcAlert(opts) {
  if (typeof opts === 'string') opts = { message: opts };
  (window.__mlcAlertLog = window.__mlcAlertLog || []).push((opts.title ? opts.title + ': ' : '') + (opts.message || ''));
  return mlcDialog({ title: opts.title, message: opts.message, html: opts.html, buttons: [{ label: '閉じる', value: true, kind: 'primary', cancel: true }] });
}

window.mlcDialog = mlcDialog;
window.mlcConfirm = mlcConfirm;
// 開いているダイアログを（キーボード処理の後始末も含めて）閉じる
function mlcCloseDialogContaining(selector) {
  document.querySelectorAll('.mlc-modal-overlay').forEach(o => { if (o.querySelector(selector) && o._finish) o._finish(false); });
}
window.mlcCloseDialogContaining = mlcCloseDialogContaining;
window.mlcAlert = mlcAlert;
window.mlcPrompt = mlcPrompt;
window.mlcEscapeHtml = mlcEscapeHtml;
