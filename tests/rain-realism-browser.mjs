import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={errors:[],checks:[]};
page.on('pageerror',error=>{result.errors.push(error.message);console.log(error.message);});
page.on('console',message=>{if(message.type()==='error'){result.errors.push(message.text());console.log(message.text());}});
const wait=async(n=30)=>page.evaluate(n=>new Promise(resolve=>{function tick(){if(--n<=0)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick);}),n);
try{
  await page.goto('http://127.0.0.1:5196/?scene=journey&debug=1');
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});await wait(80);
  await page.locator('#hide-ui').click();
  result.diagnostics=await page.evaluate(()=>window.__nightDrive.diagnostics());
  result.rain=await page.evaluate(async()=>{
    const a=window.__nightDrive,r=a.atmosphere.rain;
    const positions=new Float32Array(await a.renderer.getArrayBufferAsync(r.positionAttribute));
    const velocities=new Float32Array(await a.renderer.getArrayBufferAsync(r.velocityAttribute));
    const impacts=new Float32Array(await a.renderer.getArrayBufferAsync(r.splashPositionAttribute));
    const ages=impacts.filter((v,i)=>i%4===3);
    const rt=a.pipeline.rainPass.renderTarget,pixels=await a.renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
    const values=Array.from(pixels,v=>pixels instanceof Uint16Array?window.THREE.DataUtils.fromHalfFloat(v):v);
    return{positions:Array.from(positions.slice(0,48)),velocities:Array.from(velocities.slice(0,48)),ageRange:[Math.min(...ages),Math.max(...ages)],
      alphaPixels:values.filter((v,i)=>i%4===3&&v>.002).length,max:values.reduce((max,v,i)=>i%4===3?Math.max(max,v):max,0),
      readablePixels:values.filter((v,i)=>i%4===3&&v>.02).length,
      finite:[...positions,...velocities,...ages,...values].every(Number.isFinite)};
  });
  console.log(JSON.stringify({rain:result.rain,weather:result.diagnostics.atmosphere,glass:result.diagnostics.windshield}));
  await page.screenshot({path:'evidence/rain-realism-after.png'});
  assert.ok(result.rain.finite&&result.rain.readablePixels>50&&result.rain.max>.1,'rain must have readable contrast in the cockpit, beyond merely nonzero pixels');
  result.checks.push('visible rain, finite simulation buffers and impact ages');
  await page.locator('#hide-ui').click();
  await page.locator('#quality').selectOption('low');
  await wait(12);
  result.reduced=await page.evaluate(()=>{const r=window.__nightDrive.atmosphere.rain;return{enabled:r.params.enabled,visible:r.group.visible,count:r.params.count,capacity:r.diagnostics().capacity};});
  assert.ok(result.reduced.enabled&&result.reduced.visible&&result.reduced.count>0&&result.reduced.count<=result.reduced.capacity/2,'reduced effects must retain falling rain at a lower density');
  await page.locator('#weather-toggle').click();
  await page.locator('#weather-rain-amount').fill('0');await wait(3);
  assert.equal(await page.evaluate(()=>window.__nightDrive.atmosphere.rain.params.count),0);
  await page.locator('#weather-rain-amount').fill('100');await wait(3);
  assert.ok(await page.evaluate(()=>window.__nightDrive.atmosphere.rain.params.count>0));
  result.checks.push('reduced effects keeps rain; zero stops it and raising the slider restores it');
  assert.deepEqual(result.errors,[]);
}finally{
  await fs.writeFile('evidence/rain-realism-tests.json',JSON.stringify(result,null,2));await browser.close();
}
