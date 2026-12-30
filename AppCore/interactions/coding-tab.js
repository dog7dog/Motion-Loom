// ══════════════════════════════════════════════════════════════
// コーディングタブ（Blocklyビジュアルプログラミング）
//   Blockly本体はCDNから遅延ロードする（タブを初めて開いたとき）。
//   GSAP/Monacoと同じ方針で、起動時には読み込まない。
//
//   データの流れ:
//     Blocklyワークスペース（編集可能な原本）
//        ↓ 変更のたびに150msデバウンスで再生成
//     interactions（導出データ）
//        ↓ codegen-css / codegen-js
//     CSS + JS  →  キャンバスタブの実DOMへ
//
//   interactions を手で編集しないのが要点。原本は常にワークスペース側にあり、
//   .mlc にもワークスペースのJSONを保存して読み込み時に再生成する。
// ══════════════════════════════════════════════════════════════

const BLOCKLY_VERSION = '11.2.1';

let mlcBlocklyWorkspace = null;
let _blocklyLoading = null;
let _blocklyRegenTimer = null;
// 読み込み直後などに「まだワークスペースが無い状態」で上書き保存されないよう、
// 復元待ちのデータをここに退避しておく
let _pendingBlocklyState = null;

function loadBlockly() {
  if (typeof Blockly !== 'undefined') return Promise.resolve();
  if (_blocklyLoading) return _blocklyLoading;

  // BlocklyのバンドルはUMD。AMDローダー(define.amd)が居るとそちらを優先し
  // window.Blockly を作らないため、テキストエディタのMonaco(AMDローダー)と衝突する。
  // scriptタグで読むとタイミング次第で（ダウンロード中にMonacoが載ると）すり抜けるので、
  // ソースを取得して define/module/exports を伏せた状態で実行し、
  // 必ずグローバルに載る経路を通す。
  const url = 'https://cdn.jsdelivr.net/npm/blockly@' + BLOCKLY_VERSION + '/blockly.min.js';
  _blocklyLoading = fetch(url)
    .then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    })
    .then(code => {
      new Function('define', 'module', 'exports', code)(undefined, undefined, undefined);
      if (typeof Blockly === 'undefined') throw new Error('Blocklyを読み込めませんでした');
      return loadBlocklyJapanese();
    })
    .catch(err => {
      _blocklyLoading = null;
      throw err;
    });

  return _blocklyLoading;
}

// 標準ブロック（分岐・繰り返し・変数・関数）の表示を日本語にする。
// 失敗しても英語のまま動くので、読み込めなければ黙って諦める。
function loadBlocklyJapanese() {
  const url = 'https://cdn.jsdelivr.net/npm/blockly@' + BLOCKLY_VERSION + '/msg/ja.js';
  return fetch(url)
    .then(r => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))))
    .then(code => {
      // 言語ファイルもUMD。exports があるとCommonJS経路(require)に入って落ちるので、
      // コア本体と同じく伏せてグローバル経路（Blockly.Msg へ直接書き込む）を通す。
      new Function('define', 'module', 'exports', code)(undefined, undefined, undefined);
    })
    .catch(err => console.warn('Blocklyの日本語表示を読み込めませんでした', err));
}

// ── コーディングタブを開いていないときのコード生成 ─────────────────
//   Blockly本体はコーディングタブを初めて開くときに読み込む（遅延ロード）。
//   .mlc を開いてすぐ「プレビュー」「書き出し」をすると、まだワークスペースが無く、
//   分岐・くり返し・待つ・スクロール移動のような命令的なコードが丸ごと抜け落ちていた。
//   画面を持たない（headless）ワークスペースに保存済みのブロックを読み込めば、
//   タブを開かなくても同じコードを作れる。
let _headlessWs = null;
let _headlessFor = null;

function _disposeHeadlessWorkspace() {
  if (_headlessWs) { try { _headlessWs.dispose(); } catch (e) { /* noop */ } }
  _headlessWs = null; _headlessFor = null;
}

// コード生成に使うワークスペース（画面ありを優先。無ければ保存済みデータから作る）
function mlcWorkspaceForCodegen() {
  if (mlcBlocklyWorkspace) return mlcBlocklyWorkspace;
  if (!_pendingBlocklyState || typeof Blockly === 'undefined') return null;
  if (_headlessFor !== _pendingBlocklyState) {
    _disposeHeadlessWorkspace();
    try {
      defineMlcBlocks();
      const ws = new Blockly.Workspace();
      Blockly.serialization.workspaces.load(typeof mlcModBlocksPrepareState === 'function' ? mlcModBlocksPrepareState(_pendingBlocklyState) : _pendingBlocklyState, ws);
      _headlessWs = ws;
      _headlessFor = _pendingBlocklyState;
    } catch (e) {
      console.warn('ブロックの読み込み（画面なし）に失敗しました', e);
      _disposeHeadlessWorkspace();
      return null;
    }
  }
  return _headlessWs;
}

