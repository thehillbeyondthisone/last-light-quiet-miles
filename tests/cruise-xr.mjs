// Focused smoke test of the shared cruise guide in IWER's Quest 3 runtime.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');url.searchParams.set('xrtest','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const result={testedAt:new Date().toISOString(),browser:'Installed Chrome, normal sandbox; IWER Quest 3 simulation',checks:[],errors:[],failedRequests:[],limitations:['Emulation verifies stereo and controller behavior, not physical headset comfort or performance.']};
page.on('pageerror',e=>result.errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)result.failedRequests.push({url:r.url(),status:r.status()});});
const snapshot=()=>page.evaluate(()=>{const a=window.__nightDrive,s=a.state;return {x:s.x,z:s.z,heading:s.heading,speed:s.speed,travel:s.travel,steer:s.steer,gear:s.gear,contacts:s.contacts||0,cruise:s.cruise,guide:a.cruiseGuide.diagnostics(),xr:a.xr.diagnostics()};});
const axes=(x,y)=>page.evaluate(({x,y})=>window.__xrDevice.controllers.right.updateAxes('thumbstick',x,y),{x,y});
async function pulse(id){
  await page.evaluate(id=>window.__xrDevice.controllers.right.updateButtonValue(id,1),id);
  await page.waitForTimeout(120);
  await page.evaluate(id=>window.__xrDevice.controllers.right.updateButtonValue(id,0),id);
  await page.waitForTimeout(120);
}
async function xrPress(id){
  await page.evaluate(id=>{
    const a=window.__nightDrive,d=window.__xrDevice,target=a.targets.find(t=>t.userData.action===id);
    if(!target)throw new Error('Missing physical control '+id);
    const point=target.getWorldPosition(a.seat.clone()),q=target.getWorldQuaternion(target.quaternion.clone()),normal=a.seat.clone().set(0,0,1).applyQuaternion(q);
    a.rig.worldToLocal(point);const inverse=a.rig.quaternion.clone().invert();normal.applyQuaternion(inverse);q.premultiply(inverse);
    d.controllers.right.position.set(d.position.x+point.x+normal.x*.18,d.position.y+point.y+normal.y*.18,d.position.z+point.z+normal.z*.18);
    d.controllers.right.quaternion.copy(q);
  },id);
  await page.waitForTimeout(150);await pulse('trigger');
}
try{
  await fs.mkdir('evidence',{recursive:true});
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.locator('[data-action="ignition"]').click();
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>12);
  result.initial=await snapshot();
  assert.equal(result.initial.xr.views,2);assert.equal(result.initial.xr.controllers,2);assert.deepEqual(result.initial.xr.worldScale,[1,1,1]);
  await xrPress('cruise');await page.waitForFunction(()=>window.__nightDrive.cruiseGuide.diagnostics().active);
  await page.waitForFunction(()=>{const s=window.__nightDrive.state;return s.travel>=20||s.contacts>0||!s.cruise;},null,{timeout:60000});
  result.guided=await snapshot();
  assert.ok(result.guided.travel>=20,'neutral VR cruise must progress at least 20 m');assert.equal(result.guided.contacts,0);assert.equal(result.guided.cruise,true);assert.equal(result.guided.guide.active,true);
  result.checks.push('stereo VR cruise progresses 20 m with neutral controls and zero contacts');

  await axes(.6,0);await page.waitForFunction(()=>window.__nightDrive.cruiseGuide.diagnostics().status==='manual');
  await page.waitForFunction(()=>window.__nightDrive.state.steer>.1);await axes(0,0);await page.waitForTimeout(250);
  result.steeringReleased=await snapshot();
  assert.equal(result.steeringReleased.guide.active,false);assert.equal(result.steeringReleased.cruise,true);
  result.checks.push('VR thumbstick steering takes over and releasing it does not recapture guidance');
  await pulse('b-button');await page.waitForFunction(()=>window.__nightDrive.state.gear==='P'&&!window.__nightDrive.cruiseGuide.diagnostics().active);
  assert.equal((await snapshot()).speed,0);

  await xrPress('cruise');await page.waitForFunction(()=>window.__nightDrive.cruiseGuide.diagnostics().active);
  await axes(0,-1);await page.waitForFunction(()=>!window.__nightDrive.state.cruise&&!window.__nightDrive.cruiseGuide.diagnostics().active);
  await axes(0,0);await page.waitForTimeout(250);result.pedalReleased=await snapshot();
  assert.equal(result.pedalReleased.cruise,false);assert.equal(result.pedalReleased.guide.active,false);
  result.checks.push('explicit VR cruise re-engagement works; pedal override and release leave guidance cancelled');
  await pulse('b-button');result.parked=await snapshot();
  assert.equal(result.parked.speed,0);assert.equal(result.parked.gear,'P');assert.equal(result.parked.cruise,false);assert.equal(result.parked.guide.active,false);
  result.checks.push('B controller button parks immediately');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  result.checks.push('no browser errors or failed asset requests');
}catch(error){result.error=error.stack;result.final=await snapshot().catch(()=>null);throw error;}
finally{
  const evidenceFile=url.searchParams.get('scene')==='east-port'?'evidence/east-port-cruise-xr-tests.json':'evidence/cruise-xr-tests.json';
  await fs.writeFile(evidenceFile,JSON.stringify(result,null,2));
  await browser.close();console.log(JSON.stringify(result,null,2));
}
