// From a cold parked start to the next fork, with no pose or clock override.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {prepareBroadcastCapture,recordBroadcast} from './listening-sample.mjs';

const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const probe=process.argv.includes('--probe');
const listen=process.argv.includes('--listen');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const report={date:new Date().toISOString(),errors:[],milestones:[]};
page.on('pageerror',e=>report.errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,400));});
const press=action=>page.locator('[data-rest="'+action+'"]').click();
const capture=name=>page.screenshot({path:'evidence/bay-departure-'+name+'.png'});
try{
  await fs.mkdir('evidence',{recursive:true});
  if(listen)await prepareBroadcastCapture(page);
  await page.goto(new URL(process.argv.includes('--nsane')?'?drive=nsane&car=master':'?scene=journey&car=master',base).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.evaluate(()=>{
    document.querySelector('#night-bay').addEventListener('click',()=>{
      const a=window.__nightDrive,base=a.asyncCompile.diagnostics().variants.length;
      const start=performance.now(),trace=window.bayStart={ready:Math.round(start),frames:0,stalls:[],longTasks:[],variants:[]};
      const observer=new PerformanceObserver(list=>list.getEntries().forEach(e=>trace.longTasks.push([Math.round(e.startTime-start),Math.round(e.duration)])));
      observer.observe({type:'longtask'});
      let last=start;
      function frame(){
        const now=performance.now();
        if(now-last>120)trace.stalls.push([Math.round(last-start),Math.round(now-last)]);
        trace.frames++;last=now;
        if(now-start<15000)requestAnimationFrame(frame);
        else{
          trace.variants=a.asyncCompile.diagnostics().variants.slice(base).map(v=>[Math.round(v.atMs-start),v.object]);
          trace.complete=true;
          observer.disconnect();
        }
      }
      requestAnimationFrame(frame);
    },{once:true,capture:true});
  });
  await page.locator('#night-bay').click();
  console.log('At the bay');
  if(probe){
    await page.waitForFunction(()=>window.bayStart?.complete,null,{timeout:65000});
    report.start=await page.evaluate(()=>window.bayStart);
    console.log(report.start);
  }
  await press('city');
  await press('ferryRadio');
  let sample;
  if(listen){
    await press('window');
    await page.waitForFunction(()=>window.__nightDrive.nightMemories.snapshot().receipts.some(r=>r.song==='FM 90.1'));
    sample=recordBroadcast(page,'evidence/ferry-reply.wav');
    await page.waitForTimeout(2500);
  }
  await press('horn');
  await page.waitForTimeout(630);
  await page.keyboard.press('f');
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().soundscape.events.ferryReplies===2,null,{timeout:9000});
  console.log('The ferry answered twice');
  await sample;
  await page.waitForFunction(()=>window.__nightDrive.coastJourney.roadbook().stop.listeningSeconds>=3);
  assert.ok(await page.evaluate(()=>!window.__nightDrive.state.ignition));
  await capture('radio');
  await press('depart');
  await page.mouse.move(560,350);
  await page.waitForFunction(()=>window.__nightDrive.cruiseGuide.diagnostics().status==='leaving-bay',null,{timeout:4500});
  assert.equal(await page.locator('#bay-rest').isVisible(),false);
  const before=Date.now();
  let previous='';
  while(Date.now()-before<190000){
    const frame=await page.evaluate(()=>{
      const a=window.__nightDrive,s=a.state,g=a.cruiseGuide.diagnostics(),b=a.coastJourney.roadbook();
      return {speed:s.speed,steering:s.steer,meters:s.travel,contacts:s.contacts||0,engine:s.ignition,station:s.FM,radio:s.source,
        status:g.status,chapter:b.chapter,route:g.route,segment:s.roadSegment,laps:g.laps,trips:b.lapCount,cruise:s.cruise};
    });
    frame.seconds=(Date.now()-before)/1000;
    assert.equal(frame.contacts,0);
    assert.ok(frame.cruise&&frame.engine);
    assert.equal(frame.radio,'radio');
    assert.equal(frame.station,90.1);
    assert.equal(frame.route,'city');
    assert.equal(frame.laps,0);
    assert.equal(frame.trips,0);
    if(frame.status==='leaving-bay')assert.ok(frame.speed<=10);
    const mark=frame.status+'-'+frame.segment;
    if(previous!==mark){
      console.log(mark,Math.round(frame.meters),'m');
      report.milestones.push(frame);
      if(!previous||frame.segment==='local'||previous.startsWith('leaving-bay')&&frame.status==='following')await capture(mark);
      previous=mark;
    }
    if(!report.start&&frame.seconds>15){
      report.start=await page.evaluate(()=>window.bayStart);
      console.log(report.start);
    }
    if(frame.segment==='local'&&frame.chapter==='harbor'||probe&&frame.status==='following'&&frame.segment==='return')break;
    await page.waitForTimeout(700);
  }
  if(!probe)assert.equal(report.milestones.at(-1)?.segment,'local');
  assert.ok(report.milestones.some(m=>m.status==='following'&&m.segment==='return'));
  await page.keyboard.down('s');
  await page.waitForFunction(()=>!window.__nightDrive.state.cruise,null,{timeout:3000});
  await page.keyboard.up('s');
  assert.deepEqual(report.errors,[]);
  report.passed=true;
}catch(error){
  report.start=await page.evaluate(()=>window.bayStart).catch(()=>null);
  report.failure=error.message;await capture('failure').catch(()=>{});throw error;
}finally{
  await fs.writeFile(probe?'evidence/bay-start.json':'evidence/bay-departure.json',JSON.stringify(report,null,2));
  await browser.close();
}
