// Real recorded buffers and Web Audio rendering: lifecycle, RPM response,
// fallback, loop seams, mute and integration with the existing head unit.
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {ENGINE_CLIPS,engineSampleMix} from '../src/z31/engineAudio.js';

for(const state of [{},{running:true,rpm:NaN},{running:true,rpm:Infinity,load:Infinity},{running:true,rpm:-100,load:9,open:-2}]){
  for(const value of Object.values(engineSampleMix(state)))assert.ok(Number.isFinite(value));
}
assert.equal(engineSampleMix({running:false,rpm:4000}).idle,0);
assert.equal(engineSampleMix({running:false,rpm:4000}).acceleration,0);
assert.ok(engineSampleMix({running:true,rpm:780}).idle>0);
assert.ok(engineSampleMix({running:true,rpm:3500,load:.8}).acceleration>engineSampleMix({running:true,rpm:780}).acceleration);

const root=path.resolve('.'),server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1'),pathname=url.pathname;
    if(pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Engine audio verification</title>');return;}
    if(pathname==='/engineAudio.js'){res.setHeader('Content-Type','text/javascript');res.end(await fs.readFile(path.join(root,'src/z31/engineAudio.js')));return;}
    const file=Object.values(ENGINE_CLIPS).includes(pathname)?path.join(root,'public',pathname):null;
    if(!file){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type','audio/wav');res.end(await fs.readFile(file));
  }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const result={testedAt:new Date().toISOString(),checks:[],errors:[],limits:['Decoded rendering and playback are measured. Subjective listening and physical headset output are not measured.']};
let appPage;
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});appPage=page;page.on('pageerror',error=>result.errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const renders=await page.evaluate(async()=>{
    const {createEngineAudio,ENGINE_CLIPS}=await import('/engineAudio.js');
    const ctx=new OfflineAudioContext(1,48000,24000),buffers={};
    for(const [id,url]of Object.entries(ENGINE_CLIPS))buffers[id]=await ctx.decodeAudioData(await(await fetch(url)).arrayBuffer());
    const metrics=buffer=>{
      const data=buffer.getChannelData(0);let squares=0,peak=0,maxStep=0;
      for(let i=0;i<data.length;i++){squares+=data[i]**2;peak=Math.max(peak,Math.abs(data[i]));if(i)maxStep=Math.max(maxStep,Math.abs(data[i]-data[i-1]));}
      return{duration:buffer.duration,rms:Math.sqrt(squares/data.length),peak,seam:Math.abs(data[0]-data.at(-1)),maxStep,finite:data.every(Number.isFinite)};
    };
    const assetMetrics=Object.fromEntries(Object.entries(buffers).map(([id,buffer])=>[id,metrics(buffer)]));
    const loadBuffer=url=>Promise.resolve(buffers[Object.keys(ENGINE_CLIPS).find(id=>ENGINE_CLIPS[id]===url)]);
    const run=async(mix,{offAt=null,masterMuted=false}={})=>{
      const sr=24000,context=new OfflineAudioContext(1,sr*8,sr),master=context.createGain();master.gain.value=masterMuted?0:1;master.connect(context.destination);
      const sound=createEngineAudio(context,master,{loadBuffer});await sound.ready;
      sound.update(mix);const start=sound.diagnostics();sound.update(mix);sound.update(mix);
      const changes=[];
      if(offAt!==null)changes.push(context.suspend(offAt).then(()=>{sound.update({...mix,running:false});return context.resume();}));
      const buffer=await context.startRendering();await Promise.all(changes);
      const data=buffer.getChannelData(0),segment=(start,end)=>{
        const samples=data.slice(Math.floor(start*sr),Math.floor(end*sr));let power=0,peak=0,step=0;
        for(let i=0;i<samples.length;i++){power+=samples[i]**2;peak=Math.max(peak,Math.abs(samples[i]));if(i)step=Math.max(step,Math.abs(samples[i]-samples[i-1]));}
        return{rms:Math.sqrt(power/samples.length),peak,step,finite:samples.every(Number.isFinite)};
      };
      const output={start,finish:sound.diagnostics(),startup:segment(.1,1.8),steady:segment(3,4),tail:segment(7,8),full:metrics(buffer)};
      sound.dispose();return output;
    };
    const idle=await run({running:true,rpm:780,load:0,open:0});
    const acceleration=await run({running:true,rpm:3200,load:.9,open:0});
    const off=await run({running:true,rpm:2000,load:.4},{offAt:4.5});
    const muted=await run({running:true,rpm:3200,load:1},{masterMuted:true});

    // Fulfil asynchronous loads only after the key is switched back off.
    const cancelledContext=new OfflineAudioContext(1,24000,24000),pending=[];
    const cancelled=createEngineAudio(cancelledContext,cancelledContext.destination,{loadBuffer:url=>new Promise(resolve=>pending.push(()=>resolve(buffers[Object.keys(ENGINE_CLIPS).find(id=>ENGINE_CLIPS[id]===url)])))});
    cancelled.update({running:true,rpm:780});cancelled.update({running:false});for(const done of pending)done();await cancelled.ready;
    const cancelledState=cancelled.diagnostics();cancelled.dispose();
    const failed=createEngineAudio(cancelledContext,cancelledContext.destination,{loadBuffer:async()=>{throw new Error('deliberate missing asset');}});
    await failed.ready;const fallback=failed.update({running:true,rpm:780}),failedState=failed.diagnostics();failed.dispose();
    const restartContext=new OfflineAudioContext(1,24000,24000),restart=createEngineAudio(restartContext,restartContext.destination,{loadBuffer});
    await restart.ready;restart.update({running:true,rpm:780});restart.update({running:false});restart.update({running:true,rpm:780});
    const restartState=restart.diagnostics();await restartContext.startRendering();restart.dispose();
    const unloadedContext=new OfflineAudioContext(1,24000,24000),unloadedPending=[];
    const unloaded=createEngineAudio(unloadedContext,unloadedContext.destination,{loadBuffer:url=>new Promise(resolve=>unloadedPending.push(()=>resolve(buffers[Object.keys(ENGINE_CLIPS).find(id=>ENGINE_CLIPS[id]===url)])))});
    unloaded.dispose();for(const done of unloadedPending)done();await unloaded.ready;
    const lateContext=new OfflineAudioContext(1,24000*4,24000),latePending=[];
    const late=createEngineAudio(lateContext,lateContext.destination,{loadBuffer:url=>new Promise(resolve=>latePending.push(()=>resolve(buffers[Object.keys(ENGINE_CLIPS).find(id=>ENGINE_CLIPS[id]===url)])))});
    late.update({running:true,rpm:780,load:0});
    const delayedLoad=lateContext.suspend(2).then(async()=>{for(const done of latePending)done();await late.ready;return lateContext.resume();});
    await lateContext.startRendering();await delayedLoad;const lateState=late.diagnostics();late.dispose();
    return{assetMetrics,idle,acceleration,off,muted,cancelledState,fallback,failedState,restartState,lateState,disposedDuringLoad:unloaded.diagnostics()};
  });
  result.renders=renders;
  for(const [id,clip]of Object.entries(renders.assetMetrics)){
    assert.ok(clip.finite&&clip.rms>.12&&clip.rms<.23&&clip.peak<.9,`${id}: bounded normalized recording`);
    if(id!=='startup')assert.ok(clip.seam<clip.maxStep&&clip.seam<.025,`${id}: no seam spike`);
  }
  assert.equal(renders.idle.start.starts,1);assert.equal(renders.idle.finish.starts,1,'steady updates must not retrigger the starter');
  assert.equal(renders.restartState.starts,2);assert.equal(renders.restartState.loops,2,'restarts reuse the two continuous voices');
  assert.equal(renders.cancelledState.starts,0,'cancelled ignition must not fire a delayed startup');
  assert.equal(renders.lateState.starts,0);assert.equal(renders.lateState.skippedLateStarts,1,'slow downloads must join the running engine without replaying a stale starter');
  assert.equal(renders.fallback,1);assert.equal(renders.failedState.status,'fallback');assert.equal(renders.failedState.loops,0);
  assert.equal(renders.disposedDuringLoad.status,'disposed');assert.equal(renders.disposedDuringLoad.loops,0);
  assert.ok(renders.idle.startup.rms>.01&&renders.idle.steady.rms>.008,'actual startup and idle must reach the output');
  assert.ok(renders.acceleration.steady.rms>renders.idle.steady.rms*1.1,'loaded driving must produce a stronger engine output');
  assert.ok(renders.off.tail.rms<1e-6,'engine must fade out after ignition off');
  assert.equal(renders.muted.full.rms,0,'global master mute must silence recorded engines');
  for(const render of [renders.idle,renders.acceleration,renders.off])assert.ok(render.full.finite&&render.full.peak<.3);
  result.checks.push('real sample decode, normalization, startup edges, loop boundaries, equal-power RPM blend, engine-off fade, mute, asynchronous cancellation, rapid restart, missing-asset fallback and disposal');

  // Save an actual render of the engine transitions for a human listening check.
  const preview=await page.evaluate(async()=>{
    const {createEngineAudio}=await import('/engineAudio.js'),sr=24000,ctx=new OfflineAudioContext(1,sr*15,sr),sound=createEngineAudio(ctx,ctx.destination);
    await sound.ready;sound.update({running:true,rpm:780,load:0,open:0});
    const scheduled=[];
    for(let i=0;i<100;i++){
      const at=3+i*.1,rpm=i<60?780+i*50:3780-(i-60)*75,load=i<60?.65:0;
      scheduled.push(ctx.suspend(at).then(()=>{sound.update({running:true,rpm,load,open:0});return ctx.resume();}));
    }
    scheduled.push(ctx.suspend(13.2).then(()=>{sound.update({running:false,rpm:0});return ctx.resume();}));
    const buffer=await ctx.startRendering();await Promise.all(scheduled);sound.dispose();
    const samples=buffer.getChannelData(0),bytes=new Uint8Array(44+samples.length*2),v=new DataView(bytes.buffer);
    const str=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i));};
    str(0,'RIFF');v.setUint32(4,bytes.length-8,true);str(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,samples.length*2,true);
    for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.round(samples[i]*32767),true);
    let data='';for(let i=0;i<bytes.length;i+=32768)data+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(data);
  });
  await fs.mkdir('evidence',{recursive:true});await fs.writeFile('evidence/engine-audio-preview.wav',Buffer.from(preview,'base64'));
  if(process.argv.includes('--app')){
    const requests=[],failures=[];
    page.on('request',request=>{if(request.url().includes('/audio/engine/'))requests.push(request.url());});
    page.on('response',response=>{if(response.status()>=400&&response.url().includes('/audio/engine/'))failures.push(response.url());});
    // The diagnostic mode runs the real app, DOM controls, state and head unit
    // without scenery compilation. Override the URL to check a complete scene.
    const appUrl=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/?pipeline=1&post=0';
    await page.goto(appUrl);
    await page.waitForFunction(()=>window.__nightDrive?.ready||document.querySelector('#startup-status')?.textContent.startsWith('Could not load'),null,{timeout:45000});
    assert.ok(await page.evaluate(()=>window.__nightDrive?.ready),await page.locator('#startup-status').textContent());
    console.log('App ready; checking ignition and local sample requests.');
    assert.equal(requests.length,0,'engine audio must wait for a user gesture');
    await page.locator('[data-action="ignition"]').click();
    await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().soundscape?.recordedEngine.status==='ready');
    const first=await page.evaluate(()=>window.__nightDrive.audio.diagnostics().soundscape);
    assert.equal(requests.length,3);assert.equal(first.recordedEngine.starts,1);assert.equal(first.musicBusIsolated,true);
    await page.waitForTimeout(2800);
    const after=await page.evaluate(()=>window.__nightDrive.audio.diagnostics().soundscape.recordedEngine);
    assert.equal(after.starts,1);assert.equal(after.starting,false);
    await page.keyboard.down('w');
    await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().soundscape.recordedEngine.idleRate>1.6,null,{timeout:5000});
    const revving=await page.evaluate(()=>window.__nightDrive.audio.diagnostics().soundscape.recordedEngine);
    await page.keyboard.up('w');assert.ok(revving.acceleration>0,'the actual pedal/state flow must blend into the recorded rev');
    await page.locator('[data-action="ignition"]').click();await page.waitForFunction(()=>!window.__nightDrive.state.ignition);
    await page.locator('[data-action="ignition"]').click();await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().soundscape.recordedEngine.starts===2);
    await page.locator('#mute').click();await page.waitForFunction(()=>window.__nightDrive.state.muted);
    const muted=await page.evaluate(()=>window.__nightDrive.audio.diagnostics());assert.equal(muted.volume,0);
    await page.locator('#mute').click();
    await page.locator('[data-action="ignition"]').click();
    await page.locator('#debug-toggle').click();assert.ok(await page.getByRole('link',{name:'Engine audio credits & previews'}).isVisible());
    await page.screenshot({path:'evidence/engine-audio-app.png'});
    assert.deepEqual(failures,[]);result.integration={appUrl,first,after,revving,requests,failures};
    result.checks.push('app: user gesture triggers exactly three local loads; startup once, ignition restart, global mute, isolated music bus, accessible attribution');
  }
  assert.deepEqual(result.errors,[]);
  console.log(JSON.stringify({checks:result.checks,assets:renders.assetMetrics,idleRms:renders.idle.steady.rms,accelerationRms:renders.acceleration.steady.rms},null,2));
}catch(error){
  result.failure=error.message;
  if(appPage){result.browserFailure=await appPage.evaluate(()=>({url:location.href,status:document.querySelector('#startup-status')?.textContent,ready:window.__nightDrive?.ready,startup:window.__nightDrive?.startup?.()})).catch(()=>null);await appPage.screenshot({path:'evidence/engine-audio-failure.png'}).catch(()=>{});console.error(JSON.stringify(result.browserFailure));}
  throw error;
}
finally{
  await fs.mkdir('evidence',{recursive:true});await fs.writeFile('evidence/engine-audio-tests.json',JSON.stringify(result,null,2)+'\n');
  await browser.close();await new Promise(resolve=>server.close(resolve));
}
