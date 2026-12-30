// ══════════════════════════════════════════════════════════════
// ファイル保存・読み込み
// ══════════════════════════════════════════════════════════════
function serializeProject() {
  return {
    app: 'Magic Paint',
    version: '3.0.0',
    schemaVersion: 3,
    layers: layers.map(l => ({ ...l })),
    activeLayerId,
    shapes: shapes.map(s => {
      const { snap, _orig, ...rest } = s;
      return rest;
    }),
    color,
    canvasBg: canvasBg || '#111111',
    docW: docW || 1280,
    docH: docH || 720,
    pageSnap: !!pageSnap,
    // Trigger→Animation/Action。編集可能な原本はBlocklyワークスペース側で、
    // interactions はそこから再生成される導出データ（読み込みを速くするための控え）。
    blockly: typeof serializeBlocklyState === 'function' ? serializeBlocklyState() : null,
    interactions: (interactions || []).map(r => ({ ...r })),
    mods: getUsedMods(),
    // MOD専用データ（無ければ項目ごと出さない。古いファイルと同じ形のまま）
    ...(typeof mlcModDataExport === 'function' && mlcModDataExport() ? { modData: mlcModDataExport() } : {})
  };
}

function getUsedMods() {
  const ids = new Set();

  shapes.forEach(s => {
    if (s.modId) ids.add(s.modId);
    if (s.brushModId) ids.add(s.brushModId);
  });
  // データを預けているMODも「必要なMOD」に数える（無い環境で開いたときに知らせるため）
  if (typeof mlcModDataIds === 'function') mlcModDataIds().forEach(id => ids.add(id));

  return [...ids];
}

let _lastMissingMods = [];
function checkRequiredMods(requiredMods) {
  _lastMissingMods = [];
  const loadedIds = []
    .concat(LoadedMods.map(m => m.id))
    .concat((typeof LoadedZipMods !== 'undefined' ? LoadedZipMods : []).map(m => m.id));
  const missing = requiredMods.filter(id => !loadedIds.includes(id));

  _lastMissingMods = missing;
}

// ── 未保存の変更の追跡 ───────────────────────────────────────
//   履歴(saveState)とBlocklyの編集でdirtyにし、保存・読み込み・新規で解除する。
//   新規/開く/サンプル読み込み/タブを閉じる、の前に確認するために使う。
let _mlcDirty = false;
let _mlcLoading = false; // 読み込み中のBlockly復元イベントでdirtyにしないための旗

function markDirty() {
  if (_mlcLoading || _mlcDirty) return;
  _mlcDirty = true;
  _syncDirtyIndicator();
}
function markClean() {
  _mlcDirty = false;
  // ファイルに保存した／読み込み直した状態なので、クラッシュ復旧用の控えは要らない
  try { localStorage.removeItem('mpAutosave'); } catch (e) { /* noop */ }
  _syncDirtyIndicator();
}
function isProjectDirty() { return _mlcDirty; }
function _syncDirtyIndicator() {
  const el = document.getElementById('dirty-dot');
  if (el) el.classList.toggle('show', _mlcDirty);
}

// 作品を置き換える操作の前に呼ぶ。続けてよければ true。
//   変更が無ければ何も聞かずに true。変更があれば
//   「保存して続ける / 保存せず続ける / キャンセル」を選んでもらう。
async function confirmDiscardChanges(actionLabel) {
  if (!_mlcDirty) return true;
  const choice = await mlcDialog({
    title: '保存されていない変更があります',
    message: '「' + (document.getElementById('proj-name')?.textContent || '無題.mlc') + '」の変更はまだ保存されていません。\n'
      + actionLabel + 'と、この変更は失われます。',
    buttons: [
      { label: 'キャンセル', value: 'cancel', cancel: true },
      { label: '保存せず続ける', value: 'discard', kind: 'danger' },
      { label: '保存して続ける', value: 'save', kind: 'primary' }
    ]
  });
  if (choice === 'save') { saveProject(); return true; }
  return choice === 'discard';
}

window.addEventListener('beforeunload', e => {
  if (!_mlcDirty) return;
  e.preventDefault();
  e.returnValue = '';
});

// ── 読み込みデータの検査 ─────────────────────────────────────
//   壊れたファイルで今の作品を壊さないよう、適用する前に形を確かめる。
//   問題があれば日本語の理由つきで例外を投げる。
function _isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

