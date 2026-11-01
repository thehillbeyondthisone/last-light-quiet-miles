import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
page.on('pageerror',error=>errors.push(error.message));
try{
  await page.goto(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/?scene=journey&debug=1');
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  const snapshot=()=>page.evaluate(()=>{const a=window.__nightDrive;return{target:a.state.targetSpeed,speed:a.state.speed,gear:a.state.gear,cruise:a.state.cruise,ignition:a.state.ignition,tempo:a.state.tempoCruise,readout:document.querySelector('#cruise-target').textContent,speedometer:document.querySelector('#speed').textContent,rockers:['cruiseUp','cruiseDown'].map(id=>a.targets.some(t=>t.userData.action===id))};});
  const initial=await snapshot();
  await page.locator('[data-action="cruiseUp"]').click();
  let s=await snapshot();assert.equal(s.target,initial.target+5);assert.equal(s.ignition,false);assert.equal(s.gear,'P');assert.equal(s.speed,0);assert.equal(s.cruise,false);
  await page.locator('[data-action="cruiseUp"]').blur();await page.keyboard.press('Minus');
  s=await snapshot();assert.equal(s.target,initial.target);assert.match(s.readout,new RegExp(`target ${initial.target} km/h`));assert.ok(s.rockers.every(Boolean));
  await page.locator('[data-action="ignition"]').click();
  await page.evaluate(()=>{const a=window.__nightDrive;a.renderer.setAnimationLoop(null);Object.assign(a.state,{speed:48,gear:'D',parked:false});});
  await page.locator('[data-action="cruiseSet"]').click();s=await snapshot();
  assert.equal(s.target,48);assert.equal(s.cruise,true);assert.equal(s.speedometer,'48');assert.match(s.readout,/target 48 km\/h/);
  await page.evaluate(()=>window.__nightDrive.activate('tempoCruise'));
  await page.locator('[data-action="cruiseDown"]').click();s=await snapshot();assert.equal(s.target,43);assert.equal(s.tempo,false);assert.equal(s.cruise,true);
  await page.locator('#hide-ui').click();
  const rocker=await page.evaluate(()=>window.__nightDrive.project('cruiseUp'));
  assert.ok(rocker&&rocker.z<1);await page.mouse.click(rocker.x,rocker.y);s=await snapshot();assert.equal(s.target,48);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({checks:['parked adjustment never starts or shifts car','buttons and keyboard change target in km/h','SET matches the actual speedometer','manual adjustment cancels Tempo cruise','physical steering-wheel rocker responds to a ray click'],state:s,errors},null,2));
}finally{await browser.close();}
