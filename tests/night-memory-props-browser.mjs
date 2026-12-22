import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5228/';
const errors=[],checks=[];let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',error=>errors.push(error.message));
  await page.goto(new URL('/tests/night-memory-props-scene.html',base).href);await page.waitForFunction(()=>window.__nightMemoryReview?.ready,null,{timeout:120000});
  const out=await page.evaluate(()=>{
    const {props,renderer}=window.__nightMemoryReview;
    const summary={};for(const name of ['wallet','receipt','postcard'])summary[name]={bounds:props[name].bounds,faces:Object.keys(props[name].faces)};
    return {summary,prints:Object.keys(props.textures),openAngle:props.wallet.hinge.rotation.x,backend:renderer.backend.isWebGLBackend?'WebGL':'WebGPU'};
  });
  assert.equal(out.backend,'WebGPU');assert.equal(out.prints.length,8);assert.equal(out.summary.wallet.faces.length,4);assert.equal(out.summary.receipt.faces.length,2);assert.equal(out.summary.postcard.faces.length,2);assert.ok(out.openAngle<0);
  checks.push('standalone Draco load returns three independent tactile props, eight print slots and the working lid hinge');
  await page.screenshot({path:'evidence/night-memory-props-front.png'});
  await page.evaluate(()=>{window.__nightMemoryReview.flip('receipt',true);window.__nightMemoryReview.flip('postcard',true);});
  await page.screenshot({path:'evidence/night-memory-props-back.png'});
  checks.push('front and flipped-back artwork review captures exported');
  await page.evaluate(()=>window.__nightMemoryReview.open(0));
  await page.screenshot({path:'evidence/night-memory-props-closed.png'});
  await page.goto(new URL('/tests/night-memory-props-scene.html?printScale=.5',base).href);await page.waitForFunction(()=>window.__nightMemoryReview?.ready,null,{timeout:120000});
  const low=await page.evaluate(()=>Object.fromEntries(Object.entries(window.__nightMemoryReview.props.textures).map(([key,r])=>[key,[r.canvas.width,r.canvas.height]])));
  assert.deepEqual(low.receiptFront,[384,768]);assert.deepEqual(low.postcardFront,[768,512]);assert.deepEqual(low.walletCover,[512,320]);
  await page.screenshot({path:'evidence/night-memory-props-half-resolution.png'});
  checks.push('mobile/standalone print budgets halve both dimensions while artwork uses the actual canvas size');
  assert.deepEqual(errors,[]);
  await fs.writeFile('evidence/night-memory-props-tests.json',JSON.stringify({checks,errors,...out},null,2)+'\n');
}finally{await browser?.close();}
console.log(JSON.stringify({checks,errors},null,2));
