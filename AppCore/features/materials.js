// ══════════════════════════════════════════════════════════════
// マテリアル（素材）
//   16 種のプロシージャル素材。画像ファイルは使わず、シード値から同じ模様を再現する。
//   物理の値（反発・摩擦・密度・強度）は「演出用の相対値」で、実際の材料の数値ではない。
// ══════════════════════════════════════════════════════════════

// 素材の定義。bounce / friction / density は 0〜100（%）、strength は衝突エネルギーの相対値。
//   fx … 壊れ方（physics.js が使う）
//     cells   : 割れたときの破片の基本数（四角。円・楕円は cellsRound、なければ 75%）
//     sx      : 横方向の割れやすさ（小さいほど縦長の細い破片。木目の向き）
//     pull    : 衝突点の近くに集める破片の数
//     crack   : ひびの種類 radial(放射) / grain(木目方向) / chip(欠け) / dent(へこみ) / none
//     crackColor : ひびの色
//     pre     : 速度が強度の40%を超えたら、割れる前にひびが入る
//     clear   : 破片の背景を透明にする（元の塗りを引き継がず、テクスチャのみ）
//     life    : 破片が消えるまでのミリ秒
//     speed   : 破片の飛散の強さの倍率
const wamMaterials = {
  plain:   { name:'元の塗り',     group:'基本', bounce:20, friction:40, density:40, strength:100, color:'#888888', fx:{cells:16,sx:1,pull:4,crack:'radial',crackColor:'#edfcff',pre:false} },
  rubber:  { name:'ゴム',         group:'人工', bounce:86, friction:85, density:24, strength:450, color:'#dd3c4a', fx:{cells:16,sx:1,pull:4,crack:'none',speed:.8,life:2400} },
  steel:   { name:'金属',         group:'金属', bounce:18, friction:32, density:95, strength:600, color:'#a9b3c1', fx:{cells:16,sx:1,pull:4,crack:'dent',crackColor:'#1d2530',speed:.7,life:3600} },
  glass:   { name:'ガラス',       group:'鉱物', bounce:8,  friction:15, density:55, strength:50,  color:'#a9dff5', fx:{cells:32,cellsRound:32,sx:1,pull:4,crack:'radial',crackColor:'#edfcff',pre:true,clear:true} },
  wood:    { name:'木材',         group:'自然', bounce:34, friction:55, density:18, strength:130, color:'#ab602b', fx:{cells:16,sx:.32,pull:4,crack:'grain',crackColor:'#2a150a'} },
  ice:     { name:'氷',           group:'自然', bounce:12, friction:2,  density:22, strength:65,  color:'#77ccea', fx:{cells:16,sx:1,pull:4,crack:'radial',crackColor:'#ffffff',speed:1.05} },
  stone:   { name:'石材',         group:'鉱物', bounce:5,  friction:80, density:68, strength:240, color:'#70717a', fx:{cells:16,sx:1,pull:2,crack:'chip',crackColor:'#14141a',speed:.75,jitter:1} },
  concrete:{ name:'コンクリート', group:'鉱物', bounce:4,  friction:75, density:70, strength:200, color:'#8d8f90', fx:{cells:22,sx:1,pull:6,crack:'chip',crackColor:'#1a1a1a',speed:.7,jitter:1} },
  brick:   { name:'レンガ',       group:'鉱物', bounce:6,  friction:70, density:62, strength:150, color:'#a8553d', fx:{cells:8,sx:1,pull:3,crack:'chip',crackColor:'#2b130d',speed:.75,chunky:true} },
  plastic: { name:'プラスチック', group:'人工', bounce:55, friction:35, density:20, strength:180, color:'#3b82d6', fx:{cells:10,sx:1,pull:3,crack:'radial',crackColor:'#e8f1ff',speed:1} },
  ceramic: { name:'陶器',         group:'鉱物', bounce:10, friction:30, density:58, strength:70,  color:'#f1ece0', fx:{cells:30,sx:1,pull:5,crack:'radial',crackColor:'#3a2f25',pre:true,speed:1.2,thin:true} },
  paper:   { name:'紙',           group:'自然', bounce:5,  friction:60, density:6,  strength:25,  color:'#f2efe4', fx:{cells:8,sx:.5,pull:2,crack:'none',speed:.6,life:2000} },
  carbon:  { name:'カーボン',     group:'人工', bounce:25, friction:40, density:30, strength:420, color:'#2b2e34', fx:{cells:14,sx:.4,pull:3,crack:'grain',crackColor:'#8a93a3',speed:1} },
  marble:  { name:'大理石',       group:'鉱物', bounce:6,  friction:25, density:72, strength:110, color:'#ece9e4', fx:{cells:12,sx:1,pull:3,crack:'radial',crackColor:'#3b3b40',pre:true,speed:.9} },
  gold:    { name:'金',           group:'金属', bounce:12, friction:30, density:100,strength:480, color:'#e6b93a', fx:{cells:6,sx:1,pull:3,crack:'dent',crackColor:'#4b350a',speed:.6,life:3600} },
  copper:  { name:'銅',           group:'金属', bounce:14, friction:35, density:88, strength:440, color:'#c87a52', fx:{cells:6,sx:1,pull:3,crack:'dent',crackColor:'#3a1b0d',speed:.65,life:3600} },
  foam:    { name:'発泡スチロール', group:'人工', bounce:18, friction:55, density:3,  strength:18,  color:'#f5f5f5', fx:{cells:34,sx:1,pull:6,crack:'none',speed:.55,life:2200,crumble:true} }
};
// 従来の形（[名前, 反発, 摩擦, 密度]）も残す。ほかのコードやテストが参照している。
const wamPresets = Object.fromEntries(Object.entries(wamMaterials).map(([k,m]) => [k,[m.name,m.bounce,m.friction,m.density]]));
// Relative fracture energies for animation, not laboratory measurements.
const wamStrength = Object.fromEntries(Object.entries(wamMaterials).map(([k,m]) => [k,m.strength]));
const WAM_TILE = 160;
// 初期値（「初期値に戻す」と、保存時に省く値の基準）
const WAM_MAT_DEFAULT = { scale:1, contrast:1 };

