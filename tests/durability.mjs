import {openApp,openCoding} from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const {browser,page,errors}=await openApp(process.argv[2]);
page.setDefaultTimeout(5000);
page.on('pageerror',e=>console.error(e));
try {
  const {data}=JSON.parse(fs.readFileSync(new URL('../examples/material-lab.mlc',import.meta.url)));
  const ball=data.shapes.find(s=>s.type==='circle');
  data.docW=880;
  data.docH=640;
  const orb=(id,name,cx,cy,r,kind,fixed=false)=>({...ball,id,name,cx,cy,rx:r,ry:r,
    material:{kind,seed:32},physics:{...ball.physics,mode:fixed?'fixed':'dynamic'}});
  const label=(id,text,x,y,fontSize=16,color='#d9e6fb')=>({...data.shapes[0],id,name:text,text,x,y,
    fontSize,color,w:840-x,h:40});
  const pane=(id,name,x,kind)=>({...orb(id,name,x,400,40,kind,true),
    type:'rect',x,y:365,w:320,h:105,rr:6,sw:1,strokeColor:'#9deaff',
    physics:{mode:'fixed',density:.55,friction:.25,bounce:.04,damageMode:'energy',strength:150,durability:100,meter:true}});
  const button=(id,title,x,y)=>({...label(id,title,x,y,19,'#83efcf'),w:170});
  data.shapes=[
    label('heading','MATERIAL LAB    /    05     •     DURABILITY',32,20,16,'#75e1d5'),
    label('intro','衝撃を重ねて、壊れ方を比べよう',32,54,27),
    button('again','↻  最初に戻す',670,52),
    {...label('left','01    木材   /   球を落とす',52,132,19),w:350},
    {...label('right','02    ガラス   /   20ずつ削る',500,132,19),w:350},
    button('go','↓  球を落とす',52,507),
    button('hit','＋ 20 ダメージ',500,507),
    button('fix','修復',698,507),
    label('guide','残り40%と20%で欠け、0%で全壊します。全壊後は「最初に戻す」で復元できます。',32,571,15),
    {...orb('ball','鉄球',195,210,24,'steel',true),physics:{mode:'fixed',mass:4,bounce:.05,friction:.4,density:.95}},
    pane('wood','木材',52,'wood'),pane('glass','ガラス',500,'glass')
  ];
  await page.evaluate(d=>deserializeProject(d),data);
  async function edit(id){
    await page.evaluate(id=>{selected=shapes.find(s=>s.id===id);syncAll()},id);
    await page.click('#wm-open');
  }
  await edit('glass');
  await page.fill('#wam-material [name=durability]','100');
  await page.check('#wam-material [name=meter]');
  await page.click('#wam-material button[value=apply]');
  await page.waitForFunction(()=>!document.querySelector('#wam-material'));
  await openCoding(page);
  await page.locator('.blocklyTreeRow').filter({hasText:'物理演算'}).click();
  const saved=await page.evaluate(()=>{
    const chain=(x,y,...steps)=>{
      let block;
      for(const [type,fields] of steps.reverse()) {
        block={type,fields,...(block?{next:{block}}:{})};
      }
      Blockly.serialization.blocks.append({...block,x,y},mlcBlocklyWorkspace);
    };
    const cmd=(name,id,params={})=>['mlc_physics_'+name,{TARGET_EL:id,...params}];
    const click=id=>['mlc_when_click',{TRIGGER_EL:id}];
    chain(20,20,click('go'),cmd('reset','ball'),cmd('release','ball'));
    chain(20,180,click('hit'),cmd('damage','glass',{X:20}));
    chain(20,320,click('fix'),cmd('repair','glass'));
    chain(490,20,click('again'),...['ball','wood','glass'].map(id=>cmd('reset',id)));
    regenerateInteractionsFromBlockly();
    return serializeProject();
  });
  async function check(p) {
    const stage=p.locator('#mlc-stage');
    await p.waitForTimeout(200);
    const click=id=>stage.locator('.el-'+id).click();
    const glass=stage.locator('.el-glass');
    const hp=id=>stage.locator('.el-'+id+' meter').evaluate(m=>m.value);
    const mask=()=>glass.locator('.mlc-el-inner').evaluate(n=>n.style.clipPath);
    for(let n=1;n<=4;n++){
      await click('hit');
      assert.equal(await hp('glass'),100-20*n);
      assert.equal(await glass.locator('.wam-cracks path').count(),n);
      assert.equal(!!await mask(),n>=3);
    }
    assert(await stage.locator('[data-fragment-of="el-glass"]').count()>0);
    await click('fix');
    assert.equal(await hp('glass'),100);
    assert.equal(await mask(),'');
    assert.equal(await stage.locator('.wam-cracks,[data-fragment-of]').count(),0);
    for(let n=0;n<5;n++) await click('hit');
    await glass.waitFor({state:'hidden'});
    await click('again');
    assert.equal(await hp('glass'),100);
    await click('go');
    await p.waitForTimeout(850);
    const first=await hp('wood');
    assert(first>40 && first<100);
    await click('go');
    await p.waitForTimeout(850);
    const second=await hp('wood');
    console.log({first,second});
    assert(second<first && second>0);
    await click('again');
    assert.equal(await hp('wood'),100);
  }
  await page.click('#tab-canvas');
  await check(page);
  // Probe the physical polygon independently of the CSS mask.
  const hullChecks=await page.evaluate(()=>{
    const M=createWamMatter();
    const engine=M.Engine.create();
    const testMatter={...M,Engine:{...M.Engine,create:()=>engine}};
    const stage=document.createElement('div');
    stage.style.cssText='position:fixed;width:880px;height:640px;visibility:hidden';
    stage.innerHTML='<div class="el-glass"><div class="mlc-el-inner"></div></div>';
    document.body.append(stage);
    const item=wamBodies().find(i=>i.cls==='el-glass');
    const stop=runWamPhysics(testMatter,stage,[item]);
    const body=engine.world.bodies.find(b=>b.plugin.wamEntry);
    const probe=(x,y)=>M.Query.point([body],{x,y}).length;
    const before=probe(800,380);
    stage.wamPhysics('damage','el-glass',60);
    const chipped=probe(800,380),center=probe(660,410);
    stage.wamPhysics('repair','el-glass');
    const after=probe(800,380);
    stop();
    stage.remove();
    return [before,chipped,center,after];
  });
  assert.deepEqual(hullChecks,[1,0,1,1]);
  await page.reload();
  const html=await page.evaluate(async saved=>{
    deserializeProject(saved);
    await ensureBlocklyForCodegen();
    document.getElementById('proj-name').textContent='耐久力と部分破壊.mlc';
    return buildSiteHtml();
  },saved);
  await page.goto('about:blank');
  await page.setContent(html);
  await check(page);
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
  if(process.argv.includes('--export-demo')){
    fs.writeFileSync(new URL('../examples/durability.mlc',import.meta.url),JSON.stringify({name:'耐久力と部分破壊',data:saved},null,2));
    fs.writeFileSync(new URL('../examples/durability.html',import.meta.url),html);
  }
  console.log('PASS',process.argv[2]);
} finally {await browser.close()}
