// ══════════════════════════════════════════════════════════════
// 追加サンプル（RC2）: UIパーツ5 / Webサイト5 / 高度な演出5
// 図形は標準図形、動きはBlocklyブロックだけで作っている（samples-src.mjs と同じDSL）。
// 同じ図形に同じ種類の動きを2か所から指定しない（競合警告を出さない）。
// ══════════════════════════════════════════════════════════════
import { rect, circ, peak, line, text, ctext, rule, act, G, scrollTo, project, EASE } from './samples-src.mjs';
export const SAMPLES2 = [];
const push = o => SAMPLES2.push(o);

// ── 11. トグルスイッチ ───────────────────────────────────────
{
  const rows = [['Wi-Fi', '近くのネットワークに接続', 0], ['Bluetooth', 'イヤホンやキーボードと接続', 1], ['おやすみモード', '通知を静かにします', 2], ['自動保存', '変更を自動で保存します', 3]];
  const s = [
    rect('bg_card', 'カード', 340, 90, 600, 540, { c: '#ffffff', rr: 28 }),
    ctext('title', 'タイトル', 640, 126, '設定', { size: 34, c: '#0f172a' }),
    ctext('sub', '説明', 640, 176, 'スイッチをクリックして切り替えてみましょう', { size: 17, c: '#64748b' })
  ];
  const r = [];
  rows.forEach(([n, d, i]) => {
    const y = 230 + i * 92, hue = ['#22c55e', '#3b82f6', '#a855f7', '#f97316'][i];
    s.push(
      rect('div' + i, '区切り' + i, 380, y - 14, 520, 2, { c: '#e2e8f0' }),
      text('n' + i, n, 384, y + 4, n, { size: 24, c: '#0f172a' }),
      text('d' + i, n + 'の説明', 384, y + 38, d, { size: 15, c: '#94a3b8' }),
      rect('tr' + i, n + 'のスイッチ', 770, y + 8, 110, 56, { c: '#cbd5e1', rr: 28, g: 'gt' + i }),
      rect('on' + i, n + 'のON色', 770, y + 8, 110, 56, { c: hue, rr: 28, opa: 0, g: 'gt' + i }),
      circ('kn' + i, n + 'のつまみ', 798, y + 36, 22, { c: '#ffffff', g: 'gt' + i }),
      text('st' + i, n + 'の状態', 700, y + 24, 'OFF', { size: 16, c: '#94a3b8' })
    );
    r.push(rule('click', G('gt' + i), [
      act('move', 'kn' + i, { DX: 54, DY: 0 }, { d: 0.35, ease: EASE.pop }),
      act('fade', 'on' + i, { TO: 1 }, { d: 0.3 }),
      act('scale', 'kn' + i, { TO: 1.12 }, { d: 0.35 })
    ]));
  });
  s.push(rect('foot', '足元の帯', 340, 600, 600, 30, { c: '#ffffff', rr: 0 }));
  push({ id: 'toggle-switch', level: 1, category: 'ui', tags: ['スイッチ', '設定', 'クリック'], title: 'トグルスイッチ',
    desc: '設定画面のON/OFFスイッチ。クリックするとつまみがぷるんと動き、背景の色が変わります。もう一度押すと元に戻ります。',
    learn: ['「クリックしたとき」でつまみを動かす', '重ねた図形を濃さで切り替えて色を変える', '同じ作りを4つ並べて使い回す'],
    project: project('トグルスイッチ', { bg: '#e0e7ff', shapes: s, rules: r }) });
}

// ── 12. モーダルウィンドウ ───────────────────────────────────
{
  const s = [
    rect('page_bar', 'ヘッダー', 0, 0, 1280, 70, { c: '#0f172a' }),
    text('logo', 'ロゴ', 40, 22, 'Studio Lumen', { size: 26, c: '#f8fafc' }),
    ctext('h1', '見出し', 640, 160, '新しいキャンペーンのお知らせ', { size: 44, c: '#0f172a' }),
    ctext('p1', '本文', 640, 236, '下のボタンを押すと、ウィンドウがふわっと開きます。', { size: 21, c: '#475569' }),
    rect('cards_a', 'カードA', 150, 320, 330, 190, { c: '#ffffff', rr: 18 }),
    rect('cards_b', 'カードB', 475, 320, 330, 190, { c: '#ffffff', rr: 18 }),
    rect('cards_c', 'カードC', 800, 320, 330, 190, { c: '#ffffff', rr: 18 }),
    circ('ia', '飾りA', 215, 385, 26, { c: '#fca5a5' }), circ('ib', '飾りB', 540, 385, 26, { c: '#fcd34d' }), circ('ic', '飾りC', 865, 385, 26, { c: '#86efac' }),
    rect('btn_open', 'ボタン', 480, 560, 320, 80, { c: '#2563eb', rr: 40, g: 'g_open' }),
    ctext('btn_t', 'ボタンの文字', 640, 582, 'お知らせを開く', { size: 26, c: '#ffffff', g: 'g_open' }),
    // 暗幕とウィンドウ（はじめは見えない）
    rect('veil', '暗幕', 0, 0, 1280, 720, { c: '#020617', opa: 0 }),
    rect('m_card', 'ウィンドウ', 330, 150, 620, 330, { c: '#ffffff', rr: 26, opa: 0, g: 'g_modal' }),
    rect('m_head', 'ウィンドウの帯', 330, 150, 620, 14, { c: '#6366f1', rr: 0, opa: 0, g: 'g_modal' }),
    circ('m_ic', 'ウィンドウの飾り', 640, 232, 40, { c: '#eef2ff', opa: 0, g: 'g_modal' }),
    text('m_ic_t', '飾りの文字', 628, 214, '!', { size: 44, c: '#6366f1', opa: 0, g: 'g_modal' }),
    ctext('m_t', 'ウィンドウのタイトル', 640, 300, '春のキャンペーン開催中', { size: 30, c: '#0f172a', opa: 0, g: 'g_modal' }),
    ctext('m_p', 'ウィンドウの本文', 640, 352, 'ご利用ありがとうございます。\nいまなら全商品が10%オフです。', { size: 19, c: '#475569', opa: 0, g: 'g_modal' }),
    ctext('m_h', 'ヒント', 640, 428, 'もう一度ボタンを押すと閉じます', { size: 15, c: '#94a3b8', opa: 0, g: 'g_modal' })
  ];
  const r = [
    rule('click', G('g_open'), [
      act('fade', 'veil', { TO: 0.6 }, { d: 0.35 }),
      act('fade', G('g_modal'), { TO: 1 }, { d: 0.4, delay: 0.1 }),
      act('move', G('g_modal'), { DX: 0, DY: -24 }, { d: 0.5, delay: 0.1, ease: EASE.out })
    ]),
    rule('load', null, [act('loop_pulse', 'btn_open', { TO: 1.04 }, { d: 1.8 })])
  ];
  push({ id: 'modal-window', level: 2, category: 'ui', tags: ['モーダル', 'ダイアログ', 'オーバーレイ'], title: 'モーダルウィンドウ',
    desc: 'ボタンを押すと背景が暗くなり、中央にウィンドウが浮かび上がります。お知らせや確認画面に使える定番の動きです。',
    learn: ['濃さ0の図形を「濃さを1にする」で登場させる', '暗幕とウィンドウを別々のタイミングで動かす', 'ボタンをループ動作で目立たせる'],
    project: project('モーダルウィンドウ', { bg: '#e2e8f0', shapes: s, rules: r }) });
}

