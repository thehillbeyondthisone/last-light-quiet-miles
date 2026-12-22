import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),result={checks:[],errors:[],requests:[]};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('response',response=>{if(response.status()>=400)result.requests.push({url:response.url(),status:response.status()});});
const check=name=>{result.checks.push(name);console.log(name);};
const kit=()=>page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics());
const choose=name=>page.locator(`[data-gb-action="gb.${name}"]`).click();
try{
  await page.goto(new URL('?scene=journey&deck=winamp&debug=1',origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().pipeAsset==='ready');
  await page.waitForFunction(()=>window.__nightDrive.cockpit.winampDiagnostics()?.visible);
  assert.equal(await page.locator('#deck').inputValue(),'winamp');
  check('Winamp is a selectable independent head unit with a default skin');
  await page.locator('#hide-ui').click();
  await page.locator('#weather-toggle').click();
  assert.ok(await page.locator('#weather-panel').isVisible());
  await page.locator('#weather-rain-amount').fill('35');
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.rainAmount),.35);
  await page.waitForFunction(()=>window.__nightDrive.state.weatherIntensity>0&&window.__nightDrive.state.weatherIntensity<.6);
  await page.locator('#weather-rain-amount').fill('0');
  await page.waitForFunction(()=>window.__nightDrive.atmosphere.rain.params.count===0);
  await page.locator('#weather-rain-amount').fill('65');
  await page.waitForFunction(()=>window.__nightDrive.atmosphere.rain.params.count>0);
  await page.locator('[data-weather-action="wipers"]').click();
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.wipers),1);
  await page.locator('#weather-close').click();
  check('Weather remains accessible with the overlay hidden; amount controls GPU rain and wipers');
  await page.keyboard.press('b');
  await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().door>1.8);
  assert.ok(await page.locator('#glovebox-controls').isVisible());
  for(const name of ['map','manual','eightball','freshener']){
    await choose(name);assert.equal((await kit()).hand,name);
    if(name==='map'){await page.keyboard.press('u');await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().mapOpen>.8);}
  }
  await page.keyboard.press('q');assert.equal((await kit()).hand,null);
  check('Glovebox keyboard entry and labeled item selection work for every tray item');
  await choose('lighter');await page.keyboard.press('u');assert.equal((await kit()).lighterLit,true);
  await choose('pipe');assert.equal((await kit()).hand,'pipe');assert.equal((await kit()).left,'lighter');
  await page.keyboard.press('u');await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().pipeLit);
  await page.waitForFunction(()=>!window.__nightDrive.cockpit.glovebox.diagnostics().left);
  check('Painted pipe loads, transfers the lit lighter, and lights through the explicit Use action');
  // Deliberately place its existing invisible held hit volume across a real switch's
  // ray. This reproduces the obstruction without relying on one camera resolution.
  const point=await page.evaluate(()=>{
    const a=window.__nightDrive,target=a.targets.find(t=>t.userData.action==='lights'),V=a.seat.constructor;
    a.camera.lookAt(target.getWorldPosition(new V()));a.camera.updateMatrixWorld(true);
    const hit=a.cockpit.glovebox.items.pipe.hits[0];hit.position.copy(a.cockpit.glovebox.items.pipe.group.worldToLocal(a.camera.localToWorld(new V(0,0,-.15))));
    hit.scale.setScalar(4);return a.project('lights');
  });
  const lights=await page.evaluate(()=>window.__nightDrive.state.lights);
  await page.mouse.click(point.x,point.y);
  assert.notEqual(await page.evaluate(()=>window.__nightDrive.state.lights),lights);
  await page.keyboard.press('u');
  assert.equal(await page.evaluate(()=>window.__nightDrive.skyRibbons.visionJourney.diagnostics().session),true);
  await page.keyboard.press('g');
  check('An overlapping held-pipe hitbox lets dashboard clicks through; U still puffs the pipe');
  await page.keyboard.press('q');await page.keyboard.press('b');
  await page.evaluate(()=>{const a=window.__nightDrive;a.activate('park');a.camera.rotation.set(-.30,-.35,0,'YXZ');});
  await page.waitForTimeout(600);
  await page.screenshot({path:'evidence/cabin-desktop-after.png'});
  result.pipe=await page.evaluate(()=>{const a=window.__nightDrive,m=a.cockpit.glovebox.nodes.pipe.children.find(c=>c.userData.pipeBounds);return {name:m.name,...m.userData};});
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.requests,[]);
}catch(error){result.failure=error.stack;await page.screenshot({path:'evidence/cabin-desktop-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/cabin-desktop-tests.json',JSON.stringify(result,null,2));await browser.close();}
