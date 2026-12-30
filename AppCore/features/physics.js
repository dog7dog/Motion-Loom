// Only immutable initial conditions are saved. Simulation never mutates the artwork.

// 物理演算の対象にできる単体の図形。四角・円は従来どおりの専用の形、
// それ以外（三角形・多角形・直線・文字）とグループは「凸包」の形で当たり判定を作る。
const WAM_PHYSICS_TYPES = ['rect','circle','triangle','polygon','line','text'];

// 図形の外形の頂点（キャンバス座標）。回転・拡縮は反映済み。
function wamShapePoints(s) {
  const rot = (cx, cy, deg, pts) => {
    const a = (Number(deg) || 0) * Math.PI / 180, c = Math.cos(a), n = Math.sin(a);
    return pts.map(([x,y]) => ({ x: cx + (x-cx)*c - (y-cy)*n, y: cy + (x-cx)*n + (y-cy)*c }));
  };
  const box = b => [[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]];
  switch (s.type) {
    case 'circle': {
      const pts = [];
      for (let i = 0; i < 32; i++) { const t = i*Math.PI/16; pts.push([s.cx+s.rx*Math.cos(t), s.cy+s.ry*Math.sin(t)]); }
      return rot(s.cx, s.cy, s.rot, pts);
    }
    case 'triangle':
    case 'polygon': {
      const n = s.type === 'triangle' ? 3 : (s.sides || 6);
      const a0 = (s.type === 'triangle' ? (s.rot||0) - 90 : (s.rot||0)) * Math.PI / 180;
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = a0 + i*2*Math.PI/n;
        out.push({ x: s.cx + s.r*Math.cos(a)*(s.scaleX||1), y: s.cy + s.r*Math.sin(a)*(s.scaleY||1) });
      }
      return out;
    }
    case 'line': {
      // 線は太さをもった細い長方形として扱う（細すぎるとすり抜けるので、最低6px）
      const dx = s.x2-s.x1, dy = s.y2-s.y1, len = Math.hypot(dx,dy) || 1;
      const hw = Math.max(3, (Number(s.sw)||2)/2), nx = -dy/len*hw, ny = dx/len*hw;
      return [{x:s.x1+nx,y:s.y1+ny},{x:s.x2+nx,y:s.y2+ny},{x:s.x2-nx,y:s.y2-ny},{x:s.x1-nx,y:s.y1-ny}];
    }
    case 'rect': case 'text': case 'image': case 'webgl-image': {
      const b = getBounds(s);
      return rot(b.x + b.w/2, b.y + b.h/2, s.rot, box(b));
    }
    default: // ペン・ブラシ・AIコードなど: 囲む四角で代用する
      return box(getBounds(s)).map(([x,y]) => ({x,y}));
  }
}