// 保存形式 {kind, seed, color?, scale?, contrast?} を、すべて埋めた形にそろえる
function wamMatNormalize(mat) {
  if (!mat || !Object.hasOwn(wamMaterials,mat.kind) || mat.kind === 'plain') return null;
  const m = wamMaterials[mat.kind];
  const num = (v,def,lo,hi) => Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi,Math.max(lo,Number(v))) : def;
  return { kind:mat.kind, seed:mat.seed >>> 0,
    color:/^#[0-9a-f]{6}$/i.test(mat.color||'') ? mat.color.toLowerCase() : m.color,
    scale:num(mat.scale,1,.4,3), contrast:num(mat.contrast,1,0,1.8) };
}

// ── 乱数・ノイズ（どちらもシードから決まり、タイルの端がつながる）──
function wamRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
}
function wamLattice(random,nx,ny = nx) {
  const g = new Float32Array(nx*ny);
  for (let i=0;i<g.length;i++) g[i] = random();
  return (u,v) => {
    const x=u*nx, y=v*ny, x0=Math.floor(x), y0=Math.floor(y), fx=x-x0, fy=y-y0;
    const sx=fx*fx*(3-2*fx), sy=fy*fy*(3-2*fy);
    const X0=((x0%nx)+nx)%nx, Y0=((y0%ny)+ny)%ny, X1=(X0+1)%nx, Y1=(Y0+1)%ny;
    const a=g[Y0*nx+X0], b=g[Y0*nx+X1], c=g[Y1*nx+X0], d=g[Y1*nx+X1];
    return a+(b-a)*sx+(c-a)*sy+(a-b-c+d)*sx*sy;
  };
}
function wamFbm(random,base,octaves = 4) {
  const layers = Array.from({length:octaves},(_,i) => wamLattice(random,base*(1<<i)));
  return (u,v) => {
    let sum=0, amp=.5, total=0;
    for (let i=0;i<layers.length;i++) { sum += amp*layers[i](u,v); total += amp; amp *= .5; }
    return sum/total;
  };
}
// 周期的なボロノイ。{d1, d2} は最近傍・2番目の距離（0〜1 に正規化）、id は最近傍のセル番号
function wamVoronoi(random,cells) {
  const pts = [];
  for (let i=0;i<cells*cells;i++) pts.push([random(),random()]);
  return (u,v) => {
    const x=u*cells, y=v*cells, cx=Math.floor(x), cy=Math.floor(y);
    let d1=9, d2=9, id=0;
    for (let j=-1;j<=1;j++) for (let i=-1;i<=1;i++) {
      const X=cx+i, Y=cy+j;
      const p = pts[(((Y%cells)+cells)%cells)*cells + (((X%cells)+cells)%cells)];
      const dx=X+p[0]-x, dy=Y+p[1]-y, d=Math.sqrt(dx*dx+dy*dy);
      if (d<d1) { d2=d1; d1=d; id=(((Y%cells)+cells)%cells)*cells+(((X%cells)+cells)%cells); }
      else if (d<d2) d2=d;
    }
    return {d1, d2, id};
  };
}
const wamSmooth = (a,b,x) => { const t=Math.min(1,Math.max(0,(x-a)/(b-a))); return t*t*(3-2*t); };
const wamHex = c => [parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)];
const wamMix = (a,b,t) => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

