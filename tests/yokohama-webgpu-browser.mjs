// The main XR game selects WebGL2. Exercise the same waterfront materials
// through Three's WebGPU backend separately, with a loopback Vite server.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
const server=await createServer({configFile:false,logLevel:'error',cacheDir:'.runtime/vite-waterfront',
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['three/webgpu','three/tsl','three/addons/utils/BufferGeometryUtils.js']}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath,headless:true,chromiumSandbox:true,
    ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
  const page=await browser.newPage({viewport:{width:768,height:432}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{
    if(msg.type()==='error'||/validation error|invalid shader|failed to create render pipeline/i.test(msg.text()))errors.push(msg.text().slice(0,750));
  });
  // Use a blank local page with no drive startup or extra renderers.
  await page.goto(new URL('tests/yokohama-webgpu.html',server.resolvedUrls.local[0]).href);
  await page.waitForFunction(()=>!!window.waterfrontProbe);
  const result=await page.evaluate(async()=>{
    const {THREE,createYokohama}=window.waterfrontProbe;
    const renderer=new THREE.WebGPURenderer();
    await renderer.init();
    renderer.info.autoReset=false;
    if(!renderer.backend.isWebGPUBackend)throw Error('No WebGPU adapter available');
    const issues=[],device=renderer.backend.device;
    device.addEventListener('uncapturederror',e=>issues.push(e.error.message));
    device.pushErrorScope('validation');
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(68,16/9,.1,2000);
    camera.position.y=1.1;scene.add(camera,new THREE.AmbientLight(0xaabece,.65));
    const road=await createYokohama({scene,startAt:'international-bridge'});
    const target=new THREE.RenderTarget(768,432,{type:THREE.UnsignedByteType});
    renderer.setRenderTarget(target);
    const samples=[];
    for(const [at,low] of [[road.spawn,false],[road.layout.samples.find(p=>p.distance>1290),true]]){
      road.setQuality(low);
      road.update({...at,lights:1,roadHeight:at.y??at.roadHeight,roadSegment:at.segmentId},.3);
      camera.rotation.y=low?-.7:0;
      renderer.info.reset();
      renderer.render(scene,camera);
      const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,768,432);
      samples.push({low,lit:pixels.reduce((n,v,i)=>n+Number(i%4!==3&&v>40),0),calls:renderer.info.render.drawCalls});
    }
    await device.queue.onSubmittedWorkDone();
    const error=await device.popErrorScope();if(error)issues.push(error.message);
    const {plateau}=road.diagnostics();
    renderer.setRenderTarget(null);target.dispose();renderer.dispose();
    return {samples,issues,plateau};
  });
  console.log('WebGPU waterfront',result);
  assert.deepEqual(errors,[]);assert.deepEqual(result.issues,[]);
  assert.ok(result.plateau.buildings>400&&result.samples.every(s=>s.lit>1000&&s.calls>20));
}finally{
  await browser?.close();
  await server.close();
}
