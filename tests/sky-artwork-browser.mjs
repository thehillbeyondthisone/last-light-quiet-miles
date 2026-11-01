import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage({viewport:{width:960,height:640}}),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text());}});
    const url=new URL('/tests/sky-artwork-scene.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5204/');
    if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.artworkScene?.ready,null,{timeout:60000});
    assert.equal(await page.evaluate(()=>window.artworkScene.backend),backend);
    const pixels=await page.evaluate(async()=>{
      const {sample}=window.artworkScene;
      const difference=(a,b)=>{let count=0,sum=0,max=0;for(let i=0;i<a.length;i++)if(i%4!==3){const d=Math.abs(a[i]-b[i]);sum+=d;max=Math.max(max,d);if(d>.002)count++;}return{count,sum,max};};
      const compare=async options=>difference(await sample({...options,artwork:false}),await sample(options));
      const night=await compare({amount:0}),clear=await compare({time:50}),elusive=await compare({time:31}),dissolved=await compare({time:80});
      const low=await compare({low:true}),covered=await compare({cover:0});
      const a=await sample({time:50}),turned=await sample({time:50,yaw:.35}),restored=await sample({time:50});
      return{night,clear,elusive,dissolved,low,covered,lookAround:difference(a,turned),restored:difference(a,restored),
        finite:[a,turned,restored].every(values=>values.every(Number.isFinite))};
    });
    assert.equal(pixels.finite,true);
    for(const key of ['night','dissolved','low','covered'])assert.equal(pixels[key].max,0,`${backend}: ${key} restores the baseline exactly`);
    // WebGL camera-matrix reuploads can round a half-float by one ULP after
    // looking away and back. Mode-off/dissolve comparisons above stay exact.
    assert.ok(pixels.restored.max<=.0001,`${backend}: turning back restores the same sky`);
    assert.ok(pixels.clear.count>1000,'The painting must be visible in actual GPU pixels');
    assert.ok(pixels.elusive.sum>1&&pixels.elusive.sum<pixels.clear.sum*.4,'Hints remain substantially softer than the clear moment');
    assert.ok(pixels.lookAround.count>1000,'The sky occupies directions as the viewer turns');
    assert.deepEqual(errors,[]);
    for(const [name,time] of [['hints',25],['elusive',36],['clear',50],['dissolved',80]]){
      await page.evaluate(time=>window.artworkScene.sample({time}),time);
      await page.screenshot({path:`evidence/sky-artwork-${name}-${backend.toLowerCase()}.png`});
    }
    results.push({backend,pixels,errors});console.log(JSON.stringify(results.at(-1)));await page.close();
  }
}finally{await fs.writeFile('evidence/sky-artwork-tests.json',JSON.stringify(results,null,2));await browser.close();}
