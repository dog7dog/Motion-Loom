// ══════════════════════════════════════════════════════════════
// MOD Loader — サーバーフォルダMOD + ZIPインストールMOD
// ══════════════════════════════════════════════════════════════

const LoadedMods    = []; // registerMod() で登録されたMOD（ZIP以外の経路用。現在は基本的に空）
const LoadedZipMods = []; // ZIPインストール済みMOD

// ── IndexedDB helpers ─────────────────────────────────────────

const _ZIP_DB_NAME    = 'magic_paint_zip_mods';
const _ZIP_DB_VERSION = 1;
const _ZIP_STORE      = 'mods';

function _openZipDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(_ZIP_DB_NAME, _ZIP_DB_VERSION);
    req.onupgradeneeded = e => e.target.result.createObjectStore(_ZIP_STORE, { keyPath: 'id' });
    req.onsuccess = e => resolve(e.target.result);
    req.onerror   = e => reject(e.target.error);
  });
}

async function _idbGetAll() {
  const db = await _openZipDb();
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(_ZIP_STORE, 'readonly');
    const req = tx.objectStore(_ZIP_STORE).getAll();
    req.onsuccess = () => { resolve(req.result); db.close(); };
    req.onerror   = ()  => { reject(req.error);  db.close(); };
  });
}

async function _idbPut(record) {
  const db = await _openZipDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(_ZIP_STORE, 'readwrite');
    tx.objectStore(_ZIP_STORE).put(record);
    tx.oncomplete = () => { resolve(); db.close(); };
    tx.onerror    = ()  => { reject(tx.error); db.close(); };
  });
}

async function _idbDelete(id) {
  const db = await _openZipDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(_ZIP_STORE, 'readwrite');
    tx.objectStore(_ZIP_STORE).delete(id);
    tx.oncomplete = () => { resolve(); db.close(); };
    tx.onerror    = ()  => { reject(tx.error); db.close(); };
  });
}

// ── Asset helpers ─────────────────────────────────────────────

// アクティブな Blob URL { [modId]: { [path]: blobUrl } }
const _zipBlobUrls = {};

const _MIME_MAP = {
  png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif',
  svg:'image/svg+xml', webp:'image/webp', ico:'image/x-icon', bmp:'image/bmp',
  mp3:'audio/mpeg', ogg:'audio/ogg', wav:'audio/wav',
  mp4:'video/mp4', webm:'video/webm',
  wasm:'application/wasm', ttf:'font/ttf', woff:'font/woff', woff2:'font/woff2',
  json:'application/json', js:'text/javascript', css:'text/css',
  txt:'text/plain', md:'text/markdown', html:'text/html',
};
const _BIN_EXTS = new Set([
  'png','jpg','jpeg','gif','webp','ico','bmp','mp3','ogg','wav',
  'mp4','webm','wasm','ttf','woff','woff2','otf',
]);

function _mimeOf(ext) { return _MIME_MAP[ext.toLowerCase()] || 'application/octet-stream'; }
function _isBinExt(ext) { return _BIN_EXTS.has(ext.toLowerCase()); }

function _buildBlobUrls(modId, files) {
  _zipBlobUrls[modId] = {};
  for (const [path, content] of Object.entries(files)) {
    if (path === 'manifest.json') continue;
    const ext  = (path.split('.').pop() || '').toLowerCase();
    const mime = _mimeOf(ext);
    let blob;
    if (typeof content === 'string' && content.startsWith('data:')) {
      const b64 = content.split(',')[1];
      const raw = atob(b64);
      const arr = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
      blob = new Blob([arr], { type: mime });
    } else {
      blob = new Blob([content], { type: mime });
    }
    _zipBlobUrls[modId][path] = URL.createObjectURL(blob);
  }
  return _zipBlobUrls[modId];
}

function _revokeBlobUrls(modId) {
  if (!_zipBlobUrls[modId]) return;
  for (const url of Object.values(_zipBlobUrls[modId])) URL.revokeObjectURL(url);
  delete _zipBlobUrls[modId];
  document.querySelectorAll(`link[data-zip-mod="${modId}"]`).forEach(l => l.remove());
}

// ── ZIP MOD execution ─────────────────────────────────────────

function _injectZipModStyles(manifest, files, assetMap) {
  if (manifest.isolation === 'sandbox') return;   // 隔離のMODは、本体の画面の見た目を変えられない
  for (const stylePath of manifest.styles || []) {
    const css = files[stylePath];
    if (!css || typeof css !== 'string') continue;
    let processed = css;
    for (const [p, url] of Object.entries(assetMap)) processed = processed.split(p).join(url);
    const blob    = new Blob([processed], { type: 'text/css' });
    const blobUrl = URL.createObjectURL(blob);
    _zipBlobUrls[manifest.id]['__style__' + stylePath] = blobUrl;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = blobUrl;
    link.dataset.zipMod = manifest.id;
    document.head.appendChild(link);
  }
}

