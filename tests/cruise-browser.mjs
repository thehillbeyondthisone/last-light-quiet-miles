// Exercise the shipped Start night drive flow with neutral controls: the old speed-only
// cruise stopped at the first prop (~49 m), while the test-only autopilot hid the problem.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const result={testedAt:new Date().toISOString(),checks:[],samples:[],errors:[],failedRequests:[]};
const page=await browser.newPage({viewport:{width:1280,height:720}});
page.on('pageerror',e=>result.errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)result.failedRequests.push({url:r.url(),status:r.status()});});
const snapshot=()=>page.evaluate(()=>{const a=window.__nightDrive,s=a.state;return {x:s.x,z:s.z,heading:s.heading,speed:s.speed,travel:s.travel,contacts:s.contacts||0,cruise:s.cruise,target:s.targetSpeed,guide:a.cruiseGuide.diagnostics()};});
try {
  await page.goto(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  assert.equal(await page.evaluate(()=>window.__nightDrive.traffic.diagnostics().enabled),false);
  const seat=await page.evaluate(()=>{const a=window.__nightDrive;return {camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};});
  await page.locator('[data-action="ignition"]').click();
  await page.keyboard.down('ArrowUp');
  // Straight ahead, the first real obstacle is a post at z ≈ -73. Blended (transparent) meshes once
  // stamped phantom walls into the drive map at ~-55, so this must clear well past that.
  await page.waitForFunction(()=>{const s=window.__nightDrive.state;return s.z < -65 || s.contacts>0;},null,{timeout:30000});
  await page.keyboard.up('ArrowUp');
  result.manual=await snapshot();
  assert.ok(result.manual.z < -65,'manual throttle must pass the old invisible ceiling collision and phantom drive-map walls');
  assert.equal(result.manual.contacts,0);assert.equal(result.manual.cruise,false);assert.equal(result.manual.guide.active,false);
  result.checks.push('manual throttle passes the former invisible roadblock without cruise assistance');
  await page.keyboard.press('Space');
  await page.evaluate(()=>Object.assign(window.__nightDrive.state,{x:0,z:0,heading:0,steer:0,lane:0,travel:0,contacts:0,bumped:false}));
  await page.locator('#drive').click();
  const deadline=Date.now()+150000;
  while(Date.now()<deadline){
    await page.waitForTimeout(1000);
    const s=await snapshot();result.samples.push(s);
    assert.equal(s.contacts,0,`guided cruise made contact at ${s.z.toFixed(1)} m`);
    assert.equal(s.cruise,true,'cruise stopped before reaching the bend');
    if(s.z < -160)break;
  }
  result.drive=await snapshot();
  assert.ok(result.drive.z < -160,'normal Start night drive must pass the first obstacle and alley bend');
  assert.ok(Math.abs(result.drive.heading)>.02,'cruise must actually steer through the alley');
  assert.equal(result.drive.target,55,'corner speeds must preserve the selected cruise target');
  result.checks.push('Start night drive passes 160 m with neutral controls and zero contacts');
  await page.screenshot({path:'evidence/cruise-route-after.png'});
  assert.deepEqual(await page.evaluate(()=>{const a=window.__nightDrive;return {camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};}),seat);
  result.checks.push('guidance leaves the seated camera and rig transforms unchanged');

  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(()=>!window.__nightDrive.cruiseGuide.diagnostics().active);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(150);
  assert.equal((await snapshot()).guide.active,false,'releasing steering must not recapture control');
  result.checks.push('manual steering takes over until cruise is explicitly re-engaged');
  await page.keyboard.press('Space');
  assert.equal((await snapshot()).speed,0);
  await page.locator('[data-action="cruise"]').click();
  await page.waitForFunction(()=>window.__nightDrive.cruiseGuide.diagnostics().active);
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(()=>!window.__nightDrive.state.cruise);
  await page.keyboard.up('ArrowDown');
  assert.equal((await snapshot()).guide.active,false);
  await page.keyboard.press('Space');
  result.checks.push('parking, explicit cruise re-engagement and pedal cancellation work');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  result.checks.push('no browser errors or failed asset requests');
} catch(error) {
  result.error=error.stack;
  result.final=await snapshot().catch(()=>null);
  await page.screenshot({path:'evidence/cruise-route-failure.png'}).catch(()=>{});
  throw error;
} finally {
  await fs.writeFile('evidence/cruise-tests.json',JSON.stringify(result,null,2));
  await browser.close();
  console.log(JSON.stringify({checks:result.checks,manual:result.manual,drive:result.drive,errors:result.errors,failedRequests:result.failedRequests,error:result.error},null,2));
}
