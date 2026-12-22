// Local, real-media verification of the authored NSANE night drive.
// Run after npm run build, with serve.mjs listening on loopback.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'This check only uses a local preview');
url.searchParams.delete('scene');url.searchParams.set('drive','nsane');url.searchParams.set('debug','1');
const evidence='evidence/nsane-drive-tests.json';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={testedAt:new Date().toISOString(),url:url.href,checks:[],samples:[],chapters:[],captures:[],errors:[],failedRequests:[],
  limitations:['Playback clock and music-bus energy verify browser playback; physical speaker/headset output and subjective art direction require listening and viewing.',
    'The continuity segment is 60 seconds. Later chapters are reached by seeking the actual media, not by simulating a full uninterrupted lap.']};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({url:response.url(),status:response.status()});});
await page.addInitScript(()=>{
  window.__nsaneTestMedia=[];window.__nsaneTestEvents=[];
  window.Audio=new Proxy(window.Audio,{construct(target,args){
    const media=Reflect.construct(target,args);window.__nsaneTestMedia.push(media);
    for(const type of ['waiting','stalled','error','pause','ended','playing','seeked'])media.addEventListener(type,()=>{
      window.__nsaneTestEvents.push({type,time:media.currentTime,at:performance.now()});
    });
    return media;
  }});
});
const check=name=>{result.checks.push(name);console.log(name);};
const sample=()=>page.evaluate(()=>{
  const app=window.__nightDrive,diagnostics=app.diagnostics();
  return{at:performance.now(),state:{speed:app.state.speed,travel:app.state.travel,cruise:app.state.cruise,ignition:app.state.ignition,tape:app.state.tape,steer:app.state.steer,
    zone:app.state.roadZone,segment:app.state.roadSegment,targetSpeed:app.state.targetSpeed,songDrive:app.state.songDrive?{...app.state.songDrive}:null},
    audio:app.audio.diagnostics(),energy:app.audio.lowEnergy(),director:app.songDirector.diagnostics(),treatment:app.songTreatment.diagnostics(),
    guide:app.cruiseGuide.diagnostics(),vibe:app.vibeDrive.diagnostics(),
    exposure:app.renderer.toneMappingExposure,rainOpacity:app.atmosphere?.rain?.params.opacity,
    frame:diagnostics.frameMs,settings:{...app.settings.values},uiHidden:document.body.classList.contains('ui-hidden')};
});
const capture=async name=>{const file=`evidence/nsane-drive-${name}.png`;await page.screenshot({path:file});result.captures.push(file);};
const waitFrames=async(count=12)=>page.evaluate(count=>new Promise(resolve=>{
  const step=()=>--count<=0?resolve():requestAnimationFrame(step);requestAnimationFrame(step);
}),count);
async function showControls(){
  if(await page.locator('body').evaluate(element=>element.classList.contains('ui-hidden'))){
    // After a few seconds of driving the controls hide until the pointer
    // reaches the top of the windshield. Exercise the real reveal gesture.
    await page.mouse.move(710,12);
    await page.locator('#hide-ui').click();
  }
}
async function hideControls(){if(!await page.locator('body').evaluate(element=>element.classList.contains('ui-hidden')))await page.locator('#hide-ui').click();}
async function seek(seconds){
  await page.evaluate(seconds=>{
    const media=window.__nsaneTestMedia.at(-1);
    if(!media||!Number.isFinite(media.duration)||seconds>=media.duration)throw new Error(`Cannot seek cassette to ${seconds}`);
    media.currentTime=seconds;
  },seconds);
  await page.waitForFunction(seconds=>{
    const media=window.__nsaneTestMedia.at(-1);return !media.seeking&&Math.abs(media.currentTime-seconds)<3;
  },seconds,{timeout:20000});
  await waitFrames(15);
}
function stableProfile(sample){
  const profile=sample.state.songDrive;
  assert.ok(profile,'Authored profile must remain available while paused');
  return{profile:profile.profile,phase:profile.phase,drive:profile.drive,rain:profile.rain,energy:profile.energy};
}
function alternateTape(){
  const sampleRate=8000,samples=sampleRate*3,wav=Buffer.alloc(44+samples*2);
  wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);
  wav.writeUInt16LE(1,22);wav.writeUInt32LE(sampleRate,24);wav.writeUInt32LE(sampleRate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(Math.sin(i/sampleRate*220*Math.PI*2)*1800),44+i*2);
  return{name:'different-local-cassette.wav',mimeType:'audio/wav',buffer:wav};
}