// ── 13. ドロップダウンメニュー ───────────────────────────────
{
  const items = [['プロフィール', '#6366f1'], ['お気に入り', '#ec4899'], ['設定', '#14b8a6'], ['ログアウト', '#f97316']];
  const s = [
    rect('bar', 'ナビ', 0, 0, 1280, 84, { c: '#ffffff' }),
    text('logo', 'ロゴ', 48, 26, 'Maple', { size: 32, c: '#0f172a' }),
    text('l1', 'リンク1', 560, 30, 'ホーム', { size: 20, c: '#475569' }), text('l2', 'リンク2', 680, 30, '特集', { size: 20, c: '#475569' }),
    ctext('hero', '見出し', 640, 300, 'メニューを開いてみてください', { size: 38, c: '#0f172a' }),
    ctext('hero2', '説明', 640, 360, '右上のアカウントをクリックします', { size: 20, c: '#64748b' }),
    rect('acc_bg', 'アカウント', 980, 16, 260, 52, { c: '#eef2ff', rr: 26, g: 'g_acc' }),
    circ('acc_av', 'アイコン', 1010, 42, 17, { c: '#6366f1', g: 'g_acc' }),
    text('acc_t', 'アカウント名', 1040, 30, 'はるか さん', { size: 19, c: '#312e81', g: 'g_acc' }),
    peak('chev', '矢印', 1214, 49, 18, 11, { c: '#312e81', rot: 180, g: 'g_acc' })
  ];
  s.push(rect('pn_sh', 'メニューの影', 986, 94, 252, 270, { c: '#94a3b8', rr: 20, opa: 0, g: 'g_menu' }),
    rect('pn', 'メニュー', 980, 84, 260, 270, { c: '#ffffff', rr: 20, opa: 0, g: 'g_menu' }));
  const r = [rule('click', G('g_acc'), [
    act('fade', G('g_menu'), { TO: 1 }, { d: 0.3 }), act('move', G('g_menu'), { DX: 0, DY: 14 }, { d: 0.35, ease: EASE.out }),
    act('rotate', 'chev', { DEG: 180 }, { d: 0.3 })
  ])];
  items.forEach(([n, c], i) => {
    const y = 102 + i * 62;
    s.push(rect('it' + i, n + 'の行', 992, y, 236, 52, { c: '#f1f5f9', rr: 14, opa: 0, g: 'g_menu' }),
      circ('ii' + i, n + 'の印', 1022, y + 26, 11, { c: c, opa: 0, g: 'g_menu' }),
      text('in' + i, n, 1050, y + 14, n, { size: 20, c: '#0f172a', opa: 0, g: 'g_menu' }));
    r.push(rule('hover', 'it' + i, [act('brightness', 'it' + i, { TO: 0.93 }, { d: 0.15 }), act('move', 'in' + i, { DX: 6, DY: 0 }, { d: 0.2 })]));
  });
  push({ id: 'dropdown-menu', level: 2, category: 'ui', tags: ['メニュー', 'ナビ', 'ホバー'], title: 'ドロップダウンメニュー',
    desc: 'アカウントをクリックするとメニューが上から降りてきます。矢印がくるっと回り、項目にマウスを乗せると反応します。',
    learn: ['まとめて出し入れするためにグループを使う', '矢印を回して開閉を伝える', '項目ごとのホバー反応'],
    project: project('ドロップダウンメニュー', { bg: '#f8fafc', shapes: s, rules: r }) });
}

// ── 14. フローティングアクションボタン ───────────────────────
{
  const acts = [['写真', '#f43f5e', '写'], ['メモ', '#f59e0b', '書'], ['共有', '#10b981', '送']];
  const s = [
    rect('top', 'アプリバー', 0, 0, 1280, 72, { c: '#4f46e5' }), text('tt', 'タイトル', 40, 20, 'マイノート', { size: 28, c: '#ffffff' }),
    rect('n1', 'ノート1', 70, 120, 520, 120, { c: '#ffffff', rr: 18 }), text('n1t', 'ノート1の文字', 100, 144, '買い物リスト', { size: 26, c: '#1e293b' }), text('n1p', 'ノート1の内容', 100, 188, '牛乳 / パン / りんご', { size: 18, c: '#64748b' }),
    rect('n2', 'ノート2', 70, 264, 520, 120, { c: '#ffffff', rr: 18 }), text('n2t', 'ノート2の文字', 100, 288, '週末の予定', { size: 26, c: '#1e293b' }), text('n2p', 'ノート2の内容', 100, 332, '海へドライブ', { size: 18, c: '#64748b' }),
    rect('n3', 'ノート3', 70, 408, 520, 120, { c: '#ffffff', rr: 18 }), text('n3t', 'ノート3の文字', 100, 432, 'アイデア', { size: 26, c: '#1e293b' }), text('n3p', 'ノート3の内容', 100, 476, '次の作品は夜の街', { size: 18, c: '#64748b' }),
    ctext('hint', '説明', 960, 270, '右下の＋ボタンを\nクリックしてください', { size: 26, c: '#4338ca' })
  ];
  const r = [];
  acts.forEach(([n, c, ch], i) => {
    s.push(circ('mb' + i, n + 'ボタン', 1170, 590, 30, { c, opa: 0, g: 'gm' + i }), text('mt' + i, n + 'の文字', 1170 - 11, 590 - 14, ch, { size: 24, c: '#ffffff', opa: 0, g: 'gm' + i }),
      text('ml' + i, n + 'のラベル', 1060, 580, n, { size: 18, c: '#334155', opa: 0, g: 'gm' + i }));
  });
  s.push(circ('fab_sh', 'ボタンの影', 1174, 598, 40, { c: '#312e81', opa: 40 }), circ('fab', '＋ボタン', 1170, 590, 40, { c: '#4f46e5', g: 'g_fab' }),
    rect('plus_h', '＋の横棒', 1152, 586, 36, 8, { c: '#ffffff', rr: 4, g: 'g_fab' }), rect('plus_v', '＋の縦棒', 1166, 572, 8, 36, { c: '#ffffff', rr: 4, g: 'g_fab' }));
  const list = [];
  acts.forEach((a, i) => {
    list.push(act('fade', G('gm' + i), { TO: 1 }, { d: 0.25, delay: i * 0.08 }), act('move', G('gm' + i), { DX: 0, DY: -(88 + i * 78) }, { d: 0.45, delay: i * 0.08, ease: EASE.pop }));
  });
  list.push(act('rotate', G('g_fab'), { DEG: 135 }, { d: 0.4 }));
  r.push(rule('click', G('g_fab'), list));
  push({ id: 'fab-menu', level: 2, category: 'ui', tags: ['ボタン', 'メニュー', 'スマホ'], title: 'フローティングアクションボタン',
    desc: 'スマホアプリでおなじみの＋ボタン。押すと小さなボタンが順番に飛び出し、＋が45度以上回って×のように見えます。',
    learn: ['ずらして動かす（delay）と順番に出てくる', '複数の動きを1つのクリックにまとめる', '回転で状態の変化を伝える'],
    project: project('フローティングアクションボタン', { bg: '#eef2ff', shapes: s, rules: r }) });
}

// ── 15. カードの反転 ─────────────────────────────────────────
{
  const cards = [['#7c3aed', '#c4b5fd', '集中', '25分やって、5分休む。\nタイマーで区切ると続きます。'], ['#0891b2', '#a5f3fc', '整理', '机の上は1日1回だけ片づける。\n小さな習慣が効きます。'], ['#e11d48', '#fecdd3', '休息', '眠る前の10分は画面を見ない。\n翌朝がすっきりします。']];
  const s = [ctext('title', 'タイトル', 640, 50, '3つの習慣', { size: 40, c: '#f8fafc' }), ctext('sub', '説明', 640, 108, 'カードをクリックすると、くるっと裏返ります', { size: 19, c: '#94a3b8' })];
  const r = [];
  cards.forEach(([c, c2, n, d], i) => {
    const x = 90 + i * 380;
    s.push(
      rect('bk' + i, n + 'の裏', x, 170, 340, 440, { c: c2, rr: 28, opa: 0, g: 'gb' + i }),
      ctext('bkt' + i, n + 'の裏の文字', x + 170, 270, n + 'のコツ', { size: 32, c: '#1e1b4b', opa: 0, g: 'gb' + i }),
      ctext('bkd' + i, n + 'の裏の説明', x + 170, 350, d, { size: 19, c: '#1e293b', opa: 0, g: 'gb' + i }),
      rect('fr' + i, n + 'の表', x, 170, 340, 440, { c, rr: 28, g: 'gf' + i }),
      circ('fi' + i, n + 'の飾り大', x + 170, 330, 90, { c: c2, opa: 35, g: 'gf' + i }),
      circ('fj' + i, n + 'の飾り小', x + 170, 330, 44, { c: '#ffffff', opa: 80, g: 'gf' + i }),
      ctext('ft' + i, n + 'の表の文字', x + 170, 470, n, { size: 44, c: '#ffffff', g: 'gf' + i }),
      ctext('fh' + i, n + 'のヒント', x + 170, 546, 'タップして裏返す', { size: 16, c: '#ffffff', opa: 80, g: 'gf' + i })
    );
    r.push(rule('click', G('gf' + i), [
      act('flip', G('gf' + i), { AXIS: 'x' }, { d: 0.5, ease: EASE.inout }), act('fade', G('gf' + i), { TO: 0 }, { d: 0.25, delay: 0.15 }),
      act('fade', G('gb' + i), { TO: 1 }, { d: 0.25, delay: 0.2 }), act('scale', G('gb' + i), { TO: 1.04 }, { d: 0.5 })
    ]));
    r.push(rule('hover', G('gf' + i), [act('move', G('gf' + i), { DX: 0, DY: -10 }, { d: 0.25 })]));
  });
  push({ id: 'card-flip', level: 2, category: 'ui', tags: ['カード', '反転', 'クリック'], title: 'カードの反転アニメーション',
    desc: '表のカードをクリックすると、くるっと裏返って説明が現れます。学習カードや商品説明に使えます。',
    learn: ['アクション「反転」で裏返す動き', '表と裏を濃さで入れ替える', 'ホバーでカードを少し浮かせる'],
    project: project('カードの反転', { bg: '#0f172a', shapes: s, rules: r }) });
}