// 素材ごとの「明るさ L(0〜1)・光沢 S(0〜1)・不透明度 A」を返す関数を作る。
// 色は基本色から 暗→中→明 の3色を作って割り当てる。
function wamTexturePainter(kind,random) {
  const TAU = Math.PI*2;
  const phase = random()*TAU;
  switch (kind) {
    case 'steel': case 'gold': case 'copper': {
      const streak = wamLattice(random,3,90), fine = wamLattice(random,8,160), blot = wamFbm(random,3,3);
      const shine = kind === 'gold' ? .42 : kind === 'copper' ? .34 : .3;
      return (u,v) => {
        const sheen = Math.cos(TAU*v+phase);
        const L = .5 + (streak(u,v)-.5)*.5 + (fine(u,v)-.5)*.16 + .17*sheen + (blot(u,v)-.5)*.2;
        const S = shine*Math.pow(Math.max(0,Math.cos(TAU*v+phase+.6)),7)*(.55+.45*streak(u,v));
        // 銅: 緑青（ろくしょう）が薄く浮く
        const patina = kind === 'copper' ? wamSmooth(.7,.86,blot(u,v)) * .3 : 0;
        return { L, S, A:1, over: patina ? [[96,168,146],patina] : null };
      };
    }
    case 'wood': {
      const warp = wamFbm(random,3,3), grain = wamLattice(random,4,120), pore = wamLattice(random,60,12), band = wamLattice(random,1,9);
      const rings = 5+Math.floor(random()*3);
      return (u,v) => {
        const w = warp(u,v);
        const ringV = Math.abs(Math.sin(Math.PI*(v*rings + w*1.8 + band(u,v)*.6)));
        const ring = Math.pow(ringV,2.4);
        const L = .62 - .3*(1-ring)*.9 + (grain(u,v)-.5)*.28 - (pore(u,v)>.86?.12:0) + (w-.5)*.1;
        return { L, S:.05*Math.pow(Math.max(0,Math.cos(TAU*v+phase)),8), A:1 };
      };
    }
    case 'glass': {
      const n = wamFbm(random,4,3);
      return (u,v) => {
        const hi = Math.pow(Math.max(0,Math.cos(TAU*(u+v)+phase)),26);
        const hi2 = Math.pow(Math.max(0,Math.cos(TAU*(u+v)*1+phase+1.1)),90)*.7;
        return { L:.72+(n(u,v)-.5)*.14, S:Math.min(1,hi*.85+hi2), A:.2+.12*n(u,v)+.5*Math.min(1,hi+hi2) };
      };
    }
    case 'ice': {
      const n = wamFbm(random,4,4), vor = wamVoronoi(random,6), bub = wamLattice(random,36);
      return (u,v) => {
        const c = vor(u,v), edge = 1 - wamSmooth(0,.07,c.d2-c.d1);
        const cloud = n(u,v);
        const bubble = bub(u,v) > .86 ? .35 : 0;
        return { L:.62+cloud*.3 - edge*.1, S:Math.min(1,edge*.55+bubble+.1*Math.pow(Math.max(0,Math.cos(TAU*(u-v)+phase)),20)), A:.78+.1*cloud };
      };
    }
    case 'stone': {
      const big = wamFbm(random,4,5), speck = wamLattice(random,80), mica = wamLattice(random,64);
      return (u,v) => ({ L:.5 + (big(u,v)-.5)*.75 + (speck(u,v)-.5)*.3 + .06*Math.cos(TAU*(u*3+v*2)+phase), S:mica(u,v)>.93?.5:0, A:1 });
    }
    case 'concrete': {
      const big = wamFbm(random,3,4), grain = wamLattice(random,120), pore = wamLattice(random,45);
      return (u,v) => ({ L:.55 + (big(u,v)-.5)*.5 + (grain(u,v)-.5)*.22 - (pore(u,v)<.1?.32:0), S:0, A:1 });
    }
    case 'brick': {
      const rows = 4, bw = .5, mortar = 4/WAM_TILE, grain = wamFbm(random,8,3), fine = wamLattice(random,100);
      const tone = Array.from({length:rows*2},() => random());
      return (u,v) => {
        const row = Math.floor(v*rows), off = (row%2) * bw/2;
        const uu = ((u + off) % 1 + 1) % 1, col = Math.floor(uu/bw);
        const fu = (uu - col*bw)/bw, fv = v*rows - row;
        const mx = Math.min(fu, 1-fu)*bw, my = Math.min(fv, 1-fv)/rows;
        const inMortar = mx < mortar/2 || my < mortar/2;
        if (inMortar) return { L:.62+(fine(u,v)-.5)*.2+(grain(u,v)-.5)*.15, S:0, A:1, over:[[188,184,176],.92] };
        const t = tone[row*2 + ((col + row)%2)];
        const edge = Math.min(mx - mortar/2, my - mortar/2);
        return { L:.5 + (t-.5)*.4 + (grain(u,v)-.5)*.4 + (fine(u,v)-.5)*.14 - .1*(1-wamSmooth(0,.012,edge)), S:0, A:1 };
      };
    }
    case 'plastic': {
      const n = wamLattice(random,60);
      return (u,v) => ({ L:.55+.13*Math.cos(TAU*v+phase)+(n(u,v)-.5)*.04, S:.2*Math.pow(Math.max(0,Math.cos(TAU*(u+v)+phase)),5)+.28*Math.pow(Math.max(0,Math.cos(TAU*(u+v)+phase+.5)),48), A:1 });
    }
    case 'ceramic': {
      const cloud = wamFbm(random,3,3), vor = wamVoronoi(random,5), spec = wamLattice(random,110);
      return (u,v) => {
        const c = vor(u,v), crackle = 1 - wamSmooth(0,.03,c.d2-c.d1);
        return { L:.86 + (cloud(u,v)-.5)*.16 - crackle*.3 - (spec(u,v)>.972?.34:0), S:.22*Math.pow(Math.max(0,Math.cos(TAU*(u+v)+phase)),8), A:1 };
      };
    }
    case 'paper': {
      const mottle = wamFbm(random,6,3), fine = wamLattice(random,140);
      // 繊維: 短い線をタイルの上にランダムに散らす（端でも回り込む）
      const fibers = new Float32Array(WAM_TILE*WAM_TILE);
      for (let k=0;k<160;k++) {
        let x = random()*WAM_TILE, y = random()*WAM_TILE, a = random()*TAU;
        const len = 6+random()*14, sign = random()<.5?-1:1;
        for (let i=0;i<len;i++) { x += Math.cos(a); y += Math.sin(a); a += (random()-.5)*.35;
          fibers[((Math.floor(y)%WAM_TILE+WAM_TILE)%WAM_TILE)*WAM_TILE + ((Math.floor(x)%WAM_TILE+WAM_TILE)%WAM_TILE)] += sign*.06; }
      }
      return (u,v,px,py) => ({ L:.86 + (mottle(u,v)-.5)*.1 + (fine(u,v)-.5)*.05 + fibers[py*WAM_TILE+px], S:0, A:1 });
    }
    case 'carbon': {
      const cell = 10, fine = wamLattice(random,160);
      return (u,v,px,py) => {
        const cx = Math.floor(px/cell), cy = Math.floor(py/cell), fx = (px%cell+.5)/cell, fy = (py%cell+.5)/cell;
        const warp = ((cx - cy)%4+4)%4 < 2;
        const round = Math.sin(Math.PI*(warp ? fx : fy));
        const L = .26 + .5*round*round + (fine(u,v)-.5)*.06 + (warp?.04:-.02);
        return { L, S:.32*Math.pow(Math.max(0,Math.cos(TAU*(u+v)+phase)),8)*round, A:1 };
      };
    }
    case 'marble': {
      const warp = wamFbm(random,3,4), cloud = wamFbm(random,2,3), warp2 = wamFbm(random,5,3);
      return (u,v) => {
        const w = warp(u,v), main = Math.abs(Math.sin(Math.PI*(u*2+v*1 + w*2.4)));
        const vein = 1 - wamSmooth(0,.13,main);
        const fineVein = 1 - wamSmooth(0,.03,Math.abs(Math.sin(Math.PI*(u*3-v*2 + warp2(u,v)*3.2))));
        return { L:.88 + (cloud(u,v)-.5)*.2 - vein*.62 - fineVein*.22*(0.5+cloud(u,v)), S:.14*Math.pow(Math.max(0,Math.cos(TAU*(u+v)+phase)),8), A:1 };
      };
    }
    case 'foam': {
      const vor = wamVoronoi(random,13), n = wamLattice(random,90);
      return (u,v) => {
        const c = vor(u,v), gap = 1 - wamSmooth(0,.17,c.d2-c.d1);
        const bead = 1 - wamSmooth(.15,.7,c.d1);
        return { L:.88 - gap*.5 + (bead-.5)*.22 + (n(u,v)-.5)*.08, S:0, A:1 };
      };
    }
    case 'rubber': default: {
      const n = wamFbm(random,4,3), fine = wamLattice(random,150);
      return (u,v) => {
        const dimple = Math.sin(TAU*u*20)*Math.sin(TAU*v*20);
        return { L:.5 + (n(u,v)-.5)*.14 + (fine(u,v)-.5)*.12 + dimple*.05, S:.05*Math.pow(Math.max(0,Math.cos(TAU*(u+v)+phase)),4), A:1 };
      };
    }
  }
}

