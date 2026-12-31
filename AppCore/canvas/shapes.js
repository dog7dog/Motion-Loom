// ── テキスト（Google Fonts）─────────────────────────────────────
const GOOGLE_FONTS = [
  'Noto Sans JP', 'Noto Serif JP', 'M PLUS Rounded 1c', 'Kosugi Maru', 'Shippori Mincho',
  'Roboto', 'Poppins', 'Playfair Display', 'Pacifico', 'Bebas Neue'
];

const _loadedGoogleFonts = new Set();

// 指定フォントの Google Fonts CSS をまだ読み込んでいなければ<link>を追加し、
// 読み込み完了後に再描画する（初回描画時はフォールバックフォントで表示され、
// 読み込み完了後に正しいフォントへ切り替わる）
function ensureGoogleFont(family) {
  if (!family || !GOOGLE_FONTS.includes(family) || _loadedGoogleFonts.has(family)) return;
  _loadedGoogleFonts.add(family);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=' +
    encodeURIComponent(family).replace(/%20/g, '+') + ':wght@400;700&display=swap';
  link.onload = () => {
    if (document.fonts && document.fonts.load) {
      document.fonts.load('16px "' + family + '"').then(() => redraw()).catch(() => redraw());
    } else {
      redraw();
    }
  };
  document.head.appendChild(link);
}

// テキストを指定幅で折り返し、行の配列を返す。
// 改行(\n)は段落区切りとして尊重し、各段落内はスペース区切りの単語で
// 折り返す。日本語のようにスペースが無い文字列は1文字単位で折り返す。
function wrapTextLines(text, fontFamily, fontSize, maxWidth) {
  const w = Math.max(10, maxWidth);
  ctx.save();
  ctx.font = fontSize + 'px ' + (fontFamily || 'sans-serif');

  const breakToken = tok => {
    const out = [];
    let cur = tok;
    while (ctx.measureText(cur).width > w && cur.length > 1) {
      let lo = 1;
      while (lo < cur.length && ctx.measureText(cur.slice(0, lo + 1)).width <= w) lo++;
      out.push(cur.slice(0, lo));
      cur = cur.slice(lo);
    }
    if (cur) out.push(cur);
    return out;
  };

  const lines = [];
  (text || '').split('\n').forEach(paragraph => {
    if (paragraph === '') { lines.push(''); return; }
    const tokens = paragraph.split(/(\s+)/).filter(t => t.length);
    let cur = '';
    tokens.forEach(tok => {
      const test = cur + tok;
      if (cur && ctx.measureText(test).width > w) {
        lines.push(cur);
        cur = '';
        if (ctx.measureText(tok).width > w) {
          const pieces = breakToken(tok);
          cur = pieces.pop() || '';
          lines.push(...pieces);
        } else {
          cur = tok.replace(/^\s+/, '');
        }
      } else {
        cur = test;
      }
    });
    if (cur) lines.push(cur);
  });

  ctx.restore();
  return lines.length ? lines : [''];
}

// ── レイヤー判定 ─────────────────────────────────────────────
// 塗りと枠線を別々の色にできる図形
const STROKE_COLOR_TYPES = ['rect', 'circle', 'triangle', 'polygon'];

// 図形の枠線の色。strokeColor を持たない図形（枠線の色を分ける前に作った図形）や、
// 線・ペンのように塗りが無い図形は、これまでどおり color で描く。
// （MODの図形などに strokeColor が紛れ込んでも、線の色が変わらないようにしている）
function shapeStrokeColor(s) {
  if (!s) return '#fff';
  if (s.strokeColor && STROKE_COLOR_TYPES.includes(s.type)) return s.strokeColor;
  return s.color || '#fff';
}

function _is2d(s) { return !s.engine || s.engine === 'canvas2d'; }

function _notifyLayerState(layerId, type, value) {
  (window.AnimationApp?._threeRenderers || []).forEach(r => {
    if (type === 'visible') r.onLayerVisibility?.(layerId, value);
    if (type === 'locked')  r.onLayerLock?.(layerId, value);
  });
}

function _notifyObjectHidden(obj, hidden) {
  (window.AnimationApp?._threeRenderers || []).forEach(r => {
    r.onObjectHidden?.(obj.id, hidden, obj);
  });
}

