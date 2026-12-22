import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright-core';

const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const timing=process.argv.includes('--timing');
const harbor=process.argv.includes('--harbor'),suffix=timing?'timing':harbor?'harbor':'coast';
const solo=process.argv.includes('--solo');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const report={date:new Date().toISOString(),route:suffix,errors:[],checks:[],photos:[]};
page.on('pageerror',error=>{report.errors.push(error.message);console.error(error.stack);});
page.on('console',m=>{if(m.type()==='error'){console.error(m.text().slice(0,440));report.errors.push(m.text().slice(0,600));}});
const check=m=>{console.log(m);report.checks.push(m);};
const snap=async name=>{
  await page.waitForTimeout(300);
  await page.screenshot({path:'evidence/after-hours-'+suffix+'-'+name+'.png'});
  report.photos.push(name);
};
const key=k=>page.keyboard.press(k);
const button=selector=>page.locator(selector).click({timeout:9000});
const layer=id=>button('[data-layer="'+id+'"]');
const wait=(fn,timeout=30000)=>page.waitForFunction(fn,null,{timeout});
const sample=()=>page.evaluate(()=>{
  const a=window.__nightDrive,s=a.state,d=a.audio.diagnostics();
  return {night:a.nightScore.diagnostics(),x:s.x,z:s.z,car:s.ignition,volume:s.volume,playing:!d.mediaPaused,
    seconds:d.mediaTime,fps:a.diagnostics().fps,pending:a.asyncCompile.pending,
    sound:d.dmtSoundscape?.active,vision:a.visionJourney?.diagnostics(),
    wheel:a.road.diagnostics().cosmoClock,cruise:s.cruise,receipts:a.nightMemories.snapshot().receipts.length};
});
try{
  await page.goto(new URL(harbor?'?scene=yokohama&start=international-bridge&car=master':'?drive=nsane&car=master',base).href);
  await wait(()=>window.__nightDrive?.ready||/Could not load|Failed/i.test(document.querySelector('#startup-status')?.textContent||''),190000);
  assert.ok(await page.evaluate(()=>window.__nightDrive?.ready),JSON.stringify(report.errors));
  if(harbor){
    await button('#night-park button');
    // From the far end of the bridge the wheel is seen through the
    // passenger window. The side-A lap test never sets the car or camera.
    await page.evaluate(()=>{
      const {road,state,camera}=window.__nightDrive;
      const p=road.layout.samples.reduce((a,b)=>Math.abs(a.distance-1380)<Math.abs(b.distance-1380)?a:b);
      Object.assign(state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadSegment:p.segmentId});
      camera.rotation.set(.43,-95*Math.PI/180,0,'YXZ');
    });
    await key('p');
  }else{
    await button('#night-bay');
    await wait(()=>window.__nightDrive.coastJourney.roadbook().stop.available);
    await snap('invitation');
    await button('[data-rest="tape"]');
    await button('[data-rest="window"]');
    await button('[data-rest="dismiss"]');
  }
  await page.mouse.move(545,440);
  await wait(()=>window.__nightDrive.audio.diagnostics().mediaTime>3&&window.__nightDrive.nightMemories.snapshot().receipts.length>0);
  report.before=await sample();
  assert.ok(!report.before.car&&!report.before.cruise&&report.before.playing);
  await snap('normal');check('A parked cassette plays through the stereo and records a listening slip.');
  if(timing){
    report.transitions=[];
    // Exclude viewport changes and screenshots from both timing windows.
    for(let repeat=0;repeat<2;repeat++){
      await key('x');
      await page.waitForTimeout(1000);
      await page.evaluate(()=>{
        const a=window.__nightDrive;
        const sample=window.visionTrace={frames:[],tasks:[],pending:0};
        const start=performance.now(),observer=new PerformanceObserver(list=>{
          for(const t of list.getEntries())sample.tasks.push([Math.round(t.startTime-start),Math.round(t.duration)]);
        });
        observer.observe({type:'longtask'});
        let last=start;
        function tick(){
          const now=performance.now(),field=a.unfoldingCity.architecture.diagnostics();
          sample.frames.push([Math.round(now-start),+(now-last).toFixed(1),+a.nightScore.mix.dmt.toFixed(2),field.draws]);
          sample.pending=Math.max(sample.pending,a.asyncCompile.pending);
          last=now;
          if(now-start<9500)requestAnimationFrame(tick);
          else{observer.disconnect();sample.done=true;}
        }
        requestAnimationFrame(tick);
      });
      await layer('dmt');await button('[data-close]');
      await wait(()=>window.visionTrace.done);
      const trace=await page.evaluate(()=>window.visionTrace);
      const frames=trace.frames,steady=frames.filter(f=>f[0]>3500);
      const result={frames:frames.length,stalls:frames.filter(f=>f[1]>100),pending:trace.pending,tasks:trace.tasks,
        steadyFps:Math.round(1000*steady.length/steady.reduce((s,f)=>s+f[1],0))};
      assert.ok(frames.some(f=>f[2]>.4&&f[3]>0));
      await key('z');await page.waitForTimeout(100);
      result.onClear=await page.evaluate(()=>window.__nightDrive.unfoldingCity.architecture.diagnostics().amount);
      console.log('DMT transition',result);
      report.transitions.push(result);
      assert.equal(result.onClear,0);
      await page.waitForTimeout(2200);
    }
  }
  if(solo){
    report.solos={};
    for(const [id,threshold] of [['cannabis',.74],['mushrooms',.74],['lsd',.7],['dmt',.52]]){
      await key('x');await layer(id);await button('[data-close]');
      await page.waitForFunction(({id,threshold})=>window.__nightDrive.nightScore.mix[id]>=threshold,{id,threshold},{timeout:60000});
      const current=report.solos[id]=await sample();
      console.log(id,Math.round(current.seconds),'s',current.fps,'fps',current.pending,'shaders pending');
      assert.equal(current.playing,true);assert.equal(current.car,false);
      for(const other of ['cannabis','mushrooms','lsd','dmt'])if(id!==other)assert.equal(current.night[other],0);
      if(id==='lsd'&&!harbor){
        await wait(()=>window.__nightDrive.road.journeyLife.root.getObjectByName('Journey / harbor night ferry').position.z<0);
      }
      await snap(id);
      await key('z');
      await wait(()=>window.__nightDrive.nightScore.mix.afterglow===0);
    }
    check('Each layer works alone with music. Return sober releases each one individually.');
  }
  await key('x');await snap('selector');
  for(const id of ['cannabis','mushrooms','lsd','dmt'])await layer(id);
  await button('[data-close]');
  await wait(()=>window.__nightDrive.nightScore.mix.lsd>.67,50000);
  report.peak=await sample();
  const {night}=report.peak;
  assert.ok(night.dmt>.3&&night.cannabis>.5&&night.mushrooms>.1);
  assert.ok(report.peak.sound&&report.peak.seconds>report.before.seconds+9);
  if(harbor)assert.ok(report.peak.wheel.fold>.3);
  await snap('peak');check('All four layers combine with live music. The DMT ambience and the physical props share the same clocks.');
  await key('x');await snap('active');
  await page.setViewportSize({width:390,height:700});
  const box=await page.locator('#after-hours').boundingBox();
  assert.ok(box&&box.x>=0&&box.y>=0&&box.x+box.width<=390&&box.y+box.height<=700);
  await snap('mobile');
  await page.setViewportSize({width:1440,height:900});
  await key('z');await key('Escape');
  await wait(()=>!document.querySelector('#after-hours').matches(':popover-open')&&!document.body.classList.contains('at-menu'));
  await page.waitForTimeout(550);report.clear=await sample();
  for(const id of ['lsd','cannabis','mushrooms','dmt','afterglow'])assert.ok(report.clear.night[id]<.01,id);
  assert.ok(!report.clear.vision.active&&!report.clear.sound&&report.clear.playing);
  if(!harbor)assert.equal(await page.evaluate(()=>window.__nightDrive.unfoldingCity.architecture.diagnostics().draws),0);
  for(const k of ['x','z','car','cruise','volume'])assert.equal(report.clear[k],report.before[k]);
  check('One-key clear restores the cabin and road without moving the car or pausing music.');
  if(!harbor){
    await key('b');await button('[data-gb-action="gb.receipt"]');
    const cue=await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.receipt.entry.cue);
    assert.ok(Number.isFinite(cue));
    await button('[data-gb-action="gb.replay"]');
    await page.waitForFunction(t=>Math.abs(window.__nightDrive.audio.diagnostics().mediaTime-t)<3,cue,{timeout:8000});
    assert.equal(await page.evaluate(()=>window.__nightDrive.state.ignition),false);
    await snap('slip');check('The listening slip re-cues the original recording while parked.');
    await key('q');await key('b');
    await page.evaluate(()=>{
      const {road,state}=window.__nightDrive,p=road.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>=420);
      Object.assign(state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadSegment:p.segmentId});
    });
    await page.waitForTimeout(2400);await snap('tunnel');
    report.shelter=await page.evaluate(()=>{
      const a=window.__nightDrive;
      return {covered:a.state.roadCovered,exposure:a.state.weatherExposure,heightIgnored:a.road.sky.mesh.userData.collisionHeightIgnore,
        amount:a.state.weatherIntensity,skyHidden:a.road.wayfinding.diagnostics().heightExcluded};
    });
    assert.ok(report.shelter.covered&&report.shelter.heightIgnored&&report.shelter.skyHidden&&report.shelter.exposure<.1);
  }
  assert.deepEqual(report.errors,[]);report.passed=true;
}catch(error){report.failure=error.message;await snap('failure').catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/after-hours-'+suffix+'.json',JSON.stringify(report,null,2));await browser.close();}
