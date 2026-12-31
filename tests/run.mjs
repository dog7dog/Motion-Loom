// Motion Loom 回帰テスト（Playwright）
//   使い方:  cd tests && npm i && npx playwright install chromium webkit firefox
//            node run.mjs                 … 3ブラウザすべて
//            node run.mjs chromium        … 指定したブラウザだけ
//   結果は tests/results.json にも書き出す。
import { openApp, drag, openCoding, addRule, download, ROOT, APP_URL } from './lib.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const engines = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'webkit', 'firefox'];
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wam-test-'));
const results = {};

function assert(cond, msg) { if (!cond) throw new Error('ASSERT: ' + msg); }
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`ASSERT: ${msg} (期待 ${JSON.stringify(b)} / 実際 ${JSON.stringify(a)})`); }

// ネットワーク由来の既知のノイズ（CDNが遅い/ブロックされた等）は除外する
const ignorable = e => /favicon|net::ERR|Failed to load resource|NS_ERROR|Load failed/.test(e);

async function fresh(engine, opts) { return openApp(engine, opts); }
async function drawRect(page, x1, y1, x2, y2) {
  await page.click('[data-tool="rect"]');
  await drag(page, x1, y1, x2, y2);
}
async function openFileViaChooser(page, filePath, fn = 'openProject()') {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(fn)]);
  await fc.setFiles(filePath);
  await page.waitForTimeout(700);
}
const stageScale = async (page, idx = 0) => page.evaluate(i => {
  const el = document.querySelectorAll('#mlc-stage > *')[i];
  const m = new DOMMatrix(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform);
  return Math.round(m.a * 100) / 100;
}, idx);

