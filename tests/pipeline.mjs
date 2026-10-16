import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto('http://127.0.0.1:5196/?xrtest=1&pipeline=1');await page.waitForFunction(()=>window.__nightDrive?.ready);
 await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>12);
 const initial=await page.evaluate(()=>window.__nightDrive.diagnostics());assert.equal(initial.xr.views,2);assert.equal(initial.xr.controllers,2);assert.deepEqual(initial.xr.worldScale,[1,1,1]);
 await page.evaluate(()=>{window.__xrDevice.position.set(.2,1.7,.1);window.__nightDrive.xr.recenter();});
 await page.waitForTimeout(200);const recentered=await page.evaluate(()=>{const a=window.__nightDrive;const eyes=a.renderer.xr.getCamera().cameras.map(c=>c.matrixWorld.elements.slice(12,15));return{eye:eyes[0].map((v,i)=>(v+eyes[1][i])/2),eyes,seat:a.seat.toArray(),xr:a.xr.diagnostics()};});console.log(JSON.stringify(recentered));
 recentered.eye.forEach((v,i)=>assert.ok(Math.abs(v-recentered.seat[i])<.002));
 await page.screenshot({path:'evidence/01-minimal-stereo.png'});
 await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
 assert.deepEqual(errors,[]);const evidence={phase:'minimal pipeline',initial,recentered,errors};await fs.writeFile('evidence/pipeline.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence,null,2));
}finally{await browser.close();}
