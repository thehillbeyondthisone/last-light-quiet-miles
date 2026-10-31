import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const result={testedAt:new Date().toISOString(),checks:[],errors:[],failedRequests:[]};
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.on('pageerror',e=>result.errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)result.failedRequests.push({url:r.url(),status:r.status()});});
try{
  await page.goto(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/?scene=east-port');
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.waitForTimeout(1500);
  result.initial=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.equal(result.initial.world.eastPort,true);
  assert.equal(result.initial.world.materialBatches,22);
  assert.equal(result.initial.post.active,true);
  assert.ok(result.initial.cruiseGuide.waypoints>100);
  assert.equal(await page.locator('#scene').inputValue(),'east-port');
  result.checks.push('East Port loads its own public GLB, textures, collision map and city selector');
  result.checks.push('22 instanced material batches, existing bloom/grade and cruise route are active');
  assert.equal(result.failedRequests.filter(r=>/models\/cyberpunk|wet-puddles|billboards\.glb|\/video\//.test(r.url)).length,0);
  await page.locator('#hide-ui').click();
  await page.screenshot({path:'evidence/east-port-parked.png'});
  await page.locator('#hide-ui').click();
  result.rain=await page.evaluate(async()=>{
    const a=window.__nightDrive,snapshot=await a.atmosphere.readRainSnapshot();
    return {finite:snapshot.positions.every(Number.isFinite),count:snapshot.positions.length/3,roofMax:Math.max(...snapshot.floorY),groundMin:Math.min(...snapshot.floorY),diagnostics:a.atmosphere.diagnostics()};
  });
  assert.equal(result.rain.finite,true);assert.ok(result.rain.roofMax>10,'instanced roofs must appear in the rain collision height texture');
  result.reflections=await page.evaluate(async()=>{
    const captures=await window.__nightDrive.atmosphere.readReflectionSnapshot();
    return captures.map(c=>({width:c.width,height:c.height,finite:c.pixels.every(Number.isFinite),nonzero:c.pixels.filter((p,i)=>i%4!==3&&p>.005).length}));
  });
  assert.equal(result.reflections.length,2);assert.ok(result.reflections.every(c=>c.finite));assert.ok(result.reflections[0].nonzero>100);
  result.checks.push('GPU rain height texture includes East Port roofs; wet reflection readback is finite and nonempty');
  const seat=await page.evaluate(()=>window.__nightDrive.camera.position.toArray());
  await page.locator('#drive').click();
  await page.waitForFunction(()=>window.__nightDrive.state.z < -108||window.__nightDrive.state.contacts>0,null,{timeout:90000});
  result.drive=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.ok(result.drive.state.z < -108);assert.equal(result.drive.state.contacts||0,0);assert.equal(result.drive.state.cruise,true);
  assert.deepEqual(await page.evaluate(()=>window.__nightDrive.camera.position.toArray()),seat);
  result.checks.push('shipped Start night drive travels beyond 108 m through all three blocks, with zero contacts and unchanged seated camera');
  await page.keyboard.press('Space');
  await page.locator('#hide-ui').click();
  await page.screenshot({path:'evidence/east-port-driving.png'});
  await page.locator('#hide-ui').click();
  await page.locator('[data-action="cruise"]').click();
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(()=>!window.__nightDrive.cruiseGuide.diagnostics().active);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.speed),0);
  await page.locator('#quality').selectOption('low');await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>window.__nightDrive.atmosphere.diagnostics().reflectionActive),false);
  await page.locator('#quality').selectOption('balanced');await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>window.__nightDrive.atmosphere.diagnostics().reflectionActive),true);
  result.checks.push('manual steering takes over, parking stops the car, and Low/Balanced effects switch normally');
  await page.locator('#echo-send').click();
  assert.ok(await page.evaluate(()=>window.__nightDrive.echoCity.diagnostics().materialCount>0));
  result.checks.push('Echo City binds to authored East Port facade/window semantics');
  await page.evaluate(()=>Object.assign(window.__nightDrive.state,{x:0,z:0,heading:0,steer:0,lane:0,contacts:0,bumped:false}));
  await page.locator('[data-action="ignition"]').evaluate(el=>{if(!window.__nightDrive.state.ignition)el.click();});
  await page.locator('#quality').blur();
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(()=>window.__nightDrive.state.z < -18||window.__nightDrive.state.contacts>0,null,{timeout:30000});
  await page.keyboard.up('ArrowUp');
  result.manual=await page.evaluate(()=>({x:window.__nightDrive.state.x,z:window.__nightDrive.state.z,contacts:window.__nightDrive.state.contacts||0,cruise:window.__nightDrive.state.cruise}));
  assert.ok(result.manual.z<-18);assert.equal(result.manual.contacts,0);assert.equal(result.manual.cruise,false);
  await page.keyboard.press('Space');
  // Place the car at a valid road pose facing the curb, then use the ordinary
  // throttle key. The existing tick collision gate must stop at the visible edge.
  await page.evaluate(()=>Object.assign(window.__nightDrive.state,{x:2.5,z:-52,heading:-Math.PI/2,steer:0,contacts:0,bumped:false}));
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(()=>window.__nightDrive.state.contacts>0,null,{timeout:15000});
  await page.keyboard.up('ArrowUp');await page.keyboard.press('Space');
  result.curbCollision=await page.evaluate(()=>{const a=window.__nightDrive,s=a.state;return {x:s.x,z:s.z,contacts:s.contacts,free:a.road.driveMap.footprintFree(s.x,s.z,s.heading)};});
  assert.equal(result.curbCollision.free,true);assert.ok(result.curbCollision.x<3.5);
  result.checks.push('keyboard throttle drives manually; the real physics collision gate stops the car before crossing the curb');
  const originalURL=new URL(page.url());originalURL.searchParams.delete('scene');
  await page.goto(originalURL.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  assert.equal(await page.evaluate(()=>window.__nightDrive.road.isUpstreamCity),true);
  await page.locator('#scene').selectOption('east-port');
  await page.waitForFunction(()=>window.__nightDrive?.road.isEastPort&&window.__nightDrive?.ready,null,{timeout:120000});
  result.checks.push('original alley still loads and its City selector opens the new East Port scene');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  result.checks.push('no browser errors or failed asset requests');
}catch(error){
  result.error=error.stack;result.final=await page.evaluate(()=>window.__nightDrive?.diagnostics()).catch(()=>null);
  await page.screenshot({path:'evidence/east-port-failure.png'}).catch(()=>{});throw error;
}finally{
  await fs.writeFile('evidence/east-port-tests.json',JSON.stringify(result,null,2));
  await browser.close();
  console.log(JSON.stringify({checks:result.checks,world:result.initial?.world,rain:result.rain,drive:result.drive?.state,errors:result.errors,failedRequests:result.failedRequests,error:result.error},null,2));
}