function _executeZipMod(manifest, files, assetMap) {
  // manifest.json で宣言された外部ライブラリを Library Manager に登録（登録のみ、遅延読み込み）
  if (window.AnimationApp?.libraries && Array.isArray(manifest.libraries)) {
    for (const lib of manifest.libraries) {
      if (!lib) continue;
      // id を省略して name だけで書かれた宣言も許容する
      const libId = lib.id || lib.name;
      if (!libId) continue;
      window.AnimationApp.libraries.declare(libId, { ...lib, source: 'mod.json' });
    }
  }

  const scriptPaths = (manifest.scripts && manifest.scripts.length)
    ? manifest.scripts
    : ['main.js'];

  const srcs = scriptPaths.map(p => {
    const src = files[p];
    if (!src) { console.warn('[ZIP MOD] スクリプトなし:', p, '(' + manifest.id + ')'); return ''; }
    return src;
  }).filter(Boolean);

  if (!srcs.length) throw new Error('実行可能なスクリプトが見つかりません');

  // 隔離（サンドボックス）のMOD: 本体のページではなく、通信を禁じた別の場所（iframe の中の Worker）で動かす
  if (manifest.isolation === 'sandbox') {
    if (!window.mlcModSandbox || !window.mlcModGuard) throw new Error('サンドボックスを使えません');
    mlcModGuard.register(manifest);
    mlcModSandbox.start(manifest, srcs.join('\n;\n'));
    return;
  }

  // アセットパスの文字列リテラルを Blob URL に自動置換
  let combined = srcs.join('\n;\n');
  for (const [path, url] of Object.entries(assetMap)) {
    if (path.startsWith('__style__')) continue;
    const esc = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    combined = combined
      .replace(new RegExp(`'${esc}'`, 'g'), `'${url}'`)
      .replace(new RegExp(`"${esc}"`, 'g'), `"${url}"`);
  }

  // __assets と __modId をスコープ変数として注入
  // ZIP実行中は registerMod() が LoadedMods へ混ざらないよう目印を立てる
  // （api.js 側で参照。ZIP MODは LoadedZipMods で管理する）
  window.__mpZipModExecuting = true;
  try {
    // 実行中だけ window.AnimationApp を「このMOD専用の窓口」にする（権限・名前空間・エラー隔離・ログ。guard.js）
    // さらに、コードの中の「AnimationApp」という名前そのものも窓口に固定する（引数として渡す）。
    // こうすると、main.js の終了後に setTimeout や await の先で AnimationApp を使っても、窓口を通る。
    // 内側にもう1枚関数を挟むのは、MOD側が `const AnimationApp = ...` と書いても名前が衝突しないようにするため。
    const run = api => new Function('__assets', '__modId', 'AnimationApp', 'return (function () {\n' + combined + '\n}).call(this);')(assetMap, manifest.id, api || window.AnimationApp);
    if (window.mlcModGuard) { mlcModGuard.register(manifest); mlcModGuard.runAsMod(manifest.id, run); }
    else run();
  } finally {
    window.__mpZipModExecuting = false;
  }
}

// ── セキュリティ警告ダイアログ ────────────────────────────────

function _showZipSecurityWarning(filename, onConfirm, onCancel) {
  mlcCloseDialogContaining('.zip-sec-body');
  mlcDialog({
    title: '⚠ セキュリティ警告',
    html: `<p class="zip-sec-body" style="margin:0 0 8px">このMODは信頼できる作者のものだけインストールしてください。</p>
      <p class="zip-sec-sub" style="margin:0 0 8px;color:var(--fg2)">MODはJavaScriptコードを実行します。悪意あるMODはブラウザデータに影響する可能性があります。</p>
      <p class="zip-sec-file" style="margin:0"><span style="color:var(--fg2)">ファイル:</span> ${escapeHtml(filename)}</p>`,
    buttons: [
      { label: 'キャンセル', value: false, cancel: true, id: 'zip-sec-cancel' },
      { label: 'インストール', value: true, kind: 'danger', id: 'zip-sec-ok' }
    ]
  }).then(ok => { if (ok) onConfirm(); else if (onCancel) onCancel(); });
}

// ── ZIPインストール処理 ───────────────────────────────────────

// MODのインストール上限（安全のため）。idは英数字・_ - . のみ
const MOD_LIMITS = { zipBytes: 30 * 1048576, unpackedBytes: 80 * 1048576, files: 500, idPattern: /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/ };