// 同じ素材・シード・色・濃さのタイルは作り直さない。
const wamTiles = new Map();
const WAM_TILE_CACHE = 64;
function wamTile(mat) {
  const m = wamMatNormalize(mat);
  if (!m) return null;
  const key = [m.kind,m.seed,m.color,m.contrast].join(':');
  if (wamTiles.has(key)) { const hit = wamTiles.get(key); wamTiles.delete(key); wamTiles.set(key,hit); return hit; } // 最近使った順に保つ
  const n = WAM_TILE;
  const tile = document.createElement('canvas');
  tile.width = tile.height = n;
  const c = tile.getContext('2d'), img = c.createImageData(n,n);
  const random = wamRng(m.seed ^ (Array.from(m.kind).reduce((a,ch) => (a*31+ch.charCodeAt(0))>>>0,7)));
  const paint = wamTexturePainter(m.kind,random);
  const mid = wamHex(m.color), dark = wamMix(mid,[0,0,0],.5), light = wamMix(mid,[255,255,255],.42);
  let translucent = false;
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const px = paint(x/n,y/n,x,y);
    const L = Math.min(1,Math.max(0,.5+(px.L-.5)*m.contrast));
    const col = L<.5 ? wamMix(dark,mid,L*2) : wamMix(mid,light,(L-.5)*2);
    if (px.over) { const o = wamMix(col,px.over[0],px.over[1]); col[0]=o[0]; col[1]=o[1]; col[2]=o[2]; }
    const S = px.S*255*Math.min(1.4,m.contrast);
    if (px.A < .999) translucent = true;
    img.data.set([Math.min(255,col[0]+S),Math.min(255,col[1]+S),Math.min(255,col[2]+S),Math.round(255*px.A)],(y*n+x)*4);
  }
  c.putImageData(img,0,0);
  // 半透明のものは PNG、不透明のものは JPEG（小さくなる。書き出しの大きさも減る）
  const url = translucent ? tile.toDataURL('image/png') : tile.toDataURL('image/jpeg',.92);
  while (wamTiles.size >= WAM_TILE_CACHE) wamTiles.delete(wamTiles.keys().next().value);
  const result = { tile, url, translucent, key };
  wamTiles.set(key,result);
  return result;
}
// CSS の background 値（模様の大きさ = scale）
function wamTileCss(mat) {
  const t = wamTile(mat), m = wamMatNormalize(mat);
  return t ? 'url(' + t.url + ') center / ' + Math.round(WAM_TILE*m.scale) + 'px' : null;
}