// 保存済みのブロックがあるのにBlocklyが未読み込みなら、読み込む。
// 読み込めたら true。不要なら即 true。ネットワーク失敗なら false。
function ensureBlocklyForCodegen() {
  if (mlcBlocklyWorkspace || !_pendingBlocklyState || typeof Blockly !== 'undefined') return Promise.resolve(true);
  return loadBlockly().then(() => true).catch(err => { console.warn(err); return false; });
}
function needsBlocklyLoadForCodegen() {
  return !mlcBlocklyWorkspace && !!_pendingBlocklyState && typeof Blockly === 'undefined';
}

// ワークスペースの内容から interactions を作り直し、
// キャンバスタブを見ているならその場で反映する
function regenerateInteractionsFromBlockly(opts) {
  const ws = mlcWorkspaceForCodegen();
  if (!ws) return;
  // 旧形式（ブロックなし・動きだけ）のファイルを読み込んだ直後は、空のワークスペースで動きを消さない
  if (window._wamKeepLegacyInteractions && ws.getAllBlocks(false).length === 0) return;

  const rules = blocklyWorkspaceToInteractions(ws);
  interactions.splice(0, interactions.length, ...rules);

  const warnings = []
    .concat(typeof findInteractionConflicts === 'function' ? findInteractionConflicts() : [])
    .concat(typeof findMissingInteractionTargets === 'function' ? findMissingInteractionTargets() : [])
    .concat(typeof findScrollValueMisuse === 'function' ? findScrollValueMisuse(ws) : [])
    .concat(typeof findScrubWithControlFlow === 'function' ? findScrubWithControlFlow(ws) : [])
    .concat(typeof findModBlockProblems === 'function' ? findModBlockProblems(ws) : []);
  renderCodingPreview(warnings);

  if (typeof isInteractionPreviewActive === 'function' && isInteractionPreviewActive()) {
    applyInteractions(opts);
  }

  // テキストエディタにも同じプログラムを映す
  if (typeof syncGeneratedCodeToEditor === 'function') syncGeneratedCodeToEditor();
}

// ブロックからルールだけを作り直す（画面まわりの更新はしない）。
// 「変形」「軌道」は図形の今の位置から差分を出しているので、
// 書き出す直前など、最新の配置を反映したいときに使う。
function refreshInteractionsFromBlockly() {
  const ws = mlcWorkspaceForCodegen();
  if (!ws) return false;
  interactions.splice(0, interactions.length, ...blocklyWorkspaceToInteractions(ws));
  return true;
}

function scheduleBlocklyRegen() {
  clearTimeout(_blocklyRegenTimer);
  // ブロックをドラッグしている間ずっと再生成しないよう、少し待ってからまとめて処理する
  _blocklyRegenTimer = setTimeout(regenerateInteractionsFromBlockly, 150);
}

// 生成されたCSS/JSと警告をコーディングタブ右側に表示する
function renderCodingPreview(warnings) {
  const codeEl = document.getElementById('coding-generated');
  if (codeEl && typeof generateInteractionCode === 'function') {
    const { css, js } = generateInteractionCode();
    codeEl.textContent =
      '/* ── CSS ── */\n' + (css || '(まだありません)') +
      '\n\n/* ── JS ── */\n' + (js || '(不要 / まだありません)');
  }

  const warnEl = document.getElementById('coding-warnings');
  if (warnEl) {
    const list = warnings || [];
    warnEl.innerHTML = list.length
      ? list.map(w => '<div>⚠ ' + w.message + '</div>').join('')
      : '';
  }

  const countEl = document.getElementById('coding-rule-count');
  if (countEl) {
    // 「ルール」は動きの組。分岐・待つ・物理演算などを含むブロックは別の経路で動くので、
    // ワークスペースのトリガー（帽子）ブロックの数も数える（物理だけの作品が「0件」に見えないように）
    const ws = typeof mlcBlocklyWorkspace !== 'undefined' ? mlcBlocklyWorkspace : null;
    const stacks = ws ? ws.getTopBlocks(false).filter(b => MLC_TRIGGER_BLOCKS[b.type]).length : 0;
    const rules = (interactions || []).length;
    countEl.textContent = Math.max(stacks, rules) + ' 件のルール';
    // 何も置かれていないときだけ、ワークスペース中央に最初の一歩のヒントを出す
    const area = document.getElementById('blockly-area');
    if (area) {
      let hint = document.getElementById('coding-empty-hint');
      const empty = ws && ws.getAllBlocks(false).length === 0 && rules === 0;
      if (empty && !hint) {
        hint = document.createElement('div');
        hint.id = 'coding-empty-hint';
        hint.innerHTML = '<b>ここにブロックを置いて動きを作ります</b>左の「トリガー」から「〇をクリックしたとき」などをドラッグして置き、その下に「アクション」をつなげましょう。';
        area.appendChild(hint);
      }
      if (hint) hint.style.display = empty ? '' : 'none';
    }
  }
}

