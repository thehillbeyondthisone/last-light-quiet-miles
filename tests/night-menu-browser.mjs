import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright-core';
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
const browser=await chromium.launch({executablePath,headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'reduce'});
const report={errors:[]};
page.on('pageerror',err=>{console.error(err);report.errors.push(err.message);});
page.on('console',e=>{if(e.type()==='error'){console.error(e.text().slice(0,350));report.errors.push(e.text().slice(0,250));}});
const capture=name=>page.screenshot({path:'evidence/night-menu-'+name+'.png'});
const press=key=>page.keyboard.press(key);
const root=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196';
const visit=async path=>{
  await page.goto(new URL(path,root).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.__nightDrive?.ready||!document.getElementById('night-recovery').hidden,null,{timeout:120000});
  assert.equal(await page.locator('#night-recovery').isVisible(),false,await page.locator('#startup-status').textContent());
  await page.locator('#night-main').waitFor({state:'visible'});
};
const state=()=>page.evaluate(()=>{
  const {state:s,audio,road}=window.__nightDrive;
  return {travel:s.travel,gear:s.gear,ignition:s.ignition,speed:s.speed,cruise:s.cruise,
    rain:s.rainAmount,volume:s.volume,low:road.diagnostics().low,audio:audio.diagnostics().context};
});
try{
  await mkdir('evidence',{recursive:true});
  const opening=visit('/?scene=yokohama&car=master&start=international-bridge');
  await page.locator('#night-loading').waitFor();
  await page.locator('#night-art').evaluate(el=>el.decode());
  await capture('loading');
  await page.locator('#night-theme').click({timeout:90000});
  await opening;
  await page.locator('#night-theme[data-playing="true"]').waitFor();
  report.stages=await page.evaluate(()=>window.__nightDrive.startup().stages);
  const frameMarker=()=>page.evaluate(()=>window.__nightDrive.road.diagnostics().cosmoClock.angle);
  const startAngle=await frameMarker();
  await page.mouse.move(870,462);
  await capture('title');
  assert.equal(await page.locator('#night-destination').innerText(),'International Bridge');
  assert.equal(await page.locator('#drive').isEnabled(),true);
  for(const [name,width,height] of [['small',390,844],['short',740,380],['desktop',1440,900]]){
    await page.setViewportSize({width,height});
    await capture(name);
    for(const sel of ['#drive','#night-main [data-night-page="controls"]']){
      const b=await page.locator(sel).boundingBox();
      assert.ok(b&&b.x>0&&b.x+b.width<=width&&b.y>0&&b.y+b.height<=height,sel+' outside '+name);
    }
  }
  assert.equal(await frameMarker(),startAngle,'the title holds the world at its ready frame');
  await press('ArrowDown');await press('ArrowDown');await press('Enter');
  await page.locator('#night-routes').waitFor();
  await page.locator('[data-route="journey"]').click();
  await page.locator('#night-preview').evaluate(img=>img.decode());
  await capture('routes');
  assert.equal(await page.locator('#night-apply').innerText(),'Load route');
  await page.locator('[data-route="shops"]').click();
  await page.locator('#night-preview').evaluate(img=>img.decode());
  await capture('shops');
  await press('Escape');
  await page.locator('[data-night-page="settings"]').click();
  await page.locator('#night-quality').selectOption('low');
  await page.locator('#night-rain').press('Home');
  await page.locator('#night-volume').press('End');
  await page.locator('#night-dmt').press('End');
  const mushroomValues=()=>page.evaluate(()=>{
    const {mushroomWarp,mushroomColor,mushroomTiming,mushroomDrift}=window.__nightDrive.settings.values;
    return [mushroomWarp,mushroomColor,mushroomTiming,mushroomDrift];
  });
  assert.deepEqual(await mushroomValues(),[1,1,60,35]);
  for(const [value,timing,drift] of [[50,35,15],[100,60,35],[150,80,65],[200,100,100],[0,0,0]]){
    const button=page.locator('#mushroom-presets button[value="'+value+'"]');
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#night-mushroom-warp').inputValue(),String(value));
    assert.equal(await page.locator('#night-mushroom-color').inputValue(),String(value));
    assert.deepEqual(await mushroomValues(),[value/100,value/100,timing,drift]);
  }
  await page.locator('#night-mushroom-warp').press('End');
  await page.locator('#night-mushroom-color').press('ArrowRight');
  await page.locator('#night-mushroom-timing').press('End');
  await page.locator('#night-mushroom-timing').press('ArrowLeft');
  await page.locator('#night-mushroom-drift').press('ArrowRight');
  assert.equal(await page.locator('output[for="night-mushroom-timing"]').innerText(),'95%');
  assert.equal(await page.locator('output[for="night-mushroom-drift"]').innerText(),'5%');
  assert.equal(await page.locator('#mushroom-presets [aria-pressed="true"]').count(),0);
  assert.equal(await page.locator('output[for="night-dmt"]').innerText(),'150%');
  assert.equal(await page.locator('output[for="night-mushroom-warp"]').innerText(),'200%');
  assert.equal(await page.locator('output[for="night-mushroom-color"]').innerText(),'5%');
  assert.deepEqual(await mushroomValues(),[2,.05,95,5]);
  const preferences=report.settings=await state();
  assert.equal(preferences.low,true);assert.equal(preferences.rain,0);assert.equal(preferences.volume,1);
  await capture('settings');
  await page.locator('#night-quality').selectOption('balanced');
  await page.locator('#night-rain').press('End');
  await press('Escape');
  await page.locator('[data-night-page="controls"]').click();
  await capture('controls');
  await press('Escape');
  await page.locator('#drive').click();
  assert.equal(await page.locator('#night-theme').getAttribute('aria-pressed'),'false');
  await page.mouse.move(765,389);
  await page.waitForFunction(()=>window.__nightDrive.state.travel>8);
  await press('Escape');
  await page.locator('#night-resume').waitFor();
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().context==='suspended');
  report.paused=await state();
  await capture('paused');
  await page.waitForTimeout(500);
  assert.deepEqual(await state(),report.paused);
  await page.locator('#night-restart').click();await page.locator('#night-no').click();
  await press('Escape');
  await page.waitForFunction(d=>window.__nightDrive.state.travel>d+4,report.paused.travel);
  report.resumed=await state();
  assert.equal(report.resumed.audio,'running');
  await page.mouse.move(720,23);await page.locator('#night-pause').click();
  await page.locator('[data-night-page="routes"]').click();
  await page.locator('[data-route="shops"]').click();
  await page.locator('#night-car').selectOption('original');
  await page.locator('#night-apply').click();
  await page.locator('#night-yes').click();
  await page.waitForURL(u=>u.searchParams.get('scene')==='yokohama'&&u.searchParams.get('start')==='kaigan-dori'&&!u.searchParams.has('car'));
  await page.locator('#night-main').waitFor({state:'visible',timeout:120000});
  assert.equal(await page.locator('#night-destination').innerText(),'Kaigan-dori');
  assert.ok(await page.evaluate(()=>window.__nightDrive.road.startAtShops));
  assert.equal((await state()).volume,1);
  assert.deepEqual(await mushroomValues(),[2,.05,95,5]);
  await page.locator('#night-park button').click();
  await page.locator('#night-shell').waitFor({state:'hidden'});
  report.parked=await state();
  assert.ok(!report.parked.cruise&&!report.parked.ignition&&report.parked.speed===0);
  await press('Tab');await page.locator('#console').waitFor();
  await press('Escape');await page.locator('#night-resume').click();
  await page.locator('#drive').click();
  await page.mouse.move(640,350);
  await page.waitForFunction(()=>window.__nightDrive.state.travel>28||window.__nightDrive.state.contacts>0);
  report.kaigan=await state();
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.contacts||0),0);
  assert.ok(report.kaigan.cruise);
  await capture('kaigan');
  assert.deepEqual(report.errors,[]);
  console.log(report);
}catch(error){
  await capture('failure').catch(()=>{});
  console.log(await page.locator('#startup-status').textContent().catch(()=>null));
  throw error;
}finally{
  await writeFile('evidence/night-menu.json',JSON.stringify(report,null,2));
  await browser.close();
}