try{
  await fs.mkdir('evidence',{recursive:true});
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await waitFrames(16);
  assert.equal(await page.evaluate(()=>window.__nightDrive.diagnostics().world.journey),true);
  assert.equal(await page.locator('#scene').inputValue(),'journey');
  assert.equal(await page.locator('#song-direction').isChecked(),true);
  result.initial=await sample();await capture('arrival');
  result.initialRaycasts=await page.evaluate(()=>{
    const app=window.__nightDrive,T=window.THREE,ray=new T.Raycaster();
    let scene=app.cockpit.car;while(scene.parent)scene=scene.parent;
    scene.updateMatrixWorld(true);app.camera.updateMatrixWorld(true);
    return [[200,180],[1190,220]].map(([x,y])=>{
      ray.setFromCamera(new T.Vector2(x/innerWidth*2-1,1-y/innerHeight*2),app.camera);
      const hits=ray.intersectObjects(scene.children,true).filter(hit=>{
        let node=hit.object;while(node){if(!node.visible)return false;node=node.parent;}
        const material=Array.isArray(hit.object.material)?hit.object.material[hit.face?.materialIndex||0]:hit.object.material;
        return material?.visible!==false&&(!material?.transparent||material.opacity>=.99);
      }).slice(0,5).map(hit=>{
        const material=Array.isArray(hit.object.material)?hit.object.material[hit.face?.materialIndex||0]:hit.object.material;
        return{mesh:hit.object.name,material:material?.name,materialType:material?.type,faceIndex:hit.faceIndex,point:hit.point.toArray(),distance:hit.distance};
      });return{x,y,hits};
    });
  });
  console.log('NSANE_INITIAL_RAYCASTS '+JSON.stringify(result.initialRaycasts));
  check('the dedicated NSANE entry chooses the continuous journey with song direction enabled');

  await page.locator('#drive').click();
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mediaTime>.2,null,{timeout:30000});
  await page.waitForFunction(()=>window.__nightDrive.state.speed>5,null,{timeout:30000});
  result.started=await sample();
  assert.equal(result.started.state.ignition,true);assert.equal(result.started.state.cruise,true);assert.equal(result.started.state.tape,true);
  assert.equal(result.started.audio.mediaPaused,false);assert.equal(result.started.audio.context,'running');assert.equal(result.started.audio.routedThroughHeadUnit,true);
  assert.equal(result.started.uiHidden,true);assert.equal(result.started.state.songDrive.profile,'nsane-redux');
  check('one Start gesture starts car, guided driving and the real cassette, then clears the overlay');
  await capture('industrial-driving');

  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().vibe.analysisStatus==='ready',null,{timeout:60000});
  result.analysis=await sample();
  assert.ok(Math.abs(result.analysis.audio.vibe.bpm-95)<4,`Expected the selected recording near 95 BPM, got ${result.analysis.audio.vibe.bpm}`);
  assert.ok(result.analysis.audio.mediaDuration>220,'The selected song must cover the authored late chapters');
  check('the selected cassette is actually decoded and analyzed near 95 BPM');

  result.samples.push(await sample());
  for(let i=0;i<30;i++){
    await page.waitForTimeout(2000);result.samples.push(await sample());
    if((i+1)%10===0)console.log(`NSANE continuity: ${Math.round((i+1)*2)} seconds checked`);
  }
  const first=result.samples[0],last=result.samples.at(-1),wall=(last.at-first.at)/1000,media=last.audio.mediaTime-first.audio.mediaTime;
  const gaps=result.samples.slice(1).map((after,i)=>({wall:(after.at-result.samples[i].at)/1000,media:after.audio.mediaTime-result.samples[i].audio.mediaTime}));
  result.continuity={wallSeconds:wall,mediaSeconds:media,lagSeconds:wall-media,maxSampleGapSeconds:Math.max(...gaps.map(gap=>gap.wall)),
    maxIntervalLagSeconds:Math.max(...gaps.map(gap=>Math.abs(gap.wall-gap.media))),topSpeed:Math.max(...result.samples.map(sample=>sample.state.speed))};
  assert.ok(media>=58,'The actual cassette must advance for at least 58 seconds');
  assert.ok(Math.abs(wall-media)<1.5,'The media clock must keep pace with elapsed time');
  assert.ok(result.continuity.maxSampleGapSeconds<6,'The main thread must remain responsive while driving');
  assert.ok(result.continuity.maxIntervalLagSeconds<1.5,'Playback must not stall between samples');
  assert.ok(result.continuity.topSpeed>10,'Continuity must be exercised in a moving car');
  assert.ok(result.samples.some(sample=>sample.energy>.01),'Music bus must contain a signal');
  for(const item of result.samples){assert.equal(item.audio.mediaPaused,false);assert.equal(item.audio.context,'running');assert.equal(item.audio.error,false);}
  check('60 seconds of continuous cassette playback keeps time while the car moves and the page stays responsive');
  await capture('continuous-expressway');

  for(const [seconds,phase,cueIndex] of [[120,'release',4],[160,'driving',6],[220,'release',7]]){
    await seek(seconds);const chapter=await sample();result.chapters.push({seekSeconds:seconds,...chapter});
    assert.equal(chapter.state.songDrive.profile,'nsane-redux');assert.equal(chapter.state.songDrive.active,true);
    assert.equal(chapter.state.songDrive.phase,phase,`The ${seconds}s passage must select its authored chapter`);
    assert.equal(chapter.director.cueIndex,cueIndex);assert.equal(chapter.treatment.active,true);assert.equal(chapter.treatment.phase,phase);
    for(const key of ['drive','rain','energy'])assert.ok(Number.isFinite(chapter.state.songDrive[key]),`${key} remains finite at ${seconds}s`);
    await capture(`chapter-${seconds}`);
  }
  assert.ok(new Set(result.chapters.map(chapter=>chapter.state.songDrive.phase)).size>1,'Seeking across the song must reach distinct authored chapters');
  check('actual media seeks at 120, 160 and 220 seconds select distinct authored chapters');

  await page.keyboard.press('p');
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mediaPaused===true);await waitFrames(8);
  result.paused=await sample();await page.waitForTimeout(1200);result.pausedLater=await sample();
  assert.ok(Math.abs(result.pausedLater.audio.mediaTime-result.paused.audio.mediaTime)<.03);
  assert.deepEqual(stableProfile(result.pausedLater),stableProfile(result.paused));
  check('pausing the cassette freezes the authored chapter clock and profile values');
  await page.keyboard.press('p');await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mediaPaused===false);

  await showControls();assert.equal(await page.locator('#console').isVisible(),true);
  await page.locator('#song-direction').uncheck();
  await page.waitForFunction(()=>window.__nightDrive.state.songDrive==null);await waitFrames(12);
  result.disabled=await sample();assert.deepEqual(result.disabled.settings,result.started.settings,'Song treatment must not rewrite saved effect settings');
  assert.equal(result.disabled.director.active,false);assert.equal(result.disabled.treatment.active,false);assert.equal(result.disabled.treatment.rainOpacity,null);
  assert.ok(Math.abs(result.disabled.exposure-result.disabled.settings.exposure)<1e-6,'Disabling direction restores the user exposure');
  await page.locator('#song-direction').check();
  await page.waitForFunction(()=>window.__nightDrive.state.songDrive?.profile==='nsane-redux');await waitFrames(12);
  result.reenabled=await sample();assert.equal(result.reenabled.audio.mediaPaused,false);
  assert.equal(result.reenabled.treatment.active,true);assert.ok(result.reenabled.exposure<result.disabled.exposure);
  assert.ok(result.reenabled.rainOpacity<result.disabled.rainOpacity,'Re-enabling applies the restrained rain treatment again');
  assert.ok(result.reenabled.audio.mediaTime>result.disabled.audio.mediaTime,'Direction switching must preserve playback');
  check('controls can be recovered; song direction switches off and on without rewriting settings or restarting audio');
  await hideControls();

  result.beforeManual=await sample();
  await page.keyboard.down('a');await page.waitForTimeout(220);result.manual=await sample();await page.keyboard.up('a');
  assert.equal(result.manual.guide.active,false);assert.equal(result.manual.guide.status,'manual','Manual steering must release route guidance');
  assert.ok(result.manual.state.steer<result.beforeManual.state.steer-.05,'Left steering must move the actual wheel');
  assert.equal(result.manual.audio.mediaPaused,false);assert.ok(result.manual.state.songDrive,'Manual takeover retains the song treatment');
  await page.keyboard.down('s');await page.waitForTimeout(180);await page.keyboard.up('s');result.braked=await sample();
  assert.equal(result.braked.state.cruise,false,'The brake pedal must cancel speed cruise');assert.equal(result.braked.vibe.tempoCruise,false);
  assert.equal(result.braked.audio.mediaPaused,false);assert.ok(result.braked.state.songDrive);
  check('manual steering releases route guidance; the brake cancels speed and tempo cruise while music continues');

  await page.keyboard.press('Space');await showControls();
  await page.locator('#audio-file').setInputFiles(alternateTape());
  await page.waitForFunction(()=>window.__nightDrive.state.songDrive==null);await waitFrames(12);
  result.replaced=await sample();
  assert.equal(result.replaced.audio.title,'different-local-cassette.wav');
  if(!result.replaced.state.tape)await page.keyboard.press('p');
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mediaTime>.1&&window.__nightDrive.audio.diagnostics().mediaPaused===false,null,{timeout:15000});
  result.replacementPlaying=await sample();assert.equal(result.replacementPlaying.state.songDrive,null);assert.equal(result.replacementPlaying.audio.decodeError,false);
  assert.equal(result.replacementPlaying.treatment.active,false);
  check('loading a different valid cassette clears the NSANE authored profile and the head unit still plays');
  await capture('replacement-baseline');

  result.events=await page.evaluate(()=>window.__nsaneTestEvents);
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  check('the complete local drive flow has no browser errors or failed assets');
}catch(error){result.failure=error.stack;await capture('failure').catch(()=>{});throw error;}
finally{
  await fs.writeFile(evidence,JSON.stringify(result,null,2));await browser.close();
  console.log(JSON.stringify({checks:result.checks,continuity:result.continuity,errors:result.errors,failedRequests:result.failedRequests,failure:result.failure,evidence},null,2));
}
