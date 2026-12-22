import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';

const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].find(p=>p&&existsSync(p));
const browser=await chromium.launch({executablePath,headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1600,height:960}});
const errors=[];
page.on('pageerror',error=>{console.error(error);errors.push(error.message);});
page.on('console',e=>{
  if(e.type()==='error'||/link failed|validation error|shader error|incomplete framebuffer/i.test(e.text())){
    console.error(e.text().slice(0,900));errors.push(e.text().slice(0,300));
  }
});
await mkdir('evidence',{recursive:true});
const report={errors};
try{
  const url=new URL('/?scene=yokohama&car=master&start=international-bridge',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196');
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.locator('#drive').click();
  await page.mouse.move(800,365);
  await page.waitForTimeout(3600);
  const inspect=()=>page.evaluate(()=>{
    const {road,state,renderer,camera,audio}=window.__nightDrive;
    const {plateau,bridgeTraffic,bridgeResponse,cosmoClock,trees,streetEdges,pedestrians,intersections,streetLife}=road.diagnostics();
    const {visible,umbrellaOpen,mappedPaths}=pedestrians;
    return {plateau,bridgeTraffic,bridgeResponse,cosmoClock,trees,streetEdges,intersections,streetLife,walkers:{visible,umbrellaOpen,mappedPaths},
      sound:audio.diagnostics().soundscape?.events,backend:renderer.backend.isWebGLBackend?'WebGL2':'WebGPU',
      eye:camera.position.toArray(),contacts:state.contacts||0,gear:state.autoGear,speed:state.speed,travel:state.travel,
      header:getComputedStyle(document.querySelector('header')).opacity};
  });
  report.start=await inspect();
  console.log('On approach',report.start);
  assert.ok(report.start.plateau.buildings>400);
  assert.ok(report.start.trees.mapped>350&&report.start.streetEdges.meters>5000);
  assert.ok(report.start.walkers.visible>0&&report.start.walkers.umbrellaOpen>.9);
  assert.equal(report.start.intersections.signals,16);
  assert.equal(report.start.intersections.crossings,28);
  assert.equal(report.start.streetLife.frontages,35);
  assert.equal(report.start.cosmoClock.cars,60);
  assert.equal(report.start.header,'0');
  await page.screenshot({path:'evidence/yokohama-night-approach.png'});
  await page.waitForFunction(()=>window.__nightDrive.state.travel>115,null,{timeout:90000});
  report.crossing=await inspect();
  await page.screenshot({path:'evidence/yokohama-night-road.png'});
  await page.waitForFunction(()=>window.__nightDrive.state.travel>195,null,{timeout:90000});
  report.exit=await inspect();
  console.log('Bridge exit',report.exit);
  assert.ok(report.exit.bridgeResponse.frontHits>=2&&report.exit.bridgeResponse.rearHits>=2);
  assert.equal(report.exit.sound.jointThumps,4);
  assert.ok(report.exit.cosmoClock.angle>report.start.cosmoClock.angle);
  assert.equal(report.exit.contacts,0);
  assert.deepEqual(report.start.eye,report.exit.eye);
  await page.keyboard.press('Space');
  // Inspect actual cockpit sightlines on the mapped drive line after the live crossing.
  for(const [name,distance,yaw,pitch] of [
    ['waterfront',1177,4,-4],['shops',2660,0,-4],['neon',2705,20,-4],['urban',705,0,-4],
    ['wheel',1100,4,-3],['channel',1315,50,0],['avenue',85,0,-3],['walkers',1260,-21,-2],['signals',157,0,-3]
  ]){
    await page.evaluate(({distance,yaw,pitch})=>{
      const {road,state,camera,cruiseGuide}=window.__nightDrive;
      const p=road.layout.samples.find(p=>p.distance>=distance);
      Object.assign(state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,steer:0,speed:0,parked:true,gear:'P',cruise:false});
      camera.rotation.set(pitch*Math.PI/180,-yaw*Math.PI/180,0,'YXZ');
      cruiseGuide.reset();road.update(state,.25);
    },{distance,yaw,pitch});
    await page.waitForTimeout(1200);
    await page.waitForFunction(()=>{const {state}=window.__nightDrive;return !state.wipers||Math.sin(state.wiperPhase)>.96;});
    await page.screenshot({path:'evidence/yokohama-night-'+name+'.png'});
    if(['waterfront','shops','neon','urban','avenue','signals','wheel'].includes(name)){
      await page.screenshot({type:'jpeg',quality:90,path:'evidence/yokohama-night-'+name+'.jpg'});
    }
  }
  await page.keyboard.press('Tab');
  await page.locator('#console').waitFor({state:'visible'});
  await page.locator('#weather-toggle').click();
  await page.locator('#weather-rain-amount').waitFor({state:'visible'});
  assert.deepEqual(errors,[]);
}finally{
  await writeFile('evidence/yokohama-night.json',JSON.stringify(report,null,2));
  await browser.close();
}
