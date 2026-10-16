import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[],checks=[],failedRequests=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('requestfailed',r=>failedRequests.push({url:r.url(),failure:r.failure()}));
const snapshot=()=>page.evaluate(()=>{const a=window.__nightDrive;return{...a.state,yaw:a.camera.rotation.y,pitch:a.camera.rotation.x,audio:a.diagnostics().audio};});
function changed(id,before,after){if(id==='recenter')return Math.abs(after.yaw)<.00001&&Math.abs(after.pitch+.10)<.00001;if(id==='park')return after.parked&&after.speed===0;if(id==='horn')return after.hornAt>before.hornAt;if(id==='volUp')return after.volume>before.volume;if(id==='volDown')return after.volume<before.volume;return after[id]!==before[id];}
async function setup(id){await page.evaluate(id=>{const a=window.__nightDrive;if(['park','cruise'].includes(id)&&!a.state.ignition)a.activate('ignition');if(id==='park'){a.state.parked=false;a.state.speed=8;}if(id==='volUp'||id==='volDown')a.state.volume=.45;},id);}
try{
  await page.goto('http://127.0.0.1:5196/');await page.waitForFunction(()=>window.__nightDrive?.ready,{timeout:120000});await page.keyboard.press('Tab');await page.waitForTimeout(2000);
  const ids=await page.evaluate(()=>window.__nightDrive.targets.map(t=>t.userData.action));
  for(let index=0;index<ids.length;index++){
    const id=ids[index];await setup(id);
    const point=await page.evaluate(index=>{const a=window.__nightDrive,t=a.targets[index],p=t.getWorldPosition(a.seat.clone());a.camera.position.copy(a.seat);a.camera.lookAt(p);a.camera.fov=60;a.camera.updateProjectionMatrix();a.camera.updateMatrixWorld(true);const projected=p.project(a.camera);return{x:(projected.x+1)*innerWidth/2,y:(1-projected.y)*innerHeight/2};},index);
    await page.waitForTimeout(80);const before=await snapshot();await page.mouse.click(point.x,point.y);await page.waitForTimeout(100);const after=await snapshot();assert.ok(changed(id,before,after),'mouse physical target '+index+' '+id);checks.push('mouse physical target '+index+' '+id);await page.evaluate(()=>window.__nightDrive.activate('park'));
  }
  await page.goto('http://127.0.0.1:5196/?xrtest=1');await page.waitForFunction(()=>window.__nightDrive?.ready,{timeout:120000});await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>40);
  const xrIds=await page.evaluate(()=>window.__nightDrive.targets.map(t=>t.userData.action));
  for(const id of [...new Set(xrIds)].filter(id=>id!=='recenter')){
    await setup(id);const index=xrIds.indexOf(id);
    await page.evaluate(index=>{const a=window.__nightDrive,d=window.__xrDevice,t=a.targets[index],p=t.getWorldPosition(a.seat.clone()),q=t.getWorldQuaternion(t.quaternion.clone()),normal=a.seat.clone().set(0,0,1).applyQuaternion(q);a.rig.worldToLocal(p);const inverse=a.rig.quaternion.clone().invert();normal.applyQuaternion(inverse);q.premultiply(inverse);d.controllers.right.position.set(d.position.x+p.x+normal.x*.18,d.position.y+p.y+normal.y*.18,d.position.z+p.z+normal.z*.18);d.controllers.right.quaternion.copy(q);},index);
    await page.waitForTimeout(150);const before=await snapshot();await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',1));await page.waitForTimeout(120);await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',0));await page.waitForTimeout(120);const after=await snapshot();assert.ok(changed(id,before,after),'XR physical target '+id);checks.push('XR physical target '+id);await page.evaluate(()=>window.__nightDrive.activate('park'));
  }
  const stereo=await page.evaluate(()=>window.__nightDrive.diagnostics());assert.equal(stereo.xr.views,2);assert.equal(stereo.xr.controllers,2);assert.deepEqual(stereo.xr.worldScale,[1,1,1]);checks.push('two stereo views and controllers retain meter scale');
  await page.screenshot({path:'evidence/fidelity-interior-emulated-stereo.png'});await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);assert.deepEqual(errors,[]);
  await fs.writeFile('evidence/fidelity-interior-controls-tests.json',JSON.stringify({testedAt:new Date().toISOString(),checks,stereo,errors,failedRequests,limitations:['IWER emulation, not physical headset/controller reach testing.','Control activation verified independently of visual fidelity.']},null,2));console.log(JSON.stringify({checks,errors,failedRequests},null,2));
}catch(error){await page.screenshot({path:'evidence/fidelity-interior-controls-failure.png'}).catch(()=>{});console.error(JSON.stringify({checks,errors,failedRequests}));throw error;}finally{await browser.close();}