// 凸包（Andrew の単調連鎖）と、面積の重心
function wamConvexHull(points) {
  const p = points.filter(q => Number.isFinite(q.x) && Number.isFinite(q.y)).sort((a,b) => a.x-b.x || a.y-b.y);
  if (p.length < 3) return p;
  const cross = (o,a,b) => (a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
  const lo = [], up = [];
  for (const q of p) { while (lo.length>1 && cross(lo[lo.length-2],lo[lo.length-1],q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length>1 && cross(up[up.length-2],up[up.length-1],q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0,-1).concat(up.slice(0,-1));
}
function wamCentroid(poly) {
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i+1)%poly.length], c = p.x*q.y-q.x*p.y;
    a += c; x += (p.x+q.x)*c; y += (p.y+q.y)*c;
  }
  return Math.abs(a) < 1e-6 ? null : { x: x/(3*a), y: y/(3*a), area: Math.abs(a)/2 };
}

function wamBodies() {
  const list = [];
  const unit = v => Math.max(0, Math.min(1, Number(v) || 0));
  const num = (v, def, lo, hi) => Number.isFinite(Number(v)) && v !== '' && v != null ? Math.min(hi, Math.max(lo, Number(v))) : def;
  // s: 設定（physics / material）を持つ図形。geo: 位置・大きさ・形（rect/circle は従来の値、その他は凸包）
  const make = (s, cls, geo) => {
    const p = s.physics;
    const kind = Object.hasOwn(wamMaterials, s.material?.kind) ? s.material.kind : 'plain';
    return { cls, ...geo,
      material:kind === 'plain' ? '' : kind, fx:{...wamMaterials[kind].fx},
      durability:Math.max(0,Math.min(10000,Number(p.durability)||0)),meter:!!p.meter,
      mass:Math.min(10000,Math.max(0,Number(p.mass)||0)),
      strength:p.damageMode==='energy'?Math.min(10000,Math.max(1,Number(p.strength)||wamStrength[kind]||100)):0,
      threshold:Math.min(5000,Math.max(0,Number(p.breakSpeed??(kind==='glass'?600:0))||0)),
      fixed:p.mode === 'fixed',
      bounce:unit(p.bounce), friction:unit(p.friction), density:Math.max(.01,unit(p.density)),
      // 追加の物理・破壊の設定。保存されていない（旧ファイル）ときは従来どおりの値になる
      airDrag:num(p.airDrag,1,0,30)/100, rotate:p.rotate !== false,
      autoBreak:p.autoBreak !== false, cracks:p.cracks !== false, chip:p.chip !== false,
      fragAmount:num(p.fragAmount,100,25,300)/100, fragPower:num(p.fragPower,100,25,300)/100,
      fragLife:p.fragLife != null ? num(p.fragLife,0,.5,20)*1000 : 0 };
  };
  // 凸包の形の物体の幾何。x,y は重心（Matter の position）。cx,cy は要素の左上から見た重心。
  const hullGeo = (shapesIn, box) => {
    const hull = wamConvexHull(shapesIn.flatMap(wamShapePoints));
    const c = hull.length >= 3 ? wamCentroid(hull) : null;
    if (!c || c.area < 1) return null;
    const w = Math.max(1, Math.round(box.w)), h = Math.max(1, Math.round(box.h));
    return { x:c.x, y:c.y, w, h, circle:false, radius:0, angle:0,
      cx:c.x-Math.round(box.x), cy:c.y-Math.round(box.y),
      poly:hull.map(v => ({ x:Math.round((v.x-c.x)*100)/100, y:Math.round((v.y-c.y)*100)/100 })) };
  };
  const drawnGroups = new Set();
  shapes.forEach((s, i) => {
    if (s.sticky || !_mirrorShapeVisible(s)) return;
    if (s.groupId) {
      // グループは1つの物体として扱う（設定は、設定を持つメンバーのものを使う）
      if (drawnGroups.has(s.groupId)) return;
      drawnGroups.add(s.groupId);
      const members = getGroupMembers(s.groupId).filter(_mirrorShapeVisible);
      const lead = members.find(m => ['dynamic','fixed'].includes(m.physics?.mode));
      const box = getGroupBounds(s.groupId);
      if (!lead || !box || members.some(m => m.sticky)) return;
      const geo = hullGeo(members, box);
      if (!geo) return;
      list.push(make(lead, 'grp-' + safeCssIdent(s.groupId), { ...geo, group:true,
        paint:lead.color || '#9aa4b2', opacity:1 }));
      return;
    }
    if (!WAM_PHYSICS_TYPES.includes(s.type)) return;
    const p = s.physics;
    if (!['dynamic','fixed'].includes(p?.mode)) return;
    const cls = 'el-' + safeCssIdent(s.id || ('s' + i));
    const {x,y,w,h} = getBounds(s);
    if (![x,y,w,h].every(Number.isFinite) || w < 1 || h < 1) return;
    if (s.type === 'rect' || s.type === 'circle') {
      list.push(make(s, cls, { x:x+w/2, y:y+h/2, w, h, circle:s.type === 'circle',
        radius:Math.max(0,Number(s.rr)||0), opacity:unit((s.opa??100)/100), angle:(Number(s.rot)||0)*Math.PI/180 }));
      return;
    }
    const geo = hullGeo([s], { x, y, w, h });
    if (geo) list.push(make(s, cls, { ...geo, paint:s.color || '#9aa4b2', opacity:unit((s.opa??100)/100) }));
  });
  return list;
}

// Self-contained for standalone HTML export.
function runWamPhysics(M, stage, items, paused = () => false, table = {}) {
  const engine = M.Engine.create({enableSleeping:true});
  const width = stage.offsetWidth, height = stage.offsetHeight;
  const wall = (x,y,w,h) => M.Bodies.rectangle(x,y,w,h,{isStatic:true, friction:1});
  M.Composite.add(engine.world, [
    wall(width/2,height+50,width+200,100), wall(width/2,-50,width+200,100),
    wall(-50,height/2,100,height), wall(width+50,height/2,100,height)
  ]);
  const bodies = new Map();
  // 図形の見た目の要素。グループは、メンバーをまとめた外側の要素そのものに重ねる
  const innerOf = (el,item) => item.group ? el : el.querySelector('.mlc-el-inner');
  // 外形（重心からの座標）を、要素の左上からの座標の clip-path にする
  const outlineClip = (outline,item) => 'polygon('+outline.map(v=>(v.x+(item.cx??item.w/2))+'px '+(v.y+(item.cy??item.h/2))+'px').join(',')+')';
  // ブロックのイベント用。要素へ CustomEvent を送る（要素が消えていても例外にしない）
  const emit = (entry,name,detail) => { try { entry.el.dispatchEvent(new CustomEvent(name,{detail:detail||{}})); } catch (e) {} };
  let held = false;       // 「物理演算を一時停止する」ブロックによる停止
  const MAX_LINKS = 24;   // ロープ・バネの総数の上限（過負荷対策）
  const linkStyle = new Map(); // 「ロープの見た目」「バネの調整」を、つなぎ直しても引き継ぐ
  // いちばん薄い物体の厚み。高速の物体がこれより大きく1ステップで進むと、すり抜ける。
  let thinnest = Infinity;
  const contacts = new Map();
  const rendered = new Set();
  for (const item of items) {
    const el = stage.getElementsByClassName(item.cls)[0];
    if (!el) continue;
    const {x,y,w,h,angle,fixed,bounce,friction,density} = item;
    // 角丸の四角は、見た目と同じ丸みの当たり判定にする（丸みを無視すると角が床に食い込む）
    // 丸みが小さいうちは見た目の差が数px以内なので、従来どおり四角のまま（衝突の強さの判定を変えない）
    const corner = item.circle ? 0 : Math.min(item.radius||0, w/2, h/2);
    const rounded = corner >= 8;
    const body = item.poly ? M.Body.create({position:{x,y},vertices:M.Vertices.clockwiseSort(item.poly.map(v=>({x:v.x,y:v.y})))})
      : item.circle ? M.Bodies.circle(x,y,w/2,{},48)
      : rounded ? M.Bodies.rectangle(x,y,w,h,{chamfer:{radius:corner,quality:Math.min(8,Math.max(2,Math.round(corner/6)))}})
      : M.Bodies.rectangle(x,y,w,h);
    if (item.circle && h !== w) M.Body.scale(body,1,h/w);
    M.Body.setAngle(body,angle);
    if (item.mass>0) M.Body.setMass(body,item.mass);
    else M.Body.setDensity(body,density*.01);
    // Static bodies become infinitely heavy. Preserve the finite density for fragments.
    const shardDensity=body.density;

    const dynMass = body.mass; // 固定にする前（動くとき）の質量
    body.restitution = bounce;
    body.friction = friction;
    body.frictionAir = item.airDrag;
    const inertiaPerMass = body.inertia/body.mass; // 回転のロックを解くときに戻す値
    if (!item.rotate) M.Body.setInertia(body,Infinity);
    if (fixed) setFixed(body,item,true);
    // 重心が要素の中心とずれる形（三角形など）は、回転の中心を重心に合わせる
    if (item.poly) el.style.transformOrigin = item.cx+'px '+item.cy+'px';
    M.Composite.add(engine.world,body);
    const entry = {el,body,item,inertiaPerMass,rotate0:item.rotate,health:item.durability,shardDensity,threshold:item.threshold,strength:item.strength};
    thinnest = Math.min(thinnest, w, h);
    // 「初期状態に戻す」で戻すための元の値（ブロックで素材や質量を変えても戻せる）
    entry.massDyn = dynMass;
    entry.base = {bounce,friction,density:item.density,mass:item.mass,durability:item.durability,
      strength:item.strength,threshold:item.threshold,fx:item.fx,material:item.material,
      background:item.poly?'':(el.querySelector('.mlc-el-inner')?.style.background||'')};
    bodies.set(item.cls,entry);
    showHealth(entry);
    if (!fixed) rendered.add(entry);
    body.plugin.wamEntry = entry;
  }
  // Dispatch only after the solver finishes. A block may move either participant.
  // Matter normal points from B towards A. Use the closing speed at the
  // contact, in px/s, before the solver applies restitution.
  function contactSpeed(body,point) {
    if (body.isStatic || body.isSleeping) return {x:0,y:0};
    const v=M.Body.getVelocity(body), spin=M.Body.getAngularVelocity(body);
    return {x:v.x-spin*(point.y-body.position.y),y:v.y+spin*(point.x-body.position.x)};
  }
  M.Events.on(engine,'collisionStart',({pairs})=>{
    for (const {bodyA,bodyB,collision} of pairs) {
      const hit=collision.supports[0];
      if (!hit) continue;
      const relative=M.Vector.sub(contactSpeed(bodyB,hit),contactSpeed(bodyA,hit));
      const speed=Math.max(0,60*M.Vector.dot(relative,collision.normal));
      // Relative kinetic energy along the contact normal. 100 px/s is one speed unit.
      const inverseMass=bodyA.inverseMass+bodyB.inverseMass;
      const energy=inverseMass>0 ? .5*(speed/100)**2/inverseMass : 0;
      for (const body of [bodyA,bodyB]) {
        const entry=body.plugin.wamEntry;
        if (!entry || (body===bodyA?bodyB:bodyA).plugin.fragmentOf===entry) continue;
        const magnitude=entry.strength>0?energy:speed;
        if ((contacts.get(entry)?.magnitude??-1)>=magnitude) continue;
        const partner=body===bodyA?bodyB:bodyA;
        const rope=partner.plugin.rope;
        contacts.set(entry,{magnitude,rope,speed,energy,other:partner.plugin.wamEntry?.item.cls||'',
          hit:M.Vector.rotate(M.Vector.sub(hit,body.position),-body.angle)});
      }
    }
  });

  // ひび割れ・欠け・へこみの表示。素材ごとに形と色が違う（fx.crack / fx.crackColor）。
  // force: ブロックの「ひびを入れる」など、利用者が明示した場合は設定がオフでも入れる。
  function crack(entry,hit={x:0,y:0},force=false) {
    const {el,item}=entry;
    const fx=item.fx||{};
    if (!force && (!item.cracks || fx.crack==='none')) return;
    if (entry.cracks?.childElementCount>=5) return;
    const style=!fx.crack||fx.crack==='none'?'radial':fx.crack;
    const {w,h}=item;
    if (!entry.cracks) {
      const svg=document.createElementNS(svgNS,'svg');
      svg.setAttribute('viewBox','0 0 '+w+' '+h);
      svg.setAttribute('aria-hidden','true');
      svg.classList.add('wam-cracks');
      svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden;border-radius:inherit';
      const inner=innerOf(el,item);
      if (!item.group) inner.style.position='relative';
      // 三角形などは、ひびが図形の外へはみ出さないよう外形で切り抜く
      if (item.poly) svg.style.clipPath=outlineClip(entry.outline||item.poly,item);
      inner.append(svg);
      entry.cracks=svg;
    }
    const n=entry.cracks.childElementCount;
    const x=(item.cx??w/2)+hit.x*.96,y=(item.cy??h/2)+hit.y*.96;
    const radius=Math.hypot(w,h)*(.25+n*.08);
    const rnd=Math.random;
    let d='';
    if (style==='grain') {
      // 木目・繊維の向き（横方向）に沿って長く裂ける
      const lines=5+Math.floor(rnd()*3);
      for(let i=0;i<lines;i++){
        const yy=y+(i-lines/2)*h*.1+(rnd()-.5)*h*.05;
        const len=w*(.3+n*.1)*(.6+rnd()*.6);
        let px=x-len*(.3+rnd()*.4),py=yy;
        d+='M'+px+' '+py;
        for(let k=0;k<6;k++){px+=len/6;py+=(rnd()-.5)*h*.025;d+='L'+px+' '+py;}
        if (rnd()<.6) d+='l'+(rnd()-.5)*w*.05+' '+(rnd()<.5?-1:1)*h*.06;
      }
    } else if (style==='chip') {
      // 石・レンガ・コンクリート: 短くて太いギザギザの欠け筋
      for(let i=0;i<6;i++){
        let a=(i+rnd()*.7)*Math.PI*2/6,px=x,py=y;
        d+='M'+px+' '+py;
        for(let k=0;k<3;k++){a+=(rnd()-.5)*1.1;const r=radius*(.1+rnd()*.14);px+=r*Math.cos(a);py+=r*Math.sin(a);d+='L'+px+' '+py;}
      }
    } else if (style==='dent') {
      // 金属: ひびではなく、へこみ（弧）と擦り傷
      const r=Math.min(w,h)*(.1+n*.03);
      d='M'+(x-r)+' '+y+'A'+r+' '+r*.55+' '+(rnd()*40-20)+' 0 1 '+(x+r)+' '+y;
      d+='M'+(x-r*1.5)+' '+(y+r*.6)+'l'+r*3*(.6+rnd()*.5)+' '+(rnd()-.5)*r*.4;
    } else {
      // radial: 衝突点から放射状に広がる
      for(let i=0;i<11;i++){
        let a=(i+rnd()*.6)*Math.PI*2/11;
        let px=x,py=y;
        d+='M'+px+' '+py;
        for(let k=0;k<5;k++){
          a+=(rnd()-.5)*.7;
          const r=radius*(.08+rnd()*.18);
          px+=r*Math.cos(a);py+=r*Math.sin(a);
          d+='L'+px+' '+py;
          if (k===1 || k===3) {
            const b=a+(rnd()<.5?-1:1)*.9;
            d+='l'+r*.75*Math.cos(b)+' '+r*.75*Math.sin(b)+'M'+px+' '+py;
          }
        }
      }
    }
    const color=fx.crackColor||'#edfcff';
    const light=/^#(e|f)[0-9a-f](e|f)[0-9a-f](e|f)/i.test(color);
    const path=document.createElementNS(svgNS,'path');
    path.setAttribute('d',d);
    path.setAttribute('fill','none');
    path.setAttribute('stroke',color);
    path.setAttribute('stroke-width',style==='chip'?'1.6':style==='dent'?'1.8':'.95');
    path.setAttribute('stroke-linecap','round');
    path.setAttribute('stroke-linejoin','round');
    if (light) path.style.filter='drop-shadow(0 1px 0 #164e6388)';
    else path.setAttribute('stroke-opacity','.85');
    entry.cracks.append(path);
    emit(entry,'wam-cracked',{count:entry.cracks.childElementCount});
  }

  function resolveContacts() {
    for (const [entry,{magnitude,hit,rope,speed:hitSpeed,energy:hitEnergy,other}] of contacts) {
      if (entry.broken) continue;
      const {body,el,strength}=entry;
      const threshold=strength || entry.threshold;
      const ratio=threshold>0?magnitude/threshold:0;
      body.plugin.hit=hit;
      // Adjacent rope segments may begin contact on successive simulation steps.
      const now=engine.timing.timestamp;
      const repeated=rope && entry.lastRope===rope && now-entry.lastRopeTime<250;
      if (rope) { entry.lastRope=rope; entry.lastRopeTime=now; }
      if (entry.item.durability) {
        if (!repeated && ratio>=.1) damage(entry,ratio*100);
      } else if (!entry.item.autoBreak) {
        // 自動破壊オフ: 速度・エネルギーでは壊れない（ブロックの「破壊する」やダメージだけで壊れる）
      } else if (ratio>=1) shatter(entry,strength ? Math.min(4,ratio) : 1);
      else if (!repeated && entry.item.fx.pre && ratio>=.4) crack(entry,hit);
      entry.last={speed:hitSpeed,energy:hitEnergy};
      emit(entry,'wam-collision',{other,speed:hitSpeed,energy:hitEnergy});
      delete body.plugin.hit;
    }
    contacts.clear();
  }

  let active = true;
  function setFixed(body,item,fixed) {
    if (fixed !== body.isStatic) M.Body.setStatic(body,fixed);
    body.restitution = item.bounce;
    body.friction = item.friction;
    M.Sleeping.set(body,false);
  }
  const links = new Set();
  const debris = new Set();
  const listeners = new AbortController();
  const svgNS = 'http://www.w3.org/2000/svg';
  let overlay;

  // A rope is a chain of overlapping short links, hinged at their ends.
  // Give each chain a collision category so its anchors can ignore just that chain.
  function buildRope(a,b,length,thick=6) {
    let category=2;
    while (category<0x40000000 && [...links].some(l=>l.chain?.category===category)) category*=2;
    const count=Math.min(100,Math.max(2,Math.ceil(length/14)));
    const size=length/count;
    const chain=M.Composite.create();
    const group=M.Body.nextGroup(true);
    const p=a.body.position, q=b.body.position;
    const dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);
    const sag=Math.sqrt(Math.max(0,length*length-d*d))*.5;
    const side=Math.abs(dx)>=Math.abs(dy)?{x:0,y:1}:{x:1,y:0};
    const point=t=>({x:p.x+dx*t+side.x*sag*Math.sin(Math.PI*t),
                     y:p.y+dy*t+side.y*sag*Math.sin(Math.PI*t)});
    const segments=[];
    const hinge=(bodyA,pointA,bodyB,pointB)=>M.Composite.add(chain,M.Constraint.create({
      bodyA,pointA,bodyB,pointB,length:0,stiffness:1,damping:.08
    }));
    const zero=()=>({x:0,y:0});
    let prev=a.body, end=zero();
    const mass=Math.min(...[a.body.mass,b.body.mass,20].filter(Number.isFinite));
    for (let i=0;i<count;i++) {
      const u=point(i/count),v=point((i+1)/count);
      const angle=Math.atan2(v.y-u.y,v.x-u.x);
      const half=M.Vector.rotate({x:size/2,y:0},angle);
      const segment=M.Bodies.rectangle((u.x+v.x)/2,(u.y+v.y)/2,size+2,thick,{
        angle,friction:.55,frictionAir:.012,collisionFilter:{category,group}
      });
      M.Body.setMass(segment,Math.max(.015,mass/count*.55));
      M.Composite.add(chain,segment);
      segment.plugin.rope=chain;
      segments.push(segment);
      hinge(prev,end,segment,M.Vector.neg(half));
      prev=segment;
      end={...half};
    }
    hinge(prev,end,b.body,zero());
    for (const e of [a,b]) e.body.collisionFilter.mask &= ~category;
    M.Composite.add(engine.world,chain);
    engine.constraintIterations=8;
    return {composite:chain,segments,category};
  }

  function unlink(entry,other) {
    for (const link of links) {
      if (link.a !== entry && link.b !== entry) continue;
      if (other && link.a !== other && link.b !== other) continue;
      M.Composite.remove(engine.world,link.joint);
      if (link.chain) {
        // Removing a support does not wake sleeping loads in Matter.
        for (const body of M.Composite.allBodies(engine.world)) {
          if (body.isSleeping) M.Sleeping.set(body,false);
        }
        M.Composite.remove(engine.world,link.chain.composite);
        for (const e of [link.a,link.b]) {
          e.body.collisionFilter.mask |= link.chain.category;
          M.Sleeping.set(e.body,false);
        }
      }
      link.path.remove();
      links.delete(link);
      if (link.chain && ![...links].some(l=>l.chain)) engine.constraintIterations=2;
    }
  }

  const pairKey=(a,b)=>[a.item.cls,b.item.cls].sort().join('|');
  function connect(a,b,type,length,strength) {
    if (!b || a===b || b.broken || a.broken) return;
    unlink(a,b);
    if (links.size>=MAX_LINKS) return; // 過負荷対策: ロープ・バネの総数に上限
    const style=linkStyle.get(pairKey(a,b))||{};
    if (!overlay) {
      overlay=document.createElementNS(svgNS,'svg');
      overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden';
      stage.prepend(overlay);
    }
    const path=document.createElementNS(svgNS,'path');
    path.setAttribute('fill','none');
    path.setAttribute('stroke',style.color||(type==='rope'?'#eab878':'#8ad9f9'));
    path.setAttribute('stroke-width',String(style.width||(type==='rope'?6:3)));
    path.setAttribute('stroke-linecap','round');
    path.setAttribute('stroke-linejoin','round');
    overlay.append(path);
    const joint=M.Constraint.create({bodyA:a.body,bodyB:b.body,length,
      stiffness:type==='rope'?1:(style.stiffness??strength/100),damping:type==='rope'?0:(style.damping??.05)});
    M.Composite.add(engine.world,joint);
    const chain=type==='rope'?buildRope(a,b,length,Math.max(3,Math.min(24,style.width||6))):null;
    const link={a,b,type,length,joint,path,chain};
    links.add(link);
    drawLink(link);
    for (const e of [a,b]) M.Sleeping.set(e.body,false);
  }

  // Keep both anchored halves alive. Remove the end-to-end limiter too.
  function cutRope(from,to,percent) {
    for (const link of links) {
      const {a,b,chain}=link;
      if (!chain || chain.cut || !((from===a && to===b)||(from===b && to===a))) continue;
      const n=chain.segments.length;
      const index=Math.max(1,Math.min(n-1,Math.round(n*percent/100)));
      chain.cut=from===a?index:n-index;
      M.Composite.remove(engine.world,link.joint);
      M.Composite.remove(chain.composite,chain.composite.constraints[chain.cut]);
      for (const body of [a.body,b.body,...chain.segments]) M.Sleeping.set(body,false);
      drawLink(link);
      emit(a,'wam-cut',{other:b.item.cls});
      emit(b,'wam-cut',{other:a.item.cls});
    }
  }

  function drawLink({a,b,path,type,chain}) {
    const p=a.body.position, q=b.body.position;
    const dx=q.x-p.x, dy=q.y-p.y, d=Math.hypot(dx,dy)||1;
    let line='M'+p.x+' '+p.y;
    if (type==='rope') {
      chain.segments.forEach(({position},i)=>{
        line+=(i===chain.cut?' M':' L')+position.x+' '+position.y;
      });
      line+=' L'+q.x+' '+q.y;
    } else {
      for(let i=1;i<24;i++) {
        const offset=i%2?6:-6;
        line+=' L'+(p.x+dx*i/24-dy*offset/d)+' '+(p.y+dy*i/24+dx*offset/d);
      }
      line+=' L'+q.x+' '+q.y;
    }
    path.setAttribute('d',line);
  }

  function makeDraggable(entry) {
    if (entry.dragEnabled) return;
    entry.dragEnabled=true;
    const {el,body}=entry;
    el.style.cssText+=';touch-action:none;user-select:none;cursor:grab';
    const on=(name,fn)=>el.addEventListener(name,fn,{signal:listeners.signal});
    function point(e) {
      const r=stage.getBoundingClientRect();
      return {x:(e.clientX-r.left)*width/r.width,y:(e.clientY-r.top)*height/r.height};
    }
    let grab, moved=false;
    entry.drop=()=>{
      if (!grab) return;
      emit(entry,'wam-release',{});
      M.Composite.remove(engine.world,grab.joint);
      if (el.hasPointerCapture(grab.id)) el.releasePointerCapture(grab.id);
      grab=null;
      el.style.cursor='grab';
    };
    on('pointerdown',e=>{
      moved=false;
      if (grab || e.button!==0 || paused() || entry.broken) return;
      if (body.isStatic) {
        // 固定中は掴めない。ただし「つかんだとき」ルールで固定を解除できるよう通知だけ送り、解除されたらそのまま掴む
        emit(entry,'wam-grab',{});
        const pe=e; let up=false;
        const stop=()=>{ up=true; };
        el.addEventListener('pointerup',stop,{once:true});
        setTimeout(()=>{ el.removeEventListener('pointerup',stop); if (!up && !body.isStatic && !grab) begin(pe,true); },30);
        return;
      }
      begin(e);
    });
    function begin(e,quiet){
      const p=point(e);
      const joint=M.Constraint.create({pointA:p,bodyB:body,pointB:M.Vector.sub(p,body.position),
        stiffness:.22,damping:.3});
      grab={joint,id:e.pointerId,start:p,prev:p,time:e.timeStamp,v:{x:0,y:0}};
      try { el.setPointerCapture(e.pointerId); } catch(_) {}
      el.style.cursor='grabbing';
      M.Composite.add(engine.world,joint);
      M.Sleeping.set(body,false);
      if (!quiet) emit(entry,'wam-grab',{});
    }
    on('pointermove',e=>{
      if (!grab || grab.id!==e.pointerId || paused()) return;
      const p=point(e);
      const dt=Math.max(8,e.timeStamp-grab.time);
      const delta=M.Vector.sub(p,grab.prev);
      if (M.Vector.magnitude(M.Vector.sub(p,grab.start))>4) moved=true;
      grab.v=M.Vector.mult(delta,1000/(60*dt));
      grab.prev=grab.joint.pointA=p;
      grab.time=e.timeStamp;
      M.Sleeping.set(body,false);
    });
    on('pointerup',e=>{
      if (!grab || grab.id!==e.pointerId) return;
      if (moved && !paused()) {
        const v=e.timeStamp-grab.time>100?{x:0,y:0}:grab.v;
        M.Body.setVelocity(body,M.Vector.mult(v,Math.min(1,26/(M.Vector.magnitude(v)||1))));
      }
      entry.drop();
    });
    for(const name of ['lostpointercapture','pointercancel']) on(name,entry.drop);
    el.addEventListener('click',e=>{
      if (moved) {e.stopImmediatePropagation();moved=false;}
    },{capture:true,signal:listeners.signal});
  }

  function explode(center,radius,power) {
    for (const {body,broken} of bodies.values()) {
      if (broken || body.isStatic || body===center) continue;
      const delta=M.Vector.sub(body.position,center.position);
      const d=M.Vector.magnitude(delta);
      if (d>=radius) continue;
      const impulse=M.Vector.mult(d?M.Vector.normalise(delta):{x:0,y:-1},power*(1-d/radius)/60);
      M.Sleeping.set(body,false);
      M.Body.setVelocity(body,M.Vector.add(M.Body.getVelocity(body),impulse));
    }
  }

  function removePiece(piece) {
    piece.el.remove();
    M.Composite.remove(engine.world,piece.body);
    debris.delete(piece);
  }

  function clipCell(poly,distance) {
    const next=[];
    let a=poly.at(-1),da=distance(a);
    for (const b of poly) {
      const db=distance(b);
      if ((da>0)!==(db>0)) {
        const t=da/(da-db);
        next.push({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)});
      }
      if (db<=0) next.push(b);
      a=b; da=db;
    }
    return next.filter((p,i)=>M.Vector.magnitude(M.Vector.sub(p,next[(i+1)%next.length]))>.001);
  }

  // Keep the original pivot for CSS rotation and attached joints. Matter
  // recentres vertices, so translate the hull back by its local centroid.
  function setHull(entry,outline) {
    const {body,item,el}=entry;
    const fixed=body.isStatic;
    if (fixed) setFixed(body,item,false);
    const rotated=outline.map(v=>M.Vector.rotate(v,body.angle));
    const offset=M.Vertices.centre(rotated);
    M.Body.setVertices(body,rotated);
    M.Vertices.translate(body.vertices,offset);
    M.Bounds.update(body.bounds,body.vertices,body.velocity);
    if (!item.rotate) M.Body.setInertia(body,Infinity);
    setFixed(body,item,fixed);
    const clip=entry.outline ? outlineClip(outline,item) : '';
    innerOf(el,item).style.clipPath=clip;
    if (entry.cracks && item.poly) entry.cracks.style.clipPath=outlineClip(outline,item);
  }

  function chip(entry,hit,force=false) {
    const {item,body}=entry;
    if (!force && !item.chip) return;
    const outline=entry.outline || shapeOutline(item);
    if (!entry.initialHull) {
      entry.initialHull=body.vertices.map(v=>M.Vector.rotate(M.Vector.sub(v,body.position),-body.angle));
      entry.initialRadius=body.circleRadius;
      body.circleRadius=0;
    }
    // Bevel the corner closest to the hit. Normalise axes for long, thin panels.
    const x=hit.x<0?-1:1, y=hit.y>0?1:-1;
    const projection=p=>x*p.x/item.w+y*p.y/item.h;
    const limit=Math.max(...outline.map(projection))-.33;
    const kept=clipCell(outline,p=>projection(p)-limit);
    const lost=clipCell(outline,p=>limit-projection(p));
    if (kept.length<3 || lost.length<3 || M.Vertices.area(lost)<.01) return;
    entry.outline=kept;
    setHull(entry,kept);
    scatter(entry,hit,1,lost);
    emit(entry,'wam-chipped',{});
  }

  function showHealth(entry) {
    if (!entry.item.durability || !entry.item.meter) return;
    if (entry.meter) {
      entry.meter.max=entry.item.durability;
      entry.meter.low=entry.meter.max*.25; entry.meter.high=entry.meter.max*.6; entry.meter.optimum=entry.meter.max;
    }
    if (!entry.meter) {
      const meter=document.createElement('meter');
      meter.className='wam-durability';
      meter.setAttribute('aria-label','残り耐久力');
      meter.max=entry.item.durability;
      meter.low=meter.max*.25;
      meter.high=meter.max*.6;
      meter.optimum=meter.max;
      meter.style.cssText='position:absolute;left:0;top:-16px;width:100%;height:12px;pointer-events:none';
      entry.el.append(meter);
      entry.meter=meter;
    }
    entry.meter.value=entry.health;
  }

  function damage(entry,amount) {
    if (entry.broken || !entry.item.durability || !(amount>0)) return;
    const {body,item}=entry;
    const before=entry.health;
    entry.health=Math.max(0,before-amount);
    showHealth(entry);
    emit(entry,'wam-health',{health:entry.health,percent:entry.health/item.durability*100});
    if (!entry.health) return shatter(entry,Math.min(4,Math.max(1,amount/100)));
    const hit=body.plugin.hit || {x:item.w*.45,y:-item.h*.45};
    for (const fraction of [.8,.6,.4,.2]) {
      const level=item.durability*fraction;
      if (before>level && entry.health<=level) {
        crack(entry,hit);
        if (fraction<=.4) chip(entry,hit);
      }
    }
  }

  function repair(entry,wasBroken=false) {
    const changed=wasBroken||entry.cracks||entry.initialHull||entry.health<entry.item.durability;
    for (const piece of debris) if (piece.owner===entry) removePiece(piece);
    entry.health=entry.item.durability;
    entry.cracks?.remove();
    entry.cracks=null;
    entry.lastRope=null;
    if (entry.initialHull) {
      entry.outline=null;
      setHull(entry,entry.initialHull);
      entry.body.circleRadius=entry.initialRadius;
      entry.initialHull=null;
    }
    showHealth(entry);
    if (changed) {
      emit(entry,'wam-health',{health:entry.health,percent:100});
      emit(entry,'wam-repaired',{});
    }
  }

  function shapeOutline(item) {
    if (item.poly) return item.poly.map(v=>({x:v.x,y:v.y}));
    const {w,h}=item;
    const radius=Math.min(item.radius||0,w/2,h/2);
    const outline=[];
    for(let i=0;i<4;i++) {
      const cx=(i===0||i===3?1:-1)*(w/2-radius);
      const cy=(i<2?1:-1)*(h/2-radius);
      const steps=item.circle?12:radius?5:0;
      for(let j=0;j<=steps;j++) {
        const t=(i+j/(steps||1))*Math.PI/2;
        outline.push({x:(item.circle?0:cx)+(item.circle?w/2:radius)*Math.cos(t),
                      y:(item.circle?0:cy)+(item.circle?h/2:radius)*Math.sin(t)});
      }
    }
    return outline.filter((p,i)=>M.Vector.magnitude(M.Vector.sub(p,outline[(i+1)%outline.length]))>.001);
  }

  // Each Voronoi cell is both a texture mask and a collision polygon.
  // 素材の壊れ方(fx)で、破片の数・形・集まり方を変える。
  function fractureCells(item,impact,severity,outline) {
    const {w,h}=item;
    const fx=item.fx||{};
    const sx=fx.sx||1;
    const seeds=[];
    const base=(item.circle?(fx.cellsRound||Math.max(6,Math.round((fx.cells||16)*.75))):(fx.cells||16))*item.fragAmount;
    const count=Math.max(3,Math.min(90,Math.round(base*Math.sqrt(severity))));
    const rnd=Math.random;
    // Stratified sites keep the area covered, with finer splinters near impact.
    const phase=rnd()*Math.PI*2;
    const pulled=fx.pull ?? 4;
    // 塊 + 破片（レンガ）: 全体を大きく割る点と、衝突点まわりの細かい点に分ける
    const wide=fx.chunky ? Math.max(3,Math.round(count*.5)) : count;
    for(let i=0;i<count;i++) {
      if (i>=wide) {
        const t=rnd()*Math.PI*2,r=Math.sqrt(rnd())*Math.min(w,h)*.3;
        seeds.push({x:impact.x+Math.cos(t)*r,y:impact.y+Math.sin(t)*r});
        continue;
      }
      if (fx.jitter) {
        // 石・コンクリート: 規則性のない粗い割れ方（一様乱数）
        const pull=i<pulled?.6:0;
        seeds.push({x:(rnd()-.5)*w*.96*(1-pull)+impact.x*pull,y:(rnd()-.5)*h*.96*(1-pull)+impact.y*pull});
        continue;
      }
      const t=phase+i*2.399963;
      const r=Math.sqrt((i+.25+rnd()*.5)/wide);
      const pull=i<pulled ? .65 : 0;
      seeds.push({x:Math.cos(t)*r*w*.49*(1-pull)+impact.x*pull,
                  y:Math.sin(t)*r*h*.49*(1-pull)+impact.y*pull});
    }
    const minArea=Math.max(2.5,w*h*.0004); // 極端に小さい破片は作らない（負荷と見た目のため）
    return seeds.map(site=>{
      let poly=outline;
      for(const other of seeds) {
        if (site===other || !poly.length) continue;
        const nx=(other.x-site.x)*sx*sx, ny=other.y-site.y;
        const distance=p=>nx*(p.x-(site.x+other.x)/2)+ny*(p.y-(site.y+other.y)/2);
        poly=clipCell(poly,distance);
      }
      return poly;
    }).filter(poly=>poly.length>=3 && M.Vertices.area(poly)>minArea);
  }

  function drawPiece({el,body,ox,oy,opacity,life}) {
    el.style.transform='translate('+(body.position.x-ox)+'px,'+(body.position.y-oy)+'px) rotate('+body.angle+'rad)';
    el.style.opacity=opacity*Math.min(1,life/500);
  }

  function shatter(entry,severity=1) {
    const {body,el,item}=entry;
    entry.drop?.();
    unlink(entry);
    entry.broken=true;
    M.Composite.remove(engine.world,body);
    scatter(entry,body.plugin.hit || {x:0,y:0},severity,entry.outline || shapeOutline(item));
    el.hidden=true;
    el.style.display='none';
    emit(entry,'wam-broken',{});
  }

  function scatter(entry,impact,severity,outline) {
    const {body,el,item}=entry;
    const paint=getComputedStyle(innerOf(el,item));
    let fill=paint.backgroundColor==='rgba(0, 0, 0, 0)'?paint.borderTopColor:paint.backgroundColor;
    // 三角形・文字・グループなどは背景を持たないので、図形の色で破片を塗る
    if (item.poly && (fill==='rgba(0, 0, 0, 0)' || paint.backgroundImage==='none')) fill=item.paint||fill;
    const group=M.Body.nextGroup(true);
    for (const vertices of fractureCells(item,impact,severity,outline)) {
      if (debris.size>=160) removePiece(debris.values().next().value);
      const center=M.Vertices.centre(vertices);
      const offset=M.Vector.rotate(center,body.angle);
      const position=M.Vector.add(body.position,offset);
      const shard=M.Body.create({position,vertices,angle:body.angle,density:entry.shardDensity,
        friction:item.friction,restitution:item.bounce*.6,collisionFilter:{group}});
      shard.plugin.fragmentOf=entry;
      const ray=M.Vector.rotate(M.Vector.sub(center,impact),body.angle);
      const speed=Math.sqrt(severity)*(item.fx?.speed??1)*item.fragPower*(2+Math.random()*4)*Math.min(1,Math.sqrt(240/M.Vertices.area(vertices)));
      const spin=M.Body.getAngularVelocity(body);
      const velocity=M.Vector.add(M.Body.getVelocity(body),M.Vector.mult(M.Vector.normalise(ray),speed));
      M.Body.setVelocity(shard,{x:velocity.x-spin*offset.y,y:velocity.y+spin*offset.x-1});
      M.Body.setAngularVelocity(shard,spin+(Math.random()-.5)*.36);
      const node=document.createElement('div');
      node.dataset.fragmentOf=item.cls;
      const xs=vertices.map(p=>p.x),ys=vertices.map(p=>p.y);
      const left=Math.min(...xs),top=Math.min(...ys);
      const ox=center.x-left,oy=center.y-top;
      const polygon=vertices.map(p=>(p.x-left)+'px '+(p.y-top)+'px').join(',');
      Object.assign(node.style,{position:'absolute',left:'0',top:'0',pointerEvents:'none',
        width:(Math.max(...xs)-left)+'px',height:(Math.max(...ys)-top)+'px',
        clipPath:'polygon('+polygon+')',transformOrigin:ox+'px '+oy+'px',
        backgroundColor:item.fx?.clear?'transparent':fill,backgroundImage:paint.backgroundImage,backgroundSize:paint.backgroundSize,
        backgroundPosition:(-80-left)+'px '+(-80-top)+'px'});
      stage.append(node);
      M.Composite.add(engine.world,shard);
      const piece={el:node,body:shard,owner:entry,life:item.fragLife||item.fx?.life||3000,ox,oy,opacity:item.opacity};
      drawPiece(piece);
      debris.add(piece);
    }
  }

  // 動いている途中の物体の物理値を変えるときは、固定中でも安全に変えられるよう
  // いったん動的にしてから、元の固定状態へ戻す（固定のまま質量を書き換えると拘束が壊れるため）。
  function whileDynamic(body,fn) {
    const was=body.isStatic;
    if (was) M.Body.setStatic(body,false);
    try { fn(); } finally { if (was) M.Body.setStatic(body,true); }
  }
  function applyDensityMass(entry) {
    const {body,item}=entry;
    whileDynamic(body,()=>{
      if (item.mass>0) M.Body.setMass(body,item.mass);
      else M.Body.setDensity(body,item.density*.01);
      entry.massDyn=body.mass;
    });
    entry.shardDensity=item.mass>0 ? item.mass/Math.max(1,body.area) : item.density*.01;
  }
  function changeMaterial(entry,kind) {
    const t=table[kind];
    if (!t) return;
    const {item,body,el}=entry;
    item.fx=t.fx; item.material=kind==='plain'?'':kind;
    item.bounce=t.bounce/100; item.friction=t.friction/100; item.density=Math.max(.01,t.density/100);
    body.restitution=item.bounce; body.friction=item.friction;
    applyDensityMass(entry);
    if (entry.strength>0) entry.strength=t.strength;
    const inner=item.poly?null:el.querySelector('.mlc-el-inner'); // 模様は四角と円だけに表示する
    const css=kind==='plain' ? null : ((typeof wamTileCss==='function' && wamTileCss({kind,seed:32})) || t.css);
    if (inner) inner.style.background=css||entry.base.background;
  }
  function restoreBase(entry) {
    const {item,body,el,base}=entry;
    if (!base) return;
    item.fx=base.fx; item.material=base.material; item.bounce=base.bounce; item.friction=base.friction;
    item.density=base.density; item.mass=base.mass; item.durability=base.durability;
    entry.strength=base.strength; entry.threshold=base.threshold;
    body.restitution=item.bounce; body.friction=item.friction;
    applyDensityMass(entry);
    setLock(entry,'free');
    const inner=item.poly?null:el.querySelector('.mlc-el-inner');
    if (inner) inner.style.background=base.background;
  }
  // 動き方の制限（ブロック「〇の動き方を〜にする」）。
  //   free=自由 / norot=回転しない / h=左右にだけ / v=上下にだけ / pin=その場で回るだけ
  //   Matter には軸の制限が無いので、位置の制限は毎ステップ元の線の上へ戻して表す。
  const locked = new Set();
  function setLock(entry,mode) {
    const {body,item}=entry;
    const m=['norot','h','v','pin'].includes(mode)?mode:'free';
    const wasLocked=locked.has(entry);
    if (m==='free') {
      locked.delete(entry);
      entry.lockMode=null; entry.lockAt=null;
      if (!wasLocked) return;
      item.rotate=entry.rotate0;
      if (item.rotate) whileDynamic(body,()=>M.Body.setInertia(body,entry.inertiaPerMass*body.mass));
      return;
    }
    locked.add(entry);
    entry.lockMode=m;
    entry.lockAt={x:body.position.x,y:body.position.y};
    if (m!=='pin') item.rotate=false;   // 左右/上下/回転しない: 回転は止める
    else item.rotate=true;              // その場で回るだけ: 回転は自由
    if (!item.rotate) { M.Body.setInertia(body,Infinity); M.Body.setAngularVelocity(body,0); }
    else if (wasLocked && body.inertia===Infinity) whileDynamic(body,()=>M.Body.setInertia(body,entry.inertiaPerMass*body.mass));
  }
  function applyLocks() {
    for (const e of locked) {
      const {body,lockAt:at,lockMode:m}=e;
      if (body.isStatic || e.broken) continue;
      const v=body.velocity;
      if (m==='h') { M.Body.setPosition(body,{x:body.position.x,y:at.y}); M.Body.setVelocity(body,{x:v.x,y:0}); }
      else if (m==='v') { M.Body.setPosition(body,{x:at.x,y:body.position.y}); M.Body.setVelocity(body,{x:0,y:v.y}); }
      else if (m==='pin') { M.Body.setPosition(body,at); M.Body.setVelocity(body,{x:0,y:0}); }
    }
  }
  const unit01=v=>Math.max(0,Math.min(1,Number(v)/100||0));
  // ブロックから呼ぶ追加の命令（実行時に素材や物理値を変える・耐久力・力を加える等）
  const extra = {
    material:(e,kind)=>changeMaterial(e,String(kind)),
    lock:(e,mode)=>{ setLock(e,String(mode)); M.Sleeping.set(e.body,false); },
    mass:(e,v)=>{ e.item.mass=Math.max(0,Math.min(10000,Number(v)||0)); applyDensityMass(e); },
    density:(e,v)=>{ e.item.density=Math.max(.01,unit01(v)); if (!(e.item.mass>0)) applyDensityMass(e); },
    friction:(e,v)=>{ e.item.friction=unit01(v); e.body.friction=e.item.friction; },
    bounce:(e,v)=>{ e.item.bounce=unit01(v); e.body.restitution=e.item.bounce; },
    durability:(e,v)=>{ const n=Math.max(0,Math.min(10000,Number(v)||0)); e.item.durability=n; e.health=n; showHealth(e); },
    heal:(e,v)=>{
      if (!e.item.durability) return;
      e.health=Math.min(e.item.durability,e.health+Math.max(0,Number(v)||0));
      showHealth(e);
      emit(e,'wam-health',{health:e.health,percent:e.health/e.item.durability*100});
      if (e.health>=e.item.durability) repair(e);
    },
    partial:(e)=>{
      const w=e.item.w,h=e.item.h,r=Math.random;
      const hit=e.body.plugin.hit||{x:(r()<.5?-1:1)*w*.45,y:(r()<.5?-1:1)*h*.45};
      crack(e,hit,true); chip(e,hit,true);
    },
    force:(e,fx,fy)=>{
      if (e.body.isStatic) return;
      M.Sleeping.set(e.body,false);
      const v=M.Body.getVelocity(e.body), k=10/Math.max(.01,e.body.mass)/60;
      M.Body.setVelocity(e.body,{x:v.x+fx*k,y:v.y+fy*k});
    },
    torque:(e,t)=>{
      if (e.body.isStatic) return;
      M.Sleeping.set(e.body,false);
      M.Body.setAngularVelocity(e.body,M.Body.getAngularVelocity(e.body)+(Number(t)||0)/Math.max(1,e.body.inertia)*(e.item.rotate?1:0));
    },
    spin:(e,degPerSec)=>{
      if (e.body.isStatic || !e.item.rotate) return;
      M.Sleeping.set(e.body,false);
      M.Body.setAngularVelocity(e.body,(Number(degPerSec)||0)*Math.PI/180/60);
    },
    ropeStyle:(e,width,color,other)=>{
      const o=bodies.get(other); if (!o) return;
      const key=pairKey(e,o), style={...(linkStyle.get(key)||{}),width:Math.max(1,Math.min(24,Number(width)||6)),color:/^#[0-9a-f]{6}$/i.test(color)?color:undefined};
      linkStyle.set(key,style);
      for (const l of links) if (l.type==='rope' && pairKey(l.a,l.b)===key) {
        l.path.setAttribute('stroke-width',String(style.width)); if (style.color) l.path.setAttribute('stroke',style.color);
      }
    },
    springTune:(e,stiffness,damping,other)=>{
      const o=bodies.get(other); if (!o) return;
      const key=pairKey(e,o), style={...(linkStyle.get(key)||{}),stiffness:unit01(stiffness),damping:unit01(damping)};
      linkStyle.set(key,style);
      for (const l of links) if (l.type==='spring' && pairKey(l.a,l.b)===key) { l.joint.stiffness=style.stiffness; l.joint.damping=style.damping; }
    }
  };

  stage.wamPhysics = (action,cls,x=0,y=0,other) => {
    if (!active) return;
    if (action === 'gravity') {
      engine.gravity.x = x;
      engine.gravity.y = y;
      for (const {body} of bodies.values()) M.Sleeping.set(body,false);
      return;
    }
    if (action === 'pausePhysics') { held = true; return; }
    if (action === 'resumePhysics') { held = false; last = performance.now(); return; }
    const entry = bodies.get(cls);
    if (!entry) return; // 削除済みの図形・物理の対象外の図形への命令は何もしない
    const {body,item} = entry;
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    if (entry.broken && action!=='reset') return;
    if (action in extra) return extra[action](entry,x,y,other);
    if (action==='damage') return damage(entry,x);
    if (action==='repair') return repair(entry);
    if (action==='cut') return cutRope(entry,bodies.get(other),x);
    if (action==='crack') return crack(entry,body.plugin.hit,true);
    if (action==='threshold') {entry.strength=0;entry.threshold=x;return;}
    if (action==='strength') {entry.strength=x;return;}
    if (action==='drag') return makeDraggable(entry);
    if (action==='explode') return explode(body,x,y);
    if (action==='break') return shatter(entry);
    if (action==='spring' || action==='rope') return connect(entry,bodies.get(other),action,x,y);
    if (action==='unlink') return unlink(entry);
    if (action==='fix' || action==='reset') entry.drop?.();
    if (action==='reset' && entry.broken) {
      entry.broken=false; entry.wasBroken=true;
      entry.el.hidden=false;
      entry.el.style.removeProperty('display');
      M.Composite.add(engine.world,body);
    }
    if (action === 'reset') {
      const was = !!entry.wasBroken; entry.wasBroken=false;
      restoreBase(entry);
      repair(entry,was);
      setFixed(body,item,item.fixed);
      M.Body.setPosition(body,{x:item.x,y:item.y});
      M.Body.setAngle(body,item.angle);
      M.Body.setVelocity(body,{x:0,y:0});
      M.Body.setAngularVelocity(body,0);
    } else if (action === 'fix' || action === 'release') {
      if (action === 'release') rendered.add(entry);
      setFixed(body,item,action === 'fix');
    } else if (!body.isStatic) {
      M.Sleeping.set(body,false);
      const v = action === 'kick' ? M.Body.getVelocity(body) : {x:0,y:0};
      // Blockly uses pixels per second. Matter uses pixels per 60 Hz step.
      M.Body.setVelocity(body,{x:v.x+x/60,y:v.y+y/60});
    }
  };
  // Matter は「ゆっくり寄りかかってくる物体」では眠っている物体を起こさない（衝撃が小さいため）。
  // そのせいでドミノなどが途中で止まるので、動いている物体に触れている眠った物体は起こす。
  function wakeLeaned() {
    for (const pair of engine.pairs.list) {
      if (!pair.isActive) continue;
      const a=pair.bodyA, b=pair.bodyB;
      if (a.isSleeping === b.isSleeping || a.isStatic || b.isStatic) continue;
      const mover=a.isSleeping?b:a, sleeper=a.isSleeping?a:b;
      if (mover.speed>.15 || mover.angularSpeed>.003) M.Sleeping.set(sleeper,false);
    }
  }
  let frame, last = performance.now(), remainder = 0;
  const step = 1000/120;
  // 読み取り専用の状態。ブロックの値取得とテストが使う（シミュレーション時間は実時間とは別）。
  let simTime = 0, simSteps = 0;
  const MAX_SUBSTEPS = 6;
  stage.wamPhysicsInfo = () => ({
    simTime, simSteps, debris: debris.size, links: links.size,
    awake: [...bodies.values()].filter(e => !e.body.isStatic && !e.body.isSleeping && !e.broken).length,
    bodies: Object.fromEntries([...bodies].map(([cls, e]) => [cls, {
      x: e.body.position.x, y: e.body.position.y, angle: e.body.angle,
      vx: e.body.velocity.x * 60, vy: e.body.velocity.y * 60, spin: e.body.angularVelocity * 60,
      mass: e.body.mass, massDyn: e.massDyn, verts: e.body.vertices.length, fixed: e.body.isStatic, sleeping: e.body.isSleeping, broken: !!e.broken,
      health: e.health, maxHealth: e.item.durability,
      lastSpeed: e.last?.speed||0, lastEnergy: e.last?.energy||0
    }]))
  });
  function tick(now) {
    const elapsed = Math.max(0,Math.min(50,now-last));
    last = now;
    if (!paused() && !held) {
      remainder += elapsed;
      while (remainder >= step) {
        // Extra end-to-end limit keeps the accumulated hinge stretch bounded.
        for (const {joint,type,length,a,b,chain} of links) {
          if (type!=='rope' || chain.cut) continue;
          const d=M.Vector.magnitude(M.Vector.sub(a.body.position,b.body.position));
          joint.stiffness=d>=length?1:0;
        }
        // 1ステップで「いちばん薄い物体の半分」以上進む物体があるときだけ、ステップを細かく刻む
        // （Matter には連続衝突判定が無いため。ふだんの動きでは刻まないので負荷は増えない）
        let fastest = 0, anyAwake = false, anySleeping = false;
        for (const {body} of bodies.values()) {
          if (body.isStatic) continue;
          if (body.isSleeping) { anySleeping = true; continue; }
          anyAwake = true;
          fastest = Math.max(fastest, body.speed);
        }
        const travel = fastest * step / (1000/60);
        const limit = Math.max(3, Math.min(thinnest, 40) * .5);
        const sub = travel > limit ? Math.min(MAX_SUBSTEPS, Math.ceil(travel/limit)) : 1;
        for (let k=0;k<sub;k++) M.Engine.update(engine,step/sub);
        if (locked.size) applyLocks();
        if (anyAwake && anySleeping && simSteps%4===0) wakeLeaned(); // 毎ステップは不要（30Hzで十分）
        simTime += step; simSteps++;
        for (const piece of debris) {
          piece.life-=step;
          if (piece.life<=0) removePiece(piece);
        }
        remainder -= step;
        resolveContacts();
      }
      for (const link of links) drawLink(link);
      for (const piece of debris) drawPiece(piece);
      for (const {el,body,item} of rendered) {
        el.style.translate = (body.position.x-item.x)+'px '+(body.position.y-item.y)+'px';
        el.style.rotate = (body.angle-item.angle)+'rad';
      }
    }
    frame = requestAnimationFrame(tick);
  }
  if (items.some(item=>!item.fixed)) frame = requestAnimationFrame(tick);
  return () => {
    active = false;
    cancelAnimationFrame(frame);
    listeners.abort();
    for (const entry of bodies.values()) entry.drop?.();
    overlay?.remove();
    for (const piece of debris) removePiece(piece);
    delete stage.wamPhysics;
    delete stage.wamPhysicsInfo;
  };
}