function fillWamShape(dc,s) {
  if (!s.fill) return;
  const texture=wamTile(s.material);
  let paint=s.color;
  if (texture) {
    paint=dc.createPattern(texture.tile,'repeat');
    const matrix=new DOMMatrix();
    const k=wamMatNormalize(s.material).scale;
    if (s.type==='circle') matrix.translateSelf(s.cx,s.cy).rotateSelf(s.rot||0);
    paint.setTransform(matrix.translateSelf(-80*k,-80*k).scaleSelf(k));
  }
  dc.fillStyle=paint;
  dc.fill();
}

// ══════════════════════════════════════════════════════════════
// 「素材と物理演算」エディタ
//   素材 / 物理特性 / 破壊特性 の3つに分けた編集画面。
//   「適用」を押すまで作品は変わらない。キャンセル・×・Esc で変更を捨てる。
//   複数選択のときは、触った項目だけを全部の図形に反映する。
// ══════════════════════════════════════════════════════════════
const WM_MATERIAL_KEYS = ['kind','seed','color','scale','contrast'];
const WM_PHYSICS_DEFAULTS = { airDrag:1, rotate:true, autoBreak:true, cracks:true, chip:true, fragAmount:100, fragPower:100 };

function wmSliderRow(name,label,min,max,step,unit,hint) {
  return '<div class="wm-row" title="'+hint+'"><label for="wm-'+name+'-n">'+label+'</label>'
    + '<input name="'+name+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" aria-label="'+label+'">'
    + '<input id="wm-'+name+'-n" name="'+name+'-n" type="number" min="'+min+'" max="'+max+'" step="'+step+'" inputmode="decimal">'
    + '<span class="wm-unit">'+unit+'</span></div>';
}

