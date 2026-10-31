import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
  await page.goto('http://127.0.0.1:5196/');await page.waitForFunction(()=>window.__nightDrive?.ready&&window.__nightDrive.atmosphere?.diagnostics().heightUpdates>8,null,{timeout:120000});
  const first=await page.evaluate(()=>window.__nightDrive.atmosphere.readRainSnapshot());await page.waitForTimeout(250);const next=await page.evaluate(()=>window.__nightDrive.atmosphere.readRainSnapshot());
  const rainCount=await page.evaluate(()=>window.__nightDrive.atmosphere.rain.params.count);
  assert.equal(first.positions.length,rainCount*3);assert.ok(first.positions.every(Number.isFinite));assert.ok(next.positions.some((v,i)=>Math.abs(v-first.positions[i])>.001));assert.ok(first.floorY.some(y=>y>2));
  let sampled=0,penetrating=0,minClearance=Infinity;
  for(let i=0;i<next.positions.length;i+=3){const [x,y,z]=next.positions.slice(i,i+3),u=(x-next.center[0])/next.area[0]+.5,v=(z-next.center[1])/next.area[1]+.5;if(u<0||u>=1||v<0||v>=1)continue;const floor=next.floorY[(255-Math.floor(v*256))*256+Math.floor(u*256)];if(!Number.isFinite(floor))continue;sampled++;minClearance=Math.min(minClearance,y-floor);if(y<floor-.12)penetrating++;}
  console.log(JSON.stringify({sampled,penetrating,minClearance,heightMaximum:Math.max(...first.floorY),pixelType:first.pixelType}));
  assert.ok(sampled>500);assert.equal(penetrating,0);
  const diagnostics=await page.evaluate(()=>window.__nightDrive.diagnostics()),startup=await page.evaluate(()=>window.__nightDrive.startup?.());assert.deepEqual(errors,[]);
  console.log(JSON.stringify({startup,facadePlanningMs:diagnostics.reactiveBuildings?.facadePlanningMs,compile:diagnostics.asyncCompile}));
  const result={testedAt:new Date().toISOString(),checks:[`${rainCount} actual GPU particle positions are finite and change over time`,'height RT contains elevated building surfaces','GPU positions remain above their sampled collision height'],sampled,penetrating,minClearance,pixelType:first.pixelType,heightMaximum:Math.max(...first.floorY),diagnostics,errors,limitations:['Sparse top-down height field is approximate, especially at roof edges.','Readback validates the simulated renderer; it does not measure physical headset performance.']};await fs.writeFile('evidence/fidelity-atmosphere-tests.json',JSON.stringify(result,null,2));console.log(JSON.stringify({checks:result.checks,sampled,penetrating,minClearance,pixelType:first.pixelType,heightMaximum:result.heightMaximum,errors},null,2));
}finally{await browser.close();}