// ── 16. カフェのWebサイト ────────────────────────────────────
{
  const menu = [['ドリップコーヒー', '¥ 480', '#92400e'], ['はちみつラテ', '¥ 560', '#d97706'], ['自家製チーズケーキ', '¥ 620', '#fbbf24']];
  const s = [
    rect('hero_bg', 'ヒーロー背景', 0, 0, 1280, 640, { c: '#fef3c7' }),
    circ('sun', '大きな円', 1000, 300, 250, { c: '#fde68a', opa: 80 }),
    circ('cup_sh', 'カップの影', 1000, 520, 150, { rx: 190, ry: 26, c: '#d97706', opa: 25 }),
    rect('cup', 'カップ', 880, 330, 220, 190, { c: '#ffffff', rr: 34 }),
    rect('cup_c', 'コーヒー', 892, 342, 196, 40, { c: '#78350f', rr: 20 }),
    circ('cup_h', 'カップの取っ手', 1118, 420, 44, { c: '#ffffff', fill: false, stroke: '#ffffff', sw: 18 }),
    rect('st1', '湯気1', 940, 250, 14, 70, { c: '#ffffff', rr: 7, opa: 70 }), rect('st2', '湯気2', 985, 230, 14, 90, { c: '#ffffff', rr: 7, opa: 70 }), rect('st3', '湯気3', 1030, 255, 14, 62, { c: '#ffffff', rr: 7, opa: 70 }),
    rect('nav', 'ナビ', 0, 0, 1280, 76, { c: '#78350f', sticky: true }),
    text('logo', 'ロゴ', 48, 22, 'Café Hinata', { size: 30, c: '#fffbeb', sticky: true }),
    text('nv1', 'メニュー', 760, 28, 'メニュー', { size: 19, c: '#fde68a', sticky: true }), text('nv2', '店舗', 880, 28, '店舗情報', { size: 19, c: '#fde68a', sticky: true }),
    text('h1', 'キャッチコピー', 90, 190, 'ゆっくり、\n朝をはじめよう。', { size: 64, c: '#78350f' }),
    text('h2', '説明文', 94, 400, '豆は毎朝その日の分だけ焙煎。\n窓辺の席で、のんびりどうぞ。', { size: 22, c: '#92400e' }),
    rect('cta_bg', '予約ボタン', 94, 500, 260, 70, { c: '#78350f', rr: 35, g: 'g_cta' }), ctext('cta_t', '予約の文字', 224, 519, '席を予約する', { size: 24, c: '#fffbeb', g: 'g_cta' }),
    ctext('m_title', 'メニュー見出し', 640, 740, '今日のおすすめ', { size: 42, c: '#78350f' }), ctext('m_sub', 'メニュー説明', 640, 800, '店内で人気の3品です', { size: 19, c: '#a16207' })
  ];
  menu.forEach(([n, p, c], i) => {
    const x = 100 + i * 370;
    s.push(rect('mc' + i, n + 'のカード', x, 880, 340, 360, { c: '#ffffff', rr: 24, g: 'gm' + i }),
      circ('mi' + i, n + 'の絵', x + 170, 1010, 70, { c, g: 'gm' + i }), circ('mj' + i, n + 'のハイライト', x + 150, 990, 22, { c: '#ffffff', opa: 40, g: 'gm' + i }),
      ctext('mn' + i, n, x + 170, 1120, n, { size: 24, c: '#78350f', g: 'gm' + i }), ctext('mp' + i, n + 'の価格', x + 170, 1170, p, { size: 26, c: '#d97706', g: 'gm' + i }));
  });
  s.push(rect('info_bg', '店舗情報の帯', 0, 1340, 1280, 460, { c: '#78350f' }),
    ctext('i_title', '店舗見出し', 640, 1400, '店舗情報', { size: 40, c: '#fef3c7' }),
    ctext('i_a', '営業時間', 640, 1490, '営業時間  8:00 - 18:00（火曜定休）', { size: 26, c: '#fde68a' }),
    ctext('i_b', '住所', 640, 1550, '〒650-0000  神戸市中央区  ひなた通り 1-2-3', { size: 22, c: '#fcd34d' }),
    rect('i_btn', '地図ボタン', 510, 1630, 260, 66, { c: '#fbbf24', rr: 33, g: 'g_map' }), ctext('i_bt', '地図の文字', 640, 1647, '地図を見る', { size: 24, c: '#78350f', g: 'g_map' }),
    ctext('foot', 'フッター', 640, 1740, '© Café Hinata', { size: 16, c: '#d6a85b' }));
  const r = [
    rule('load', null, [act('slide_in', 'h1', { DX: -40, DY: 0 }, { d: 0.9 }), act('fade_in', 'h2', {}, { d: 1, delay: 0.5 }), act('slide_in', G('g_cta'), { DX: 0, DY: 24 }, { d: 0.7, delay: 0.9 }),
      act('loop_float', 'st1', { DX: 0, DY: -16 }, { d: 2.4 }), act('loop_blink', 'st2', { TO: 0.2 }, { d: 2.1 }), act('loop_float', 'st3', { DX: 6, DY: -12 }, { d: 2.8 }), act('loop_float', 'sun', { DX: 0, DY: -14 }, { d: 5 })]),
    rule('hover', G('g_cta'), [act('scale', G('g_cta'), { TO: 1.08 }, { d: 0.25 })]),
    rule('click', G('g_cta'), [scrollTo('i_title')]), rule('click', 'nv1', [scrollTo('m_title')]), rule('click', 'nv2', [scrollTo('i_title')]),
    rule('inview', 'm_title', [act('slide_in', 'm_title', { DX: 0, DY: 30 }, { d: 0.7 }), act('fade_in', 'm_sub', {}, { d: 0.8, delay: 0.2 })]),
    rule('inview', 'mc0', [act('slide_in', G('gm0'), { DX: 0, DY: 60 }, { d: 0.7 }), act('slide_in', G('gm1'), { DX: 0, DY: 60 }, { d: 0.7, delay: 0.15 }), act('slide_in', G('gm2'), { DX: 0, DY: 60 }, { d: 0.7, delay: 0.3 })]),
    rule('inview', 'i_title', [act('fade_in', 'i_title', {}, { d: 0.8 }), act('slide_in', 'i_a', { DX: -30, DY: 0 }, { d: 0.7, delay: 0.2 }), act('slide_in', 'i_b', { DX: 30, DY: 0 }, { d: 0.7, delay: 0.35 })]),
    rule('hover', G('g_map'), [act('glow', G('g_map'), { TO: 18 }, { d: 0.25 })])
  ];
  menu.forEach((m, i) => r.push(rule('hover', G('gm' + i), [act('glow', G('gm' + i), { TO: 14 }, { d: 0.25 })])));
  push({ id: 'cafe-site', level: 2, category: 'web', tags: ['店舗', 'ランディング', 'スクロール'], title: 'カフェのWebサイト',
    desc: '湯気が立ちのぼるカップのヒーローと、スクロールで現れるおすすめメニュー、店舗情報までの1ページ。ナビを押すとその場所へスクロールします。',
    learn: ['ヒーロー画像のループ動作（湯気）', '画面に入ったときの出現を順番にずらす', 'ナビクリックでスクロール移動'],
    project: project('カフェのWebサイト', { h: 1830, bg: '#fffbeb', shapes: s, rules: r }) });
}

