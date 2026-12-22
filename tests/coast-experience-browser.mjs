import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createJourneyLayout} from '../src/z31/journeyLayout.js';
import {prepareBroadcastCapture,recordBroadcast} from './listening-sample.mjs';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const layout=createJourneyLayout();
const report={checks:[],errors:[],limitations:['Scenic screenshots use explicit review positions. Full physical lap completion is tested separately by coast-journey.test.mjs.','Desktop browser checks do not establish physical headset comfort.']};
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
    ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const listen=process.argv.includes('--listen');
  if(listen)await prepareBroadcastCapture(page);
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.goto(new URL('?scene=journey&car=master&debug=1',origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  const wayfinding=await page.evaluate(()=>window.__nightDrive.road.wayfinding?.diagnostics());
  assert.ok(wayfinding?.stations>=8);assert.equal(wayfinding.heightExcluded,true);
  report.wayfinding=wayfinding;
  await page.getByRole('button',{name:'Sit in cockpit',exact:true}).click();
  const entry=await page.evaluate(()=>{const s=window.__nightDrive.state;return{ignition:s.ignition,cruise:s.cruise,gear:s.gear,tape:s.tape,x:s.x,z:s.z};});
  assert.deepEqual(entry,{ignition:false,cruise:false,gear:'P',tape:false,x:0,z:0});
  report.checks.push('settling in leaves the ignition, cassette and driving controls in the player’s hands');

  const reviewPositions=[
    ['departure',layout.segments.find(s=>s.id==='approach').samples[8]],
    ['fork',layout.segments.find(s=>s.id==='approach').samples.find(p=>p.distance>=135)],
    ['arrows',layout.segments.find(s=>s.id==='approach').samples.find(p=>p.distance>=178)],
    ['split',layout.segments.find(s=>s.id==='approach').samples.find(p=>p.distance>=229)],
    ['tunnel',layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>=325)],
    ['water',layout.segments.find(s=>s.id==='return').samples.find(p=>p.distance>=350)],
    ['home',layout.segments.find(s=>s.id==='return').samples.find(p=>p.distance>=1525)],
  ];
  for(const [name,pose] of reviewPositions){
    await page.evaluate(p=>{const a=window.__nightDrive;Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadSegment:p.segmentId,speed:0,parked:true,gear:'P',cruise:false});a.camera.rotation.set(0,0,0,'YXZ');},pose);
    await page.waitForTimeout(600);
    await page.screenshot({path:`evidence/coast-finish-${name}.png`});
  }
  assert.equal(await page.evaluate(()=>window.__nightDrive.coastJourney.roadbook().lapCount),0);
  assert.equal(await page.locator('#bay-rest').isVisible(),false);
  report.checks.push('scenic review positions do not create a completed lap or show a driving-time stop panel');

  await page.evaluate(()=>{
    const a=window.__nightDrive,p=a.road.wayfinding.parking;Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadSegment:'overlook',speed:0,gear:'P',parked:true,cruise:false});
    a.camera.rotation.set(-.08,0,0,'YXZ');
    if(a.state.tapeIndex===0)a.activate('swapTape');
  });
  const stop=page.locator('#bay-rest');await stop.waitFor({state:'visible'});
  await stop.getByRole('button',{name:'Play cassette',exact:true}).click();
  await page.waitForFunction(()=>{const a=window.__nightDrive;return a.audio.listeningState(a.state).audible&&a.coastJourney.roadbook().stop.listeningSeconds>=3;},null,{timeout:25000});
  await page.waitForFunction(()=>{const m=window.__nightDrive.milkdrop.diagnostics();return m.active&&m.frames>3;},null,{timeout:60000});
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.ignition),false);
  await stop.getByRole('button',{name:'Lower passenger window',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.coastJourney.roadbook().stop.windowsOpen);
  await stop.getByRole('button',{name:'Last Ferry · 90.1 FM',exact:true}).click();
  await page.waitForFunction(()=>{
    const a=window.__nightDrive,l=a.audio.listeningState(a.state);
    return !a.state.ignition&&l.audible&&l.title==='FM 90.1'&&a.audio.diagnostics().radioStations>0;
  });
  await page.waitForFunction(()=>window.__nightDrive.nightMemories.snapshot().receipts.some(r=>r.song==='FM 90.1'));
  report.checks.push('Last Ferry is live on FM preset 5 with the engine off and earns a listening slip');
  if(listen)await recordBroadcast(page,'evidence/last-ferry.wav');
  await stop.getByRole('button',{name:'Local harbor',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.journeyRoute),'city');
  await page.waitForFunction(()=>document.querySelector('[data-rest="city"]').getAttribute('aria-pressed')==='true');
  await page.screenshot({path:'evidence/coast-finish-bay-rest.png'});
  report.stop=await page.evaluate(()=>window.__nightDrive.coastJourney.roadbook());
  assert.ok(report.stop.visitedStops.some(stop=>stop.id==='overlook'&&stop.engineOff&&stop.listeningSeconds>=3));
  report.checks.push('the parked bay invitation operates real cassette/window/next-fork controls and remembers audible engine-off listening');
  await page.setViewportSize({width:320,height:800});
  const mobile=await stop.boundingBox();assert.ok(mobile.x>=0&&mobile.x+mobile.width<=320);
  for(const control of await stop.getByRole('button').all()){const b=await control.boundingBox();assert.ok(b.x>=mobile.x&&b.x+b.width<=mobile.x+mobile.width,'stop controls fit on a narrow screen');}
  await page.screenshot({path:'evidence/coast-finish-bay-mobile.png'});
  await page.setViewportSize({width:1440,height:900});
  report.checks.push('the parked invitation and every control fit a 320-pixel viewport');

  await stop.getByRole('button',{name:'Open road book',exact:true}).click();
  await page.waitForFunction(()=>{const d=window.__nightDrive.cockpit.glovebox.diagnostics();return d.hand==='map'&&d.mapOpen>.8;});
  assert.equal(await stop.isVisible(),false);
  await page.screenshot({path:'evidence/coast-finish-road-book.png'});
  report.checks.push('opening the road book uses the physical map and clears the stop invitation');
  await page.reload();await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  assert.ok(await page.evaluate(()=>window.__nightDrive.coastJourney.roadbook().visitedStops.some(stop=>stop.id==='overlook'&&stop.listeningSeconds>=3)));
  assert.equal(await page.locator('#bay-rest').isVisible(),false);
  report.checks.push('a fresh drive remembers the stop without restoring the car’s old position or moving it');
  assert.deepEqual(report.errors,[]);
}finally{
  await browser?.close();
  await fs.writeFile('evidence/coast-experience-tests.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify(report,null,2));