function validateProjectData(data) {
  if (!_isPlainObject(data)) throw new Error('プロジェクトのデータが読み取れません');
  if (data.shapes != null && !Array.isArray(data.shapes)) throw new Error('図形のデータが壊れています');
  if (data.layers != null && !Array.isArray(data.layers)) throw new Error('レイヤーのデータが壊れています');
  if (data.interactions != null && !Array.isArray(data.interactions)) throw new Error('動きのデータが壊れています');
  (data.shapes || []).forEach((s, i) => {
    if (!_isPlainObject(s) || typeof s.type !== 'string') throw new Error((i + 1) + '番目の図形のデータが壊れています');
  });
  (data.layers || []).forEach((l, i) => {
    if (!_isPlainObject(l) || typeof l.id !== 'string') throw new Error((i + 1) + '番目のレイヤーのデータが壊れています');
  });
  if (data.docW != null && !(Number(data.docW) > 0 && Number(data.docW) <= 20000)) throw new Error('キャンバスの幅が正しくありません');
  if (data.docH != null && !(Number(data.docH) > 0 && Number(data.docH) <= 50000)) throw new Error('キャンバスの高さが正しくありません');
}

// 失敗したときに戻せるよう、今の状態を控える（図形などは参照のコピーで足りる）
function _captureProjectState() {
  return {
    shapes: shapes.slice(), layers: layers.slice(), activeLayerId,
    interactions: interactions.slice(), color, canvasBg, docW, docH, pageSnap,
    blockly: typeof serializeBlocklyState === 'function' ? serializeBlocklyState() : null,
    modData: typeof mlcModDataExport === 'function' ? mlcModDataExport() : undefined,
    name: document.getElementById('proj-name')?.textContent,
    undo: undoStack.slice(), redo: redoStack.slice(), dirty: _mlcDirty
  };
}
function _restoreProjectState(st) {
  shapes.length = 0; shapes.push(...st.shapes);
  layers.length = 0; layers.push(...st.layers);
  activeLayerId = st.activeLayerId;
  interactions.splice(0, interactions.length, ...st.interactions);
  color = st.color; canvasBg = st.canvasBg; docW = st.docW; docH = st.docH; pageSnap = st.pageSnap;
  undoStack.length = 0; undoStack.push(...st.undo);
  redoStack.length = 0; redoStack.push(...st.redo);
  selected = null; multiSelected = [];
  if (typeof mlcModDataImport === 'function') mlcModDataImport(st.modData);
  if (typeof restoreBlocklyState === 'function') restoreBlocklyState(st.blockly, { clearWhenEmpty: true });
  const pn = document.getElementById('proj-name');
  if (pn && st.name) pn.textContent = st.name;
  if (typeof resizeCanvas === 'function') resizeCanvas();
  syncAll();
  _mlcDirty = st.dirty; _syncDirtyIndicator();
}

// 作品を data で置き換える。失敗したら元の作品へ戻して例外を投げ直す。
function deserializeProject(data) {
  validateProjectData(data);
  const backup = _captureProjectState();
  _mlcLoading = true;
  try {
    _applyProjectData(data);
  } catch (err) {
    console.error('[project] 読み込みに失敗したため元に戻します', err);
    try { _restoreProjectState(backup); } catch (e2) { console.error(e2); }
    throw err;
  } finally {
    _mlcLoading = false;
  }
  undoStack.length = 0; redoStack.length = 0;
  markClean();
  if (typeof mlcModEmit === 'function') mlcModEmit('projectLoad', { name: _projectFileName() });
  return true;
}

