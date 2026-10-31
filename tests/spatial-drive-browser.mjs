// Production integration: seated visibility, rain-height exclusion and XR.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
url.searchParams.set('drive','nsane');url.searchParams.set('debug','1');url.searchParams.set('xrtest','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={checks:[],errors:[],failedRequests:[],captures:[],limitations:['Headset performance and subjective comfort require a physical headset.']};
page.on('pageerror',error=>{result.errors.push(error.message);console.error(error.message);});
page.on('console',message=>{if(message.type()==='error'){result.errors.push(message.text());console.error(message.text());}});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({url:response.url(),status:response.status()});});
const frames=count=>page.evaluate(count=>new Promise(resolve=>{
  const next=()=>--count?requestAnimationFrame(next):resolve();requestAnimationFrame(next);
}),count);
const check=name=>{result.checks.push(name);console.log(name);};
const diag=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
const capture=async name=>{const path=`evidence/spatial-drive-${name}.png`;await page.screenshot({path});result.captures.push(path);};
async function pose(name){
  await page.evaluate(name=>{
    const a=window.__nightDrive,points=a.road.layout.segments.flatMap(s=>s.samples);
    const options=points.filter(p=>name==='city'?p.segmentId==='approach'&&p.z<-25&&p.z>-90:
      name==='highway'?p.segmentId==='highway'&&p.distance>650&&p.distance<1050:p.covered);
    const p=options[Math.floor(options.length*.5)];if(!p)throw new Error(`No pose ${name}`);
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,
      speed:0,steer:0,cruise:false,parked:true,gear:'P',bumped:false,contacts:0});
  },name);await frames(24);
}
try{
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await frames(24);
  await page.evaluate(()=>document.body.classList.add('ui-hidden'));
  result.initial=await diag();
  assert.ok(result.initial.lightMist.sources>0);assert.ok(result.initial.unfoldingCity.anchors>0);
  const seat=await page.evaluate(()=>window.__nightDrive.camera.position.toArray());
  await pose('city');await capture('city');result.city=await diag();
  assert.ok(result.city.lightMist.visible>0);assert.ok(result.city.unfoldingCity.ribs>0);
  check('actual authored city has local light emitters and visible solid facade forms');

  result.pixels=await page.evaluate(async()=>{
    const a=window.__nightDrive,r=a.renderer,T=window.THREE,loop=r.getAnimationLoop(),scene=a.rig.parent;
    r.setAnimationLoop(null);
    const roots=[a.lightMist.root,a.unfoldingCity.root],saved=roots.map(root=>root.visible);
    const target=new T.RenderTarget(360,225,{type:T.HalfFloatType});
    const read=async rt=>{const data=await r.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);};
    const diff=(x,y)=>{let count=0,max=0,sum=0;for(let i=0;i<x.length;i++)if(i%4!==3){const d=Math.abs(x[i]-y[i]);if(d>.001)count++;max=Math.max(max,d);sum+=d;}return{count,max,sum};};
    const draw=async(mist,city)=>{roots[0].visible=mist;roots[1].visible=city;scene.updateMatrixWorld(true);
      r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);return read(target);};
    const height=async visible=>{roots.forEach(root=>root.visible=visible);for(let i=0;i<3;i++)a.atmosphere.update(a.state,0);return read(a.atmosphere.height.renderTarget);};
    try{
      const off=await draw(false,false),mist=await draw(true,false),city=await draw(false,true);
      const heightOff=await height(false),heightOn=await height(true);
      return{mist:diff(off,mist),city:diff(off,city),height:diff(heightOff,heightOn),finite:[...off,...mist,...city].every(Number.isFinite)};
    }finally{roots.forEach((root,i)=>root.visible=saved[i]);r.setRenderTarget(null);target.dispose();r.setAnimationLoop(loop);}
  });
  assert.equal(result.pixels.finite,true);assert.ok(result.pixels.mist.count>20);
  assert.ok(result.pixels.city.count>300,'Unfolded forms must be visibly exposed through the windshield');assert.equal(result.pixels.height.max,0);
  check('both effects change seated GPU pixels while leaving the rain collision texture identical');

  await page.evaluate(()=>{const s=window.__nightDrive.settings;s.set('dmtEvolution','hold');s.set('dmtMode',true);s.set('dmtAudio',false);s.set('dmtIntensity',1.1);});
  await frames(140);await capture('dmt-city');result.dmt=await diag();
  assert.ok(result.dmt.unfoldingCity.spatial>.8);assert.equal(result.dmt.unfoldingCity.sharedDmtClock,true);
  await page.evaluate(()=>window.__nightDrive.settings.set('unfoldingCity',false));
  await page.waitForFunction(()=>window.__nightDrive.unfoldingCity.diagnostics().ribs===0,null,{timeout:20000});
  result.architectureOff=await diag();assert.equal(result.architectureOff.unfoldingCity.ribs,0);
  await page.evaluate(()=>window.__nightDrive.settings.set('unfoldingCity',true));await frames(60);
  assert.deepEqual(await page.evaluate(()=>window.__nightDrive.camera.position.toArray()),seat);
  check('DMT deepens the solid forms, the architecture switch turns them off independently, and the seated eye stays fixed');

  await pose('highway');await capture('dmt-highway');result.highway=await diag();
  await pose('tunnel');await capture('tunnel');result.tunnel=await diag();
  await page.evaluate(()=>{const a=window.__nightDrive;a.settings.set('dmtMode',false);});
  await frames(120);
  // An actual desktop blur comparison checks cockpit protection, not just a uniform.
  await pose('city');
  result.blur=await page.evaluate(()=>{
    const a=window.__nightDrive,r=a.renderer,loop=r.getAnimationLoop(),gl=r.getContext();r.setAnimationLoop(null);
    const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
    const draw=amount=>{a.pipeline.motionBlur.set(true,amount);a.pipeline.syncCameras(a.camera);a.pipeline.post.render();
      const data=new Uint8Array(width*height*4);gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;};
    try{
      const off=draw(0),on=draw(.7);let changed=0,dashboard=0,dashboardSamples=0;
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const i=(y*width+x)*4,d=Math.max(...[0,1,2].map(c=>Math.abs(off[i+c]-on[i+c])));
        if(d>3)changed++;
        if(x>width*.35&&x<width*.61&&y>height*.20&&y<height*.36){dashboardSamples++;if(d>3)dashboard++;}
      }
      return{changed,dashboard,dashboardSamples};
    }finally{a.pipeline.motionBlur.set(true,0);r.setAnimationLoop(loop);}
  });
  assert.ok(result.blur.changed>300);assert.ok(result.blur.dashboard<result.blur.dashboardSamples*.02);
  check('desktop speed streaks change the periphery and preserve the digital dashboard');

  await page.evaluate(()=>document.body.classList.remove('ui-hidden','song-arrival'));
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.renderer.xr.isPresenting,null,{timeout:30000});
  await frames(45);result.xr=await diag();await capture('stereo');
  assert.equal(result.xr.xr.views,2);assert.equal(result.xr.motionBlur.enabled,false);
  assert.equal(result.xr.lightMist.heightExcluded,true);assert.equal(result.xr.unfoldingCity.trackedCameraMotion,false);
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  check('both world effects render in stereo and speed blur is suppressed in XR');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
}catch(error){result.failure=error.stack;result.final=await diag().catch(()=>null);await capture('failure').catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/spatial-drive-tests.json',JSON.stringify(result,null,2));await browser.close();
  console.log(JSON.stringify({checks:result.checks,pixels:result.pixels,blur:result.blur,errors:result.errors,failure:result.failure},null,2));}