async function _doInstallZipMod(file) {
  setStatus('MODをインストール中...');
  try {
    if (typeof JSZip === 'undefined') throw new Error('JSZip が読み込まれていません');

    // 大きすぎるZIPは読み込まない（メモリを食い潰さないため）
    if (file.size > MOD_LIMITS.zipBytes) { await mlcAlert({ title: 'MODをインストールできません', message: 'ZIPが大きすぎます（上限 ' + Math.round(MOD_LIMITS.zipBytes / 1048576) + ' MB）。' }); setStatus('MODインストール失敗'); return; }
    const buffer = await file.arrayBuffer();
    const zip    = await JSZip.loadAsync(buffer);
    if (Object.keys(zip.files).length > MOD_LIMITS.files) { await mlcAlert({ title: 'MODをインストールできません', message: 'ZIPの中のファイルが多すぎます（上限 ' + MOD_LIMITS.files + ' 個）。' }); setStatus('MODインストール失敗'); return; }

    // マニフェストを探す（ルート優先、サブディレクトリ対応）。
    // ファイル名は mod.json / manifest.json のどちらでもよい
    // （MODフォルダ形式で配布されていたものをそのままZIPにできるように）。
    const MANIFEST_NAMES = ['mod.json', 'manifest.json'];
    const isJunk = path => path.startsWith('__MACOSX/') || path.split('/').pop().startsWith('.');

    let manifestEntry = null;
    let rootPrefix    = '';
    for (const name of MANIFEST_NAMES) {
      const rootFile = zip.file(name);
      if (rootFile) { manifestEntry = rootFile; break; }
      const found = Object.keys(zip.files).find(k =>
        k.endsWith('/' + name) && !zip.files[k].dir && !isJunk(k)
      );
      if (found) {
        manifestEntry = zip.file(found);
        rootPrefix    = found.slice(0, found.lastIndexOf('/') + 1);
        break;
      }
    }

    if (!manifestEntry) {
      await mlcAlert({ title: 'MODをインストールできません', message: 'このMODは無効です。mod.json（または manifest.json）が見つかりません。' });
      setStatus('MODインストール失敗');
      return;
    }

    let manifest;
    try { manifest = JSON.parse(await manifestEntry.async('text')); }
    catch (e) { await mlcAlert({ title: 'MODをインストールできません', message: 'mod.json の解析に失敗しました: ' + e.message }); return; }

    if (!manifest.id) { await mlcAlert({ title: 'MODをインストールできません', message: 'mod.json に id が指定されていません。' }); return; }
    if (!MOD_LIMITS.idPattern.test(String(manifest.id))) { await mlcAlert({ title: 'MODをインストールできません', message: 'mod.json の id「' + manifest.id + '」は使えません。半角の英数字・「_」「-」「.」だけで、英数字から始め、64文字以内にしてください。' }); return; }

    // 全ファイルを展開（rootPrefix を除いた相対パスに正規化）
    const files   = {};
    const pending = [];
    zip.forEach((relPath, entry) => {
      if (entry.dir) return;
      // macOSでZIP化すると付いてくる __MACOSX/ や .DS_Store は取り込まない
      if (isJunk(relPath)) return;
      const normPath = rootPrefix ? relPath.replace(rootPrefix, '') : relPath;
      if (!normPath) return;
      if (normPath.split('/').includes('..')) return; // 親ディレクトリを指すパスは取り込まない
      const ext  = (normPath.split('.').pop() || '').toLowerCase();
      const type = _isBinExt(ext) ? 'base64' : 'text';
      pending.push(
        entry.async(type).then(content => {
          files[normPath] = type === 'base64'
            ? `data:${_mimeOf(ext)};base64,${content}`
            : content;
        })
      );
    });
    await Promise.all(pending);
    // 展開後の合計サイズ（ZIP爆弾対策）
    const totalBytes = Object.values(files).reduce((n, c) => n + c.length, 0);
    if (totalBytes > MOD_LIMITS.unpackedBytes) { await mlcAlert({ title: 'MODをインストールできません', message: '展開後のサイズが大きすぎます（上限 ' + Math.round(MOD_LIMITS.unpackedBytes / 1048576) + ' MB）。' }); setStatus('MODインストール失敗'); return; }

    // チェックサムと署名（署名は任意。あって不正なときだけ、入れるのを止める）
    let sig = { status: 'none' };
    if (window.mlcModSign) {
      try { sig = await mlcModSign.inspect(zip, rootPrefix, manifest, buffer); } catch (e) { sig = { status: 'error', reason: e.message }; }
      if (sig.status === 'invalid') {
        await mlcAlert({ title: 'MODをインストールできません', message: 'このMODの署名が正しくありません。\n\n' + sig.reason + '\n\n配布元から入れ直してください。（このMODは取り込まれていません。アプリはそのまま使えます）' });
        setStatus('MODインストール失敗'); return;
      }
    }
    const existing = LoadedZipMods.find(m => m.id === manifest.id);

    // MOD APIのバージョン・依存MODを確かめ、権限を宣言しているMODは求める権限を見せて確認する
    if (window.mlcModGuard) {
      const chk = mlcModGuard.checkManifest(manifest, LoadedZipMods.filter(m => m.enabled).map(m => ({ id: m.id, version: m.version })));
      if (!chk.ok) {
        await mlcAlert({ title: 'MODをインストールできません', message: chk.reason + '\n\n（このMODは取り込まれていません。アプリはそのまま使えます）' });
        setStatus('MODインストール失敗'); return;
      }
      // 権限を宣言したMOD・署名つきのMOD・入れ替え（更新）のときは、内容を見せて確認する
      const newFp = sig.status === 'valid' ? sig.fingerprint : null;
      if (chk.strict || newFp || existing || manifest.isolation === 'sandbox') {
        const ok = await _confirmInstall({ manifest, chk, sig, existing, newFp });
        if (!ok) { setStatus('MODのインストールを取りやめました'); return; }
      }
    }

    // 同IDの既存MODを上書き
    if (LoadedZipMods.some(m => m.id === manifest.id)) {
      await _idbDelete(manifest.id);
      _revokeBlobUrls(manifest.id);
      const idx = LoadedZipMods.findIndex(m => m.id === manifest.id);
      if (idx !== -1) LoadedZipMods.splice(idx, 1);
    }

    const meta = { sha256: sig.sha256 || null, size: buffer.byteLength, installedAt: Date.now(), signer: sig.status === 'valid' ? { fingerprint: sig.fingerprint, publisher: sig.publisher, publicKey: sig.publicKey } : null };
    await _idbPut({ id: manifest.id, manifest, files, meta });
    const assetMap = _buildBlobUrls(manifest.id, files);
    try {
      _injectZipModStyles(manifest, files, assetMap);
      _executeZipMod(manifest, files, assetMap);
    } catch (execErr) {
      // 動かせないMODを保存したままにすると、起動のたびにエラーになり続ける。
      // 入れる前の状態へ戻してから、理由を知らせる。
      try { await _idbDelete(manifest.id); } catch (e2) { /* noop */ }
      try { _revokeBlobUrls(manifest.id); } catch (e2) { /* noop */ }
      throw execErr;
    }

    LoadedZipMods.push({ ...manifest, _isZip: true, enabled: true, _meta: meta });
    setStatus(`MOD「${manifest.name || manifest.id}」をインストールしました`);

    if (document.getElementById('mod-modal')) showModsModal();

  } catch (e) {
    console.error('[ZIP MOD install]', e);
    await mlcAlert({ title: 'MODをインストールできませんでした', message: '理由: ' + e.message + '\n\n（このMODは取り込まれていません。アプリはそのまま使えます）' });
    setStatus('MODインストール失敗');
  }
}