function _applyProjectData(data) {
  checkRequiredMods(data.mods || []);
  if (typeof mlcModDataImport === 'function') mlcModDataImport(data.modData);

  // レイヤー復元（旧形式は layer-1 に統合）
  if (data.layers && data.layers.length > 0) {
    layers.length = 0;
    layers.push(...data.layers);
    activeLayerId = data.activeLayerId || layers.find(l => l.type !== 'folder')?.id || layers[0].id;
  } else {
    layers.length = 0;
    layers.push({ id: 'layer-1', name: 'Layer 1', type: 'normal', parentId: null, visible: true, locked: false, opacity: 1, blendMode: 'source-over', color: null, collapsed: false });
    activeLayerId = 'layer-1';
  }

  const loadedShapes = (data.shapes || []).map(s => ({
    ...s,
    engine: s.engine || 'canvas2d',
    layerId: s.layerId || 'layer-1'
  }));
  shapes.length = 0;
  shapes.push(...loadedShapes);
  // 旧形式の図形に layerId を付与
  shapes.forEach(s => { if (!s.layerId) s.layerId = 'layer-1'; });
  // 旧KF形式({t, props:{...}})を新フラット形式へ移行
  if (typeof migrateLegacyKeyframes === 'function') {
    shapes.forEach(s => migrateLegacyKeyframes(s));
  }
  // パスの時間指定(pathStartT/pathEndTスカラー)をpathProgress KFへ移行
  if (typeof migratePathTimingScalars === 'function') {
    shapes.forEach(s => migratePathTimingScalars(s));
  }

  color = data.color || '#3B8AE6';
  // 旧形式のファイルには無いので、常に配列として復元する
  interactions = Array.isArray(data.interactions) ? data.interactions.map(r => ({ ...r })) : [];
  // ワークスペースが保存されていれば、そちらを原本として interactions を作り直す。
  // 保存されていない（旧形式）ときも、前の作品のブロックを残さないよう空にする。
  // ブロックを持たない旧形式のファイルに、動き(interactions)だけが入っている場合は消さずに残す
  //（プレビュー・書き出しでそのまま使える）。コーディングタブでブロックを編集すると、ブロックの内容に置き換わる。
  const legacyRules = !data.blockly && interactions.length ? interactions.slice() : null;
  if (typeof restoreBlocklyState === 'function') restoreBlocklyState(data.blockly || null, { clearWhenEmpty: true });
  window._wamKeepLegacyInteractions = !!legacyRules;
  if (legacyRules) {
    interactions = legacyRules;
    setTimeout(() => { if (typeof toast === 'function') toast('ti-info-circle', 'この作品の動きは旧形式です。プレビュー・書き出しはそのまま使えます（コーディングタブでブロックを編集すると、ブロックの内容に置き換わります）', 'warn'); }, 400);
  }
  canvasBg = data.canvasBg || '#111111';
  pageSnap = !!data.pageSnap;
  // 保存されたドキュメントサイズを復元。無い旧形式のファイルは
  // 現在のサイズをそのまま維持する（強制的に縮めて図形を消さないため）。
  if (Number(data.docW) > 0 && Number(data.docH) > 0) {
    docW = Math.round(Number(data.docW));
    docH = Math.round(Number(data.docH));
  }
  setColor(color);
  selected = null;
  multiSelected = [];
  if (typeof resizeCanvas === 'function') resizeCanvas();
  if (typeof mpFitToWrap === 'function') mpFitToWrap({ silent: true });
  syncAll();
}

// 静的サイトとして動かすため、保存は .mlc ファイルの書き出しに一本化している。
// （以前はサーバーの /projects に保存し、失敗したらファイルへフォールバックしていた）
function _projectFileName() {
  return (document.getElementById('proj-name').textContent.replace(/\.mlc$/, '') || '無題');
}

function saveProject() {
  const name = _projectFileName();
  let json;
  try {
    json = JSON.stringify({ name, data: serializeProject() });
  } catch (err) {
    console.error(err);
    toast('ti-alert-triangle', '保存できませんでした（データを変換できません）');
    return;
  }
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name + '.mlc';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  if (typeof closeFileMenu === 'function') closeFileMenu();
  markClean();
  if (typeof mlcModEmit === 'function') mlcModEmit('projectSave', { name });
  toast('ti-device-floppy', name + '.mlc を保存しました');
}

// テキストから作品を開く。ファイル読み込みとサンプル読み込みの共通経路。
//   失敗しても今の作品はそのまま残る。成功なら true。
function loadProjectFromText(text, fallbackName) {
  let json;
  try {
    json = JSON.parse(text);
  } catch (err) {
    mlcAlert({ title: '開けませんでした', message: 'このファイルは .mlc として読めません（壊れているか、別の種類のファイルです）。\n今の作品はそのまま残っています。' });
    setStatus('読み込みに失敗しました');
    return false;
  }
  try {
    if (!_isPlainObject(json) || !_isPlainObject(json.data)) throw new Error('WEB Animation Maker のプロジェクトファイルではありません');
    deserializeProject(json.data);
  } catch (err) {
    console.error(err);
    mlcAlert({ title: '開けませんでした', message: (err && err.message ? err.message : '不明なエラー') + '\n今の作品はそのまま残っています。' });
    setStatus('読み込みに失敗しました');
    return false;
  }
  const nm = String(json.name || fallbackName || '無題').replace(/\.mlc$/, '');
  document.getElementById('proj-name').textContent = nm + '.mlc';
  redraw();
  if (_lastMissingMods.length) {
    // MODが入っていなくても作品は開く。足りないMODの図形・ブラシだけ表示されないことがある
    toast('ti-alert-triangle', nm + '.mlc を開きました。ただし、入っていないMOD（' + _lastMissingMods.join('、')
      + '）を使った部分は正しく表示されない場合があります', 'warn');
    setStatus('必要MODが不足: ' + _lastMissingMods.join(', '));
  } else {
    toast('ti-file-import', nm + '.mlc を開きました');
    setStatus('読み込み完了');
  }
  return true;
}

