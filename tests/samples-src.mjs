// ══════════════════════════════════════════════════════════════
// サンプル作品の元データ（図形 + Blocklyブロック）
//   ここから build-samples.mjs が .mlc / samples.js / サムネイルを作る。
//   図形は標準の図形だけ、動きはBlocklyのブロックだけで作っている。
// ══════════════════════════════════════════════════════════════
const SANS = 'sans-serif';
const base = { hidden: false, layerId: 'layer-1', dash: '0', rot: 0, opa: 100 };

// 文字の幅の目安（日本語=1、半角=0.56）。中央寄せの位置決めに使う
export function tw(txt, size) {
  let best = 0;
  for (const ln of String(txt).split('\n')) {
    let w = 0;
    for (const ch of ln) {
      const c = ch.charCodeAt(0);
      if (c > 255) w += 1;
      else if (ch === ' ') w += 0.3;
      else if (/[A-Z]/.test(ch)) w += 0.7;
      else if (/[0-9]/.test(ch)) w += 0.66;
      else if (/[a-z]/.test(ch)) w += 0.62;
      else w += 0.4;
    }
    best = Math.max(best, w);
  }
  return Math.ceil(best * size) + 20;
}

export const rect = (id, name, x, y, w, h, o = {}) => ({
  ...base, type: 'rect', id, name, x, y, w, h, color: o.c || '#ffffff', fill: o.fill !== false,
  strokeColor: o.stroke || null, sw: o.sw || 0, rr: o.rr || 0, opa: o.opa ?? 100, rot: o.rot || 0,
  scaleX: 1, scaleY: 1, ...(o.g ? { groupId: o.g } : {}), ...(o.sticky ? { sticky: true } : {})
});
export const circ = (id, name, cx, cy, r, o = {}) => ({
  ...base, type: 'circle', id, name, cx, cy, rx: o.rx || r, ry: o.ry || r, color: o.c || '#ffffff', fill: o.fill !== false,
  strokeColor: o.stroke || null, sw: o.sw || 0, opa: o.opa ?? 100, ...(o.g ? { groupId: o.g } : {})
});
// 底辺の中央(bx,by)・幅w・高さh の山形（上向きの三角形）
export const peak = (id, name, bx, by, w, h, o = {}) => {
  const r = h / 1.5;
  return {
    ...base, type: 'triangle', id, name, cx: bx, cy: by - r / 2, r, scaleX: w / (1.7320508 * r), scaleY: 1,
    color: o.c || '#ffffff', fill: true, strokeColor: null, sw: 0, opa: o.opa ?? 100, rot: o.rot || 0, ...(o.g ? { groupId: o.g } : {})
  };
};
export const line = (id, name, x1, y1, x2, y2, o = {}) => ({
  ...base, type: 'line', id, name, x1, y1, x2, y2, color: o.c || '#ffffff', sw: o.sw || 3, opa: o.opa ?? 100, ...(o.g ? { groupId: o.g } : {})
});
export const text = (id, name, x, y, txt, o = {}) => {
  const size = o.size || 24;
  const lines = String(txt).split('\n').length;
  const w = o.w || tw(txt, size);
  return {
    ...base, type: 'text', id, name, x: x - 4, y: y - 4, w, h: o.h || Math.ceil(size * 1.3 * lines) + 8, text: txt,
    fontFamily: o.font || SANS, fontSize: size, color: o.c || '#ffffff', opa: o.opa ?? 100, ...(o.g ? { groupId: o.g } : {}), ...(o.sticky ? { sticky: true } : {})
  };
};
// 横中央に置く文字
// 位置は見積もりの幅で中央に合わせ、箱は広めにとって折り返しを防ぐ（左寄せ表示なので右に余るだけ）
export const ctext = (id, name, cx, y, txt, o = {}) => {
  const w = tw(txt, o.size || 24);
  return text(id, name, cx - w / 2 + 4, y, txt, { ...o, w: Math.ceil(w * 1.35) });
};

// ── ブロック ────────────────────────────────────────────────
export const TRIG = {
  click: 'mlc_when_click', hover: 'mlc_when_hover', inview: 'mlc_when_inview', load: 'mlc_when_load',
  scrollProgress: 'mlc_when_scroll_progress', scrollView: 'mlc_when_scroll_view', timer: 'mlc_when_timer'
};
export const EASE = {
  out: 'ease-out', inout: 'ease-in-out', linear: 'linear', pop: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  spring: 'linear(0, 0.355, 0.722, 0.999, 1.152, 1.197, 1.17, 1.11, 1.048, 1.001, 0.974, 0.967, 0.971, 0.981, 0.992, 1, 1.004, 1.006, 1.005, 1.003, 1.001, 1, 1)'
};

// act('scale', target, { to: 1.2 }, { d: .5, delay: 0, ease: EASE.pop, stagger: 0 })
export const act = (kind, target, f = {}, t = {}) => {
  const fields = { TARGET_EL: target, ...f };
  if (t.d != null) fields.DURATION = t.d;
  if (t.delay != null) fields.DELAY = t.delay;
  if (t.ease) fields.EASING = t.ease;
  if (t.stagger != null) fields.STAGGER = t.stagger;
  if (t.repeat != null) fields.REPEAT = t.repeat;
  if (t.dir) fields.DIRECTION = t.dir;
  return { type: 'mlc_' + (kind.startsWith('loop_') ? kind : 'action_' + kind), fields };
};
const chain = list => {
  let next;
  for (let i = list.length - 1; i >= 0; i--) next = { block: { ...list[i], ...(next ? { next } : {}) } };
  return next;
};
// rule('click', 'shape_id', [act(...), ...])   load系は trigEl を省略(null)
export const rule = (trig, trigEl, actions, fields = {}) => ({
  type: TRIG[trig] || trig, x: 20, y: 20,
  fields: { ...(trigEl ? { TRIGGER_EL: trigEl } : {}), ...fields },
  ...(actions.length ? { next: chain(actions) } : {})
});
export const G = id => 'grp:' + id;
export const scrollTo = target => ({ type: 'mlc_scroll_to', fields: { TARGET_EL: target } });