function installZipMod(file) {
  if (!file || !file.name.toLowerCase().endsWith('.zip')) {
    setStatus('ZIPファイルを選択してください');
    return;
  }
  _showZipSecurityWarning(file.name, () => _doInstallZipMod(file));
}

// ZIPを介さずに、その場で組み立てたMODを入れる（AI生成MOD用）。
// 保存先も実行経路もZIP MODと同じにして、扱いを1本化する。
async function installGeneratedMod({ id, name, description, author, mainJs, styleCss, isolation, permissions }) {
  const manifest = {
    id,
    name: name || id,
    version: '1.0.0',
    description: description || '',
    author: author || '',
    enabled: true,
    scripts: ['main.js']
  };
  if (isolation) {
    // 隔離（サンドボックス）で入れる。使う操作は permissions で宣言したものだけ（権限の検査は本体側で行う）
    manifest.isolation = isolation;
    manifest.permissions = Array.isArray(permissions) ? permissions.slice() : [];
    const chk = window.mlcModGuard ? mlcModGuard.checkManifest(manifest, LoadedZipMods.filter(m => m.enabled !== false)) : { ok: true };
    if (!chk.ok) throw new Error(chk.reason);
    styleCss = '';   // 隔離のMODは画面の見た目を変えられない
  } else if (Array.isArray(permissions)) manifest.permissions = permissions.slice();
  const files = { 'main.js': mainJs };
  if (styleCss && styleCss.trim()) {
    manifest.styles = ['style.css'];
    files['style.css'] = styleCss;
  }
  files['mod.json'] = JSON.stringify(manifest, null, 2);

  // 同IDが入っていれば差し替える
  if (LoadedZipMods.some(m => m.id === id)) {
    await _idbDelete(id);
    _revokeBlobUrls(id);
    const idx = LoadedZipMods.findIndex(m => m.id === id);
    if (idx !== -1) LoadedZipMods.splice(idx, 1);
  }

  await _idbPut({ id, manifest, files });
  const assetMap = _buildBlobUrls(id, files);
  _injectZipModStyles(manifest, files, assetMap);
  _executeZipMod(manifest, files, assetMap);
  LoadedZipMods.push({ ...manifest, _isZip: true, enabled: true });

  if (document.getElementById('mod-modal')) showModsModal();
  return { ok: true, id, name: manifest.name };
}

async function uninstallZipMod(id) {
  try {
    if (typeof mlcModEmit === 'function') mlcModEmit('modDisable', { id, reason: 'uninstall' });
    _revokeBlobUrls(id);
    const idx = LoadedZipMods.findIndex(m => m.id === id);
    if (idx !== -1) LoadedZipMods.splice(idx, 1);
    await _idbDelete(id);
    setStatus(`MOD「${id}」をアンインストールしました。再読み込みします…`);
    if (document.getElementById('mod-modal')) showModsModal();

    // MODが足したブロック(registerTriggerBlock/registerActionBlock)・図形・
    // ツール・ブラシ・UIパネルなどは、都度きれいに取り消す仕組みを持たない
    // （DOMへの直接追加やBlockly側のグローバルテーブルへの登録が入り混じっており、
    // 逆再生が難しいため）。中途半端に残らないよう、ページごと再読み込みして
    // まっさらな状態からやり直す。IndexedDBからは既に削除済みなので、
    // 再読み込み後にこのMODが再度読み込まれることはない。
    setTimeout(() => location.reload(), 600);
  } catch (e) {
    console.error('[ZIP MOD uninstall]', e);
    setStatus('アンインストール失敗: ' + e.message);
  }
}

// ── IndexedDB から起動時に ZIP MOD を復元 ─────────────────────

// 無効化したMODのID（localStorage）。無効のMODは一覧には残るが実行されない。
function _disabledModIds() { try { return JSON.parse(localStorage.getItem('wamDisabledMods') || '[]'); } catch (e) { return []; } }
function setModEnabled(id, enabled) {
  const set = new Set(_disabledModIds());
  if (enabled) set.delete(id); else set.add(id);
  try { localStorage.setItem('wamDisabledMods', JSON.stringify([...set])); } catch (e) {}
  // 実際に止まる/動き出すのは次の読み込みから。MOD側はここで後片付けや保存を行える
  if (typeof mlcModEmit === 'function') mlcModEmit(enabled ? 'modEnable' : 'modDisable', { id, reason: 'toggle' });
}
const _SAFE_MODS = /[?&]nomods=1(&|$)/.test(location.search);