const TESTS = [
  ['レイヤー: ウィンドウとして開き、ヘッダーで移動・大きさ変更でき、位置を覚え、キャンバスを隠さない', async ({ page, errors }) => {
    await page.click('#layers-btn');
    const box = async () => page.evaluate(() => { const r = document.getElementById('layers-panel').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const b0 = await box();
    assert(b0.w < 600 && b0.h < 700, `全画面ではなくウィンドウ: ${b0.w}x${b0.h}`);
    await drawRect(page, 150, 200, 250, 280);
    eq(await page.evaluate(() => shapes.length), 1, 'レイヤーを開いたままでも描ける');
    const hd = () => page.evaluate(() => { const r = document.getElementById('layers-panel-header').getBoundingClientRect(); return { x: r.left + 60, y: r.top + 20 }; });
    const h = await hd();
    await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x - 200, h.y + 120, { steps: 5 }); await page.mouse.up();
    const b1 = await box();
    assert(Math.abs((b0.x - b1.x) - 200) < 4 && Math.abs((b1.y - b0.y) - 120) < 4, `ドラッグで移動: ${JSON.stringify([b0, b1])}`);
    await page.click('#layers-btn');
    eq(await page.evaluate(() => document.getElementById('layers-panel').classList.contains('active')), false, 'ボタンで閉じる');
    await page.click('#layers-btn');
    const b2 = await box();
    assert(Math.abs(b2.x - b1.x) < 3 && Math.abs(b2.y - b1.y) < 3, `位置を覚えている ${JSON.stringify([b1, b2])}`);
    const h2 = await hd();
    await page.mouse.move(h2.x, h2.y); await page.mouse.down(); await page.mouse.move(2, 2, { steps: 4 }); await page.mouse.move(-500, -500, { steps: 4 }); await page.mouse.up();
    const b3 = await box();
    assert(b3.y >= 0 && b3.x + b3.w > 0, `画面外に消えない ${JSON.stringify(b3)}`);
    await page.click('#btn-close-layers');
    assert(!errors.some(e => !ignorable(e)), 'エラーなし: ' + errors.join('|'));
  }],
  // ── 複数選択 ─────────────────────────────────────────
  ['複数選択: 色・塗り・線幅が全部に効き、右クリックでグループ化/解除/削除できる', async ({ page, errors }) => {
    await drawRect(page, 200, 200, 300, 300);
    await drawRect(page, 400, 200, 500, 300);
    await drawRect(page, 600, 200, 700, 300);
    await page.evaluate(() => { selected = shapes[0]; multiSelected = shapes.map(s => s.id); syncProps(); redraw(); });
    await page.evaluate(() => { setColor('#ff0000'); setStrokeColor('#00ff00'); setFill(false); });
    const p = document => null;
    let r = await page.evaluate(() => shapes.map(s => [s.color, s.strokeColor, s.fill]));
    eq(r, [['#ff0000', '#00ff00', false], ['#ff0000', '#00ff00', false], ['#ff0000', '#00ff00', false]], '色・枠線・塗りが全部に反映');
    await page.evaluate(() => { const e = document.getElementById('p-sw'); e.value = 7; e.dispatchEvent(new Event('input')); });
    await page.evaluate(() => { const e = document.getElementById('p-opa'); e.value = 40; e.dispatchEvent(new Event('input')); });
    r = await page.evaluate(() => shapes.map(s => [s.sw, s.opa]));
    eq(r, [[7, 40], [7, 40], [7, 40]], '線幅・不透明度が全部に反映');
    // ⌘Z 1回で全部戻る
    await page.evaluate(() => undo());
    const op = await page.evaluate(() => shapes.map(s => s.opa));
    assert(op.every(v => v === op[0]), '取り消しは全部まとめて戻る');
    // 右クリック → グループ化
    const box = await page.evaluate(() => { const b = cv.getBoundingClientRect(); const z = (mpView && mpView.zoom) || 1; return { x: b.left + 250 * z, y: b.top + 250 * z }; });
    await page.mouse.click(box.x, box.y, { button: 'right' });
    const labels = await page.$$eval('#ctx-menu-el .ctx-item', els => els.map(e => e.textContent));
    assert(labels.some(t => t.includes('グループ化')), 'グループ化がメニューにある: ' + labels.join('|'));
    assert(labels.some(t => t.includes('3個')), '個数が出る');
    await page.click('#ctx-menu-el .ctx-item:has-text("グループ化")');
    // グループ化では名前を聞かれる（既定の名前のまま決定）
    await page.waitForSelector('.mlc-modal-overlay');
    await page.click('.mlc-modal-overlay .mlc-btn.primary');
    await page.waitForFunction(() => shapes[0].groupId);
    const g = await page.evaluate(() => new Set(shapes.map(s => s.groupId)).size + ':' + !!shapes[0].groupId);
    eq(g, '1:true', '3個が同じグループになる');
    await page.mouse.click(box.x, box.y, { button: 'right' });
    const l2 = await page.$$eval('#ctx-menu-el .ctx-item', els => els.map(e => e.textContent));
    assert(l2.some(t => t.includes('グループ解除')), 'グループ解除がある');
    await page.click('#ctx-menu-el .ctx-item:has-text("グループ解除")');
    eq(await page.evaluate(() => shapes.filter(s => s.groupId).length), 0, 'グループ解除');
    await page.evaluate(() => { selected = shapes[0]; multiSelected = shapes.map(s => s.id); redraw(); });
    await page.mouse.click(box.x, box.y, { button: 'right' });
    await page.click('#ctx-menu-el .ctx-item:has-text("削除")');
    eq(await page.evaluate(() => shapes.length), 0, '右クリック削除は選択した全部を消す');
    assert(!errors.some(e => !ignorable(e)), 'エラーなし: ' + errors.join('|'));
  }],
  // ── 起動 ────────────────────────────────────────────
  ['起動: エラーなしで立ち上がり、サンプル42件が読み込める', async ({ page, errors }) => {
    await page.waitForTimeout(1200);
    eq((await page.evaluate(() => (window.WAM_SAMPLES || []).length)), 42, 'サンプル数');
    eq(errors.filter(e => !ignorable(e)), [], '起動時のコンソールエラー');
  }],

  ['ようこそ画面: 初回だけ表示され、スキップ後は再表示されない・ヘルプから再表示できる', async ({ ctx }) => {
    const page = await ctx.newPage();
    await page.goto(APP_URL);
    await page.waitForSelector('#wam-welcome', { timeout: 6000 });
    await page.click('.mlc-modal-actions .mlc-btn'); // スキップ
    await page.waitForSelector('#wam-welcome', { state: 'detached' });
    await page.reload();
    await page.waitForTimeout(2200);
    assert(!(await page.$('#wam-welcome')), '2回目の起動でようこそ画面が出ている');
    await page.click('#help-btn'); await page.click('[data-h="welcome"]');
    await page.waitForSelector('#wam-welcome');
    await page.close();
  }, { skipWelcome: false }],

  // ── デザイン機能 ────────────────────────────────────
  ['デザイン: 図形の作成・選択・移動・リサイズ・回転・削除・Undo/Redo', async ({ page }) => {
    await drawRect(page, 100, 100, 260, 200);
    eq(await page.evaluate(() => shapes.length), 1, '図形数');
    await page.click('[data-tool="select"]');
    await drag(page, 180, 150, 280, 230); // 移動
    const moved = await page.evaluate(() => ({ x: shapes[0].x, y: shapes[0].y }));
    eq(moved, { x: 200, y: 180 }, '移動後の座標');
    // リサイズ: 右下ハンドルを引く
    await drag(page, 360, 280, 400, 320);
    const sz = await page.evaluate(() => ({ w: shapes[0].w, h: shapes[0].h }));
    assert(sz.w > 160 && sz.h > 100, 'リサイズされていない ' + JSON.stringify(sz));
    // 回転（プロパティ入力）
    await page.fill('#p-rot-v', '45'); await page.press('#p-rot-v', 'Enter');
    eq(await page.evaluate(() => shapes[0].rot), 45, '回転');
    // 円・三角形・多角形・直線・テキスト
    for (const [t, a] of [['circle', [500, 100, 600, 200]], ['triangle', [650, 100, 750, 200]], ['polygon', [800, 100, 900, 200]], ['line', [100, 400, 300, 450]]]) {
      await page.click(`[data-tool="${t}"]`); await drag(page, ...a);
    }
    eq(await page.evaluate(() => shapes.map(s => s.type)), ['rect', 'circle', 'triangle', 'polygon', 'line'], '図形の種類');
    await page.click('[data-tool="text"]'); await drag(page, 500, 400, 700, 460);
    await page.keyboard.type('こんにちは<b>&"\'');
    await page.keyboard.press('Control+Enter').catch(() => {});
    await page.click('[data-tool="select"]');
    await page.mouse.click(1100, 600).catch(() => {});
    // 削除→Undo→Redo
    const before = await page.evaluate(() => shapes.length);
    await page.evaluate(() => { selected = shapes[0]; });
    await page.keyboard.press('Delete');
    eq(await page.evaluate(() => shapes.length), before - 1, '削除');
    await page.keyboard.press('Control+z');
    eq(await page.evaluate(() => shapes.length), before, 'Undo');
    await page.keyboard.press('Control+Shift+z');
    eq(await page.evaluate(() => shapes.length), before - 1, 'Redo');
  }],

  ['デザイン: 複数選択・コピー・貼り付け・削除', async ({ page }) => {
    for (let i = 0; i < 3; i++) await drawRect(page, 100 + i * 150, 100, 200 + i * 150, 180);
    await page.click('[data-tool="select"]');
    await drag(page, 60, 60, 700, 260); // 空き地から囲む
    eq(await page.evaluate(() => (multiSelected.length || (selected ? 1 : 0))), 3, '範囲選択');
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await page.waitForTimeout(400);
    eq(await page.evaluate(() => shapes.length), 6, '貼り付け後の数');
    await page.keyboard.press('Delete');
    eq(await page.evaluate(() => shapes.length), 3, '貼り付け分の削除');
  }],

  ['レイヤー: 追加・非表示にした図形はキャンバスプレビューに出ない', async ({ page }) => {
    await drawRect(page, 100, 100, 200, 200);
    await page.click('#layers-btn');
    await page.click('#btn-add-layer');
    const n = await page.evaluate(() => layers.length);
    assert(n >= 2, 'レイヤーが増えていない');
    await page.evaluate(() => { layers[0].visible = false; syncAll(); });
    await page.click('#btn-close-layers');
    await page.click('#tab-canvas'); await page.waitForTimeout(300);
    eq(await page.evaluate(() => document.querySelectorAll('#mlc-stage > *').length), 0, '非表示レイヤーの図形が描画されている');
  }],

  ['キーボード安全性: コーディング/キャンバス画面の Delete・Esc・⌘Z でデザインの図形が消えない', async ({ page }) => {
    await drawRect(page, 100, 100, 260, 200);
    await page.evaluate(() => { ensureShapeIds(); selected = shapes[0]; });
    await page.keyboard.press('Escape');
    eq(await page.evaluate(() => shapes.length), 1, 'Escで図形が消えた');
    await page.evaluate(() => { selected = shapes[0]; });
    await openCoding(page);
    await page.keyboard.press('Delete'); await page.keyboard.press('Backspace'); await page.keyboard.press('Control+z');
    eq(await page.evaluate(() => shapes.length), 1, 'コーディング画面のDeleteで図形が消えた');
    await page.click('#tab-canvas'); await page.waitForTimeout(200);
    await page.keyboard.press('Delete');
    eq(await page.evaluate(() => shapes.length), 1, 'キャンバス画面のDeleteで図形が消えた');
  }],

  ['ズーム・キャンバスサイズ変更: 図形が消えず、座標が保たれる', async ({ page }) => {
    await drawRect(page, 100, 100, 260, 200);
    await page.evaluate(() => { mpZoomIn(); mpZoomIn(); });
    await page.evaluate(() => mpZoomReset());
    await page.evaluate(() => openCanvasSizeModal({ mode: 'resize' }));
    await page.fill('#cs-width', '1000'); await page.fill('#cs-height', '900'); await page.click('#cs-ok');
    eq(await page.evaluate(() => [docW, docH, shapes[0].x, shapes[0].y]), [1000, 900, 100, 100], 'サイズ変更後');
    await page.keyboard.press('Control+z');
    eq(await page.evaluate(() => [docW, docH]), [1280, 720], 'サイズ変更のUndo');
  }],

  // ── コーディング ────────────────────────────────────
  ['コーディング: 全トリガー・全アクションのブロックがエラーなく生成・実行できる', async ({ page, errors }) => {
    await drawRect(page, 100, 100, 260, 200); await drawRect(page, 400, 100, 560, 200);
    await page.evaluate(() => ensureShapeIds());
    const ids = await page.evaluate(() => shapes.map(s => s.id));
    await openCoding(page);
    const res = await page.evaluate(({ ids }) => {
      const out = { triggers: 0, actions: 0, bad: [] };
      const trig = Object.keys(MLC_TRIGGER_BLOCKS), acts = Object.keys(MLC_ACTION_BLOCKS);
      let y = 20;
      trig.forEach(t => {
        const spec = MLC_TRIGGER_BLOCKS[t];
        const fields = spec.noElement ? {} : { TRIGGER_EL: ids[0] };
        const a = acts.find(k => MLC_ACTION_BLOCKS[k].category === 'action' && k === 'mlc_action_scale');
        try { Blockly.serialization.blocks.append({ type: t, x: 20, y, fields, next: { block: { type: a, fields: { TARGET_EL: ids[1] } } } }, mlcBlocklyWorkspace); out.triggers++; } catch (e) { out.bad.push(t + ':' + e.message); }
        y += 120;
      });
      acts.forEach(a => {
        const spec = MLC_ACTION_BLOCKS[a];
        const fields = { TARGET_EL: ids[1] };
        if (a === 'mlc_action_morph') fields.TO_EL = ids[0];
        if (a === 'mlc_loop_path') return; // 線が必要
        try { Blockly.serialization.blocks.append({ type: 'mlc_when_load', x: 520, y, next: { block: { type: a, fields } } }, mlcBlocklyWorkspace); out.actions++; } catch (e) { out.bad.push(a + ':' + e.message); }
        y += 120;
      });
      return out;
    }, { ids });
    eq(res.bad, [], '生成に失敗したブロック');
    assert(res.triggers >= 13 && res.actions >= 30, `ブロック数が少ない ${JSON.stringify(res)}`);
    await page.waitForTimeout(500);
    // プレビューで実行（JSエラーが出ない）
    await page.click('#tab-canvas'); await page.waitForTimeout(1500);
    const code = await page.evaluate(() => generateInteractionCode());
    assert(code.css.length > 500 && code.js.length > 200, '生成コードが空');
    eq(errors.filter(e => !ignorable(e)), [], '実行中のエラー');
  }],

  ['コーディング: 分岐・ループ・変数・待つを含むプログラムが動く', async ({ page, errors }) => {
    await drawRect(page, 100, 100, 260, 200);
    await page.evaluate(() => ensureShapeIds());
    const id = await page.evaluate(() => shapes[0].id);
    await openCoding(page);
    await page.evaluate(id => {
      Blockly.serialization.workspaces.load({
        blocks: { languageVersion: 0, blocks: [{
          type: 'mlc_when_click', x: 20, y: 20, fields: { TRIGGER_EL: id },
          next: { block: { type: 'controls_repeat_ext', inputs: {
            TIMES: { shadow: { type: 'math_number', fields: { NUM: 3 } } },
            DO: { block: { type: 'mlc_action_rotate', fields: { TARGET_EL: id, DEG: 90, DURATION: 0.1 }, next: { block: { type: 'mlc_wait', fields: { SEC: 0.05 } } } } }
          } } }
        }] }
      }, mlcBlocklyWorkspace);
    }, id);
    await page.waitForTimeout(500);
    await page.click('#tab-canvas'); await page.waitForTimeout(500);
    await page.locator('#mlc-stage > *').first().click({ force: true });
    await page.waitForTimeout(1000);
    eq(errors.filter(e => !ignorable(e)), [], '命令的JSの実行エラー');
  }],

  ['コーディング: 図形を削除したあと、ブロックに警告が出て、書き出しは壊れない', async ({ page, ctx }) => {
    await drawRect(page, 100, 100, 260, 200); await drawRect(page, 400, 100, 560, 200);
    await page.evaluate(() => ensureShapeIds());
    const ids = await page.evaluate(() => shapes.map(s => s.id));
    await openCoding(page);
    await addRule(page, { triggerId: ids[0], targetId: ids[1] });
    await page.click('#tab-design');
    await page.evaluate(() => { selected = shapes[1]; deleteSelected(); });
    await openCoding(page); await page.waitForTimeout(500);
    await page.click('#tab-canvas'); await page.waitForTimeout(400);
    await page.click('#tab-coding'); await page.waitForTimeout(400);
    const warn = await page.evaluate(() => document.getElementById('coding-warnings').innerText);
    assert(/消された図形/.test(warn), '警告が出ていない: ' + warn);
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    const p2 = await ctx.newPage(); const e2 = [];
    p2.on('pageerror', e => e2.push(e.message));
    await p2.setContent(html.text); await p2.locator('#mlc-stage > *').first().click({ force: true }).catch(() => {}); await p2.waitForTimeout(300);
    eq(e2, [], '書き出したHTMLのエラー');
    await p2.close();
  }],

  ['タブ切り替え: 繰り返しても生成JSのリスナー・タイマーが積み上がらず、データが保たれる', async ({ page }) => {
    await drawRect(page, 100, 100, 260, 200); await drawRect(page, 400, 100, 560, 200);
    await page.evaluate(() => ensureShapeIds());
    const ids = await page.evaluate(() => shapes.map(s => s.id));
    await openCoding(page);
    await addRule(page, { triggerId: ids[0], targetId: ids[1] });
    await addRule(page, { trig: 'mlc_when_timer', act: 'mlc_action_rotate', targetId: ids[1], y: 160 });
    await addRule(page, { trig: 'mlc_when_key', act: 'mlc_action_rotate', targetId: ids[1], y: 300 });
    await addRule(page, { trig: 'mlc_when_scroll', act: 'mlc_action_fade', targetId: ids[1], y: 440 });
    for (let i = 0; i < 12; i++) {
      for (const t of ['canvas', 'design', 'coding', 'editor']) { await page.click('#tab-' + t); await page.waitForTimeout(80); }
    }
    await page.click('#tab-canvas'); await page.waitForTimeout(300);
    const live = await page.evaluate(() => ({ d: _interactionDocListeners.length, w: _interactionWinListeners.length, t: _interactionTimers.length }));
    assert(live.d <= 2 && live.w <= 2 && live.t <= 2, 'リスナー/タイマーが積み上がっている ' + JSON.stringify(live));
    eq(await page.evaluate(() => [shapes.length, interactions.length > 0, mlcBlocklyWorkspace.getAllBlocks().length]), [2, true, 8], 'データ保持');
  }],

  // ── 保存・読み込み ──────────────────────────────────
  ['【回帰】新規→配置→動き→プレビュー→保存→再読み込み→再編集→HTML書き出し→出力HTMLの動作', async ({ page, ctx }) => {
    // 新規（UI操作）
    await page.click('#file-btn'); await page.click('#file-menu .fm-item:has-text("新規")');
    await page.waitForSelector('#canvas-size-modal');
    await page.click('#cs-ok');
    eq(await page.evaluate(() => [shapes.length, docW, docH]), [0, 1280, 720], '新規');
    // 図形
    await drawRect(page, 100, 100, 300, 220);
    await page.click('[data-tool="circle"]'); await drag(page, 500, 100, 620, 220);
    await page.evaluate(() => ensureShapeIds());
    const ids = await page.evaluate(() => shapes.map(s => s.id));
    // アニメーション
    await openCoding(page);
    await addRule(page, { triggerId: ids[0], targetId: ids[1], fields: { TO: 2, DURATION: 0.2 } });
    // プレビュー（キャンバスタブ）
    await page.click('#tab-canvas'); await page.waitForTimeout(400);
    eq(await stageScale(page, 1), 1, 'クリック前の拡大率');
    await page.locator('#mlc-stage > *').first().click({ force: true }); await page.waitForTimeout(600);
    eq(await stageScale(page, 1), 2, 'プレビューでクリック後の拡大率');
    // 保存
    await page.click('#tab-design');
    const saved = await download(page, () => page.evaluate(() => saveProject()));
    assert(saved.name.endsWith('.mlc'), '保存ファイル名 ' + saved.name);
    const file = path.join(TMP, 'flow-' + Date.now() + '.mlc'); fs.writeFileSync(file, saved.text);
    const parsed = JSON.parse(saved.text);
    eq([parsed.data.shapes.length, !!parsed.data.blockly], [2, true], '保存内容');
    eq(await page.evaluate(() => isProjectDirty()), false, '保存後はdirtyでない');
    // 新規 → 空になる（前の作品のブロックが残らない）
    await page.evaluate(() => _createNewProject(1280, 720));
    eq(await page.evaluate(() => [shapes.length, interactions.length, mlcBlocklyWorkspace.getAllBlocks().length]), [0, 0, 0], '新規後に前の作品が残っている');
    // 再読み込み
    await openFileViaChooser(page, file);
    eq(await page.evaluate(() => [shapes.length, interactions.length, mlcBlocklyWorkspace.getAllBlocks().length]), [2, 1, 2], '読み込み後');
    // 再編集: 図形を足す＋拡大率を変える
    await page.evaluate(() => { const b = mlcBlocklyWorkspace.getBlocksByType('mlc_action_scale')[0]; b.setFieldValue(3, 'TO'); });
    await drawRect(page, 700, 300, 800, 380);
    await page.waitForTimeout(500);
    eq(await page.evaluate(() => isProjectDirty()), true, '編集後はdirty');
    // HTML書き出し → 単独で動く
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    assert(!/src="https?:|href="https?:/.test(html.text), '書き出しHTMLが外部ファイルに依存している');
    const out = await ctx.newPage(); const eo = [];
    out.on('pageerror', e => eo.push(e.message));
    const hp = path.join(TMP, 'out-' + Date.now() + '.html'); fs.writeFileSync(hp, html.text);
    await out.goto('file://' + hp); await out.waitForTimeout(300);
    eq(await out.evaluate(() => document.querySelectorAll('#mlc-stage > *').length), 3, '書き出しHTMLの図形数');
    await out.locator('#mlc-stage > *').first().click({ force: true }); await out.waitForTimeout(700);
    const sc = await out.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelectorAll('#mlc-stage > *')[1]).transform).a);
    eq(Math.round(sc * 10) / 10, 3, '書き出しHTMLでクリックした後の拡大率');
    eq(eo, [], '書き出しHTMLのエラー');
    await out.close();
  }],

  ['保存の互換性: 旧形式（blocklyなし・layersなし）のファイルを開ける／前の作品のブロックが残らない', async ({ page }) => {
    await drawRect(page, 100, 100, 200, 200); await page.evaluate(() => ensureShapeIds());
    await openCoding(page);
    await addRule(page, { triggerId: await page.evaluate(() => shapes[0].id), targetId: await page.evaluate(() => shapes[0].id) });
    await page.click('#tab-design');
    const legacy = { name: 'old', data: { app: 'Magic Paint', version: '1.0.0', shapes: [{ type: 'rect', x: 10, y: 10, w: 50, h: 50, color: '#f00', fill: true, sw: 2, rot: 0, opa: 100, dash: '0', name: '四角形' }], color: '#3B8AE6' } };
    const f = path.join(TMP, 'legacy.mlc'); fs.writeFileSync(f, JSON.stringify(legacy));
    // dirty なので確認ダイアログが出る → 保存せず続ける
    const chooser = page.waitForEvent('filechooser');
    page.evaluate(() => { openProject(); });
    await page.waitForSelector('.mlc-modal-overlay'); await page.click('.mlc-btn.danger');
    const fc = await chooser; await fc.setFiles(f); await page.waitForTimeout(600);
    eq(await page.evaluate(() => [shapes.length, shapes[0].layerId, layers.length, mlcBlocklyWorkspace.getAllBlocks().length]), [1, 'layer-1', 1, 0], '旧形式の読み込み');
  }],

  ['破損ファイル: 壊れたJSON・形式違い・図形が壊れたファイルを開いても、今の作品が残る', async ({ page }) => {
    await drawRect(page, 100, 100, 200, 200);
    await page.evaluate(() => markClean()); // 確認ダイアログを出さずに開く検証にする
    const cases = {
      'json.mlc': '{not json',
      'schema.mlc': '{"name":"x","data":{"shapes":"oops","layers":5}}',
      'shape.mlc': '{"name":"x","data":{"shapes":[{"type":"rect"}, 5]}}',
      'empty.mlc': '',
      'other.mlc': '[1,2,3]',
      'size.mlc': '{"name":"x","data":{"shapes":[],"docW":-5,"docH":"abc"}}'
    };
    for (const [name, body] of Object.entries(cases)) {
      const f = path.join(TMP, name); fs.writeFileSync(f, body);
      await openFileViaChooser(page, f);
      const dlg = await page.$('.mlc-modal-overlay');
      assert(dlg, name + ': エラーダイアログが出ていない');
      await page.click('.mlc-modal-overlay .mlc-btn');
      eq(await page.evaluate(() => [shapes.length, shapes[0].type, docW]), [1, 'rect', 1280], name + ': 今の作品が壊れた');
    }
  }],

  ['未保存データの保護: 変更があると 新規/開く/サンプル で確認が出て、キャンセルで何も変わらない', async ({ page }) => {
    await drawRect(page, 100, 100, 200, 200);
    eq(await page.evaluate(() => isProjectDirty()), true, '変更後dirty');
    // 新規 → キャンセル
    await page.click('#file-btn'); await page.click('#file-menu .fm-item:has-text("新規")');
    await page.waitForSelector('.mlc-modal-overlay');
    await page.click('.mlc-modal-actions .mlc-btn:has-text("キャンセル")');
    eq(await page.evaluate(() => shapes.length), 1, '新規キャンセル後');
    assert(!(await page.$('#canvas-size-modal')), 'サイズ選択が開いてしまった');
    // サンプル → Esc でキャンセル
    await page.evaluate(() => { openSample('click-scale-button'); });
    await page.waitForSelector('.mlc-modal-overlay'); await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    eq(await page.evaluate(() => [shapes.length, document.getElementById('proj-name').textContent]), [1, '無題.mlc'], 'サンプルキャンセル後');
    // 保存せず続ける
    await page.evaluate(() => { openSample('click-scale-button'); });
    await page.waitForSelector('.mlc-modal-overlay'); await page.click('.mlc-btn.danger');
    await page.waitForTimeout(500);
    eq(await page.evaluate(() => document.getElementById('proj-name').textContent), 'クリックで拡大するボタン.mlc', 'サンプルが開いた');
    eq(await page.evaluate(() => isProjectDirty()), false, 'サンプル読み込み直後はdirtyでない');
  }],

  ['自動保存と復旧: 変更が控えられ、再起動で復元でき、表示名のHTMLは無害化される', async ({ ctx }) => {
    const page = await ctx.newPage();
    await page.goto(APP_URL); await page.waitForFunction(() => typeof shapes !== 'undefined');
    await page.click('[data-tool="rect"]'); await drag(page, 100, 100, 260, 200);
    await page.evaluate(() => { document.getElementById('proj-name').textContent = '<img src=x onerror=window.__xss=1>.mlc'; mpDoAutosave(); });
    assert(await page.evaluate(() => !!localStorage.getItem('mpAutosave')), '自動保存されていない');
    await page.reload(); await page.waitForSelector('#mp-recovery', { timeout: 6000 });
    eq(await page.evaluate(() => window.__xss || 0), 0, '復旧カードでスクリプトが実行された');
    assert(!(await page.$('#mp-recovery img')), '復旧カードにHTMLが注入されている');
    await page.click('#mp-rec-restore'); await page.waitForTimeout(500);
    eq(await page.evaluate(() => shapes.length), 1, '復元後の図形数');
    await page.close();
  }, { skipWelcome: true }],

  // ── プレビュー・書き出し ────────────────────────────
  ['書き出し: 日本語・特殊文字・</script>を含むテキストが壊れずに再現される', async ({ page, ctx }) => {
    await page.evaluate(() => {
      shapes.push({ type: 'text', id: 't1', x: 50, y: 50, w: 600, h: 80, text: '日本語 <b>タグ</b> & "引用" \'単引用\' </script><script>window.__pwn=1</script>', fontFamily: 'sans-serif', fontSize: 24, color: '#fff', opa: 100, hidden: false, name: 'テキスト', layerId: 'layer-1', rot: 0 });
      shapes.push({ type: 'rect', id: 'r"1\'x', x: 50, y: 200, w: 100, h: 100, color: '#f00', fill: true, sw: 0, rot: 0, opa: 100, hidden: false, name: '図</title>形', layerId: 'layer-1' });
      syncAll();
    });
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    const out = await ctx.newPage(); const eo = [];
    out.on('pageerror', e => eo.push(e.message));
    const hp = path.join(TMP, 'sp-' + Date.now() + '.html'); fs.writeFileSync(hp, html.text);
    await out.goto('file://' + hp); await out.waitForTimeout(300);
    eq(await out.evaluate(() => window.__pwn || 0), 0, 'テキスト中のscriptが実行された');
    eq(await out.evaluate(() => document.querySelector('#mlc-stage .mlc-el-inner').textContent.slice(0, 22)), '日本語 <b>タグ</b> & "引用" \'', 'テキストの再現');
    eq(eo, [], 'エラー');
    await out.close();
  }],

  ['プレビューと書き出しの一致: キャンバスタブとHTML出力で同じ操作が同じ結果になる', async ({ page, ctx }) => {
    await page.evaluate(() => openSample('hamburger-menu'));
    await page.waitForTimeout(600);
    await page.click('#tab-canvas'); await page.waitForTimeout(600);
    const sel = await page.evaluate(() => { const ids = shapes.filter(s => s.groupId === 'g_burger').map(s => s.id); return ids.length; });
    assert(sel > 0, 'ハンバーガーのグループが無い');
    await page.locator('#mlc-stage .grp-g_burger').click({ force: true }); await page.waitForTimeout(900);
    const menuX = await page.evaluate(() => Math.round(new DOMMatrix(getComputedStyle(document.querySelector('#mlc-stage .grp-g_menu')).transform).e));
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    const out = await ctx.newPage(); const hp = path.join(TMP, 'hb-' + Date.now() + '.html'); fs.writeFileSync(hp, html.text);
    await out.goto('file://' + hp); await out.waitForTimeout(300);
    await out.locator('.grp-g_burger').click({ force: true }); await out.waitForTimeout(900);
    const menuX2 = await out.evaluate(() => Math.round(new DOMMatrix(getComputedStyle(document.querySelector('.grp-g_menu')).transform).e));
    eq([menuX, menuX2], [320, 320], 'メニューの開き量（プレビュー / 書き出し）');
    // もう一度クリックで閉じる
    await out.locator('.grp-g_burger').click({ force: true }); await out.waitForTimeout(900);
    eq(await out.evaluate(() => Math.round(new DOMMatrix(getComputedStyle(document.querySelector('.grp-g_menu')).transform).e)), 0, '閉じた後');
    await out.close();
  }],

  ['プレビュー: 連続クリックしてもイベントが重複せず、開閉の状態が壊れない', async ({ page }) => {
    await page.evaluate(() => openSample('click-scale-button')); await page.waitForTimeout(500);
    await page.click('#tab-canvas'); await page.waitForTimeout(500);
    const el = page.locator('#mlc-stage .grp-g_btn');
    for (let i = 0; i < 7; i++) await el.click({ force: true, delay: 5 });
    await page.waitForTimeout(1200);
    // 7回（奇数）クリック → 拡大状態
    const sc = await page.evaluate(() => Math.round(new DOMMatrix(getComputedStyle(document.querySelector('#mlc-stage .grp-g_btn')).transform).a * 100) / 100);
    eq(sc, 1.3, '奇数回クリック後の拡大率');
    await el.click({ force: true }); await page.waitForTimeout(1200);
    eq(await page.evaluate(() => Math.round(new DOMMatrix(getComputedStyle(document.querySelector('#mlc-stage .grp-g_btn')).transform).a * 100) / 100), 1, '偶数回で元に戻る');
  }],

  ['スクロール: スクロール連動・画面に入ったとき・ナビのスクロール移動が書き出しHTMLで動く', async ({ page, ctx }) => {
    await page.evaluate(() => openSample('parallax-landing')); await page.waitForTimeout(600);
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    const out = await ctx.newPage(); await out.setViewportSize({ width: 1280, height: 720 });
    const eo = []; out.on('pageerror', e => eo.push(e.message));
    const hp = path.join(TMP, 'px-' + Date.now() + '.html'); fs.writeFileSync(hp, html.text);
    await out.goto('file://' + hp); await out.waitForTimeout(2500);
    const ty = () => out.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.el-sun')).transform); return Math.round(m.f); });
    const y0 = await ty();
    await out.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await out.waitForTimeout(800);
    const y1 = await ty();
    assert(y1 > y0 + 100, `スクロール連動で太陽が動いていない (${y0} → ${y1})`);
    eq(eo, [], 'エラー');
    await out.close();
    // ポートフォリオ: ナビクリックでスクロール
    await page.evaluate(() => openSample('portfolio-site')); await page.waitForTimeout(600);
    const h2 = await download(page, () => page.evaluate(() => exportSiteHtml()));
    const o2 = await ctx.newPage(); await o2.setViewportSize({ width: 1280, height: 720 });
    const hp2 = path.join(TMP, 'pf-' + Date.now() + '.html'); fs.writeFileSync(hp2, h2.text);
    await o2.goto('file://' + hp2); await o2.waitForTimeout(1500);
    await o2.locator('.el-n3').click({ force: true });
    await o2.waitForFunction(() => window.scrollY > 1200, null, { timeout: 8000 }).catch(() => {});
    assert(await o2.evaluate(() => window.scrollY) > 1200, 'ナビのクリックでスクロール移動していない');
    await o2.close();
  }],

  // ── サンプル ────────────────────────────────────────
  ['サンプル42種: 一覧から開ける・警告なし・キャンバスで描画・書き出しHTMLがエラーなく動く', async ({ page, ctx, errors }) => {
    const ids = await page.evaluate(() => WAM_SAMPLES.map(s => s.id));
    eq(ids.length, 42, 'サンプル数');
    const meta = await page.evaluate(() => WAM_SAMPLES.map(s => [!!s.title, !!s.desc, [1, 2, 3].includes(s.level), /^samples\/thumbs\/.+\.jpg$/.test(s.thumb), ['ui', 'web', 'motion', 'scroll', 'physics', 'material', 'destruction'].includes(s.category), (s.learn || []).length >= 2]));
    meta.forEach((m, i) => eq(m, [true, true, true, true, true, true], ids[i] + ' のタイトル/説明/難易度/サムネイル/カテゴリ/学べること'));
    ids.forEach(id => { assert(fs.existsSync(path.join(ROOT, 'samples', 'thumbs', id + '.jpg')) && fs.statSync(path.join(ROOT, 'samples', 'thumbs', id + '.jpg')).size > 3000, id + ' のサムネイルが無い/小さすぎる'); });
    // ギャラリーUI
    await page.click('#file-btn'); await page.click('#file-menu .fm-item:has-text("サンプルを開く")');
    await page.waitForSelector('.wam-sample-grid');
    eq(await page.evaluate(() => document.querySelectorAll('.wam-sample').length), 42, 'ギャラリーのカード数');
    const visible = () => page.evaluate(() => [...document.querySelectorAll('.wam-sample')].filter(c => !c.hidden).length);
    const lvCount = await page.evaluate(() => WAM_SAMPLES.filter(s => s.level === 1).length);
    await page.click('[data-lv="1"]'); eq(await visible(), lvCount, '初級の数');
    await page.click('[data-lv="0"]');
    await page.click('[data-cat="web"]'); assert(await visible() >= 5, 'Webサイトカテゴリの数');
    await page.click('[data-cat=""]');
    await page.fill('#wam-sample-q', 'スクロール'); const nq = await visible(); assert(nq >= 3 && nq < 42, 'キーワード検索の結果: ' + nq);
    await page.fill('#wam-sample-q', '存在しない言葉zzz'); eq(await visible(), 0, '該当なしの検索'); assert(await page.isVisible('#wam-sample-empty'), '該当なし表示');
    await page.fill('#wam-sample-q', ''); await page.click('#wam-sample-rec'); eq(await visible(), lvCount, 'おすすめの数（初級）');
    // 一覧を開いた時点では、サンプルの中身はまだ読み込まれていない（起動を軽くする）
    eq(await page.evaluate(() => Object.keys(window.WAM_SAMPLE_DATA || {}).length), 0, '一覧だけで全サンプルの中身を読み込んでいる');
    await page.click('.mlc-modal-actions .mlc-btn');
    for (const id of ids) {
      await page.evaluate(() => markClean());
      await page.evaluate(i => openSample(i), id);
      await page.waitForTimeout(500);
      const info = await page.evaluate(() => ({ shapes: shapes.length, rules: interactions.length, blocks: mlcBlocklyWorkspace ? mlcBlocklyWorkspace.getAllBlocks().length : -1 }));
      assert(info.shapes > 1, id + ': 図形が少ない');
      await page.click('#tab-coding'); await page.waitForTimeout(500);
      const warn = await page.evaluate(() => document.getElementById('coding-warnings').innerText.trim());
      eq(warn, '', id + ' の警告');
      // 物理演算の作品は「ルール」ではなくブロックそのものが動きを作る
      const isPhysics = ['physics', 'material', 'destruction'].includes(await page.evaluate(i => WAM_SAMPLES.find(s => s.id === i).category, id));
      if (isPhysics) assert(await page.evaluate(() => mlcBlocklyWorkspace.getAllBlocks().length) > 0 || id === 'material-lab', id + ': ブロックが空');
      else assert(await page.evaluate(() => interactions.length) > 0, id + ': ルールが空');
      await page.click('#tab-canvas'); await page.waitForTimeout(400);
      assert(await page.evaluate(() => document.querySelectorAll('#mlc-stage > *').length) >= Math.min(3, info.shapes), id + ': キャンバスに描画されていない');
      await page.click('#tab-design');
      const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
      const out = await ctx.newPage(); const eo = [];
      out.on('pageerror', e => eo.push(e.message));
      const hp = path.join(TMP, id + '.html'); fs.writeFileSync(hp, html.text);
      await out.goto('file://' + hp); await out.waitForTimeout(900);
      await out.mouse.move(640, 300); await out.mouse.click(640, 300);
      await out.evaluate(() => window.scrollTo(0, 400)); await out.waitForTimeout(400);
      eq(eo, [], id + ' の書き出しHTMLのエラー');
      await out.close();
    }
    eq(errors.filter(e => !ignorable(e)), [], 'サンプル巡回中のエラー');
  }, { timeout: 300000 }],

  ['サンプルの.mlcファイル: samples/*.mlc が samples.js と同じ内容で、直接開ける', async ({ page }) => {
    const files = fs.readdirSync(path.join(ROOT, 'samples')).filter(f => f.endsWith('.mlc'));
    eq(files.length, 42, '.mlcの数');
    // 全サンプルについて .mlc と samples/data/*.js の中身が一致する
    for (const f of files) {
      const id = f.replace(/\.mlc$/, '');
      const js = fs.readFileSync(path.join(ROOT, 'samples', 'data', id + '.js'), 'utf8');
      assert(js.includes(fs.readFileSync(path.join(ROOT, 'samples', f), 'utf8').trim()), id + ': .mlc と data/*.js が違う');
    }
    const f = path.join(ROOT, 'samples', 'faq-accordion.mlc');
    await openFileViaChooser(page, f);
    eq(await page.evaluate(() => [shapes.length > 10, interactions.length > 0]), [true, true], '直接開いた結果');
  }],

  // ── AI・MOD ─────────────────────────────────────────
  ['AIコード: ctxとapi.addShapeを併用しても図形が増殖せず、描画の例外でアプリが止まらない', async ({ page, errors }) => {
    const r = await page.evaluate(() => {
      const before = shapes.length;
      shapes.push({ type: 'ai-code', id: 'ai1', x: 50, y: 50, w: 300, h: 200, code: 'ctx.fillStyle="red";ctx.fillRect(0,0,50,50); api.addShape && api.addShape({type:"rect",x:1,y:1,w:5,h:5});', hidden: false, name: 'AI', layerId: 'layer-1', color: '#fff', opa: 100, rot: 0 });
      shapes.push({ type: 'ai-code', id: 'ai2', x: 400, y: 50, w: 300, h: 200, code: 'throw new Error("boom")', hidden: false, name: 'AI壊れ', layerId: 'layer-1', color: '#fff', opa: 100, rot: 0 });
      return { before };
    });
    await page.evaluate(() => { try { redraw(); } catch (e) { window.__redrawErr = e.message; } });
    await page.waitForTimeout(800);
    const n1 = await page.evaluate(() => shapes.length);
    await page.waitForTimeout(1200);
    const n = await page.evaluate(() => shapes.length);
    eq(n, n1, '図形が増え続けている');
    assert(n <= r.before + 3, '図形が想定より増えた: ' + n);
    eq(await page.evaluate(() => typeof syncAll), 'function', 'アプリ関数が生きている');
    // 操作が引き続き効く
    await drawRect(page, 100, 400, 200, 460);
    eq(await page.evaluate(() => shapes.length), n + 1, 'AI描画の後も図形を描ける');
  }, { timeout: 60000 }],

  ['AIフリーズ対策: 無限ループのAIコードは事前の試走で止められ、アプリは固まらず、異常終了の印があれば停止モードで起動する', async ({ page }) => {
    // 1) 試走（別スレッド）で無限ループを検出して強制終了
    const probe = await page.evaluate(async () => {
      const t0 = performance.now();
      const loop = await aiProbe('while(true){}', 300, 200);
      const ok = await aiProbe('ctx.fillRect(0,0,10,10)', 300, 200);
      const err = await aiProbe('throw new Error("x")', 300, 200);
      const slow = await aiProbe('const e=performance.now();while(performance.now()-e<400){}', 300, 200);
      return { loop, ok, err, slow, ms: performance.now() - t0 };
    });
    eq([probe.loop.ok, probe.loop.kind], [false, 'hang'], '無限ループを検出できない');
    eq(probe.ok.ok, true, '正常なコードが弾かれた');
    eq([probe.err.ok, probe.err.kind], [false, 'error'], '例外を検出できない');
    eq([probe.slow.ok, probe.slow.kind], [false, 'slow'], '重いコードを検出できない');
    // 2) 読み込んだ作品に無限ループ図形があっても、画面は固まらず、その図形だけ無効化される
    await page.evaluate(() => {
      shapes.push({ type: 'ai-code', id: 'loop1', x: 0, y: 0, w: 300, h: 200, code: 'while(true){}', hidden: false, name: 'AI暴走', layerId: 'layer-1', color: '#fff', opa: 100 });
      shapes.push({ type: 'ai-code', id: 'fine1', x: 0, y: 0, w: 300, h: 200, code: 'ctx.fillStyle="red";ctx.fillRect(0,0,40,40)', hidden: false, name: 'AI正常', layerId: 'layer-1', color: '#fff', opa: 100 });
      redraw();
    });
    await page.waitForFunction(() => shapes.find(s => s.id === 'loop1').aiDisabled === true, null, { timeout: 8000 });
    eq(await page.evaluate(() => shapes.find(s => s.id === 'fine1').aiDisabled || false), false, '正常な図形まで止まった');
    await drawRect(page, 100, 400, 200, 460);   // 操作が効く = 固まっていない
    eq(await page.evaluate(() => shapes.length), 3, '暴走後に図形を描けない');
    // 無効化は保存され、書き出しにも出ない
    const saved = await page.evaluate(() => JSON.stringify(serializeProject()));
    assert(/"aiDisabled":true/.test(saved), '無効化が保存されない');
    // 3) 実行中の印が残ったまま再起動 → 停止モード（AIコードを実行しない）
    await page.evaluate(() => localStorage.setItem('wamAiRunMarker', String(Date.now())));
    await page.reload(); await page.waitForFunction(() => typeof shapes !== 'undefined' && typeof aiProbe === 'function');
    eq(await page.evaluate(() => [wamAiSafeMode, !!document.getElementById('wam-ai-banner'), localStorage.getItem('wamAiRunMarker')]), [true, true, null], '停止モードで起動していない');
    await page.click('#wam-ai-resume');
    eq(await page.evaluate(() => wamAiSafeMode), false, '再開できない');
    // 4) ?noai=1
    await page.goto(APP_URL + '?noai=1'); await page.waitForFunction(() => typeof aiProbe === 'function');
    eq(await page.evaluate(() => wamAiSafeMode), true, '?noai=1 が効かない');
  }, { timeout: 60000 }],

  ['ツールチップ: 全ボタンで統一表示・実在するショートカットのみ・画面外にはみ出さない', async ({ page }) => {
    await page.hover('#undo-btn'); await page.waitForSelector('#wam-tip:not([hidden])', { timeout: 3000 });
    const t1 = await page.evaluate(() => [document.querySelector('#wam-tip .wam-tip-label').textContent, document.querySelector('#wam-tip kbd').textContent]);
    eq(t1[0], '元に戻す', 'ツールチップの名称'); assert(/^(⌘|Ctrl\+)Z$/.test(t1[1]), 'Undoのキー表記: ' + t1[1]);
    await page.hover('#redo-btn'); await page.waitForFunction(() => document.querySelector('#wam-tip kbd') && /Shift|⇧/.test(document.querySelector('#wam-tip kbd').textContent), null, { timeout: 3000 });
    // 右端のボタンでも画面内に収まる
    await page.hover('#help-btn'); await page.waitForFunction(() => !document.getElementById('wam-tip').hidden && document.getElementById('wam-tip').textContent.includes('ヘルプ'), null, { timeout: 3000 });
    const box = await page.evaluate(() => { const r = document.getElementById('wam-tip').getBoundingClientRect(); return [r.left >= 0, r.top >= 0, r.right <= innerWidth, r.bottom <= innerHeight]; });
    eq(box, [true, true, true, true], 'ツールチップが画面外にはみ出している');
    // 全ボタン: 名前がある・標準titleが残っていない・書かれているキーは実在する割り当てだけ
    const audit = await page.evaluate(() => {
      const allowed = new Set(['V','R','C','T','P','L','E','Delete','Esc','Enter']);
      const mods = /^(⌘|Ctrl\+)(⇧|Shift\+)?([A-Z\]\[0-9?\/])$/;
      const noName = [], titleLeft = [], badKey = [];
      document.querySelectorAll('button, [role=button], .tb-btn, .rp-btn').forEach(b => {
        if (b.closest('.blocklyWidgetDiv, .blocklyToolboxDiv, .monaco-editor')) return;
        const r = b.getBoundingClientRect(); if (!r.width) return;
        if (b.getAttribute('title')) titleLeft.push(b.outerHTML.slice(0, 60));
        if (!(b.textContent || '').trim() && !b.dataset.tip && !b.getAttribute('aria-label')) noName.push(b.outerHTML.slice(0, 80));
        if (b.dataset.tip) {
          const p = wamParseTitle(b.dataset.tip); if (!p.key) return;
          const k = /^(Delete|Esc|Enter)$/.test(p.key) ? p.key : wamFormatKey(p.key.replace(/Ctrl|Cmd/g, 'mod'));
          if (!allowed.has(k) && !mods.test(k)) badKey.push(b.dataset.tip + ' → ' + k);
        }
      });
      return { noName, titleLeft, badKey };
    });
    eq(audit.noName, [], '名前のないアイコンボタン'); eq(audit.titleLeft, [], '標準titleが残っている'); eq(audit.badKey, [], '想定外のショートカット表記');
  }],

  ['実MOD（mod-samples/neon_mod.zip）: 導入→ブロック追加→作品で使用→保存→書き出し→未導入環境で開く→無効化→削除、MOD APIの互換性', async ({ page, ctx, errors }) => {
    const zipPath = path.join(ROOT, 'mod-samples', 'neon_mod.zip');
    // MOD API: ドキュメントに載っているメソッドがすべて残っている（後方互換）
    const missing = await page.evaluate(() => ['addObject','addShape','createLayer','getAsset','getBounds','getCenter','getLayers','getObjectsByEngine','getObjectsByLayer','getSceneSnapshot','getSelected','isLayerLocked','isLayerVisible','redraw','registerActionBlock','registerBrush','registerFileMenuItem','registerMod','registerShapeType','registerThreeRenderer','registerTool','registerTriggerBlock','registerUI','removeObject','setSelectedPatch','setStatus','toast','updateObject'].filter(n => typeof window.AnimationApp[n] !== 'function'));
    eq(missing, [], 'MOD APIから消えたメソッド');
    // 導入（UI操作）
    await page.click('#mods-btn');
    await page.setInputFiles('#zip-mod-input', zipPath);
    await page.waitForSelector('#zip-sec-ok'); await page.click('#zip-sec-ok');
    await page.waitForFunction(() => LoadedZipMods.some(m => m.id === 'neon_mod' && m.enabled), null, { timeout: 8000 });
    // ブロックが追加され、ツールボックス/ワークスペースで使える
    await drawRect(page, 100, 100, 300, 220); await drawRect(page, 400, 100, 560, 200);
    await page.evaluate(() => ensureShapeIds());
    const ids = await page.evaluate(() => shapes.map(s => s.id));
    await openCoding(page);
    const made = await page.evaluate(({ ids }) => {
      const ws = mlcBlocklyWorkspace;
      const have = ['mod_neon_flicker', 'mod_neon_on', 'mod_neon_off', 'mod_neon_when_space'].map(t => !!Blockly.Blocks[t]);
      Blockly.serialization.blocks.append({ type: 'mlc_when_click', x: 20, y: 20, fields: { TRIGGER_EL: ids[0] }, next: { block: { type: 'mod_neon_on', fields: { TARGET_EL: ids[1] } } } }, ws);
      Blockly.serialization.blocks.append({ type: 'mod_neon_when_space', x: 20, y: 160, next: { block: { type: 'mod_neon_flicker', fields: { TARGET_EL: ids[0], TO: 0.2 } } } }, ws);
      regenerateInteractionsFromBlockly();
      return { have, rules: interactions.length };
    }, { ids });
    eq(made.have, [true, true, true, true], 'MODのブロック定義');
    assert(made.rules >= 2, 'MODのブロックから動きが作られていない: ' + made.rules);
    // 保存: .mlc にMODの情報が入り、書き出しHTMLがエラーなく動く
    await page.click('#tab-design');
    const saved = await download(page, () => page.evaluate(() => saveProject()));
    const parsed = JSON.parse(saved.text);
    assert(JSON.stringify(parsed.data.blockly).includes('mod_neon_on'), '保存データにMODブロックが無い');
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    const out = await ctx.newPage(); const eo = []; out.on('pageerror', e => eo.push(e.message));
    const hp = path.join(TMP, 'neon-' + Date.now() + '.html'); fs.writeFileSync(hp, html.text);
    await out.goto('file://' + hp); await out.waitForTimeout(800); await out.mouse.click(100, 100); await out.waitForTimeout(400);
    eq(eo, [], 'MODブロックを使った書き出しHTMLのエラー'); await out.close();
    // MODが入っていない環境（新しいブラウザ領域）で開く → 読み込めて警告が出る
    const fresh = await (await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await fresh.addInitScript(() => { localStorage.setItem('wamWelcomeSeen', '1'); localStorage.setItem('wamTutorialDone', '1'); });
    await fresh.goto(APP_URL); await fresh.waitForFunction(() => typeof loadProjectFromText === 'function'); await fresh.waitForTimeout(1000);
    const ok = await fresh.evaluate(t => loadProjectFromText(t, 'x'), saved.text);
    eq(ok, true, 'MOD未導入での読み込み'); eq(await fresh.evaluate(() => shapes.length), 2, '未導入でも図形は読み込める');
    await fresh.context().close();
    // 無効化 → 再起動でブロックが無く、アプリは動く。有効化で戻る。
    await page.evaluate(() => setModEnabled('neon_mod', false)); await page.reload(); await page.waitForFunction(() => typeof shapes !== 'undefined'); await page.waitForTimeout(800);
    await openCoding(page);
    eq(await page.evaluate(() => [!!Blockly.Blocks.mod_neon_on, LoadedZipMods[0].enabled]), [false, false], '無効化後の状態');
    await page.evaluate(() => setModEnabled('neon_mod', true)); await page.reload(); await page.waitForFunction(() => typeof shapes !== 'undefined'); await page.waitForTimeout(1200);
    eq(await page.evaluate(() => LoadedZipMods[0].enabled), true, '有効化で戻る');
    // 削除
    await page.evaluate(() => uninstallZipMod('neon_mod')); await page.waitForTimeout(1500);
    await page.waitForFunction(() => typeof shapes !== 'undefined'); await page.waitForTimeout(800);
    eq(await page.evaluate(() => LoadedZipMods.length), 0, '削除後のMOD数');
    eq(errors.filter(e => !ignorable(e)), [], 'MOD検証中のコンソールエラー');
  }, { timeout: 120000 }],

  ['過去の同梱MOD6種+three.js MOD（git履歴から復元した実MOD）: 同時に導入でき、固有図形の描画・保存・復元・書き出しが動き、MOD不足の環境でも開ける', async ({ page, ctx, errors }) => {
    const dir = path.join(ROOT, 'tests', 'fixtures', 'old-mods');
    const zips = fs.readdirSync(dir).filter(f => f.endsWith('.zip')).sort();
    eq(zips.length, 7, '実MODのzip数');
    for (const z of zips) {
      await page.evaluate(() => showModsModal());   // MODが増えるとボタンは「⋯」に収まるため、関数で開く
      await page.setInputFiles('#zip-mod-input', path.join(dir, z));
      await page.waitForSelector('#zip-sec-ok'); await page.click('#zip-sec-ok');
      await page.waitForTimeout(1500);
      if (await page.locator('.mlc-modal-overlay').count()) await page.keyboard.press('Escape');
    }
    const loaded = await page.evaluate(() => LoadedZipMods.map(m => [m.id, m.enabled, m.error || '']));
    eq(loaded.filter(m => !m[1]).map(m => m[0] + ':' + m[2]), [], '起動に失敗したMOD');
    eq(loaded.length, 7, '同時に導入できたMOD数');
    // MOD固有の図形（star / diamond）を置いて描画・ミラー・書き出し
    const types = await page.evaluate(() => Object.keys(AnimationApp.customRenderers || {}));
    assert(types.includes('star') && types.includes('diamond'), '固有図形が登録されていない: ' + types);
    await page.evaluate(() => {
      shapes.push({ type: 'star', id: 'st1', name: '星', x: 200, y: 200, w: 160, h: 160, cx: 280, cy: 280, r: 80, points: 5, color: '#fbbf24', fill: true, hidden: false, layerId: 'layer-1', opa: 100, rot: 0 });
      shapes.push({ type: 'diamond', id: 'dm1', name: '菱形', x: 500, y: 200, w: 160, h: 160, cx: 580, cy: 280, r: 80, color: '#38bdf8', fill: true, hidden: false, layerId: 'layer-1', opa: 100, rot: 0 });
      redraw(); syncAll();
    });
    await page.waitForTimeout(300);
    const saved = await page.evaluate(() => JSON.stringify(serializeProject()));
    assert(saved.includes('"type":"star"') && saved.includes('"type":"diamond"'), '固有図形が保存されていない');
    await page.click('#tab-canvas'); await page.waitForTimeout(500);
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    const out = await ctx.newPage(); const eo = []; out.on('pageerror', e => eo.push(e.message));
    const hp = path.join(TMP, 'oldmods-' + Date.now() + '.html'); fs.writeFileSync(hp, html.text);
    await out.goto('file://' + hp); await out.waitForTimeout(900); eq(eo, [], '固有図形を含む書き出しHTMLのエラー'); await out.close();
    // MOD不足の環境（新しいブラウザ領域）で開いても、アプリは落ちず、今の作品も壊れない
    const fresh = await (await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const fe = []; fresh.on('pageerror', e => fe.push(e.message));
    await fresh.addInitScript(() => { localStorage.setItem('wamWelcomeSeen', '1'); localStorage.setItem('wamTutorialDone', '1'); });
    await fresh.goto(APP_URL); await fresh.waitForFunction(() => typeof loadProjectFromText === 'function'); await fresh.waitForTimeout(800);
    eq(await fresh.evaluate(t => loadProjectFromText(t, 'x'), JSON.stringify({ name: 'x', data: JSON.parse(saved) })), true, 'MOD不足での読み込み');
    await fresh.evaluate(() => { redraw(); syncAll(); }); await fresh.waitForTimeout(300);
    eq(fe, [], 'MOD不足環境のエラー'); await fresh.context().close();
    // 掃除（他のテストへ影響させない）
    for (const m of loaded) await page.evaluate(id => { _revokeBlobUrls(id); return _idbDelete(id); }, m[0]);
    eq(errors.filter(e => !ignorable(e) && !/cdn|jsdelivr|net::|Failed to load resource|import/i.test(e)), [], '実MOD検証中のコンソールエラー');
  }, { timeout: 180000 }],

  ['MOD: 壊れたMODのインストールは取り消され、アプリは動き続け、正常なMODは入る', async ({ page, ctx }) => {
    const mk = (name, files) => {
      const dir = fs.mkdtempSync(path.join(TMP, 'mod-')); const zip = path.join(TMP, name + '.zip');
      Object.entries(files).forEach(([n, c]) => fs.writeFileSync(path.join(dir, n), c));
      execFileSync('python3', ['-I', '-c', 'import zipfile,sys,os\nz=zipfile.ZipFile(sys.argv[1],"w")\nfor f in sorted(os.listdir(sys.argv[2])): z.write(os.path.join(sys.argv[2],f),f)\nz.close()', zip, dir]);
      return zip;
    };
    const bad = mk('bad', { 'mod.json': JSON.stringify({ id: 'bad_mod', name: 'Bad', scripts: ['main.js'] }), 'main.js': 'throw new Error("壊れたMOD");' });
    const good = mk('good', { 'mod.json': JSON.stringify({ id: 'good_mod', name: 'Good', scripts: ['main.js'] }), 'main.js': 'window.__goodMod = 1;' });
    const dialogs = page.__dialogs;
    for (const z of [bad, good]) {
      await page.click('#mods-btn');
      await page.setInputFiles('#zip-mod-input', z);
      await page.waitForSelector('#zip-sec-ok'); await page.click('#zip-sec-ok');
      await page.waitForTimeout(1200);
      if (await page.locator('.mlc-modal-overlay').count()) await page.keyboard.press('Escape');  // 失敗の案内を閉じる
    }
    const alerts = await page.evaluate(() => window.__mlcAlertLog || []);
    assert(alerts.some(m => /インストールできませんでした/.test(m) && /壊れたMOD/.test(m)), '失敗の理由が知らされていない: ' + alerts.join('|') + dialogs.join('|'));
    eq(await page.evaluate(() => window.__goodMod || 0), 1, '正常なMODが入らなかった');
    eq(await page.evaluate(() => [LoadedZipMods.map(m => m.id)]), [['good_mod']], '壊れたMODが残っている');
    // 再起動しても壊れたMODに邪魔されない
    await page.reload(); await page.waitForFunction(() => typeof shapes !== 'undefined'); await page.waitForTimeout(800);
    eq(await page.evaluate(() => LoadedZipMods.map(m => m.id)), ['good_mod'], '再起動後のMOD');
    // セーフモード
    const safe = await ctx.newPage(); await safe.goto(APP_URL + '?nomods=1'); await safe.waitForTimeout(800);
    // セーフモードではMODを実行しない（一覧には「停止中」として出て、削除できる）
    eq(await safe.evaluate(() => [window.__goodMod || 0, LoadedZipMods.filter(m => m.enabled).length, LoadedZipMods.map(m => m.id)]), [0, 0, ['good_mod']], 'セーフモードでMODが実行された');
    // 無効化 → 再起動で実行されず、有効化で戻る
    await safe.evaluate(() => setModEnabled('good_mod', false)); await safe.goto(APP_URL); await safe.waitForTimeout(800);
    eq(await safe.evaluate(() => [window.__goodMod || 0, LoadedZipMods[0].enabled]), [0, false], '無効化したMODが実行された');
    await safe.evaluate(() => setModEnabled('good_mod', true)); await safe.goto(APP_URL); await safe.waitForTimeout(800);
    eq(await safe.evaluate(() => [window.__goodMod || 0, LoadedZipMods[0].enabled]), [1, true], '有効化でMODが戻らない');
    await safe.close();
  }],

  ['MOD未導入: MODが必要なプロジェクトを開いても読み込める（警告のみ）', async ({ page }) => {
    const f = path.join(TMP, 'needmod.mlc');
    fs.writeFileSync(f, JSON.stringify({ name: 'm', data: { shapes: [{ type: 'rect', x: 1, y: 1, w: 50, h: 50, color: '#fff', fill: true, modId: 'ghost_mod', name: 'r' }], mods: ['ghost_mod'] } }));
    await page.waitForTimeout(1500); // 起動直後のMOD読み込み完了の表示と競合しないよう待つ
    await openFileViaChooser(page, f);
    eq(await page.evaluate(() => shapes.length), 1, '読み込み');
    assert(/必要MOD|MOD/.test(await page.evaluate(() => document.getElementById('status-txt').textContent)), 'MOD不足の案内が無い');
  }],

  // ── 耐障害・性能 ────────────────────────────────────
  ['CDN読み込み失敗: GSAP/Blocklyが読めなくても、アプリは起動しデザインでき、コーディングは案内を出す', async ({ ctx }) => {
    const page = await ctx.newPage();
    await page.route(/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/, r => r.abort());
    const pe = []; page.on('pageerror', e => pe.push(e.message));
    await page.goto(APP_URL); await page.waitForFunction(() => typeof shapes !== 'undefined');
    await page.click('[data-tool="rect"]'); await drag(page, 100, 100, 200, 200);
    eq(await page.evaluate(() => shapes.length), 1, 'CDNなしで図形を描けない');
    await page.click('#tab-coding'); await page.waitForTimeout(2500);
    assert(/読み込めませんでした|失敗|ネットワーク/.test(await page.evaluate(() => document.getElementById('blockly-area').innerText)), 'Blockly失敗の案内が無い');
    await page.click('#tab-design');
    eq(await page.evaluate(() => shapes.length), 1, 'タブを戻したらデータが消えた');
    const html = await download(page, () => page.evaluate(() => exportSiteHtml()));
    assert(html.text.includes('mlc-stage'), 'CDNなしで書き出せない');
    eq(pe.filter(e => !ignorable(e)), [], 'pageerror');
    await page.close();
  }, { timeout: 60000 }],

  ['パフォーマンス: 図形100/500/1000個で 描画・プレビュー生成・書き出しが実用的な時間に収まる', async ({ page }) => {
    const out = {};
    for (const N of [100, 500, 1000]) {
      const r = await page.evaluate(async N => {
        shapes.length = 0; interactions.length = 0;
        for (let i = 0; i < N; i++) shapes.push({ type: i % 3 ? 'rect' : 'circle', ...(i % 3 ? { x: (i % 40) * 30, y: Math.floor(i / 40) * 20, w: 24, h: 16 } : { cx: (i % 40) * 30 + 12, cy: Math.floor(i / 40) * 20 + 8, rx: 10, ry: 8 }), color: '#' + ((i * 99991) % 0xffffff).toString(16).padStart(6, '0'), fill: true, sw: 1, rot: 0, opa: 100, rr: 0, layerId: 'layer-1', dash: '0', hidden: false, name: 's' + i });
        ensureShapeIds();
        let t = performance.now(); syncAll(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const sync = performance.now() - t;
        t = performance.now(); for (let i = 0; i < 10; i++) { redraw(); await new Promise(r => requestAnimationFrame(r)); } const frame = (performance.now() - t) / 10;
        t = performance.now(); syncDomMirror(); const mirror = performance.now() - t;
        t = performance.now(); const html = buildSiteHtml(); const exp = performance.now() - t;
        t = performance.now(); saveState(); const snap = performance.now() - t;
        t = performance.now(); JSON.stringify(serializeProject()); const ser = performance.now() - t;
        return { sync: Math.round(sync), frameMs: Math.round(frame * 10) / 10, mirror: Math.round(mirror), export: Math.round(exp), snapshot: Math.round(snap), serialize: Math.round(ser), htmlKB: Math.round(html.length / 1024) };
      }, N);
      out[N] = r;
    }
    results.__perf = results.__perf || {}; results.__perf[page.__engine] = out;
    console.log('   perf', JSON.stringify(out));
    // 悪化の検知: 測定値（docs/PERFORMANCE_REPORT.md: ミラー約8ms・書き出し約3ms）の10倍前後を上限にする
    assert(out[1000].mirror < 150 && out[1000].export < 100 && out[1000].sync < 400 && out[1000].frameMs < 40, '1000個で遅くなっている ' + JSON.stringify(out[1000]));
    // 1000個の状態でタブ切替
    await page.click('#tab-canvas'); await page.waitForTimeout(500); await page.click('#tab-design'); await page.waitForTimeout(300);
    eq(await page.evaluate(() => shapes.length), 1000, '1000個のままタブ切替後');
  }, { timeout: 120000 }],

  ['メモリ/rAF: 繰り返しの編集とタブ切替でDOMノード・タイマーが増え続けない', async ({ page }) => {
    await drawRect(page, 100, 100, 200, 200);
    const snap = () => page.evaluate(() => ({ nodes: document.getElementsByTagName('*').length, styles: document.querySelectorAll('style').length, overlays: document.querySelectorAll('.mlc-modal-overlay').length }));
    for (let i = 0; i < 3; i++) { await page.click('#tab-canvas'); await page.click('#tab-design'); }
    const a = await snap();
    for (let i = 0; i < 25; i++) { await page.click('#tab-canvas'); await page.waitForTimeout(40); await page.click('#tab-design'); await page.evaluate(() => { saveState(); shapes[0].x += 1; syncAll(); }); }
    const b = await snap();
    assert(b.nodes - a.nodes < 30, 'DOMノードが増え続けている ' + JSON.stringify({ a, b }));
    assert(b.styles - a.styles <= 1, '<style>が増え続けている ' + JSON.stringify({ a, b }));
  }],

  // ── UI ─────────────────────────────────────────────
  ['チュートリアル: 「やってみせて」で全8手順が進み、書き出しまで完了できる', async ({ page }) => {
    await page.evaluate(() => startTutorial()); await page.waitForSelector('#wam-tut');
    for (let i = 1; i <= 8; i++) {
      const label = await page.evaluate(() => document.querySelector('.wam-tut-badge')?.textContent);
      eq(label, i + '/8', '手順番号');
      await page.waitForFunction(() => document.getElementById('wam-tut-ring')?.style.display === 'block', null, { timeout: 3000 })
        .catch(() => { throw new Error('ASSERT: ' + i + '手順目: 対象がハイライトされていない'); });
      await page.click('#wam-tut-auto');
      await page.waitForFunction(n => { const b = document.querySelector('.wam-tut-badge'); return !b || b.textContent !== n + '/8' || b.classList.contains('done'); }, i, { timeout: 12000 });
      await page.waitForTimeout(400);
    }
    assert(await page.evaluate(() => !!document.querySelector('.wam-tut-badge.done')), '完了画面にならない');
    eq(await page.evaluate(() => [shapes.length, interactions.length]), [1, 1], 'チュートリアルで作られた作品');
    await page.click('#wam-tut-close');
    assert(!(await page.$('#wam-tut')), 'チュートリアルが閉じない');
  }, { timeout: 120000 }],

  ['チュートリアル: いつでも×で閉じられ、閉じた後に残骸（ハイライト・タイマー）が無い', async ({ page }) => {
    await page.evaluate(() => startTutorial()); await page.waitForSelector('#wam-tut');
    await page.click('#wam-tut-end');
    eq(await page.evaluate(() => [!!document.getElementById('wam-tut'), !!document.getElementById('wam-tut-ring'), wamTutorialActive()]), [false, false, false], '残骸');
  }],

  ['空の案内: 何も置かれていないときだけ表示され、図形を置くと消える', async ({ page }) => {
    await page.waitForTimeout(600);
    assert(await page.evaluate(() => { const e = document.getElementById('wam-empty-hint'); return e && !e.hidden; }), '空の案内が出ていない');
    await drawRect(page, 100, 100, 200, 200);
    assert(await page.evaluate(() => document.getElementById('wam-empty-hint').hidden), '図形を置いても案内が消えない');
  }],

  ['狭い画面（幅900/640）: 横スクロールが出ず、主要ボタンが画面内に収まる', async ({ page }) => {
    for (const w of [900, 640]) {
      await page.setViewportSize({ width: w, height: 700 }); await page.waitForTimeout(500);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, tabs: [...document.querySelectorAll('.view-tab')].map(t => Math.round(t.getBoundingClientRect().right)) }));
      assert(m.sw <= m.iw + 1, `幅${w}: 横にはみ出している (${m.sw} > ${m.iw})`);
      assert(Math.max(...m.tabs) <= m.iw, `幅${w}: タブが画面外`);
      for (const t of ['coding', 'canvas', 'design']) { await page.click('#tab-' + t); await page.waitForTimeout(200); }
      const m2 = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
      assert(m2, `幅${w}: タブ切替後にはみ出し`);
    }
  }],

  ['アクセシビリティ: Tabキーでフォーカス表示が出る・ダイアログはEscで閉じフォーカスが戻る', async ({ page }) => {
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => { const a = document.activeElement; return a ? getComputedStyle(a).boxShadow : ''; });
    assert(ring && ring !== 'none', 'フォーカス表示が無い: ' + ring);
    await page.focus('#file-btn');
    await page.evaluate(() => { mlcAlert('テスト'); });
    await page.waitForSelector('.mlc-modal-overlay'); await page.keyboard.press('Escape');
    await page.waitForSelector('.mlc-modal-overlay', { state: 'detached' });
    eq(await page.evaluate(() => document.activeElement && document.activeElement.id), 'file-btn', 'フォーカス復帰');
  }]
];