function openMLC() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.mlc,application/json';
  input.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    let text;
    try { text = await file.text(); } catch (err) {
      mlcAlert({ title: '開けませんでした', message: 'ファイルを読み取れませんでした。' });
      return;
    }
    loadProjectFromText(text, file.name.replace(/\.mlc$/i, ''));
  };
  input.click();
}

// 開くのもファイル選択のみ（プロジェクト一覧はサーバーが必要なため廃止）
async function openProject() {
  if (typeof closeFileMenu === 'function') closeFileMenu();
  if (!(await confirmDiscardChanges('別のファイルを開く'))) return;
  openMLC();
}

async function newProject() {
  if (typeof closeFileMenu === 'function') closeFileMenu();
  if (!(await confirmDiscardChanges('新しく作り直す'))) return;
  openCanvasSizeModal({ mode: 'new' });
}

function _createNewProject(w, h) {
  _mlcLoading = true;
  shapes.length = 0; selected = null; multiSelected = []; currentProjectId = null;
  undoStack.length = 0; redoStack.length = 0;
  layers.length = 0;
  layers.push({ id: 'layer-1', name: 'Layer 1', type: 'normal', parentId: null, visible: true, locked: false, opacity: 1, blendMode: 'source-over', color: null, collapsed: false });
  activeLayerId = 'layer-1';
  // 前の作品のブロック・動きを残さない
  interactions = [];
  if (typeof restoreBlocklyState === 'function') restoreBlocklyState(null, { clearWhenEmpty: true });
  canvasBg = '#111111';
  pageSnap = false;
  docW = w; docH = h;
  try {
    localStorage.setItem('mpDocW', String(docW));
    localStorage.setItem('mpDocH', String(docH));
  } catch (e) { /* 保存領域が使えなくても作業は続けられる */ }
  document.getElementById('proj-name').textContent = '無題.mlc';
  if (typeof resizeCanvas === 'function') resizeCanvas();
  if (typeof mpFitToWrap === 'function') mpFitToWrap({ silent: true });
  if (typeof mlcModDataImport === 'function') mlcModDataImport(null);
  syncAll();
  _mlcLoading = false;
  markClean();
  if (typeof mlcModEmit === 'function') mlcModEmit('projectNew', { width: w, height: h });
  toast('ti-file-plus', '新しいプロジェクトを作りました');
}

// ── キャンバスサイズ選択モーダル ──────────────────────────────
// mode: 'new'(新規プロジェクト作成前のサイズ選択) | 'resize'(現在のプロジェクトのサイズ変更)
function openCanvasSizeModal(opts = {}) {
  const isNew = opts.mode === 'new';
  document.getElementById('canvas-size-modal')?.remove();
  const presets = [
    [1280, 720, '1280×720'],
    [1920, 1080, '1920×1080'],
    [1080, 1080, '1080×1080'],
    [800, 600, '800×600'],
    [375, 667, '375×667（スマホ）']
  ];
  const wrap = document.createElement('div');
  wrap.id = 'canvas-size-modal';
  wrap.className = 'mlc-modal-overlay';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.innerHTML = `
    <div class="mlc-modal">
      <div class="mlc-modal-title">${isNew ? '新しいプロジェクトのサイズ' : 'キャンバスサイズを変更'}</div>
      <div class="mlc-field">
        <input type="number" class="mlc-input" id="cs-width" aria-label="幅" min="16" max="8000" step="1" value="${docW}" style="width:84px">
        <span>×</span>
        <input type="number" class="mlc-input" id="cs-height" aria-label="高さ" min="16" max="8000" step="1" value="${docH}" style="width:84px">
        <span style="font-size:var(--fs-sm);color:var(--fg2)">px</span>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        ${presets.map(([w, h, label]) => `<button type="button" class="mlc-chip" data-w="${w}" data-h="${h}">${label}</button>`).join('')}
      </div>
      <div class="mlc-modal-body" style="font-size:var(--fs-xs);color:var(--fg2)">${isNew
        ? 'あとからでも「ファイル → キャンバスサイズ」で変えられます。'
        : '既存の図形の座標はそのままです。キャンバスの外側にある図形は表示されなくなります。'}</div>
      <div class="mlc-modal-actions">
        <button type="button" class="mlc-btn" id="cs-cancel">キャンセル</button>
        <button type="button" class="mlc-btn primary" id="cs-ok">${isNew ? '作成' : 'OK'}</button>
      </div>
    </div>`;
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); _confirmCanvasSize(isNew); }
  }
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  wrap.querySelector('#cs-cancel').onclick = close;
  wrap.querySelector('#cs-ok').onclick = () => _confirmCanvasSize(isNew);
  wrap.querySelectorAll('.mlc-chip').forEach(b => b.onclick = () => {
    wrap.querySelector('#cs-width').value = b.dataset.w;
    wrap.querySelector('#cs-height').value = b.dataset.h;
  });
  document.body.appendChild(wrap);
  const w = wrap.querySelector('#cs-width'); w.focus(); w.select();
}

