// Glove box in IWER's Quest 3 runtime: grip to hold items, shake the fortune ball, light the pipe
// from a held lighter, puff by raising it to the mouth, hang the freshener on the mirror.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');url.searchParams.set('xrtest','1');url.searchParams.set('scene','journey');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const result={testedAt:new Date().toISOString(),browser:'Installed Chrome, normal sandbox; IWER Quest 3 simulation',checks:[],errors:[],limitations:['Emulated controllers verify grab, gesture and haptic logic, not how the items feel in a headset.']};
page.on('pageerror',e=>result.errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());});
const check=name=>{result.checks.push(name);console.log('✓',name);};
const kit=()=>page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics());
const wait=ms=>page.waitForTimeout(ms);

// Put a hand's grip (or a point carried by it) on a world position; corrects for the emulator's offsets.
async function moveHand(hand,world,carried=null){
  for(let pass=0;pass<4;pass++){
    await page.evaluate(({hand,world,carried})=>{
      const a=window.__nightDrive,d=window.__xrDevice,V=a.seat.constructor;
      const index=[0,1].find(i=>a.renderer.xr.getController(i).userData.source?.handedness===hand);
      const grip=a.renderer.xr.getControllerGrip(index),now=grip.getWorldPosition(new V());
      let from=now;if(carried){const n=a.cockpit.glovebox.nodes[carried.node];from=n.localToWorld(new V(...carried.local));}
      const delta=new V(...world).sub(from);const local=a.rig.worldToLocal(now.clone().add(delta));const c=d.controllers[hand];
      if(!c.userData)c.userData={};
      if(!c.__seeded){c.position.set(d.position.x+local.x,d.position.y+local.y,d.position.z+local.z);c.__seeded=true;}
      else{const r=delta.clone().applyQuaternion(a.rig.quaternion.clone().invert());c.position.set(c.position.x+r.x,c.position.y+r.y,c.position.z+r.z);}
    },{hand,world,carried});
    await wait(90);
  }
}
async function squeeze(hand,value){await page.evaluate(({hand,value})=>window.__xrDevice.controllers[hand].updateButtonValue('squeeze',value),{hand,value});await wait(150);}
async function trigger(hand){for(const v of [1,0]){await page.evaluate(({hand,v})=>window.__xrDevice.controllers[hand].updateButtonValue('trigger',v),{hand,v});await wait(120);}}
async function grabItem(hand,name){
  const center=await page.evaluate(name=>{const a=window.__nightDrive,g=a.cockpit.glovebox,b=g.items[name].group,V=a.seat.constructor;
    const bounds={eightball:[0,0,0],lighter:[0,.028,0],pipe:[.03,.02,0],freshener:[-.004,-.11,0],map:[.047,.003,0],manual:[.055,0,0]}[name];return b.localToWorld(new V(...bounds)).toArray();},name);
  await moveHand(hand,center);await squeeze(hand,1);
  const d=await kit();assert.ok(d.vrHands.includes(name),`${hand} hand should hold the ${name}, holds ${d.vrHands}`);
}
try{
  await fs.mkdir('evidence',{recursive:true});
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().pipeAsset==='ready');
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>12);
  assert.equal((await page.evaluate(()=>window.__nightDrive.xr.diagnostics())).controllers,2);
  await page.evaluate(()=>window.__nightDrive.activate('glovebox'));
  await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().door>1.8,null,{timeout:15000});
  check('in VR the accessory stack flips up and the glove box door opens');

  await grabItem('right','eightball');check('grip near the fortune ball picks it up');
  const before=(await kit()).answer;
  for(let i=0;i<14;i++){await page.evaluate(i=>{const c=window.__xrDevice.controllers.right;c.position.x+=(i%2?-1:1)*.16;},i);await wait(35);}
  await wait(2200);const shaken=await kit();assert.notEqual(shaken.answer,'',`shaking should give an answer (was "${before}")`);
  check(`shaking the controller shakes the ball: "${shaken.answer}"`);
  await squeeze('right',0);assert.equal((await kit()).modes.eightball,'tray');check('letting go puts it back in the tray');

  await grabItem('left','lighter');await trigger('left');await wait(400);
  assert.ok((await kit()).lighterLit,'trigger flips the held lighter open');check('trigger flips the held lighter open and lit');
  await grabItem('right','pipe');
  const flame=await page.evaluate(()=>{const a=window.__nightDrive;let f=null;a.cockpit.glovebox.nodes.lighter.traverse(o=>{if(o.isGroup&&o.children.some(c=>c.isSprite))f=o;});return f.getWorldPosition(new a.seat.constructor()).toArray();});
  await moveHand('right',flame,{node:'pipe_bowl',local:[0,0,0]});await wait(900);
  assert.ok((await kit()).pipeLit,'holding the flame to the bowl lights the pipe');check('holding the lit lighter to the bowl lights the pipe');
  assert.equal(await page.evaluate(()=>window.__nightDrive.skyRibbons.visionJourney.diagnostics().session),false,'lighting alone must not start vision');
  await page.screenshot({path:'evidence/glovebox-xr-lighting.png'});
  const mouth=await page.evaluate(()=>{const a=window.__nightDrive,V=a.seat.constructor,q=a.camera.getWorldQuaternion(a.camera.quaternion.clone());return new V(0,-.07,-.04).applyQuaternion(q).add(a.camera.getWorldPosition(new V())).toArray();});
  const puffsBefore=await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.nodes.car.children.find(c=>/pipe smoke/.test(c.name)).children.filter(s=>s.visible).length);
  await moveHand('right',mouth,{node:'pipe_mouth',local:[0,0,0]});await wait(1800);
  const puffs=await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.nodes.car.children.find(c=>/pipe smoke/.test(c.name)).children.filter(s=>s.visible).length);
  assert.ok(puffs>puffsBefore,`raising the pipe to the mouth should puff smoke (${puffsBefore} → ${puffs})`);check(`raising the pipe to the mouth puffs smoke (${puffs} wisps)`);
  const vision=()=>page.evaluate(()=>window.__nightDrive.skyRibbons.visionJourney.diagnostics());
  const first=await vision();assert.equal(first.session,true);assert.equal(first.duration,20);check('mouthpiece to lips starts a 20 second vision');
  await wait(3200);const held=await vision();assert.ok(held.remaining<first.remaining-2,'keeping the pipe at the lips must not restart vision');
  check('holding the pipe at the lips does not restart the timer');
  await page.screenshot({path:'evidence/glovebox-xr-puff.png'});
  await squeeze('right',0);await squeeze('left',0);
  await page.evaluate(()=>window.__nightDrive.activate('dmtMode'));

  await grabItem('right','freshener');
  const hang=await page.evaluate(()=>{const a=window.__nightDrive,car=a.cockpit.car;return car.localToWorld(new a.seat.constructor(.1,1.441,-.638)).toArray();});
  await moveHand('right',hang,{node:'freshener',local:[0,0,0]});await squeeze('right',0);await wait(300);
  assert.equal((await kit()).modes.freshener,'mirror');check('letting go of the freshener by the mirror hangs it');

  const haptics=await page.evaluate(()=>window.__nightDrive.xr.diagnostics().haptics);
  assert.ok(haptics.sent+haptics.noActuator>5,'grab, shake and light send haptic pulses');check(`haptic pulses requested (${haptics.sent} sent, ${haptics.noActuator} without an actuator in the emulator)`);
  assert.deepEqual(result.errors,[]);check('no page errors');
}catch(error){result.failure=error.message;console.error(error);process.exitCode=1;}
finally{await fs.writeFile('evidence/glovebox-xr.json',JSON.stringify(result,null,2));await browser.close();}