function layerIsVisible(layer) {
  if (!layer || !layer.visible) return false;
  if (layer.parentId) {
    const parent = layers.find(l => l.id === layer.parentId);
    if (parent && !parent.visible) return false;
  }
  return true;
}

function canEditShape(shape) {
  const layer = layers.find(l => l.id === (shape.layerId || 'layer-1'));
  if (!layer) return true;
  if (!layer.visible || layer.locked) return false;
  if (layer.parentId) {
    const parent = layers.find(l => l.id === layer.parentId);
    if (parent && (!parent.visible || parent.locked)) return false;
  }
  return true;
}

// ── 図形ヘルパー ─────────────────────────────────────────────
function polyPts(cx, cy, r, n, a0) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + i * 2 * Math.PI / n;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

function getCenter(s) {
  switch (s.type) {
    case 'rect':
    case 'text':
    case 'image':
      return { x: s.x + s.w / 2, y: s.y + s.h / 2 };

    case 'webgl-image':
      return { x: s.x + s.w / 2, y: s.y + s.h / 2 };

    case 'circle':
      return { x: s.cx, y: s.cy };

    case 'triangle':
    case 'polygon':
      return { x: s.cx, y: s.cy };

    case 'line':
      return {
        x: (s.x1 + s.x2) / 2,
        y: (s.y1 + s.y2) / 2
      };

    case 'pen':
    case 'brush': {
      const b = getBounds(s);
      return {
        x: b.x + b.w / 2,
        y: b.y + b.h / 2
      };
    }

    default: {
      const renderer =
        window.AnimationApp?.customRenderers?.[s.type];

      if (renderer && renderer.getCenter) {
        return renderer.getCenter(s);
      }

      const b = getBounds(s);

      return {
        x: b.x + b.w / 2,
        y: b.y + b.h / 2
      };
    }
  }
}

