// Drives the original alley end to end with a simple look-ahead autopilot (input override, the
// same throttle/steer channel the thumbsticks use) and records progress, contacts and captures.
// Traffic is off: the autopilot reads only the drive map (traffic is covered by interactivity.mjs).
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const url=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/?traffic=0',seconds=Number(process.env.DRIVE_SECONDS||45);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const result={checks:[],samples:[],captures:[],errors:[]};
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.on('pageerror',e=>result.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());});
  await page.goto(url);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.evaluate(()=>{
    const a=window.__nightDrive,m=a.road.driveMap,s=a.state;a.activate('ignition');document.querySelector('#hide-ui').click();
    window.__drive={contacts:()=>s.contacts||0};
    // Fan of look-ahead rays that test the whole car footprint; steer toward the longest clear
    // one. After a head-on stop, reverse briefly with opposite lock, like a driver would.
    let reverseUntil=0;
    a.inputOverride=()=>{
      const now=performance.now();
      if(s.bumped&&Math.abs(s.speed)<1&&now>reverseUntil+800)reverseUntil=now+1500;
      let best=0,bestLen=-1;
      for(let rel=-.9;rel<=.9001;rel+=.1){const h=s.heading+rel;let d=0;while(d<30&&m.footprintFree(s.x-Math.sin(h)*d,s.z-Math.cos(h)*d,h))d+=.5;const score=d-Math.abs(rel)*4;if(score>bestLen){bestLen=score;best=rel;}}
      const steer=Math.max(-1,Math.min(1,-best*2.5));
      if(now<reverseUntil)return {throttle:-.6,steer:-steer};
      return {throttle:s.speed<30?.6:0.0001,steer};
    };
  });
  const t0=Date.now();let minZ=0,last=null,still=0;
  while(Date.now()-t0<seconds*1000){
    await page.waitForTimeout(1000);
    const st=await page.evaluate(()=>{const s=window.__nightDrive.state;return {x:+s.x.toFixed(2),z:+s.z.toFixed(2),heading:+s.heading.toFixed(3),speed:+s.speed.toFixed(1),travel:+s.travel.toFixed(1),contacts:window.__drive.contacts()};});
    result.samples.push(st);minZ=Math.min(minZ,st.z);
    if(last&&Math.hypot(st.x-last.x,st.z-last.z)<.2)still++;else still=0;last=st;
    if([5,15,25].includes(result.samples.length)){const name=`evidence/drive-route-${result.samples.length}s.png`;await page.screenshot({path:name});result.captures.push(name);}
    if(still>=6){await page.screenshot({path:'evidence/drive-route-stuck.png'});result.captures.push('evidence/drive-route-stuck.png');break;}
  }
  const map=await page.evaluate(()=>window.__nightDrive.road.diagnostics().driveMap);
  result.map=map;result.minZ=minZ;result.final=last;
  assert.ok(minZ<-150,`autopilot should get well up the alley (reached z=${minZ})`);result.checks.push('autopilot reaches past the walkway and the bend (z < -150)');
  assert.ok(last.heading!==0,'route heading changed');result.checks.push('steering turned the city frame');
  assert.deepEqual(result.errors,[]);result.checks.push('no console or page errors');
}finally{await browser.close();await fs.writeFile('evidence/drive-route-tests.json',JSON.stringify(result,null,1));}
console.log(JSON.stringify({checks:result.checks,minZ:result.minZ,final:result.final,map:result.map,errors:result.errors},null,1));