// ── 17. 化粧品ブランドの紹介ページ ───────────────────────────
{
  const s = [
    rect('hero', 'ヒーロー背景', 0, 0, 1280, 700, { c: '#fdf2f8' }),
    circ('b1', '大きなしずく', 1010, 340, 280, { c: '#fbcfe8', opa: 70 }), circ('b2', '中のしずく', 1130, 170, 90, { c: '#f9a8d4', opa: 60 }), circ('b3', '小さなしずく', 780, 560, 46, { c: '#fce7f3' }),
    rect('bt', 'ボトル', 940, 250, 150, 340, { c: '#ffffff', rr: 40, g: 'g_bottle' }), rect('bt_l', 'ラベル', 960, 400, 110, 120, { c: '#fbcfe8', rr: 16, g: 'g_bottle' }),
    ctext('bt_t', 'ラベルの文字', 1015, 440, 'AUREA', { size: 20, c: '#9d174d', g: 'g_bottle' }), rect('bt_c', 'キャップ', 985, 190, 60, 74, { c: '#9d174d', rr: 12, g: 'g_bottle' }),
    rect('nav', 'ナビ', 0, 0, 1280, 76, { c: '#fdf2f8', sticky: true }), text('logo', 'ロゴ', 60, 22, 'AUREA', { size: 30, c: '#9d174d', sticky: true }),
    text('nv1', '商品', 760, 28, 'ラインナップ', { size: 18, c: '#831843', sticky: true }), text('nv2', '想い', 920, 28, 'ブランドの想い', { size: 18, c: '#831843', sticky: true }),
    text('h1', 'キャッチ', 110, 200, 'うるおいは、\nやさしく届く。', { size: 62, c: '#831843' }), text('h2', '説明', 114, 400, '肌が本来もっている力を引き出す、\n植物由来のスキンケア。', { size: 22, c: '#9d174d' }),
    rect('cta', 'ボタン', 114, 520, 280, 70, { c: '#be185d', rr: 35, g: 'g_cta' }), ctext('cta_t', 'ボタンの文字', 254, 539, '商品を見る', { size: 24, c: '#ffffff', g: 'g_cta' }),
    ctext('l_title', 'ラインナップ見出し', 640, 800, 'ラインナップ', { size: 40, c: '#831843' })
  ];
  const prods = [['化粧水', '#fbcfe8'], ['美容液', '#fde68a'], ['クリーム', '#c7d2fe']];
  prods.forEach(([n, c], i) => {
    const x = 120 + i * 370;
    s.push(rect('pc' + i, n + 'のカード', x, 900, 320, 420, { c: '#fff7fb', rr: 28, g: 'gp' + i }), circ('pi' + i, n + 'の円', x + 160, 1050, 85, { c, g: 'gp' + i }),
      rect('pj' + i, n + 'の容器', x + 125, 1000, 70, 100, { c: '#ffffff', rr: 18, g: 'gp' + i }), ctext('pn' + i, n, x + 160, 1190, n, { size: 28, c: '#831843', g: 'gp' + i }),
      ctext('pp' + i, n + 'の価格', x + 160, 1244, '¥ ' + (2800 + i * 900).toLocaleString('en-US'), { size: 22, c: '#be185d', g: 'gp' + i }));
  });
  s.push(rect('q_bg', '想いの帯', 0, 1440, 1280, 420, { c: '#9d174d' }), ctext('q_t', '想いの見出し', 640, 1520, 'ブランドの想い', { size: 36, c: '#fce7f3' }),
    ctext('q_p', '想いの本文', 640, 1600, '余計なものは足さない。\n肌が気持ちいいと感じる、そのことだけを大切に。', { size: 26, c: '#ffffff' }),
    circ('q_c1', '帯の飾り', 140, 1720, 60, { c: '#be185d', opa: 70 }), circ('q_c2', '帯の飾り2', 1150, 1480, 80, { c: '#be185d', opa: 70 }));
  const r = [
    rule('load', null, [act('slide_in', 'h1', { DX: 0, DY: 36 }, { d: 1 }), act('fade_in', 'h2', {}, { d: 1, delay: 0.6 }), act('pop_in', G('g_cta'), {}, { d: 0.6, delay: 1, ease: EASE.pop }),
      act('loop_float', G('g_bottle'), { DX: 0, DY: -18 }, { d: 3.6 }), act('loop_float', 'b1', { DX: 10, DY: 12 }, { d: 6 }), act('loop_bounce', 'b3', { DY: -26 }, { d: 1.6 }), act('loop_pulse', 'b2', { TO: 1.15 }, { d: 2.4 })]),
    rule('hover', G('g_cta'), [act('brightness', G('g_cta'), { TO: 1.15 }, { d: 0.25 })]), rule('click', G('g_cta'), [scrollTo('l_title')]), rule('click', 'nv1', [scrollTo('l_title')]), rule('click', 'nv2', [scrollTo('q_t')]),
    rule('inview', 'l_title', [act('fade_in', 'l_title', {}, { d: 0.8 })]),
    rule('inview', 'pc0', [0, 1, 2].map(i => act('zoom_in', G('gp' + i), {}, { d: 0.7, delay: i * 0.18 }))),
    rule('inview', 'q_t', [act('slide_in', 'q_t', { DX: 0, DY: 30 }, { d: 0.8 }), act('fade_in', 'q_p', {}, { d: 1.1, delay: 0.3 }), act('loop_float', 'q_c1', { DX: 0, DY: -14 }, { d: 3 }), act('loop_float', 'q_c2', { DX: 0, DY: 16 }, { d: 3.6 })])
  ];
  prods.forEach((p, i) => r.push(rule('hover', G('gp' + i), [act('move', G('gp' + i), { DX: 0, DY: -12 }, { d: 0.25 })])));
  push({ id: 'cosmetics-brand', level: 3, category: 'web', tags: ['ブランド', 'ランディング', 'やさしい配色'], title: '化粧品ブランドの紹介ページ',
    desc: 'やさしいピンクで統一したブランドサイト。ボトルがふわりと浮かび、商品カードは順に広がって現れます。',
    learn: ['グループを重ねて商品イラストを作る', 'ズーム出現を順番にずらす', 'ホバーでカードを浮かせる'],
    project: project('化粧品ブランド', { h: 1880, bg: '#fff7fb', shapes: s, rules: r }) });
}

