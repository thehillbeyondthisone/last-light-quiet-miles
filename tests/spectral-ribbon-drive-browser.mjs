import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5209/';
const scene=process.env.RIBBON_SCENE||'upstream';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[],result={scene};
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,500));}});
try{
  await page.addInitScript(()=>localStorage.setItem('z31.vibeSettings.v1',JSON.stringify({echoModel:'radial-v2',dmtAudio:false})));
  await page.goto(new URL(`?scene=${scene}&debug=1`,origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  result.preload=await page.evaluate(()=>window.__nightDrive.dmtPreload.diagnostics());
  await page.locator('#drive').click();
  await page.keyboard.press('Space');
  await page.evaluate(()=>window.__nightDrive.activate('swapTape'));
  if(!await page.evaluate(()=>window.__nightDrive.state.tape))await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>window.__nightDrive.spectralRibbon?.diagnostics().waveformFrames>20,null,{timeout:30000});
  result.music=await page.evaluate(()=>{
    const a=window.__nightDrive;document.body.classList.add('ui-hidden');
    return {ribbon:a.spectralRibbon.diagnostics(),audio:a.audio.diagnostics(),levels:{...a.musicReactor.levels,spectrum:undefined,peaks:undefined},anchors:a.spectralRibbon.anchors};
  });
  assert.ok(result.music.ribbon.active);assert.ok(result.music.ribbon.waveformRms>0);
  assert.equal(result.preload.status,'ready');
  await page.screenshot({path:`evidence/spectral-ribbon-${scene}-music.png`});
  await page.evaluate(()=>{const a=window.__nightDrive;a.settings.set('dmtEvolution','hold');a.settings.set('dmtMode',true);});
  await page.waitForFunction(()=>window.__nightDrive.spectralRibbon.diagnostics().vision>.65);
  await page.waitForTimeout(1000);
  result.vision=await page.evaluate(()=>window.__nightDrive.spectralRibbon.diagnostics());
  await page.screenshot({path:`evidence/spectral-ribbon-${scene}-vision.png`});
  // World-registered anchors stay fixed while the route frame moves with a
  // steering pose. The tracked camera and seated rig are never moved by silk.
  result.pose=await page.evaluate(()=>{
    const a=window.__nightDrive,anchors=JSON.stringify(a.spectralRibbon.anchors),seat=a.camera.position.toArray();
    a.state.heading+=.08;a.state.z-=3;return {anchors,seat};
  });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__nightDrive.spectralRibbon.anchors)),result.pose.anchors);
  assert.deepEqual(await page.evaluate(()=>window.__nightDrive.camera.position.toArray()),result.pose.seat);
  await page.evaluate(()=>{const a=window.__nightDrive;const input=document.querySelector('#debug-spectralRibbon');input.checked=false;input.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.waitForFunction(()=>!window.__nightDrive.spectralRibbon.root.visible);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('z31.vibeSettings.v1')).spectralRibbon),false);
  await page.evaluate(()=>window.__nightDrive.settings.set('spectralRibbon',true));
  await page.selectOption('#quality','low',{force:true});await page.waitForTimeout(400);
  result.low=await page.evaluate(()=>window.__nightDrive.spectralRibbon.diagnostics());
  assert.ok(result.low.triangles<result.music.ribbon.triangles);
  assert.deepEqual(errors,[]);result.errors=errors;delete result.pose;
  console.log(JSON.stringify({scene,preload:result.preload.status,music:result.music.ribbon,vision:result.vision,low:result.low,errors}));
}catch(error){
  result.error=error.stack;result.errors=errors;
  result.status=await page.evaluate(()=>({stage:document.querySelector('#startup-status')?.textContent,preload:window.__dmtPreload?.diagnostics(),ribbon:window.__nightDrive?.spectralRibbon?.diagnostics(),audio:window.__nightDrive?.audio.diagnostics(),levels:window.__nightDrive?.musicReactor.diagnostics()})).catch(()=>null);
  await page.screenshot({path:`evidence/spectral-ribbon-${scene}-failure.png`}).catch(()=>{});console.error(JSON.stringify(result));throw error;
}finally{await fs.writeFile(`evidence/spectral-ribbon-${scene}-tests.json`,JSON.stringify(result,null,2));await browser.close();}