function getBounds(s) {
  switch (s.type) {
    case 'rect':
    case 'text':
    case 'image':
      return { x: s.x, y: s.y, w: s.w, h: s.h };
    case 'webgl-image':
      return { x: s.x, y: s.y, w: s.w, h: s.h };
    case 'circle':
      return { x: s.cx - s.rx, y: s.cy - s.ry, w: s.rx * 2, h: s.ry * 2 };
    case 'triangle':
    case 'polygon': {
      const n = s.type === 'triangle' ? 3 : (s.sides || 6);
      const sx = s.scaleX || 1, sy2 = s.scaleY || 1;
      const a0 = s.type === 'triangle'
        ? ((s.rot || 0) - 90) * Math.PI / 180
        : (s.rot || 0) * Math.PI / 180;
      const xs = [], ys = [];
      for (let i = 0; i < n; i++) {
        const a = a0 + i * 2 * Math.PI / n;
        xs.push(s.cx + s.r * Math.cos(a) * sx);
        ys.push(s.cy + s.r * Math.sin(a) * sy2);
      }
      const x = Math.min(...xs), y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    case 'line': {
      const x = Math.min(s.x1, s.x2) - 4, y = Math.min(s.y1, s.y2) - 4;
      return { x, y, w: Math.abs(s.x2 - s.x1) + 8, h: Math.abs(s.y2 - s.y1) + 8 };
    }
    case 'pen': {
      if (!s.pts || !s.pts.length) return { x: 0, y: 0, w: 0, h: 0 };
      const xs = s.pts.map(p => p.x), ys = s.pts.map(p => p.y);
      const pad = (s.sw || 2) / 2;
      const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
      return { x, y, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
    }
    case 'brush': {
      if (s.pts && s.pts.length) {
        const xs = s.pts.map(p => p.x), ys = s.pts.map(p => p.y);
        const pad = (s.sw || 16) / 2;
        const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
        return {
          x,
          y,
          w: Math.max(...xs) - Math.min(...xs) + pad * 2,
          h: Math.max(...ys) - Math.min(...ys) + pad * 2
        };
      }

      if (s.snap) return {
        x: 0,
        y: 0,
        w: s.snap.width,
        h: s.snap.height
      };

      return {
        x: 0,
        y: 0,
        w: cv.width,
        h: cv.height
      };
    }

    case 'mod-brush': {
      if (!s.pts || !s.pts.length) return { x: 0, y: 0, w: 0, h: 0 };

      const xs = s.pts.map(p => p.x);
      const ys = s.pts.map(p => p.y);
      const pad = (s.sw || 16) * 3;

      const x = Math.min(...xs) - pad;
      const y = Math.min(...ys) - pad;

      return {
        x,
        y,
        w: Math.max(...xs) - Math.min(...xs) + pad * 2,
        h: Math.max(...ys) - Math.min(...ys) + pad * 2
      };
    }

    default: {
      const renderer = window.AnimationApp?.customRenderers?.[s.type];

      if (renderer && renderer.getBounds) {
        return renderer.getBounds(s);
      }

      return { x: 0, y: 0, w: 0, h: 0 };
    }
  }
}


// クリックの当たり判定。図形の実際の形に合わせる（以前は全図形を囲む四角形＋6pxだったため、
// 円や三角形の角の外側・回転した図形の外側でも選ばれてしまっていた）。
const HIT_PAD = 4; // 触りやすさのための余白(px)
function _distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function _pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > py) !== (b.y > py) && px < (b.x - a.x) * (py - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function hitTest(s, x, y) {
  const rad = (s.rot || 0) * Math.PI / 180;
  // 図形の中心を原点にして、回転を打ち消した位置
  const local = (cx, cy) => {
    const c = Math.cos(-rad), sn = Math.sin(-rad), dx = x - cx, dy = y - cy;
    return { x: dx * c - dy * sn, y: dx * sn + dy * c };
  };
  switch (s.type) {
    case 'rect':
    case 'text':
    case 'image': {
      const p = local(s.x + s.w / 2, s.y + s.h / 2);
      return Math.abs(p.x) <= s.w / 2 + HIT_PAD && Math.abs(p.y) <= s.h / 2 + HIT_PAD;
    }
    case 'circle': {
      const p = local(s.cx, s.cy), rx = s.rx + HIT_PAD, ry = s.ry + HIT_PAD;
      return (p.x * p.x) / (rx * rx) + (p.y * p.y) / (ry * ry) <= 1;
    }
    case 'triangle':
    case 'polygon': {
      const n = s.type === 'triangle' ? 3 : (s.sides || 6);
      const sx = s.scaleX || 1, sy = s.scaleY || 1;
      const a0 = s.type === 'triangle' ? ((s.rot || 0) - 90) * Math.PI / 180 : rad;
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = a0 + i * 2 * Math.PI / n;
        pts.push({ x: s.cx + s.r * Math.cos(a) * sx, y: s.cy + s.r * Math.sin(a) * sy });
      }
      if (_pointInPolygon(x, y, pts)) return true;
      return pts.some((p, i) => _distToSegment(x, y, p.x, p.y, pts[(i + 1) % n].x, pts[(i + 1) % n].y) <= HIT_PAD);
    }
    case 'line':
      return _distToSegment(x, y, s.x1, s.y1, s.x2, s.y2) <= Math.max(6, (s.sw || 2) / 2 + HIT_PAD);
    default: {
      const b = getBounds(s);
      return x >= b.x - HIT_PAD && x <= b.x + b.w + HIT_PAD && y >= b.y - HIT_PAD && y <= b.y + b.h + HIT_PAD;
    }
  }
}

function normalizeRect(x1, y1, x2, y2) {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1)
  };
}

function rectsOverlap(a, b) {
  return (
    a.x <= b.x + b.w &&
    a.x + a.w >= b.x &&
    a.y <= b.y + b.h &&
    a.y + a.h >= b.y
  );
}

function pointInRect(p, r) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function shapeIntersectsRect(s, r) {
  const b = getBounds(s);
  if (!b || b.w <= 0 || b.h <= 0) return false;
  const padded = { x: b.x - 3, y: b.y - 3, w: b.w + 6, h: b.h + 6 };
  return rectsOverlap(r, padded) || pointInRect(getCenter(s), r);
}