// ── 18. IT企業のコーポレートサイト ───────────────────────────
{
  const nodes = [[820, 200], [980, 130], [1130, 250], [940, 350], [1100, 460], [800, 470], [1010, 560]];
  const s = [rect('hero', 'ヒーロー背景', 0, 0, 1280, 720, { c: '#0b1b3a' })];
  [[0, 1], [1, 2], [0, 3], [3, 2], [3, 4], [3, 5], [4, 6], [5, 6], [2, 4]].forEach(([a, b], i) => s.push(line('ln' + i, '線' + i, ...nodes[a], ...nodes[b], { c: '#38bdf8', sw: 2, opa: 40 })));
  nodes.forEach(([x, y], i) => s.push(circ('nd' + i, 'ノード' + i, x, y, i === 3 ? 22 : 12, { c: i % 2 ? '#38bdf8' : '#818cf8' })));
  s.push(rect('nav', 'ナビ', 0, 0, 1280, 76, { c: '#0b1b3a', sticky: true }), rect('nav_l', 'ナビの線', 0, 75, 1280, 1, { c: '#1e3a6e', sticky: true }),
    text('logo', 'ロゴ', 56, 22, 'NEXA Systems', { size: 28, c: '#e0f2fe', sticky: true }), text('nv1', '事業', 820, 28, '事業内容', { size: 18, c: '#93c5fd', sticky: true }), text('nv2', '実績', 940, 28, '実績', { size: 18, c: '#93c5fd', sticky: true }),
    text('h1', 'キャッチ', 80, 190, '技術で、\n事業の速度を上げる。', { size: 58, c: '#f0f9ff' }), text('h2', '説明', 84, 400, 'クラウド・AI・データ基盤まで、\n設計から運用まで伴走します。', { size: 22, c: '#93c5fd' }),
    rect('cta', 'ボタン', 84, 520, 290, 70, { c: '#0ea5e9', rr: 14, g: 'g_cta' }), ctext('cta_t', 'ボタンの文字', 229, 539, '相談してみる', { size: 24, c: '#ffffff', g: 'g_cta' }),
    ctext('st_t', '数字見出し', 640, 800, '数字で見るNEXA', { size: 40, c: '#0b1b3a' }));
  const stats = [['120+', '導入プロジェクト'], ['98%', '継続率'], ['24h', 'サポート対応']];
  stats.forEach(([v, n], i) => {
    const x = 120 + i * 370;
    s.push(rect('sc' + i, n + 'カード', x, 880, 320, 200, { c: '#f1f5f9', rr: 18, g: 'gs' + i }), ctext('sv' + i, n + 'の数字', x + 160, 920, v, { size: 62, c: '#0369a1', g: 'gs' + i }), ctext('sn' + i, n, x + 160, 1010, n, { size: 20, c: '#475569', g: 'gs' + i }));
  });
  const svc = [['クラウド', '#0ea5e9'], ['AI活用', '#8b5cf6'], ['データ基盤', '#14b8a6']];
  s.push(ctext('sv_t', '事業見出し', 640, 1180, '事業内容', { size: 40, c: '#0b1b3a' }));
  svc.forEach(([n, c], i) => {
    const x = 120 + i * 370;
    s.push(rect('vc' + i, n + 'カード', x, 1260, 320, 300, { c: '#0b1b3a', rr: 20, g: 'gv' + i }), circ('vi' + i, n + 'の印', x + 160, 1360, 40, { c, g: 'gv' + i }), rect('vj' + i, n + 'の印2', x + 140, 1340, 40, 40, { c: '#0b1b3a', rr: 10, g: 'gv' + i }),
      ctext('vn' + i, n, x + 160, 1440, n, { size: 28, c: '#f0f9ff', g: 'gv' + i }), ctext('vd' + i, n + 'の説明', x + 160, 1490, '設計から運用まで', { size: 17, c: '#93c5fd', g: 'gv' + i }));
  });
  s.push(rect('ct_bg', '問い合わせの帯', 0, 1640, 1280, 240, { c: '#0ea5e9' }), ctext('ct_t', '問い合わせ', 640, 1700, 'まずはお気軽にご相談ください', { size: 36, c: '#ffffff' }), rect('ct_b', '問い合わせボタン', 500, 1780, 280, 64, { c: '#0b1b3a', rr: 14, g: 'g_ct' }), ctext('ct_bt', '問い合わせの文字', 640, 1796, 'お問い合わせ', { size: 22, c: '#ffffff', g: 'g_ct' }));
  const r = [
    rule('load', null, [act('slide_in', 'h1', { DX: -50, DY: 0 }, { d: 0.9 }), act('fade_in', 'h2', {}, { d: 1, delay: 0.5 }), act('slide_in', G('g_cta'), { DX: 0, DY: 24 }, { d: 0.6, delay: 0.9 }),
      ...nodes.map((n, i) => act('loop_pulse', 'nd' + i, { TO: 1.5 }, { d: 1.4 + i * 0.35 }))]),
    rule('hover', G('g_cta'), [act('glow', G('g_cta'), { TO: 18 }, { d: 0.25 })]), rule('click', G('g_cta'), [scrollTo('ct_t')]), rule('click', 'nv1', [scrollTo('sv_t')]), rule('click', 'nv2', [scrollTo('st_t')]),
    rule('inview', 'st_t', [act('fade_in', 'st_t', {}, { d: 0.7 }), ...[0, 1, 2].map(i => act('slide_in', G('gs' + i), { DX: 0, DY: 50 }, { d: 0.7, delay: 0.2 + i * 0.18 }))]),
    rule('inview', 'sv_t', [act('fade_in', 'sv_t', {}, { d: 0.7 }), ...[0, 1, 2].map(i => act('zoom_in', G('gv' + i), {}, { d: 0.6, delay: 0.2 + i * 0.18 }))]),
    rule('inview', 'ct_t', [act('fade_in', 'ct_t', {}, { d: 0.8 }), act('loop_pulse', G('g_ct'), { TO: 1.06 }, { d: 1.4 })])
  ];
  svc.forEach((v, i) => r.push(rule('hover', G('gv' + i), [act('move', G('gv' + i), { DX: 0, DY: -10 }, { d: 0.25 })])));
  push({ id: 'it-corporate', level: 3, category: 'web', tags: ['企業', 'コーポレート', 'ネットワーク'], title: 'IT企業のコーポレートサイト',
    desc: '脈打つネットワーク図のヒーローから、数字・事業内容・問い合わせまで続く、信頼感のある企業サイト。ヘッダーは画面に固定されます。',
    learn: ['線と円でネットワーク図を描く', '複数の図形に違う周期のループを付ける', 'ヘッダーを固定して使いやすくする'],
    project: project('ITコーポレートサイト', { h: 1900, bg: '#ffffff', shapes: s, rules: r }) });
}

// ── 19. 写真ギャラリー ───────────────────────────────────────
{
  const scenes = [
    ['夕焼けの海', '#7c2d12', (x, y) => [rect('', '', x, y, 300, 130, { c: '#fb923c' }), circ('', '', x + 210, y + 100, 44, { c: '#fde047' }), rect('', '', x, y + 130, 300, 110, { c: '#0e7490' })]],
    ['山の朝', '#1e3a8a', (x, y) => [rect('', '', x, y, 300, 240, { c: '#bfdbfe' }), circ('', '', x + 70, y + 60, 28, { c: '#ffffff' }), peak('', '', x + 120, y + 240, 220, 150, { c: '#475569' }), peak('', '', x + 215, y + 240, 190, 110, { c: '#64748b' })]],
    ['夜の街', '#0f172a', (x, y) => [rect('', '', x, y, 300, 240, { c: '#1e1b4b' }), circ('', '', x + 240, y + 50, 24, { c: '#fef9c3' }), rect('', '', x + 20, y + 110, 70, 130, { c: '#312e81' }), rect('', '', x + 100, y + 70, 80, 170, { c: '#3730a3' }), rect('', '', x + 190, y + 130, 90, 110, { c: '#312e81' }), rect('', '', x + 118, y + 100, 12, 14, { c: '#fde047' }), rect('', '', x + 146, y + 130, 12, 14, { c: '#fde047' })]],
    ['森の小道', '#14532d', (x, y) => [rect('', '', x, y, 300, 240, { c: '#bbf7d0' }), peak('', '', x + 60, y + 240, 110, 190, { c: '#15803d' }), peak('', '', x + 150, y + 240, 130, 220, { c: '#166534' }), peak('', '', x + 240, y + 240, 110, 170, { c: '#15803d' }), rect('', '', x + 120, y + 190, 60, 50, { c: '#fde68a' })]],
    ['春の花畑', '#831843', (x, y) => [rect('', '', x, y, 300, 240, { c: '#fce7f3' }), rect('', '', x, y + 150, 300, 90, { c: '#86efac' }), circ('', '', x + 70, y + 140, 26, { c: '#ec4899' }), circ('', '', x + 150, y + 120, 32, { c: '#f472b6' }), circ('', '', x + 235, y + 145, 24, { c: '#db2777' })]],
    ['雪原', '#075985', (x, y) => [rect('', '', x, y, 300, 240, { c: '#e0f2fe' }), circ('', '', x + 80, y + 70, 34, { c: '#ffffff' }), peak('', '', x + 190, y + 240, 240, 170, { c: '#ffffff' }), peak('', '', x + 100, y + 240, 160, 110, { c: '#bae6fd' })]]
  ];
  const s = [ctext('title', 'タイトル', 640, 24, 'フォトギャラリー', { size: 40, c: '#f8fafc' }), ctext('sub', '説明', 640, 80, '写真にマウスを乗せると明るく、クリックで大きくなります', { size: 18, c: '#94a3b8' })];
  const r = [];
  scenes.forEach(([n, frame, make], i) => {
    const x = 120 + (i % 3) * 370, y = 150 + Math.floor(i / 3) * 270, g = 'gph' + i;
    s.push(rect('f' + i, n + 'の枠', x - 10, y - 10, 320, 300, { c: '#f8fafc', rr: 10, g }));
    make(x, y).forEach((sh, j) => { sh.id = 'p' + i + '_' + j; sh.name = n + 'の絵' + j; sh.groupId = g; s.push(sh); });
    s.push(rect('cap' + i, n + 'の帯', x, y + 240, 300, 40, { c: frame, g, opa: 90 }), ctext('ct' + i, n + 'の題', x + 150, y + 247, n, { size: 18, c: '#f8fafc', g }));
    r.push(rule('hover', G(g), [act('brightness', G(g), { TO: 1.2 }, { d: 0.25 })]), rule('click', G(g), [act('scale', G(g), { TO: 1.25 }, { d: 0.5, ease: EASE.pop })]));
    r.push(rule('inview', 'f' + i, [act('fade_in', G(g), {}, { d: 0.8, delay: (i % 3) * 0.15 })]));
  });
  push({ id: 'photo-gallery', level: 2, category: 'web', tags: ['ギャラリー', '写真', 'ホバー'], title: '写真ギャラリー',
    desc: '図形だけで描いた6枚の風景写真が並ぶギャラリー。ホバーで明るくなり、クリックすると大きく表示されます。',
    learn: ['図形を重ねて絵（風景）を描く', 'ホバーとクリックで別の動きを付ける', 'グループにしてまとめて動かす'],
    project: project('フォトギャラリー', { h: 720, bg: '#0f172a', shapes: s, rules: r }) });
}

