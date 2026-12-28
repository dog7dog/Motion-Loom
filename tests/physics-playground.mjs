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
  data.docH=520;
  const orb=(id,name,cx,cy,r,kind,fixed=false)=>({...ball,id,name,cx,cy,rx:r,ry:r,
    material:{kind,seed:32},physics:{...ball.physics,mode:fixed?'fixed':'dynamic'}});
  const label=(id,text,x,y,fontSize=16,color='#d9e6fb')=>({...data.shapes[0],id,name:text,text,x,y,
    fontSize,color,w:840-x,h:40});
  data.shapes=[
    label('heading','PHYSICS   /   PLAYGROUND',32,18,16,'#75e1d5'),
    label('intro','ボールをつかんで投げよう',32,50,28),
    label('springLabel','バネ',135,112),label('ropeLabel','ロープ',380,112),
    label('freeLabel','フリー',670,112),
    label('guide','金属のボタンをクリックして爆発・破壊　 /　 Enter で復元　 /　 スペースで接続解除',32,460),
    orb('pinA','支点 A',155,166,12,'steel',true),orb('pinB','支点 B',410,166,12,'steel',true),
    orb('spring','ゴム',155,338,34,'rubber'),orb('rope','木材',410,338,34,'wood'),
    orb('free','氷',710,215,32,'ice'),orb('bomb','爆発ボタン',630,370,38,'steel',true)
  ];
  await page.evaluate(d=>deserializeProject(d),data);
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
    const links=[cmd('spring','pinA',{OTHER_EL:'spring',X:130,Y:2}),cmd('rope','pinB',{OTHER_EL:'rope',X:172})];
    const ids=['spring','rope','free'];
    chain(20,20,['mlc_when_load',{}],['mlc_physics_gravity',{X:0,Y:0}],...links,...ids.map(id=>cmd('drag',id)));
    chain(20,380,['mlc_when_click',{TRIGGER_EL:'bomb'}],cmd('explode','bomb',{X:550,Y:1050}),cmd('break','bomb'));
    chain(640,20,['mlc_when_key',{KEY:'Enter'}],...ids.concat('bomb').map(id=>cmd('reset',id)),...links);
    chain(640,440,['mlc_when_key',{KEY:' '}],cmd('unlink','pinA'),cmd('unlink','pinB'));
    regenerateInteractionsFromBlockly();
    return serializeProject();
  });
  async function check(p) {
    const stage=p.locator('#mlc-stage');
    const bomb=stage.locator('.el-bomb');
    const paths=stage.locator('svg path');
    await paths.first().waitFor({state:'attached'});
    await p.waitForTimeout(450);
    assert.equal(await paths.count(),2);
    const center=async id=>{
      const box=await stage.locator('.el-'+id).boundingBox();
      return {x:box.x+box.width/2,y:box.y+box.height/2};
    };
    const pin=await center('pinA');
    assert((await center('spring')).y-pin.y<162);
    const start=await center('free');
    await p.mouse.move(start.x,start.y);
    await p.mouse.down();
    for(let i=1;i<=8;i++){
      await p.mouse.move(start.x-i*14,start.y);
      await p.waitForTimeout(24);
    }
    const held=await center('free');
    assert(held.x<start.x-50);
    await p.mouse.up();
    await p.waitForTimeout(140);
    assert((await center('free')).x<held.x-20);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(150);
    await bomb.click();
    await bomb.waitFor({state:'hidden'});
    assert.equal(await stage.locator(':scope > div[style*="clip-path"]').count(),12);
    await p.waitForTimeout(240);
    assert((await center('free')).y<start.y-40);
    const a=await center('pinB'),b=await center('rope');
    assert(Math.hypot(a.x-b.x,a.y-b.y)<178);
    await p.keyboard.press('Space');
    assert.equal(await paths.count(),0);
    await p.keyboard.press('Enter');
    await bomb.waitFor();
    assert.equal(await paths.count(),2);
    assert.equal(await stage.locator(':scope > div[style*="clip-path"]').count(),0);
  }
  await page.click('#tab-canvas');
  await check(page);
  await page.reload();
  const html=await page.evaluate(async saved=>{
    deserializeProject(saved);
    await ensureBlocklyForCodegen();
    document.getElementById('proj-name').textContent='物理の遊び場.mlc';
    return buildSiteHtml();
  },saved);
  await page.goto('about:blank');
  await page.setContent(html);
  await check(page);
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
  if(process.argv.includes('--export-demo')){
    fs.writeFileSync(new URL('../examples/physics-playground.mlc',import.meta.url),JSON.stringify({name:'物理の遊び場',data:saved},null,2));
    fs.writeFileSync(new URL('../examples/physics-playground.html',import.meta.url),html);
  }
  console.log('PASS',process.argv[2]);
} finally {await browser.close()}