// ブロック一覧（フライアウト）の大きさ。コンパクトだとワークスペースを広く使える
function setupPaletteSize() {
  const btn = document.getElementById('btn-palette-size');
  const ws = mlcBlocklyWorkspace;
  const fly = ws && ws.getFlyout && ws.getFlyout();
  if (!btn || !fly) return;
  let compact = true;
  try { compact = localStorage.getItem('wam-palette') !== 'normal'; } catch (_) {}
  const apply = () => {
    fly.getFlyoutScale = () => compact ? 0.68 : ws.scale;
    btn.querySelector('span').textContent = '一覧: ' + (compact ? 'コンパクト' : '標準');
    if (fly.isVisible && fly.isVisible()) fly.reflow && fly.reflow();
  };
  btn.onclick = () => {
    compact = !compact;
    try { localStorage.setItem('wam-palette', compact ? 'compact' : 'normal'); } catch (_) {}
    apply();
    const tb = ws.getToolbox && ws.getToolbox();
    if (tb && tb.getSelectedItem && tb.getSelectedItem()) tb.clearSelection && tb.clearSelection();
  };
  apply();
}

function initCodingTab() {
  const area = document.getElementById('blockly-area');
  if (!area || mlcBlocklyWorkspace) {
    if (mlcBlocklyWorkspace && typeof Blockly !== 'undefined') {
      // タブ表示のたびにサイズを取り直す（非表示中は0pxのため）
      Blockly.svgResize(mlcBlocklyWorkspace);
      // 図形が増減しているかもしれないのでドロップダウンを作り直させる
      mlcBlocklyWorkspace.getAllBlocks(false).forEach(b => b.render && b.render());
    }
    return;
  }

  loadBlockly().then(() => {
    defineMlcBlocks();

    mlcBlocklyWorkspace = Blockly.inject(area, {
      media: 'https://cdn.jsdelivr.net/npm/blockly@' + BLOCKLY_VERSION + '/media/',
      toolbox: mlcToolboxJson(),
      trashcan: true,
      zoom: { controls: true, wheel: true, startScale: 0.9 },
      grid: { spacing: 24, length: 3, colour: '#333', snap: true },
      renderer: 'zelos'
    });

    setupPaletteSize();

    if (_pendingBlocklyState) {
      restoreBlocklyState(_pendingBlocklyState);
      _pendingBlocklyState = null;
    }
    _disposeHeadlessWorkspace();

    mlcBlocklyWorkspace.addChangeListener(e => {
      // UIイベント（選択・スクロール等）では作り直さない
      if (e && e.isUiEvent) return;
      // 読み込み・新規作成による復元で届くイベントは「ユーザーの変更」ではないので、未保存扱いにしない
      if (Date.now() > _blocklyQuietUntil) { window._wamKeepLegacyInteractions = false; if (typeof markDirty === 'function') markDirty(); }
      scheduleBlocklyRegen();
    });

    Blockly.svgResize(mlcBlocklyWorkspace);
    regenerateInteractionsFromBlockly();
  }).catch(err => {
    console.error(err);
    area.innerHTML = '<div style="padding:16px;color:var(--fg3)">Blocklyの読み込みに失敗しました。'
      + 'ネットワーク接続を確認してください。</div>';
  });
}

// ── .mlc への保存/復元 ────────────────────────────────────────
function serializeBlocklyState() {
  if (!mlcBlocklyWorkspace || typeof Blockly === 'undefined') {
    // まだ開いていない場合は、読み込んだ内容をそのまま保持して書き戻す
    return _pendingBlocklyState || null;
  }
  try {
    return Blockly.serialization.workspaces.save(mlcBlocklyWorkspace);
  } catch (e) {
    console.warn('Blocklyワークスペースの保存に失敗しました', e);
    return null;
  }
}

let _blocklyQuietUntil = 0; // Blocklyのイベントは非同期で届くため、復元直後の短い間は未保存扱いにしない
function restoreBlocklyState(state, opts) {
  _blocklyQuietUntil = Date.now() + 600;
  const clearWhenEmpty = !!(opts && opts.clearWhenEmpty);
  if (!state) {
    // 新規作成や、ブロックを持たない旧形式のファイルを開いたとき:
    // 前の作品のブロックが残らないよう、ワークスペースを空にする
    if (!clearWhenEmpty) return;
    _pendingBlocklyState = null;
    _disposeHeadlessWorkspace();
    if (mlcBlocklyWorkspace) {
      try {
        mlcBlocklyWorkspace.clear();
        regenerateInteractionsFromBlockly();
      } catch (e) { console.warn('Blocklyワークスペースを空にできませんでした', e); }
    }
    return;
  }
  if (!mlcBlocklyWorkspace || typeof Blockly === 'undefined') {
    // タブを開いたときに復元する
    _pendingBlocklyState = state;
    return;
  }
  try {
    Blockly.serialization.workspaces.load(typeof mlcModBlocksPrepareState === 'function' ? mlcModBlocksPrepareState(state) : state, mlcBlocklyWorkspace);
    regenerateInteractionsFromBlockly();
  } catch (e) {
    console.warn('Blocklyワークスペースの復元に失敗しました', e);
    // 復元できないブロックが混ざっていても、作品全体の読み込みは続ける
    if (typeof toast === 'function') toast('ti-alert-triangle', '一部のブロックを復元できませんでした');
  }
}