// ── 20. アプリのプロモーションページ ─────────────────────────
{
  const feats = [['ぐっすり計測', '眠りの深さをグラフに', '#818cf8', 80, 250], ['やさしい目覚め', '浅い眠りの時に起こします', '#34d399', 880, 330], ['毎朝のふりかえり', '1日の調子を記録', '#fbbf24', 60, 470]];
  const s = [
    rect('bg1', '背景', 0, 0, 1280, 760, { c: '#1e1b4b' }), circ('glow', '月の光', 640, 380, 330, { c: '#4338ca', opa: 50 }),
    circ('moon', '月', 1090, 150, 52, { c: '#fef9c3' }), circ('moon2', '月の影', 1112, 138, 46, { c: '#1e1b4b' }),
    circ('st1', '星1', 200, 120, 4, { c: '#ffffff' }), circ('st2', '星2', 360, 200, 3, { c: '#ffffff' }), circ('st3', '星3', 960, 330, 4, { c: '#ffffff' }), circ('st4', '星4', 1180, 480, 3, { c: '#ffffff' }), circ('st5', '星5', 120, 560, 3, { c: '#ffffff' }),
    rect('nav', 'ナビ', 0, 0, 1280, 76, { c: '#1e1b4b', sticky: true }), text('logo', 'ロゴ', 56, 22, 'Nemuri', { size: 30, c: '#e0e7ff', sticky: true }),
    rect('phone', 'スマホ本体', 500, 120, 280, 560, { c: '#0f0a2e', rr: 44, g: 'g_phone' }), rect('screen', '画面', 514, 134, 252, 532, { c: '#312e81', rr: 34, g: 'g_phone' }),
    circ('ph_c', '画面の月', 640, 270, 54, { c: '#fde68a', g: 'g_phone' }), ctext('ph_t', '画面の時刻', 640, 360, '7:00', { size: 48, c: '#ffffff', g: 'g_phone' }),
    rect('ph_b1', '画面のグラフ1', 560, 470, 22, 60, { c: '#818cf8', rr: 8, g: 'g_phone' }), rect('ph_b2', '画面のグラフ2', 600, 440, 22, 90, { c: '#a5b4fc', rr: 8, g: 'g_phone' }), rect('ph_b3', '画面のグラフ3', 640, 480, 22, 50, { c: '#818cf8', rr: 8, g: 'g_phone' }), rect('ph_b4', '画面のグラフ4', 680, 420, 22, 110, { c: '#c7d2fe', rr: 8, g: 'g_phone' }),
    ctext('ph_s', '画面の説明', 640, 570, '7時間42分 ぐっすり', { size: 16, c: '#c7d2fe', g: 'g_phone' })
  ];
  feats.forEach(([n, d, c, x, y], i) => s.push(rect('fc' + i, n + 'のカード', x, y, 330, 110, { c: '#312e81', rr: 20, g: 'gf' + i }), circ('fd' + i, n + 'の印', x + 46, y + 55, 22, { c, g: 'gf' + i }), text('fn' + i, n, x + 86, y + 26, n, { size: 22, c: '#f8fafc', g: 'gf' + i }), text('fp' + i, n + 'の説明', x + 86, y + 62, d, { size: 14, c: '#a5b4fc', g: 'gf' + i })));
  s.push(ctext('h1', 'キャッチ', 640, 800, 'あなたの眠りを、\nそっと見守る。', { size: 54, c: '#e0e7ff' }), ctext('h2', '説明', 640, 960, '無料でダウンロードして、今夜から使えます', { size: 22, c: '#a5b4fc' }),
    rect('dl1', 'ダウンロードボタン1', 400, 1040, 230, 76, { c: '#ffffff', rr: 18, g: 'g_d1' }), ctext('dl1t', 'ボタン1の文字', 515, 1062, 'App Store', { size: 24, c: '#1e1b4b', g: 'g_d1' }),
    rect('dl2', 'ダウンロードボタン2', 650, 1040, 230, 76, { c: '#a5b4fc', rr: 18, g: 'g_d2' }), ctext('dl2t', 'ボタン2の文字', 765, 1062, 'Google Play', { size: 24, c: '#1e1b4b', g: 'g_d2' }),
    ctext('foot', 'フッター', 640, 1180, '© Nemuri', { size: 15, c: '#6366f1' }));
  const r = [
    rule('load', null, [act('zoom_in', G('g_phone'), {}, { d: 1.1, ease: EASE.out }), act('loop_float', G('g_phone'), { DX: 0, DY: -12 }, { d: 3.4 }), act('loop_blink', 'st1', { TO: 0.2 }, { d: 1.9 }), act('loop_blink', 'st2', { TO: 0.2 }, { d: 2.5 }),
      act('loop_blink', 'st3', { TO: 0.2 }, { d: 1.6 }), act('loop_blink', 'st4', { TO: 0.2 }, { d: 2.2 }), act('loop_blink', 'st5', { TO: 0.2 }, { d: 1.3 }), act('loop_pulse', 'glow', { TO: 1.08 }, { d: 4 })]),
    rule('load', null, [0, 1, 2].map(i => act('slide_in', G('gf' + i), { DX: i === 1 ? 60 : -60, DY: 0 }, { d: 0.8, delay: 0.8 + i * 0.25 }))),
    rule('inview', 'h1', [act('slide_in', 'h1', { DX: 0, DY: 30 }, { d: 0.8 }), act('fade_in', 'h2', {}, { d: 0.8, delay: 0.3 }), act('pop_in', G('g_d1'), {}, { d: 0.5, delay: 0.5, ease: EASE.pop }), act('pop_in', G('g_d2'), {}, { d: 0.5, delay: 0.7, ease: EASE.pop })]),
    rule('hover', G('g_d1'), [act('glow', G('g_d1'), { TO: 16 }, { d: 0.25 })]), rule('hover', G('g_d2'), [act('glow', G('g_d2'), { TO: 16 }, { d: 0.25 })])
  ];
  push({ id: 'app-promo', level: 3, category: 'web', tags: ['アプリ', 'プロモーション', 'スマホ'], title: 'アプリのプロモーションページ',
    desc: '睡眠アプリの紹介ページ。星がまたたく夜空にスマホが浮かび、機能カードが左右から飛び込んできます。',
    learn: ['複数のループ動作で夜空を作る', '機能カードを左右から入場させる', 'スマホ画面をグループにして1つとして扱う'],
    project: project('アプリ紹介ページ', { h: 1240, bg: '#1e1b4b', shapes: s, rules: r }) });
}

// ── 21. スクロール連動ストーリー ─────────────────────────────
{
  const chap = [['朝', '空が白みはじめます', '#fde68a'], ['昼', '太陽が高くのぼります', '#fca5a5'], ['夕', '空が茜色にそまります', '#fdba74'], ['夜', '星がまたたきはじめます', '#c7d2fe']];
  const s = [
    // 下から: 夜空（月・星）→ 夕焼け → 昼の空。スクロールで上の層が透けて、下の層が現れる
    rect('night', '夜の空', 0, 0, 1280, 2600, { c: '#0f172a' }),
    circ('moon', '月', 1040, 140, 46, { c: '#f8fafc' }),
    circ('s1', '星1', 300, 1960, 4, { c: '#ffffff' }), circ('s2', '星2', 520, 2060, 3, { c: '#ffffff' }), circ('s3', '星3', 800, 1990, 4, { c: '#ffffff' }), circ('s4', '星4', 1180, 2100, 3, { c: '#ffffff' }), circ('s5', '星5', 160, 2200, 3, { c: '#ffffff' }),
    rect('dusk', '夕焼けの空', 0, 0, 1280, 2600, { c: '#fb7185' }),
    rect('sky', '昼の空', 0, 0, 1280, 2600, { c: '#bfdbfe' }),
    circ('sun', '太陽', 240, 180, 70, { c: '#fde047' }),
    ctext('title', 'タイトル', 640, 250, 'ある一日', { size: 76, c: '#0f172a' }), ctext('hint', '案内', 640, 360, '↓ スクロールしてみてください', { size: 22, c: '#1e3a8a' }),
    peak('hill1', '遠くの山', 300, 2600, 900, 520, { c: '#1e3a8a' }), peak('hill2', '近くの山', 960, 2600, 1000, 420, { c: '#1e40af' }), rect('ground', '地面', 0, 2520, 1280, 80, { c: '#0f172a' })
  ];
  chap.forEach(([n, d, c], i) => {
    const y = 700 + i * 480;
    s.push(rect('ch_bg' + i, n + 'の札', 380, y, 520, 220, { c: '#ffffff', rr: 28, opa: 85 }), ctext('ch_n' + i, n + 'の字', 640, y + 24, n, { size: 76, c: '#0f172a' }), ctext('ch_d' + i, n + 'の説明', 640, y + 140, d, { size: 24, c: '#475569' }));
  });
  const r = [
    rule('scrollProgress', null, [
      act('move', 'sun', { DX: 800, DY: 2350 }, { d: 1, ease: EASE.linear }), act('fade', 'sky', { TO: 0 }, { d: 0.5, ease: EASE.linear }), act('fade', 'dusk', { TO: 0 }, { d: 0.5, delay: 0.5, ease: EASE.linear }),
      act('move', 'moon', { DX: -360, DY: 2000 }, { d: 1, ease: EASE.linear }), act('move', 'hill1', { DX: 0, DY: -30 }, { d: 1, ease: EASE.linear })
    ]),
    rule('load', null, [act('loop_blink', 's1', { TO: 0.3 }, { d: 1.8 }), act('loop_blink', 's3', { TO: 0.3 }, { d: 2.4 })])
  ];
  chap.forEach((c, i) => r.push(rule('inview', 'ch_bg' + i, [act('slide_in', 'ch_bg' + i, { DX: 0, DY: 50 }, { d: 0.7 }), act('fade_in', 'ch_n' + i, {}, { d: 0.8, delay: 0.2 }), act('fade_in', 'ch_d' + i, {}, { d: 0.8, delay: 0.4 })])));
  push({ id: 'scroll-story', level: 3, category: 'scroll', tags: ['スクロール', 'ストーリー', '空の色'], title: 'スクロール連動ストーリー',
    desc: 'スクロールするほど、太陽がしずみ、空が夕焼けから夜へ変わり、月と星があらわれる一日の物語。スクロール量に合わせて動きが進みます。',
    learn: ['トリガー「ページのスクロールに合わせて」', '時間差(delay)で空の変化の順番を作る', '画面に入ったときの章カードの登場'],
    project: project('スクロール連動ストーリー', { h: 2600, bg: '#bfdbfe', shapes: s, rules: r }) });
}

