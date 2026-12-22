import * as THREE from 'three/webgpu';
import {uniform} from 'three/tsl';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createBreathingRoom} from './createRoom.js';
import {performanceProfile,applyDevicePerformanceDefaults} from '../platform/performanceProfile.js';
import './style.css';

const $=id=>document.getElementById(id),params=new URLSearchParams(location.search);
applyDevicePerformanceDefaults();
const clock=uniform(0),amount=uniform(.75),rolling=uniform(.75),growth=uniform(.85),detail=uniform(performanceProfile.dmtFineDetail?1:0);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let paused=reduced.matches||params.has('still'),comparing=false,elapsed=Number(params.get('still'))||0,speed=1;
const renderer=new THREE.WebGPURenderer({antialias:true,forceWebGL:params.has('webgl')});
renderer.setPixelRatio(Math.min(devicePixelRatio,performanceProfile.maxPixelRatio));
renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.08;$('scene').append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0xa6b3b0);
const camera=new THREE.PerspectiveCamera(49,innerWidth/innerHeight,.05,30);
camera.position.set(-3.3,2.03,4.9);
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,1.45,-.95);
controls.enableDamping=true;controls.enablePan=false;controls.minDistance=3;controls.maxDistance=8;
controls.minPolarAngle=.65;controls.maxPolarAngle=1.7;controls.minAzimuthAngle=-1;controls.maxAzimuthAngle=.5;controls.update();
scene.add(new THREE.HemisphereLight(0xe0edf0,0x6e6556,2.1));
const daylight=new THREE.DirectionalLight(0xfff2dd,2.7);daylight.position.set(-3,4,3);
const shadowSize=performanceProfile.dmtFineDetail?1024:512;
daylight.castShadow=true;daylight.shadow.mapSize.set(shadowSize,shadowSize);daylight.shadow.camera.left=-5;daylight.shadow.camera.right=5;
daylight.shadow.camera.top=5;daylight.shadow.camera.bottom=-3;daylight.shadow.bias=-.0004;daylight.shadow.normalBias=.025;scene.add(daylight);
const room=createBreathingRoom({clock,amount,rolling,growth,detail});scene.add(room.root);
function sync(){
  amount.value=comparing?0:Number($('breath').value);
  rolling.value=comparing?0:Number($('rolling').value);
  growth.value=comparing?0:Number($('growth').value);speed=Number($('pace').value);
  $('breath-value').value=`${Math.round(Number($('breath').value)*100)}%`;
  $('rolling-value').value=`${Math.round(Number($('rolling').value)*100)}%`;
  $('growth-value').value=`${Math.round(Number($('growth').value)*100)}%`;$('pace-value').value=`${speed.toFixed(2)}×`;
  $('pause').textContent=paused?'Resume':'Pause';$('compare').setAttribute('aria-pressed',String(comparing));
}
for(const id of ['breath','rolling','growth','pace'])$(id).addEventListener('input',sync);
function togglePause(){paused=!paused;sync();}
$('pause').addEventListener('click',togglePause);
$('compare').addEventListener('click',()=>{comparing=!comparing;sync();});
$('show-controls').addEventListener('click',()=>{
  const visible=$('controls').hidden;$('controls').hidden=!visible;
  $('show-controls').setAttribute('aria-expanded',String(visible));$('show-controls').querySelector('span').textContent=visible?'−':'+';
});
$('fullscreen').addEventListener('click',async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch{$('status').textContent='Fullscreen is unavailable in this browser';}
});
addEventListener('keydown',e=>{if(e.code==='Space'&&!/INPUT|BUTTON/.test(e.target.tagName)){e.preventDefault();togglePause();}});
reduced.addEventListener('change',e=>{if(e.matches){paused=true;sync();}});
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
sync();
try{
  await renderer.init();await renderer.compileAsync(scene,camera);
  $('status').textContent=`Drag to explore · ${renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2'}`;
  let previous=performance.now();
  renderer.setAnimationLoop(now=>{
    const dt=Math.min((now-previous)/1000,.05);previous=now;
    if(!paused&&!document.hidden)elapsed+=dt*speed;
    clock.value=elapsed;controls.update();renderer.render(scene,camera);
  });
  // Deterministic inspection hook: the same material graph as the live scene.
  window.breathingRoom={renderer,scene,camera,uniforms:{clock,amount,rolling,growth,detail},
    setTime(t){paused=true;elapsed=t;clock.value=t;sync();renderer.render(scene,camera);},
    diagnostics:()=>({backend:renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2',paused,time:clock.value,
      amount:amount.value,rolling:rolling.value,growth:growth.value,detail:detail.value,drawCalls:renderer.info.render.calls,pixelRatio:renderer.getPixelRatio()})};
}catch(error){$('status').textContent=`The room could not start: ${error.message}`;console.error(error);}