let stopWamPhysics, wamMatter;
function refreshWamPhysics(stage) {
  const hadPhysics = !!stopWamPhysics;
  stopWamPhysics?.();
  stopWamPhysics = null;
  if (!isInteractionPreviewActive()) {
    if (hadPhysics && typeof _previewPaused !== 'undefined' && _previewPaused) {
      _previewPaused = false;
      _syncPlayerUi(0);
    }
    return;
  }
  const items = wamBodies();
  if (!items.length) return;
  wamMatter ||= createWamMatter();
  stopWamPhysics = runWamPhysics(wamMatter,stage,items,()=>_previewPaused,wamMaterialTable(window._wamLastProgram));
}

function wamPhysicsScript(program) {
  const items = wamBodies();
  if (!items.length || (!items.some(i => !i.fixed) && !program.includes('.wamPhysics'))) return '';
  const data = JSON.stringify(items).replaceAll('<','\\u003c');
  const table = JSON.stringify(wamMaterialTable(program)).replaceAll('<','\\u003c');
  return ';(' + runWamPhysics + ')((' + createWamMatter + ')(),document.getElementById("mlc-stage"),' + data + ',undefined,' + table + ');';
}

// 「マテリアルを変更する」ブロックが使う素材の表。使う素材だけを入れる（書き出しの大きさを増やさない）。
// 書き出し先にはテクスチャ生成器が無いので、模様（css）はここで作って渡す。
function wamMaterialTable(program) {
  const kinds = new Set();
  const re = /"material"\s*,\s*"[^"]*"\s*,\s*"([a-z]+)"/g;
  let m;
  while ((m = re.exec(program || ''))) kinds.add(m[1]);
  const table = {};
  for (const kind of kinds) {
    if (!Object.hasOwn(wamMaterials, kind)) continue;
    const d = wamMaterials[kind];
    table[kind] = { bounce:d.bounce, friction:d.friction, density:d.density, strength:d.strength, fx:d.fx,
      css:kind === 'plain' ? null : wamTileCss({ kind, seed:32 }) };
  }
  return table;
}