// ── 22. モーションロゴ ───────────────────────────────────────
{
  const s = [
    circ('ring', '輪', 640, 330, 150, { c: '#6366f1', fill: false, stroke: '#6366f1', sw: 10, opa: 0 }),
    peak('p1', '三角A', 640, 380, 130, 150, { c: '#6366f1' }), peak('p2', '三角B', 640, 380, 130, 150, { c: '#ec4899', rot: 120 }), peak('p3', '三角C', 640, 380, 130, 150, { c: '#22d3ee', rot: 240 }),
    circ('core', '中心', 640, 330, 22, { c: '#ffffff' }),
    ctext('word', 'ロゴの文字', 640, 520, 'PRISMA', { size: 76, c: '#f8fafc' }), ctext('tag', 'タグライン', 640, 612, 'DESIGN  ×  MOTION', { size: 22, c: '#94a3b8' }),
    ctext('hint', 'ヒント', 640, 672, 'ロゴをクリックで色が変わります', { size: 15, c: '#475569' }),
    circ('sp1', '火花1', 470, 250, 7, { c: '#fbbf24', opa: 0 }), circ('sp2', '火花2', 820, 240, 6, { c: '#f472b6', opa: 0 }), circ('sp3', '火花3', 800, 430, 8, { c: '#22d3ee', opa: 0 }), circ('sp4', '火花4', 480, 420, 6, { c: '#a78bfa', opa: 0 }),
    rect('hit', 'クリック範囲', 380, 140, 520, 540, { c: '#000000', opa: 0, g: 'g_logo' })
  ];
  const r = [
    rule('load', null, [
      act('rotate_in', 'p1', {}, { d: 1.1, ease: EASE.out }), act('rotate_in', 'p2', {}, { d: 1.1, delay: 0.2, ease: EASE.out }), act('rotate_in', 'p3', {}, { d: 1.1, delay: 0.4, ease: EASE.out }),
      act('fade_in', 'core', {}, { d: 0.5, delay: 1.1 }), act('fade', 'ring', { TO: 1 }, { d: 0.8, delay: 1.0 }), act('scale', 'ring', { TO: 1.15 }, { d: 1.2, delay: 1.0, ease: EASE.out }),
      act('slide_in', 'word', { DX: 0, DY: 30 }, { d: 0.8, delay: 1.3 }), act('fade_in', 'tag', {}, { d: 0.8, delay: 1.7 }),
      act('fade', 'sp1', { TO: 1 }, { d: 0.4, delay: 1.2 }), act('fade', 'sp2', { TO: 1 }, { d: 0.4, delay: 1.35 }), act('fade', 'sp3', { TO: 1 }, { d: 0.4, delay: 1.5 }), act('fade', 'sp4', { TO: 1 }, { d: 0.4, delay: 1.65 }),
      act('loop_spin', 'ring', { DEG: 360 }, { d: 14 }), act('loop_pulse', 'core', { TO: 1.4 }, { d: 1.8 }),
      act('loop_float', 'sp1', { DX: 0, DY: -14 }, { d: 2.2 }), act('loop_float', 'sp2', { DX: 0, DY: 14 }, { d: 2.6 }), act('loop_float', 'sp3', { DX: 10, DY: 0 }, { d: 2.0 }), act('loop_float', 'sp4', { DX: -10, DY: 0 }, { d: 2.4 })
    ]),
    rule('click', G('g_logo'), [act('hue', 'p1', { DEG: 90 }, { d: 0.8 }), act('hue', 'p2', { DEG: 90 }, { d: 0.8 }), act('hue', 'p3', { DEG: 90 }, { d: 0.8 }), act('glow', 'core', { TO: 30 }, { d: 0.6 }), act('hue', 'word', { DEG: 120 }, { d: 0.8 })])
  ];
  push({ id: 'motion-logo', level: 3, category: 'motion', tags: ['ロゴ', 'オープニング', '回転'], title: 'モーションロゴ',
    desc: '3枚の三角形がくるくる回りながら集まり、輪と文字が現れるロゴアニメーション。クリックすると色が変わり、中心が光ります。',
    learn: ['「回って登場」で図形を組み立てる', '遅れ(delay)を重ねて演出の順番を作る', 'ロード後のループと、クリックの動きを分ける'],
    project: project('モーションロゴ', { bg: '#0b0b1a', shapes: s, rules: r }) });
}

// ── 23. インタラクティブな背景 ───────────────────────────────
{
  const cols = ['#6366f1', '#ec4899', '#22d3ee', '#f59e0b', '#10b981', '#a78bfa'];
  const s = [rect('bg', '背景', 0, 0, 1280, 720, { c: '#0b1020' }), ctext('title', 'タイトル', 640, 290, 'Bubble Field', { size: 66, c: '#f8fafc' }), ctext('sub', '説明', 640, 380, '泡にマウスを乗せると光り、クリックすると弾みます', { size: 20, c: '#94a3b8' })];
  const r = [rule('load', null, [])];
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const loopActs = [];
  for (let i = 0; i < 22; i++) {
    const cx = 80 + Math.round(rnd() * 1120), cy = 60 + Math.round(rnd() * 600), rr = 24 + Math.round(rnd() * 46), c = cols[i % cols.length];
    if (Math.abs(cx - 640) < 380 && Math.abs(cy - 335) < 100) { i--; continue; }
    s.push(circ('bb' + i, '泡' + i, cx, cy, rr, { c, opa: 70 }));
    loopActs.push(act(['loop_float', 'loop_swing', 'loop_float', 'loop_bounce'][i % 4], 'bb' + i, i % 4 === 1 ? { DEG: 12 } : i % 4 === 3 ? { DY: -18 } : { DX: (i % 2 ? 14 : -14), DY: (i % 3 ? -22 : 20) }, { d: 2.2 + (i % 7) * 0.45 }));
    r.push(rule('hover', 'bb' + i, [act('glow', 'bb' + i, { TO: 26 }, { d: 0.25 }), act('brightness', 'bb' + i, { TO: 1.4 }, { d: 0.25 })]));
    r.push(rule('click', 'bb' + i, [act('scale', 'bb' + i, { TO: 1.6 }, { d: 0.5, ease: EASE.pop })]));
  }
  r[0] = rule('load', null, [...loopActs, act('fade_in', 'title', {}, { d: 1.2 }), act('slide_in', 'sub', { DX: 0, DY: 20 }, { d: 0.9, delay: 0.5 })]);
  push({ id: 'bubble-field', level: 2, category: 'motion', tags: ['背景', '泡', 'インタラクティブ'], title: 'インタラクティブな背景',
    desc: 'ふわふわ漂う22個の泡が、ホバーで光り、クリックで弾む背景。サイトの背景やヒーローに使えます。',
    learn: ['たくさんの図形に違う周期のループを付ける', 'ホバーとクリックで別の反応を付ける', '背景の上に文字を重ねる'],
    project: project('インタラクティブな背景', { bg: '#0b1020', shapes: s, rules: r }) });
}

