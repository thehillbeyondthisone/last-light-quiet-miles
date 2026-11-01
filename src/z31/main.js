import * as THREE from 'three/webgpu';
import {createRenderer} from '../bootstrap/createRenderer.js';
import {applyDevicePerformanceDefaults} from '../platform/performanceProfile.js';
import {applyQuestPerformanceDefaults} from '../platform/questProfile.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {createState,action,clamp,WHEEL_LOCK,reception,speedReading,cruiseReadout} from './state.js';
import {advanceDrive} from './driveStep.js';
import {MILKDROP_PRESETS} from './milkdropPresets.js';
import {createTraffic} from './traffic.js';
import {createCruiseGuide} from './cruiseGuide.js';
import {createDebugMenu} from './debugMenu.js';
import {createVibeDrive} from './vibeDrive.js';
import {createVibeControls} from './vibeControls.js';
import {createNeonCabin} from './neonCabin.js';
import {createEchoCity} from './echoCity.js';
import {createMilkdrop} from './milkdrop.js';
import {createSkyRibbons} from './skyRibbons.js';
import {createSkylineReactions} from './skylineReactions.js';
import {createRearView} from './rearView.js';
import {createXR} from './xr.js';
import {createCockpit} from './cockpit.js';
import {createRoad} from './road.js';
import {createUpstreamCity} from './upstreamCity.js';
import {createEastPort} from './eastPort.js';
import {createJourney} from './journey.js';
import {createJourneyGuide} from './journeyGuide.js';
import {createJourneyControls} from './journeyControls.js';
import {createTapeAudio} from './audio.js';
import {loadWinampSkin,saveSkinFile,loadSavedSkinFile} from './winampSkin.js';
import {createAtmosphere} from './createAtmosphere.js';
import {createCinematicDrive} from './cinematicDrive.js';
import {createDriveMotionBlur} from './motionBlur.js';
import {createAsyncPipelineCompile} from './asyncPipelines.js';
import {installCameraPipelineCache} from './cameraPipelineCache.js';
import {createSessionLog} from './sessionLog.js';
import {createVibeSettings} from './vibeSettings.js';
import {createMusicReactor} from './musicReactor.js';
import {createReactiveBuildings} from './reactiveBuildings.js';
import {createEndlessAlley} from './endlessAlley.js';
import {createPostProcessing} from '../post/postprocessing.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {FEATURES} from '../world/features.js';
import {startupStatus} from './startupStatus.js';
import {createSongDirector} from './songDrive.js';
import {createSongTreatment} from './songTreatment.js';
import {createLightMist} from './lightMist.js';
import {createUnfoldingCity} from './unfoldingCity.js';
import {createFrameStats} from './frameStats.js';
import {createDmtPreload} from './dmtPreload.js';
import './style.css';
const params=new URLSearchParams(location.search);
const songSession=params.get('drive')==='nsane';
const sceneChoice=params.get('scene')||(songSession?'journey':'upstream');
let songDirectionEnabled=songSession;
if(songSession){document.body.classList.add('song-session','song-arrival');document.querySelector('#hide-ui').textContent='Show controls';}
const minimal=params.get('pipeline')==='1';
if(params.has('debug'))window.THREE=THREE;// test scripts (e.g. tests/drive-map.mjs) build cameras/targets
let presentEmulator=null;
if(params.get('xrtest')==='1'){
  const {XRDevice,metaQuest3}=await import('iwer');const device=new XRDevice(metaQuest3,{stereoEnabled:true});device.installRuntime({forceInstall:true});window.__xrDevice=device;
  const {installEmulatorFramebufferAdapter}=await import('./emulatorFramebuffer.js');presentEmulator=installEmulatorFramebufferAdapter();
}
const scene=new THREE.Scene();scene.background=new THREE.Color(0x07101e);scene.fog=new THREE.Fog(0x0d1930,22,225);
applyDevicePerformanceDefaults();
const questOptimized=applyQuestPerformanceDefaults(performanceProfile);
startupStatus.stage('Starting graphics…');
const {renderer}=await createRenderer({forceWebGL:true,antialias:!questOptimized});
installCameraPipelineCache(renderer);
renderer.shadowMap.enabled=false;renderer.domElement.style.opacity='1';renderer.domElement.style.zIndex='0';renderer.info.autoReset=false;
// r185 configures XR draw buffers before binding an existing external framebuffer.
// Bind that framebuffer first; observed during the bloom pipeline's XR entry.
const backendState=renderer.backend.state,drawBuffers=backendState.drawBuffers.bind(backendState);
backendState.drawBuffers=(context,framebuffer)=>{if(context.renderTarget?.isXRRenderTarget&&framebuffer)backendState.bindFramebuffer(renderer.getContext().FRAMEBUFFER,framebuffer);drawBuffers(context,framebuffer);};
// r185 calls this before creating its first output target; null has no texture.
const foveate=renderer.xr.foveateBoundTexture.bind(renderer.xr);renderer.xr.foveateBoundTexture=target=>{if(target)foveate(target);};
// Stereo shader variants link in parallel while presenting instead of freezing XR entry.
const asyncCompile=createAsyncPipelineCompile(renderer);
renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,performanceProfile.maxPixelRatio));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;
document.querySelector('#app').append(renderer.domElement);renderer.domElement.setAttribute('aria-label','Seated Z31 cockpit and night road');
// The original alley loads its own HDR environment; only the other scenes use
// this room capture (and its shader compilation).
if(!minimal&&['procedural','east-port','journey'].includes(sceneChoice)){const pmrem=new THREE.PMREMGenerator(renderer),env=new RoomEnvironment();scene.environment=pmrem.fromScene(env,.04).texture;scene.environmentIntensity=.22;env.dispose();pmrem.dispose();}
scene.add(new THREE.HemisphereLight(0x8baed5,0x17131d,1.1));const cabinLight=new THREE.PointLight(0xb0ffd0,.5,2,2);cabinLight.position.set(-.3,1.13,-.22);scene.add(cabinLight);
const seat=new THREE.Vector3(-.36,1.15,.36),rig=new THREE.Group();scene.add(rig);
const camera=new THREE.PerspectiveCamera(69,innerWidth/innerHeight,.025,500);rig.add(camera);camera.position.copy(seat);camera.rotation.set(-.10,0,0,'YXZ');
startupStatus.stage('Preparing the cockpit…');
const state=createState(),targets=[],cockpit=minimal?{update(){},setQuality(){}}:createCockpit(scene,targets);
startupStatus.stage('Loading the road and scenery…');
const road=minimal?{update(){},setQuality(){},loopLength:384}:sceneChoice==='procedural'?createRoad(scene):sceneChoice==='journey'?await createJourney({scene,renderer,camera}):sceneChoice==='east-port'?await createEastPort({scene,renderer,camera}):await createUpstreamCity({scene,renderer,camera});
const keys=new Set(),cityEffects=!!(road.isUpstreamCity||road.isEastPort);
const scenePicker=document.querySelector('#scene');
scenePicker.value=road.isJourney?'journey':road.isEastPort?'east-port':road.isUpstreamCity?'upstream':'procedural';
scenePicker.addEventListener('change',()=>{const url=new URL(location.href);url.searchParams.set('scene',scenePicker.value);location.assign(url);});
if(road.isEastPort)document.title='Midnight / Z31 — East Port night drive';
if(road.isJourney){document.title='Midnight / Z31 — Midnight Coast';document.querySelector('#intro .eyebrow').textContent='MIDNIGHT COAST / THE LONG WAY HOME';camera.far=1600;camera.updateProjectionMatrix();}
if(road.isJourney)Object.assign(state,{targetSpeed:75,climateAuto:true,fan:1,fog:.06});
if(songSession){
  document.body.classList.add('song-session');
  document.title='NSANE (REDUX) / Z31 — night drive';
  document.querySelector('#intro .eyebrow').textContent='SIDE A / SLOPGOTT';
  document.querySelector('#intro h1').textContent='NSANE (REDUX)';
  document.querySelector('#intro > p').textContent='Industrial streets. The expressway ahead. Let the tape lead you into the night.';
  document.querySelector('header .tag').textContent='A DRIVE FOR THIS SONG';
  Object.assign(state,{targetSpeed:85,climateAuto:true,fan:1,fog:0,wipers:1,beltL:true,beltR:true});
}
if(minimal){const box=new THREE.Mesh(new THREE.BoxGeometry(.25,.25,.25),new THREE.MeshStandardMaterial({color:0x60bea0}));box.position.set(-.36,1,-1);scene.add(box);}
// Built before the atmosphere so its glows/beams join the rain height-pass hide list.
const traffic=road.driveMap&&!road.isJourney?createTraffic({scene,driveMap:road.trafficMap??road.driveMap,audio:{otherHorn:(...a)=>audio?.otherHorn(...a)},notify,enabled:params.get('traffic')==='1'}):null;
// Drive model collision: the drivable-area map, plus the other cars.
const world=road.driveMap?{footprintFree:(x,z,h)=>road.driveMap.footprintFree(x,z,h)&&(!traffic||traffic.clear(x,z,h))}:null;
// Drive and music-reactive look settings (debug menu, saved per browser).
// This authored session has its own starting mix; saved experimental preferences
// remain available in the other entries and are never overwritten by this one.
const settings=createVibeSettings({persist:!songSession});
state.rainAmount=settings.values.rainAmount/100;
if(songSession)Object.assign(settings.values,{echoCity:true,milkdrop:true,reactiveBuildings:true,
  echoBrightness:.6,echoIntensity:.18,buildingIntensity:.9,skyRibbonIntensity:.7,
  beatFlash:.65,beatWave:.3,bassGlow:.55,cabinPulse:.3,exposureKick:0,colourDrift:0,
  fogGlow:0,bloomPulse:.16,bloomStrength:.65,journeyRoute:'highway',
  motionBlur:true,motionBlurStrength:.45,lightMist:true,unfoldingCity:true});
