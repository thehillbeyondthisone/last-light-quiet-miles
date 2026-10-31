// Render the same authored poses before/after a road-material refinement.
// Run against the local serve.mjs build: node tests/road-readability-browser.mjs --phase=after
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const phase=process.argv.find(value=>value.startsWith('--phase='))?.split('=')[1]||'after';
const nsane=process.argv.includes('--nsane'),capturesOnly=process.argv.includes('--captures-only'),captureTag=`${phase}${nsane?'-nsane':''}`;
assert.ok(['before','after'].includes(phase));
const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Use a local preview');
url.searchParams.set('scene','journey');url.searchParams.set('debug','1');
if(nsane)url.searchParams.set('drive','nsane');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:960}});
const result={phase,nsane,testedAt:new Date().toISOString(),checks:[],poses:{},errors:[],failedRequests:[]};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({url:response.url(),status:response.status()});});
const check=name=>{result.checks.push(name);console.log(name);};
const frames=async(count=16)=>page.evaluate(count=>new Promise(resolve=>{
  const step=()=>--count<=0?resolve():requestAnimationFrame(step);requestAnimationFrame(step);
}),count);
const seat=()=>page.evaluate(()=>{const a=window.__nightDrive;return{position:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};});
async function pose(name){
  const authored=await page.evaluate(name=>{
    const a=window.__nightDrive,points=a.road.layout.segments.flatMap(segment=>segment.samples);
    const candidates=points.filter(p=>name==='city'?p.segmentId==='approach'&&p.z<-30&&p.z>-130:
      name==='highway'?p.segmentId==='highway'&&!p.covered&&p.distance>650&&p.distance<1100:
      name==='approach'?p.segmentId==='highway'&&!p.covered&&p.distance>210&&p.distance<280:
      name==='coast'?p.segmentId==='return'&&p.zone==='Coast road'&&p.x>550:p.covered);
    if(!candidates.length)throw new Error(`No authored ${name} pose`);
    const p=candidates[Math.floor(candidates.length*.5)];
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,
      speed:0,steer:0,cruise:false,parked:true,gear:'P',bumped:false,contacts:0});return{...p};
  },name);
  await page.waitForTimeout(700);await frames();
  result.poses[name]={authored,seat:await seat()};
  await page.screenshot({path:`evidence/road-readability-${captureTag}-${name}.png`});
}
try{
  await fs.mkdir('evidence',{recursive:true});
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await frames();const originalSeat=await seat();
  assert.equal((await page.evaluate(()=>window.__nightDrive.diagnostics())).world.journey,true);
  if(nsane)await page.locator('#drive').click();
  else{
    await page.locator('[data-action="ignition"]').click();
    await page.locator('[data-action="tape"]').click();
  }
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().musicReactor.gate>.9,null,{timeout:60000});
  if(nsane){
    result.songTreatment=await page.evaluate(()=>window.__nightDrive.songTreatment.diagnostics());
    assert.equal(result.songTreatment.active,true);
  }
  await page.keyboard.press('Space');
  if(!await page.locator('body').evaluate(element=>element.classList.contains('ui-hidden')))await page.locator('#hide-ui').click();
  for(const name of ['highway','approach','coast','tunnel','city'])await pose(name);
  for(const entry of Object.values(result.poses))assert.deepEqual(entry.seat,originalSeat,'The authored surface must preserve the driver camera and rig');
  check('highway, tunnel approach, coast, tunnel and city render from the unchanged driver seat');
  console.log(`Captured ${captureTag} views in evidence/road-readability-${captureTag}-*.png`);

  if(phase==='after'&&!capturesOnly){
    await pose('tunnel');
    result.rain=await page.evaluate(async()=>{
      const a=window.__nightDrive,data=await a.atmosphere.readRainSnapshot();
      return{finite:data.positions.every(Number.isFinite)&&data.floorY.every(Number.isFinite),
        count:data.positions.length/3,roofMax:Math.max(...data.floorY),atmosphere:a.atmosphere.diagnostics()};
    });
    assert.equal(result.rain.finite,true);assert.ok(result.rain.count>0);assert.ok(result.rain.roofMax>3);
    check('GPU rain remains finite and the tunnel roof remains in its collision height map');
    await pose('highway');
    result.distantRoad=await page.evaluate(async()=>{
      const a=window.__nightDrive,T=window.THREE,r=a.renderer,loop=r.getAnimationLoop(),compiling=a.asyncCompile.diagnostics().enabled;
      r.setAnimationLoop(null);a.asyncCompile.setEnabled(false);
      const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,600);
      camera.position.set(0,400,0);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
      const backMaterial=new T.MeshBasicMaterial({color:0xff00ff,toneMapped:false}),backGeometry=new T.PlaneGeometry(4,4);
      const backdrop=new T.Mesh(backGeometry,backMaterial);backdrop.rotation.x=-Math.PI/2;backdrop.position.y=-1;scene.add(backdrop,new T.AmbientLight(0xffffff,1));
      a.road.mesh.updateWorldMatrix(true,false);
      const road=new T.Mesh(a.road.mesh.geometry,a.road.mesh.material);road.matrix.copy(a.road.mesh.matrixWorld);road.matrixAutoUpdate=false;scene.add(road);
      const target=new T.RenderTarget(32,32,{type:T.HalfFloatType});
      const draw=async visible=>{
        road.visible=visible;scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,camera);r.setRenderTarget(null);
        const pixels=await r.readRenderTargetPixelsAsync(target,16,16,1,1);
        return Array.from(pixels,value=>pixels instanceof Uint16Array?T.DataUtils.fromHalfFloat(value):value);
      };
      try{
        const absent=await draw(false),present=await draw(true);
        return{cameraDistance:400,absent,present,backgroundRejection:Math.max(Math.abs(absent[0]-present[0]),Math.abs(absent[2]-present[2]))};
      }finally{r.setRenderTarget(null);target.dispose();backGeometry.dispose();backMaterial.dispose();a.asyncCompile.setEnabled(compiling);r.setAnimationLoop(loop);}
    });
    assert.ok(result.distantRoad.absent[0]>.9&&result.distantRoad.absent[2]>.9,'The control background must be bright magenta');
    assert.ok(result.distantRoad.backgroundRejection>.2,'The actual road must still occlude scenery at 400 m');
    check('the real road material occludes a bright control backdrop at 400 m instead of fading through to scenery');
    result.headlights=await page.evaluate(async()=>{
      const a=window.__nightDrive,T=window.THREE,r=a.renderer,scene=a.rig.parent;
      const lights=[];scene.traverse(light=>{if(light.isSpotLight&&Math.abs(light.position.y-.75)<.01&&Math.abs(light.position.z+1.72)<.01)lights.push(light);});
      const values=lights.map(light=>light.intensity),loop=r.getAnimationLoop(),target=new T.RenderTarget(480,320,{type:T.HalfFloatType}),compiling=a.asyncCompile.diagnostics().enabled;
      r.setAnimationLoop(null);a.asyncCompile.setEnabled(false);
      const draw=async enabled=>{
        lights.forEach((light,i)=>light.intensity=enabled?values[i]:0);scene.updateMatrixWorld(true);
        r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);
        const pixels=await r.readRenderTargetPixelsAsync(target,0,0,target.width,target.height);
        return Float32Array.from(pixels,value=>pixels instanceof Uint16Array?T.DataUtils.fromHalfFloat(value):value);
      };
      try{
        const off=await draw(false),on=await draw(true);let positivePixels=0,maxDelta=0,total=0;
        for(let i=0;i<on.length;i+=4){const delta=(on[i]-off[i])*.2126+(on[i+1]-off[i+1])*.7152+(on[i+2]-off[i+2])*.0722;
          if(delta>.00001)positivePixels++;maxDelta=Math.max(maxDelta,delta);total+=Math.max(0,delta);}
        return{lightCount:lights.length,positivePixels,maxDelta,total,finite:on.every(Number.isFinite)&&off.every(Number.isFinite)};
      }finally{lights.forEach((light,i)=>light.intensity=values[i]);r.setRenderTarget(null);target.dispose();a.asyncCompile.setEnabled(compiling);r.setAnimationLoop(loop);}
    });
    assert.equal(result.headlights.lightCount,2);assert.equal(result.headlights.finite,true);
    assert.ok(result.headlights.positivePixels>100&&result.headlights.maxDelta>.001&&result.headlights.total>.1,'Physical headlights must visibly illuminate the rendered scene');
    check('switching the actual two headlights changes finite rendered road pixels');
    await page.locator('#hide-ui').click();
    await page.locator('#quality').selectOption('low');await frames(4);
    assert.equal((await page.evaluate(()=>window.__nightDrive.diagnostics())).atmosphere.reflectionActive,false);
    await page.locator('#quality').selectOption('balanced');await frames(8);
    assert.equal((await page.evaluate(()=>window.__nightDrive.diagnostics())).atmosphere.reflectionActive,true);
    check('Low and Balanced retain their existing reflection budget controls');
  }
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  check('no browser errors or failed asset requests');
}catch(error){result.error=error.stack;await page.screenshot({path:`evidence/road-readability-${captureTag}-failure.png`}).catch(()=>{});throw error;}
finally{
  await fs.writeFile(`evidence/road-readability-${captureTag}.json`,JSON.stringify(result,null,2));await browser.close();
  console.log(JSON.stringify({phase,nsane,checks:result.checks,distantRoad:result.distantRoad,headlights:result.headlights,rain:result.rain,errors:result.errors,failedRequests:result.failedRequests,error:result.error},null,2));
}
