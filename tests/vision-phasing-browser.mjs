import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage({viewport:{width:640,height:400}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const url=new URL('/tests/vision-phasing-scene.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5202/');
    if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.phasingScene,null,{timeout:60000});
    assert.equal(await page.evaluate(()=>window.phasingScene.backend),backend);
    const pixels=await page.evaluate(async()=>{
      const {sample}=window.phasingScene;
      const difference=(a,b)=>{let count=0,sum=0,max=0;for(let i=0;i<a.length;i++)if(i%4!==3){
        const d=Math.abs(a[i]-b[i]);sum+=d;max=Math.max(max,d);if(d>.002)count++;}return {count,sum,max};};
      const off=await sample({visible:false}),on=await sample(),phase=await sample({time:23}),restored=await sample();
      const head=await sample({head:.2}),feedback=await sample({feedback:1}),low=await sample({low:true});
      const opacityA=await sample({opacityOnly:true}),opacityB=await sample({opacityOnly:true,time:23});
      const passageA=await sample({opacityOnly:true}),passageB=await sample({opacityOnly:true,car:[0,0,-25]});
      const passageRestored=await sample({opacityOnly:true});
      return {visible:difference(off,on),phase:difference(on,phase),restored:difference(on,restored),
        parallax:difference(on,head),feedback:difference(on,feedback),low:difference(on,low),
        dissolve:difference(opacityA,opacityB),driveThrough:difference(passageA,passageB),
        passageRestored:difference(passageA,passageRestored),
        finite:[off,on,phase,restored,head,feedback,low,opacityA,opacityB,passageA,passageB].every(a=>a.every(Number.isFinite))};
    });
    const borders=await page.evaluate(async()=>{const values=[];for(const time of [8,23,50])values.push(await window.phasingScene.borders(time));return values;});
    const result={backend,pixels,borders,errors};results.push(result);console.log(JSON.stringify(result));
    for(const border of borders){
      assert.equal(border.draws,1,'Each membrane uses one double-sided draw');
      assert.ok(border.edgeMax<.0003,'All four borders must fade to zero even at maximum intensity');
      assert.ok(border.max<.24&&border.coreSum>1,'The field remains visible and translucent');
    }
    for(const key of ['visible','phase','parallax','feedback','low','dissolve','driveThrough'])assert.ok(pixels[key].count>100,`${backend} ${key}`);
    assert.equal(pixels.restored.max,0);assert.equal(pixels.passageRestored.max,0);assert.equal(pixels.finite,true);assert.deepEqual(errors,[]);
    await page.evaluate(()=>window.phasingScene.sample());await page.screenshot({path:`evidence/vision-phasing-${backend}.png`});
    await page.close();
  }
}finally{await fs.writeFile('evidence/vision-phasing-shaders.json',JSON.stringify(results,null,2));await browser.close();}
