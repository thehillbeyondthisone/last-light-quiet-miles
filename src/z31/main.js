import * as THREE from 'three/webgpu';
import {createRenderer} from '../bootstrap/createRenderer.js';
import {applyDevicePerformanceDefaults} from '../platform/performanceProfile.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {createState,action,tick,clamp} from './state.js';
import {createXR} from './xr.js';
import {createCockpit} from './cockpit.js';
import {createRoad} from './road.js';
import {createUpstreamCity} from './upstreamCity.js';
import {createTapeAudio} from './audio.js';
import {createAtmosphere} from './createAtmosphere.js';
import {createAsyncPipelineCompile} from './asyncPipelines.js';
import {createPostProcessing} from '../post/postprocessing.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {FEATURES} from '../world/features.js';
import './style.css';
const params=new URLSearchParams(location.search);
const minimal=params.get('pipeline')==='1';
if(params.has('debug'))window.THREE=THREE;// test scripts (e.g. tests/drive-map.mjs) build cameras/targets
let presentEmulator=null;
if(params.get('xrtest')==='1'){
  const {XRDevice,metaQuest3}=await import('iwer');const device=new XRDevice(metaQuest3,{stereoEnabled:true});device.installRuntime({forceInstall:true});window.__xrDevice=device;
  const {installEmulatorFramebufferAdapter}=await import('./emulatorFramebuffer.js');presentEmulator=installEmulatorFramebufferAdapter();
}
const scene=new THREE.Scene();scene.background=new THREE.Color(0x07101e);scene.fog=new THREE.Fog(0x0d1930,22,225);
applyDevicePerformanceDefaults();
const {renderer}=await createRenderer({forceWebGL:true,antialias:true});
renderer.shadowMap.enabled=false;renderer.domElement.style.opacity='1';renderer.domElement.style.zIndex='0';renderer.info.autoReset=false;
// r185 configures XR draw buffers before binding an existing external framebuffer.
// Bind that framebuffer first; observed during the bloom pipeline's XR entry.
const backendState=renderer.backend.state,drawBuffers=backendState.drawBuffers.bind(backendState);
backendState.drawBuffers=(context,framebuffer)=>{if(context.renderTarget?.isXRRenderTarget&&framebuffer)backendState.bindFramebuffer(renderer.getContext().FRAMEBUFFER,framebuffer);drawBuffers(context,framebuffer);};
// r185 calls this before creating its first output target; null has no texture.
const foveate=renderer.xr.foveateBoundTexture.bind(renderer.xr);renderer.xr.foveateBoundTexture=target=>{if(target)foveate(target);};
// Stereo shader variants link in parallel while presenting instead of freezing XR entry.
const asyncCompile=createAsyncPipelineCompile(renderer);
renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;
document.querySelector('#app').append(renderer.domElement);renderer.domElement.setAttribute('aria-label','Seated Z31 cockpit and night road');
if(!minimal){const pmrem=new THREE.PMREMGenerator(renderer),env=new RoomEnvironment();scene.environment=pmrem.fromScene(env,.04).texture;scene.environmentIntensity=.22;env.dispose();pmrem.dispose();}
scene.add(new THREE.HemisphereLight(0x8baed5,0x17131d,1.1));const cabinLight=new THREE.PointLight(0xb0ffd0,.5,2,2);cabinLight.position.set(-.3,1.13,-.22);scene.add(cabinLight);
const seat=new THREE.Vector3(-.36,1.15,.36),rig=new THREE.Group();scene.add(rig);
const camera=new THREE.PerspectiveCamera(69,innerWidth/innerHeight,.025,500);rig.add(camera);camera.position.copy(seat);camera.rotation.set(-.10,0,0,'YXZ');
const state=createState(),targets=[],cockpit=minimal?{update(){},setQuality(){}}:createCockpit(scene,targets),road=minimal?{update(){},setQuality(){},loopLength:384}:params.get('scene')==='procedural'?createRoad(scene):await createUpstreamCity({scene,renderer,camera}),keys=new Set();
if(minimal){const box=new THREE.Mesh(new THREE.BoxGeometry(.25,.25,.25),new THREE.MeshStandardMaterial({color:0x60bea0}));box.position.set(-.36,1,-1);scene.add(box);}
const atmosphere=!minimal&&FEATURES.rain?await createAtmosphere({scene,renderer,camera,road}):null;
let pipeline=null;
if(!minimal&&road.isUpstreamCity&&params.get('post')!=='0'){
  performanceProfile.bloom=true;performanceProfile.bloomResolutionScale=.35;
  pipeline=createPostProcessing(renderer,scene,camera,{rain:atmosphere?.rain});
  rig.add(pipeline.sceneCamera,pipeline.aoCamera);
  pipeline.applyLookPreset('neonNoir');
  pipeline.look.uniforms.chromaticStrength.value=0;pipeline.look.uniforms.vignetteIntensity.value=.15;pipeline.look.uniforms.grainIntensity.value=0;
  // PassNode asks XRManager to update its ArrayCamera; preserve the seated rig
  // parent by resolving that request through the application camera.
  const updateCamera=renderer.xr.updateCamera.bind(renderer.xr);
  renderer.xr.updateCamera=source=>updateCamera(source===renderer.xr.getCamera()?camera:source);
}
let toastTimer,lastTime=0,elapsed=0,lastBumpAt=-1,statsTime=0,frameTimes=[],fps=0,lookDrag=null;
function notify(message){const el=document.querySelector('#toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),2600);}
const audio=createTapeAudio(notify,{initialTape:{url:'/local-tape.mp3',name:'NSANE (REDUX)'}});
function activate(id){
  if(id==='recenter'){xr.recenter();return;}
  if(id==='horn'){state.hornAt=elapsed;audio?.horn?.();notify('Horn');return;}
  action(state,id);if(['ignition','tape'].includes(id))audio.start(state).catch(()=>notify('Audio needs a browser gesture'));else audio.update(state);audio.beep();if(id==='cruise'&&!state.ignition)notify('Turn the ignition on first');else notify(({ignition:state.ignition?'Ignition on':'Ignition off',lights:['Lights off','Low beam','High beam'][state.lights],wipers:['Wipers off','Wipers slow','Wipers fast'][state.wipers],tape:state.tape?'Tape playing':'Tape paused',park:'Parked'})[id]||id.replace(/([A-Z])/g,' $1'));syncUI();
}
const xr=createXR({renderer,camera,rig,seat,targets,activate,notify,park:()=>activate('park')});
function resetFrameStats(){lastTime=0;frameTimes=[];statsTime=0;}renderer.xr.addEventListener('sessionstart',resetFrameStats);renderer.xr.addEventListener('sessionend',resetFrameStats);
renderer.xr.addEventListener('sessionstart',()=>asyncCompile.setEnabled(params.get('asyncxr')!=='0'));renderer.xr.addEventListener('sessionend',()=>asyncCompile.setEnabled(false));
function syncUI(){document.querySelectorAll('[data-action]').forEach(b=>{const id=b.dataset.action;b.classList.toggle('active',!!state[id]&&id!=='volDown'&&id!=='volUp');b.setAttribute('aria-pressed',String(b.classList.contains('active')));});document.querySelector('#drive-state').textContent=state.speed<-.5?'REVERSE':state.speed>.5?(state.cruise?'CRUISE':'DRIVING'):'PARKED';document.querySelector('#speed').textContent=Math.round(Math.abs(state.speed));document.querySelector('#route').textContent=`EAST PORT / ${(state.travel/1000).toFixed(2)} km`;document.querySelector('#mute').textContent=state.muted?'Unmute':'Mute';document.body.classList.toggle('driving',Math.abs(state.speed)>1);}
document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>activate(b.dataset.action)));
document.querySelector('#drive').addEventListener('click',()=>{if(!state.ignition)activate('ignition');if(!state.cruise)activate('cruise');});
document.querySelector('#recenter').addEventListener('click',()=>xr.recenter());
document.querySelector('#hide-ui').addEventListener('click',()=>{document.body.classList.toggle('ui-hidden');document.querySelector('#hide-ui').textContent=document.body.classList.contains('ui-hidden')?'Show controls':'Hide controls';});
document.querySelector('#help-toggle').addEventListener('click',()=>document.querySelector('#help').hidden=false);document.querySelector('#close-help').addEventListener('click',()=>document.querySelector('#help').hidden=true);
document.querySelector('#mute').addEventListener('click',()=>activate('muted'));
document.querySelector('#eye-height').addEventListener('input',e=>{seat.y=Number(e.target.value);xr.recenter();});
document.querySelector('#quality').addEventListener('change',e=>{const low=e.target.value==='low';resetFrameStats();renderer.setPixelRatio(Math.min(devicePixelRatio,low?1:1.5));road.setQuality(low);cockpit.setQuality(low);atmosphere?.setQuality(low);pipeline?.perf.setBloomEnabled(!low);notify(low?'Reduced effects':'Balanced effects');});
const shortcut={KeyI:'ignition',KeyL:'lights',KeyW:'wipers',KeyC:'cruise',KeyH:'hazards',KeyP:'tape',Space:'park',KeyF:'horn'};
window.addEventListener('keydown',e=>{if(e.target.matches('input,select'))return;keys.add(e.code);if(e.repeat)return;if(e.code==='Tab'){e.preventDefault();document.querySelector('#hide-ui').click();}else if(e.code==='KeyR')xr.recenter();else if(e.code==='Escape')document.querySelector('#help').hidden=true;else if(shortcut[e.code]){e.preventDefault();activate(shortcut[e.code]);}});
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>keys.clear());document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();activate('park');}});
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
function pointerHit(e){pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);return raycaster.intersectObjects(targets,false)[0];}
renderer.domElement.addEventListener('pointerdown',e=>{if(e.button===2){lookDrag={x:e.clientX,y:e.clientY,yaw:camera.rotation.y,pitch:camera.rotation.x};renderer.domElement.setPointerCapture(e.pointerId);}else if(e.button===0){const hit=pointerHit(e);if(hit)activate(hit.object.userData.action);}});
renderer.domElement.addEventListener('pointermove',e=>{if(lookDrag&&!renderer.xr.isPresenting){camera.rotation.set(clamp(lookDrag.pitch-(e.clientY-lookDrag.y)*.003,-.7,.5),clamp(lookDrag.yaw-(e.clientX-lookDrag.x)*.003,-1.5,1.5),0,'YXZ');}else if(!renderer.xr.isPresenting){renderer.domElement.style.cursor=pointerHit(e)?'pointer':'default';}});
renderer.domElement.addEventListener('pointerup',()=>lookDrag=null);renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());renderer.domElement.addEventListener('wheel',e=>{if(!renderer.xr.isPresenting){camera.fov=clamp(camera.fov+e.deltaY*.018,48,86);camera.updateProjectionMatrix();}},{passive:true});
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();activate('park');notify('Graphics context lost — reload the page');});
renderer.setAnimationLoop((time,frame)=>{
  renderer.info.reset();asyncCompile.poll();
  const frameTime=Number.isFinite(time)?time:performance.now();
  const rawDelta=lastTime?Math.max(0,frameTime-lastTime):0,dt=Math.min(rawDelta/1000,.05);lastTime=frameTime;elapsed+=dt;
  const xrInput=xr.update(frame);if(renderer.xr.isPresenting)renderer.xr.updateCamera(camera);
  const input=window.__nightDrive?.inputOverride?.()||{throttle:xrInput.throttle||((keys.has('ArrowUp')?1:0)-(keys.has('ArrowDown')||keys.has('KeyS')?1:0)),steer:xrInput.steer||((keys.has('ArrowRight')||keys.has('KeyD')?1:0)-(keys.has('ArrowLeft')||keys.has('KeyA')?1:0))};
  tick(state,dt,input,road.driveMap||null);road.update(state,dt,elapsed);
  if(state.bumped&&elapsed-lastBumpAt>.5){lastBumpAt=elapsed;xr.pulse(.7,70);}cockpit.update(state,dt,elapsed);audio?.update?.(state);atmosphere?.update(state,dt);
  if(pipeline){if(renderer.xr.isPresenting)renderer.xr.updateCamera(camera);pipeline.syncCameras(camera);pipeline.post.render();}else renderer.render(scene,camera);
  if(renderer.xr.isPresenting)presentEmulator?.();
  if(rawDelta>0){frameTimes.push(rawDelta);if(frameTimes.length>240)frameTimes.shift();}statsTime+=dt;if(statsTime>.4){fps=Math.round(1000/(frameTimes.reduce((a,b)=>a+b,0)/frameTimes.length));document.querySelector('#perf').textContent=`${fps} fps · ${renderer.info.render.drawCalls} calls`;statsTime=0;syncUI();}
});
const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
window.__nightDrive={asyncCompile,atmosphere,pipeline,road,cockpit,state,activate,seat,rig,camera,targets,renderer,xr,ready:true,project:(id)=>{scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);const target=targets.find(t=>t.userData.action===id);if(!target)return null;const p=target.getWorldPosition(new THREE.Vector3()).project(camera);return{x:(p.x+1)/2*innerWidth,y:(1-p.y)/2*innerHeight,z:p.z};},diagnostics:()=>({backend:renderer.backend.isWebGLBackend?'WebGL2 / upstream WebGPURenderer':'WebGPU',revision:THREE.REVISION,upstreamCommit:'8cc20593b2270e2ce832e7b7b44356705daddec4',atmosphere:atmosphere?.diagnostics()||null,world:road.diagnostics?.()||null,post:{active:!!pipeline,upstreamBloom:!!pipeline,grade: pipeline?pipeline.look.getCurrentPresetId():null},glRenderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),secureContext:isSecureContext,webGPU:!!navigator.gpu,xr:xr.diagnostics(),asyncCompile:asyncCompile.diagnostics(),calls:renderer.info.render.drawCalls,triangles:renderer.info.render.triangles,fps,frameMs:frameTimes.length?{median:[...frameTimes].sort((a,b)=>a-b)[Math.floor(frameTimes.length*.5)],p95:[...frameTimes].sort((a,b)=>a-b)[Math.floor(frameTimes.length*.95)],sampleCount:frameTimes.length,windowFrames:240}:null,seat:seat.toArray(),audio:audio.diagnostics(),loopMeters:road.loopLength,state:{...state}})};
syncUI();
