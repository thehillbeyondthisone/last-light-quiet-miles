import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
url.searchParams.set('scene','east-port');url.searchParams.set('debug','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),result={checks:[],errors:[],failedRequests:[]};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({status:response.status(),url:response.url()});});
const echo=()=>page.evaluate(()=>window.__nightDrive.echoCity.diagnostics());
const check=name=>{result.checks.push(name);console.log(name);};
const range=(key,value)=>page.locator(`#debug-${key}`).evaluate((input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));},String(value));

try{
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.locator('#debug-toggle').click();
  await page.getByLabel('Music pulses',{exact:true}).uncheck();
  await range('echoPulseIntensity',.5);await range('echoThreshold',1);await range('echoIntensity',0);
  assert.equal((await echo()).automatic,false);assert.equal((await echo()).pulseIntensity,.5);assert.equal((await echo()).pulseThreshold,1);
  await page.locator('#close-debug').click();
  await page.locator('[data-action="ignition"]').click();await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>{const a=window.__nightDrive;return a.musicReactor.levels.gate>.9&&a.musicReactor.levels.energy>.05;},null,{timeout:60000});
  assert.equal((await echo()).totalPhrases,0);
  check('Settings controls reach the running echo; Music pulses off suppresses actual playing audio');

  await page.locator('#debug-toggle').click();await page.getByLabel('Music pulses',{exact:true}).check();
  await page.waitForTimeout(700);assert.equal((await echo()).totalPhrases,0);
  await range('echoThreshold',.03);await page.locator('#close-debug').click();
  await page.waitForFunction(()=>window.__nightDrive.echoCity.diagnostics().totalPhrases>0,null,{timeout:15000});
  result.music=await page.evaluate(()=>({echo:window.__nightDrive.echoCity.diagnostics(),packets:window.__nightDrive.echoCity.pulse.packets.map(p=>p.value.w),audio:window.__nightDrive.audio?.diagnostics?.()}));
  assert.ok(result.music.packets.some(strength=>strength>0&&strength<=.5));
  assert.equal(result.music.echo.liveGain,0);
  check('lowering the threshold sends a half-intensity traveling wave from real music with window weave at zero');

  result.gpu=await page.evaluate(async()=>{
    const a=window.__nightDrive,e=a.echoCity,r=a.renderer,T=window.THREE,scene=a.rig.parent,loop=r.getAnimationLoop();
    r.setAnimationLoop(null);
    const levels={...a.musicReactor.levels,spectrum:Float32Array.from(a.musicReactor.levels.spectrum)};
    const target=new T.RenderTarget(240,150,{type:T.HalfFloatType});
    const draw=async()=>{scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);
      const data=await r.readRenderTargetPixelsAsync(target,0,0,240,150);return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);};
    const difference=(a,b)=>{let sum=0,count=0;for(let i=0;i<a.length;i++)if(i%4!==3){const d=Math.abs(a[i]-b[i]);sum+=d;if(d>.002)count++;}return{sum,count};};
    try{
      a.settings.set('echoThreshold',0);
      const sample=async intensity=>{
        a.settings.set('echoPulseIntensity',intensity);e.setEnabled(false);e.setEnabled(true);
        for(let i=0;i<9;i++)e.update(a.state,.1,{},false,levels);
        const gain=e.pulse.uniforms.gain.value;e.pulse.uniforms.gain.value=0;const off=await draw();
        e.pulse.uniforms.gain.value=gain;const on=await draw();
        return{strength:e.pulse.packets.find(p=>p.value.w>0).value.w,...difference(off,on)};
      };
      return{low:await sample(.25),high:await sample(1.5)};
    }finally{r.setRenderTarget(null);target.dispose();r.setAnimationLoop(loop);}
  });
  assert.ok(result.gpu.low.count>0&&result.gpu.high.sum>result.gpu.low.sum*3);
  assert.ok(Math.abs(result.gpu.high.strength/result.gpu.low.strength-6)<1e-8);
  check('GPU pixels show stronger traveling echoes when the music pulse intensity increases');

  await page.locator('#debug-toggle').click();await range('echoPulseIntensity',0);await range('echoThreshold',1);
  await page.getByLabel('Music pulses',{exact:true}).uncheck();await page.locator('#close-debug').click();
  await page.evaluate(()=>{const e=window.__nightDrive.echoCity;e.setEnabled(false);e.setEnabled(true);});
  await page.locator('#echo-send').click();
  const manual=await page.evaluate(()=>window.__nightDrive.echoCity.timeline.events.find(e=>e.strength>0)?.strength);
  assert.equal(manual,1);
  await page.waitForFunction(()=>document.querySelector('#echo-status').textContent.includes('Manual pulses only'));
  check('manual Send retains full strength with automatic pulses off, zero intensity and maximum threshold');

  await page.reload();await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.locator('#debug-toggle').click();
  assert.equal(await page.getByLabel('Music pulses',{exact:true}).isChecked(),false);
  assert.equal(await page.locator('#debug-echoPulseIntensity').inputValue(),'0');assert.equal(await page.locator('#debug-echoThreshold').inputValue(),'1');
  await page.getByRole('button',{name:'Reset Echo City',exact:true}).click();
  assert.equal((await echo()).pulseIntensity,1);assert.equal((await echo()).pulseThreshold,.05);assert.equal((await echo()).automatic,true);
  await page.screenshot({path:'evidence/echo-music-controls.png'});
  check('pulse preferences survive reload and Reset Echo City restores the default controls');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  await fs.writeFile('evidence/echo-music-tests.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
}catch(error){
  console.error(JSON.stringify({...result,startup:await page.locator('#startup-status').textContent().catch(()=>null)},null,2));
  await page.screenshot({path:'evidence/echo-music-failure.png'}).catch(()=>{});throw error;
}finally{await browser.close();}