// ── 24. 数値が変化するダッシュボード ─────────────────────────
{
  const kpi = [['売上', '¥ 1,284,000', '¥ 1,431,500', '#38bdf8'], ['訪問者', '8,420', '9,106', '#a78bfa'], ['成約率', '3.8%', '4.4%', '#34d399'], ['満足度', '4.6', '4.8', '#fbbf24']];
  const s = [rect('bg', '背景', 0, 0, 1280, 720, { c: '#0f172a' }), text('title', 'タイトル', 50, 30, 'ダッシュボード', { size: 34, c: '#f8fafc' }), circ('live', 'ライブ', 1100, 48, 7, { c: '#22c55e' }), text('live_t', 'ライブの文字', 1118, 38, 'LIVE', { size: 18, c: '#86efac' })];
  const r = [];
  const rl = [];
  kpi.forEach(([n, v1, v2, c], i) => {
    const x = 50 + i * 305, g = 'gk' + i;
    s.push(rect('kc' + i, n + 'のカード', x, 100, 280, 170, { c: '#1e293b', rr: 20, g }), rect('kb' + i, n + 'の帯', x, 100, 8, 170, { c, g }), text('kn' + i, n, x + 28, 120, n, { size: 20, c: '#94a3b8', g }),
      text('kv' + i, n + 'の値A', x + 28, 170, v1, { size: 38, c: '#f8fafc', g }), text('kw' + i, n + 'の値B', x + 28, 170, v2, { size: 38, c: c, opa: 0, g }),
      text('ku' + i, n + 'の増減', x + 28, 228, '▲ 前週より増えています', { size: 14, c: '#86efac', g }));
    rl.push(act('fade', 'kv' + i, { TO: 0 }, { d: 0.6, delay: i * 0.12 }), act('fade', 'kw' + i, { TO: 1 }, { d: 0.6, delay: i * 0.12 }));
  });
  s.push(rect('ch', 'グラフの枠', 50, 300, 700, 380, { c: '#1e293b', rr: 20 }), text('ch_t', 'グラフの題', 80, 320, '週ごとの推移', { size: 22, c: '#e2e8f0' }));
  [60, 110, 90, 150, 130, 190, 230].forEach((h, i) => s.push(rect('bar' + i, '棒' + i, 90 + i * 92, 640 - h, 56, h, { c: i === 6 ? '#38bdf8' : '#475569', rr: 8 })));
  s.push(rect('rk', 'ランキングの枠', 780, 300, 450, 380, { c: '#1e293b', rr: 20 }), text('rk_t', 'ランキングの題', 810, 320, '人気ページ', { size: 22, c: '#e2e8f0' }));
  [['トップ', 320, '#38bdf8'], ['料金', 250, '#a78bfa'], ['事例', 190, '#34d399'], ['お知らせ', 120, '#fbbf24']].forEach(([n, w, c], i) => {
    const y = 390 + i * 70;
    s.push(text('rn' + i, n, 810, y, n, { size: 18, c: '#cbd5e1' }), rect('rb' + i, n + 'の棒', 810, y + 28, 380, 14, { c: '#334155', rr: 7 }), rect('rf' + i, n + 'の値', 810, y + 28, w, 14, { c, rr: 7 }));
  });
  r.push(rule('timer', null, rl, { SEC: 3 }));
  r.push(rule('load', null, [
    ...[0, 1, 2, 3].map(i => act('slide_in', G('gk' + i), { DX: 0, DY: -30 }, { d: 0.6, delay: i * 0.12 })),
    ...[0, 1, 2, 3, 4, 5, 6].map(i => act('slide_in', 'bar' + i, { DX: 0, DY: 90 }, { d: 0.7, delay: 0.5 + i * 0.08 })),
    ...[0, 1, 2, 3].map(i => act('slide_in', 'rf' + i, { DX: -300, DY: 0 }, { d: 0.9, delay: 0.7 + i * 0.12 })),
    act('loop_blink', 'live', { TO: 0.2 }, { d: 1.2 }), act('loop_pulse', 'bar6', { TO: 1.06 }, { d: 1.6 })
  ]));
  [0, 1, 2, 3].forEach(i => r.push(rule('hover', G('gk' + i), [act('glow', G('gk' + i), { TO: 14 }, { d: 0.2 })])));
  push({ id: 'live-dashboard', level: 3, category: 'motion', tags: ['ダッシュボード', 'グラフ', 'タイマー'], title: '数値が変化するダッシュボード',
    desc: '3秒ごとに数値が入れ替わり、グラフの棒とランキングが伸びるダッシュボード。「◯秒ごとに」ブロックで動きを繰り返します。',
    learn: ['トリガー「◯秒ごとに」で数値を入れ替える', '棒グラフを下からスライド出現させる', 'LIVE表示をまたたかせる'],
    project: project('ダッシュボード', { bg: '#0f172a', shapes: s, rules: r }) });
}

// ── 25. オープニングアニメーション ───────────────────────────
{
  const s = [
    rect('bg', '背景', 0, 0, 1280, 720, { c: '#111827' }),
    circ('c1', '光の輪1', 640, 360, 80, { c: '#fbbf24', fill: false, stroke: '#fbbf24', sw: 3, opa: 0 }), circ('c2', '光の輪2', 640, 360, 80, { c: '#f472b6', fill: false, stroke: '#f472b6', sw: 3, opa: 0 }),
    ctext('t1', '題名', 640, 285, 'HELLO, WORLD', { size: 86, c: '#f9fafb' }), ctext('t2', '副題', 640, 410, 'A MOTION OPENING', { size: 28, c: '#fbbf24' }),
    line('ln', '区切り線', 440, 392, 840, 392, { c: '#f472b6', sw: 4 }),
    rect('cl', '左のカーテン', 0, 0, 660, 720, { c: '#000000' }), rect('cr', '右のカーテン', 620, 0, 660, 720, { c: '#000000' }),
    rect('bar_t', '上の帯', 0, 0, 1280, 70, { c: '#000000' }), rect('bar_b', '下の帯', 0, 650, 1280, 70, { c: '#000000' }),
    ctext('again', 'ヒント', 640, 668, '画面をクリックでやり直し', { size: 15, c: '#6b7280' }),
    rect('hit', 'クリック範囲', 0, 70, 1280, 580, { c: '#000000', opa: 0 })
  ];
  const r = [
    rule('load', null, [
      act('move', 'cl', { DX: -700, DY: 0 }, { d: 1.2, delay: 0.6, ease: EASE.inout }), act('move', 'cr', { DX: 700, DY: 0 }, { d: 1.2, delay: 0.6, ease: EASE.inout }),
      act('zoom_in', 't1', {}, { d: 1.2, delay: 1.2, ease: EASE.out }), act('slide_in', 't2', { DX: 0, DY: 24 }, { d: 0.8, delay: 2.0 }), act('fade_in', 'ln', {}, { d: 0.8, delay: 1.8 }),
      act('fade', 'c1', { TO: 1 }, { d: 0.5, delay: 1.2 }), act('scale', 'c1', { TO: 6 }, { d: 2.4, delay: 1.2, ease: EASE.out }),
      act('fade', 'c2', { TO: 1 }, { d: 0.5, delay: 1.6 }), act('scale', 'c2', { TO: 4 }, { d: 2.4, delay: 1.6, ease: EASE.out }),
      act('loop_pulse', 't2', { TO: 1.05 }, { d: 2 })
    ]),
    rule('click', 'hit', [act('rotate', 'ln', { DEG: 360 }, { d: 0.8 }), act('glow', 't1', { TO: 24 }, { d: 0.6 }), act('hue', 't2', { DEG: 200 }, { d: 0.6 })])
  ];
  push({ id: 'opening-title', level: 3, category: 'motion', tags: ['オープニング', 'タイトル', 'カーテン'], title: 'オープニングアニメーション',
    desc: '黒いカーテンが左右に開き、光の輪が広がる中でタイトルが現れる映画風のオープニング。ページを開くだけで再生されます。',
    learn: ['「ページを開いたとき」に動きを時系列で並べる', '光の輪を拡大とフェードで表現する', 'シネマ風の黒帯でそれらしく見せる'],
    project: project('オープニングアニメーション', { bg: '#111827', shapes: s, rules: r }) });
}
