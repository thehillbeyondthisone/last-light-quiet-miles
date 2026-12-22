import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const baseline=process.argv.includes('--baseline');
const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const report={phase:baseline?'before':'after',checks:[],errors:[],requests:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.on('pageerror',error=>report.errors.push(error.message));
page.on('response',response=>{if(response.status()>=400)report.requests.push({url:response.url(),status:response.status()});});
const check=name=>{report.checks.push(name);console.log(name);};
try{
  await page.goto(new URL('?scene=journey&car=master&debug=1',origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready||document.querySelector('#startup-status')?.textContent.startsWith('Could not load'),null,{timeout:180000});
  assert.equal(await page.evaluate(()=>!!window.__nightDrive?.ready),true,await page.locator('#startup-status').textContent());
  await page.locator('#drive').click();
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(()=>window.__nightDrive.cockpit.master),true);
  check('The Blender car loads through the normal drive entry point');
  await page.evaluate(()=>{document.body.classList.add('ui-hidden');});
  await page.screenshot({path:`evidence/game-ready-${report.phase}-driver.png`});
  report.diagnostics=await page.evaluate(()=>window.__nightDrive.diagnostics());
  if(!baseline){
    assert.equal(await page.locator('#eye-height').inputValue(),String(report.diagnostics.seat[1]));
    check('Displayed eye height matches the actual seated camera');
    const initial=await page.evaluate(()=>window.__nightDrive.cockpit.diagnostics());
    assert.equal(initial.materials.glassPanes,8);
    assert.equal(initial.motion.outerDoorSkins,2);
    assert.equal(initial.displays.livePanels.length,4);
    assert.equal(initial.unwiredControls.length,0);
    assert.ok(initial.gloveboxOpeningTriangles>0);
    check('The export retains fitted glazing, two movable outer door skins and every mapped control');
    await page.evaluate(()=>{const a=window.__nightDrive;if(!a.state.ignition)a.activate('ignition');a.activate('gearD');a.activate('cruise');});
    await page.waitForFunction(()=>window.__nightDrive.state.speed>8,{timeout:15000});
    const start=await page.evaluate(()=>window.__nightDrive.state.travel);
    await page.waitForTimeout(2500);
    assert.ok(await page.evaluate(start=>window.__nightDrive.state.travel>start+2,start));
    check('Ignition, drive selection and cruise move the car along the route');
    await page.evaluate(()=>{const a=window.__nightDrive;a.activate('park');a.activate('wipers');a.activate('rain');if(!a.state.rain)a.activate('rain');});
    await page.waitForTimeout(500);
    assert.ok(await page.evaluate(()=>window.__nightDrive.cockpit.windshield));
    assert.ok(await page.evaluate(()=>window.__nightDrive.rearView));
    check('The rebuilt cockpit supplies the wet windshield and live rear-view mirror');
    for(const action of ['doorL','doorR','windowDriver','window','ttopL','ttopR','visorL','visorR']){
      const before=await page.evaluate(id=>window.__nightDrive.state[id],action);
      await page.evaluate(id=>window.__nightDrive.activate(id),action);
      await page.waitForTimeout(550);
      assert.notEqual(await page.evaluate(id=>window.__nightDrive.state[id],action),before);
      await page.evaluate(id=>window.__nightDrive.activate(id),action);
    }
    check('Window, removable roof and visor controls survive state changes');
    await page.evaluate(()=>{document.body.classList.remove('ui-hidden');});
    for(const deck of ['winamp','alpine','stock']){
      await page.locator('#deck').selectOption(deck);
      await page.waitForFunction(kind=>{const cockpit=window.__nightDrive.cockpit;return cockpit.deck===kind&&(kind==='stock'||(kind==='winamp'?cockpit.winampDiagnostics():cockpit.alpineDiagnostics())?.visible);},deck,{timeout:60000});
      await page.waitForTimeout(400);
      if(deck==='winamp'){
        await page.evaluate(()=>{const a=window.__nightDrive;window.__savedView=a.camera.rotation.toArray();a.camera.rotation.set(-.30,-.35,0,'YXZ');document.body.classList.add('ui-hidden');});
        await page.screenshot({path:'evidence/game-ready-winamp.png'});
        await page.evaluate(()=>{window.__nightDrive.camera.rotation.fromArray(window.__savedView);document.body.classList.remove('ui-hidden');});
      }
    }
    await page.locator('#deck').evaluate(element=>element.blur());
    assert.ok(await page.evaluate(()=>window.__nightDrive.cockpit.glovebox));
    await page.keyboard.press('b');
    await page.waitForFunction(()=>window.__nightDrive.state.glovebox);
    await page.locator('[data-gb-action="gb.map"]').click();
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().hand==='map');
    await page.keyboard.press('q');await page.keyboard.press('b');
    check('Head-unit selection and taking/stowing a glovebox item work in the rebuilt car');
    report.cockpit=await page.evaluate(()=>window.__nightDrive.cockpit.diagnostics?.());
    await page.evaluate(()=>document.body.classList.add('ui-hidden'));
    await page.screenshot({path:'evidence/game-ready-after-cabin.png'});
  }
  await page.goto(new URL('master.html',origin).href);
  await page.waitForFunction(()=>window.__z31Master,null,{timeout:120000});
  await page.waitForTimeout(700);
  report.model=await page.evaluate(()=>window.__z31Master);
  assert.ok(report.model.triangles>10000);
  if(!baseline)assert.deepEqual(report.model.features,{headlampPods:true,fittedRoof:true,fiveLugWheels:true});
  await page.screenshot({path:`evidence/game-ready-${report.phase}-exterior.png`});
  await page.locator('[data-view="rear"]').click();await page.waitForTimeout(400);
  await page.screenshot({path:`evidence/game-ready-${report.phase}-rear.png`});
  check('The same production asset loads in the exterior garage and rear view');
  assert.deepEqual(report.errors,[]);
  assert.deepEqual(report.requests,[]);
}catch(error){report.failure=error.stack;await page.screenshot({path:'evidence/game-ready-failure.png'}).catch(()=>{});throw error;}
finally{
  await fs.writeFile(`evidence/game-ready-${report.phase}-browser.json`,JSON.stringify(report,null,2));
  await browser.close();
}
