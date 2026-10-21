// Traffic defaults and its backquote debug menu. Run against a fresh build on serve.mjs.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const url=value=>{const u=new URL(base);u.searchParams.delete('traffic');if(value!==undefined)u.searchParams.set('traffic',value);return u.href;};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const run=(fn,arg)=>page.evaluate(fn,arg);
const ready=()=>page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
const menu=page.locator('#debug-menu'),checkbox=page.locator('#debug-traffic');
const trafficState=()=>run(()=>{const t=window.__nightDrive.traffic;return t&&{enabled:t.enabled,visible:t.route.visible,cars:t.cars.length};});
const result={testedAt:new Date().toISOString(),checks,errors};
try{
  await page.goto(url());await ready();
  assert.deepEqual(await trafficState(),{enabled:false,visible:false,cars:3});
  assert.equal(await menu.isVisible(),false);checks.push('traffic exists for debugging but starts hidden and disabled');

  await page.keyboard.press('Backquote');assert.equal(await menu.isVisible(),true);
  assert.equal(await checkbox.isChecked(),false);
  await checkbox.check();assert.equal((await trafficState()).enabled,true);assert.equal((await trafficState()).visible,true);
  assert.equal(await run(()=>{const t=window.__nightDrive.traffic,c=t.cars[0];return t.clear(c.x,c.z,c.h);}),false);
  checks.push('backquote opens the menu and enabling traffic makes its cars visible and solid');
  await page.keyboard.press('Backquote');assert.equal(await menu.isVisible(),false);
  await page.keyboard.press('Backquote');assert.equal(await menu.isVisible(),true);
  await checkbox.uncheck();assert.equal((await trafficState()).enabled,false);assert.equal((await trafficState()).visible,false);
  assert.equal(await run(()=>{const t=window.__nightDrive.traffic,c=t.cars[0];return t.clear(c.x,c.z,c.h);}),true);
  checks.push('backquote works while the checkbox has focus; disabling removes traffic collisions');
  await page.screenshot({path:'evidence/traffic-debug-menu.png'});
  await page.keyboard.press('Escape');assert.equal(await menu.isVisible(),false);
  await page.locator('#debug-toggle').click();assert.equal(await menu.isVisible(),true);
  await page.locator('#close-debug').click();assert.equal(await menu.isVisible(),false);
  checks.push('Escape closes the menu and both visible debug buttons work');

  // Text editing must not operate the car or the debug shortcut.
  await run(()=>{const input=document.createElement('input');input.id='traffic-test-text';input.type='text';document.body.append(input);input.focus();});
  const ignition=await run(()=>window.__nightDrive.state.ignition);
  await page.keyboard.press('Backquote');await page.keyboard.press('i');
  assert.equal(await menu.isVisible(),false);assert.equal(await run(()=>window.__nightDrive.state.ignition),ignition);
  await run(()=>document.querySelector('#traffic-test-text').remove());
  checks.push('typing into a text input does not trigger debug or ignition shortcuts');

  // A short real drive proves the world collision callback also ignores disabled cars.
  const start=await run(()=>{
    const a=window.__nightDrive,s=a.state,c=a.traffic.cars[0];
    if(!a.road.driveMap.footprintFree(s.x,s.z,s.heading))throw new Error('Starting drive pose is outside the road');
    c.x=s.x;c.z=s.z;c.h=s.heading;c.speed=0;
    s.ignition=true;s.parked=false;s.gear='D';s.cruise=false;s.speed=12;s.steer=0;s.bumped=false;
    a.inputOverride=()=>({throttle:.1,steer:0});
    return {x:s.x,z:s.z,travel:s.travel};
  });
  await page.waitForFunction(t=>window.__nightDrive.state.travel>t+.25,start.travel,{timeout:10000});
  const driven=await run(()=>{const a=window.__nightDrive,s=a.state;a.inputOverride=()=>({throttle:0,steer:0});s.speed=0;s.parked=true;s.gear='P';return {x:s.x,z:s.z,travel:s.travel,bumped:s.bumped};});
  assert.ok(Math.hypot(driven.x-start.x,driven.z-start.z)>.2);assert.equal(driven.bumped,false);
  result.overlapDrive={start,end:driven};checks.push('throttle moves the car out of an overlapping disabled traffic car without a contact');

  // Pause rendering so individual traffic API calls and queued horn timing are deterministic.
  const frozen=await run(async()=>{
    const a=window.__nightDrive;await a.renderer.setAnimationLoop(null);
    const snapshot=()=>a.traffic.cars.map(c=>({x:c.x,z:c.z,h:c.h,speed:c.speed,blockedFor:c.blockedFor}));
    const before=snapshot();a.traffic.update(a.state,1);a.traffic.update(a.state,1);
    window.__otherHornCalls=0;a.audio.otherHorn=()=>window.__otherHornCalls++;
    const hornBefore=a.traffic.cars.map(c=>({flashUntil:c.flashUntil,hazardUntil:c.hazardUntil,honkAt:c.honkAt}));
    a.traffic.horn(a.state);
    return {before,after:snapshot(),hornBefore,hornAfter:a.traffic.cars.map(c=>({flashUntil:c.flashUntil,hazardUntil:c.hazardUntil,honkAt:c.honkAt})),horns:window.__otherHornCalls};
  });
  assert.deepEqual(frozen.after,frozen.before);assert.deepEqual(frozen.hornAfter,frozen.hornBefore);assert.equal(frozen.horns,0);
  checks.push('disabled traffic freezes car simulation and ignores horn reactions');
  await run(()=>{
    const a=window.__nightDrive,t=a.traffic,s=a.state;t.setEnabled(true);t.update(s,.1);
    t.cars.forEach(c=>{c.x=s.x+1000;c.z=s.z;});
    const c=t.cars[0];c.x=s.x;c.z=s.z-10;c.honkAt=-Infinity;
    t.horn(s);t.setEnabled(false);
  });
  await page.waitForTimeout(450);assert.equal(await run(()=>window.__otherHornCalls),0);
  checks.push('disabling traffic also silences an already queued reply horn');
  await run(()=>{const a=window.__nightDrive,t=a.traffic,c=t.cars[0];t.setEnabled(true);c.honkAt=-Infinity;t.horn(a.state);});
  await page.waitForTimeout(450);assert.equal(await run(()=>window.__otherHornCalls),1);
  checks.push('enabled traffic still produces a reply horn through the same audio path');

  // Leave traffic on before reload: the debug setting is intentionally a session choice.
  await page.reload();await ready();assert.equal((await trafficState()).enabled,false);assert.equal(await checkbox.isChecked(),false);
  checks.push('reloading returns traffic to its off default');
  await page.goto(url('1'));await ready();assert.equal((await trafficState()).enabled,true);assert.equal((await trafficState()).visible,true);assert.equal(await checkbox.isChecked(),true);
  checks.push('?traffic=1 explicitly enables traffic and synchronizes the checkbox');
  await page.goto(url('0'));await ready();assert.equal((await trafficState()).enabled,false);assert.equal((await trafficState()).visible,false);assert.equal(await checkbox.isChecked(),false);
  checks.push('?traffic=0 explicitly disables traffic while preserving its debug control');
  assert.deepEqual(errors,[]);
}catch(error){result.failure=error.stack;await page.screenshot({path:'evidence/traffic-debug-failure.png'}).catch(()=>{});throw error;
}finally{await browser.close();await fs.writeFile('evidence/traffic-debug-tests.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));}
