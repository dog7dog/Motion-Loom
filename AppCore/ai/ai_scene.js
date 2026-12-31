// ══════════════════════════════════════════════════════════════
// AI: ai_scene.js — AIに「作品そのもの」を作ってもらう
//   AIは ```json で、図形・物理演算・素材・ブロックをまとめた「シーン仕様」を返す。
//   ここでは
//     1. その仕様の書き方（とブロック一覧）をシステムプロンプト用の文章にする
//     2. 返ってきた仕様を検証する（存在しないブロック・図形・素材は弾く）
//     3. 検証に通ったものだけを、1つのまとまりとして作品へ追加する
//   を行う。AIが書いたコードは1行も実行しない（データだけを受け取る）。
//   ブロックの一覧は MLC_*_BLOCKS の定義から毎回作るので、ブロックが増えても書き足し不要。
// ══════════════════════════════════════════════════════════════

const AI_SCENE_MARK = 'motionLoomScene';
const AI_SCENE_LIMITS = { shapes: 80, stacks: 40, stackLength: 40, coord: 20000, text: 200 };
const AI_SCENE_TYPES = ['rect', 'circle', 'triangle', 'polygon', 'line', 'text'];
const AI_ACTION_COMMON = [
  ['DURATION', 0, 60], ['DELAY', 0, 60], ['STAGGER', 0, 10], ['REPEAT', 0, 9999]
];
const AI_EASING_VALUES = () => (typeof MLC_EASING_OPTIONS !== 'undefined' ? MLC_EASING_OPTIONS.map(o => o[1]) : []);

// ── ブロック定義の読み取り ─────────────────────────────────────
// spec.parts から「入力できる項目」を取り出す。
//   ref  : 図形を指す項目（ref名か既存の図形idを入れる）
//   num  : 数値（min/max つき）　menu : 選択肢　text : 文字
function aiBlockFields(spec) {
  const out = [];
  (spec.parts || []).forEach(p => {
    if (!p || typeof p === 'string') return;
    if (p.el || p.physics || p.line) out.push({ name: p.el || p.physics || p.line, kind: 'ref', physics: !!p.physics, line: !!p.line });
    else if (p.num) out.push({ name: p.num, kind: 'num', def: p.def, min: p.min, max: p.max });
    else if (p.menu) {
      const options = p.options === 'WAM_MATERIAL_OPTIONS'
        ? Object.entries(wamMaterials).map(([k, m]) => [m.name, k]) : p.options;
      out.push({ name: p.menu, kind: 'menu', options: Array.isArray(options) ? options : [] });
    } else if (p.text) out.push({ name: p.text, kind: 'text', def: p.def || '' });
    else if (p.__checkbox) out.push({ name: p.__checkbox.checkbox, kind: 'bool', def: !!p.__checkbox.def });
  });
  return out;
}

// AIが使えるブロック: { type -> { role:'trigger'|'action'|'flow', spec, fields } }
function aiBlockCatalog() {
  const cat = {};
  const add = (reg, role) => {
    if (typeof reg === 'undefined') return;
    Object.entries(reg).forEach(([type, spec]) => {
      if (!spec || spec.modDefine || !Array.isArray(spec.parts)) return; // MODのブロックは対象外
      cat[type] = { role, spec, fields: aiBlockFields(spec) };
    });
  };
  add(typeof MLC_TRIGGER_BLOCKS !== 'undefined' ? MLC_TRIGGER_BLOCKS : undefined, 'trigger');
  add(typeof MLC_ACTION_BLOCKS !== 'undefined' ? MLC_ACTION_BLOCKS : undefined, 'action');
  add(typeof MLC_FLOW_BLOCKS !== 'undefined' ? MLC_FLOW_BLOCKS : undefined, 'flow');
  return cat;
}