async function loadZipMods() {
  let records;
  try { records = await _idbGetAll(); }
  catch (e) { console.warn('[ZIP MOD] IndexedDB 読み込み失敗:', e); return; }

  // 依存されるMODが先に動くよう並べ替える
  if (window.mlcModGuard) records = mlcModGuard.sortByDependencies(records);

  for (const { manifest, files, meta } of records) {
    if (LoadedZipMods.some(m => m.id === manifest.id)) continue;
    // セーフモード・無効化されたMODは実行せず、一覧にだけ出す（そこから有効化・削除できる）
    if (_SAFE_MODS || _disabledModIds().includes(manifest.id)) {
      LoadedZipMods.push({ ...manifest, _isZip: true, enabled: false, _off: _SAFE_MODS ? 'safe' : 'user', _meta: meta });
      continue;
    }
    // MOD APIのバージョン・依存MODが満たされないものは、動かさずに理由を一覧へ出す
    if (window.mlcModGuard) {
      const chk = mlcModGuard.checkManifest(manifest, LoadedZipMods.filter(m => m.enabled).map(m => ({ id: m.id, version: m.version })));
      if (!chk.ok) {
        LoadedZipMods.push({ ...manifest, _isZip: true, enabled: false, _off: 'dep', _reason: chk.reason, _meta: meta });
        setTimeout(() => toast('ti-alert-triangle', 'MOD「' + (manifest.name || manifest.id) + '」は動かせません: ' + chk.reason, 'warn'), 1500);
        continue;
      }
    }
    try {
      const assetMap = _buildBlobUrls(manifest.id, files);
      _injectZipModStyles(manifest, files, assetMap);
      _executeZipMod(manifest, files, assetMap);
      LoadedZipMods.push({ ...manifest, _isZip: true, enabled: true, _meta: meta });
    } catch (e) {
      console.error('[ZIP MOD] 起動時実行失敗:', manifest.id, e);
      LoadedZipMods.push({ ...manifest, _isZip: true, enabled: false, error: e.message, _meta: meta });
      setTimeout(() => toast('ti-alert-triangle', 'MOD「' + (manifest.name || manifest.id) + '」を読み込めませんでした（MOD一覧で削除できます）', 'warn'), 1500);
    }
  }

}

// ── MOD の読み込み ───────────────────────────────────────────
// 静的サイトとして動かすため、MODはローカルのZIPインストールのみ扱う。
// （以前はサーバーの mods/ フォルダを api/mods 経由で読んでいた）

async function loadMods() {
  // セーフモード: index.html?nomods=1 で開くとMODを一切読み込まない。
  // 壊れたMODのせいでアプリが使えないときに、MOD一覧から削除するための入り口。
  await loadZipMods();
  if (_SAFE_MODS) { setStatus('セーフモード: MODを実行していません（MOD一覧から削除できます）'); return; }
  const n = LoadedZipMods.length;
  setStatus(n ? `MOD ${n}件 読み込み完了` : '準備完了');
}

// ── MOD モーダル ──────────────────────────────────────────────

