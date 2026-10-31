// Actual cassette -> shared music envelopes -> open-road sky and skyline.
// Run after npm run build, with the local serve.mjs preview listening.
// --nsane-only checks the song launcher after an unchanged journey was verified.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
const nsaneOnly=process.argv.includes('--nsane-only');
assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Use a local preview');
url.searchParams.set('scene','journey');url.searchParams.set('debug','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={testedAt:new Date().toISOString(),url:url.href,checks:[],poses:{},samples:[],errors:[],failedRequests:[],
  limitations:['Authored camera poses exercise the actual shipped scenery and effects; this is not an uninterrupted full lap or a native headset comfort check.']};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({url:response.url(),status:response.status()});});
const diagnostics=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
const check=name=>{result.checks.push(name);console.log(name);};
const eyePose=()=>page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};});
const frames=async(count=12)=>page.evaluate(count=>new Promise(resolve=>{
  const step=()=>--count<=0?resolve():requestAnimationFrame(step);requestAnimationFrame(step);
}),count);
async function controls(show){
  if(await page.locator('body').evaluate(element=>element.classList.contains('ui-hidden'))===show)await page.locator('#hide-ui').click();
}
async function pose(name,label=name){
  const authored=await page.evaluate(name=>{
    const a=window.__nightDrive,segments=a.road.layout.segments;
    const points=segments.flatMap(segment=>segment.samples);
    let candidates;
    if(name==='city')candidates=points.filter(p=>p.segmentId==='approach'&&p.z<-30&&p.z>-130);
    else if(name==='ramp')candidates=points.filter(p=>p.segmentId==='highway'&&p.distance>80&&p.distance<210);
    else if(name==='highway')candidates=points.filter(p=>p.segmentId==='highway'&&!p.covered&&p.distance>650&&p.distance<1100);
    else if(name==='coast')candidates=points.filter(p=>p.segmentId==='return'&&p.zone==='Coast road'&&p.x>550);
    else if(name==='tunnel')candidates=points.filter(p=>p.covered);
    if(!candidates?.length)throw new Error(`No authored ${name} pose`);
    const p=candidates[Math.floor(candidates.length*.5)];
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,
      speed:0,steer:0,cruise:false,parked:true,gear:'P',bumped:false,contacts:0});
    return{...p};
  },name);
  await page.waitForTimeout(400);await frames(16);
  result.poses[label]={authored,diagnostics:await diagnostics()};
  await controls(false);await page.screenshot({path:`evidence/living-sky-${label}.png`});
  return authored;
}

