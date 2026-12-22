// One uninterrupted, real-time drive. No input override, timeline seek or
// test movement. Build first, then serve the local cassette with serve.mjs.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const introOnly=process.argv.includes('--intro');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const report={date:new Date().toISOString(),errors:[],samples:[],photos:[]};
const capture=async name=>{
  await page.screenshot({path:'evidence/side-a-'+name+'.png'});
  report.photos.push(name);
};
page.on('pageerror',error=>{console.error(error.message);report.errors.push(error.stack);});
page.on('console',m=>{if(m.type()==='error'){console.error(m.text().slice(0,350));report.errors.push(m.text());}});
try{
  await page.goto(new URL('?drive=nsane&car=master',origin).href);
  await page.locator('#night-art').evaluate(img=>img.decode());
  await capture('lining');
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:160000});
  report.loading=await page.evaluate(()=>window.__nightDrive.startup());
  await capture('title');
  await page.evaluate(()=>{
    const trace=window.introTrace={frames:0,worst:0,stalls:[],longTasks:[],visualizer:[]};
    const app=window.__nightDrive;
    const baseline=app.asyncCompile.diagnostics().variants.length;
    trace.readySeconds=Math.round(performance.now()/100)/10;
    trace.beforeSound=app.audio.diagnostics().context;
    document.querySelector('#drive').addEventListener('click',()=>{
      const start=performance.now();
      const observer=new PerformanceObserver(list=>{
        for(const task of list.getEntries())trace.longTasks.push({at:Math.round(task.startTime-start),ms:Math.round(task.duration)});
      });
      observer.observe({type:'longtask'});
      let last=start,previous='';
      const frame=()=>{
        const now=performance.now(),delta=now-last;
        const m=window.__nightDrive.milkdrop?.diagnostics();
        const status=m?.status+' '+Math.min(2,m?.frames||0);
        if(status!==previous){trace.visualizer.push([Math.round(now-start),status]);previous=status;}
        trace.frames++;trace.worst=Math.max(trace.worst,Math.round(delta));
        if(delta>100)trace.stalls.push({at:Math.round(last-start),ms:Math.round(delta)});
        last=now;
        if(now-start<14000)requestAnimationFrame(frame);
        else{
          trace.newPipelines=app.asyncCompile.diagnostics().variants.slice(baseline).map(v=>[Math.round(v.atMs-start),v.object]);
          observer.disconnect();
        }
      };
      requestAnimationFrame(frame);
    },{capture:true,once:true});
  });
  await page.locator('#drive').click();
  await page.mouse.move(660,390);
  const start=Date.now();
  let previous='',last=0;
  while(Date.now()-start<340000){
    const frame=await page.evaluate(()=>{
      const a=window.__nightDrive,s=a.state,d=a.audio.diagnostics(),b=a.coastJourney.roadbook();
      return {seconds:Math.round(d.mediaTime*10)/10,audio:d.context,playing:!d.mediaPaused,bass:a.audio.lowEnergy(),
        chapter:b.chapter,laps:b.lapCount,meters:Math.round(s.travel),speed:Math.round(s.speed),cruise:s.cruise,phase:s.songDrive?.phase,
        intensity:s.weatherIntensity,deckStops:d.soundscape?.events.deckStops,contacts:s.contacts||0,fps:a.diagnostics().fps};
    });
    frame.elapsed=(Date.now()-start)/1000;
    const label=frame.chapter+'-'+frame.phase;
    report.samples.push(frame);
    if(!report.intro&&frame.elapsed>15){
      report.intro=await page.evaluate(()=>window.introTrace);
      console.log('First 14 seconds',report.intro);
      if(introOnly)break;
    }
    if(report.intro&&(label!==previous||frame.laps)){
      console.log(label,frame.elapsed,frame.seconds,frame.meters);
      await capture(Math.round(frame.elapsed)+'-'+label);
      previous=label;
    }
    assert.equal(frame.contacts,0);
    assert.ok(frame.cruise);
    if(frame.laps)break;
    if(frame.elapsed>14)assert.ok(frame.meters>last);
    last=frame.meters;
    await page.waitForTimeout(1000);
  }
  const frames=report.samples,end=frames.at(-1);
  if(introOnly){
    assert.ok(end.meters>10&&end.playing);
  }else{
    assert.equal(end.laps,1);assert.ok(end.meters>4450);
    assert.ok(frames.some(f=>f.chapter==='tunnel'));
    assert.ok(frames.some(f=>f.chapter==='bay'));
    assert.ok(frames.filter(f=>f.bass>.01).length>90);
    assert.ok(frames.some(f=>f.seconds>235));
    const runout=frames.filter(f=>f.phase==='runout');
    assert.ok(runout.length>=5);assert.ok(runout.every(f=>!f.playing&&f.deckStops===1));
    assert.ok(end.intensity>runout[0].intensity);
    await page.keyboard.press('Space');await page.keyboard.press('i');
    await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().soundscape.events.coolingTicks>1);
    report.atRest=await page.evaluate(()=>window.__nightDrive.audio.diagnostics().soundscape.events);
    await page.keyboard.press('p');
    await page.waitForFunction(()=>window.__nightDrive.state.songDrive.phase==='intro'&&window.__nightDrive.audio.diagnostics().mediaTime>.5);
    assert.equal(await page.evaluate(()=>window.__nightDrive.state.ignition),false);
    await capture('parked-replay');
  }
  assert.deepEqual(report.errors,[]);
  report.passed=true;
}catch(error){
  report.failure=error.message;await capture('failure').catch(()=>{});throw error;
}finally{
  await fs.writeFile(introOnly?'evidence/side-a-intro.json':'evidence/side-a-drive.json',JSON.stringify(report,null,2));
  await browser.close();
}