function showModsModal() {
  document.getElementById('mod-modal')?.remove();

  const allMods = [];
  for (const m of LoadedZipMods) { if (!allMods.some(x => x.id === m.id)) allMods.push({ ...m, _src: 'zip' }); }

  const items = allMods.length
    ? allMods.map(m => `
        <div class="mod-item">
          <div class="mod-item-title">
            <strong>${escapeHtml(m.name || m.id)}</strong>
            <span class="mod-level">LEVEL ${escapeHtml(String(m.level || 1))}</span>
            <span class="mod-zip-badge">ZIP</span>
            ${m.enabled ? '' : `<span class="mod-level" style="background:var(--warn)">${m._off === 'safe' ? 'セーフモードで停止中' : (m._off === 'dep' ? '動かせません' : (m.error ? '起動に失敗' : '無効'))}</span>`}
            ${m._suspended ? '<span class="mod-level" style="background:var(--warn)">エラーで停止中</span>' : ''}
            ${m.isolation === 'sandbox' ? '<span class="mod-level" title="本体の画面・通信・本体の変数から隔離された場所（iframe の中の Worker）で動くMOD">サンドボックス</span>' : ''}
            ${m.permissions ? '<span class="mod-level" title="mod.json に権限を宣言しているMOD">権限宣言あり</span>' : '<span class="mod-level" title="permissions の宣言がない従来形式。MOD APIの全機能を使えます">権限宣言なし</span>'}
            ${window.AnimationApp && AnimationApp.settings && AnimationApp.settings.has(m.id) ? `<button class="mlc-btn mod-settings-btn" data-zip-id="${escapeHtml(m.id)}">設定</button>` : ''}
            ${m._meta && m._meta.signer ? `<span class="mod-level" title="署名つき（発行元: ${escapeHtml(m._meta.signer.publisher || '名前なし')}）">${window.mlcModSign && mlcModSign.isTrusted(m._meta.signer.fingerprint) ? '署名・信頼済み' : '署名あり'}</span>` : ''}
            ${m.updateUrl ? `<button class="mlc-btn mod-update-btn" data-zip-id="${escapeHtml(m.id)}">更新を確認</button>` : ''}
            <button class="mlc-btn mod-info-btn" data-zip-id="${escapeHtml(m.id)}">情報</button>
            ${m.enabled && window.mlcModGuard && mlcModGuard.info(m.id) ? `<button class="mlc-btn mod-perm-btn" data-zip-id="${escapeHtml(m.id)}">権限</button>` : ''}
            <button class="mlc-btn mod-log-btn" data-zip-id="${escapeHtml(m.id)}">ログ</button>
            ${_SAFE_MODS ? '' : `<button class="mlc-btn mod-toggle-btn" data-zip-id="${escapeHtml(m.id)}" data-on="${m.enabled ? '1' : '0'}">${m.enabled ? '無効にする' : '有効にする'}</button>`}
            <button class="mlc-btn danger mod-uninstall-btn" data-zip-id="${escapeHtml(m.id)}">アンインストール</button>
          </div>
          <div class="mod-desc">${escapeHtml(m.description || '説明なし')}</div>
          ${m.author  ? `<div class="mod-meta">作者: ${escapeHtml(m.author)}</div>` : ''}
          ${m.version ? `<div class="mod-meta">ver ${escapeHtml(String(m.version))}</div>` : ''}
          ${m.error   ? `<div class="mod-error">ERROR: ${escapeHtml(m.error)}</div>` : ''}
          ${m._reason ? `<div class="mod-error">${escapeHtml(m._reason)}</div>` : ''}
          ${m._suspended ? `<div class="mod-error">停止の理由: ${escapeHtml(m._suspended)}（再読み込みで復帰します）</div>` : ''}
          ${m.permissions && m.permissions.length && window.mlcModGuard ? `<div class="mod-meta">権限: ${m.permissions.map(p => escapeHtml(mlcModGuard.PERM_LABELS[p] || p)).join(' / ')}</div>` : ''}
          ${m.dependencies && window.mlcModGuard && Object.keys(mlcModGuard.normalizeDeps(m.dependencies)).length ? `<div class="mod-meta">依存: ${Object.entries(mlcModGuard.normalizeDeps(m.dependencies)).map(([k, v]) => escapeHtml(k + (v === '*' ? '' : ' ' + v))).join(', ')}</div>` : ''}
        </div>
      `).join('')
    : '<div class="mod-desc">インストール済みのMODはありません。下のボタンからZIPを選んでインストールしてください。</div>';

  mlcCloseDialogContaining('#mod-modal');
  const html = `<div id="mod-modal">
      <div class="mod-install-bar">
        <label class="mlc-btn primary mod-install-btn" data-tip="ZIPファイルからMODをインストール">
          <i class="ti ti-file-zip"></i> MODをインストール
          <input type="file" accept=".zip" id="zip-mod-input" style="display:none">
        </label>
      </div>
      <div class="mod-modal-body">${items}</div>
    </div>`;
  mlcDialog({ title: 'MOD一覧', html, wide: true, buttons: [{ label: '閉じる', value: true, cancel: true }],
    onOpen: modal => {
      modal.querySelector('#zip-mod-input')?.addEventListener('change', e => {
        const file = e.target.files?.[0];
        if (file) { modal._finish(true); installZipMod(file); }
      });
      modal.querySelectorAll('.mod-toggle-btn').forEach(btn => {
        btn.addEventListener('click', async e => {
          e.stopPropagation();
          const turnOn = btn.dataset.on !== '1';
          setModEnabled(btn.dataset.zipId, turnOn);
          toast('ti-puzzle', turnOn ? 'MODを有効にしました。再読み込みします…' : 'MODを無効にしました。再読み込みします…');
          setTimeout(() => location.reload(), 500);
        });
      });
      modal.querySelectorAll('.mod-info-btn').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); showModInfo(btn.dataset.zipId); }));
      modal.querySelectorAll('.mod-update-btn').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); checkModUpdate(btn.dataset.zipId); }));
      modal.querySelectorAll('.mod-perm-btn').forEach(btn => {
        btn.addEventListener('click', e => { e.stopPropagation(); showModPermissions(btn.dataset.zipId); });
      });
      modal.querySelectorAll('.mod-settings-btn').forEach(btn => {
        btn.addEventListener('click', e => { e.stopPropagation(); AnimationApp.settings.open(btn.dataset.zipId); });
      });
      modal.querySelectorAll('.mod-log-btn').forEach(btn => {
        btn.addEventListener('click', e => { e.stopPropagation(); showModLog(btn.dataset.zipId); });
      });
      modal.querySelectorAll('.mod-uninstall-btn').forEach(btn => {
        btn.addEventListener('click', async e => {
          e.stopPropagation();
          const id = btn.dataset.zipId;
          if (!id) return;
          const deps = window.mlcModGuard ? mlcModGuard.dependentsOf(id) : [];
          const depNote = deps.length ? `\n\n⚠ 次のMODがこのMODに依存しています。再読み込み後、動かなくなります: ${deps.join(', ')}` : '';
          if (!await mlcConfirm({ title: 'MODのアンインストール', message: `MOD「${id}」をアンインストールしますか？\n（この操作の後、ページが再読み込みされます）${depNote}`, okLabel: 'アンインストール', danger: true })) return;
          await uninstallZipMod(id);
        });
      });
    } });
}

