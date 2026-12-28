import {openApp,openCoding} from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const {browser,page,errors}=await openApp(process.argv[2]);
page.setDefaultTimeout(5000);
page.on('pageerror',e=>console.error(e));
try {
  const {data}=JSON.parse(fs.readFileSync(new URL('../examples/material-lab.mlc',import.meta.url)));
  const ball=data.shapes.find(s=>s.type==='circle');
  Object.assign(ball,{id:'ball',cx:130,cy:200,rx:40,ry:40});
  ball.physics.mode='fixed';
  data.docW=640;
  data.docH=360;
  data.shapes=[ball,...['ボールをクリックして発射','右の壁で停止  /  Enter でリセット'].map((text,i)=>({
    ...data.shapes[0],text,name:text,id:'caption'+i,x:32,y:24+i*40,w:570,h:40,fontSize:i?18:26
  }))];
  await page.evaluate(d=>deserializeProject(d),data);
  await openCoding(page);
  await page.locator('.blocklyTreeRow').filter({hasText:'物理演算'}).click();
  const saved=await page.evaluate(()=>{
    const target={TARGET_EL:'ball'};
    const trigger={TRIGGER_EL:'ball'};
    const chain=(x,y,...steps)=>{
      let block;
      for(const [type,fields] of steps.reverse()) {
        block={type,fields,...(block?{next:{block}}:{})};
      }
      Blockly.serialization.blocks.append({...block,x,y},mlcBlocklyWorkspace);
    };
    chain(20,20,['mlc_when_load',{}],['mlc_physics_gravity',{X:0,Y:0}]);
    chain(20,140,['mlc_when_click',trigger],['mlc_physics_release',target],
      ['mlc_physics_velocity',{...target,X:450,Y:0}],['mlc_physics_kick',{...target,X:350,Y:0}]);
    chain(20,360,['mlc_when_collision',trigger],['mlc_physics_fix',target]);
    chain(20,480,['mlc_when_key',{KEY:'Enter'}],['mlc_physics_reset',target]);
    regenerateInteractionsFromBlockly();
    return serializeProject();
  });
  async function check(p) {
    const ball=p.locator('#mlc-stage .el-ball');
    await ball.waitFor();
    await p.waitForTimeout(220);
    const start=await ball.boundingBox();
    await ball.click();
    await p.waitForFunction(()=>parseFloat(document.querySelector('#mlc-stage .el-ball').style.translate)>460,null,{timeout:2300});
    await p.waitForTimeout(220);
    const end=await ball.boundingBox();
    assert(Math.abs(end.y-start.y)<2 && Math.abs(end.x-start.x-470)<5,JSON.stringify({start,end}));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    assert(Math.abs((await ball.boundingBox()).x-start.x)<1);
  }
  await page.click('#tab-canvas');
  await check(page);
  await page.reload();
  const html=await page.evaluate(async saved=>{
    deserializeProject(saved);
    await ensureBlocklyForCodegen();
    document.getElementById('proj-name').textContent='物理ブロック.mlc';
    return buildSiteHtml();
  },saved);
  await page.goto('about:blank');
  await page.setContent(html);
  await check(page);
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
  if(process.argv.includes('--export-demo')){
    fs.writeFileSync(new URL('../examples/physics-blocks.mlc',import.meta.url),JSON.stringify({name:'物理ブロック',data:saved},null,2));
    fs.writeFileSync(new URL('../examples/physics-blocks.html',import.meta.url),html);
  }
  console.log('PASS',process.argv[2]);
} finally {await browser.close()}
