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
  const block={...orb('box','木のブロック',440,160,34,'wood'),type:'rect',x:394,y:120,w:92,h:72,rr:5,
    physics:{mode:'dynamic',friction:.55,density:.18,bounce:.12}};
  data.shapes=[
    label('heading','MATERIAL LAB    /    02     •     ROPE & FRACTURE',32,18,16,'#75e1d5'),
    label('intro','木材をクリックして割ってみよう',32,50,26),
    {...label('cut','ロープを外す  ↗',634,24,17,'#75e1d5'),w:158},
    {...label('again','やり直す  ↻',634,64,17,'#75e1d5'),w:158},
    label('guide','スペースでロープを外す    /    Enter でもう一度',32,454),
    orb('pinA','支点 A',260,270,14,'steel',true),orb('pinB','支点 B',620,270,14,'steel',true),block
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
    const rope=cmd('rope','pinA',{OTHER_EL:'pinB',X:392});
    chain(20,20,['mlc_when_load',{}],rope);
    chain(20,150,['mlc_when_click',{TRIGGER_EL:'box'}],cmd('break','box'));
    chain(20,280,['mlc_when_key',{KEY:'Enter'}],cmd('reset','box'),rope);
    chain(20,450,['mlc_when_key',{KEY:' '}],cmd('unlink','pinA'));
    chain(560,20,['mlc_when_click',{TRIGGER_EL:'cut'}],cmd('unlink','pinA'));
    chain(560,150,['mlc_when_click',{TRIGGER_EL:'again'}],cmd('reset','box'),rope);
    regenerateInteractionsFromBlockly();
    return serializeProject();
  });
  async function check(p) {
    const stage=p.locator('#mlc-stage');
    const box=stage.locator('.el-box');

    // 待つ時間はシミュレーション時間で数える（負荷で実時間が伸びても結果が変わらない）
    const simNow=()=>p.evaluate(()=>document.getElementById('mlc-stage').wamPhysicsInfo().simTime);
    const simWait=async ms=>{const t=await simNow();await p.waitForFunction(([t,ms])=>document.getElementById('mlc-stage').wamPhysicsInfo().simTime>=t+ms,[t,ms],{timeout:30000})};
    await p.waitForFunction(()=>document.getElementById('mlc-stage')?.wamPhysicsInfo);
    await simWait(1400);
    const top=async()=> (await box.boundingBox()).y-(await stage.boundingBox()).y;
    // 傾いて着地すると外接矩形の上端が高くなる。落ちたかどうかは回転に依らない中心の高さで見る
    const centerY=async()=>{const b=await box.boundingBox();return b.y+b.height/2-(await stage.boundingBox()).y};
    const rest=await top();
    console.log('resting top',rest);
    assert(rest>240 && rest<365);
    const path=await stage.locator('svg path').getAttribute('d');
    assert(path.split('L').length>20);
    await stage.locator('.el-cut').click();
    await simWait(950);
    assert.equal(await stage.locator('svg path').count(),0);
    // 高さ72の箱が平らに床へ着いたとき 上端430 = 中心466。傾いて着地しても中心は同じ基準で比べられる
    assert(await centerY()>466,'箱が床まで落ちていない 中心Y='+await centerY());
    await stage.locator('.el-again').click();
    await simWait(1300);
    assert(await top()<365);
    const rect=await box.boundingBox();
    await p.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
    await box.waitFor({state:'hidden'});
    const pieces=stage.locator(':scope > div[style*="clip-path"]');
    const masks=await pieces.evaluateAll(nodes=>nodes.map(n=>n.style.clipPath));
    assert.equal(new Set(masks).size,16);
    assert(await pieces.first().evaluate(n=>n.style.backgroundImage.includes('data:image')));
    await p.keyboard.press('Enter');
    await box.waitFor();
    assert.equal(await pieces.count(),0);
  }
  await page.click('#tab-canvas');
  await check(page);
  await page.reload();
  const html=await page.evaluate(async saved=>{
    deserializeProject(saved);
    await ensureBlocklyForCodegen();
    document.getElementById('proj-name').textContent='ロープと木材.mlc';
    return buildSiteHtml();
  },saved);
  await page.goto('about:blank');
  await page.setContent(html);
  await check(page);
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
  if(process.argv.includes('--export-demo')){
    fs.writeFileSync(new URL('../examples/rope-fracture.mlc',import.meta.url),JSON.stringify({name:'ロープと木材',data:saved},null,2));
    fs.writeFileSync(new URL('../examples/rope-fracture.html',import.meta.url),html);
  }
  console.log('PASS',process.argv[2]);
} finally {await browser.close()}