function editWamMaterial() {
  // グループは1つの物体として動くので、メンバーの1つを選んでいてもグループ全員に設定する
  const picked=selectedGroupMembers();
  const targets=[...new Set(picked.flatMap(s=>s.groupId?getGroupMembers(s.groupId,true):[s]))];
  if (!targets.length) { setStatus('素材を設定する図形を選んでください'); return; }
  const source=selected && targets.includes(selected) ? selected : targets[0];
  const many=targets.length>1;
  const touched=new Set();
  const dlg=document.createElement('dialog');
  dlg.id='wam-material';
  dlg.setAttribute('aria-labelledby','wm-heading');
  dlg.innerHTML=`<form method="dialog">
    <header class="wm-head">
      <h2 id="wm-heading">素材と物理演算</h2>
      <span class="wm-count">${many?targets.length+'個を選択中（変更した項目だけ全部に反映）':(source.name||source.type)}</span>
      <button type="submit" value="cancel" formnovalidate class="wm-x" aria-label="閉じる（変更は破棄）" title="閉じる（変更は破棄）">×</button>
    </header>
    <div class="wm-body">
    <details open class="wm-sec"><summary>素材</summary>
      <p class="wm-help">図形の見た目を決めます。素材を選ぶと、その素材らしい物理の値も一緒に入ります。画像は使わず、模様はシード値から毎回同じものが作られます。</p>
      <div class="wm-top">
        <div class="wm-preview" aria-label="素材のプレビュー"><span class="wm-chip"></span></div>
        <div class="wm-fields">
          <div class="wm-row"><label for="wm-kind">素材</label><select id="wm-kind" name="kind">${Object.entries(wamMaterials).map(([k,m])=>'<option value="'+k+'">'+m.name+'</option>').join('')}</select></div>
          <div class="wm-row"><label for="wm-color">基本色</label><input id="wm-color" name="color" type="color"><button type="button" id="wm-color-reset" class="wm-mini" title="素材の標準の色に戻す">素材の色</button></div>
          ${wmSliderRow('scale','模様の大きさ',.4,3,.05,'倍','大きいほど模様が粗く、小さいほど細かくなります')}
          ${wmSliderRow('contrast','模様の濃さ',0,1.8,.05,'倍','0で模様のない一色、1が標準、大きいほどくっきりします')}
          <div class="wm-row"><label for="wm-seed">シード値</label><input id="wm-seed" name="seed" type="number" min="0" max="4294967295" required title="同じ素材・同じ値なら、いつも同じ模様になります"><button type="button" id="wm-random" class="wm-mini">ランダム生成</button></div>
        </div>
      </div>
      <p class="wm-help wm-plainonly" hidden>三角形・多角形・直線・文字・グループでは、模様は表示されません（図形の色のまま）。素材は、物理の値と壊れ方に使われます。</p>
      <div class="wm-grid" role="group" aria-label="素材の一覧"></div>
    </details>
    <details open class="wm-sec"><summary>物理特性</summary>
      <p class="wm-help">キャンバスタブで動くかどうかと、動き方の設定です。数値は演出のための相対値で、実際の材料の値ではありません。</p>
      <div class="wm-row"><label for="wm-mode">動き</label><select id="wm-mode" name="mode" title="なし=物理演算の対象外 / 落下する=重力で動く / 固定する=動かない足場"><option value="off">なし（物理演算しない）</option><option value="dynamic">落下する</option><option value="fixed">固定する（足場）</option></select></div>
      <div class="wm-note" hidden></div>
      <div class="wm-row"><label for="wm-mass">質量</label><input id="wm-mass" name="mass" type="number" min="0.01" max="10000" step="any" placeholder="自動" title="空欄で、面積と密度から自動で決まります"><span class="wm-unit">単位なし（空欄=自動）</span></div>
      ${wmSliderRow('density','密度',1,100,1,'%','重さの元です。大きいほど同じ大きさでも重くなります（質量を入力したときは無効）')}
      ${wmSliderRow('friction','摩擦',0,100,1,'%','大きいほど滑りにくくなります')}
      ${wmSliderRow('bounce','反発',0,100,1,'%','大きいほどよく跳ね返ります')}
      ${wmSliderRow('airDrag','空気抵抗',0,30,1,'%','大きいほど、落ちるときにゆっくりになります（1%が標準）')}
      <div class="wm-row"><label><input name="rotate" type="checkbox"> 回転する</label><span class="wm-unit">オフにすると、ぶつかっても転がりません</span></div>
    </details>
    <details open class="wm-sec"><summary>破壊特性</summary>
      <p class="wm-help">ぶつかったときに壊れるかどうかです。「耐久力」を設定すると、少しずつダメージが溜まり、ひび→欠け→全壊と進みます。</p>
      <div class="wm-row"><label><input name="autoBreak" type="checkbox"> 自動で壊れる</label><span class="wm-unit">オフなら、速度やエネルギーでは壊れません</span></div>
      <div class="wm-row"><label for="wm-damageMode">判定の方法</label><select id="wm-damageMode" name="damageMode"><option value="speed">衝突速度</option><option value="energy">質量と強度</option></select></div>
      <section id="wm-energy">
        <div class="wm-row"><label for="wm-strength">素材の強度</label><input id="wm-strength" name="strength" type="number" min="1" max="10000" required><span class="wm-unit">相対値（大きいほど壊れにくい）</span></div>
        <p class="wm-help wm-instant">質量は空欄で面積と密度から自動計算。衝突エネルギーが強度を超えるほど細かく割れます。ガラスは強度の40%からひびが入ります。</p>
      </section>
      <section id="wm-speed">
        <div class="wm-row"><label for="wm-breakSpeed">壊れる速度</label><input id="wm-breakSpeed" name="breakSpeed" type="number" min="0" max="5000" required><span class="wm-unit">px/秒（0で壊れない）</span></div>
        <p class="wm-help wm-instant">衝突速度が設定値以上で破壊します。ガラスは設定値の40%からひびが入ります。</p>
      </section>
      <div class="wm-row"><label for="wm-durability">耐久力</label><input id="wm-durability" name="durability" type="number" min="0" max="10000" required><span class="wm-unit">0=一撃で壊れる</span></div>
      <div class="wm-row"><label><input name="meter" type="checkbox"> 耐久力ゲージを表示</label><span class="wm-unit">図形の上に残りが出ます</span></div>
      <p class="wm-help">耐久力が1以上なら蓄積します。残り80%・60%で亀裂、40%・20%で欠け、0で全壊。基準の衝突で100ダメージです。</p>
      <div class="wm-row"><label><input name="cracks" type="checkbox"> 亀裂を入れる</label><span class="wm-unit">素材ごとの形で表示します</span></div>
      <div class="wm-row"><label><input name="chip" type="checkbox"> 部分的に欠ける</label><span class="wm-unit">欠けた形で当たり判定も変わります</span></div>
      ${wmSliderRow('fragAmount','破片の量',25,300,5,'%','壊れたときに出る破片の数の倍率です')}
      <div class="wm-row" title="空欄にすると素材ごとの標準の寿命になります"><label for="wm-fragLife">破片の寿命</label><input id="wm-fragLife" name="fragLife" type="number" min="0.5" max="20" step="0.5" placeholder="素材標準"><span class="wm-unit">秒（空欄=素材標準）</span></div>
      ${wmSliderRow('fragPower','破片の飛散強度',25,300,5,'%','大きいほど破片が勢いよく飛び散ります')}
    </details>
    </div>
    <footer><button type="button" id="wm-reset" class="wm-mini" title="この図形の素材と物理の設定を、素材の標準の値に戻す">初期値に戻す</button><span class="wm-spacer"></span><button value="cancel" formnovalidate>キャンセル</button><button value="apply" class="wm-apply">適用</button></footer>
  </form>`;
  document.body.append(dlg);
  const f=dlg.querySelector('form').elements;
  const pairs=['scale','contrast','density','friction','bounce','airDrag','fragAmount','fragPower'];
  const p0=source.physics||{};
  const m0=wamMatNormalize(source.material);

  // 値を画面へ入れる（スライダーと数値欄の両方へ）
  const put=(name,v)=>{ if (f[name]) f[name].value=v; if (f[name+'-n']) f[name+'-n'].value=v; };
  const presetPhysics=kind=>{
    const m=wamMaterials[kind]||wamMaterials.plain;
    put('bounce',m.bounce); put('friction',m.friction); put('density',m.density);
    f.strength.value=m.strength; f.breakSpeed.value=kind==='glass'?600:0;
  };
  const fill=()=>{
    f.kind.value=Object.hasOwn(wamMaterials,source.material?.kind)?source.material.kind:'plain';
    f.seed.value=source.material ? source.material.seed>>>0 : 32;
    f.color.value=m0?m0.color:wamMaterials.plain.color;
    put('scale',m0?m0.scale:1); put('contrast',m0?m0.contrast:1);
    f.mode.value=p0.mode||'off';
    presetPhysics(f.kind.value);
    f.durability.value=p0.durability||0;
    f.meter.checked=!!p0.meter;
    f.mass.value=p0.mass||'';
    f.damageMode.value=p0.damageMode==='energy'?'energy':'speed';
    if (p0.strength) f.strength.value=p0.strength;
    if (p0.breakSpeed!=null) f.breakSpeed.value=p0.breakSpeed;
    for (const k of ['bounce','friction','density']) if (p0[k]!=null) put(k,Math.round(p0[k]*100));
    put('airDrag',p0.airDrag??WM_PHYSICS_DEFAULTS.airDrag);
    f.rotate.checked=p0.rotate!==false; f.autoBreak.checked=p0.autoBreak!==false;
    f.cracks.checked=p0.cracks!==false; f.chip.checked=p0.chip!==false;
    put('fragAmount',p0.fragAmount??100); put('fragPower',p0.fragPower??100);
    f.fragLife.value=p0.fragLife??'';
  };
  if (targets.some(s=>s.sticky)) f.mode.disabled=true;

  const material=()=>({kind:f.kind.value,seed:Number(f.seed.value)>>>0,
    color:f.color.value,scale:Number(f['scale-n'].value)||1,contrast:Number(f['contrast-n'].value)});
  const grid=dlg.querySelector('.wm-grid');
  const thumbs=new Map();
  for (const [k,m] of Object.entries(wamMaterials)) {
    const b=document.createElement('button');
    b.type='button'; b.className='wm-card'; b.dataset.kind=k; b.title=m.name+'（'+m.group+'）';
    b.innerHTML='<span class="wm-thumb"></span><span class="wm-name">'+m.name+'</span>';
    b.onclick=()=>{ f.kind.value=k; f.kind.dispatchEvent(new Event('change',{bubbles:true})); };
    thumbs.set(k,b.firstChild);
    grid.append(b);
  }
  // サムネイルは1つずつ、画面が止まらないように順に作る
  (function paintThumbs(list=[...thumbs]){
    const t0=performance.now();
    while (list.length && performance.now()-t0<12) {
      const [k,el]=list.shift();
      const css=k==='plain'?null:wamTileCss({kind:k,seed:32});
      el.style.background=css?css.replace(/center \/ \d+px/,'center / 80px'):wamMaterials.plain.color;
    }
    if (list.length && dlg.isConnected) requestAnimationFrame(()=>paintThumbs(list));
  })();

  function update() {
    const mat=material();
    const css=f.kind.value==='plain'?null:wamTileCss(mat);
    const pv=dlg.querySelector('.wm-preview');
    pv.style.background=css||source.color||wamMaterials.plain.color;
    pv.querySelector('.wm-chip').style.background=css||source.color||wamMaterials.plain.color;
    grid.querySelectorAll('.wm-card').forEach(b=>b.classList.toggle('on',b.dataset.kind===f.kind.value));
    dlg.querySelector('.wm-plainonly').hidden=targets.every(s=>['rect','circle'].includes(s.type) && !s.groupId);
    const hasTex=f.kind.value!=='plain';
    for (const n of ['color','scale','contrast','seed']) { f[n].disabled=!hasTex; if (f[n+'-n']) f[n+'-n'].disabled=!hasTex; }
    f['wm-random'].disabled=f['wm-color-reset'].disabled=!hasTex;
    const off=f.mode.disabled || f.mode.value==='off';
    const fixed=f.mode.value==='fixed';
    const energy=f.damageMode.value==='energy';
    const dur=Number(f.durability.value)>0;
    dlg.querySelectorAll('.wm-instant').forEach(node=>node.hidden=dur);
    // 物理が「なし」のときは、物理・破壊の欄を使えなくして理由を出す
    const note=dlg.querySelector('.wm-note');
    note.hidden=!off;
    note.textContent=f.mode.disabled?'画面に貼り付く図形は、物理演算の対象外です。':'「動き」を「落下する」か「固定する」にすると、下の設定が使えます。';
    const physKeys=['mass','density','friction','bounce','airDrag','rotate','autoBreak','damageMode','strength','breakSpeed','durability','meter','cracks','chip','fragAmount','fragLife','fragPower'];
    for (const n of physKeys) { if (f[n]) f[n].disabled=off; if (f[n+'-n']) f[n+'-n'].disabled=off; }
    f.density.disabled=f['density-n'].disabled=off || fixed || f.mass.value!=='';
    f.mass.disabled=off; // 固定中でも入れられる（固定を解除したときに効く）
    f.strength.disabled=off || !energy; f.breakSpeed.disabled=off || energy;
    f.meter.disabled=off || !dur;
    dlg.querySelector('#wm-energy').hidden=!energy;
    dlg.querySelector('#wm-speed').hidden=energy;
    const b=getBounds(source), area=b.w*b.h*(source.type==='circle'?Math.PI/4:1);
    f.mass.placeholder=!many?'自動 ≈ '+(area*Number(f.density.value)/10000).toFixed(2):'図形ごとに自動';
    f.fragLife.disabled=off; 
  }
  // スライダーと数値欄を同期。範囲外の数値は端に丸める
  for (const name of pairs) {
    const range=f[name], num=f[name+'-n'];
    range.addEventListener('input',()=>{ num.value=range.value; });
    num.addEventListener('input',()=>{ const v=Number(num.value); if (Number.isFinite(v)&&num.value!=='') range.value=v; });
    num.addEventListener('change',()=>{ const v=Number(num.value); num.value=Number.isFinite(v)&&num.value!==''?Math.min(Number(num.max),Math.max(Number(num.min),v)):range.value; range.value=num.value; update(); });
  }
  fill();
  update();
  f.kind.addEventListener('change',()=>{
    presetPhysics(f.kind.value);
    f.color.value=(wamMaterials[f.kind.value]||wamMaterials.plain).color;
    for (const n of ['bounce','friction','density','strength','breakSpeed','color']) touched.add(n);
    update();
  });
  dlg.addEventListener('input',e=>{ const n=(e.target.name||'').replace(/-n$/,''); if (n) touched.add(n); update(); });
  dlg.addEventListener('change',e=>{ const n=(e.target.name||'').replace(/-n$/,''); if (n) touched.add(n); update(); });
  f['wm-random'].onclick=()=>{ f.seed.value=Math.floor(Math.random()*100000); touched.add('seed'); update(); };
  f['wm-color-reset'].onclick=()=>{ f.color.value=(wamMaterials[f.kind.value]||wamMaterials.plain).color; touched.add('color'); update(); };
  f['wm-reset'].onclick=()=>{
    // 素材と物理を、図形の元の状態ではなく「素材の標準」に戻す
    const kind=f.kind.value;
    f.seed.value=32; put('scale',1); put('contrast',1);
    f.color.value=(wamMaterials[kind]||wamMaterials.plain).color;
    presetPhysics(kind);
    f.mass.value=''; f.damageMode.value='speed'; put('airDrag',1); put('fragAmount',100); put('fragPower',100); f.fragLife.value='';
    f.rotate.checked=f.autoBreak.checked=f.cracks.checked=f.chip.checked=true;
    f.durability.value=0; f.meter.checked=false;
    for (const n of [...WM_MATERIAL_KEYS,'bounce','friction','density','strength','breakSpeed','mass','damageMode','airDrag','fragAmount','fragPower','fragLife','rotate','autoBreak','cracks','chip','durability','meter']) touched.add(n);
    update();
  };
  dlg.onkeydown=e=>e.stopPropagation();
  dlg.onclose=()=>{
    dlg.remove();
    if (dlg.returnValue!=='apply' || !targets.every(s=>shapes.includes(s))) return;
    saveState();
    const use=n=>!many || touched.has(n);
    const num=n=>Number(f[n].value);
    for (const s of targets) {
      // 素材
      if (WM_MATERIAL_KEYS.some(use)) {
        if (f.kind.value==='plain') delete s.material;
        else {
          const prev=wamMatNormalize(s.material)||{};
          const mat={kind:use('kind')?f.kind.value:s.material.kind,seed:use('seed')?(Number(f.seed.value)>>>0):(s.material?.seed>>>0)};
          const color=use('color')?f.color.value:prev.color, scale=use('scale')?num('scale-n'):prev.scale, contrast=use('contrast')?num('contrast-n'):prev.contrast;
          if (color && color.toLowerCase()!==wamMaterials[mat.kind].color) mat.color=color.toLowerCase();
          if (scale && scale!==1) mat.scale=Math.round(scale*100)/100;
          if (contrast!=null && contrast!==1) mat.contrast=Math.round(contrast*100)/100;
          s.material=mat; if (['rect','circle'].includes(s.type) && !s.groupId) s.fill=true;
        }
      }
      if (f.mode.disabled) continue;
      // 物理
      if (use('mode') && f.mode.value==='off') { delete s.physics; continue; }
      if (!s.physics && f.mode.value==='off') continue;
      const p=s.physics=s.physics||{mode:f.mode.value};
      if (use('mode')) p.mode=f.mode.value;
      const set=(key,value,keep)=>{ if (!use(key)) return; if (keep) p[key]=value; else delete p[key]; };
      for (const k of ['bounce','friction','density']) set(k,num(k+'-n')/100,true);
      set('breakSpeed',num('breakSpeed'),true);
      set('durability',num('durability'),num('durability')>0);
      set('meter',f.meter.checked,num('durability')>0 && f.meter.checked);
      set('mass',num('mass'),f.mass.value!=='');
      if (use('damageMode')||use('strength')) {
        if (f.damageMode.value==='energy') { p.damageMode='energy'; p.strength=num('strength'); }
        else { delete p.damageMode; delete p.strength; }
      }
      set('airDrag',num('airDrag-n'),num('airDrag-n')!==1);
      set('rotate',false,!f.rotate.checked);
      set('autoBreak',false,!f.autoBreak.checked);
      set('cracks',false,!f.cracks.checked);
      set('chip',false,!f.chip.checked);
      set('fragAmount',num('fragAmount-n'),num('fragAmount-n')!==100);
      set('fragPower',num('fragPower-n'),num('fragPower-n')!==100);
      set('fragLife',num('fragLife'),f.fragLife.value!=='');
    }
    syncAll();
  };
  dlg.showModal();
}
