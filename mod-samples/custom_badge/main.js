// 動くカスタム図形のサンプル。toHTML で見た目、css で動き、mount でクリックの反応を作ります。
// プレビューと HTML 書き出しの両方で同じものが動きます。
const api = window.AnimationApp;
const type = api.modId + '_badge';   // 'custom_badge_badge'

api.registerShapeType(type, {
  // デザインタブ用（キャンバスに描く）
  draw(ctx, s) {
    ctx.save();
    ctx.fillStyle = s.color || '#ffb020';
    ctx.beginPath(); ctx.ellipse(s.x + s.w / 2, s.y + s.h / 2, s.w / 2, s.h / 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },
  getBounds(s) { return { x: s.x, y: s.y, w: s.w, h: s.h }; },
  getCenter(s) { return { x: s.x + s.w / 2, y: s.y + s.h / 2 }; },
  move(s, dx, dy) { s.x += dx; s.y += dy; },
  resize(s, handle, start, nx, ny, nw, nh) { s.x = nx; s.y = ny; s.w = Math.max(8, nw); s.h = Math.max(8, nh); },

  // プレビュー・書き出し用の見た目（HTML）
  toHTML(s, info) {
    return '<div class="cb-badge" style="background:' + (s.color || '#ffb020') + '">' + (s.label || '★') + '</div>';
  },
  // 動き（CSS）。selector は ".el-<id>"
  css(s, selector) {
    return selector + ' .cb-badge{width:100%;height:100%;border-radius:50%;display:flex;align-items:center;justify-content:center;'
      + 'color:#fff;font:700 20px sans-serif;box-shadow:0 0 16px currentColor;animation:cb-glow 2s ease-in-out infinite;cursor:pointer;user-select:none}\n'
      + '@keyframes cb-glow{50%{transform:scale(1.08);filter:brightness(1.25)}}';
  },
  // クリックで文字を変える。書き出しにはこの関数のソースだけが入るので、外の変数は使わない
  mount(el) {
    const b = el.querySelector('.cb-badge');
    if (!b) return;
    let n = 0;
    b.addEventListener('click', () => { n++; b.textContent = '★' + n; });
  }
});

// 作品にバッジを1つ置く（試すとき用）
api.addShape({ type, x: 120, y: 120, w: 90, h: 90, color: '#ffb020', label: '★', opa: 100, sw: 2, fill: true });