// ── プロンプト用の説明文 ──────────────────────────────────────
function aiBlockCatalogText() {
  const cat = aiBlockCatalog();
  const line = (type, e) => {
    const label = e.spec.parts.map(p => {
      if (typeof p === 'string') return p;
      const f = p.el || p.physics || p.line || p.num || p.menu || p.text || (p.__checkbox && p.__checkbox.checkbox);
      return f ? '{' + f + '}' : '';
    }).join('').replace(/\s+/g, ' ').trim();
    const extra = e.fields.filter(f => f.kind === 'num' && f.def != null).map(f => f.name + '=' + f.def).join(' ');
    const menus = e.fields.filter(f => f.kind === 'menu' && f.options.length && f.options.length <= 8)
      .map(f => f.name + ':' + f.options.map(o => o[1] === ' ' ? 'space' : o[1]).join('|')).join(' ');
    return type.replace(/^mlc_/, 'mlc_') + ' … ' + label + (extra ? '  [' + extra + ']' : '') + (menus ? '  {' + menus + '}' : '');
  };
  const section = (title, role) => title + '\n' + Object.entries(cat).filter(([, e]) => e.role === role).map(([t, e]) => '  ' + line(t, e)).join('\n');
  const phys = Object.keys(typeof wamMaterials !== 'undefined' ? wamMaterials : {}).join(', ');
  return [
    section('### トリガー（スタックの先頭に1つだけ置く）', 'trigger'),
    section('### アクション（トリガーの下に並べる。どれも DURATION=秒 DELAY=秒 EASING STAGGER を持つ）', 'action'),
    section('### 時間・ページ・物理演算の命令（トリガーの下に並べる）', 'flow'),
    '素材(kind): ' + phys,
    'EASING の値: ' + AI_EASING_VALUES().join(', ')
  ].join('\n\n');
}

function aiSceneDocText() {
  const w = typeof docW !== 'undefined' ? docW : 800, h = typeof docH !== 'undefined' ? docH : 600;
  return `
## 作品をまるごと作る（シーン仕様）
「ボールが跳ねる」「クリックで箱が壊れる」など、図形・物理・動きを含む作品を頼まれたら、
Canvasコードではなく、次の形式の JSON を \`\`\`json フェンスで1つだけ返してください。
ユーザーが「適用」を押すと、図形・物理設定・素材・ブロックが作品へ追加されます（コードは実行されません）。
現在のページの大きさは ${w}×${h}px です。座標はこの範囲に収めてください（左上が原点、Yは下が正）。

{
  "${AI_SCENE_MARK}": 1,
  "shapes": [
    { "ref": "ball", "type": "circle", "name": "ボール", "cx": 400, "cy": 80, "rx": 30, "ry": 30,
      "color": "#e8505b", "physics": { "mode": "dynamic", "bounce": 80 }, "material": { "kind": "rubber" } },
    { "ref": "floor", "type": "rect", "name": "床", "x": 100, "y": 500, "w": 600, "h": 30,
      "color": "#555555", "physics": { "mode": "fixed" } }
  ],
  "groups": [ { "ref": "car", "name": "車", "members": ["body", "roof"] } ],
  "blocks": [
    { "type": "mlc_when_click", "fields": { "TRIGGER_EL": "ball" },
      "next": [ { "type": "mlc_physics_kick", "fields": { "TARGET_EL": "ball", "X": 0, "Y": -600 } } ] }
  ]
}

### shapes（最大${AI_SCENE_LIMITS.shapes}個）
- ref: この図形の呼び名（英数字と_、32文字まで、重複不可）。blocks や groups からはこれで指す
- type と座標:
  rect {x,y,w,h, rr(角丸)}  circle {cx,cy,rx,ry}  triangle {cx,cy,r}  polygon {cx,cy,r,sides(3〜12)}
  line {x1,y1,x2,y2}  text {x,y,w,h,text,fontSize}
- 共通: name, color(#rrggbb), strokeColor, sw(線の太さ), fill(true/false), opa(0〜100), rot(度)
- physics（rect/circle/triangle/polygon/line/text に付けられる）:
  mode: "dynamic"（落ちる・ぶつかる）か "fixed"（床・壁・足場）。付けない図形は物理演算に参加しない
  bounce / friction / density: 0〜100（%）  mass: 0=自動  durability: 耐久力（0=なし。壊れる物は 20〜200）
  breakSpeed: 自動で壊れる速度(px/秒)  rotate: false で回転しない
- material: { "kind": 素材名 }。見た目と反発・摩擦・強度の標準が決まる（physics を付けた rect/circle で見た目に出る）
- ページの四辺は壁と床として働くので、床がほしいだけなら床の図形は不要です

### groups
name（任意）はグループの表示名。members に ref を並べると1つの図形としてまとまります（物理演算では1つの物体）。blocks の物理系の項目では "grp:<groupのref>" で指せます。

### blocks（最大${AI_SCENE_LIMITS.stacks}スタック）
- 各スタックは「トリガー1つ」＋ next（アクションの配列、最大${AI_SCENE_LIMITS.stackLength}個）。
- fields には下の一覧の {名前} を使います。図形を指す項目には ref を入れます。数値は範囲内に。
- 物理系の項目（物理演算の命令・物理イベント）に指せるのは、physics を付けた図形か、そのグループだけです。
- 物理演算を使う作品は、最初の動き出しに特別なブロックは不要です（ページを開くと自動で動きます）。
- 迷ったら、使えるブロックを少なめにして、確実に動く最小の作品を返してください。

${aiBlockCatalogText()}

### 守ること
- 一覧にないブロック、存在しない ref、一覧にない素材は使わない（適用時にエラーになります）
- JSON は純粋な JSON（コメント・末尾カンマ・省略記号は不可）。文章の説明は JSON の外に短く書く
- 既存の図形を変更したいときは、この形式ではなく、選択図形の情報を元に api.setSelectedPatch を使うコードで返す
`;
}

