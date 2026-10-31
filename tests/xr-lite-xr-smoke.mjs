import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.XR_LITE_URL||'http://127.0.0.1:5197/xr-lite.html');url.searchParams.set('xrtest','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={testedAt:new Date().toISOString(),runtime:'IWER Quest 3 simulation / installed Chrome',checks:[],errors:[],failedRequests:[],limitations:['Stereo and controller simulation does not establish physical Quest 3 frame rate or comfort.']};
page.on('pageerror',error=>result.errors.push(error.message));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());});page.on('response',r=>{if(r.status()>=400)result.failedRequests.push(r.url());});
const snap=()=>page.evaluate(()=>{const a=window.__xrLite;return{diagnostics:a.diagnostics(),state:{gear:a.state.gear,speed:a.state.speed,travel:a.state.travel,cruise:a.state.cruise,contacts:a.state.contacts||0}};});
async function pulse(id){await page.evaluate(id=>window.__xrDevice.controllers.right.updateButtonValue(id,1),id);await page.waitForTimeout(130);await page.evaluate(id=>window.__xrDevice.controllers.right.updateButtonValue(id,0),id);await page.waitForTimeout(130);}
async function press(id){
  await page.evaluate(id=>{const a=window.__xrLite,d=window.__xrDevice,t=a.targets.find(t=>t.userData.action===id);if(!t)throw new Error(`No physical ${id} control`);const p=t.getWorldPosition(a.seat.clone()),q=t.getWorldQuaternion(t.quaternion.clone()),n=a.seat.clone().set(0,0,1).applyQuaternion(q);a.rig.worldToLocal(p);const inverse=a.rig.quaternion.clone().invert();n.applyQuaternion(inverse);q.premultiply(inverse);d.controllers.right.position.set(d.position.x+p.x+n.x*.18,d.position.y+p.y+n.y*.18,d.position.z+p.z+n.z*.18);d.controllers.right.quaternion.copy(q);},id);
  await page.waitForTimeout(150);await pulse('trigger');
}
try{
  await page.goto(url.href);await page.waitForFunction(()=>window.__xrLite?.ready,null,{timeout:90000});
  await page.locator('#start-drive').click();await page.waitForFunction(()=>window.__xrLite.state.travel>12,null,{timeout:30000});
  await page.keyboard.down('KeyD');await page.waitForTimeout(160);await page.keyboard.up('KeyD');
  assert.equal((await snap()).diagnostics.cruiseGuide.active,false);
  await page.locator('#start-drive').click();await page.waitForFunction(()=>window.__xrLite.cruiseGuide.diagnostics().active);
  await page.locator('#park').click();await page.waitForTimeout(150);
  result.desktop=await snap();await page.screenshot({path:'evidence/xr-lite-desktop.png'});
  result.checks.push('desktop drive, manual takeover, explicit Start drive resumes guidance, and immediate Park');
  await page.locator('#enter-vr').click();await page.waitForFunction(()=>window.__xrLite.xr.diagnostics().frames>25);
  result.entry=await snap();assert.equal(result.entry.diagnostics.xr.views,2);assert.equal(result.entry.diagnostics.xr.controllers,2);assert.deepEqual(result.entry.diagnostics.xr.worldScale,[1,1,1]);assert.equal(result.entry.state.gear,'P');
  assert.ok(result.entry.diagnostics.calls<150);assert.ok(result.entry.diagnostics.triangles<180000);
  await press('cruise');await page.waitForFunction(()=>window.__xrLite.cruiseGuide.diagnostics().active);const start=await page.evaluate(()=>window.__xrLite.state.travel);await page.waitForFunction(start=>window.__xrLite.state.travel>start+5,start,{timeout:30000});
  result.guided=await snap();assert.equal(result.guided.state.contacts,0);
  await page.evaluate(()=>window.__xrDevice.controllers.right.updateAxes('thumbstick',.5,0));await page.waitForFunction(()=>!window.__xrLite.cruiseGuide.diagnostics().active);await page.evaluate(()=>window.__xrDevice.controllers.right.updateAxes('thumbstick',0,0));
  assert.equal((await snap()).diagnostics.cruiseGuide.active,false);await pulse('b-button');assert.equal((await snap()).state.gear,'P');
  result.checks.push('two stereo views, metric world scale, physical Cruise ray, neutral driving, stick takeover and B parking');
  await page.evaluate(()=>{window.__xrDevice.position.set(.2,1.7,.1);window.__xrLite.xr.recenter();});await page.waitForTimeout(250);
  result.recenter=await page.evaluate(()=>{const a=window.__xrLite,eyes=a.renderer.xr.getCamera().cameras.map(c=>c.matrixWorld.elements.slice(12,15));return{eye:eyes[0].map((value,i)=>(value+eyes[1][i])/2),seat:a.seat.toArray()};});result.recenter.eye.forEach((value,i)=>assert.ok(Math.abs(value-result.recenter.seat[i])<.003));
  await page.screenshot({path:'evidence/xr-lite-stereo.png'});
  await page.evaluate(()=>{window.__xrLite.renderer.xr.getController(0).userData.grab={angle:0,steer:0};return window.__xrLite.renderer.xr.getSession().end();});await page.waitForFunction(()=>!window.__xrLite.xr.diagnostics().presenting);
  assert.equal(await page.evaluate(()=>window.__xrLite.renderer.xr.getController(0).userData.grab),null);
  result.exit=await snap();assert.equal(result.exit.state.gear,'P');assert.equal(result.exit.state.speed,0);
  result.checks.push('recenter preserves the seat; exit parks and clears wheel grips for the next session');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
}catch(error){result.error=error.stack;result.final=await snap().catch(()=>null);throw error;}
finally{await fs.mkdir('evidence',{recursive:true});await fs.writeFile('evidence/xr-lite-tests.json',JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify(result,null,2));}