// インストール／更新の確認ダイアログ。OKなら true（信頼する発行元のチェックも、ここで保存する）
async function _confirmInstall({ manifest, chk, sig, existing, newFp }) {
  const e = escapeHtml, name = manifest.name || manifest.id;
  const cmpV = existing && existing.version != null && manifest.version != null && window.mlcModGuard ? mlcModGuard.compareVersions(manifest.version, existing.version) : null;
  const prevFp = existing && existing._meta && existing._meta.signer ? existing._meta.signer.fingerprint : null;
  const warns = [];
  if (existing && prevFp && !newFp) warns.push('以前の版は署名付きでしたが、今回の版には署名がありません。');
  else if (existing && prevFp && newFp && prevFp !== newFp) warns.push('発行元の鍵が、以前の版と違います。別の人が作り直したMODか、なりすましの可能性があります。');
  if (existing && cmpV !== null && cmpV < 0) warns.push('いま入っている版（' + existing.version + '）より古い版です。');
  const sec = [];
  sec.push('<div style="margin:0 0 10px"><b>' + e(name) + '</b>' + (manifest.version ? '　ver ' + e(manifest.version) : '') + '<span class="mod-meta">　' + e(manifest.id) + '</span></div>');
  if (existing) sec.push('<div style="margin:0 0 10px">' + (cmpV === 0 ? '同じ版が入っています。入れ直します。' : '更新: ver ' + e(existing.version == null ? '?' : existing.version) + ' → ver ' + e(manifest.version == null ? '?' : manifest.version) + (cmpV > 0 ? '（新しい版）' : cmpV < 0 ? '（古い版に戻ります）' : '')) + '</div>');
  if (chk.strict) {
    const lines = chk.permissions.length ? chk.permissions.map(p => '・' + e(mlcModGuard.PERM_LABELS[p])).join('<br>') : '（特別な権限は求めていません）';
    const deps = Object.keys(chk.dependencies);
    sec.push('<div style="margin:0 0 10px">MOD「' + e(name) + '」は次の操作を行うと宣言しています。<br><br>' + lines + (deps.length ? '<br><br>依存するMOD: ' + e(deps.join(', ')) : '') + '</div>');
  }
  if (sig.status === 'valid') {
    const trusted = mlcModSign.isTrusted(sig.fingerprint);
    sec.push('<div style="margin:0 0 10px">署名: <b style="color:#4ade80">正しい</b>（ECDSA P-256）<br>発行元: ' + e(sig.publisher || '（名前なし）') + (trusted ? '　<b>信頼済み</b>' : '') + '<br><span class="mod-meta" style="font-family:monospace">鍵の指紋: ' + e(mlcModSign.shortFp(sig.fingerprint)) + '</span>'
      + (trusted ? '' : '<br><span class="mod-meta">初めて見る発行元です。配布元が公開している指紋と同じか確かめてください。</span><br><label style="display:inline-flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="mod-trust-pub"> この発行元を信頼する（以後は更新の鍵が変わったときだけ警告）</label>') + '</div>');
  } else sec.push('<div style="margin:0 0 10px" class="mod-meta">署名: ' + (sig.status === 'unavailable' ? e(sig.reason) : 'なし') + '</div>');
  if (sig.sha256) sec.push('<div class="mod-meta" style="font-family:monospace;word-break:break-all;margin:0 0 10px">SHA-256: ' + e(sig.sha256) + '</div>');
  if (warns.length) sec.push('<div style="margin:0 0 10px;color:var(--warn,#f59e0b)">⚠ ' + warns.map(e).join('<br>⚠ ') + '</div>');
  if (manifest.isolation === 'sandbox') sec.push('<div class="mod-meta">このMODは<b>サンドボックス</b>（本体の画面・通信・本体の変数から隔離された場所）で動きます。使えるのは宣言した権限の操作だけで、画面への描画や外部との通信はできません。</div>');
  else if (chk.strict) sec.push('<div class="mod-meta">※ 宣言していない操作はMOD APIの入口で止まりますが、これは安全な隔離ではありません。信頼できるMODだけ入れてください。</div>');
  let trustIt = false;
  const r = await mlcDialog({ title: chk.strict ? 'MODが求める権限' : existing ? 'MODの更新' : 'MODのインストール確認', wide: true, html: sec.join(''),
    buttons: [{ label: 'キャンセル', value: false, cancel: true },
      { label: existing ? '更新する' : 'インストール', value: true, kind: warns.length ? 'danger' : 'primary', onClick: ov => { trustIt = !!(ov.querySelector('#mod-trust-pub') || {}).checked; } }] });
  if (r && trustIt && newFp) mlcModSign.trust(newFp, sig.publisher);
  return !!r;
}

// MODの情報（チェックサム・署名・インストール日時）
function showModInfo(id) {
  const m = LoadedZipMods.find(x => x.id === id); if (!m) return;
  const meta = m._meta || {}, e = escapeHtml, fp = meta.signer && meta.signer.fingerprint;
  const row = (k, v) => `<div style="margin:0 0 6px"><span class="mod-meta">${e(k)}</span><br><span style="word-break:break-all">${v}</span></div>`;
  const trusted = fp && window.mlcModSign && mlcModSign.isTrusted(fp);
  mlcDialog({ title: 'MODの情報: ' + (m.name || m.id), wide: true,
    html: row('ID / 版', e(m.id) + (m.version ? ' / ver ' + e(m.version) : ''))
      + row('インストール', meta.installedAt ? e(new Date(meta.installedAt).toLocaleString()) : '（記録なし）')
      + row('ZIPのSHA-256', meta.sha256 ? `<span style="font-family:monospace">${e(meta.sha256)}</span>` : '（記録なし）')
      + row('署名', fp ? `ECDSA P-256　発行元: ${e(meta.signer.publisher || '（名前なし）')}${trusted ? '　<b>信頼済み</b>' : ''}<br><span style="font-family:monospace">鍵の指紋 ${e(window.mlcModSign.shortFp(fp))}</span><br><span class="mod-meta" style="font-family:monospace;word-break:break-all">${e(fp)}</span>` : 'なし')
      + (m.updateUrl ? row('更新の確認先', e(m.updateUrl)) : ''),
    buttons: [{ label: '閉じる', value: 'close', cancel: true }].concat(fp ? [{ label: trusted ? '信頼を外す' : 'この発行元を信頼する', value: 'toggle' }] : []) })
    .then(v => { if (v === 'toggle') { trusted ? mlcModSign.untrust(fp) : mlcModSign.trust(fp, meta.signer.publisher); toast('ti-shield-check', trusted ? '信頼を外しました' : '信頼する発行元に登録しました'); } });
}