// 現在の作品の要約（添付ボタンを押さなくても、AIが「今あるもの」を知れるように）
function aiLiveContextText() {
  try {
    const list = (Array.isArray(shapes) ? shapes : []);
    const counts = {};
    list.forEach(s => { counts[s.type] = (counts[s.type] || 0) + 1; });
    const phys = list.filter(s => s.physics && ['dynamic', 'fixed'].includes(s.physics.mode)).length;
    const rules = (typeof interactions !== 'undefined' && interactions) ? interactions.length : 0;
    return '\n## 現在の作品\n'
      + 'ページ ' + docW + '×' + docH + 'px / 図形 ' + list.length + '個'
      + (list.length ? '（' + Object.entries(counts).map(([k, v]) => k + ' ' + v).join(', ') + '）' : '')
      + ' / 物理演算あり ' + phys + '個 / 動きのルール ' + rules + '件\n';
  } catch (e) { return ''; }
}

// ══════════════════════════════════════════════════════════════
// 仕様の取り出しと検証
// ══════════════════════════════════════════════════════════════
// ```json ブロックのうち、シーン仕様のものを返す（違えば null）
function aiParseScene(code) {
  if (typeof code !== 'string' || code.indexOf(AI_SCENE_MARK) < 0) return null;
  try {
    const obj = JSON.parse(code);
    return obj && typeof obj === 'object' && obj[AI_SCENE_MARK] ? obj : null;
  } catch (e) {
    return { __parseError: e.message };
  }
}

const _aiIsObj = v => v && typeof v === 'object' && !Array.isArray(v);
const _aiNum = (v, lo, hi) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v))
  ? Math.min(hi, Math.max(lo, Number(v))) : null;