export const project = (title, { w = 1280, h = 720, bg = '#111111', shapes, rules, pageSnap = false }) => ({
  name: title,
  data: {
    app: 'Magic Paint', version: '3.0.0', schemaVersion: 3,
    layers: [{ id: 'layer-1', name: 'Layer 1', type: 'normal', parentId: null, visible: true, locked: false, opacity: 1, blendMode: 'source-over', color: null, collapsed: false }],
    activeLayerId: 'layer-1',
    shapes, color: '#3B8AE6', canvasBg: bg, docW: w, docH: h, pageSnap,
    blockly: { blocks: { languageVersion: 0, blocks: rules } }, interactions: [], mods: []
  }
});

const SAMPLES = [];

// ══════════════════════════════════════════════════════════════
// 1. クリックで拡大するボタン（初級）
// ══════════════════════════════════════════════════════════════
{
  const s = [
    circ('d1', '飾りの円 左', 210, 560, 130, { c: '#312e81', opa: 70 }),
    circ('d2', '飾りの円 右', 1090, 150, 110, { c: '#4c1d95', opa: 60 }),
    circ('d3', '飾りの円 小', 1010, 600, 34, { c: '#22d3ee', opa: 40 }),
    circ('d4', '飾りの円 小2', 260, 140, 22, { c: '#f472b6', opa: 50 }),
    ctext('title', 'タイトル', 640, 120, 'クリックで拡大するボタン', { size: 44, c: '#f8fafc' }),
    ctext('sub', '説明', 640, 190, 'ボタンをクリックすると、ぷるんと大きくなります', { size: 20, c: '#94a3b8' }),
    rect('btn_shadow', 'ボタンの影', 452, 336, 376, 112, { c: '#4338ca', rr: 56, g: 'g_btn', opa: 80 }),
    rect('btn_bg', 'ボタン', 440, 320, 400, 112, { c: '#6366f1', rr: 56, g: 'g_btn' }),
    ctext('btn_txt', 'ボタンの文字', 640, 352, '押してみてね', { size: 34, c: '#ffffff', g: 'g_btn' }),
    ctext('hint', 'ヒント', 640, 520, 'もう一度クリックすると元に戻ります', { size: 18, c: '#64748b' })
  ];
  const r = [
    rule('click', G('g_btn'), [
      act('scale', G('g_btn'), { TO: 1.25 }, { d: 0.7, ease: EASE.spring }),
      act('hue', G('g_btn'), { DEG: 40 }, { d: 0.5 })
    ]),
    rule('load', null, [
      act('loop_float', 'd1', { DX: 0, DY: -18 }, { d: 3.2 }),
      act('loop_float', 'd2', { DX: 0, DY: 16 }, { d: 3.8 }),
      act('loop_float', 'd3', { DX: 10, DY: -14 }, { d: 2.6 }),
      act('loop_float', 'd4', { DX: -8, DY: 12 }, { d: 2.9 })
    ])
  ];
  SAMPLES.push({
    id: 'click-scale-button', level: 1, title: 'クリックで拡大するボタン',
    desc: 'ボタンをクリックすると、ばねのように弾んで大きくなり、色も変わります。「クリックしたとき → 拡大する」の基本です。',
    learn: ['トリガー「クリックしたとき」', 'アクション「拡大」「色合い」', '図形をグループにして1つのボタンにする'],
    project: project('クリックで拡大するボタン', { bg: '#0f172a', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 2. ホバーで色や大きさが変わるカード（初級）
// ══════════════════════════════════════════════════════════════
{
  const cards = [
    { id: 'c1', x: 90, c: '#6366f1', t: 'デザイン', d: '図形を置いて\n見た目を整えます', icon: '#818cf8' },
    { id: 'c2', x: 470, c: '#ec4899', t: 'コーディング', d: 'ブロックを組んで\n動きをつけます', icon: '#f472b6' },
    { id: 'c3', x: 850, c: '#10b981', t: '書き出し', d: 'HTMLにして\nそのまま公開できます', icon: '#34d399' }
  ];
  const s = [ctext('title', 'タイトル', 640, 60, 'ホバーで変わるカード', { size: 40, c: '#0f172a' }),
    ctext('sub', '説明', 640, 122, 'カードにマウスを乗せてみてください', { size: 19, c: '#64748b' })];
  const r = [];
  cards.forEach(c => {
    const g = 'g_' + c.id;
    s.push(
      rect(c.id + '_bg', c.t + 'カード', c.x, 190, 340, 420, { c: '#ffffff', rr: 28, g, stroke: '#e2e8f0', sw: 2 }),
      rect(c.id + '_bar', c.t + 'の帯', c.x + 130, 214, 80, 8, { c: c.c, rr: 4, g }),
      circ(c.id + '_icon', c.t + 'のアイコン', c.x + 170, 322, 56, { c: c.icon, g }),
      circ(c.id + '_dot', c.t + 'の点', c.x + 170, 322, 20, { c: '#ffffff', g, opa: 90 }),
      ctext(c.id + '_t', c.t + 'の見出し', c.x + 170, 420, c.t, { size: 30, c: '#0f172a', g }),
      ctext(c.id + '_d', c.t + 'の説明', c.x + 170, 480, c.d, { size: 19, c: '#64748b', g })
    );
    r.push(rule('hover', G(g), [
      act('move', G(g), { DX: 0, DY: -16 }, { d: 0.3 }),
      act('scale', G(g), { TO: 1.04 }, { d: 0.3 }),
      act('glow', G(g), { TO: 22 }, { d: 0.3 }),
      act('hue', c.id + '_icon', { DEG: 50 }, { d: 0.4 })
    ]));
  });
  SAMPLES.push({
    id: 'hover-cards', level: 1, title: 'ホバーで変わるカード',
    desc: 'カードにマウスを乗せると、ふわっと浮いて影がつき、アイコンの色も変わります。マウスを外すと元に戻ります。',
    learn: ['トリガー「マウスを乗せている間」', '1つのトリガーに複数の動きをつなぐ', '動かす対象をトリガーとは別の図形にする'],
    project: project('ホバーで変わるカード', { bg: '#f1f5f9', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 3. フェードインするタイトル（初級）
// ══════════════════════════════════════════════════════════════
{
  const s = [
    circ('ring1', '飾りの輪 大', 1030, 380, 260, { fill: false, stroke: '#1e293b', sw: 2 }),
    circ('ring2', '飾りの輪 小', 1030, 380, 170, { fill: false, stroke: '#334155', sw: 2 }),
    circ('orb', '光の玉', 1030, 380, 60, { c: '#6366f1', opa: 85 }),
    text('tag', '小さな見出し', 140, 190, 'WEB ANIMATION MAKER', { size: 18, c: '#22d3ee' }),
    text('title', 'タイトル', 140, 240, 'Hello,\nWorld.', { size: 104, c: '#f8fafc', h: 290 }),
    rect('bar', '飾りの線', 140, 548, 120, 6, { c: '#6366f1', rr: 3 }),
    text('sub', 'サブタイトル', 140, 580, 'ページを開くと、順番にふわっと現れます', { size: 24, c: '#94a3b8' })
  ];
  const r = [rule('load', null, [
    act('blur_in', 'tag', {}, { d: 0.9 }),
    act('fade_in', 'title', {}, { d: 1.4, delay: 0.5 }),
    act('zoom_in', 'bar', {}, { d: 0.7, delay: 1.5 }),
    act('slide_in', 'sub', { DX: 0, DY: 36 }, { d: 0.9, delay: 1.9 }),
    act('fade_in', 'orb', {}, { d: 1.2, delay: 0.3 }),
    act('loop_pulse', 'orb', { TO: 1.15 }, { d: 2.6, delay: 1.4 }),
    act('loop_spin', 'ring2', { DEG: 360 }, { d: 40 })
  ])];
  SAMPLES.push({
    id: 'fade-in-title', level: 1, title: 'フェードインするタイトル',
    desc: 'ページを開くと、見出し・タイトル・サブタイトルが順番に現れます。「遅れ」の秒数で登場のタイミングをずらしています。',
    learn: ['トリガー「ページが表示されたとき」', '出現ブロック（フェードイン・スライド・ポン）', '「遅れ」で順番に登場させる'],
    project: project('フェードインするタイトル', { bg: '#020617', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 4. 回転するローディングアイコン（初級）
// ══════════════════════════════════════════════════════════════
{
  const s = [ctext('title', 'タイトル', 640, 80, 'ローディングアイコン', { size: 38, c: '#f1f5f9' }),
    ctext('sub', '説明', 640, 138, 'ページが開くと、ずっと動き続けます', { size: 19, c: '#64748b' })];
  const N = 8, R = 72, cx = 400, cy = 360;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 - Math.PI / 2;
    s.push(circ('dot' + i, 'リングの点' + (i + 1), cx + R * Math.cos(a), cy + R * Math.sin(a), 13, { c: '#38bdf8', opa: Math.round(100 - i * 11), g: 'g_ring' }));
  }
  s.push(ctext('lbl1', 'ラベル1', cx, 490, 'Loading…', { size: 22, c: '#94a3b8' }));
  for (let i = 0; i < 3; i++) s.push(circ('b' + i, '跳ねる点' + (i + 1), 800 + i * 56, 360, 16, { c: ['#f472b6', '#c084fc', '#818cf8'][i], g: 'g_dots' }));
  s.push(ctext('lbl2', 'ラベル2', 856, 490, 'Please wait', { size: 22, c: '#94a3b8' }));
  s.push(circ('halo', '脈打つ円', 1130, 360, 40, { c: '#34d399', opa: 80 }));
  s.push(ctext('lbl3', 'ラベル3', 1130, 490, 'Syncing', { size: 22, c: '#94a3b8' }));
  const r = [rule('load', null, [
    act('loop_spin', G('g_ring'), { DEG: 360 }, { d: 1.1 }),
    act('loop_blink', 'lbl1', { TO: 0.25 }, { d: 1.4 }),
    act('loop_bounce', G('g_dots'), { DX: 0, DY: -34 }, { d: 0.9, stagger: 0.14 }),
    act('loop_pulse', 'halo', { TO: 1.5 }, { d: 1.2 })
  ])];
  SAMPLES.push({
    id: 'loading-icons', level: 1, title: '回転するローディングアイコン',
    desc: 'くるくる回るリング、順番に跳ねる3つの点、脈打つ円。「ずっと動く」ブロックだけで作ったローディング表示です。',
    learn: ['「ずっと動く」ブロック（回し続ける・点滅・跳ねる）', 'グループ全体を回転させる', '「ずらし」でメンバーを順番に動かす'],
    project: project('回転するローディングアイコン', { bg: '#0b1120', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 5. ハンバーガーメニュー（中級）
// ══════════════════════════════════════════════════════════════
{
  const s = [
    rect('hero_bg', '背景', 0, 80, 1280, 640, { c: '#1e293b' }),
    circ('hero_c1', '飾りの円', 1000, 400, 190, { c: '#4338ca', opa: 55 }),
    circ('hero_c2', '飾りの円2', 880, 520, 90, { c: '#ec4899', opa: 45 }),
    ctext('hero_t', 'ヒーローの見出し', 640, 300, 'My Awesome Site', { size: 64, c: '#f8fafc' }),
    ctext('hero_s', 'ヒーローの説明', 640, 390, '左上のメニューボタンを押してください', { size: 22, c: '#94a3b8' }),
    rect('header', 'ヘッダー', 0, 0, 1280, 80, { c: '#0f172a' }),
    text('logo', 'ロゴ', 120, 26, 'MySite', { size: 28, c: '#f8fafc' }),
    rect('dim', '暗い幕', 0, 0, 1280, 720, { c: '#000000', opa: 0 }),
    rect('menu_bg', 'メニューの背景', -320, 0, 320, 720, { c: '#312e81', g: 'g_menu' }),
    text('mi1', 'メニュー ホーム', -250, 150, 'ホーム', { size: 28, c: '#ffffff', g: 'g_menu' }),
    line('ml1', '区切り線1', -250, 205, -90, 205, { c: '#6366f1', sw: 2, g: 'g_menu' }),
    text('mi2', 'メニュー 作品', -250, 235, '作品', { size: 28, c: '#ffffff', g: 'g_menu' }),
    line('ml2', '区切り線2', -250, 290, -90, 290, { c: '#6366f1', sw: 2, g: 'g_menu' }),
    text('mi3', 'メニュー ブログ', -250, 320, 'ブログ', { size: 28, c: '#ffffff', g: 'g_menu' }),
    line('ml3', '区切り線3', -250, 375, -90, 375, { c: '#6366f1', sw: 2, g: 'g_menu' }),
    text('mi4', 'メニュー お問い合わせ', -250, 405, 'お問い合わせ', { size: 28, c: '#ffffff', g: 'g_menu' }),
    rect('bhit', 'ボタンの当たり判定', 24, 8, 64, 64, { c: '#ffffff', opa: 0, g: 'g_burger' }),
    rect('bar1', 'ボタンの線 上', 36, 26, 40, 6, { c: '#f8fafc', rr: 3, g: 'g_burger' }),
    rect('bar2', 'ボタンの線 中', 36, 37, 40, 6, { c: '#f8fafc', rr: 3, g: 'g_burger' }),
    rect('bar3', 'ボタンの線 下', 36, 48, 40, 6, { c: '#f8fafc', rr: 3, g: 'g_burger' })
  ];
  const r = [rule('click', G('g_burger'), [
    act('rotate', 'bar1', { DEG: 45 }, { d: 0.35 }),
    act('move', 'bar1', { DX: 0, DY: 11 }, { d: 0.35 }),
    act('fade', 'bar2', { TO: 0 }, { d: 0.2 }),
    act('rotate', 'bar3', { DEG: -45 }, { d: 0.35 }),
    act('move', 'bar3', { DX: 0, DY: -11 }, { d: 0.35 }),
    act('move', G('g_menu'), { DX: 320, DY: 0 }, { d: 0.45, ease: EASE.out }),
    act('fade', 'dim', { TO: 0.55 }, { d: 0.45 })
  ])];
  SAMPLES.push({
    id: 'hamburger-menu', level: 2, title: 'ハンバーガーメニュー',
    desc: '左上の「≡」を押すと、線が「×」に変わりながらメニューが横からスライドして現れます。もう一度押すと閉じます。',
    learn: ['1つのクリックで7つの動きを同時に動かす', '画面の外に置いた図形をスライドさせる', '回転と移動を組み合わせて「×」を作る'],
    project: project('ハンバーガーメニュー', { bg: '#0f172a', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 6. アコーディオン式FAQ（中級）
// ══════════════════════════════════════════════════════════════
{
  const qa = [
    ['無料で使えますか？', 'はい、すべての機能を無料でお使いいただけます。'],
    ['インストールは必要ですか？', 'いいえ。ブラウザで index.html を開くだけです。'],
    ['作ったものを公開できますか？', 'HTMLとして書き出せば、そのまま公開できます。'],
    ['途中で保存できますか？', '.mlc ファイルに保存して、あとから続きを編集できます。']
  ];
  const s = [ctext('title', 'タイトル', 640, 44, 'よくある質問', { size: 38, c: '#f8fafc' }),
    ctext('sub', '説明', 640, 100, '質問をクリックすると答えが開きます', { size: 18, c: '#94a3b8' })];
  const r = [];
  const top = 160, step = 112;
  // 下の行から先に並べる（答えのカードが、すぐ下の行より手前・自分の行より奥に来るように）
  for (let i = qa.length - 1; i >= 0; i--) {
    const y = top + i * step, gq = 'gq' + i, ga = 'ga' + i;
    s.push(
      rect('a' + i + '_bg', '答え' + (i + 1) + 'の背景', 240, y, 800, 78, { c: '#4338ca', rr: 16, g: ga }),
      text('a' + i + '_t', '答え' + (i + 1), 276, y + 24, qa[i][1], { size: 20, c: '#e0e7ff', g: ga }),
      rect('q' + i + '_bg', '質問' + (i + 1) + 'の背景', 240, y, 800, 78, { c: '#1e293b', rr: 16, g: gq, stroke: '#334155', sw: 2 }),
      text('q' + i + '_t', '質問' + (i + 1), 276, y + 24, qa[i][0], { size: 24, c: '#f1f5f9', g: gq }),
      { ...peak('q' + i + '_ch', '矢印' + (i + 1), 1000, y + 46, 22, 14, { c: '#a5b4fc', rot: 180 }), groupId: gq }
    );
    r.unshift(rule('click', G(gq), [
      act('move', G(ga), { DX: 0, DY: 86 }, { d: 0.45, ease: EASE.out }),
      act('rotate', 'q' + i + '_ch', { DEG: 180 }, { d: 0.3 })
    ]));
  }
  SAMPLES.push({
    id: 'faq-accordion', level: 2, title: 'アコーディオン式FAQ',
    desc: '質問をクリックすると、答えのカードが下へスライドして開きます。矢印も回転。もう一度クリックで閉じます。',
    learn: ['図形の重なり順（前面・背面）を使って「隠れた状態」を作る', 'クリックの開閉（トグル）', '質問ごとに同じ形のルールを複製する'],
    project: project('アコーディオン式FAQ', { bg: '#0b1020', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 7. スクロールで出現するコンテンツ（中級）
// ══════════════════════════════════════════════════════════════
{
  const s = [
    ctext('title', 'タイトル', 640, 150, 'スクロールで出現', { size: 56, c: '#f8fafc' }),
    ctext('sub', '説明', 640, 232, '下へスクロールすると、コンテンツが順番に現れます', { size: 22, c: '#94a3b8' }),
    { ...peak('arrow', 'スクロールの矢印', 640, 360, 40, 24, { c: '#6366f1', rot: 180 }) }
  ];
  const secs = [
    { y: 620, left: true, c: '#6366f1', c2: '#a5b4fc', h: '見出しが現れる', p: '画面に入った瞬間、下から\nふわっとスライドします。' },
    { y: 1140, left: false, c: '#ec4899', c2: '#f9a8d4', h: '画像も一緒に登場', p: '図形はポンと弾むように\n大きくなって現れます。' },
    { y: 1660, left: true, c: '#10b981', c2: '#6ee7b7', h: '遅れをつけて順番に', p: '「遅れ」を少しずつ変えると、\nリズムのある見せ方になります。' }
  ];
  const r = [rule('load', null, [
    act('loop_float', 'arrow', { DX: 0, DY: 14 }, { d: 1.2 }),
    act('fade_in', 'title', {}, { d: 1.0 }), act('slide_in', 'sub', { DX: 0, DY: 24 }, { d: 0.8, delay: 0.5 })
  ])];
  secs.forEach((sec, i) => {
    const ix = sec.left ? 220 : 900, tx = sec.left ? 620 : 140;
    const n = i + 1;
    s.push(
      rect('s' + n + '_card', '画像' + n + 'の台', ix - 160, sec.y, 320, 320, { c: '#1e293b', rr: 36 }),
      circ('s' + n + '_c1', '画像' + n + 'の円', ix, sec.y + 160, 90, { c: sec.c }),
      circ('s' + n + '_c2', '画像' + n + 'の小円', ix + 70, sec.y + 90, 30, { c: sec.c2 }),
      text('s' + n + '_no', 'セクション' + n + 'の番号', tx, sec.y + 20, '0' + n, { size: 20, c: sec.c2 }),
      text('s' + n + '_h', 'セクション' + n + 'の見出し', tx, sec.y + 60, sec.h, { size: 44, c: '#f8fafc' }),
      text('s' + n + '_p', 'セクション' + n + 'の本文', tx, sec.y + 140, sec.p, { size: 24, c: '#94a3b8' })
    );
    r.push(rule('inview', 's' + n + '_card', [
      act('pop_in', 's' + n + '_card', {}, { d: 0.6, ease: EASE.pop }),
      act('pop_in', 's' + n + '_c1', {}, { d: 0.6, delay: 0.15, ease: EASE.pop }),
      act('pop_in', 's' + n + '_c2', {}, { d: 0.6, delay: 0.3, ease: EASE.pop }),
      act('fade_in', 's' + n + '_no', {}, { d: 0.5, delay: 0.2 }),
      act('slide_in', 's' + n + '_h', { DX: 0, DY: 40 }, { d: 0.7, delay: 0.3 }),
      act('slide_in', 's' + n + '_p', { DX: 0, DY: 40 }, { d: 0.7, delay: 0.5 })
    ]));
  });
  SAMPLES.push({
    id: 'scroll-reveal', level: 2, title: 'スクロールで出現するコンテンツ',
    desc: '下へスクロールすると、画面に入ったところから順番にコンテンツが現れます。縦に長いページの作り方を学べます。',
    learn: ['縦に長いページ（下端バーをドラッグして伸ばす）', 'トリガー「画面に入ったとき」', '1つのトリガーで別の図形をまとめて動かす'],
    project: project('スクロールで出現するコンテンツ', { h: 2160, bg: '#0f172a', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 8. アニメーション付き商品紹介ページ（中級）
// ══════════════════════════════════════════════════════════════
{
  const wx = 860, wy = 350; // 腕時計の中心
  const s = [
    rect('nav', 'ナビ', 0, 0, 1280, 76, { c: '#0b0f1a', sticky: true }),
    text('brand', 'ブランド名', 60, 24, 'NOVA', { size: 28, c: '#f8fafc', sticky: true }),
    text('nv1', 'ナビ 特長', 760, 28, '特長', { size: 18, c: '#94a3b8', sticky: true }),
    text('nv2', 'ナビ 価格', 850, 28, '価格', { size: 18, c: '#94a3b8', sticky: true }),
    text('nv3', 'ナビ 購入', 940, 28, '購入', { size: 18, c: '#94a3b8', sticky: true }),
    circ('glow', '背景の光', wx, wy, 250, { c: '#312e81', opa: 70 }),
    circ('glow2', '背景の光2', wx, wy, 180, { c: '#4338ca', opa: 50 }),
    // 腕時計
    rect('strap1', 'ベルト 上', wx - 60, wy - 250, 120, 190, { c: '#1f2937', rr: 34, g: 'g_watch' }),
    rect('strap2', 'ベルト 下', wx - 60, wy + 60, 120, 190, { c: '#1f2937', rr: 34, g: 'g_watch' }),
    circ('case', 'ケース', wx, wy, 150, { c: '#e2e8f0', g: 'g_watch' }),
    circ('bezel', 'ベゼル', wx, wy, 132, { c: '#0f172a', g: 'g_watch' }),
    circ('face', '文字盤', wx, wy, 116, { c: '#1d4ed8', g: 'g_watch' }),
    line('h1', '長針', wx, wy, wx, wy - 84, { c: '#f8fafc', sw: 6, g: 'g_watch' }),
    line('h2', '短針', wx, wy, wx + 48, wy + 14, { c: '#f8fafc', sw: 8, g: 'g_watch' }),
    circ('pin', '針の軸', wx, wy, 9, { c: '#fbbf24', g: 'g_watch' }),
    text('h_tag', '小さな見出し', 80, 190, 'NEW ARRIVAL', { size: 18, c: '#22d3ee' }),
    text('h_title', '見出し', 80, 230, 'TIME,\nREDEFINED.', { size: 84, c: '#f8fafc', h: 240 }),
    text('h_p', '説明', 80, 500, '軽くて、強くて、美しい。\n毎日の相棒になるスマートウォッチ。', { size: 22, c: '#94a3b8' }),
    rect('cta_bg', 'ボタン', 80, 600, 240, 64, { c: '#6366f1', rr: 32, g: 'g_cta' }),
    ctext('cta_t', 'ボタンの文字', 200, 618, '詳しく見る', { size: 24, c: '#ffffff', g: 'g_cta' }),
    // 特長
    ctext('f_title', '特長の見出し', 640, 820, 'こんなところが、すごい', { size: 42, c: '#f8fafc' })
  ];
  const feats = [['7日間', 'バッテリー', '#6366f1'], ['50m', '防水', '#ec4899'], ['120種', 'ワークアウト', '#10b981']];
  feats.forEach((f, i) => {
    const x = 110 + i * 370, g = 'gf' + i;
    s.push(
      rect('f' + i + '_bg', '特長' + (i + 1) + 'の背景', x, 920, 320, 300, { c: '#161d33', rr: 28, g, stroke: '#27304d', sw: 2 }),
      circ('f' + i + '_ic', '特長' + (i + 1) + 'の丸', x + 160, 1000, 36, { c: f[2], g }),
      ctext('f' + i + '_n', '特長' + (i + 1) + 'の数字', x + 160, 1070, f[0], { size: 52, c: '#f8fafc', g }),
      ctext('f' + i + '_l', '特長' + (i + 1) + 'のラベル', x + 160, 1150, f[1], { size: 24, c: '#94a3b8', g })
    );
  });
  s.push(
    ctext('p_title', '購入の見出し', 640, 1340, '色を選んで、カートへ', { size: 42, c: '#f8fafc' }),
    circ('sw1', '色見本 ブルー', 560, 1470, 30, { c: '#1d4ed8', stroke: '#f8fafc', sw: 3 }),
    circ('sw2', '色見本 グリーン', 640, 1470, 30, { c: '#10b981', stroke: '#334155', sw: 3 }),
    circ('sw3', '色見本 シルバー', 720, 1470, 30, { c: '#cbd5e1', stroke: '#334155', sw: 3 }),
    ctext('price', '価格', 640, 1540, '¥ 29,800', { size: 56, c: '#f8fafc' }),
    rect('buy_bg', '購入ボタン', 500, 1640, 280, 72, { c: '#f59e0b', rr: 36, g: 'g_buy' }),
    ctext('buy_t', '購入ボタンの文字', 640, 1660, 'カートに入れる', { size: 26, c: '#111827', g: 'g_buy' }),
    ctext('added', '追加の通知', 640, 1740, '✓ カートに追加しました', { size: 22, c: '#34d399', opa: 0 })
  );
  const r = [
    rule('load', null, [
      act('slide_in', 'h_tag', { DX: -30, DY: 0 }, { d: 0.7 }),
      act('fade_in', 'h_title', {}, { d: 1.0, delay: 0.3 }),
      act('slide_in', 'h_p', { DX: 0, DY: 30 }, { d: 0.8, delay: 0.8 }),
      act('slide_in', G('g_cta'), { DX: 0, DY: 24 }, { d: 0.6, delay: 1.2 }),
      act('pop_in', G('g_watch'), {}, { d: 1.0, delay: 0.2, ease: EASE.pop }),
      act('loop_float', G('g_watch'), { DX: 0, DY: -16 }, { d: 3 }),
      act('loop_pulse', 'glow', { TO: 1.06 }, { d: 3.4 })
    ]),
    rule('hover', G('g_cta'), [act('scale', G('g_cta'), { TO: 1.1 }, { d: 0.25 }), act('glow', G('g_cta'), { TO: 18 }, { d: 0.25 })]),
    rule('hover', G('g_buy'), [act('scale', G('g_buy'), { TO: 1.08 }, { d: 0.25 }), act('brightness', G('g_buy'), { TO: 1.15 }, { d: 0.25 })]),
    rule('inview', 'f_title', [
      act('slide_in', 'f_title', { DX: 0, DY: 30 }, { d: 0.6 }),
      act('slide_in', G('gf0'), { DX: 0, DY: 60 }, { d: 0.7, delay: 0.2 }),
      act('slide_in', G('gf1'), { DX: 0, DY: 60 }, { d: 0.7, delay: 0.4 }),
      act('slide_in', G('gf2'), { DX: 0, DY: 60 }, { d: 0.7, delay: 0.6 })
    ]),
    rule('click', 'sw2', [act('hue', G('g_watch'), { DEG: 120 }, { d: 0.5 })]),
    rule('click', 'sw3', [act('grayscale', G('g_watch'), { TO: 1 }, { d: 0.5 }), act('brightness', G('g_watch'), { TO: 1.5 }, { d: 0.5 })]),
    rule('click', G('g_buy'), [act('fade', 'added', { TO: 1 }, { d: 0.4 }), act('scale', 'added', { TO: 1.12 }, { d: 0.4, ease: EASE.pop })])
  ];
  SAMPLES.push({
    id: 'product-page', level: 2, title: 'アニメーション付き商品紹介ページ',
    desc: 'ふわふわ浮かぶ商品、順番に現れる特長カード、色見本をクリックすると時計の色が変わる、実際のサイトのような商品ページです。',
    learn: ['ページ表示・ホバー・クリック・画面に入ったとき、を1つの作品で組み合わせる', 'ヘッダーを「画面に固定」する', '色見本のクリックで別の図形の色を変える'],
    project: project('アニメーション付き商品紹介ページ', { h: 1900, bg: '#0b0f1a', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 9. パララックス風ランディングページ（上級）
// ══════════════════════════════════════════════════════════════
{
  const W = 1280;
  const bands = ['#1e1b4b', '#2e1065', '#4c1d95', '#7e22ce', '#be185d', '#ea580c'];
  const s = [];
  bands.forEach((c, i) => s.push(rect('sky' + i, '空' + (i + 1), 0, i * 160, W, 162, { c })));
  [[120, 60], [330, 130], [520, 40], [760, 110], [980, 70], [1160, 150], [240, 220], [880, 230], [60, 170]].forEach(([x, y], i) =>
    s.push(circ('star' + i, '星' + (i + 1), x, y, i % 3 ? 2.5 : 3.5, { c: '#fef9c3', opa: 85 })));
  s.push(
    circ('sun', '太陽', 640, 560, 120, { c: '#fde68a' }),
    circ('sun_h', '太陽の光', 640, 560, 170, { c: '#fb923c', opa: 30 }),
    ellipseCloud('cl1', 220, 330, 1), ellipseCloud('cl2', 1010, 430, 1.3), ellipseCloud('cl3', 600, 250, 0.8),
    peak('mt1', '遠い山', 300, 900, 900, 330, { c: '#6b21a8' }),
    peak('mt1b', '遠い山 右', 1000, 900, 800, 280, { c: '#6b21a8' }),
    peak('mt2', '中くらいの山', 640, 960, 1100, 360, { c: '#3b0764' }),
    peak('mt3', '手前の山', 150, 1040, 720, 330, { c: '#1e1b4b' }),
    peak('mt3b', '手前の山 右', 1130, 1040, 760, 300, { c: '#1e1b4b' }),
    rect('ground', '地面', 0, 880, W, 300, { c: '#0f0a24' }),
    ctext('hero_t', 'タイトル', 640, 250, 'BEYOND THE HORIZON', { size: 64, c: '#fffbeb' }),
    ctext('hero_s', '説明', 640, 362, 'スクロールすると、景色が奥行きをもって動きます', { size: 22, c: '#fde68a' }),
    // ヘッダー
    rect('hd', 'ヘッダー', 0, 0, W, 64, { c: '#0f0a24', opa: 70, sticky: true }),
    text('hd_l', 'ロゴ', 48, 18, 'HORIZON', { size: 24, c: '#fffbeb', sticky: true }),
    // 本文セクション
    rect('body', '下のページの背景', 0, 1180, W, 1220, { c: '#0f0a24' }),
    ctext('s1_t', '見出し1', 640, 1280, '奥行きのある動き', { size: 48, c: '#fffbeb' }),
    ctext('s1_p', '本文1', 640, 1360, '遠くのものはゆっくり、近くのものは速く。\nスクロール量に合わせて動かすと立体感が生まれます。', { size: 24, c: '#c4b5fd' })
  );
  [['遠景', '#a78bfa'], ['中景', '#f472b6'], ['近景', '#fb923c']].forEach((c, i) => {
    const x = 110 + i * 370;
    s.push(
      rect('p' + i + '_bg', c[0] + 'のカード', x, 1560, 320, 240, { c: '#1a1238', rr: 28, g: 'gp' + i, stroke: '#2e1f5e', sw: 2 }),
      circ('p' + i + '_c', c[0] + 'の丸', x + 160, 1640, 34, { c: c[1], g: 'gp' + i }),
      ctext('p' + i + '_t', c[0] + 'の名前', x + 160, 1700, c[0], { size: 32, c: '#fffbeb', g: 'gp' + i })
    );
  });
  s.push(
    rect('cta_bg', 'ボタン', 480, 2040, 320, 76, { c: '#f97316', rr: 38, g: 'g_cta' }),
    ctext('cta_t', 'ボタンの文字', 640, 2060, '旅を始める', { size: 28, c: '#ffffff', g: 'g_cta' })
  );
  function ellipseCloud(id, cx, cy, k) {
    return circ(id, '雲 ' + id.slice(-1), cx, cy, 40 * k, { rx: 120 * k, ry: 34 * k, c: '#f5d0fe', opa: 35 });
  }
  const r = [
    // ページ全体のスクロール量に合わせて、レイヤーごとに違う速さで動かす
    rule('scrollProgress', null, [
      act('move', 'sun', { DX: 0, DY: 420 }, { d: 1, ease: EASE.linear }),
      act('move', 'sun_h', { DX: 0, DY: 420 }, { d: 1, ease: EASE.linear }),
      act('move', 'cl1', { DX: 260, DY: 0 }, { d: 1, ease: EASE.linear }),
      act('move', 'cl2', { DX: -300, DY: 0 }, { d: 1, ease: EASE.linear }),
      act('move', 'cl3', { DX: 160, DY: 0 }, { d: 1, ease: EASE.linear }),
      act('move', 'mt1', { DX: 0, DY: 220 }, { d: 1, ease: EASE.linear }),
      act('move', 'mt1b', { DX: 0, DY: 220 }, { d: 1, ease: EASE.linear }),
      act('move', 'mt2', { DX: 0, DY: 120 }, { d: 1, ease: EASE.linear }),
      act('fade', 'hero_t', { TO: 0 }, { d: 1, ease: EASE.linear })
    ]),
    rule('load', null, [
      act('slide_in', 'hero_t', { DX: 0, DY: 30 }, { d: 1.4 }), act('slide_in', 'hero_s', { DX: 0, DY: 28 }, { d: 1, delay: 0.8 }),
      act('loop_blink', 'star0', { TO: 0.2 }, { d: 2.1 }), act('loop_blink', 'star3', { TO: 0.2 }, { d: 1.7 }),
      act('loop_blink', 'star5', { TO: 0.2 }, { d: 2.6 }), act('loop_blink', 'star7', { TO: 0.2 }, { d: 1.4 })
    ]),
    rule('inview', 's1_t', [
      act('slide_in', 's1_t', { DX: 0, DY: 40 }, { d: 0.8 }), act('slide_in', 's1_p', { DX: 0, DY: 40 }, { d: 0.8, delay: 0.25 })
    ]),
    rule('inview', 'p0_bg', [
      act('pop_in', G('gp0'), {}, { d: 0.6, ease: EASE.pop }),
      act('pop_in', G('gp1'), {}, { d: 0.6, delay: 0.2, ease: EASE.pop }),
      act('pop_in', G('gp2'), {}, { d: 0.6, delay: 0.4, ease: EASE.pop })
    ]),
    rule('hover', G('g_cta'), [act('scale', G('g_cta'), { TO: 1.1 }, { d: 0.25 }), act('glow', G('g_cta'), { TO: 20 }, { d: 0.25 })])
  ];
  SAMPLES.push({
    id: 'parallax-landing', level: 3, title: 'パララックス風ランディングページ',
    desc: '太陽・雲・山がそれぞれ違う速さで動き、スクロールするだけで奥行きが生まれます。「ページのスクロールに合わせて」を使った上級サンプルです。',
    learn: ['トリガー「ページのスクロールに合わせて」（スクロール連動）', 'レイヤーごとに動く量を変えて奥行きを出す', '図形を前後に重ねて風景を作る'],
    project: project('パララックス風ランディングページ', { h: 2400, bg: '#0f0a24', shapes: s, rules: r })
  });
}

// ══════════════════════════════════════════════════════════════
// 10. 複数の動きを組み合わせたポートフォリオサイト（上級）
// ══════════════════════════════════════════════════════════════
{
  const s = [
    rect('nav', 'ナビ', 0, 0, 1280, 72, { c: '#111827', opa: 92, sticky: true }),
    text('logo', 'ロゴ', 60, 22, 'mio.', { size: 30, c: '#f9fafb', sticky: true }),
    text('n1', 'ナビ 制作実績', 780, 26, '制作実績', { size: 18, c: '#d1d5db', sticky: true }),
    text('n2', 'ナビ スキル', 900, 26, 'スキル', { size: 18, c: '#d1d5db', sticky: true }),
    text('n3', 'ナビ 連絡', 1000, 26, 'お問い合わせ', { size: 18, c: '#d1d5db', sticky: true }),
    // ヒーロー
    circ('h_c1', '飾りの円', 1010, 330, 190, { c: '#4f46e5', opa: 85 }),
    circ('h_c2', '飾りの円 小', 1150, 520, 60, { c: '#f472b6' }),
    { ...peak('h_t1', '飾りの三角', 880, 570, 110, 96, { c: '#fbbf24' }) },
    rect('h_sq', '飾りの四角', 1100, 190, 70, 70, { c: '#22d3ee', rr: 14, rot: 18 }),
    text('h_hi', 'あいさつ', 90, 190, 'Hi, I am', { size: 28, c: '#a5b4fc' }),
    text('h_name', '名前', 90, 240, 'Mio Aoyama', { size: 88, c: '#f9fafb' }),
    text('h_job', '肩書き', 90, 370, 'Web Designer ／ Front-end', { size: 30, c: '#d1d5db' }),
    rect('h_btn', '制作実績ボタン', 90, 470, 240, 64, { c: '#6366f1', rr: 32, g: 'g_hbtn' }),
    ctext('h_btn_t', '制作実績ボタンの文字', 210, 488, '制作実績を見る', { size: 22, c: '#ffffff', g: 'g_hbtn' }),
    // 制作実績
    text('w_title', '制作実績の見出し', 90, 880, 'Works', { size: 56, c: '#f9fafb' }),
    text('w_sub', '制作実績の説明', 90, 955, 'カードにマウスを乗せると少し持ち上がります', { size: 20, c: '#9ca3af' })
  ];
  const works = [['Cafe Lumo', '#f59e0b'], ['Moon Studio', '#8b5cf6'], ['Green Bag', '#10b981'], ['Wave Radio', '#0ea5e9'], ['Pop Quiz', '#ec4899'], ['Sky Travel', '#6366f1']];
  works.forEach((w, i) => {
    const x = 90 + (i % 3) * 370, y = 1040 + Math.floor(i / 3) * 330, g = 'gw' + i;
    s.push(
      rect('w' + i + '_bg', w[0] + 'のカード', x, y, 340, 290, { c: '#1f2937', rr: 24, g }),
      rect('w' + i + '_im', w[0] + 'の画像', x + 16, y + 16, 308, 190, { c: w[1], rr: 16, g }),
      circ('w' + i + '_c', w[0] + 'の丸', x + 250, y + 70, 36, { c: '#ffffff', opa: 30, g }),
      text('w' + i + '_t', w[0] + 'の題名', x + 24, y + 226, w[0], { size: 26, c: '#f9fafb', g }),
      text('w' + i + '_d', w[0] + 'の種類', x + 24, y + 258, 'Webサイト制作', { size: 15, c: '#9ca3af', g })
    );
  });
  s.push(text('sk_title', 'スキルの見出し', 90, 1790, 'Skills', { size: 56, c: '#f9fafb' }));
  [['デザイン', 0.92, '#818cf8'], ['HTML / CSS', 0.85, '#f472b6'], ['アニメーション', 0.78, '#34d399']].forEach((k, i) => {
    const y = 1900 + i * 90;
    s.push(
      text('k' + i + '_l', k[0] + 'のラベル', 90, y, k[0], { size: 22, c: '#e5e7eb' }),
      rect('k' + i + '_tr', k[0] + 'の台', 330, y + 6, 700, 18, { c: '#1f2937', rr: 9 }),
      rect('k' + i + '_f', k[0] + 'のバー', 330, y + 6, Math.round(700 * k[1]), 18, { c: k[2], rr: 9 })
    );
  });
  s.push(
    text('c_title', 'お問い合わせの見出し', 90, 2240, 'Contact', { size: 56, c: '#f9fafb' }),
    text('c_p', 'お問い合わせの説明', 90, 2315, 'お仕事のご相談はこちらからどうぞ', { size: 22, c: '#9ca3af' }),
    rect('c_btn', 'メールボタン', 90, 2380, 280, 72, { c: '#f43f5e', rr: 36, g: 'g_cbtn' }),
    ctext('c_btn_t', 'メールボタンの文字', 230, 2400, 'メッセージを送る', { size: 24, c: '#ffffff', g: 'g_cbtn' }),
    text('c_thx', 'お礼', 410, 2402, 'ありがとうございます！', { size: 26, c: '#34d399', opa: 0 })
  );
  const r = [
    rule('load', null, [
      act('slide_in', 'h_hi', { DX: -30, DY: 0 }, { d: 0.7 }),
      act('blur_in', 'h_name', {}, { d: 1.1, delay: 0.3 }),
      act('fade_in', 'h_job', {}, { d: 0.9, delay: 0.9 }),
      act('slide_in', G('g_hbtn'), { DX: 0, DY: 24 }, { d: 0.6, delay: 1.3 }),
      act('loop_float', 'h_c1', { DX: 0, DY: -20 }, { d: 4 }),
      act('loop_spin', 'h_sq', { DEG: 360 }, { d: 9 }),
      act('loop_swing', 'h_t1', { DEG: 14 }, { d: 2.4 }),
      act('loop_pulse', 'h_c2', { TO: 1.25 }, { d: 1.8 })
    ]),
    rule('hover', G('g_hbtn'), [act('scale', G('g_hbtn'), { TO: 1.08 }, { d: 0.25 }), act('glow', G('g_hbtn'), { TO: 16 }, { d: 0.25 })]),
    rule('click', G('g_hbtn'), [scrollTo('w_title')]),
    rule('click', 'n1', [scrollTo('w_title')]),
    rule('click', 'n2', [scrollTo('sk_title')]),
    rule('click', 'n3', [scrollTo('c_title')]),
    rule('inview', 'w_title', [
      act('slide_in', 'w_title', { DX: -40, DY: 0 }, { d: 0.7 }), act('fade_in', 'w_sub', {}, { d: 0.7, delay: 0.3 })
    ])
  ];
  works.forEach((w, i) => {
    r.push(rule('inview', 'w' + i + '_bg', [act('slide_in', G('gw' + i), { DX: 0, DY: 60 }, { d: 0.7, delay: (i % 3) * 0.15 })]));
    r.push(rule('hover', G('gw' + i), [act('scale', G('gw' + i), { TO: 1.05 }, { d: 0.25 }), act('brightness', 'w' + i + '_im', { TO: 1.18 }, { d: 0.25 })]));
  });
  r.push(
    rule('inview', 'sk_title', [
      act('slide_in', 'sk_title', { DX: -40, DY: 0 }, { d: 0.7 }),
      ...[0, 1, 2].map(i => act('slide_in', 'k' + i + '_f', { DX: -360, DY: 0 }, { d: 0.9, delay: 0.3 + i * 0.2, ease: EASE.out }))
    ]),
    rule('load', null, [act('loop_pulse', G('g_cbtn'), { TO: 1.05 }, { d: 1.6 })]),
    rule('click', G('g_cbtn'), [act('fade', 'c_thx', { TO: 1 }, { d: 0.5 })])
  );
  SAMPLES.push({
    id: 'portfolio-site', level: 3, title: '複数の動きを組み合わせたポートフォリオサイト',
    desc: 'ページ表示の演出、ずっと動く飾り、ナビのクリックでスクロール移動、画面に入ると現れる実績カード、スキルバー、お問い合わせボタンまで、1ページに全部入りの作品です。',
    learn: ['トリガー・出現・ずっと動く・ページ操作ブロックの総合利用', 'ナビをクリックして目的の場所までスクロール', 'ヘッダーを画面に固定してサイトらしくする'],
    project: project('ポートフォリオサイト', { h: 2560, bg: '#111827', shapes: s, rules: r })
  });
}

export { SAMPLES };