function finishMarqueeSelection(x, y) {
  if (!marqueeRect) return;

  marqueeRect.x2 = x;
  marqueeRect.y2 = y;
  const r = normalizeRect(marqueeRect.x1, marqueeRect.y1, marqueeRect.x2, marqueeRect.y2);
  const isClick = Math.hypot(marqueeRect.x2 - marqueeRect.x1, marqueeRect.y2 - marqueeRect.y1) < 5;

  if (isClick) {
    if (!marqueeAppend) {
      selected = null;
      multiSelected = [];
      syncProps();
      syncLayers();
    }

    marqueeSelecting = false;
    marqueeRect = null;
    marqueeAppend = false;
    redraw();
    return;
  }

  ensureShapeIds();
  const hits = shapes.filter(s => !s.hidden && shapeIntersectsRect(s, r));

  if (marqueeAppend) {
    const ids = new Set(multiSelected || []);
    hits.forEach(s => ids.add(s.id));
    multiSelected = [...ids];
  } else {
    multiSelected = hits.map(s => s.id);
  }

  if (hits.length > 0) {
    selected = hits[hits.length - 1];
    setStatus(`${multiSelected.length}個を選択`);
  } else if (!marqueeAppend) {
    selected = null;
    setStatus('範囲内に図形がありません');
  }

  marqueeSelecting = false;
  marqueeRect = null;
  marqueeAppend = false;
  syncProps();
  syncLayers();
  redraw();
}

function getGroupMembers(groupId, includeHidden = false, shapesRef = shapes) {
  if (!groupId) return [];
  return shapesRef.filter(s => s.groupId === groupId && (includeHidden || !s.hidden));
}