function _confirmCanvasSize(isNew) {
  const wInput = document.getElementById('cs-width');
  const hInput = document.getElementById('cs-height');
  const w = Math.max(16, Math.min(8000, Math.round(Number(wInput.value) || docW)));
  const h = Math.max(16, Math.min(8000, Math.round(Number(hInput.value) || docH)));
  document.getElementById('canvas-size-modal')?.remove();
  closeFileMenu();
  if (isNew) {
    _createNewProject(w, h);
  } else {
    if (typeof saveState === 'function') saveState();
    docW = w; docH = h;
    localStorage.setItem('mpDocW', String(docW));
    localStorage.setItem('mpDocH', String(docH));
    if (typeof resizeCanvas === 'function') resizeCanvas();
    if (typeof mpFitToWrap === 'function') mpFitToWrap();
    toast('ti-dimensions', `キャンバスサイズ: ${docW}×${docH}`);
  }
}

function exportPNG() {
  mlcDialog({
    title: 'PNG書き出し',
    html: '<label class="mlc-field" style="cursor:pointer"><input type="checkbox" id="png-transparent"> 背景を透明にする</label>',
    buttons: [
      { label: 'キャンセル', value: false, cancel: true },
      { label: '書き出し', value: true, kind: 'primary',
        onClick: ov => { _doExportPNG(!!ov.querySelector('#png-transparent')?.checked); } }
    ]
  });
}

function _doExportPNG(transparent) {
  document.getElementById('png-export-modal')?.remove();
  closeFileMenu();

  const offscreen = document.createElement('canvas');
  offscreen.width = cv.width;
  offscreen.height = cv.height;
  const oc = offscreen.getContext('2d');

  if (!transparent) {
    oc.fillStyle = canvasBg || '#111111';
    oc.fillRect(0, 0, offscreen.width, offscreen.height);
  }

  const normalLayers = layers.filter(l => l.type !== 'folder');
  const layerIds = new Set(normalLayers.map(l => l.id));
  normalLayers.forEach(layer => {
    if (!layerIsVisible(layer)) return;
    shapes
      .filter(s => (s.layerId || 'layer-1') === layer.id && _is2d(s) && !s.hidden)
      .forEach(s => drawShape(s, oc));
  });
  shapes
    .filter(s => s.layerId && !layerIds.has(s.layerId) && _is2d(s) && !s.hidden)
    .forEach(s => drawShape(s, oc));

  const cvThree = document.getElementById('cv-three');
  const hasVisibleThreeJs = shapes.some(s => {
    if (_is2d(s) || s.hidden) return false;
    const layer = layers.find(l => l.id === (s.layerId || 'layer-1'));
    return layerIsVisible(layer);
  });
  if (cvThree && cvThree.width > 0 && cvThree.height > 0 && hasVisibleThreeJs) {
    oc.drawImage(cvThree, 0, 0, offscreen.width, offscreen.height);
  }

  offscreen.toBlob(blob => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const name = document.getElementById('proj-name')?.textContent?.replace('.mlc', '') || 'canvas';
    a.href = url;
    a.download = name + '.png';
    a.click();
    URL.revokeObjectURL(url);
    toast('ti-photo', 'PNG書き出し完了');
  }, 'image/png');
}
