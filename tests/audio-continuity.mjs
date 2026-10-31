// Exercise the default local cassette for longer than a short startup burst.
// Run against the loopback launcher, which supplies /local-tape.mp3.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {MILKDROP_PRESETS} from '../src/z31/milkdropPresets.js';

const url=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/?drive=nsane';
const evidence='evidence/audio-continuity.json';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const result={testedAt:new Date().toISOString(),url,samples:[],errors:[],failedRequests:[],limits:['Browser media clock and analyser verify playback; physical headset audibility is not measured.']};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({status:response.status(),url:response.url()});});
await page.addInitScript(()=>{
  window.__audioMedia=[];window.__audioContexts=[];window.__audioEvents=[];window.__audioOutputs=[];
  const NativeAudio=window.Audio;
  window.Audio=function(...args){const media=new NativeAudio(...args);window.__audioMedia.push(media);
    for(const type of ['waiting','stalled','error','pause','ended','playing'])media.addEventListener(type,()=>window.__audioEvents.push({type,time:media.currentTime,at:performance.now()}));return media;};
  window.AudioContext=new Proxy(window.AudioContext,{construct(target,args){const context=Reflect.construct(target,args);window.__audioContexts.push(context);return context;}});
  // The pre-volume music analyser can stay active after the audible graph goes
  // silent. Measure the complete signal sent to the speakers as well.
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(destination,...args){
    const result=connect.call(this,destination,...args);
    if(destination===this.context.destination){const tap=this.context.createAnalyser();tap.fftSize=2048;connect.call(this,tap);window.__audioOutputs.push(tap);}
    return result;
  };
});
const sample=()=>page.evaluate(()=>{
  const app=window.__nightDrive,media=window.__audioMedia.at(-1),diagnostics=app.diagnostics(),startup=app.startup?.();
  return{at:performance.now(),speed:app.state.speed,audio:app.audio.diagnostics(),energy:app.audio.lowEnergy(),milkdrop:app.milkdrop?.diagnostics()||null,frame:diagnostics.frameMs,
    startup:startup?{ready:startup.ready,readyMs:startup.readyMs,failed:startup.failed}:null,asyncCompile:app.asyncCompile?.diagnostics()||null,
    media:{readyState:media.readyState,networkState:media.networkState,buffered:Array.from({length:media.buffered.length},(_,i)=>[media.buffered.start(i),media.buffered.end(i)]),error:media.error?.message||null},
    outputRms:window.__audioOutputs.map(tap=>{const data=new Float32Array(tap.fftSize);tap.getFloatTimeDomainData(data);return Math.sqrt(data.reduce((sum,value)=>sum+value*value,0)/data.length);}),
    contexts:window.__audioContexts.map(context=>context.state)};
});
try{
  const navigationAt=Date.now();await page.goto(url);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  result.readyMs=Date.now()-navigationAt;
  result.startup=await page.evaluate(()=>window.__nightDrive.startup?.()||null);
  console.log(`Drive ready in ${result.readyMs} ms; checking 50 seconds of driving audio.`);
  await page.keyboard.press('[');
  assert.ok((await page.locator('#milkdrop-preset').textContent()).includes(MILKDROP_PRESETS.at(-1).label));
  await page.keyboard.press(']');
  assert.match(await page.locator('#milkdrop-preset').textContent(),/Aurora/);
  await page.evaluate(()=>window.__nightDrive.settings.set('milkdropPreset','auto'));
  await page.locator('#drive').click();
  if(await page.evaluate(()=>!window.__nightDrive.state.tape))await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mediaTime>.2,null,{timeout:30000});
  result.samples.push(await sample());
  // Cross the automatic MilkDrop preset change at 32 seconds as well as the
  // cassette analysis startup; short smoke checks miss both boundaries.
  for(let i=0;i<25;i++){
    await page.waitForTimeout(2000);
    if(i===1){
      // Start night drive hides the NSANE overlay; the preset buttons remain
      // reachable by showing it again. Test real UI clicks during playback.
      if(await page.evaluate(()=>document.body.classList.contains('ui-hidden')))await page.keyboard.press('Tab');
      await page.locator('[data-action="milkdropNext"]').click();
      assert.equal(await page.locator('#milkdrop-preset').textContent(),'tunnel');
    }
    if(i===2){
      await page.locator('[data-action="milkdropPrev"]').click();
      assert.equal(await page.locator('#milkdrop-preset').textContent(),'aurora');
      await page.evaluate(()=>window.__nightDrive.settings.set('milkdropPreset','auto'));
    }
    if(i===4){
      const attempts=await page.evaluate(()=>window.__nightDrive.audio.diagnostics().recovery.attempts);
      await page.evaluate(()=>window.__audioContexts[0].suspend());
      await page.waitForFunction(before=>{const d=window.__nightDrive.audio.diagnostics();return d.context==='running'&&d.recovery.attempts>before;},attempts,{timeout:5000});
      result.interruptionRecovered=true;
    }
    result.samples.push(await sample());
    if((i+1)%10===0)console.log(`Cassette still playing at ${result.samples.at(-1).audio.mediaTime.toFixed(1)} s.`);
  }
  result.events=await page.evaluate(()=>window.__audioEvents);
  const first=result.samples[0],last=result.samples.at(-1),wallSeconds=(last.at-first.at)/1000,mediaSeconds=last.audio.mediaTime-first.audio.mediaTime;
  const gaps=result.samples.slice(1).map((after,i)=>{const before=result.samples[i];return{wall:(after.at-before.at)/1000,media:after.audio.mediaTime-before.audio.mediaTime};});
  const presetKeys=[...new Set(result.samples.map(sample=>sample.milkdrop?.presetKey).filter(Boolean))];
  result.continuity={wallSeconds,mediaSeconds,lagSeconds:wallSeconds-mediaSeconds,maxSampleGapSeconds:Math.max(...gaps.map(gap=>gap.wall)),maxIntervalLagSeconds:Math.max(...gaps.map(gap=>Math.abs(gap.wall-gap.media))),presetKeys,topSpeed:Math.max(...result.samples.map(sample=>sample.speed))};
  await fs.writeFile(evidence,JSON.stringify(result,null,2));
  for(let i=1;i<result.samples.length;i++){
    const before=result.samples[i-1],after=result.samples[i];
    assert.ok(after.audio.mediaTime>before.audio.mediaTime+1,`Cassette clock stalled after ${before.audio.mediaTime.toFixed(1)} s`);
    assert.equal(after.audio.mediaPaused,false);assert.equal(after.audio.error,false);assert.equal(after.audio.context,'running');
    assert.ok(after.outputRms.length>0&&after.outputRms.every(value=>Number.isFinite(value)&&value>1e-5),'The final speaker mix must remain audible');
  }
  assert.ok(mediaSeconds>=45,'The cassette must play for at least 45 seconds');
  assert.ok(Math.abs(wallSeconds-mediaSeconds)<1,'The cassette clock must keep pace with elapsed wall time');
  assert.ok(result.continuity.maxIntervalLagSeconds<1,'Playback must not freeze between samples');
  assert.ok(result.continuity.maxSampleGapSeconds<6,'The scene must not freeze its main thread for several seconds');
  assert.ok(result.continuity.topSpeed>10,'The continuity check must exercise a moving drive');
  assert.ok(presetKeys.length>=2,'Music must continue across an automatic MilkDrop preset change');
  assert.ok(result.samples.some(sample=>sample.energy>.01),'The music bus must contain an audible signal');
  assert.equal(result.interruptionRecovered,true,'A mid-drive suspension must recover without another click');
  assert.equal(result.errors.length,0);assert.equal(result.failedRequests.length,0);
  console.log(JSON.stringify({url:result.url,readyMs:result.readyMs,continuity:result.continuity,events:result.events,errors:result.errors,failedRequests:result.failedRequests,evidence},null,2));
}catch(error){result.failure=error.message;await fs.writeFile(evidence,JSON.stringify(result,null,2));throw error;
}finally{await browser.close();}
