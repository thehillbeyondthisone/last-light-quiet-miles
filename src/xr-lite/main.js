import * as THREE from 'three/webgpu';
import {createState, action, tick, clamp} from '../z31/state.js';
import {createJourneyGuide} from '../z31/journeyGuide.js';
import {createXR} from '../z31/xr.js';
import {createAsyncPipelineCompile} from '../z31/asyncPipelines.js';
import {createLiteWorld} from './world.js';
import {createLiteCockpit} from './cockpit.js';
import './style.css';

const $=selector=>document.querySelector(selector);
let toastTimer;
function notify(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3000);}

async function boot(){
  const params=new URLSearchParams(location.search);
  // The emulator and its framebuffer adapter are eliminated from the published build.
  let presentEmulator=null;
  if(import.meta.env.DEV&&params.get('xrtest')==='1'){
    const {XRDevice,metaQuest3}=await import('iwer');
    const device=new XRDevice(metaQuest3,{stereoEnabled:true});device.installRuntime({forceInstall:true});window.__xrDevice=device;
    const {installEmulatorFramebufferAdapter}=await import('../z31/emulatorFramebuffer.js');presentEmulator=installEmulatorFramebufferAdapter();
  }
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x091722);scene.fog=new THREE.Fog(0x112b39,65,240);
  // Keep Three's node renderer and the project's verified XR WebGL compatibility backend.
  const renderer=new THREE.WebGPURenderer({forceWebGL:true,antialias:false,alpha:false,stencil:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.setSize(innerWidth,innerHeight);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.45;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.shadowMap.enabled=false;
  $('#app').append(renderer.domElement);renderer.domElement.setAttribute('aria-label','Lightweight Z31 cockpit overlooking Midnight Coast');
  await renderer.init();renderer.info.autoReset=false;renderer.backend.trackTimestamp=false;
  // r185 XR framebuffer ordering and null foveation guards, as used by the full game.
  const backend=renderer.backend,stateCache=backend.state,drawBuffers=stateCache.drawBuffers.bind(stateCache);
  stateCache.drawBuffers=(context,framebuffer)=>{if(context.renderTarget?.isXRRenderTarget&&framebuffer)stateCache.bindFramebuffer(renderer.getContext().FRAMEBUFFER,framebuffer);drawBuffers(context,framebuffer);};
  const foveate=renderer.xr.foveateBoundTexture.bind(renderer.xr);renderer.xr.foveateBoundTexture=target=>{if(target)foveate(target);};
  const asyncCompile=createAsyncPipelineCompile(renderer);
  scene.add(new THREE.HemisphereLight(0xb3d5df,0x29322d,2.3));
  const light=new THREE.DirectionalLight(0xe3c9a6,1.4);light.position.set(-4,8,3);scene.add(light);
  const seat=new THREE.Vector3(-.36,1.15,.36),rig=new THREE.Group();scene.add(rig);
  const camera=new THREE.PerspectiveCamera(69,innerWidth/innerHeight,.035,360);rig.add(camera);camera.position.copy(seat);camera.rotation.set(-.10,0,0,'YXZ');
  const state=createState();Object.assign(state,{targetSpeed:55,rain:false,climateAuto:true,fan:1,fog:0});
  const targets=[],cockpit=createLiteCockpit(scene,targets),road=createLiteWorld(scene);
  let route=['highway','city','mixed'].includes(params.get('route'))?params.get('route'):'highway';$('#route').value=route;
  let cruiseGuide=createJourneyGuide({map:road.driveMap,getPreference:()=>route});
  let profiling=null,benchmark=null;
  const keys=new Set();
  function activate(id){
    profiling?.event('control',{id});
    if(benchmark&&id==='park'){profiling?.event('benchmarkStopped',{reason:'park'});benchmark=null;}
    if(id==='recenter'){xr.recenter();return;}
    if(id==='start'){
      if(!state.ignition)action(state,'ignition');
      // Steering takeover keeps the speed switch on but disarms the guide.
      // Start drive is an explicit request to engage it again.
      action(state,'cruiseCancel');
      cruiseGuide.update(state,0);
      action(state,'cruise');
      notify('Cruise engaged — manual controls take over');return;
    }
    const refused=action(state,id);
    if(refused)notify(refused);
    else if(id==='park')notify('Parked');
    else if(id==='ignition')notify(state.ignition?'Ignition on':'Ignition off');
    else if(id==='cruise')notify(state.cruise?'Cruise engaged':'Cruise off');
  }
  const xr=createXR({renderer,camera,rig,seat,targets,activate,notify,park:()=>activate('park'),wheel:cockpit.wheel,getSteer:()=>state.steer,onEvent:(type,detail)=>{if(type==='visibility')resetTime();profiling?.event(type,detail);}});
  const detailProfiles={comfort:{scale:.7,foveation:1},clear:{scale:.85,foveation:.7}};
  if(Object.hasOwn(detailProfiles,params.get('detail')))$('#detail').value=params.get('detail');
  function applyDetail(){const profile=detailProfiles[$('#detail').value];renderer.xr.setFramebufferScaleFactor(profile.scale);renderer.xr.setFoveation(profile.foveation);}
  applyDetail();
  $('#detail').addEventListener('change',applyDetail);
  $('#route').addEventListener('change',()=>{route=$('#route').value;notify('Route chosen for the next junction');});
  $('#start-drive').addEventListener('click',()=>activate('start'));$('#park').addEventListener('click',()=>activate('park'));
  $('#share').addEventListener('click',async()=>{
    const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('route',route);
    try{await navigator.clipboard.writeText(url.href);notify('Drive link copied');}catch{$('#xr-status').textContent=`Share this address: ${url.href}`;}
  });
  let lastTime=0,elapsed=0,uiAt=0,frameTimes=[],look=null;
  function resetTime(){lastTime=0;frameTimes=[];keys.clear();look=null;}
  renderer.xr.addEventListener('sessionstart',()=>{resetTime();asyncCompile.setEnabled(true);$('#detail').disabled=true;});
  renderer.xr.addEventListener('sessionend',()=>{
    resetTime();asyncCompile.setEnabled(false);$('#detail').disabled=false;renderer.setSize(innerWidth,innerHeight);
    for(let i=0;i<2;i++){const controller=renderer.xr.getController(i);controller.userData.grab=null;controller.userData.buttons=[];}
  });
  function park(){keys.clear();activate('park');lastTime=0;}
  window.addEventListener('blur',park);document.addEventListener('visibilitychange',()=>{if(document.hidden)park();});
  window.addEventListener('keydown',event=>{
    if(event.target.closest('select,input,textarea')&&event.code!=='Space')return;
    if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code))event.preventDefault();
    keys.add(event.code);if(event.repeat)return;
    const id={KeyI:'ignition',KeyC:'cruise',Space:'park',KeyR:'recenter'}[event.code];if(id)activate(id);
  });
  window.addEventListener('keyup',event=>keys.delete(event.code));
  const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown',event=>{
    if(renderer.xr.isPresenting)return;
    pointer.set(event.clientX/innerWidth*2-1,-event.clientY/innerHeight*2+1);scene.updateMatrixWorld(true);ray.setFromCamera(pointer,camera);
    const hit=ray.intersectObjects(targets,false)[0];if(hit){activate(hit.object.userData.action);return;}
    look={x:event.clientX,y:event.clientY,pitch:camera.rotation.x,yaw:camera.rotation.y};renderer.domElement.setPointerCapture(event.pointerId);
  });
  renderer.domElement.addEventListener('pointermove',event=>{if(look&&!renderer.xr.isPresenting)camera.rotation.set(clamp(look.pitch-(event.clientY-look.y)*.003,-.7,.55),clamp(look.yaw-(event.clientX-look.x)*.003,-1.6,1.6),0,'YXZ');});
  renderer.domElement.addEventListener('pointerup',()=>look=null);renderer.domElement.addEventListener('pointercancel',()=>look=null);
  window.addEventListener('resize',()=>{if(renderer.xr.isPresenting)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();park();$('#xr-status').textContent='Graphics paused. Reload this page to restart.';});
  await renderer.compileAsync(scene,camera);
  const budget={targetHz:72,framebufferScale:()=>detailProfiles[$('#detail').value].scale};
  window.__xrLite={ready:false,state,activate,renderer,xr,rig,seat,camera,targets,road,cockpit,cruiseGuide,diagnostics:()=>({edition:'XR Lite / Quest 3',backend:'WebGPURenderer / WebGL2',secureContext:isSecureContext,detail:$('#detail').value,routePreference:route,targetHz:budget.targetHz,framebufferScale:budget.framebufferScale(),foveation:renderer.xr.getFoveation(),calls:renderer.info.render.drawCalls,triangles:renderer.info.render.triangles,postPasses:0,reflectionPasses:0,externalAssets:0,frameMs:frameTimes.length?{median:[...frameTimes].sort((a,b)=>a-b)[Math.floor(frameTimes.length*.5)],samples:frameTimes.length}:null,world:road.diagnostics(),cockpit:cockpit.diagnostics(),xr:xr.diagnostics(),cruiseGuide:cruiseGuide.diagnostics()})};
  // USB profiling and motion controls exist only in the local development build.
  if(import.meta.env.DEV){
    const {createLiteProfiler}=await import('./profiling.js');
    const build=await fetch('/__quest/status').then(r=>r.ok?r.json():null).catch(()=>null);
    const settings=()=>({build:build?{revision:build.revision}:null,route,detail:$('#detail').value,targetHz:budget.targetHz,framebufferScale:budget.framebufferScale(),benchmark:benchmark?{...benchmark}:null});
    profiling=createLiteProfiler({renderer,getDiagnostics:()=>window.__xrLite.diagnostics(),getSettings:settings,enabled:params.get('profile')==='1'});
    window.__xrLite.profiling=profiling;
    function setDetail(detail){
      if(!Object.hasOwn(detailProfiles,detail))return {ok:false,reason:'Choose comfort or clear'};
      if(renderer.xr.isPresenting&&detail!==$('#detail').value)return {ok:false,needsReentry:true,reason:'Exit VR, change detail, then enter VR again'};
      $('#detail').value=detail;applyDetail();return {ok:true,...settings()};
    }
    function setRoute(value){
      if(!['highway','city','mixed'].includes(value))return {ok:false,reason:'Choose highway, city or mixed'};
      route=value;$('#route').value=value;profiling.event('route',{route});return {ok:true,...settings()};
    }
    window.__xrLite.dev={
      settings,setDetail,setRoute,
      startBenchmark({route:nextRoute='highway',detail=$('#detail').value}={}){
        const session=renderer.xr.getSession();
        if(!renderer.xr.isPresenting||session?.visibilityState!=='visible')return {ok:false,reason:'Enter VR on the Quest and keep the session visible first'};
        if(!['highway','city'].includes(nextRoute))return {ok:false,reason:'Repeatable benchmarks use highway or city'};
        const applied=setDetail(detail);if(!applied.ok)return applied;
        activate('park');setRoute(nextRoute);
        Object.assign(state,createState(),{targetSpeed:55,rain:false,climateAuto:true,fan:1,fog:0});
        road.driveMap.setHint(null);cruiseGuide=createJourneyGuide({map:road.driveMap,getPreference:()=>route});window.__xrLite.cruiseGuide=cruiseGuide;
        benchmark={route,detail,startedAt:new Date().toISOString(),speedKmh:55};
        activate('start');profiling.event('benchmarkStart',{...benchmark});return {ok:true,...settings()};
      },
      stopBenchmark(){activate('park');return {ok:true,...settings(),parked:true};},
    };
  }
  renderer.setAnimationLoop((time,frame)=>{
    const cpuStart=profiling?performance.now():0;
    renderer.info.reset();asyncCompile.poll();
    const rawDelta=lastTime?Math.max(0,time-lastTime):0,dt=Math.min(rawDelta/1000,.05);lastTime=time;elapsed+=dt;
    const controller=xr.update(frame);if(renderer.xr.isPresenting)renderer.xr.updateCamera(camera);
    const input={throttle:controller.throttle||(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0),steer:controller.steer||(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0),directSteer:controller.directSteer};
    const guidance=cruiseGuide.update(state,dt,input);
    tick(state,dt,guidance?{...input,steer:guidance.steer,cruiseSpeedLimit:guidance.speedLimit}:input,road.driveMap);
    road.update(state,dt,elapsed);cockpit.update(state,dt,elapsed);renderer.render(scene,camera);
    if(renderer.xr.isPresenting)presentEmulator?.();
    if(rawDelta>0){frameTimes.push(rawDelta);if(frameTimes.length>144)frameTimes.shift();}
    if(elapsed-uiAt>.3){uiAt=elapsed;$('#drive-status').textContent=`${state.gear==='P'?'Parked':`${Math.round(Math.abs(state.speed))} km/h${state.cruise?' · Cruise':''}`} · ${state.roadZone||'East Port'}`;$('#perf').textContent=`${renderer.info.render.drawCalls} draws · ${Math.round(renderer.info.render.triangles/1000)}k tris`;}
    if(profiling){const session=renderer.xr.getSession();profiling.frame({time,intervalMs:rawDelta,cpuMs:performance.now()-cpuStart,presenting:renderer.xr.isPresenting,visible:!document.hidden&&(!session||session.visibilityState==='visible'),sessionFrameRate:session?.frameRate??null});}
  });
  $('#start-drive').disabled=false;$('#park').disabled=false;$('#enter-vr').disabled=false;
  const supported=await xr.check();
  $('#xr-status').textContent=!isSecureContext?'VR needs HTTPS. Open the shared HTTPS link in Quest Browser.':supported?'Ready. Sit facing forward, then enter VR. Entry starts parked.':'For VR, open this link in Quest Browser. You can try the drive here on desktop.';
  if(!supported)$('#enter-vr').textContent='Check VR';
  window.__xrLite.ready=true;
}

boot().catch(error=>{
  console.error('XR Lite startup',error);$('#xr-status').textContent=`The drive could not start: ${error.message}. Reload in an updated Quest Browser.`;$('#enter-vr').textContent='Unable to start';
});