function getGroupBounds(groupId) {
  const members = getGroupMembers(groupId);
  if (!members.length) return null;

  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;

  members.forEach(s => {
    const b = getBounds(s);
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  });

  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

// ── 図形移動 ─────────────────────────────────────────────────
function moveShape(s, dx, dy) {
  if (s.type === 'rect' || s.type === 'text' || s.type === 'image') {
    s.x += dx;
    s.y += dy;

  } else if (['circle', 'triangle', 'polygon'].includes(s.type)) {
    s.cx += dx;
    s.cy += dy;

  } else if (s.type === 'line') {
    s.x1 += dx;
    s.y1 += dy;
    s.x2 += dx;
    s.y2 += dy;

  } else if (s.type === 'brush') {
    if (s.pts) {
      s.pts = s.pts.map(p => ({ x: p.x + dx, y: p.y + dy }));
    }

    if (s.snap) {
      const moved = document.createElement('canvas');
      moved.width = s.snap.width;
      moved.height = s.snap.height;

      const mctx = moved.getContext('2d');
      mctx.drawImage(s.snap, dx, dy);

      s.snap = moved;
    }
  } else if (s.type === 'pen' || s.type === 'mod-brush') {
    s.pts = s.pts.map(p => ({ x: p.x + dx, y: p.y + dy }));

  } else {
    const renderer = window.AnimationApp?.customRenderers?.[s.type];
    if (renderer && renderer.move) {
      renderer.move(s, dx, dy);
    }
  }

  if (s.animPath) {
    s.animPath = s.animPath.map(p => ({ x: p.x + dx, y: p.y + dy }));
  }
}
// ── リサイズ ─────────────────────────────────────────────────
function applyResize(s, handle, start, dx, dy) {
  const b = start;
  let nx = b.x, ny = b.y, nw = b.w, nh = b.h;
  if (handle.includes('w')) { nx = b.x + dx; nw = b.w - dx; }
  if (handle.includes('e')) { nw = b.w + dx; }
  if (handle.includes('n')) { ny = b.y + dy; nh = b.h - dy; }
  if (handle.includes('s')) { nh = b.h + dy; }
  if (nw < 10) { nw = 10; if (handle.includes('w')) nx = b.x + b.w - 10; }
  if (nh < 10) { nh = 10; if (handle.includes('n')) ny = b.y + b.h - 10; }

  const snap = start.shape;
  if (
    freeTransforming &&
    (s.type === 'pen' || s.type === 'brush' || s.type === 'mod-brush')
  ) {
    applyFreeTransformPts(s, resizeHandle, start, nx, ny, nw, nh);

    if (s.type === 'brush') {
      rebuildBrushSnap(s);
    }

    return;
  }
  if (s.type === 'rect' || s.type === 'text' || s.type === 'image') {
    s.x = nx; s.y = ny; s.w = nw; s.h = nh;
  } else if (s.type === 'circle') {
    s.cx = nx + nw / 2; s.cy = ny + nh / 2; s.rx = nw / 2; s.ry = nh / 2;
  } else if (['triangle', 'polygon'].includes(s.type)) {
    s.cx = snap.cx + (nx + nw / 2) - start.bcx;
    s.cy = snap.cy + (ny + nh / 2) - start.bcy;
    const bW = start.w / (snap.scaleX || 1);
    const bH = start.h / (snap.scaleY || 1);
    s.scaleX = bW > 0 ? nw / bW : 1;
    s.scaleY = bH > 0 ? nh / bH : 1;
  } else if (s.type === 'line') {
    if (handle === 'se' || handle === 'e' || handle === 's') { s.x2 = snap.x2 + dx; s.y2 = snap.y2 + dy; }
    else if (handle === 'nw' || handle === 'w' || handle === 'n') { s.x1 = snap.x1 + dx; s.y1 = snap.y1 + dy; }
    else if (handle === 'ne') { s.x2 = snap.x2 + dx; s.y1 = snap.y1 + dy; }
    else if (handle === 'sw') { s.x1 = snap.x1 + dx; s.y2 = snap.y2 + dy; }

  } else if (s.type === 'pen' || s.type === 'brush' || s.type === 'mod-brush') {
    if (!s.pts || !s.pts.length) return;

    const basePts = start.shape.pts || [];

    const baseX = start.x;
    const baseY = start.y;
    const baseW = Math.max(1, start.w);
    const baseH = Math.max(1, start.h);

    const scaleX = nw / baseW;
    const scaleY = nh / baseH;

    s.pts = basePts.map(p => ({
      x: nx + (p.x - baseX) * scaleX,
      y: ny + (p.y - baseY) * scaleY
    }));

    if (s.type === 'brush') {
      rebuildBrushSnap(s);
    }
  } else {
    const renderer = window.AnimationApp?.customRenderers?.[s.type];
    if (renderer && renderer.resize) {
      renderer.resize(s, handle, start, nx, ny, nw, nh);
    }
  }
}
function applyFreeTransformPts(s, handle, start, nx, ny, nw, nh) {
  if (!s.pts || !s.pts.length) return;

  const basePts = start.shape.pts || [];

  const x0 = start.x;
  const y0 = start.y;
  const w0 = Math.max(1, start.w);
  const h0 = Math.max(1, start.h);

  const leftTop = { x: x0, y: y0 };
  const rightTop = { x: x0 + w0, y: y0 };
  const leftBottom = { x: x0, y: y0 + h0 };
  const rightBottom = { x: x0 + w0, y: y0 + h0 };

  if (handle === 'nw') {
    leftTop.x = nx;
    leftTop.y = ny;
  } else if (handle === 'ne') {
    rightTop.x = nx + nw;
    rightTop.y = ny;
  } else if (handle === 'sw') {
    leftBottom.x = nx;
    leftBottom.y = ny + nh;
  } else if (handle === 'se') {
    rightBottom.x = nx + nw;
    rightBottom.y = ny + nh;
  }

  s.pts = basePts.map(p => {
    const u = (p.x - x0) / w0;
    const v = (p.y - y0) / h0;

    const topX = leftTop.x + (rightTop.x - leftTop.x) * u;
    const topY = leftTop.y + (rightTop.y - leftTop.y) * u;

    const bottomX = leftBottom.x + (rightBottom.x - leftBottom.x) * u;
    const bottomY = leftBottom.y + (rightBottom.y - leftBottom.y) * u;

    return {
      x: topX + (bottomX - topX) * v,
      y: topY + (bottomY - topY) * v
    };
  });
}

// ── 前面・後面 ────────────────────────────────
function bringForward() {
  if (!selected) return;
  const i = shapes.indexOf(selected);
  if (i < shapes.length - 1) {
    [shapes[i], shapes[i + 1]] = [shapes[i + 1], shapes[i]];
    syncAll(); setStatus('前面へ');
  }
}
function sendBackward() {
  if (!selected) return;
  const i = shapes.indexOf(selected);
  if (i > 0) {
    [shapes[i], shapes[i - 1]] = [shapes[i - 1], shapes[i]];
    syncAll(); setStatus('後面へ');
  }
}
function bringToFront() {
  if (!selected) return;
  const i = shapes.indexOf(selected);
  shapes.push(shapes.splice(i, 1)[0]);
  syncAll(); setStatus('最前面へ');
}
function sendToBack() {
  if (!selected) return;
  const i = shapes.indexOf(selected);
  shapes.unshift(shapes.splice(i, 1)[0]);
  syncAll(); setStatus('最背面へ');
}

function ensureShapeIds() {
  shapes.forEach((s, i) => {
    if (!s.id) s.id = 'shape_' + i + '_' + Math.random().toString(36).slice(2, 8);
  });
}

function selectedGroupMembers() {
  ensureShapeIds();
  const ids = new Set(multiSelected);
  if (selected && selected.id) ids.add(selected.id);
  return shapes.filter(s => ids.has(s.id));
}

// グループの名前は、メンバー全員の groupName に持たせる（グループ自体のデータは無いので）。
// 名前が無いグループは「グループ N個 (末尾4文字)」と表示する。
function getGroupName(groupId) {
  const m = shapes.find(s => s.groupId === groupId && s.groupName);
  return m ? String(m.groupName) : '';
}
function groupLabel(groupId, count) {
  const name = getGroupName(groupId);
  if (name) return name;
  const n = count != null ? count : shapes.filter(s => s.groupId === groupId && !s.hidden).length;
  return 'グループ ' + n + '個 (' + String(groupId).slice(-4) + ')';
}
function setGroupName(groupId, name) {
  const t = String(name == null ? '' : name).trim().slice(0, 40);
  shapes.forEach(s => {
    if (s.groupId !== groupId) return;
    if (t) s.groupName = t; else delete s.groupName;
  });
  return t;
}
// 使われていない既定の名前（グループ 1, グループ 2 …）
function nextGroupName() {
  const used = new Set(shapes.filter(s => s.groupName).map(s => s.groupName));
  let i = 1;
  while (used.has('グループ ' + i)) i++;
  return 'グループ ' + i;
}

async function groupSelectedShapes() {
  ensureShapeIds();
  const items = selectedGroupMembers();
  if (items.length < 2) {
    setStatus('Shift+クリックまたは範囲選択で2個以上選択してください');
    return;
  }
  // 名前を付ける（空のままでもよい。キャンセルならグループ化しない）
  let name = '';
  if (typeof mlcPrompt === 'function') {
    const v = await mlcPrompt({ title: 'グループ化', message: 'グループの名前（ブロックや物理演算で選ぶときに表示されます）', value: nextGroupName(), okLabel: 'グループ化' });
    if (v === null || v === undefined) return;
    name = String(v);
  }
  // 入力を待つ間に選択が変わっていても、グループ化するのは最初に選んでいた図形
  if (!items.every(s => shapes.includes(s))) return;
  if (typeof saveState === 'function') saveState();
  const gid = 'group_' + Math.random().toString(36).slice(2, 8);
  items.forEach(s => s.groupId = gid);
  const label = setGroupName(gid, name);
  setStatus(items.length + '個をグループ化' + (label ? '（' + label + '）' : ''));
  syncAll();
}

async function renameSelectedGroup() {
  const base = selected && selected.groupId ? selected : selectedGroupMembers().find(s => s.groupId);
  if (!base) { setStatus('グループを選択してください'); return; }
  const gid = base.groupId;
  const v = await mlcPrompt({ title: 'グループ名を変更', message: 'グループの名前（空にすると名前なし）', value: getGroupName(gid), okLabel: '変更' });
  if (v === null || v === undefined) return;
  if (typeof saveState === 'function') saveState();
  const label = setGroupName(gid, v);
  setStatus(label ? 'グループ名を「' + label + '」にしました' : 'グループ名を消しました');
  syncAll();
}

function ungroupSelectedShapes() {
  const items = selectedGroupMembers();
  if (!items.length) return;
  items.forEach(s => { delete s.groupId; delete s.groupName; });
  setStatus('グループ解除');
  syncAll();
}

function moveGroupMembers(base, dx, dy) {
  if (!base || !base.groupId) return;
  shapes.forEach(s => {
    if (s === base || s.groupId !== base.groupId) return;
    moveShape(s, dx, dy);
  });
}

function moveSelectionMembers(base, dx, dy) {
  if (!base) return;

  ensureShapeIds();
  const moved = new Set([base]);
  const ids = new Set(multiSelected || []);

  shapes.forEach(s => {
    if (s === base || s.hidden || !ids.has(s.id)) return;
    moveShape(s, dx, dy);
    moved.add(s);
  });

  if (!base.groupId) return;

  shapes.forEach(s => {
    if (s === base || s.hidden || s.groupId !== base.groupId || moved.has(s)) return;
    moveShape(s, dx, dy);
  });
}
