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
  data.shapes=[
    label('heading','MATERIAL LAB    /    04     •     MASS & STRENGTH',28,20,15,'#75e1d5'),
    label('intro','同じ高さ、違う割れ方',28,53,28),
    {...label('go','▶  落とす',545,53,20,'#75e1d5'),w:120},
    {...label('again','↻  元に戻す',695,53,20,'#75e1d5'),w:140},
    label('guide','左の2列で質量の差を、中央の2列で強度の差を比べてみよう。',28,575)
  ];
  const cases=[[3,50],[12,50],[12,500],[30,50]];
  cases.forEach(([mass,strength],i)=>{
    const x=125+210*i;
    data.shapes.push(
      label('m'+i,'質量  '+mass,x-66,130,20,'#f0f6ff'),
      label('s'+i,'ガラス強度  '+strength,x-66,163,15,'#8edbf0'),
      {...orb('ball'+i,'球 '+(i+1),x,238,29,'steel',true),
        physics:{mode:'fixed',density:.95,friction:.45,bounce:.1,mass}},
      {...orb('pane'+i,'ガラス '+(i+1),x,444,30,'glass',true),
        type:'rect',x:x-85,y:427,w:170,h:34,rr:4,sw:1,strokeColor:'#90ebff',
        physics:{mode:'fixed',density:.55,friction:.15,bounce:.08,damageMode:'energy',strength}},
      {...label('n'+i,['軽い球','重い球','強化ガラス','さらに重い球'][i],x-66,495,17),w:165}
    );
  });
  await page.evaluate(d=>deserializeProject(d),data);
  async function edit(id){
    await page.evaluate(id=>{selected=shapes.find(s=>s.id===id);syncAll()},id);
    await page.click('#wm-open');
  }
  await edit('ball0');
  await page.fill('#wam-material [name=mass]','3');
  await page.click('#wam-material button[value=apply]');
  await page.waitForFunction(()=>selected.physics.mass===3);
  await edit('pane0');
  await page.selectOption('#wam-material [name=kind]','wood');
  assert.equal(await page.inputValue('#wam-material [name=strength]'),'130');
  await page.selectOption('#wam-material [name=kind]','glass');
  assert.equal(await page.inputValue('#wam-material [name=strength]'),'50');
  await page.selectOption('#wam-material [name=damageMode]','energy');
  await page.click('#wam-material button[value=apply]');
  await page.waitForFunction(()=>selected.physics.strength===50);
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
    const ids=[0,1,2,3];
    chain(20,20,['mlc_when_click',{TRIGGER_EL:'go'}],cmd('strength','pane2',{X:500}),
      ...ids.map(i=>cmd('release','ball'+i)));
    chain(520,20,['mlc_when_click',{TRIGGER_EL:'again'}],
      ...ids.flatMap(i=>[cmd('reset','ball'+i),cmd('reset','pane'+i)]));
    regenerateInteractionsFromBlockly();
    return serializeProject();
  });
  async function check(p) {
    const stage=p.locator('#mlc-stage');
    await p.waitForTimeout(200);
    await stage.locator('.el-go').click();
    await stage.locator('.el-pane1').waitFor({state:'hidden',timeout:2200});
    await p.waitForTimeout(180);
    assert(await stage.locator('.el-pane0').isVisible());
    assert(await stage.locator('.el-pane0 .wam-cracks').count());
    assert(await stage.locator('.el-pane2').isVisible());
    assert.equal(await stage.locator('.el-pane2 .wam-cracks').count(),0);
    const pieces=i=>stage.locator('[data-fragment-of="el-pane'+i+'"]').count();
    const normal=await pieces(1),heavy=await pieces(3);
    console.log({normal,heavy});
    assert(normal>0 && heavy>normal);
    await stage.locator('.el-again').click();
    await stage.locator('.el-pane1').waitFor();
    assert.equal(await stage.locator('[data-fragment-of], .wam-cracks').count(),0);
  }
  await page.click('#tab-canvas');
  await check(page);
  await page.reload();
  const html=await page.evaluate(async saved=>{
    deserializeProject(saved);
    await ensureBlocklyForCodegen();
    document.getElementById('proj-name').textContent='質量と強度.mlc';
    return buildSiteHtml();
  },saved);
  await page.goto('about:blank');
  await page.setContent(html);
  await check(page);
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
  if(process.argv.includes('--export-demo')){
    fs.writeFileSync(new URL('../examples/mass-strength.mlc',import.meta.url),JSON.stringify({name:'質量と強度',data:saved},null,2));
    fs.writeFileSync(new URL('../examples/mass-strength.html',import.meta.url),html);
  }
  console.log('PASS',process.argv[2]);
} finally {await browser.close()}
