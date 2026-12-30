// ══════════════════════════════════════════════════════════════
// MOD API: 物理演算（window.AnimationApp.physics）
//   物理演算は「キャンバス」タブ（プレビュー）で動いている間だけ存在します。
//   そのため操作・読み取りは isRunning() が true のときだけ有効で、
//   動いていないときは false / null / [] を返します（例外は投げません）。
//   target には 図形オブジェクト・図形のid・'el-<id>' のどれでも渡せます。
//   既存のAPIは変更しません（追加のみ）。
// ══════════════════════════════════════════════════════════════
(function () {
  const EVENTS = {
    collision: 'wam-collision', cracked: 'wam-cracked', chipped: 'wam-chipped',
    broken: 'wam-broken', health: 'wam-health', repaired: 'wam-repaired',
    cut: 'wam-cut', grab: 'wam-grab', release: 'wam-release'
  };
  const stage = () => document.getElementById('mlc-stage');
  const running = () => { const s = stage(); return !!(s && s.wamPhysics && s.wamPhysicsInfo); };
  const clsOf = t => {
    if (t == null) return '';
    if (typeof t === 'object') t = t.id;
    t = String(t);
    if (t.startsWith('grp:')) return 'grp-' + safeCssIdent(t.slice(4));
    return /^(el|grp)-/.test(t) ? t : 'el-' + t;
  };
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const run = (action, target, x, y, other) => {
    if (!running()) return false;
    stage().wamPhysics(action, clsOf(target), num(x), num(y), other == null ? undefined : clsOf(other));
    return true;
  };
  const publicBody = (cls, b) => { const { verts, ...rest } = b; return { id: cls.replace(/^(el|grp)-/, ''), cls, ...rest, vertexCount: verts }; };

  const physics = {
    // ── 状態 ─────────────────────────────────────
    isRunning: running,
    events: Object.keys(EVENTS),

    // ── 読み取り ─────────────────────────────────
    getInfo() {
      if (!running()) return null;
      const i = stage().wamPhysicsInfo();
      return { simTime: i.simTime, simSteps: i.simSteps, debris: i.debris, links: i.links, awake: i.awake, bodyCount: Object.keys(i.bodies).length };
    },
    getBody(target) {
      if (!running()) return null;
      const cls = clsOf(target);
      const b = stage().wamPhysicsInfo().bodies[cls];
      return b ? publicBody(cls, b) : null;
    },
    getBodies() {
      if (!running()) return [];
      const bodies = stage().wamPhysicsInfo().bodies;
      return Object.keys(bodies).map(cls => publicBody(cls, bodies[cls]));
    },

    // ── 操作 ─────────────────────────────────────
    // 何でも呼べる入口。action はブロックの命令名（velocity, kick, force, torque, spin, fix, release,
    // reset, lock, damage, repair, heal, break, crack, explode, material, mass, density, friction, bounce,
    // durability, strength, threshold, drag, spring, rope, unlink, cut, gravity, pausePhysics, resumePhysics …）
    command: run,
    setVelocity: (t, vx, vy) => run('velocity', t, vx, vy),      // px/秒（固定中は無効）
    addVelocity: (t, vx, vy) => run('kick', t, vx, vy),
    applyForce: (t, fx, fy) => run('force', t, fx, fy),
    applyTorque: (t, torque) => run('torque', t, torque),
    setAngularVelocity: (t, degPerSec) => run('spin', t, degPerSec),
    fix: t => run('fix', t),
    release: t => run('release', t),
    reset: t => run('reset', t),
    setLock: (t, mode) => run('lock', t, mode),                  // free | norot | h | v | pin
    setGravity: (x, y) => run('gravity', null, x, y),
    pause: () => run('pausePhysics', null),
    resume: () => run('resumePhysics', null),
    setMaterial: (t, kind) => run('material', t, kind),
    setMass: (t, m) => run('mass', t, m),
    setDurability: (t, v) => run('durability', t, v),
    damage: (t, amount) => run('damage', t, amount),
    heal: (t, amount) => run('heal', t, amount),
    repair: t => run('repair', t),
    crack: t => run('crack', t),
    shatter: t => run('break', t),
    explode: (t, radius, power) => run('explode', t, radius, power),
    makeDraggable: t => run('drag', t),
    connectSpring: (a, b, stiffness, length) => run('spring', a, stiffness, length, b),
    connectRope: (a, b, length, slack) => run('rope', a, length, slack, b),
    unlink: t => run('unlink', t),
    cutRope: (a, b, position) => run('cut', a, position == null ? 50 : position, 0, b),

    // ── イベント ─────────────────────────────────
    // 返り値の関数を呼ぶと購読解除。キャンバスタブを開き直しても購読は残る。
    //   handler({ type, id, cls, detail })   type: collision / cracked / chipped / broken / health / repaired / cut / grab / release
    //   opts.target を渡すとその図形のイベントだけ受け取る
    on(type, handler, opts) {
      const name = EVENTS[type];
      if (!name || typeof handler !== 'function') return () => {};
      const only = opts && opts.target != null ? clsOf(opts.target) : null;
      const fn = e => {
        const el = e.target;
        const cls = el && el.classList ? [...el.classList].find(c => /^(el|grp)-/.test(c)) : '';
        if (!cls || (only && cls !== only)) return;
        try { handler({ type, id: cls.replace(/^(el|grp)-/, ''), cls, detail: e.detail || {} }); } catch (err) { console.error(err); }
      };
      // 非バブリングのイベントなので、ステージが作り直されても拾えるよう document でキャプチャする
      document.addEventListener(name, fn, true);
      return () => document.removeEventListener(name, fn, true);
    }
  };

  window.AnimationApp = window.AnimationApp || {};
  window.AnimationApp.physics = physics;
})();