// 戻り値: { ok, errors[], warnings[], shapes[], groups[], stacks[], summary[] }
function aiValidateScene(spec) {
  const errors = [], warnings = [];
  const res = { ok: false, errors, warnings, shapes: [], groups: [], stacks: [], summary: [] };
  if (!_aiIsObj(spec)) { errors.push('シーン仕様が正しい形ではありません'); return res; }
  if (spec.__parseError) { errors.push('JSONとして読めません: ' + spec.__parseError); return res; }
  const C = AI_SCENE_LIMITS;
  const physicsOk = typeof wamMaterials !== 'undefined';
  const refs = new Map();       // ref -> shape エントリ
  const groupRefs = new Map();  // ref -> group エントリ

  // ── shapes ──
  const rawShapes = Array.isArray(spec.shapes) ? spec.shapes : [];
  if (rawShapes.length > C.shapes) errors.push('図形が多すぎます（最大' + C.shapes + '個）');
  rawShapes.slice(0, C.shapes).forEach((r, i) => {
    const tag = (i + 1) + '番目の図形';
    if (!_aiIsObj(r)) { errors.push(tag + 'が正しい形ではありません'); return; }
    const ref = String(r.ref == null ? '' : r.ref);
    if (!/^[A-Za-z0-9_]{1,32}$/.test(ref)) { errors.push(tag + 'の ref は英数字と_の32文字以内にしてください'); return; }
    if (refs.has(ref)) { errors.push('ref「' + ref + '」が重複しています'); return; }
    if (!AI_SCENE_TYPES.includes(r.type)) { errors.push(tag + '（' + ref + '）の type が使えません: ' + r.type); return; }
    const n = (key, def, lo, hi, req) => {
      const v = _aiNum(r[key], lo === undefined ? -C.coord : lo, hi === undefined ? C.coord : hi);
      if (v == null) { if (req) errors.push(tag + '（' + ref + '）の ' + key + ' が数値ではありません'); return def; }
      return v;
    };
    const s = { type: r.type, name: String(r.name || ref).slice(0, 60) };
    if (r.type === 'rect') Object.assign(s, { x: n('x', 0, undefined, undefined, 1), y: n('y', 0, undefined, undefined, 1), w: n('w', 100, 1, C.coord, 1), h: n('h', 100, 1, C.coord, 1), rr: n('rr', 0, 0, 2000) });
    if (r.type === 'circle') Object.assign(s, { cx: n('cx', 0, undefined, undefined, 1), cy: n('cy', 0, undefined, undefined, 1), rx: n('rx', 40, 1, C.coord, 1), ry: n('ry', n('rx', 40, 1, C.coord), 1, C.coord) });
    if (r.type === 'triangle') Object.assign(s, { cx: n('cx', 0, undefined, undefined, 1), cy: n('cy', 0, undefined, undefined, 1), r: n('r', 50, 1, C.coord, 1) });
    if (r.type === 'polygon') Object.assign(s, { cx: n('cx', 0, undefined, undefined, 1), cy: n('cy', 0, undefined, undefined, 1), r: n('r', 50, 1, C.coord, 1), sides: Math.round(n('sides', 6, 3, 12)) });
    if (r.type === 'line') Object.assign(s, { x1: n('x1', 0, undefined, undefined, 1), y1: n('y1', 0, undefined, undefined, 1), x2: n('x2', 100, undefined, undefined, 1), y2: n('y2', 0, undefined, undefined, 1) });
    if (r.type === 'text') Object.assign(s, { x: n('x', 0, undefined, undefined, 1), y: n('y', 0, undefined, undefined, 1), w: n('w', 200, 1, C.coord), h: n('h', 60, 1, C.coord),
      text: String(r.text == null ? '' : r.text).slice(0, C.text), fontSize: Math.round(n('fontSize', 32, 4, 400)) });
    // 共通
    const colorOf = (key, def) => {
      if (r[key] == null) return def;
      if (/^#[0-9a-f]{3,8}$/i.test(String(r[key]))) return String(r[key]);
      warnings.push(tag + '（' + ref + '）の ' + key + ' は #rrggbb の形にしてください（既定の色にしました）');
      return def;
    };
    if (r.color != null) s.color = colorOf('color'); else s.color = undefined;
    if (r.strokeColor != null) s.strokeColor = colorOf('strokeColor');
    if (r.sw != null) s.sw = n('sw', 2, 0, 100);
    if (r.opa != null) s.opa = n('opa', 100, 0, 100);
    if (r.rot != null) s.rot = n('rot', 0, -3600, 3600);
    if (r.fill != null) s.fill = !!r.fill;
    // 物理
    if (r.physics != null) {
      if (!_aiIsObj(r.physics) || !['dynamic', 'fixed'].includes(r.physics.mode)) errors.push(tag + '（' + ref + '）の physics.mode は "dynamic" か "fixed" にしてください');
      else if (!physicsOk) errors.push('物理演算の機能を読み込めていません');
      else {
        const p = { mode: r.physics.mode }, q = r.physics;
        ['bounce', 'friction', 'density'].forEach(k => { const v = _aiNum(q[k], 0, 100); if (v != null) p[k] = v / 100; });
        const mass = _aiNum(q.mass, 0, 10000); if (mass != null) p.mass = mass;
        const dur = _aiNum(q.durability, 0, 10000); if (dur) p.durability = dur;
        const bs = _aiNum(q.breakSpeed, 0, 5000); if (bs != null) p.breakSpeed = bs;
        if (q.rotate === false) p.rotate = false;
        s.physics = p;
      }
    }
    if (r.material != null) {
      const kind = _aiIsObj(r.material) ? r.material.kind : null;
      if (kind === 'plain') { /* 既定 */ }
      else if (typeof wamMaterials === 'undefined' || !Object.hasOwn(wamMaterials, kind)) errors.push(tag + '（' + ref + '）の素材「' + kind + '」は使えません');
      else {
        s.material = { kind, seed: Math.floor(Math.random() * 4294967295) };
        const sc = _aiNum(r.material.scale, 0.1, 10); if (sc) s.material.scale = sc;
        if (/^#[0-9a-f]{6}$/i.test(String(r.material.color || ''))) s.material.color = r.material.color.toLowerCase();
        if (['rect', 'circle'].includes(r.type)) s.fill = true;
      }
    }
    // 範囲外の目安
    try {
      const b = getBounds(s);
      if (b && Number.isFinite(b.x) && (b.x + b.w < 0 || b.y + b.h < 0 || b.x > docW || b.y > docH)) warnings.push(tag + '（' + ref + '）がページの外にあります');
    } catch (e) { /* 目安なので無視 */ }
    const entry = { ref, shape: s, physics: !!s.physics };
    refs.set(ref, entry);
    res.shapes.push(entry);
  });

  // ── groups ──
  (Array.isArray(spec.groups) ? spec.groups : []).forEach((g, i) => {
    const tag = (i + 1) + '番目のグループ';
    if (!_aiIsObj(g) || !/^[A-Za-z0-9_]{1,32}$/.test(String(g.ref))) { errors.push(tag + 'の ref が正しくありません'); return; }
    if (groupRefs.has(g.ref) || refs.has(g.ref)) { errors.push('ref「' + g.ref + '」が重複しています'); return; }
    const members = Array.isArray(g.members) ? g.members.map(String) : [];
    const bad = members.filter(m => !refs.has(m));
    if (members.length < 2) errors.push(tag + '（' + g.ref + '）にはメンバーが2つ以上必要です');
    else if (bad.length) errors.push(tag + '（' + g.ref + '）に、存在しない図形があります: ' + bad.join(', '));
    else if (members.some(m => res.groups.some(x => x.members.includes(m)))) errors.push(tag + '（' + g.ref + '）のメンバーが別のグループにも入っています');
    else {
      const entry = { ref: g.ref, members, name: typeof g.name === 'string' ? g.name.trim().slice(0, 40) : '' };
      groupRefs.set(g.ref, entry);
      res.groups.push(entry);
    }
  });

  // ── blocks ──
  const cat = aiBlockCatalog();
  const existing = typeof shapes !== 'undefined' ? shapes : [];
  const existingIds = new Set(existing.map(s => s.id));
  const physicsRefOk = ref => {
    if (groupRefs.has(ref)) return groupRefs.get(ref).members.some(m => refs.get(m).physics);
    return refs.has(ref) ? refs.get(ref).physics : null; // null=新規の図形ではない
  };
  const checkBlock = (b, where, role) => {
    if (!_aiIsObj(b)) { errors.push(where + 'が正しい形ではありません'); return null; }
    const e = cat[b.type];
    if (!e) { errors.push(where + 'のブロック「' + b.type + '」は存在しません'); return null; }
    if (role === 'trigger' && e.role !== 'trigger') { errors.push(where + '：先頭にはトリガーを置いてください（' + b.type + '）'); return null; }
    if (role === 'next' && e.role === 'trigger') { errors.push(where + '：トリガーは先頭にしか置けません（' + b.type + '）'); return null; }
    const input = _aiIsObj(b.fields) ? b.fields : {};
    const byName = Object.fromEntries(e.fields.map(f => [f.name, f]));
    const extra = e.role === 'action' ? Object.fromEntries(AI_ACTION_COMMON.map(([k, lo, hi]) => [k, { name: k, kind: 'num', min: lo, max: hi }])) : {};
    if (e.role === 'action') extra.EASING = { name: 'EASING', kind: 'menu', options: AI_EASING_VALUES().map(v => [v, v]) };
    const fields = {};
    Object.keys(input).forEach(k => {
      const f = byName[k] || extra[k];
      if (!f) { warnings.push(where + '（' + b.type + '）に項目「' + k + '」はありません（無視します）'); return; }
      const v = input[k];
      if (f.kind === 'ref') {
        const ref = String(v == null ? '' : v);
        const isGrp = ref.startsWith('grp:');
        const key = isGrp ? ref.slice(4) : ref;
        if (groupRefs.has(key)) {
          if (!f.physics) errors.push(where + '（' + b.type + '）の ' + k + ' にグループは指定できません');
          else if (!physicsRefOk(key)) errors.push(where + '：グループ「' + key + '」のメンバーに physics がありません');
          else fields[k] = { group: key };
        } else if (refs.has(key)) {
          if (f.physics && !refs.get(key).physics) errors.push(where + '（' + b.type + '）の ' + k + ' の「' + key + '」に physics がありません（物理系の項目には physics を付けた図形だけ指せます）');
          else fields[k] = { ref: key };
        } else if (existingIds.has(ref)) {
          const ex = existing.find(s => s.id === ref);
          if (f.physics && !(ex.physics && ['dynamic', 'fixed'].includes(ex.physics.mode))) errors.push(where + '：既存の図形「' + ref + '」には物理演算が設定されていません');
          else fields[k] = { id: ref };
        } else errors.push(where + '（' + b.type + '）の ' + k + ' が指す図形「' + ref + '」はありません');
      } else if (f.kind === 'num') {
        const x = _aiNum(v, f.min == null ? -1e9 : f.min, f.max == null ? 1e9 : f.max);
        if (x == null) errors.push(where + '（' + b.type + '）の ' + k + ' は数値にしてください');
        else {
          if (Number(v) !== x) warnings.push(where + '（' + b.type + '）の ' + k + ' を範囲内（' + x + '）に直しました');
          fields[k] = x;
        }
      } else if (f.kind === 'menu') {
        const hit = f.options.find(o => String(o[1]) === String(v) || (v === 'space' && o[1] === ' '));
        if (!hit) errors.push(where + '（' + b.type + '）の ' + k + ' に使えない値です: ' + v);
        else fields[k] = hit[1];
      } else if (f.kind === 'text') {
        const t = String(v == null ? '' : v).slice(0, 300);
        if (b.type === 'mlc_open_url' && !/^https?:\/\//i.test(t)) errors.push(where + '：リンクは http(s):// で始めてください');
        else fields[k] = t;
      } else if (f.kind === 'bool') fields[k] = v ? 'TRUE' : 'FALSE';
    });
    // 必須: 図形を指す項目
    e.fields.filter(f => f.kind === 'ref' && !f.line).forEach(f => {
      if (!(f.name in fields) && !(f.name in input)) errors.push(where + '（' + b.type + '）に ' + f.name + '（対象の図形）がありません');
    });
    return { type: b.type, fields, role: e.role };
  };

  const rawStacks = Array.isArray(spec.blocks) ? spec.blocks : [];
  if (rawStacks.length > C.stacks) errors.push('ブロックのスタックが多すぎます（最大' + C.stacks + '）');
  rawStacks.slice(0, C.stacks).forEach((st, i) => {
    const where = (i + 1) + '番目のスタック';
    const top = checkBlock(st, where, 'trigger');
    if (!top) return;
    const nexts = Array.isArray(st.next) ? st.next : [];
    if (nexts.length > C.stackLength) { errors.push(where + 'が長すぎます（最大' + C.stackLength + '個）'); return; }
    const chain = nexts.map((b, j) => checkBlock(b, where + 'の' + (j + 1) + '個目', 'next'));
    if (chain.some(x => !x)) return;
    res.stacks.push({ top, chain });
  });
  if (!res.shapes.length && !res.stacks.length) errors.push('追加するものがありません（shapes も blocks も空です）');

  const phys = res.shapes.filter(s => s.physics).length;
  res.summary.push('図形 ' + res.shapes.length + '個' + (phys ? '（物理演算あり ' + phys + '個）' : ''));
  if (res.groups.length) res.summary.push('グループ ' + res.groups.length + '個');
  if (res.stacks.length) res.summary.push('動き（ブロック） ' + res.stacks.length + 'スタック / ' + res.stacks.reduce((n, s) => n + 1 + s.chain.length, 0) + 'ブロック');
  res.ok = errors.length === 0;
  return res;
}

// ══════════════════════════════════════════════════════════════
// 適用
// ══════════════════════════════════════════════════════════════
function _aiBlockState(entry, map, x, y) {
  const fieldsOf = f => {
    const out = {};
    Object.entries(f).forEach(([k, v]) => {
      out[k] = (v && typeof v === 'object')
        ? (v.ref ? map.shapeIds.get(v.ref) : v.group ? 'grp:' + map.groupIds.get(v.group) : v.id)
        : v;
    });
    return out;
  };
  const mk = b => ({ type: b.type, fields: fieldsOf(b.fields) });
  const top = { ...mk(entry.top), x, y };
  let cur = top;
  entry.chain.forEach(b => { const n = mk(b); cur.next = { block: n }; cur = n; });
  return top;
}

// 直近の適用の取り消し用に記録しておく
let _aiLastSceneRecord = null;

// 検証済み res を作品へ追加する。戻り値: { shapeIds[], stacks, record }
function aiApplyScene(res) {
  if (!res || !res.ok) throw new Error('検証に通っていない仕様は適用できません');
  const map = { shapeIds: new Map(), groupIds: new Map() };
  const stamp = Date.now().toString(36);
  const record = { shapeIds: [], prevBlockly: null, hadBlocks: res.stacks.length > 0 };
  const run = () => {
    if (typeof ensureShapeIds === 'function') ensureShapeIds();
    const layerId = getDrawableActiveLayerId();
    res.shapes.forEach(e => {
      const id = 'ai_' + stamp + '_' + e.ref;
      map.shapeIds.set(e.ref, id);
      const s = Object.assign({
        id, color, strokeColor, sw, opa, dash, fill: e.shape.type === 'line' ? false : true,
        keyframes: [], hidden: false, rot: 0, scaleX: 1, scaleY: 1, layerId
      }, JSON.parse(JSON.stringify(e.shape, (k, v) => (v === undefined ? undefined : v))));
      if (e.shape.type === 'text') s.fontFamily = typeof textFontFamily !== 'undefined' ? textFontFamily : 'sans-serif';
      shapes.push(s);
      record.shapeIds.push(id);
    });
    res.groups.forEach(g => {
      const gid = 'ai_g_' + stamp + '_' + g.ref;
      map.groupIds.set(g.ref, gid);
      g.members.forEach(m => { const sh = shapes.find(s => s.id === map.shapeIds.get(m)); sh.groupId = gid; if (g.name) sh.groupName = g.name; });
    });
    if (res.stacks.length) {
      record.prevBlockly = typeof serializeBlocklyState === 'function' ? serializeBlocklyState() : null;
      const base = record.prevBlockly ? JSON.parse(JSON.stringify(record.prevBlockly)) : {};
      base.blocks = base.blocks || { languageVersion: 0, blocks: [] };
      base.blocks.blocks = base.blocks.blocks || [];
      const startY = base.blocks.blocks.reduce((m, b) => Math.max(m, (b.y || 0) + 160), 20);
      res.stacks.forEach((st, i) => base.blocks.blocks.push(_aiBlockState(st, map, 20, startY + i * 220)));
      restoreBlocklyState(base);
    }
  };
  const api = window.AnimationApp;
  if (api && api.scene && api.scene.transaction) api.scene.transaction(run, 'AIが作品を追加'); else { saveState(); run(); syncAll(); }
  if (res.stacks.length) {
    const regen = () => { try { regenerateInteractionsFromBlockly(); } catch (e) { console.warn(e); } };
    if (typeof ensureBlocklyForCodegen === 'function') ensureBlocklyForCodegen().then(regen); else regen();
  }
  _aiLastSceneRecord = record;
  return { shapeIds: record.shapeIds, stacks: res.stacks.length, record };
}

// ブロックも含めて、適用前の状態に戻す（⌘Zは図形だけ戻すため）
function aiUndoScene(record) {
  record = record || _aiLastSceneRecord;
  if (!record) return false;
  const api = window.AnimationApp;
  const run = () => {
    for (let i = shapes.length - 1; i >= 0; i--) if (record.shapeIds.includes(shapes[i].id)) shapes.splice(i, 1);
    if (record.hadBlocks) restoreBlocklyState(record.prevBlockly || { blocks: { languageVersion: 0, blocks: [] } }, { clearWhenEmpty: true });
    selected = null; multiSelected = [];
  };
  if (api && api.scene && api.scene.transaction) api.scene.transaction(run, 'AIの追加を取り消し'); else { saveState(); run(); syncAll(); }
  if (record.hadBlocks) {
    const regen = () => { try { regenerateInteractionsFromBlockly(); } catch (e) { console.warn(e); } };
    if (typeof ensureBlocklyForCodegen === 'function') ensureBlocklyForCodegen().then(regen); else regen();
  }
  if (record === _aiLastSceneRecord) _aiLastSceneRecord = null;
  return true;
}

// 確認ダイアログつきの適用（パネルのボタンから呼ぶ）
async function aiApplySceneInteractive(spec) {
  const res = aiValidateScene(spec);
  if (!res.ok) {
    toast('ti-alert-triangle', 'シーン仕様にエラーがあります（' + res.errors.length + '件）', 'warn');
    return { ok: false, res };
  }
  const msg = res.summary.join('\n') + (res.warnings.length ? '\n\n注意:\n・' + res.warnings.slice(0, 6).join('\n・') : '')
    + '\n\n追加後は、元に戻すボタンで図形とブロックをまとめて取り消せます。追加しますか？';
  const go = await mlcConfirm({ title: 'AIが作った作品を追加', message: msg, okLabel: '追加する', cancelLabel: 'やめる' });
  if (!go) return { ok: false, res, cancelled: true };
  try { if (typeof mpDoAutosave === 'function') mpDoAutosave(); } catch (e) { /* 控えが取れなくても続ける */ }
  const out = aiApplyScene(res);
  toast('ti-sparkles', 'AIの作品を追加しました（' + res.summary[0] + '）');
  setStatus('AIの作品を追加: ' + res.summary.join(' / '));
  return { ok: true, res, out };
}

window.aiParseScene = aiParseScene;
window.aiValidateScene = aiValidateScene;
window.aiApplyScene = aiApplyScene;
window.aiUndoScene = aiUndoScene;
window.aiApplySceneInteractive = aiApplySceneInteractive;
window.aiBlockCatalogText = aiBlockCatalogText;