let totalFail = 0;
for (const engine of engines) {
  const rows = []; results[engine] = rows;
  console.log(`\n=== ${engine} ===`);
  for (const [name, fn, opts = {}] of TESTS) {
    const t0 = Date.now();
    let ctxObj;
    try {
      ctxObj = await fresh(engine, opts);
      ctxObj.page.__engine = engine;
      ctxObj.page.__dialogs = [];
      // 標準ダイアログ(alert/confirm)は記録して自動で閉じる
      ctxObj.page.on('dialog', d => { ctxObj.page.__dialogs.push(d.message()); d.accept().catch(() => {}); });
      await Promise.race([fn(ctxObj), new Promise((_, rej) => setTimeout(() => rej(new Error('タイムアウト')), opts.timeout || 45000))]);
      rows.push({ name, ok: true, ms: Date.now() - t0 });
      console.log(`  ✓ ${name} (${Date.now() - t0}ms)`);
    } catch (e) {
      totalFail++;
      rows.push({ name, ok: false, ms: Date.now() - t0, error: String(e.message || e).split('\n')[0] });
      console.log(`  ✗ ${name}\n      ${String(e.message || e).split('\n')[0]}`);
    } finally {
      if (ctxObj) await ctxObj.browser.close().catch(() => {});
    }
  }
}

const summary = Object.fromEntries(engines.map(e => [e, { pass: results[e].filter(r => r.ok).length, fail: results[e].filter(r => !r.ok).length }]));
console.log('\n=== まとめ ===', JSON.stringify(summary));
fs.writeFileSync(path.join(ROOT, 'tests', 'results.json'), JSON.stringify({ date: new Date().toISOString(), summary, results }, null, 1));
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(totalFail ? 1 : 0);