// 更新の確認（利用者が押したときだけ。mod.json の updateUrl（https）から { version, url, notes, sha256 } を読む）
async function checkModUpdate(id) {
  const m = LoadedZipMods.find(x => x.id === id); if (!m || !m.updateUrl) return;
  let u; try { u = new URL(m.updateUrl); } catch (e) { u = null; }
  if (!u || u.protocol !== 'https:') { await mlcAlert({ title: '更新の確認', message: '更新の確認先は https のURLだけ使えます: ' + m.updateUrl }); return; }
  if (!await mlcConfirm({ title: '更新の確認', message: '次のURLに、MODの最新の版を問い合わせます。MODの名前や利用者の情報は送りません。\n\n' + u.href, okLabel: '確認する' })) return;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(u.href, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal }); clearTimeout(t);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const info = await res.json();
    if (!info || typeof info.version !== 'string') throw new Error('version がありません');
    const c = window.mlcModGuard ? mlcModGuard.compareVersions(info.version, m.version) : null;
    const e = escapeHtml, link = typeof info.url === 'string' && /^https:\/\//.test(info.url) ? info.url : null;
    mlcDialog({ title: '更新の確認: ' + (m.name || m.id), wide: true,
      html: `<div style="margin:0 0 8px">${c > 0 ? `<b>新しい版があります</b>: ver ${e(m.version || '?')} → ver ${e(info.version)}` : c === 0 ? '最新の版です（ver ' + e(info.version) + '）' : 'いまの版（' + e(m.version || '?') + '）の方が新しいか、比べられません（公開されている版: ' + e(info.version) + '）'}</div>`
        + (info.notes ? `<div class="mod-desc" style="white-space:pre-wrap;margin:0 0 8px">${e(String(info.notes).slice(0, 2000))}</div>` : '')
        + (link ? `<div class="mod-meta" style="word-break:break-all;margin:0 0 8px">入手先: ${e(link)}（開いてダウンロードし、MOD一覧の「ZIPをインストール」で入れてください）</div>` : '')
        + (info.sha256 ? `<div class="mod-meta" style="font-family:monospace;word-break:break-all">公開されたSHA-256: ${e(String(info.sha256).slice(0, 64))}<br>ダウンロードしたZIPのインストール確認に出るSHA-256と同じか確かめてください。</div>` : ''),
      buttons: [{ label: '閉じる', value: true, kind: 'primary', cancel: true }] });
  } catch (err) {
    await mlcAlert({ title: '更新を確認できませんでした', message: '理由: ' + (err.name === 'AbortError' ? '時間切れ' : err.message) + '\n\n（通信できない、または確認先が許可していない可能性があります）' });
  }
}

// MODごとの権限（あとから外せる）。宣言したMODは宣言した権限の中から、従来のMODは全部の中から選ぶ
function showModPermissions(id) {
  if (!window.mlcModGuard) return;
  const info = mlcModGuard.permInfo(id), labels = mlcModGuard.PERM_LABELS;
  const note = info.strict
    ? 'このMODが宣言した権限です。外した権限が必要な操作は、使うと止まります。'
    : 'このMODは権限を宣言していない従来の形式で、いまは全機能を使えます。外した権限が必要な操作は、使うと止まります（動かなくなるMODもあります）。';
  const rows = Object.keys(labels).map(p => {
    const declared = info.declared.includes(p), on = info.granted.includes(p);
    return `<label style="display:flex;gap:8px;align-items:flex-start;margin:0 0 8px;${declared ? '' : 'opacity:.45'}"><input type="checkbox" data-perm="${escapeHtml(p)}" ${on ? 'checked' : ''} ${declared ? '' : 'disabled'} style="margin-top:3px"><span><b>${escapeHtml(p)}</b>　${escapeHtml(labels[p])}${declared ? '' : '（宣言なし）'}</span></label>`;
  }).join('');
  let picked = null;
  mlcDialog({ title: 'MODの権限: ' + id, wide: true,
    html: `<div class="mod-desc" style="margin:0 0 10px">${escapeHtml(note)}</div>${rows}<div class="mod-meta">変更は、次にMODがAPIを使うときから効きます。購読（イベント・物理）は外すとすぐ解除されます。画面に足したボタンなどは、再読み込みで消えます。</div>`,
    buttons: [{ label: 'キャンセル', value: 'cancel', cancel: true }, { label: '初期状態に戻す', value: 'reset' },
      { label: '保存', value: 'save', kind: 'primary', onClick: ov => { picked = [...ov.querySelectorAll('input[data-perm]:checked')].map(x => x.dataset.perm); } }]
  }).then(v => {
    if (v === 'save') mlcModGuard.setGrants(id, picked);
    else if (v === 'reset') mlcModGuard.setGrants(id, null);
    else return;
    toast('ti-shield-check', 'MODの権限を変更しました');
  });
}

// MODごとのログ（MODの api.log と、本体が捕まえたエラー）
function showModLog(id) {
  const logs = (window.AnimationApp && AnimationApp.getModLogs) ? AnimationApp.getModLogs(id) : [];
  const fmt = l => new Date(l.t).toLocaleTimeString() + ' [' + l.level + '] ' + l.msg;
  const body = logs.length ? logs.map(l => `<div class="mod-meta" style="${l.level === 'error' ? 'color:var(--warn)' : ''}">${escapeHtml(fmt(l))}</div>`).join('')
    : '<div class="mod-desc">ログはまだありません（読み込み時の記録と、MODの api.log、MODのエラーがここに出ます）。</div>';
  mlcDialog({ title: 'MODのログ: ' + id, html: `<div style="max-height:50vh;overflow:auto;font-family:monospace">${body}</div>`, wide: true,
    buttons: [{ label: 'コピー', value: false, id: 'mod-log-copy' }, { label: '閉じる', value: true, cancel: true }],
    onOpen: modal => { modal.querySelector('#mod-log-copy')?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); try { navigator.clipboard.writeText(logs.map(fmt).join('\n')); toast('ti-copy', 'ログをコピーしました'); } catch (err) { /* noop */ } }); } });
}

function escapeHtml(v) {
  return String(v).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])
  );
}

document.getElementById('mods-btn')?.addEventListener('click', showModsModal);
