// Same-frame A/B of the seat crease normal: one parked scene, the crease depth uniform switched between captures.
//   node tests/seat-crease-ab.mjs [--quest]      (NIGHT_DRIVE_URL defaults to http://127.0.0.1:5196/, serve.mjs over dist/)
// Writes evidence/seat-crease/<view>-<depth>.png and evidence/seat-crease/report.json.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/',quest=process.argv.includes('--quest');
const out='evidence/seat-crease';await fs.mkdir(out,{recursive:true});
const VIEWS=[
  {name:'passenger-cushion',rot:[-.62,-1.55],zoom:2.2},
  {name:'passenger-back',rot:[-.25,-1.45],zoom:1.8},
  {name:'driver-cushion',rot:[-1.15,.35],zoom:1.6},
];
const report={origin,quest,views:[],errors:[],consoleErrors:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:800}});
page.on('pageerror',error=>report.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(message.text());});
try{
  await page.goto(new URL('?scene=journey&car=master&debug=1'+(quest?'&quest=1':''),origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:300000});
  await page.locator('#drive').click();await page.waitForTimeout(500);
  await page.evaluate(()=>{const a=window.__nightDrive;if(a.state.cruise)a.activate('cruise');a.activate('park');a.state.speed=0;a.state.rain=false;
    document.body.classList.add('ui-hidden');window.__rest=a.camera.rotation.toArray();});
  await page.waitForTimeout(3000);
  const depth=await page.evaluate(()=>window.__nightDrive.cockpit.seatCreaseDepth?.value);
  assert.ok(depth>0,'cockpit exposes a positive crease depth');report.depth=depth;
  const depths=[0,depth,depth*2];
  for(const view of VIEWS){
    await page.evaluate(({rot,zoom})=>{const c=window.__nightDrive.camera;c.rotation.set(rot[0],rot[1],0,'YXZ');c.zoom=zoom;c.updateProjectionMatrix();},view);
    await page.waitForTimeout(800);
    const files=[];
    for(const d of depths){
      await page.evaluate(d=>{window.__nightDrive.cockpit.seatCreaseDepth.value=d;},d);
      await page.waitForTimeout(400);
      const file=`${out}/${view.name}${quest?'-quest':''}-${d===0?'off':d===depth?'on':'x2'}.png`;
      await page.screenshot({path:file});files.push(file);
    }
    report.views.push({...view,files});console.log(view.name,files.join(' '));
  }
  await page.evaluate(d=>{window.__nightDrive.cockpit.seatCreaseDepth.value=d;},depth);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.consoleErrors,[]);
}finally{await fs.writeFile(`${out}/report${quest?'-quest':''}.json`,JSON.stringify(report,null,2));await browser.close();}
