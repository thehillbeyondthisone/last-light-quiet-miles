import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage({viewport:{width:640,height:400}}),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message);});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text());}});
    const url=new URL('/tests/dmt-scene.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5199/');
    if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.dmtScene,null,{timeout:60000});
    assert.equal(await page.evaluate(()=>window.dmtScene.backend),backend);
    // Keep readback arrays inside the page; only compact metrics cross the
    // browser boundary, including independent shape and PBR-only comparisons.
    const pixels=await page.evaluate(async()=>{
      const sample=window.dmtScene.sample;
      const difference=(a,b)=>{let count=0,sum=0;for(let i=0;i<a.length;i++)if(i%4!==3){const d=Math.abs(a[i]-b[i]);sum+=d;if(d>.002)count++;}return{count,sum};};
      const pairs={},finite=[];
      const compare=async(name,a,b)=>{const off=await sample(a),on=await sample(b);finite.push(off.every(Number.isFinite)&&on.every(Number.isFinite));pairs[name]=difference(off,on);};
      const night=await sample({amount:0,form:[0,0,0,0]}),medium=await sample({amount:.75});
      const high=await sample({amount:1.5,form:[1,1,1,1]});finite.push(night.every(Number.isFinite),medium.every(Number.isFinite),high.every(Number.isFinite));
      pairs.enabled=difference(night,medium);pairs.intensity=difference(medium,high);
      const coarse=await sample({amount:.75,detail:0}),motion=await sample({amount:.75,time:9});
      finite.push(coarse.every(Number.isFinite),motion.every(Number.isFinite));
      pairs.detail=difference(medium,coarse);pairs.motion=difference(medium,motion);
      await compare('surfaces',{amount:0,part:'surface'},{amount:.75,part:'surface'});
      // Matching clock, intensity, detail and finish prevent color drift,
      // brightness or animation time from standing in for structural changes.
      await compare('morphStructure',{part:'surface',structure:true,form:[0,.55,.7,.75]},
        {part:'surface',structure:true,form:[1,.55,.7,.75]});
      await compare('foldStructure',{part:'surface',structure:true,form:[.5,0,.7,.75]},
        {part:'surface',structure:true,form:[.5,1,.7,.75]});
      await compare('fineDetail',{form:[.5,.55,0,.75]},{form:[.5,.55,1,.75]});
      await compare('materialFinish',{part:'surface',emissive:false,form:[.5,.55,.7,0]},
        {part:'surface',emissive:false,form:[.5,.55,.7,1]});
      // Hold physical finish constant and remove emission. Only the bound
      // normal perturbation changes; roughness/metalness shifts cannot pass it.
      await compare('embossedNormals',{part:'surface',emissive:false,normals:false,form:[.5,.55,.7,1]},
        {part:'surface',emissive:false,normals:true,form:[.5,.55,.7,1]});
      await compare('litPigment',{part:'surface',emissive:false,normals:false,pigment:false,form:[.5,.55,.7,1]},
        {part:'surface',emissive:false,normals:false,pigment:true,form:[.5,.55,.7,1]});
      // Turning off gates every material channel, even after time/form changes.
      const restored=await sample({amount:0,time:19,form:[1,1,1,1]});finite.push(restored.every(Number.isFinite));
      pairs.restored=difference(night,restored);
      await compare('nightComposite',{amount:0,part:'sky',additiveSky:true},{amount:0,part:'sky'});
      await compare('chamberDepth',{amount:1.5,part:'sky',form:[1,1,1,1],additiveSky:true},
        {amount:1.5,part:'sky',form:[1,1,1,1]});
      return{...pairs,finite:finite.every(Boolean)};
    });
    const result={backend,errors,...pixels};
    assert.equal(result.finite,true,'No NaN/Infinity at the vault center, seams or PBR normals');
    for(const key of ['enabled','intensity','detail','motion','surfaces','morphStructure','foldStructure','fineDetail','materialFinish','embossedNormals','litPigment'])
      assert.ok(result[key].count>500,`${backend}: ${key} must change actual GPU pixels`);
    assert.equal(result.restored.sum,0,'Off must restore the exact baseline despite time and form changes');
    assert.equal(result.nightComposite.count,0,'Off must match the previous additive night sky');
    assert.ok(result.chamberDepth.count>500,'Chamber recesses must attenuate the background in GPU pixels');
    assert.deepEqual(errors,[]);
    const capture=async(name,form)=>{
      await page.evaluate(async form=>{await window.dmtScene.sample({form});},form);
      await page.screenshot({path:`evidence/dmt-${name}-${backend.toLowerCase()}.png`});
    };
    await capture('onset',[.05,.05,.1,.12]);
    await capture('unfolding',[.5,.7,.55,.65]);
    await capture('chamber',[.95,1,1,1]);
    await page.evaluate(async()=>{await window.dmtScene.sample();});
    await page.screenshot({path:`evidence/dmt-shader-${backend.toLowerCase()}.png`});
    results.push(result);console.log(JSON.stringify(result));await page.close();
  }
}finally{await fs.writeFile('evidence/dmt-shader-tests.json',JSON.stringify(results,null,2));await browser.close();}