const reactiveBuildings=!minimal&&road.isUpstreamCity?createReactiveBuildings({road,settings,profile:performanceProfile}):null;
const cruiseGuide=road.isJourney?createJourneyGuide({map:road.driveMap,getPreference:()=>settings.values.journeyRoute,getPace:()=>state.songDrive?.active?1.2:1}):road.driveMap?createCruiseGuide({map:road.driveMap,endless:()=>settings.values.endOfAlley!=='stop'}):null;
const journeyRoute=document.querySelector('#journey-route');
document.querySelector('#journey-choice').hidden=!road.isJourney;
journeyRoute.value=settings.values.journeyRoute;
journeyRoute.addEventListener('change',()=>{settings.set('journeyRoute',journeyRoute.value);notify('Route chosen for the next junction');});
settings.onChange((key,value)=>{if(key==='journeyRoute'){journeyRoute.value=value;state.journeyRoute=value;}});
state.journeyRoute=road.isJourney?settings.values.journeyRoute:null;
const echoCity=!minimal&&FEATURES.echoCity&&cityEffects?createEchoCity({road,settings}):null;
const milkdrop=!minimal?createMilkdrop({road,cockpit,settings,profile:performanceProfile,getAudioSource:()=>audio.visualizerSource()}):null;
const skylineReactions=!minimal&&road.isJourney?createSkylineReactions({road,settings,echoCity,milkdrop,profile:performanceProfile}):null;
const skyRibbons=!minimal&&road.isJourney?createSkyRibbons({road,settings,echoCity,milkdrop,profile:performanceProfile}):null;
const lightMist=!minimal?createLightMist({road,settings,profile:performanceProfile}):null;
const unfoldingCity=!minimal?createUnfoldingCity({road,settings,echoCity,visionJourney:echoCity?.visionJourney??skyRibbons?.visionJourney,milkdrop,profile:performanceProfile}):null;
echoCity?.setEnabled(settings.values.echoCity);state.echoCity=!!echoCity?.timeline.enabled;state.milkdrop=settings.values.milkdrop;
startupStatus.stage('Preparing rain and wet roads…');
const atmosphere=!minimal&&FEATURES.rain?await createAtmosphere({scene,renderer,camera,road,reflectionEffect:echoCity}):null;
startupStatus.stage('Preparing the scene shaders…');
let pipeline=null;
// Standalone Quest keeps the complete scene and reflective windshield water,
// avoiding the MRT beauty + water + bloom + grade targets for both eyes.
// ?post=1 is an explicit comparison path; PC / Link retains its usual stack.
if(!minimal&&cityEffects&&params.get('post')!=='0'&&(!questOptimized||params.get('post')==='1')){
  performanceProfile.bloom=true;performanceProfile.bloomResolutionScale=questOptimized?.25:.35;
  pipeline=createPostProcessing(renderer,scene,camera,{rain:atmosphere?.rain,windshield:cockpit.windshield});
  rig.add(pipeline.sceneCamera,pipeline.aoCamera);
  if(pipeline.rainCamera)rig.add(pipeline.rainCamera);
  if(pipeline.windshieldCamera)rig.add(pipeline.windshieldCamera);
  pipeline.applyLookPreset('neonNoir');
  if(road.isJourney){
    const fog=pipeline.look.uniforms;fog.fogNear.value=100;fog.fogFar.value=1100;fog.fogEnabled.value=.28;fog.fogAmount.value=.55;
    // Keep low-luminance asphalt and concrete neutral beneath the colored sky.
    fog.gradeTint.value.set(1,.98,1.01);fog.gradeOffset.value.set(0,0,.001);
    pipeline.look.setFogColorFromSrgb(.07,.12,.18);
  }
  // Bloom strength/radius, vignette and exposure come from the settings each frame (musicReactor.apply).
  pipeline.look.uniforms.chromaticStrength.value=0;pipeline.look.uniforms.grainIntensity.value=0;
  // PassNode asks XRManager to update its ArrayCamera; preserve the seated rig
  // parent by resolving that request through the application camera.
  const updateCamera=renderer.xr.updateCamera.bind(renderer.xr);
  renderer.xr.updateCamera=source=>updateCamera(source===renderer.xr.getCamera()?camera:source);
}
let toastTimer,lastTime=0,elapsed=0,lastBumpAt=-1,lookDrag=null,bodyFrame=0;const bodyShake=new THREE.Vector3();
const frameStats=createFrameStats(),perfReadout=document.querySelector('#perf'),fpsCounter=document.querySelector('#fps-counter'),fpsValue=document.querySelector('#fps-value'),fpsDetail=document.querySelector('#fps-detail');
function notify(message){const el=document.querySelector('#toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),2600);}
const audio=createTapeAudio(notify,{initialTape:{url:'/local-tape.mp3',name:'NSANE (REDUX)'},settings,
  getDmtExperience:()=>(echoCity?.visionJourney??skyRibbons?.visionJourney)?.senses??null});
const vibeDrive=createVibeDrive(),neonCabin=!minimal?createNeonCabin({scene,road,cockpit}):null;
// After Echo City and the cabin neon have read the city materials: wraps their emissive output.
const musicReactor=createMusicReactor({road,settings,scene,pipeline,renderer}),bandLevels={};
const cinematicDrive=!minimal?createCinematicDrive({scene,road,cockpit,cabinLight,pipeline}):null;
const songDirector=songSession?createSongDirector():null;
const songTreatment=songSession&&!minimal?createSongTreatment({scene,road,cockpit,atmosphere,pipeline,renderer}):null;
const motionBlur=!minimal?createDriveMotionBlur({renderer,scene,camera,pipeline,settings,profile:performanceProfile}):null;
if(settings.values.reactive){vibeDrive.setBeatVisuals(true);state.beatVisuals=true;}
const endlessAlley=cruiseGuide&&!road.isJourney?createEndlessAlley({guide:cruiseGuide,settings,clear:(x,z,h)=>world.footprintFree(x,z,h),onCut:mode=>{sessionLog?.event('alleyCut',{mode});}}):null;
let lastMusicFrame={};
const vibeControls=createVibeControls({cockpit,targets,activate,state,echoCity,milkdrop,settings,notify,dmtAvailable:!!(echoCity||skyRibbons)});
const journeyControls=road.isJourney?createJourneyControls({cockpit,targets,settings,above:vibeControls.panel}):null;
if(songSession){
  // Keep the factory stereo and gauges in view. The accessory controls remain
  // available in the overlay, without invisible ray targets over the dash.
  vibeControls.panel?.removeFromParent();
  journeyControls?.face.removeFromParent();journeyControls?.hit.removeFromParent();
  for(let i=targets.length-1;i>=0;i--){
    let node=targets[i],accessory=node===journeyControls?.hit;
    while(node){if(node===vibeControls.panel)accessory=true;node=node.parent;}
    if(accessory)targets.splice(i,1);
  }
  const section=document.createElement('section');section.className='song-direction';
  section.innerHTML='<label><input id="song-direction" type="checkbox" checked> Follow this song’s direction</label><p>NSANE (REDUX) · dark streets into the expressway. P pauses the tape; Tab brings back the controls.</p>';
  document.querySelector('#console .audio-row').after(section);
  section.querySelector('input').addEventListener('change',event=>{songDirectionEnabled=event.target.checked;});
}
let echoStatusAt=-1;
const dmtStatus=document.createElement('p');dmtStatus.id='dmt-status';dmtStatus.setAttribute('role','status');
document.querySelector('#dmt-enabled').closest('.vibe-options').after(dmtStatus);
function syncEchoUI(){
  const enabled=!!echoCity?.timeline.enabled,info=echoCity?.diagnostics();
  document.querySelector('#echo-enabled').checked=enabled;
  document.querySelector('#echo-enabled').disabled=!echoCity;
  document.querySelector('#echo-send').disabled=!echoCity;
  document.querySelector('#echo-status').textContent=!echoCity?'Echo City is available in the city scenes.':
    !enabled?'Enable Echo City or press E to send a pulse from the car.':
    `${info.activePhrases?'Pulse traveling outward':'E sends a pulse'} · road → buildings → sky. ${Math.round(info.waveSpeed)} m/s. ${info.automatic&&info.pulseIntensity>0?'Music pulses on':'Manual pulses only'}.`;
  const pipeSession=(echoCity?.visionJourney??skyRibbons?.visionJourney)?.diagnostics().session;
  document.querySelector('#dmt-enabled').checked=!!settings.values.dmtMode||!!pipeSession;
  document.querySelector('#dmt-enabled').disabled=!echoCity&&!skyRibbons;
  const journey=(echoCity?.visionJourney??skyRibbons?.visionJourney)?.diagnostics();
  const stage={onset:'Onset',unfolding:'Unfolding',chamber:'Chamber',return:'Return',hold:'Continuous morphing'};
  const visionStatus=pipeSession?`Pipe vision · ${Math.ceil(journey.remaining)} s · ${stage[journey.stage]||'Onset'} · G to end`:
    settings.values.dmtMode&&journey?`${stage[journey.stage]||'Onset'} · ${journey.evolution==='hold'?'held intensity':`${Math.round(journey.progress*100)}% of journey`} · Adjust the experience in Settings.`:
    'G starts the evolving vision. Choose Journey or Hold in Settings.';
  if(dmtStatus.textContent!==visionStatus)dmtStatus.textContent=visionStatus;
  document.querySelector('#dmt-audio-enabled').checked=settings.values.dmtAudio;
  document.querySelector('#dmt-audio-volume').value=settings.values.dmtAudioVolume;
  document.querySelector('#dmt-audio-level').value=`${Math.round(settings.values.dmtAudioVolume)}%`;
  const dmtAudioStatus=document.querySelector('#dmt-audio-status');
  const sound=audio.diagnostics().dmtSoundscape;
  const soundText=!settings.values.dmtMode?'Sound fades in with DMT vision.':!settings.values.dmtAudio?'Ambient sound off.':state.muted?'Ambient sound muted.':settings.values.dmtAudioVolume===0?'Ambient volume is at zero.':sound?.active?'Ambient sound playing · stereo headphones.':'Enable sound with a click or controller trigger.';
  if(dmtAudioStatus.textContent!==soundText)dmtAudioStatus.textContent=soundText;
  document.querySelector('#milkdrop-enabled').checked=settings.values.milkdrop;
  const visual=milkdrop?.diagnostics();
  document.querySelectorAll('[data-action="milkdropPrev"],[data-action="milkdropNext"]').forEach(button=>button.disabled=!milkdrop);
  const preset=settings.values.milkdropPreset==='auto'?visual?.presetKey:settings.values.milkdropPreset;
  const choice=MILKDROP_PRESETS.find(item=>item.key===preset)||MILKDROP_PRESETS[0];
  document.querySelector('#milkdrop-preset').textContent=`${choice.label} · ${MILKDROP_PRESETS.indexOf(choice)+1}/${MILKDROP_PRESETS.length}${settings.values.milkdropPreset==='auto'?' · auto':''}`;
  document.querySelector('#milkdrop-status').textContent=!settings.values.milkdrop?'MilkDrop off':visual?.error?'MilkDrop unavailable in this browser':visual?.active?`MilkDrop · ${visual.preset||'live music'} · passenger display and city screens`:visual?.status==='loading'?'Loading MilkDrop…':'Play tape or radio to light the passenger display and city screens.';
}
// ?log=1: record headset sessions for tests/quest-session-report.mjs (QUEST3_SESSION.md).
const sessionLog=params.get('log')==='1'?createSessionLog({renderer,camera,state,traffic,audio,asyncCompile,diagnostics:()=>window.__nightDrive.diagnostics()}):null;
const debugMenu=createDebugMenu({traffic,settings,onOpenChange:()=>keys.clear(),
  levels:()=>({...musicReactor.levels,bpm:musicReactor.levels.source==='song'?Math.round(lastMusicFrame.bpm||0):musicReactor.diagnostics().liveBpm}),onTrafficChange:enabled=>{sessionLog?.event('traffic',{enabled});notify(`Traffic ${enabled?'on':'off'}`);}});
const onOff=v=>v?'on':'off',signed=v=>(v>0?'+':'')+v;
// Toast for each control, read after the action has changed the state.
const messages={ignition:s=>s.ignition?'Ignition on':'Ignition off',lights:s=>['Lights off','Low beam','High beam'][s.lights],wipers:s=>['Wipers off','Wipers slow','Wipers fast'][s.wipers],
  tape:s=>s.tape?`Tape playing · ${s.tapeName||'cassette'}`:'Tape paused',park:()=>'Parked',cruise:s=>s.cruise?cruiseReadout(s,cruiseGuide?.diagnostics()):'Cruise off',cruiseSet:s=>`Cruise set ${speedReading(s.targetSpeed)} km/h`,cruiseUp:s=>cruiseReadout(s,cruiseGuide?.diagnostics()),cruiseDown:s=>cruiseReadout(s,cruiseGuide?.diagnostics()),cruiseCancel:()=>'Cruise cancelled',
  gearR:()=>'Reverse',gearN:()=>'Neutral',gearD:()=>'Drive',gear2:()=>'Second (holds below 60 km/h)',gear1:()=>'First (holds below 30 km/h)',
  band:s=>`${s.band} radio`,seek:s=>`${s.band} ${s[s.band]} · ${reception(s).station?.name||'no station'}`,tuneUp:s=>`${s.band} ${s[s.band]}`,tuneDown:s=>`${s.band} ${s[s.band]}`,
  tapeFF:()=>'Fast forward',tapeRew:()=>'Rewind',tapeAps:()=>'Back to the start of the program',tapeStop:s=>s.tapeEvent==='tapeEject'?'Eject — other cassette loaded':'Tape stopped',swapTape:s=>s.deck==='alpine'?'Eject — next disc loaded':'Cassettes swapped',repeat:s=>`Repeat ${onOff(s.repeat)}`,
  dx:s=>s.dx?'DX: distant stations':'Local reception',dolby:s=>`Dolby B ${onOff(s.dolby)}`,metal:s=>`Metal tape EQ ${onOff(s.metal)}`,defeat:s=>s.defeat?'Tone defeat: flat':'Tone controls active',
  bassUp:s=>`Bass ${signed(s.bass)}`,bassDown:s=>`Bass ${signed(s.bass)}`,trebleUp:s=>`Treble ${signed(s.treble)}`,trebleDown:s=>`Treble ${signed(s.treble)}`,balL:s=>`Balance ${signed(s.balance)}`,balR:s=>`Balance ${signed(s.balance)}`,fadeF:s=>`Fader ${signed(s.fader)}`,fadeR:s=>`Fader ${signed(s.fader)}`,
  bodysonic:s=>`Bodysonic ${onOff(s.bodysonic)}`,bodyUp:s=>`Bodysonic ${Math.round(s.bodyLevel*100)}%`,bodyDown:s=>`Bodysonic ${Math.round(s.bodyLevel*100)}%`,
  fan:s=>['Fan off','Fan low','Fan mid','Fan high'][s.fan],fanOff:()=>'Climate off',fanLo:()=>'Fan low',fanHi:()=>'Fan high',climateAuto:s=>`Auto climate ${onOff(s.climateAuto)}`,recirc:s=>s.recirc?'Recirculate':'Fresh air',defrost:s=>`Demist ${onOff(s.defrost)}`,tempUp:s=>`Set ${s.setTemp}°F`,tempDown:s=>`Set ${s.setTemp}°F`,
  ventL:s=>`Left vent ${s.ventL?'open':'closed'}`,ventC:s=>`Centre vents ${s.ventC?'open':'closed'}`,ventR:s=>`Right vent ${s.ventR?'open':'closed'}`,
  clockMode:s=>s.clockMode?'Clock: drive time':'Clock: time',clockReset:s=>s.clockMode?'Drive time reset':`${s.clock24?'24':'12'}-hour clock`,trip:s=>`Trip ${s.tripMode} reset`,tripMode:s=>`Trip ${s.tripMode}`,dimmer:s=>s.dimmer<1?'Dash dimmed':'Dash bright',
  doorL:s=>`Driver door ${s.doorL?'open':'closed'}`,doorR:s=>`Passenger door ${s.doorR?'open':'closed'}`,locked:s=>s.locked?'Doors locked':'Doors unlocked',beltL:s=>s.beltL?'Belt fastened':'Belt released',beltR:s=>s.beltR?'Passenger belt fastened':'Passenger belt released',
  window:s=>`Passenger window ${s.window?'down':'up'}`,windowDriver:s=>`Driver window ${s.windowDriver?'down':'up'}`,visorL:s=>`Visor ${s.visorL?'down':'up'}`,visorR:s=>`Visor ${s.visorR?'down':'up'}`,
  ttopL:s=>s.ttopL?'Left T-top fitted':'Left T-top off — rain comes in',ttopR:s=>s.ttopR?'Right T-top fitted':'Right T-top off — rain comes in',glovebox:s=>`Glove box ${s.glovebox?'open':'closed'}`,mirrorDim:s=>`Mirror ${s.mirrorDim?'night':'day'}`,mapLight:s=>`Map lamp ${onOff(s.mapLight)}`,hazards:s=>`Hazards ${onOff(s.hazards)}`,rain:s=>`Rain ${onOff(s.rain)}`,muted:s=>s.muted?'Muted':'Sound on',
  // Alpine CDA-7894 keys.
  deckSource:s=>s.source==='radio'?`Tuner · ${s.band}`:`Disc · ${s.tapeName||'tape'}`,trackUp:s=>s.source==='radio'?`Seek up · ${s.band} ${s[s.band]}`:'Track forward',trackDown:s=>s.source==='radio'?`Seek down · ${s.band} ${s[s.band]}`:'Track back',
  deckView:s=>s.deckView?'Head unit · Winamp':'Head unit · Alpine',deckClock:s=>`Clock ${onOff(s.deckClock)}`,deckAngle:s=>s.deckAngle?'Face tilted':'Face upright',
  bassStep:s=>`Bass engine ${signed(s.bass)}`,fadeStep:s=>['Fader front','Center','Fader rear'][Math.sign(s.fader)+1],
  ...Object.fromEntries([1,2,3,4,5,6].map(n=>[`preset${n}`,s=>s.source==='radio'?`Preset ${n} · ${s.band} ${s[s.band]}`:['Folder down','Folder up — next disc','File search +15 s',`Repeat ${onOff(s.repeat)}`,'M.I.X. −15 s','Scan'][n-1]]))};
function activate(id){
  if(vibeControls.handleAction(id))return;
  // Glove box contents (take, use, put back) are handled by the kit itself.
  const gloveboxMessage=cockpit.glovebox?.handleAction(id,state);
  if(gloveboxMessage!==undefined){sessionLog?.event('control',{id});if(gloveboxMessage)notify(gloveboxMessage);return;}
  if(id==='recenter'){xr.recenter();return;}
  if(id==='dmtMode'){
    const journey=echoCity?.visionJourney??skyRibbons?.visionJourney;
    if(journey?.diagnostics().session){journey.cancelSession();settings.set('dmtMode',false);}
    else settings.set('dmtMode',!settings.values.dmtMode);
    syncEchoUI();notify(settings.values.dmtMode?'DMT journey · unfolding forms and pearlescent surfaces':'DMT vision off');return;
  }
  if(id==='dmtAudio'){settings.set('dmtAudio',!settings.values.dmtAudio);notify(`DMT ambience ${settings.values.dmtAudio?'on':'off'}`);return;}
  if(id==='dmtQuieter'||id==='dmtLouder'){settings.set('dmtAudioVolume',settings.values.dmtAudioVolume+(id==='dmtLouder'?5:-5));notify(`DMT ambience · ${settings.values.dmtAudioVolume}%`);return;}
  if(id==='journeyRoute'&&road.isJourney){const values=['highway','city','mixed'],next=values[(values.indexOf(settings.values.journeyRoute)+1)%values.length];settings.set('journeyRoute',next);notify(`${next==='highway'?'Expressway and coast':next==='city'?'Local harbor streets':'Alternating routes'} · next junction`);return;}
  sessionLog?.event('control',{id});
  if(id==='echoCity'||id==='sendEcho'){
    if(!echoCity)return;
    const enabled=id==='sendEcho'||!echoCity.timeline.enabled;
    echoCity.setEnabled(enabled);state.echoCity=enabled;settings.set('echoCity',enabled);
    if(enabled){echoCity.trigger(state);audio.prepareVibe().catch(()=>{});}
    syncEchoUI();notify(enabled?'Echo sent · a pulse from the car into the world':'Echo City off');return;
  }
  if(id==='milkdrop'){
    settings.set('milkdrop',!settings.values.milkdrop);syncEchoUI();notify(`MilkDrop ${settings.values.milkdrop?'on · play tape or radio':'off'}`);return;
  }
  if(id==='milkdropPrev'||id==='milkdropNext'){
    if(!milkdrop)return;
    const name=id==='milkdropNext'?milkdrop.nextPreset():milkdrop.previousPreset();
    syncEchoUI();notify(`MilkDrop · ${name}`);return;
  }
  if(id==='beatVisuals'||id==='tempoCruise'||id==='neonCabin'){
    if(id==='beatVisuals')vibeDrive.setBeatVisuals(!vibeDrive.diagnostics().beatVisuals);
    if(id==='tempoCruise')vibeDrive.setTempoCruise(!vibeDrive.diagnostics().tempoCruise,state);
    if(id==='neonCabin'){state.neonCabin=!state.neonCabin;neonCabin?.setEnabled(state.neonCabin);}
    state.beatVisuals=vibeDrive.diagnostics().beatVisuals;state.tempoCruise=vibeDrive.diagnostics().tempoCruise;
    settings.set('reactive',state.beatVisuals);
    if(state.beatVisuals||state.tempoCruise)audio.prepareVibe().catch(()=>notify('Song analysis unavailable — try another local tape'));
    audio.start(state).catch(()=>{});
    vibeControls.update(audio.vibeFrame(state),vibeDrive.diagnostics(),elapsed,true);
    notify(id==='neonCabin'?`Passing cabin neon ${state.neonCabin?'on':'off'}`:id==='beatVisuals'?`Music visuals ${state.beatVisuals?'on':'off'}`:state.tempoCruise?'Tempo cruise armed — play tape and engage Cruise':'Tempo cruise off');return;
  }
  if(id==='horn'){state.hornAt=elapsed;audio?.horn?.();traffic?.horn(state);notify('Horn');return;}
  const refused=action(state,id);
  if(!refused)vibeDrive.manualControl(id,state);
  state.tempoCruise=vibeDrive.diagnostics().tempoCruise;
  if(id==='deckView')saveDeck();
  // Any switch is a user gesture: start (or resume) audio inside it.
  audio.start(state).catch(()=>{if(['ignition','tape','band','seek'].includes(id))notify('Audio needs a browser gesture');});
  // Reactive lights are on by default: analyse the loaded tape's beat grid in the background.
  if(state.beatVisuals&&(id==='tape'||id==='ignition'))audio.prepareVibe().catch(()=>{});
  audio.update(state);audio.beep();notify(refused||messages[id]?.(state)||id.replace(/([A-Z])/g,' $1'));syncUI();
}
cockpit.glovebox?.connect({camera,notify,onPipePuff(){
  const journey=echoCity?.visionJourney??skyRibbons?.visionJourney;
  if(!journey){notify('Pipe vision is available in the city and Midnight Coast scenes');return;}
  settings.set('dmtMode',false);journey.startSession(20);syncEchoUI();
  notify('Pipe vision · 20 seconds · G to end');
}});cockpit.glovebox?.setRoute(road.layout||null);
const xr=createXR({renderer,camera,rig,seat,targets,activate,notify,park:()=>activate('park'),wheel:cockpit.wheel||null,getSteer:()=>state.steer,onGesture:()=>audio.start(state).catch(()=>{}),onEvent:(type,detail)=>sessionLog?.event(type,detail),onPulse:i=>sessionLog?.pulse(i),items:cockpit.glovebox?.xrItems||null});
atmosphere?.excludeFromHeight(...xr.collisionHideObjects);
const rearView=!minimal&&cockpit.setMirrorTexture?createRearView({renderer,scene,cockpit}):null;
if(unfoldingCity){
  startupStatus.stage('Preparing the vision field…');
  await unfoldingCity.architecture.prepare({renderer,scene,camera,
    targets:[null,atmosphere?.ground.renderTarget,rearView?.target].filter(target=>target!==undefined),
    prepareBeauty:pipeline?.prepareSceneMaterials});
}
const dmtPreload=createDmtPreload();
if(params.has('debug'))window.__dmtPreload=dmtPreload;
if(!minimal){
  startupStatus.stage('Preloading vision surfaces and sky…');
  await dmtPreload.prepare({renderer,scene,camera,
    // The ordinary first frames compile the city/ground's complete uniform
    // branches. Only these optional draws can be absent until G is pressed.
    roots:[skyRibbons?.root,unfoldingCity?.root],
    targets:[null,atmosphere?.ground.renderTarget,atmosphere?.rightGround?.renderTarget,rearView?.target].filter(target=>target!==undefined),
    prepareBeauty:pipeline?.prepareSceneMaterials,
    prepareTextures:()=>skyRibbons?.prepareTextures?.(renderer)});
}
function resetFrameStats(){lastTime=0;frameStats.reset();fpsValue.textContent='—';fpsDetail.textContent='Measuring…';delete fpsCounter.dataset.slow;}renderer.xr.addEventListener('sessionstart',resetFrameStats);renderer.xr.addEventListener('sessionend',resetFrameStats);
renderer.xr.addEventListener('sessionstart',()=>asyncCompile.setEnabled(params.get('asyncxr')!=='0'));renderer.xr.addEventListener('sessionend',()=>asyncCompile.setEnabled(true));
function syncUI(){document.querySelectorAll('[data-action]').forEach(b=>{const id=b.dataset.action;b.classList.toggle('active',!!state[id]&&id!=='volDown'&&id!=='volUp');b.setAttribute('aria-pressed',String(b.classList.contains('active')));});document.querySelector('#drive-state').textContent=state.speed<-.5?'REVERSE':state.speed>.5?(state.cruise?'CRUISE':`DRIVING · ${state.gear}`):state.parked?'PARKED':`STOPPED · ${state.gear}`;state.tapeNames=audio.tapeNames();document.querySelector('#speed').textContent=speedReading(state.speed);document.querySelector('#cruise-target').textContent=cruiseReadout(state,cruiseGuide?.diagnostics());document.querySelector('#route').textContent=`${road.isJourney?(state.roadZone||"MIDNIGHT COAST").toUpperCase():"EAST PORT"} / ${(state.travel/1000).toFixed(2)} km`;document.querySelector('#mute').textContent=state.muted?'Unmute':'Mute';document.body.classList.toggle('driving',Math.abs(state.speed)>1);}
document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>activate(b.dataset.action)));
document.querySelector('#drive').addEventListener('click',()=>{
  if(!state.ignition)activate('ignition');
  if(!state.cruise)activate('cruise');
  if(songSession){
    if(!state.tape)activate('tape');
    if(songDirectionEnabled&&!state.tempoCruise)activate('tempoCruise');
    document.body.classList.remove('song-arrival');document.body.classList.add('ui-hidden');document.querySelector('#hide-ui').textContent='Show controls';
    document.activeElement?.blur();
    notify('NSANE (REDUX) · into the night');
  }
});
document.querySelector('#recenter').addEventListener('click',()=>xr.recenter());
document.querySelector('#hide-ui').addEventListener('click',()=>{
  if(document.body.classList.contains('song-arrival'))document.body.classList.remove('song-arrival');
  else document.body.classList.toggle('ui-hidden');
  document.querySelector('#hide-ui').textContent=document.body.classList.contains('ui-hidden')?'Show controls':'Hide controls';
});
document.querySelector('#help-toggle').addEventListener('click',()=>document.querySelector('#help').hidden=false);document.querySelector('#close-help').addEventListener('click',()=>document.querySelector('#help').hidden=true);
document.querySelector('#mute').addEventListener('click',()=>activate('muted'));
document.querySelector('#eye-height').addEventListener('input',e=>{seat.y=Number(e.target.value);xr.recenter();});
if(questOptimized)document.querySelector('#quality option[value="balanced"]').textContent='Quest optimized';
document.querySelector('#quality').addEventListener('change',e=>{const low=e.target.value==='low';resetFrameStats();if(!renderer.xr.isPresenting)renderer.setPixelRatio(Math.min(devicePixelRatio,low?1:performanceProfile.maxPixelRatio));road.setQuality(low);cockpit.setQuality(low);atmosphere?.setQuality(low);rearView?.setQuality(low);traffic?.setQuality(low);neonCabin?.setQuality(low);echoCity?.setQuality(low);milkdrop?.setQuality(low);skyRibbons?.setQuality(low);skylineReactions?.setQuality(low);reactiveBuildings?.setQuality(low);cinematicDrive?.setQuality(low);motionBlur?.setQuality(low);lightMist?.setQuality(low);unfoldingCity?.setQuality(low);syncEchoUI();pipeline?.perf.setBloomEnabled(!low);notify(low?'Reduced effects':questOptimized?'Quest optimized effects':'Balanced effects');});
// The menu's reactive-lights switch and the vibe panel's Beat visuals are one setting.
settings.onChange((key,value)=>{
  if(key==='rainAmount')state.rainAmount=value/100;
  if(key==='dmtMode')(echoCity?.visionJourney??skyRibbons?.visionJourney)?.cancelSession();
  if(key==='reactive'&&value!==state.beatVisuals)activate('beatVisuals');
  if(key==='echoCity'){echoCity?.setEnabled(value);state.echoCity=!!echoCity?.timeline.enabled;syncEchoUI();}
  if(key==='milkdrop'){state.milkdrop=value;syncEchoUI();}
  if(key==='milkdropPreset')syncEchoUI();
  if(['dmtMode','dmtAudio','dmtAudioVolume'].includes(key)){
    // Settings, G and the controller switches all run inside their user gesture.
    // Starting ambience never changes the cassette transport or the ignition.
    if(settings.values.dmtMode&&settings.values.dmtAudio&&settings.values.dmtAudioVolume>0)audio.start(state).catch(()=>notify('Click Ambient sound to enable audio'));
    else audio.update(state);
    syncEchoUI();
  }
});
document.querySelector('#echo-enabled').addEventListener('change',()=>activate('echoCity'));
document.querySelector('#echo-send').addEventListener('click',()=>activate('sendEcho'));
document.querySelector('#milkdrop-enabled').addEventListener('change',()=>activate('milkdrop'));
document.querySelector('#dmt-enabled').addEventListener('change',()=>activate('dmtMode'));
document.querySelector('#dmt-audio-enabled').addEventListener('change',()=>activate('dmtAudio'));
document.querySelector('#dmt-audio-volume').addEventListener('input',event=>settings.set('dmtAudioVolume',Number(event.target.value)));
// Head unit choice and Winamp skin (per browser, best effort).
const DECK_KEY='z31.deck.v1',deckSelect=document.querySelector('#deck'),skinName=document.querySelector('#skin-name');
function saveDeck(){try{localStorage.setItem(DECK_KEY,JSON.stringify({deck:state.deck,view:state.deckView}));}catch{/* storage blocked */}}
function fitDeck(kind,announce=true){
  state.deck=kind==='alpine'?'alpine':'stock';deckSelect.value=state.deck;saveDeck();
  const done=cockpit.setDeck?.(state.deck);if(announce)done?.then(d=>notify(d==='alpine'?'Alpine CDA-7894 fitted · DISP switches the entire head unit to Winamp':'Factory stereo fitted')).catch(()=>notify('Alpine head unit failed to load'));
}
async function useSkin(file){
  try{const buffer=await file.arrayBuffer(),skin=await loadWinampSkin(buffer,file.name);cockpit.setSkin?.(skin);skinName.textContent=`Skin · ${skin.name}`;saveSkinFile(file.name,buffer);
    state.deckView=1;if(state.deck!=='alpine')fitDeck('alpine',false);saveDeck();notify(`Winamp skin loaded · ${skin.name}`);}
  catch(error){notify(`Skin not loaded — ${error.message||'unreadable file'}`);}
}
cockpit.setSpectrumSource?.(out=>audio.spectrum(out));
deckSelect.addEventListener('change',()=>fitDeck(deckSelect.value));
document.querySelector('#skin-file').addEventListener('change',e=>{const file=e.target.files?.[0];if(file)useSkin(file);e.target.value='';});
window.addEventListener('dragover',e=>{if([...(e.dataTransfer?.items||[])].some(i=>i.kind==='file'))e.preventDefault();});
window.addEventListener('drop',e=>{const file=[...(e.dataTransfer?.files||[])].find(f=>/\.(wsz|zip)$/i.test(f.name));if(file){e.preventDefault();useSkin(file);}});
try{const saved=JSON.parse(localStorage.getItem(DECK_KEY)||'{}');if(saved.view===1)state.deckView=1;if(params.get('deck'))saved.deck=params.get('deck');if(saved.deck==='alpine')fitDeck('alpine',false);}catch{/* defaults */}
loadSavedSkinFile().then(async saved=>{if(!saved)return;const skin=await loadWinampSkin(saved.buffer,saved.name);cockpit.setSkin?.(skin);skinName.textContent=`Skin · ${skin.name}`;}).catch(()=>{});
// W/S and the arrows drive; wipers moved from W to V.
const shortcut={KeyI:'ignition',KeyL:'lights',KeyV:'wipers',KeyC:'cruise',KeyH:'hazards',KeyP:'tape',Space:'park',KeyF:'horn',KeyE:'sendEcho',KeyJ:'journeyRoute',KeyG:'dmtMode',Minus:'cruiseDown',Equal:'cruiseUp',NumpadSubtract:'cruiseDown',NumpadAdd:'cruiseUp',BracketLeft:'milkdropPrev',BracketRight:'milkdropNext',KeyQ:'gb.stow'};
window.addEventListener('keydown',e=>{if(debugMenu.handleKeydown(e))return;if(e.target.closest?.('input:not([type="checkbox"]),select,textarea,[contenteditable="true"],#debug-menu'))return;if(e.code==='Space'&&e.target.matches?.('input[type="checkbox"]'))return;keys.add(e.code);if(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(e.repeat)return;if(e.code==='Tab'){e.preventDefault();document.querySelector('#hide-ui').click();}else if(e.code==='KeyR')xr.recenter();else if(e.code==='Escape')document.querySelector('#help').hidden=true;else if(shortcut[e.code]){e.preventDefault();activate(shortcut[e.code]);}});
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>keys.clear());document.addEventListener('visibilitychange',()=>{resetFrameStats();if(document.hidden){keys.clear();activate('park');}});
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
function pointerHit(e){pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);return raycaster.intersectObjects(targets,false)[0];}
// Left-drag on the wheel rim turns the wheel; release and it self-centres.
let wheelDrag=null;const wheelCenter=new THREE.Vector3();
function screenAngle(e){cockpit.wheel.getWorldPosition(wheelCenter).project(camera);const cx=(wheelCenter.x+1)/2*innerWidth,cy=(1-wheelCenter.y)/2*innerHeight;return Math.atan2(-(e.clientY-cy),e.clientX-cx);}
function wheelHit(e){if(!cockpit.wheelGrip)return false;pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);return raycaster.intersectObject(cockpit.wheelGrip,false).length>0;}
renderer.domElement.addEventListener('pointerdown',e=>{if(e.button===2){lookDrag={x:e.clientX,y:e.clientY,yaw:camera.rotation.y,pitch:camera.rotation.x};renderer.domElement.setPointerCapture(e.pointerId);}else if(e.button===0){const hit=pointerHit(e);if(hit){hit.object.userData.onPress?.();activate(hit.object.userData.action);}else if(wheelHit(e)){wheelDrag={angle:screenAngle(e),steer:state.steer,turn:0};renderer.domElement.setPointerCapture(e.pointerId);}}});
renderer.domElement.addEventListener('pointermove',e=>{if(wheelDrag){const a=screenAngle(e);wheelDrag.turn+=Math.atan2(Math.sin(a-wheelDrag.angle),Math.cos(a-wheelDrag.angle));wheelDrag.angle=a;}else if(lookDrag&&!renderer.xr.isPresenting){camera.rotation.set(clamp(lookDrag.pitch-(e.clientY-lookDrag.y)*.003,-.7,.5),clamp(lookDrag.yaw-(e.clientX-lookDrag.x)*.003,-1.5,1.5),0,'YXZ');}else if(!renderer.xr.isPresenting){renderer.domElement.style.cursor=pointerHit(e)?'pointer':wheelHit(e)?'grab':'default';}});
renderer.domElement.addEventListener('pointerup',()=>{lookDrag=null;wheelDrag=null;});renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());renderer.domElement.addEventListener('wheel',e=>{if(!renderer.xr.isPresenting){camera.fov=clamp(camera.fov+e.deltaY*.018,48,86);camera.updateProjectionMatrix();}},{passive:true});
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();activate('park');notify('Graphics context lost — reload the page');});
// Drive-map captures are complete. New desktop and stereo material variants
// can now link in parallel, keeping controls and media responsive.
asyncCompile.setEnabled(true);
let startupFrames=0;
renderer.setAnimationLoop((time,frame)=>{
  try{
  const loopStart=performance.now();renderer.info.reset();asyncCompile.poll();
  songTreatment?.beforeFrame();
  const frameTime=Number.isFinite(time)?time:performance.now();
  const rawDelta=lastTime?Math.max(0,frameTime-lastTime):0,dt=document.hidden?0:Math.min(rawDelta/1000,.25);lastTime=frameTime;elapsed+=dt;
  const xrInput=xr.update(frame);if(renderer.xr.isPresenting)renderer.xr.updateCamera(camera);
  const keyThrottle=(keys.has('ArrowUp')||keys.has('KeyW')?1:0)-(keys.has('ArrowDown')||keys.has('KeyS')?1:0),keySteer=(keys.has('ArrowRight')||keys.has('KeyD')?1:0)-(keys.has('ArrowLeft')||keys.has('KeyA')?1:0);
  const input=window.__nightDrive?.inputOverride?.()||{throttle:xrInput.throttle||keyThrottle,steer:xrInput.steer||keySteer,directSteer:xrInput.directSteer};
  if(wheelDrag&&!renderer.xr.isPresenting){input.steer=clamp(wheelDrag.steer-wheelDrag.turn/WHEEL_LOCK,-1,1);input.directSteer=true;}
  const musicFrame=audio.vibeFrame(state),tempoWasOn=state.tempoCruise;
  state.songDrive=songDirector?.update(dt,musicFrame,songDirectionEnabled)||null;
  vibeDrive.update(state,dt,input,musicFrame);
  advanceDrive(state,dt,input,world,cruiseGuide,s=>vibeDrive.afterTick(s));
  // Endless alley: near either end, fade out, jump to the next leg, fade back in.
  const fade=endlessAlley?endlessAlley.update(state,dt):1;
  const vibe=vibeDrive.diagnostics();state.beatVisuals=vibe.beatVisuals;state.tempoCruise=vibe.tempoCruise;
  if(tempoWasOn&&!state.tempoCruise){sessionLog?.event('tempoCruiseCancelled',{reason:vibe.status});if(vibe.status==='pedal-override')notify('Pedal override — tempo cruise cancelled');}
  lastMusicFrame=musicFrame;
  musicReactor.update(dt,{frame:musicFrame,bands:audio.bands(bandLevels),sourceKey:state.source==='radio'?`radio:${state.band}:${state[state.band]}`:`tape:${state.tapeIndex}`,active:state.ignition&&!state.muted&&state.volume>0&&(state.source==='radio'||state.tape)});
  road.update(state,dt,elapsed);
  const roadPulse=cinematicDrive?.update(state,dt,elapsed)||0;
  if(roadPulse&&renderer.xr.isPresenting&&!state.bodysonic)xr.pulse(roadPulse,18);
  reactiveBuildings?.update(state,dt,musicReactor.levels);traffic?.update(state,dt);neonCabin?.update(state,dt,musicFrame,vibe.beatVisuals,musicReactor.cabinBoost());vibeControls.update(musicFrame,vibe,elapsed);
  echoCity?.update(state,dt,musicFrame,document.hidden,musicReactor.levels);
  milkdrop?.update(state,dt,musicReactor.levels);
  skylineReactions?.update(state,dt,musicReactor.levels);
  skyRibbons?.update(state,dt,musicReactor.levels,document.hidden);
  lightMist?.update(state,dt,elapsed,musicReactor.levels);
  unfoldingCity?.update(state,dt,elapsed,musicReactor.levels);
  if(elapsed-echoStatusAt>.2){echoStatusAt=elapsed;syncEchoUI();}
  musicReactor.apply({fade});
  songTreatment?.update(state,dt);
  if(state.bumped&&elapsed-lastBumpAt>.5){lastBumpAt=elapsed;xr.pulse(.7,70);sessionLog?.event('bump',{speed:+state.speed.toFixed(1)});}cockpit.update(state,dt,elapsed);audio?.update?.(state);atmosphere?.update(state,dt);rearView?.update();
  // Bodysonic: the music's low end drives the controllers' haptics (VR) or a faint seat buzz.
  camera.position.sub(bodyShake);bodyShake.set(0,0,0);
  if(state.bodysonic){const energy=audio.lowEnergy()*state.bodyLevel;if(renderer.xr.isPresenting){if(energy>.04&&(bodyFrame++&1)===0)xr.pulse(Math.min(1,energy*1.4),30);}else bodyShake.set((Math.random()-.5)*energy*.003,(Math.random()-.5)*energy*.004,0);camera.position.add(bodyShake);}
  motionBlur?.update(state);
  if(pipeline){if(renderer.xr.isPresenting)renderer.xr.updateCamera(camera);pipeline.syncCameras(camera);pipeline.post.render();}else if(!motionBlur?.render())renderer.render(scene,camera);
  if(renderer.xr.isPresenting)presentEmulator?.();
  if(!window.__nightDrive?.ready){
    startupFrames=asyncCompile.pending?0:startupFrames+1;
    if(startupFrames>=2){startupStatus.ready();if(window.__nightDrive)window.__nightDrive.ready=true;}
  }
  sessionLog?.frame(rawDelta,performance.now()-loopStart,xrInput.hands);
  if(window.__nightDrive?.ready&&!document.hidden&&frameStats.add(rawDelta)){
    const fps=frameStats.fps,calls=renderer.info.render.drawCalls;
    perfReadout.textContent=`${fps} fps · ${calls} calls${sessionLog?' · LOG':''}`;
    fpsValue.textContent=String(fps);fpsDetail.textContent=`${frameStats.meanMs.toFixed(1)} ms · ${calls} calls`;
    fpsCounter.dataset.slow=String(fps<45);syncUI();
  }
  }catch(error){
    if(!startupStatus.diagnostics().ready){startupStatus.fail(error);renderer.setAnimationLoop(null);return;}
    throw error;
  }
});
const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
window.__nightDrive={asyncCompile,atmosphere,pipeline,road,cockpit,state,activate,seat,rig,camera,targets,renderer,xr,traffic,rearView,audio,sessionLog,ready:true,project:(id)=>{scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);const target=targets.find(t=>t.userData.action===id);if(!target)return null;const p=target.getWorldPosition(new THREE.Vector3()).project(camera);return{x:(p.x+1)/2*innerWidth,y:(1-p.y)/2*innerHeight,z:p.z};},diagnostics:()=>({backend:renderer.backend.isWebGLBackend?'WebGL2 / upstream WebGPURenderer':'WebGPU',revision:THREE.REVISION,upstreamCommit:'8cc20593b2270e2ce832e7b7b44356705daddec4',atmosphere:atmosphere?.diagnostics()||null,world:road.diagnostics?.()||null,post:{active:!!pipeline,upstreamBloom:!!pipeline,grade: pipeline?pipeline.look.getCurrentPresetId():null},glRenderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),secureContext:isSecureContext,webGPU:!!navigator.gpu,xr:xr.diagnostics(),asyncCompile:asyncCompile.diagnostics(),calls:renderer.info.render.drawCalls,triangles:renderer.info.render.triangles,fps:frameStats.fps,frameMs:frameStats.summary(),seat:seat.toArray(),audio:audio.diagnostics(),traffic:traffic?.diagnostics()||null,rearView:rearView?.diagnostics()||null,loopMeters:road.loopLength,state:{...state}})};
Object.assign(window.__nightDrive,{ready:false,vibeDrive,neonCabin,vibeControls,echoCity,milkdrop,skyRibbons,skylineReactions,cruiseGuide,settings,musicReactor,reactiveBuildings,endlessAlley,debugMenu,cinematicDrive,motionBlur,lightMist,unfoldingCity,songDirector,songTreatment,dmtPreload,startup:startupStatus.diagnostics});
const originalDiagnostics=window.__nightDrive.diagnostics;
window.__nightDrive.diagnostics=()=>({...originalDiagnostics(),quest:{optimized:questOptimized,framebufferScale:performanceProfile.xrFramebufferScale,foveation:renderer.xr.getFoveation(),targetHz:performanceProfile.xrTargetHz},motionBlur:motionBlur?.diagnostics()||null,lightMist:lightMist?.diagnostics()||null,unfoldingCity:unfoldingCity?.diagnostics()||null,cinematic:cinematicDrive?.diagnostics()||null,windshield:cockpit.windshieldDiagnostics?.()||null,vibe:vibeDrive.diagnostics(),cabinNeon:neonCabin?.diagnostics()||null,echoCity:echoCity?.diagnostics()||null,milkdrop:milkdrop?.diagnostics()||null,skyRibbons:skyRibbons?.diagnostics()||null,skylineReactions:skylineReactions?.diagnostics()||null,cruiseGuide:cruiseGuide?.diagnostics()||null,musicReactor:musicReactor.diagnostics(),reactiveBuildings:reactiveBuildings?.diagnostics()||null,endlessAlley:endlessAlley?.diagnostics()||null,settings:{...settings.values}});
if(params.get('echo')==='1')activate('sendEcho');
syncEchoUI();
syncUI();
