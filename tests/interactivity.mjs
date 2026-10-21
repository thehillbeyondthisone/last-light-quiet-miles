// Interactivity checks: every control has an effect, plus desktop/VR wheel steering, climate
// condensation, radio, doors, rear-view mirror and traffic. Run against the loopback server.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const state=()=>page.evaluate(()=>({...window.__nightDrive.state}));
const run=(fn,arg)=>page.evaluate(fn,arg);
const act=id=>run(id=>window.__nightDrive.activate(id),id);
const ok=(condition,name)=>{assert.ok(condition,name);checks.push(name);};
try{
  await page.goto('http://127.0.0.1:5196/?traffic=1');await page.waitForFunction(()=>window.__nightDrive?.ready,{timeout:120000});await page.keyboard.press('Tab');await page.waitForTimeout(1500);
  // Keyboard: W drives, V is the wiper key now.
  await act('ignition');let s=await state();const wipers=s.wipers;await page.keyboard.press('v');const cycled=(await state()).wipers;ok(cycled!==wipers,'V cycles wipers');
  await page.keyboard.down('w');await page.waitForTimeout(500);await page.keyboard.up('w');s=await state();ok(s.speed>4&&s.gear==='D','W accelerates and selects D');await act('park');
  ok((await state()).wipers===cycled,'W no longer touches the wipers');await page.keyboard.press('v');await page.keyboard.press('v');
  // Gear legend: positions, interlock, lower-gear speed hold.
  await act('gearR');ok((await state()).gear==='R','R selected at a stop');await act('gear2');await page.keyboard.down('ArrowUp');await page.waitForTimeout(3500);await page.keyboard.up('ArrowUp');s=await state();ok(s.gear==='2'&&s.speed<=60.5&&s.speed>20,'2 holds the car below 60 km/h');
  await act('gearR');ok((await state()).gear==='2','R refused while moving forward');await act('park');
  // Cruise SET/CANCEL on the wheel.
  await run(()=>{const s=window.__nightDrive.state;s.parked=false;s.gear='D';s.speed=42;});await act('cruiseSet');s=await state();ok(s.cruise&&s.targetSpeed===42,'cruise SET holds current speed');await act('cruiseCancel');s=await state();ok(!s.cruise&&s.gear==='D','CANCEL drops cruise without parking');await act('park');
  // Engine gauges move: coolant warms, fuel is used, oil/volts respond.
  const g0=await state();await page.waitForTimeout(1500);const g1=await state();ok(g1.coolant>g0.coolant&&g1.fuel<g0.fuel&&g1.oil>0&&g1.volts>13,'coolant, fuel, oil and charging gauges are live');
  // Climate: condensation builds with the fan off, demist clears it.
  await run(()=>{const s=window.__nightDrive.state;s.fan=0;s.defrost=false;s.climateAuto=false;s.fog=.6;s.coolant=1;});await act('defrost');const f0=(await state()).fog;await page.waitForTimeout(2500);ok((await state()).fog<f0-.05,'DEMIST clears windshield condensation');
  ok(await run(()=>window.__nightDrive.cockpit.car.getObjectByName('Windshield condensation').material.opacity>0),'condensation is drawn on the windshield');
  await act('fanOff');await act('recirc');const f1=(await state()).fog;await page.waitForTimeout(2000);ok((await state()).fog>f1,'recirculating with the fan off fogs the glass');await act('recirc');
  await act('climateAuto');await run(()=>{window.__nightDrive.state.fog=.5;});await page.waitForTimeout(400);s=await state();ok(s.defrost&&s.fan>=2,'AUTO climate demists by itself');await act('climateAuto');
  // Radio: FM/AM, seek, tuning and DX reception.
  await act('band');s=await state();ok(s.source==='radio','FM/AM switches to the radio');await act('seek');const st=await run(()=>window.__nightDrive.diagnostics().audio);ok(st.radioStations>0,'seek tunes a station and starts its program');
  const fm=(await state()).FM;await act('tuneUp');ok(Math.abs((await state()).FM-fm-.2)<1e-6,'tuning steps 0.2 MHz');
  await run(()=>{const s=window.__nightDrive.state;s.FM=106.5;s.dx=false;});const local=await run(()=>window.__nightDrive.state.FM);await act('seek');const fromWeak=(await state()).FM;await act('dx');ok((await state()).dx,'DX toggles');
  await run(()=>{window.__nightDrive.state.FM=104.9;});await act('seek');ok((await state()).FM===106.5&&fromWeak!==106.5&&local===106.5,'the weak 106.5 station is only found with DX');
  await act('tape');ok((await state()).source==='tape','PLAY returns to the cassette');await act('tape');
  // Tape transport and cassette swap.
  const ev=(await state()).tapeEvents;await act('tapeFF');await act('tapeRew');ok((await state()).tapeEvents===ev+2,'FF/REW reach the transport');await act('swapTape');ok((await state()).tapeIndex===1,'cassette swap');await act('swapTape');
  // Doors and locks.
  await act('locked');await act('doorL');ok(!(await state()).doorL,'locked door stays shut');await act('locked');await act('doorL');ok((await state()).doorL,'driver door opens');
  await page.waitForTimeout(800);ok(await run(()=>Math.abs(window.__nightDrive.cockpit.car.getObjectByName('Driver door').rotation.y)>.6),'driver door swings open');await act('doorL');
  // T-top off removes its rain footprint so rain reaches the cabin.
  await act('ttopL');await page.waitForTimeout(100);ok(await run(()=>window.__nightDrive.cockpit.car.children.filter(o=>o.name==='T-top rain footprint'&&!o.visible).length===1),'removing a T-top lets rain in');await act('ttopL');
  // Rear-view mirror is a live render.
  ok((await run(()=>window.__nightDrive.diagnostics().rearView.renders))>5,'rear-view mirror renders the road behind');
  // Traffic: cars exist, block the player, answer the horn and the high beams.
  const t=await run(()=>window.__nightDrive.diagnostics().traffic);ok(t&&t.cars.length>=2,'traffic cars present');
  await run(()=>{const a=window.__nightDrive,c=a.traffic.cars[0],s=a.state;c.z=s.z-12;c.x=s.x;c.dir=1;c.speed=0;});
  ok(await run(()=>{const a=window.__nightDrive,c=a.traffic.cars[0];return !a.traffic.clear(c.x,c.z,0);}),'other cars are solid to the drive model');
  await run(()=>window.__nightDrive.activate('horn'));await page.waitForTimeout(100);ok((await run(()=>window.__nightDrive.diagnostics().traffic.cars[0])).hazards,'a car ahead reacts to the horn');
  await run(()=>{window.__nightDrive.state.lights=1;});await act('lights');await page.waitForTimeout(100);ok((await run(()=>window.__nightDrive.diagnostics().traffic.cars[0])).flashing,'oncoming car flashes back at high beams');await act('lights');await act('lights');
  // Desktop: left-drag the wheel rim clockwise steers right.
  await act('park');await run(()=>{const a=window.__nightDrive;a.camera.position.copy(a.seat);a.camera.rotation.set(-.55,0,0,'YXZ');a.camera.fov=69;a.camera.updateProjectionMatrix();a.camera.updateMatrixWorld(true);});await page.waitForTimeout(200);
  const rim=await run(()=>{const a=window.__nightDrive,w=a.cockpit.wheel,p=(x,y)=>{const v=w.localToWorld(w.position.clone().set(x,y,0)).project(a.camera);return{x:(v.x+1)/2*innerWidth,y:(1-v.y)/2*innerHeight};};return[p(-.19,0),p(-.13,.13),p(0,.19),p(.13,.13)];});
  await page.mouse.move(rim[0].x,rim[0].y);await page.mouse.down();for(const p of rim.slice(1)){await page.mouse.move(p.x,p.y,{steps:4});await page.waitForTimeout(60);}
  const steerDrag=(await state()).steer;await page.mouse.up();ok(steerDrag>.5,'dragging the rim clockwise steers right ('+steerDrag.toFixed(2)+')');
  await page.waitForTimeout(800);ok(Math.abs((await state()).steer)<.2,'released wheel self-centres');
  // Instruments and aux dials respond.
  ok(await run(()=>{const a=window.__nightDrive,s=a.state;s.heading=Math.PI/2;return true;}),'set heading');await page.waitForTimeout(100);
  ok(await run(()=>Math.abs(window.__nightDrive.cockpit.car.getObjectByName('Anniversary compass heading needle').rotation.z)<.01),'compass needle follows heading');
  assert.deepEqual(errors,[]);checks.push('no console errors');
  // VR: squeeze on the rim holds the wheel; turning the hand steers.
  await page.goto('http://127.0.0.1:5196/?xrtest=1');await page.waitForFunction(()=>window.__nightDrive?.ready,{timeout:120000});await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>40);
  const place=angle=>run(angle=>{const a=window.__nightDrive,d=window.__xrDevice,w=a.cockpit.wheel,p=w.parent.localToWorld(w.position.clone().add(new a.camera.position.constructor(Math.cos(angle)*.19,Math.sin(angle)*.19,0).applyAxisAngle(new a.camera.position.constructor(1,0,0),w.rotation.x)));a.rig.worldToLocal(p);d.controllers.right.position.set(d.position.x+p.x,d.position.y+p.y,d.position.z+p.z);},angle);
  await place(Math.PI*.15);await page.waitForTimeout(150);await run(()=>window.__xrDevice.controllers.right.updateButtonValue('squeeze',1));await page.waitForTimeout(150);
  ok((await run(()=>window.__nightDrive.xr.diagnostics().handsOnWheel))===1,'VR grip takes hold of the wheel');
  for(const a of [0,-.2,-.4,-.6]){await place(Math.PI*.15+a);await page.waitForTimeout(80);}
  const vrSteer=(await state()).steer;ok(vrSteer>.25,'turning the gripping hand clockwise steers right ('+vrSteer.toFixed(2)+')');
  ok(await run(()=>Math.abs(window.__nightDrive.cockpit.wheel.rotation.z+window.__nightDrive.state.steer*2)<1e-6),'drawn wheel follows the hand');
  await run(()=>window.__xrDevice.controllers.right.updateButtonValue('squeeze',0));await page.waitForTimeout(150);ok((await run(()=>window.__nightDrive.xr.diagnostics().handsOnWheel))===0,'releasing grip lets go');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  assert.deepEqual(errors,[]);
  await fs.writeFile('evidence/interactivity-tests.json',JSON.stringify({testedAt:new Date().toISOString(),checks,errors,limitations:['Headless Chrome and IWER emulation; no physical headset, controller reach or audibility test.']},null,2));
  console.log(JSON.stringify({checks:checks.length,errors},null,2));
}catch(error){await page.screenshot({path:'evidence/interactivity-failure.png'}).catch(()=>{});console.error(JSON.stringify({checks,errors},null,2));throw error;}finally{await browser.close();}
