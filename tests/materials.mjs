import {openApp,drag} from './lib.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {page:p,browser,errors}=await openApp(process.argv[2]);
p.setDefaultTimeout(5000);
p.on('pageerror',e=>console.error(e.message));
try {
  const sample=JSON.parse(fs.readFileSync(new URL('../examples/material-lab.mlc',import.meta.url)));
  const demo=await p.evaluate(data=>{
    deserializeProject(data);
    document.getElementById('proj-name').textContent='素材の実験.mlc';
    return {count:wamBodies().length,html:buildSiteHtml()};
  },sample.data);
  assert.equal(demo.count,6);
  const viewer=await p.context().newPage();
  await viewer.setContent(demo.html);
  await viewer.waitForFunction(()=>document.querySelectorAll('#mlc-stage > [style*="translate"]').length===5,null,{timeout:3000});
  await viewer.close();
  if(process.argv.includes('--export-demo')) fs.writeFileSync(new URL('../examples/material-lab.html',import.meta.url),demo.html);
  await p.evaluate(()=>_createNewProject(1280,720));
  assert(!(await p.evaluate(()=>buildSiteHtml())).includes('createWamMatter'));
  for (const [tool,kind,mode,box] of [
    ['rect','wood','fixed',[60,270,450,300]],
    ['circle','rubber','dynamic',[160,50,220,110]]
  ]) {
    await p.click('[data-tool='+tool+']');
    await drag(p,...box);
    await p.click('#wm-open');
    await p.selectOption('#wam-material select[name=kind]',kind);
    await p.selectOption('#wam-material select[name=mode]',mode);
    await p.click('#wam-material button[value=apply]');
    await p.waitForFunction(k=>shapes.at(-1)?.material?.kind===k,kind);
  }
  const saved=await p.evaluate(()=>JSON.stringify(serializeProject()));
  await p.evaluate(async s=>{await deserializeProject(JSON.parse(s))},saved);
  assert.deepEqual(await p.evaluate(()=>shapes.map(s=>s.physics.mode)),['fixed','dynamic']);
  const html=await p.evaluate(()=>buildSiteHtml());
  const distance=()=>p.evaluate(()=>parseFloat(document.querySelector('#mlc-stage').children[1].style.translate.split(' ')[1] || '0'));
  async function check(){
    await p.waitForFunction(()=>document.querySelector('#mlc-stage').children[1]?.style.translate);
    const delta=await p.evaluate(()=>{const [a,b]=document.querySelector('#mlc-stage').children;return a.offsetTop-b.offsetTop-b.offsetHeight});
    const {max,bounced}=await p.evaluate(async ()=>{
      let max=0,bounced=false;
      for(let i=0;i<120;i++){
        await new Promise(requestAnimationFrame);
        const el=document.querySelector('#mlc-stage').children[1];
        const y=parseFloat(el.style.translate.split(' ')[1] || '0');
        if(y<max-10) bounced=true;
        max=Math.max(max,y);
      }
      return {max,bounced};
    });
    console.log({max,delta,bounced});
    assert(Math.abs(max-delta)<6 && bounced);
    assert(await p.evaluate(()=>getComputedStyle(document.querySelector('#mlc-stage .mlc-el-inner')).backgroundImage.includes('data:image')));
  }
  await p.click('#tab-canvas');
  await check();
  await p.evaluate(()=>previewTogglePlay());
  const y=await distance();
  await p.waitForTimeout(150);
  assert.equal(await distance(),y);
  await p.click('#tab-design');
  assert(await p.evaluate(()=>!stopWamPhysics));
  await p.goto('about:blank');
  await p.setContent(html);
  await check();
  assert.deepEqual(errors.filter(e=>e.startsWith('pageerror')),[]);
} finally {await browser.close()}