try{
  await fs.mkdir('evidence',{recursive:true});
  if(!nsaneOnly){
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await frames(12);
  result.initial=await diagnostics();
  assert.equal(result.initial.world.journey,true);assert.ok(result.initial.skyRibbons,'Sky ribbons must be wired into the actual journey');
  const seat=await eyePose();
  await page.locator('[data-action="ignition"]').click();await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>{
    const d=window.__nightDrive.diagnostics();return d.musicReactor.gate>.9&&d.musicReactor.spectrumSource==='fft'&&d.milkdrop.active;
  },null,{timeout:60000});
  for(let i=0;i<10;i++){
    await page.waitForTimeout(180);const d=await diagnostics();
    result.samples.push({music:d.musicReactor,sky:d.skyRibbons,skyline:d.skylineReactions});
  }
  assert.ok(result.samples.some(sample=>sample.music.spectrum.some((v,i)=>Math.abs(v-result.samples[0].music.spectrum[i])>.025)),
    'Cassette must supply changing real FFT values');
  assert.ok(result.samples.some(sample=>sample.skyline?.musicGain>0),'Existing background buildings must receive the actual music signal');
  assert.ok(result.samples.some(sample=>sample.sky.musicActive&&sample.sky.milkdropActive),'Sky ribbons must use the live music and shared MilkDrop texture');
  assert.equal(result.samples.at(-1).skyline.extraPasses,0);assert.equal(result.samples.at(-1).skyline.extraDrawCalls,0);
  check('the real cassette supplies changing FFT bands and active MilkDrop output to the journey');
  await page.keyboard.press('Space');
  for(const name of ['city','ramp','highway','coast'])await pose(name);
  assert.deepEqual(await eyePose(),seat,'Audio response and deck changes must preserve the seated camera and rig');
  check('city, ascending ramp, expressway and coast render from the unchanged driver seat');

  result.pixels=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,sky=a.skyRibbons,root=sky.root||sky.group,scene=a.rig.parent;
    if(!root)throw new Error('Sky ribbons must expose their root for visibility inspection');
    const loop=r.getAnimationLoop(),visible=root.visible;r.setAnimationLoop(null);
    const target=new T.RenderTarget(360,225,{type:T.HalfFloatType});
    const read=async target=>{
      const data=await r.readRenderTargetPixelsAsync(target,0,0,target.width,target.height);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);
    };
    const difference=(x,y)=>{let sum=0,max=0,count=0;for(let i=0;i<x.length;i++){if(i%4===3)continue;const d=Math.abs(x[i]-y[i]);sum+=d;max=Math.max(max,d);if(d>.001)count++;}return{sum,max,count};};
    const draw=async enabled=>{root.visible=enabled;scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);return read(target);};
    const height=async enabled=>{root.visible=enabled;for(let i=0;i<3;i++)a.atmosphere.update(a.state,0);return read(a.atmosphere.height.renderTarget);};
    try{
      const off=await draw(false),on=await draw(true),heightOn=await height(true),heightOff=await height(false);
      return{seatedSky:difference(off,on),heightContamination:difference(heightOn,heightOff),heightExcluded:root.userData.collisionHeightIgnore};
    }finally{root.visible=visible;r.setRenderTarget(null);target.dispose();r.setAnimationLoop(loop);}
  });
  assert.ok(result.pixels.seatedSky.count>12,'Sky ribbons must affect visible GPU pixels outside the city');
  assert.equal(result.pixels.heightExcluded,true);assert.equal(result.pixels.heightContamination.max,0,
    'Sky ribbons must never become a surface in the rain collision height texture');
  check('GPU pixels show open-road ribbons and zero contamination of the rain collision height texture');

  await page.evaluate(()=>window.__nightDrive.settings.set('skyRibbons',false));await frames(3);
  assert.equal((await diagnostics()).skyRibbons.active,false);
  await page.evaluate(()=>window.__nightDrive.settings.set('skyRibbons',true));await frames(3);
  assert.equal((await diagnostics()).skyRibbons.active,true);
  await pose('tunnel');
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().skyRibbons.cover<.025,null,{timeout:10000});
  result.tunnel=await diagnostics();
  await pose('coast');await page.waitForFunction(()=>window.__nightDrive.diagnostics().skyRibbons.cover>.95,null,{timeout:10000});
  check('the sky switch gates ribbons and tunnel cover smoothly suppresses them until the road opens');

  await controls(true);await page.locator('#quality').selectOption('low');await frames(8);
  result.low=await diagnostics();assert.equal(result.low.skyRibbons.low,true);assert.equal(result.low.atmosphere.reflectionActive,false);
  assert.equal(result.low.skylineReactions.low,true);
  await page.locator('#quality').selectOption('balanced');await frames(8);
  assert.equal((await diagnostics()).skyRibbons.low,false);
  check('Low and Balanced propagate through the new sky effect and existing reflection budget');

  await page.evaluate(()=>window.__nightDrive.settings.set('reactiveBuildings',false));await frames(10);
  result.skylineOff=await diagnostics();assert.equal(result.skylineOff.skylineReactions.musicGain,0);
  await page.evaluate(()=>window.__nightDrive.settings.set('reactiveBuildings',true));await frames(10);
  assert.ok((await diagnostics()).skylineReactions.musicGain>0);
  check('the existing Spectrum buildings switch gates the background skyline response');

  await page.locator('#mute').click();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().musicReactor.gate===0);
  await frames(12);result.muted=await diagnostics();assert.equal(result.muted.milkdrop.active,false);
  assert.equal(result.muted.skyRibbons.musicActive,false);assert.equal(result.muted.skyRibbons.milkdropActive,false);
  assert.equal(result.muted.skylineReactions.musicGain,0);
  assert.deepEqual(await eyePose(),seat);
  await page.locator('#mute').click();await page.waitForFunction(()=>window.__nightDrive.diagnostics().milkdrop.active);
  await page.keyboard.press('p');await page.waitForFunction(()=>window.__nightDrive.diagnostics().musicReactor.gate===0);
  result.paused=await diagnostics();assert.equal(result.paused.milkdrop.active,false);
  assert.equal(result.paused.skyRibbons.musicActive,false);assert.equal(result.paused.skylineReactions.musicGain,0);
  check('mute and cassette pause stop music input and MilkDrop without moving the tracked viewpoint');

  result.echoPixels=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,sky=a.skyRibbons,buildings=a.skylineReactions,e=a.echoCity,scene=a.rig.parent;
    const loop=r.getAnimationLoop(),saved={...a.state},enabled=e.timeline.enabled;
    r.setAnimationLoop(null);
    const target=new T.RenderTarget(360,225,{type:T.HalfFloatType});
    const draw=async()=>{
      scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);
      const data=await r.readRenderTargetPixelsAsync(target,0,0,target.width,target.height);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);
    };
    const difference=(x,y)=>{let sum=0,max=0,count=0;for(let i=0;i<x.length;i++){if(i%4===3)continue;const d=Math.abs(x[i]-y[i]);sum+=d;max=Math.max(max,d);if(d>.001)count++;}return{sum,max,count};};
    const silent={gate:0,energy:0,bass:0,mid:0,high:0};
    try{
      const candidates=a.road.layout.segments.find(segment=>segment.id==='highway').samples.filter(p=>!p.covered&&p.distance>650&&p.distance<1100);
      const p=candidates[Math.floor(candidates.length*.5)];
      Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId});
      a.road.update(a.state,0,0);
      e.setEnabled(false);e.setEnabled(true);e.update(a.state,.1,{playing:false},false,silent);
      const triggered=e.trigger(a.state);
      // Advance the real bounded Echo history while the cassette remains paused.
      // Compare only the Echo gain at the exact same scene, sky and phrase time.
      for(let i=0;i<45;i++){
        e.update(a.state,.1,{playing:false},false,silent);
        sky.update(a.state,.1,silent);buildings.update(a.state,.1,silent);
      }
      const skyGain=sky.uniforms.echoGain.value,buildingGain=buildings.uniforms.echoGain.value;
      sky.uniforms.echoGain.value=0;const skyOff=await draw();sky.uniforms.echoGain.value=skyGain;const skyOn=await draw();
      buildings.uniforms.echoGain.value=0;const buildingsOff=await draw();buildings.uniforms.echoGain.value=buildingGain;const buildingsOn=await draw();
      return{triggered,paused:!a.state.tape,musicGain:buildings.uniforms.musicGain.value,
        sky:difference(skyOff,skyOn),skyline:difference(buildingsOff,buildingsOn)};
    }finally{
      Object.assign(a.state,saved);a.road.update(a.state,0,0);e.setEnabled(enabled);e.update(a.state,0,{playing:false},false,silent);
      sky.update(a.state,0,silent);buildings.update(a.state,0,silent);r.setRenderTarget(null);target.dispose();r.setAnimationLoop(loop);
    }
  });
  assert.equal(result.echoPixels.triggered,true);assert.equal(result.echoPixels.paused,true);assert.equal(result.echoPixels.musicGain,0);
  assert.ok(result.echoPixels.sky.count>20,'A manual Echo must visibly reach sky ribbons while music is paused');
  assert.ok(result.echoPixels.skyline.count>20,'A manual Echo must visibly reach the authored background buildings');
  assert.deepEqual(await eyePose(),seat);
  check('GPU pixels prove a manual Echo reaches the open sky and background buildings with the cassette paused');
  }

  const songUrl=new URL(url);songUrl.searchParams.delete('scene');songUrl.searchParams.set('drive','nsane');
  result.nsaneUrl=songUrl.href;
  await page.goto(songUrl.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.locator('#drive').click();
  await page.waitForFunction(()=>{
    const a=window.__nightDrive,d=a.diagnostics();return d.audio.mediaTime>.5&&d.milkdrop.active&&d.skyRibbons.musicActive&&
      d.skylineReactions.musicGain>0&&a.songTreatment?.diagnostics().active;
  },null,{timeout:60000});
  result.nsane=await diagnostics();
  assert.equal(result.nsane.world.journey,true);assert.equal(result.nsane.settings.echoCity,true);
  assert.equal(result.nsane.settings.milkdrop,true);assert.equal(result.nsane.settings.reactiveBuildings,true);
  assert.equal(result.nsane.state.songDrive.profile,'nsane-redux');
  assert.equal(result.nsane.audio.mediaPaused,false);assert.equal(result.nsane.audio.context,'running');
  const mediaTime=result.nsane.audio.mediaTime;
  await page.waitForFunction(before=>window.__nightDrive.audio.diagnostics().mediaTime>before+.5,mediaTime,{timeout:10000});
  await pose('coast','nsane-coast');
  result.nsaneCoast=await diagnostics();
  assert.equal(result.nsaneCoast.skyRibbons.musicActive,true);assert.equal(result.nsaneCoast.skyRibbons.milkdropActive,true);
  assert.ok(result.nsaneCoast.skylineReactions.musicGain>0);
  check('the NSANE launcher starts the real cassette and all three quieter sky/skyline effects, including on the coast');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
}catch(error){
  result.error=error.stack;result.final=await diagnostics().catch(()=>null);
  await page.screenshot({path:'evidence/living-sky-failure.png'}).catch(()=>{});throw error;
}finally{
  await fs.writeFile(`evidence/living-sky-${nsaneOnly?'nsane-':''}tests.json`,JSON.stringify(result,null,2));await browser.close();
  console.log(JSON.stringify({checks:result.checks,pixels:result.pixels,echoPixels:result.echoPixels,errors:result.errors,failedRequests:result.failedRequests,error:result.error},null,2));
}
