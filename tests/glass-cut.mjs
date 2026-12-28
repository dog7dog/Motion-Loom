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
  const block={...orb('box','ガラス',440,160,34,'wood'),type:'rect',x:370,y:185,w:140,h:72,rr:5,
    physics:{mode:'dynamic',friction:.55,density:.25,bounce:.08,breakSpeed:0}};
  data.shapes=[
    label('heading','MATERIAL LAB    /    03     •     GLASS & IMPACT',32,18,16,'#75e1d5'),
    label('intro','ロープを切ってガラスを落とそう',32,50,26),
    {...label('cut','ロープを切る  ↗',634,24,17,'#75e1d5'),w:158},
    {...label('again','やり直す  ↻',634,64,17,'#75e1d5'),w:158},
    label('guide','スペースでロープを切る    /    Enter でもう一度',32,558),
    orb('pinA','支点 A',260,270,14,'steel',true),orb('pinB','支点 B',620,270,14,'steel',true),block
  ];
  await page.evaluate(d=>deserializeProject(d),data);
  await page.evaluate(()=>{selected=shapes.find(s=>s.id==='box');syncAll()});
  await page.click('#wm-open');
  await page.selectOption('#wam-material select[name=kind]','glass');
  const limit=page.locator('#wam-material input[name=breakSpeed]');
  assert.equal(await limit.inputValue(),'600');
  await limit.fill('470');
  await page.click('#wam-material button[value=apply]');
  await page.waitForFunction(()=>selected.physics.breakSpeed===470 && selected.material.kind==='glass');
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
    const cut=cmd('cut','pinA',{OTHER_EL:'pinB',X:50});
    const rope=cmd('rope','pinA',{OTHER_EL:'pinB',X:392});
    chain(20,20,['mlc_when_load',{}],cmd('threshold','box',{X:470}),rope);
    chain(20,150,['mlc_when_click',{TRIGGER_EL:'box'}],cmd('crack','box'));
    chain(20,280,['mlc_when_key',{KEY:'Enter'}],cmd('reset','box'),rope);
    chain(20,450,['mlc_when_key',{KEY:' '}],cut);
    chain(560,20,['mlc_when_click',{TRIGGER_EL:'cut'}],cut);
    chain(560,150,['mlc_when_click',{TRIGGER_EL:'again'}],cmd('reset','box'),rope);
    regenerateInteractionsFromBlockly();
    return serializeProject();
  });
  async function check(p) {
    const stage=p.locator('#mlc-stage');
    const box=stage.locator('.el-box');

    await p.waitForTimeout(3200);
    assert(await box.isVisible());
    const cracks=box.locator('.wam-cracks path');
    const count=await cracks.count();
    assert(count>0,'soft landing must crack glass');
    const rect=await box.boundingBox();
    await p.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
    assert.equal(await cracks.count(),count+1);
    const rope=stage.locator(':scope > svg path');
    await stage.locator('.el-cut').click();
    await p.waitForTimeout(250);
    assert.equal((await rope.getAttribute('d')).split('M').length,3);
    await box.waitFor({state:'hidden',timeout:2400});
    const pieces=stage.locator(':scope > div[style*="clip-path"]');
    assert(await pieces.count()>20);
    await stage.locator('.el-again').click();
    await box.waitFor();
    assert.equal(await cracks.count(),0);
    assert.equal(await pieces.count(),0);
    assert.equal((await rope.getAttribute('d')).split('M').length,2);
  }
  await page.click('#tab-canvas');
  await check(page);
  await page.reload();
  const html=await page.evaluate(async saved=>{
    deserializeProject(saved);
    await ensureBlocklyForCodegen();
    document.getElementById('proj-name').textContent='ガラスとロープ.mlc';
    return buildSiteHtml();
  },saved);
  await page.goto('about:blank');
  await page.setContent(html);
  await check(page);
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
  if(process.argv.includes('--export-demo')){
    fs.writeFileSync(new URL('../examples/glass-cut.mlc',import.meta.url),JSON.stringify({name:'ガラスとロープ',data:saved},null,2));
    fs.writeFileSync(new URL('../examples/glass-cut.html',import.meta.url),html);
  }
  console.log('PASS',process.argv[2]);
} finally {await browser.close()}
