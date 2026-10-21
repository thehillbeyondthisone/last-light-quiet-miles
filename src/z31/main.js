import * as THREE from 'three/webgpu';
import {createRenderer} from '../bootstrap/createRenderer.js';
import {applyDevicePerformanceDefaults} from '../platform/performanceProfile.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {createState,action,tick,clamp,WHEEL_LOCK,reception} from './state.js';
import {createTraffic} from './traffic.js';
import {createDebugMenu} from './debugMenu.js';
import {createVibeDrive} from './vibeDrive.js';
import {createVibeControls} from './vibeControls.js';
import {createNeonCabin} from './neonCabin.js';
import {createRearView} from './rearView.js';
import {createXR} from './xr.js';
import {createCockpit} from './cockpit.js';
import {createRoad} from './road.js';
import {createUpstreamCity} from './upstreamCity.js';
import {createTapeAudio} from './audio.js';
import {createAtmosphere} from './createAtmosphere.js';
import {createAsyncPipelineCompile} from './asyncPipelines.js';
import {createSessionLog} from './sessionLog.js';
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
// Built before the atmosphere so its glows/beams join the rain height-pass hide list.
const traffic=road.driveMap?createTraffic({scene,driveMap:road.driveMap,audio:{otherHorn:(...a)=>audio?.otherHorn(...a)},notify,enabled:params.get('traffic')==='1'}):null;
// Drive model collision: the drivable-area map, plus the other cars.
const world=road.driveMap?{footprintFree:(x,z,h)=>road.driveMap.footprintFree(x,z,h)&&(!traffic||traffic.clear(x,z,h))}:null;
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
let toastTimer,lastTime=0,elapsed=0,lastBumpAt=-1,statsTime=0,frameTimes=[],fps=0,lookDrag=null,bodyFrame=0;const bodyShake=new THREE.Vector3();
function notify(message){const el=document.querySelector('#toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),2600);}
const audio=createTapeAudio(notify,{initialTape:{url:'/local-tape.mp3',name:'NSANE (REDUX)'}});
const vibeDrive=createVibeDrive(),neonCabin=!minimal?createNeonCabin({scene,road,cockpit}):null;
const vibeControls=createVibeControls({cockpit,targets,activate,state});
const baseBloomStrength=pipeline?.bloomPass.strength.value??2.5;
// ?log=1: record headset sessions for tests/quest-session-report.mjs (QUEST3_SESSION.md).
const sessionLog=params.get('log')==='1'?createSessionLog({renderer,camera,state,traffic,audio,asyncCompile,diagnostics:()=>window.__nightDrive.diagnostics()}):null;
const debugMenu=createDebugMenu({traffic,onOpenChange:()=>keys.clear(),onTrafficChange:enabled=>{sessionLog?.event('traffic',{enabled});notify(`Traffic ${enabled?'on':'off'}`);}});
const onOff=v=>v?'on':'off',signed=v=>(v>0?'+':'')+v;
// Toast for each control, read after the action has changed the state.
const messages={ignition:s=>s.ignition?'Ignition on':'Ignition off',lights:s=>['Lights off','Low beam','High beam'][s.lights],wipers:s=>['Wipers off','Wipers slow','Wipers fast'][s.wipers],
  tape:s=>s.tape?`Tape playing · ${s.tapeName||'cassette'}`:'Tape paused',park:()=>'Parked',cruise:s=>s.cruise?`Cruise ${s.targetSpeed} km/h`:'Cruise off',cruiseSet:s=>`Cruise set ${s.targetSpeed} km/h`,cruiseCancel:()=>'Cruise cancelled',
  gearR:()=>'Reverse',gearN:()=>'Neutral',gearD:()=>'Drive',gear2:()=>'Second (holds below 60 km/h)',gear1:()=>'First (holds below 30 km/h)',
  band:s=>`${s.band} radio`,seek:s=>`${s.band} ${s[s.band]} · ${reception(s).station?.name||'no station'}`,tuneUp:s=>`${s.band} ${s[s.band]}`,tuneDown:s=>`${s.band} ${s[s.band]}`,
  tapeFF:()=>'Fast forward',tapeRew:()=>'Rewind',tapeAps:()=>'Back to the start of the program',tapeStop:s=>s.tapeEvent==='tapeEject'?'Eject — other cassette loaded':'Tape stopped',swapTape:()=>'Cassettes swapped',repeat:s=>`Repeat ${onOff(s.repeat)}`,
  dx:s=>s.dx?'DX: distant stations':'Local reception',dolby:s=>`Dolby B ${onOff(s.dolby)}`,metal:s=>`Metal tape EQ ${onOff(s.metal)}`,defeat:s=>s.defeat?'Tone defeat: flat':'Tone controls active',
  bassUp:s=>`Bass ${signed(s.bass)}`,bassDown:s=>`Bass ${signed(s.bass)}`,trebleUp:s=>`Treble ${signed(s.treble)}`,trebleDown:s=>`Treble ${signed(s.treble)}`,balL:s=>`Balance ${signed(s.balance)}`,balR:s=>`Balance ${signed(s.balance)}`,fadeF:s=>`Fader ${signed(s.fader)}`,fadeR:s=>`Fader ${signed(s.fader)}`,
  bodysonic:s=>`Bodysonic ${onOff(s.bodysonic)}`,bodyUp:s=>`Bodysonic ${Math.round(s.bodyLevel*100)}%`,bodyDown:s=>`Bodysonic ${Math.round(s.bodyLevel*100)}%`,
  fan:s=>['Fan off','Fan low','Fan mid','Fan high'][s.fan],fanOff:()=>'Climate off',fanLo:()=>'Fan low',fanHi:()=>'Fan high',climateAuto:s=>`Auto climate ${onOff(s.climateAuto)}`,recirc:s=>s.recirc?'Recirculate':'Fresh air',defrost:s=>`Demist ${onOff(s.defrost)}`,tempUp:s=>`Set ${s.setTemp}°F`,tempDown:s=>`Set ${s.setTemp}°F`,
  ventL:s=>`Left vent ${s.ventL?'open':'closed'}`,ventC:s=>`Centre vents ${s.ventC?'open':'closed'}`,ventR:s=>`Right vent ${s.ventR?'open':'closed'}`,
  clockMode:s=>s.clockMode?'Clock: drive time':'Clock: time',clockReset:s=>s.clockMode?'Drive time reset':`${s.clock24?'24':'12'}-hour clock`,trip:s=>`Trip ${s.tripMode} reset`,tripMode:s=>`Trip ${s.tripMode}`,dimmer:s=>s.dimmer<1?'Dash dimmed':'Dash bright',
  doorL:s=>`Driver door ${s.doorL?'open':'closed'}`,doorR:s=>`Passenger door ${s.doorR?'open':'closed'}`,locked:s=>s.locked?'Doors locked':'Doors unlocked',beltL:s=>s.beltL?'Belt fastened':'Belt released',beltR:s=>s.beltR?'Passenger belt fastened':'Passenger belt released',
  window:s=>`Passenger window ${s.window?'down':'up'}`,windowDriver:s=>`Driver window ${s.windowDriver?'down':'up'}`,visorL:s=>`Visor ${s.visorL?'down':'up'}`,visorR:s=>`Visor ${s.visorR?'down':'up'}`,
  ttopL:s=>s.ttopL?'Left T-top fitted':'Left T-top off — rain comes in',ttopR:s=>s.ttopR?'Right T-top fitted':'Right T-top off — rain comes in',glovebox:s=>`Glove box ${s.glovebox?'open':'closed'}`,mirrorDim:s=>`Mirror ${s.mirrorDim?'night':'day'}`,mapLight:s=>`Map lamp ${onOff(s.mapLight)}`,hazards:s=>`Hazards ${onOff(s.hazards)}`,rain:s=>`Rain ${onOff(s.rain)}`,muted:s=>s.muted?'Muted':'Sound on'};
function activate(id){
  if(id==='recenter'){xr.recenter();return;}
  sessionLog?.event('control',{id});
  if(id==='beatVisuals'||id==='tempoCruise'||id==='neonCabin'){
    if(id==='beatVisuals')vibeDrive.setBeatVisuals(!vibeDrive.diagnostics().beatVisuals);
    if(id==='tempoCruise')vibeDrive.setTempoCruise(!vibeDrive.diagnostics().tempoCruise,state);
    if(id==='neonCabin'){state.neonCabin=!state.neonCabin;neonCabin?.setEnabled(state.neonCabin);}
    state.beatVisuals=vibeDrive.diagnostics().beatVisuals;state.tempoCruise=vibeDrive.diagnostics().tempoCruise;
    if(state.beatVisuals||state.tempoCruise)audio.prepareVibe().catch(()=>notify('Song analysis unavailable — try another local tape'));
    audio.start(state).catch(()=>{});
    vibeControls.update(audio.vibeFrame(state),vibeDrive.diagnostics(),elapsed,true);
    notify(id==='neonCabin'?`Passing cabin neon ${state.neonCabin?'on':'off'}`:id==='beatVisuals'?`Beat visuals ${state.beatVisuals?'on':'off'}`:state.tempoCruise?'Tempo cruise armed — play tape and engage Cruise':'Tempo cruise off');return;
  }
  if(id==='horn'){state.hornAt=elapsed;audio?.horn?.();traffic?.horn(state);notify('Horn');return;}
  const refused=action(state,id);
  if(!refused)vibeDrive.manualControl(id,state);
  // Any switch is a user gesture: start (or resume) audio inside it.
  audio.start(state).catch(()=>{if(['ignition','tape','band','seek'].includes(id))notify('Audio needs a browser gesture');});
  audio.update(state);audio.beep();notify(refused||messages[id]?.(state)||id.replace(/([A-Z])/g,' $1'));syncUI();
}
const xr=createXR({renderer,camera,rig,seat,targets,activate,notify,park:()=>activate('park'),wheel:cockpit.wheel||null,getSteer:()=>state.steer,onEvent:(type,detail)=>sessionLog?.event(type,detail),onPulse:i=>sessionLog?.pulse(i)});
const rearView=!minimal&&cockpit.setMirrorTexture?createRearView({renderer,scene,cockpit}):null;
function resetFrameStats(){lastTime=0;frameTimes=[];statsTime=0;}renderer.xr.addEventListener('sessionstart',resetFrameStats);renderer.xr.addEventListener('sessionend',resetFrameStats);
renderer.xr.addEventListener('sessionstart',()=>asyncCompile.setEnabled(params.get('asyncxr')!=='0'));renderer.xr.addEventListener('sessionend',()=>asyncCompile.setEnabled(false));
function syncUI(){document.querySelectorAll('[data-action]').forEach(b=>{const id=b.dataset.action;b.classList.toggle('active',!!state[id]&&id!=='volDown'&&id!=='volUp');b.setAttribute('aria-pressed',String(b.classList.contains('active')));});document.querySelector('#drive-state').textContent=state.speed<-.5?'REVERSE':state.speed>.5?(state.cruise?'CRUISE':`DRIVING · ${state.gear}`):state.parked?'PARKED':`STOPPED · ${state.gear}`;state.tapeNames=audio.tapeNames();document.querySelector('#speed').textContent=Math.round(Math.abs(state.speed));document.querySelector('#route').textContent=`EAST PORT / ${(state.travel/1000).toFixed(2)} km`;document.querySelector('#mute').textContent=state.muted?'Unmute':'Mute';document.body.classList.toggle('driving',Math.abs(state.speed)>1);}
document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>activate(b.dataset.action)));
document.querySelector('#drive').addEventListener('click',()=>{if(!state.ignition)activate('ignition');if(!state.cruise)activate('cruise');});
document.querySelector('#recenter').addEventListener('click',()=>xr.recenter());
document.querySelector('#hide-ui').addEventListener('click',()=>{document.body.classList.toggle('ui-hidden');document.querySelector('#hide-ui').textContent=document.body.classList.contains('ui-hidden')?'Show controls':'Hide controls';});
document.querySelector('#help-toggle').addEventListener('click',()=>document.querySelector('#help').hidden=false);document.querySelector('#close-help').addEventListener('click',()=>document.querySelector('#help').hidden=true);
document.querySelector('#mute').addEventListener('click',()=>activate('muted'));
document.querySelector('#eye-height').addEventListener('input',e=>{seat.y=Number(e.target.value);xr.recenter();});
document.querySelector('#quality').addEventListener('change',e=>{const low=e.target.value==='low';resetFrameStats();renderer.setPixelRatio(Math.min(devicePixelRatio,low?1:1.5));road.setQuality(low);cockpit.setQuality(low);atmosphere?.setQuality(low);rearView?.setQuality(low);traffic?.setQuality(low);neonCabin?.setQuality(low);pipeline?.perf.setBloomEnabled(!low);notify(low?'Reduced effects':'Balanced effects');});
// W/S and the arrows drive; wipers moved from W to V.
const shortcut={KeyI:'ignition',KeyL:'lights',KeyV:'wipers',KeyC:'cruise',KeyH:'hazards',KeyP:'tape',Space:'park',KeyF:'horn'};
window.addEventListener('keydown',e=>{if(debugMenu.handleKeydown(e))return;if(e.target.closest?.('input:not([type="checkbox"]),select,textarea,[contenteditable="true"],#debug-menu'))return;if(e.code==='Space'&&e.target.matches?.('input[type="checkbox"]'))return;keys.add(e.code);if(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(e.repeat)return;if(e.code==='Tab'){e.preventDefault();document.querySelector('#hide-ui').click();}else if(e.code==='KeyR')xr.recenter();else if(e.code==='Escape')document.querySelector('#help').hidden=true;else if(shortcut[e.code]){e.preventDefault();activate(shortcut[e.code]);}});
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>keys.clear());document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();activate('park');}});
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
function pointerHit(e){pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);return raycaster.intersectObjects(targets,false)[0];}
// Left-drag on the wheel rim turns the wheel; release and it self-centres.
let wheelDrag=null;const wheelCenter=new THREE.Vector3();
function screenAngle(e){cockpit.wheel.getWorldPosition(wheelCenter).project(camera);const cx=(wheelCenter.x+1)/2*innerWidth,cy=(1-wheelCenter.y)/2*innerHeight;return Math.atan2(-(e.clientY-cy),e.clientX-cx);}
function wheelHit(e){if(!cockpit.wheelGrip)return false;pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);return raycaster.intersectObject(cockpit.wheelGrip,false).length>0;}
renderer.domElement.addEventListener('pointerdown',e=>{if(e.button===2){lookDrag={x:e.clientX,y:e.clientY,yaw:camera.rotation.y,pitch:camera.rotation.x};renderer.domElement.setPointerCapture(e.pointerId);}else if(e.button===0){const hit=pointerHit(e);if(hit)activate(hit.object.userData.action);else if(wheelHit(e)){wheelDrag={angle:screenAngle(e),steer:state.steer,turn:0};renderer.domElement.setPointerCapture(e.pointerId);}}});
renderer.domElement.addEventListener('pointermove',e=>{if(wheelDrag){const a=screenAngle(e);wheelDrag.turn+=Math.atan2(Math.sin(a-wheelDrag.angle),Math.cos(a-wheelDrag.angle));wheelDrag.angle=a;}else if(lookDrag&&!renderer.xr.isPresenting){camera.rotation.set(clamp(lookDrag.pitch-(e.clientY-lookDrag.y)*.003,-.7,.5),clamp(lookDrag.yaw-(e.clientX-lookDrag.x)*.003,-1.5,1.5),0,'YXZ');}else if(!renderer.xr.isPresenting){renderer.domElement.style.cursor=pointerHit(e)?'pointer':wheelHit(e)?'grab':'default';}});
renderer.domElement.addEventListener('pointerup',()=>{lookDrag=null;wheelDrag=null;});renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());renderer.domElement.addEventListener('wheel',e=>{if(!renderer.xr.isPresenting){camera.fov=clamp(camera.fov+e.deltaY*.018,48,86);camera.updateProjectionMatrix();}},{passive:true});
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();activate('park');notify('Graphics context lost — reload the page');});
renderer.setAnimationLoop((time,frame)=>{
  const loopStart=performance.now();renderer.info.reset();asyncCompile.poll();
  const frameTime=Number.isFinite(time)?time:performance.now();
  const rawDelta=lastTime?Math.max(0,frameTime-lastTime):0,dt=Math.min(rawDelta/1000,.05);lastTime=frameTime;elapsed+=dt;
  const xrInput=xr.update(frame);if(renderer.xr.isPresenting)renderer.xr.updateCamera(camera);
  const keyThrottle=(keys.has('ArrowUp')||keys.has('KeyW')?1:0)-(keys.has('ArrowDown')||keys.has('KeyS')?1:0),keySteer=(keys.has('ArrowRight')||keys.has('KeyD')?1:0)-(keys.has('ArrowLeft')||keys.has('KeyA')?1:0);
  const input=window.__nightDrive?.inputOverride?.()||{throttle:xrInput.throttle||keyThrottle,steer:xrInput.steer||keySteer,directSteer:xrInput.directSteer};
  if(wheelDrag&&!renderer.xr.isPresenting){input.steer=clamp(wheelDrag.steer-wheelDrag.turn/WHEEL_LOCK,-1,1);input.directSteer=true;}
  const musicFrame=audio.vibeFrame(state),tempoWasOn=state.tempoCruise;
  vibeDrive.update(state,dt,input,musicFrame);tick(state,dt,input,world);vibeDrive.afterTick(state);
  const vibe=vibeDrive.diagnostics();state.beatVisuals=vibe.beatVisuals;state.tempoCruise=vibe.tempoCruise;
  if(tempoWasOn&&!state.tempoCruise){sessionLog?.event('tempoCruiseCancelled',{reason:vibe.status});if(vibe.status==='pedal-override')notify('Pedal override — tempo cruise cancelled');}
  road.update(state,dt,elapsed);traffic?.update(state,dt);neonCabin?.update(state,dt,musicFrame,vibe.beatVisuals);vibeControls.update(musicFrame,vibe,elapsed);
  if(pipeline)pipeline.bloomPass.strength.value=baseBloomStrength*(1+(vibe.beatVisuals&&musicFrame.playing?musicFrame.beat*.12:0));
  if(state.bumped&&elapsed-lastBumpAt>.5){lastBumpAt=elapsed;xr.pulse(.7,70);sessionLog?.event('bump',{speed:+state.speed.toFixed(1)});}cockpit.update(state,dt,elapsed);audio?.update?.(state);atmosphere?.update(state,dt);rearView?.update();
  // Bodysonic: the music's low end drives the controllers' haptics (VR) or a faint seat buzz.
  camera.position.sub(bodyShake);bodyShake.set(0,0,0);
  if(state.bodysonic){const energy=audio.lowEnergy()*state.bodyLevel;if(renderer.xr.isPresenting){if(energy>.04&&(bodyFrame++&1)===0)xr.pulse(Math.min(1,energy*1.4),30);}else bodyShake.set((Math.random()-.5)*energy*.003,(Math.random()-.5)*energy*.004,0);camera.position.add(bodyShake);}
  if(pipeline){if(renderer.xr.isPresenting)renderer.xr.updateCamera(camera);pipeline.syncCameras(camera);pipeline.post.render();}else renderer.render(scene,camera);
  if(renderer.xr.isPresenting)presentEmulator?.();
  sessionLog?.frame(rawDelta,performance.now()-loopStart,xrInput.hands);
  if(rawDelta>0){frameTimes.push(rawDelta);if(frameTimes.length>240)frameTimes.shift();}statsTime+=dt;if(statsTime>.4){fps=Math.round(1000/(frameTimes.reduce((a,b)=>a+b,0)/frameTimes.length));document.querySelector('#perf').textContent=`${fps} fps · ${renderer.info.render.drawCalls} calls${sessionLog?' · LOG':''}`;statsTime=0;syncUI();}
});
const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
window.__nightDrive={asyncCompile,atmosphere,pipeline,road,cockpit,state,activate,seat,rig,camera,targets,renderer,xr,traffic,rearView,audio,sessionLog,ready:true,project:(id)=>{scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);const target=targets.find(t=>t.userData.action===id);if(!target)return null;const p=target.getWorldPosition(new THREE.Vector3()).project(camera);return{x:(p.x+1)/2*innerWidth,y:(1-p.y)/2*innerHeight,z:p.z};},diagnostics:()=>({backend:renderer.backend.isWebGLBackend?'WebGL2 / upstream WebGPURenderer':'WebGPU',revision:THREE.REVISION,upstreamCommit:'8cc20593b2270e2ce832e7b7b44356705daddec4',atmosphere:atmosphere?.diagnostics()||null,world:road.diagnostics?.()||null,post:{active:!!pipeline,upstreamBloom:!!pipeline,grade: pipeline?pipeline.look.getCurrentPresetId():null},glRenderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),secureContext:isSecureContext,webGPU:!!navigator.gpu,xr:xr.diagnostics(),asyncCompile:asyncCompile.diagnostics(),calls:renderer.info.render.drawCalls,triangles:renderer.info.render.triangles,fps,frameMs:frameTimes.length?{median:[...frameTimes].sort((a,b)=>a-b)[Math.floor(frameTimes.length*.5)],p95:[...frameTimes].sort((a,b)=>a-b)[Math.floor(frameTimes.length*.95)],sampleCount:frameTimes.length,windowFrames:240}:null,seat:seat.toArray(),audio:audio.diagnostics(),traffic:traffic?.diagnostics()||null,rearView:rearView?.diagnostics()||null,loopMeters:road.loopLength,state:{...state}})};
Object.assign(window.__nightDrive,{vibeDrive,neonCabin,vibeControls});
const originalDiagnostics=window.__nightDrive.diagnostics;
window.__nightDrive.diagnostics=()=>({...originalDiagnostics(),vibe:vibeDrive.diagnostics(),cabinNeon:neonCabin?.diagnostics()||null});
syncUI();
