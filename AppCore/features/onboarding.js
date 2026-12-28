// ══════════════════════════════════════════════════════════════
// はじめてのガイド
//   ・ようこそ画面（初回起動。あとからヘルプメニューで再表示できる）
//   ・サンプル作品ギャラリー（samples/samples.js の window.WAM_SAMPLES を使う）
//   ・操作しながら学べるチュートリアル（対象をハイライトして順番に案内）
//   ・何も置かれていないときの案内
//   ・ヘルプメニュー
//
//   どれもいつでも閉じられ、既存の作業を邪魔しない（ガイドの下の操作はそのまま効く）。
//   サーバー不要: サンプルは samples.js に埋め込み済みなので file:// でも動く。
// ══════════════════════════════════════════════════════════════
(function () {
  const WELCOME_KEY = 'wamWelcomeSeen';
  const TUTORIAL_KEY = 'wamTutorialDone';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 保存領域が使えなくても動く */ } }
  };
  const $ = sel => document.querySelector(sel);
  const LEVELS = { 1: '初級', 2: '中級', 3: '上級' };

  // ── サンプルギャラリー ─────────────────────────────────────
  //   一覧（タイトル・サムネイル等）は samples/samples.js、作品の中身は
  //   samples/data/<id>.js を「開いたとき」にだけ読み込む（起動を軽くするため）。
  const CATEGORIES = { ui: 'UIパーツ', web: 'Webサイト', motion: 'アニメーション演出', scroll: 'スクロール', physics: '物理演算', material: 'マテリアル', destruction: '破壊表現' };

  function loadSampleProject(id) {
    window.WAM_SAMPLE_DATA = window.WAM_SAMPLE_DATA || {};
    if (window.WAM_SAMPLE_DATA[id]) return Promise.resolve(window.WAM_SAMPLE_DATA[id]);
    return new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = './samples/data/' + encodeURIComponent(id) + '.js';
      sc.onload = () => { sc.remove(); window.WAM_SAMPLE_DATA[id] ? resolve(window.WAM_SAMPLE_DATA[id]) : reject(new Error('サンプルの中身が空です')); };
      sc.onerror = () => { sc.remove(); reject(new Error('samples/data/' + id + '.js を読み込めませんでした')); };
      document.head.appendChild(sc);
    });
  }

  function openSampleGallery() {
    const list = window.WAM_SAMPLES || [];
    if (!list.length) {
      mlcAlert({ title: 'サンプルが見つかりません', message: 'samples フォルダ（samples.js）が index.html と同じ場所にあるか確認してください。' });
      return;
    }
    const esc = mlcEscapeHtml;
    const card = sm => `
      <div class="wam-sample" data-id="${esc(sm.id)}" data-level="${sm.level}" data-cat="${esc(sm.category || '')}" data-rec="${sm.recommended ? 1 : 0}"
           data-q="${esc([sm.title, sm.desc, (sm.tags || []).join(' '), (sm.learn || []).join(' ')].join(' ').toLowerCase())}">
        <img src="${esc(sm.thumb)}" alt="${esc(sm.title)}のプレビュー" loading="lazy" decoding="async" width="480" height="270">
        <div class="wam-sample-body">
          <div class="wam-sample-head"><span class="wam-level lv${sm.level}">${LEVELS[sm.level] || ''}</span><span class="wam-cat">${esc(CATEGORIES[sm.category] || '')}</span>${sm.recommended ? '<span class="wam-rec">初心者におすすめ</span>' : ''}</div>
          <strong class="wam-sample-title">${esc(sm.title)}</strong>
          <p>${esc(sm.desc)}</p>
          <ul>${(sm.learn || []).map(l => '<li>' + esc(l) + '</li>').join('')}</ul>
          <button type="button" class="mlc-btn primary sm" data-open="${esc(sm.id)}"><i class="ti ti-folder-open"></i> このサンプルを開く</button>
        </div>
      </div>`;
    const chips = (attr, items) => items.map(([v, l], i) => `<button type="button" class="mlc-chip${i === 0 ? ' on' : ''}" data-${attr}="${v}">${l}</button>`).join('');
    const html = `
      <div class="wam-sample-tools">
        <input type="search" class="mlc-input" id="wam-sample-q" placeholder="キーワードで探す（例: ボタン、スクロール）" aria-label="サンプルを検索">
        <div class="wam-sample-filter" role="group" aria-label="難易度で絞り込み">${chips('lv', [['0', '難易度: すべて'], ['1', '初級'], ['2', '中級'], ['3', '上級']])}</div>
        <div class="wam-sample-filter" role="group" aria-label="カテゴリで絞り込み">${chips('cat', [['', 'カテゴリ: すべて'], ...Object.entries(CATEGORIES)])}
          <button type="button" class="mlc-chip" id="wam-sample-rec" aria-pressed="false">★ 初心者におすすめ</button></div>
        <div class="wam-sample-count" id="wam-sample-count" aria-live="polite"></div>
      </div>
      <div class="wam-sample-grid">${list.map(card).join('')}</div>
      <div class="wam-sample-empty" id="wam-sample-empty" hidden>条件に合うサンプルがありません。条件を変えてみてください。</div>
      <div class="wam-sample-note">開いたサンプルは自由に編集できます。「保存」すると、自分の作品として .mlc ファイルに残せます。</div>`;
    mlcDialog({
      title: 'サンプルから始める（' + list.length + '作品）', html, wide: true,
      buttons: [{ label: '閉じる', value: null, cancel: true }],
      onOpen(overlay, finish) {
        const st = { lv: '0', cat: '', rec: false, q: '' };
        const apply = () => {
          let n = 0;
          overlay.querySelectorAll('.wam-sample').forEach(c => {
            const ok = (st.lv === '0' || c.dataset.level === st.lv) && (!st.cat || c.dataset.cat === st.cat) && (!st.rec || c.dataset.rec === '1')
              && (!st.q || st.q.split(/\s+/).every(w => c.dataset.q.includes(w)));
            c.hidden = !ok; if (ok) n++;
          });
          overlay.querySelector('#wam-sample-count').textContent = n + '件を表示中';
          overlay.querySelector('#wam-sample-empty').hidden = n > 0;
        };
        overlay.querySelectorAll('[data-lv]').forEach(b => b.addEventListener('click', () => { overlay.querySelectorAll('[data-lv]').forEach(x => x.classList.toggle('on', x === b)); st.lv = b.dataset.lv; apply(); }));
        overlay.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => { overlay.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b)); st.cat = b.dataset.cat; apply(); }));
        const rec = overlay.querySelector('#wam-sample-rec');
        rec.addEventListener('click', () => { st.rec = !st.rec; rec.classList.toggle('on', st.rec); rec.setAttribute('aria-pressed', String(st.rec)); apply(); });
        overlay.querySelector('#wam-sample-q').addEventListener('input', e => { st.q = e.target.value.trim().toLowerCase(); apply(); });
        overlay.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { const id = b.dataset.open; finish(null); openSample(id); }));
        apply();
      }
    });
  }

  async function openSample(id) {
    const sm = (window.WAM_SAMPLES || []).find(x => x.id === id);
    if (!sm) return;
    if (!(await confirmDiscardChanges('サンプルを開く'))) return;
    let proj;
    try { proj = await loadSampleProject(id); }
    catch (e) { mlcAlert({ title: 'サンプルを開けませんでした', message: e.message + '\n\n今の作品はそのままです。' }); return; }
    // 埋め込みデータは書き換えられないよう、毎回コピーを渡す
    if (loadProjectFromText(JSON.stringify(proj), sm.title)) {
      if (window.mpShowView) window.mpShowView('design');
      setStatus('サンプル「' + sm.title + '」を開きました');
    }
  }
  window.wamLoadSampleProject = loadSampleProject;

  // ── ようこそ画面 ──────────────────────────────────────────
  function openWelcome() {
    if (document.getElementById('wam-welcome')) return;
    const html = `
      <div id="wam-welcome">
        <p class="wam-welcome-lead">図形を置いて、ブロックを組み立てるだけで、動くWebページが作れます。<br>まずは、やりたいことを選んでください。</p>
        <div class="wam-welcome-grid">
          <button type="button" class="wam-welcome-card" data-w="new"><i class="ti ti-file-plus"></i><strong>新しく作る</strong><span>まっさらなキャンバスから始めます</span></button>
          <button type="button" class="wam-welcome-card" data-w="sample"><i class="ti ti-layout-grid"></i><strong>サンプルから始める</strong><span>42種類の作品を、そのまま編集できます</span></button>
          <button type="button" class="wam-welcome-card" data-w="tutorial"><i class="ti ti-school"></i><strong>使い方を見る</strong><span>操作しながら、5分でひと通り体験</span></button>
        </div>
        <label class="mlc-field wam-welcome-skip"><input type="checkbox" id="wam-welcome-never" checked> 次回から自動で表示しない（ヘルプ ❓ からいつでも開けます）</label>
      </div>`;
    mlcDialog({
      title: (window.WAM_PRODUCT ? WAM_PRODUCT.name : 'WEBAnimationMaker') + ' へようこそ', html, wide: true,
      buttons: [{ label: 'スキップ', value: 'skip', cancel: true }],
      onOpen(overlay, finish) {
        overlay.querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', () => {
          if (overlay.querySelector('#wam-welcome-never')?.checked) store.set(WELCOME_KEY, '1');
          finish(b.dataset.w);
        }));
      }
    }).then(choice => {
      // どの選び方でも、「次回から表示しない」が入っていれば覚える
      const never = document.getElementById('wam-welcome-never');
      store.set(WELCOME_KEY, '1');
      if (choice === 'sample') openSampleGallery();
      else if (choice === 'tutorial') startTutorial();
      else if (choice === 'new') { if (typeof openCanvasSizeModal === 'function') openCanvasSizeModal({ mode: 'new' }); }
    });
  }

  // ── チュートリアル ────────────────────────────────────────
  let tut = null; // { i, timer, raf, el, ring, stageHandler }

  const q = sel => document.querySelector(sel);
  function toolboxCategory(label) {
    return [...document.querySelectorAll('.blocklyToolboxCategory')].find(c => c.textContent.trim() === label) || null;
  }
  function firstShapeId() {
    if (typeof ensureShapeIds === 'function') ensureShapeIds();
    return shapes.length ? shapes[0].id : null;
  }
  function hasClickRule() {
    return !!(mlcBlocklyWorkspace && mlcBlocklyWorkspace.getBlocksByType('mlc_when_click').length);
  }
  function hasClickScale() {
    if (!mlcBlocklyWorkspace) return false;
    return mlcBlocklyWorkspace.getBlocksByType('mlc_action_scale').some(b => {
      let p = b.getPreviousBlock();
      while (p && p.getPreviousBlock()) p = p.getPreviousBlock();
      return p && p.type === 'mlc_when_click';
    });
  }
  function ensureCodingReady() {
    return new Promise(res => {
      if (window.mpShowView) window.mpShowView('coding');
      const t = setInterval(() => { if (mlcBlocklyWorkspace) { clearInterval(t); res(); } }, 100);
      setTimeout(() => { clearInterval(t); res(); }, 15000);
    });
  }

  const STEPS = [
    {
      view: 'design', title: '四角形ツールを選ぶ',
      body: '画面右の道具の中から「四角形」（□のボタン）をクリックしてください。',
      target: () => q('[data-tool="rect"]'),
      done: () => tool === 'rect' || shapes.length > 0,
      auto: () => setTool('rect')
    },
    {
      view: 'design', title: '四角形を描く',
      body: '白い枠の中をドラッグして、四角形を描きます。大きさは自由です。',
      target: () => q('#cv'),
      done: () => shapes.length > 0,
      auto: () => {
        saveState();
        const r = { type: 'rect', x: 440, y: 250, w: 400, h: 220, color: '#6366f1', strokeColor: null, sw: 0, rr: 24, rot: 0, opa: 100, dash: '0', fill: true, scaleX: 1, scaleY: 1, hidden: false, name: '四角形', layerId: getDrawableActiveLayerId() };
        shapes.push(r); selected = r; syncAll();
      }
    },
    {
      view: 'coding', title: '「コーディング」タブを開く',
      body: '画面上の「コーディング」タブをクリックします。ここでブロックを組み立てて、動きを作ります。',
      target: () => q('#tab-coding'),
      done: () => currentView() === 'coding',
      auto: () => window.mpShowView('coding')
    },
    {
      view: 'coding', title: 'クリックされたとき、を置く',
      body: '左の「トリガー」を開き、「○○をクリックしたとき」のブロックを、右の空いている場所へドラッグします。',
      target: () => toolboxCategory('トリガー') || q('.blocklyToolboxDiv'),
      done: hasClickRule,
      auto: async () => {
        await ensureCodingReady();
        const id = firstShapeId();
        if (!id || hasClickRule()) return;
        Blockly.serialization.blocks.append({ type: 'mlc_when_click', x: 40, y: 40, fields: { TRIGGER_EL: id } }, mlcBlocklyWorkspace);
      }
    },
    {
      view: 'coding', title: '拡大するアニメーションをつなぐ',
      body: '左の「アクション」を開き、「○○を1.2倍にする」を、さきほどのブロックの下へカチッとつなぎます。',
      target: () => toolboxCategory('アクション') || q('.blocklyToolboxDiv'),
      done: hasClickScale,
      auto: async () => {
        await ensureCodingReady();
        const id = firstShapeId();
        if (!id) return;
        let top = mlcBlocklyWorkspace.getBlocksByType('mlc_when_click')[0];
        if (!top) top = Blockly.serialization.blocks.append({ type: 'mlc_when_click', x: 40, y: 40, fields: { TRIGGER_EL: id } }, mlcBlocklyWorkspace);
        const act = Blockly.serialization.blocks.append({ type: 'mlc_action_scale', fields: { TARGET_EL: id, TO: 1.2 } }, mlcBlocklyWorkspace);
        let last = top; while (last.getNextBlock()) last = last.getNextBlock();
        last.nextConnection.connect(act.previousConnection);
      }
    },
    {
      view: 'canvas', title: '「キャンバス」タブで動かす',
      body: '画面上の「キャンバス」タブをクリックします。作った動きが、本物のWebページとして動きます。',
      target: () => q('#tab-canvas'),
      done: () => currentView() === 'canvas',
      auto: () => window.mpShowView('canvas')
    },
    {
      view: 'canvas', title: '四角形をクリックしてみる',
      body: '四角形をクリックしてください。ぐっと大きくなります。もう一度クリックすると元に戻ります。',
      target: () => q('#mlc-stage [class^="el-"], #mlc-stage > div') || q('#mlc-stage'),
      done: () => !!tut && tut.stageClicked,
      auto: () => { const el = q('#mlc-stage [class^="el-"], #mlc-stage > div'); if (el) el.click(); if (tut) tut.stageClicked = true; }
    },
    {
      view: 'canvas', title: 'HTMLとして書き出す',
      body: '「書き出し」をクリックすると、そのまま公開できるHTMLファイルが保存されます。',
      target: () => q('#btn-site-export'),
      done: () => !!tut && tut.exported,
      auto: () => exportSiteHtml()
    }
  ];

  function startTutorial() {
    if (tut) return;
    (async () => {
      const hasWork = shapes.length > 0 || interactions.length > 0 || isProjectDirty();
      if (hasWork) {
        if (!(await confirmDiscardChanges('チュートリアル用に新しいプロジェクトを作る'))) return;
      }
      if (window.mpShowView) window.mpShowView('design');
      _createNewProject(1280, 720);
      store.set(WELCOME_KEY, '1');
      beginTutorial();
    })();
  }

  function beginTutorial() {
    const el = document.createElement('div');
    el.id = 'wam-tut';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'チュートリアル');
    const ring = document.createElement('div');
    ring.id = 'wam-tut-ring';
    document.body.append(ring, el);
    tut = { i: 0, el, ring, stageClicked: false, exported: false };
    tut.onExport = () => { tut.exported = true; };
    tut.onStage = e => { if (e.target.closest && e.target.closest('#mlc-stage') && e.target !== document.getElementById('mlc-stage')) tut.stageClicked = true; };
    window.addEventListener('wam:export', tut.onExport);
    document.addEventListener('click', tut.onStage, true);
    renderStep();
    tut.timer = setInterval(checkStep, 300);
    const loop = () => { if (!tut) return; placeRing(); tut.raf = requestAnimationFrame(loop); };
    tut.raf = requestAnimationFrame(loop);
  }

  function stopTutorial(completed) {
    if (!tut) return;
    clearInterval(tut.timer);
    cancelAnimationFrame(tut.raf);
    window.removeEventListener('wam:export', tut.onExport);
    document.removeEventListener('click', tut.onStage, true);
    tut.el.remove(); tut.ring.remove();
    tut = null;
    if (completed) store.set(TUTORIAL_KEY, '1');
    updateEmptyHint();
  }

  function placeRing() {
    if (!tut || tut.i >= STEPS.length) { if (tut) tut.ring.style.display = 'none'; return; }
    const step = STEPS[tut.i];
    let t = null;
    // 別の画面にいるときは、その画面へ戻るタブを指す
    if (currentView() !== step.view) {
      t = q('#tab-' + step.view);
    } else {
      try { t = step.target(); } catch (e) { t = null; }
    }
    if (!t) { tut.ring.style.display = 'none'; return; }
    const r = t.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) { tut.ring.style.display = 'none'; return; }
    const pad = 5;
    Object.assign(tut.ring.style, {
      display: 'block', left: (r.left - pad) + 'px', top: (r.top - pad) + 'px',
      width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px'
    });
  }

  function renderStep() {
    if (!tut) return;
    const total = STEPS.length;
    if (tut.i >= total) {
      tut.el.innerHTML = `
        <div class="wam-tut-head"><span class="wam-tut-badge done"><i class="ti ti-check"></i></span><strong>できあがり！</strong></div>
        <p>これで「図形を置く → 動きをつける → 確かめる → 書き出す」の流れは完了です。<br>
        続けて、サンプルを開いて中身を見てみるのもおすすめです。</p>
        <div class="wam-tut-actions">
          <button type="button" class="mlc-btn sm" id="wam-tut-close">閉じる</button>
          <button type="button" class="mlc-btn primary sm" id="wam-tut-samples">サンプルを見る</button>
        </div>`;
      tut.el.querySelector('#wam-tut-close').onclick = () => stopTutorial(true);
      tut.el.querySelector('#wam-tut-samples').onclick = () => { stopTutorial(true); openSampleGallery(); };
      store.set(TUTORIAL_KEY, '1');
      return;
    }
    const s = STEPS[tut.i];
    tut.el.innerHTML = `
      <div class="wam-tut-head">
        <span class="wam-tut-badge">${tut.i + 1}/${total}</span><strong>${mlcEscapeHtml(s.title)}</strong>
        <button type="button" class="wam-tut-x" id="wam-tut-end" aria-label="チュートリアルを終了" title="終了"><i class="ti ti-x"></i></button>
      </div>
      <p id="wam-tut-body">${mlcEscapeHtml(s.body)}</p>
      <div class="wam-tut-actions">
        <button type="button" class="mlc-btn sm" id="wam-tut-auto" title="この手順を自動でやってみせます">やってみせて</button>
        <button type="button" class="mlc-btn sm" id="wam-tut-skip">この手順を飛ばす</button>
      </div>`;
    tut.el.querySelector('#wam-tut-end').onclick = () => stopTutorial(false);
    tut.el.querySelector('#wam-tut-skip').onclick = () => advance();
    tut.el.querySelector('#wam-tut-auto').onclick = async () => { try { await s.auto(); } catch (e) { console.error(e); } };
  }

  function advance() {
    if (!tut) return;
    tut.i++;
    renderStep();
  }

  function checkStep() {
    if (!tut || tut.i >= STEPS.length) return;
    const s = STEPS[tut.i];
    let ok = false;
    try { ok = !!s.done(); } catch (e) { ok = false; }
    // 画面が違うとき（途中で別のタブへ移った）は案内文を補う
    const bodyEl = tut.el.querySelector('#wam-tut-body');
    if (bodyEl) {
      const wrongView = !!s.view && currentView() !== s.view;
      const base = mlcEscapeHtml(s.body);
      const note = wrongView && tut.i > 0 ? '<br><em>※ いまは別の画面です。印のついたタブをクリックして戻ってください。</em>' : '';
      if (bodyEl.dataset.note !== (note ? '1' : '0')) { bodyEl.innerHTML = base + note; bodyEl.dataset.note = note ? '1' : '0'; }
    }
    if (ok) advance();
  }

  // ── 何も置かれていないときの案内 ───────────────────────────
  function updateEmptyHint() {
    const host = document.getElementById('canvas-area');
    if (!host) return;
    let el = document.getElementById('wam-empty-hint');
    const show = currentView() === 'design' && typeof shapes !== 'undefined' && shapes.length === 0 && !tut && !document.getElementById('canvas-size-modal');
    if (!show) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'wam-empty-hint';
      el.innerHTML = `
        <i class="ti ti-pointer"></i>
        <strong>ここに作品を作ります</strong>
        <p>右の道具から「四角形」を選んで、この枠の中をドラッグしてみましょう。<br>図形ができたら、上の「コーディング」タブで動きをつけられます。</p>
        <div class="wam-empty-actions">
          <button type="button" class="mlc-btn primary sm" id="wam-empty-tut"><i class="ti ti-school"></i> 使い方を見る</button>
          <button type="button" class="mlc-btn sm" id="wam-empty-sample"><i class="ti ti-layout-grid"></i> サンプルから始める</button>
        </div>`;
      host.appendChild(el);
      el.querySelector('#wam-empty-tut').addEventListener('click', startTutorial);
      el.querySelector('#wam-empty-sample').addEventListener('click', openSampleGallery);
    }
    el.hidden = false;
  }

  // ── ヘルプメニュー ────────────────────────────────────────
  function buildHelpMenu() {
    const btn = document.getElementById('help-btn');
    if (!btn || btn.dataset.ready) return;
    btn.dataset.ready = '1';
    const menu = document.createElement('div');
    menu.id = 'help-menu';
    menu.className = 'wam-popmenu';
    menu.hidden = true;
    menu.innerHTML = `
      <button type="button" data-h="tutorial"><i class="ti ti-school"></i>使い方ガイド（チュートリアル）</button>
      <button type="button" data-h="samples"><i class="ti ti-layout-grid"></i>サンプルを開く</button>
      <button type="button" data-h="welcome"><i class="ti ti-hand-stop"></i>ようこそ画面</button>
      <div class="fm-sep"></div>
      <button type="button" data-h="keys"><i class="ti ti-keyboard"></i>ショートカット一覧<span class="fm-kbd">?</span></button>
      <button type="button" data-h="docs"><i class="ti ti-book"></i>ドキュメントを開く</button>
      <button type="button" data-h="about"><i class="ti ti-info-circle"></i>バージョン情報</button>
      <div class="fm-sep"></div>
      <button type="button" data-h="aipause"><i class="ti ti-player-pause"></i>AIコードを一時停止 / 再開</button>`;
    document.body.appendChild(menu);
    const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', e => {
      e.stopPropagation();
      if (!menu.hidden) { close(); return; }
      const r = btn.getBoundingClientRect();
      menu.style.top = (r.bottom + 6) + 'px';
      menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
      menu.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      menu.querySelector('button').focus();
    });
    document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { close(); btn.focus(); } });
    menu.addEventListener('click', e => {
      const b = e.target.closest('button[data-h]');
      if (!b) return;
      close();
      const h = b.dataset.h;
      if (h === 'tutorial') startTutorial();
      else if (h === 'samples') openSampleGallery();
      else if (h === 'welcome') openWelcome();
      else if (h === 'keys') { if (typeof mpShowShortcuts === 'function') mpShowShortcuts(); }
      else if (h === 'about') {
        const P = window.WAM_PRODUCT || {};
        mlcAlert({ title: 'バージョン情報', html: '<p style="margin:0 0 6px"><strong>' + mlcEscapeHtml(P.name) + '</strong></p><p style="margin:0 0 6px">バージョン ' + mlcEscapeHtml(P.version) + '（リリース候補）</p><p style="margin:0;color:var(--fg2)">正式公開予定: ' + mlcEscapeHtml(P.finalVersion) + '<br>更新履歴は CHANGELOG.md を参照してください。<br>.mlc ファイル形式は旧バージョンのファイルとも互換です。</p>' });
      }
      else if (h === 'aipause') { if (typeof aiSetPaused === 'function') aiSetPaused(!(wamAiPaused || wamAiSafeMode)); }
      else if (h === 'docs') window.open('./docs/tutorial.html', '_blank', 'noopener');
    });
  }

  // ── 起動 ──────────────────────────────────────────────────
  function init() {
    buildHelpMenu();
    // syncAll のたびに、空の案内の出し入れを見直す
    if (typeof window.syncAll === 'function' && !window.syncAll.__wam) {
      const orig = window.syncAll;
      const wrapped = function () { const r = orig.apply(this, arguments); try { updateEmptyHint(); } catch (e) { /* 案内の失敗で本体を止めない */ } return r; };
      wrapped.__wam = true;
      window.syncAll = wrapped;
    }
    updateEmptyHint();
    // 初回起動のみ。前回の作業の復元提案が出ているときは、そちらを優先する
    setTimeout(() => {
      const recovering = !!document.getElementById('mp-recovery');
      if (!store.get(WELCOME_KEY) && !recovering && shapes.length === 0) openWelcome();
    }, 1200);
  }

  window.openSampleGallery = openSampleGallery;
  window.openSample = openSample;
  window.openWelcome = openWelcome;
  window.startTutorial = startTutorial;
  window.wamUpdateEmptyHint = updateEmptyHint;
  window.wamTutorialActive = () => !!tut;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 300));
  else setTimeout(init, 300);
})();
