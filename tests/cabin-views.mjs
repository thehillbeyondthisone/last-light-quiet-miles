// Seated cabin views for seat/door/pillar comparison: evidence/cabin-<suffix>-<view>.png.
// Uses the normal night scene; camera angles are fixed so before/after pairs match.
import {chromium} from 'playwright-core';
const url=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/',suffix=process.env.CABIN_SUFFIX||'current';
const views={forward:[-.10,0,69],'right-door':[-.28,-1.25,75],'passenger-seat':[-.55,-.85,75],'left-door':[-.30,1.30,75],'driver-seat':[-.95,-.25,80],'upper-left':[.30,.55,75]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(url);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.evaluate(()=>{window.__nightDrive.activate('ignition');window.__nightDrive.activate('mapLight');document.querySelector('#hide-ui').click();});
  for(const [name,[pitch,yaw,fov]] of Object.entries(views)){
    await page.evaluate(({pitch,yaw,fov})=>{const c=window.__nightDrive.camera;c.rotation.set(pitch,yaw,0,'YXZ');c.fov=fov;c.updateProjectionMatrix();},{pitch,yaw,fov});
    await page.waitForTimeout(700);await page.screenshot({path:`evidence/cabin-${suffix}-${name}.png`});
  }
}finally{await browser.close();}
console.log(JSON.stringify({views:Object.keys(views),errors}));
