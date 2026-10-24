import * as THREE from 'three/webgpu';
import {createCollisionHeight} from '../world/weather/createCollisionHeight.js';
import {createCollisionRain} from '../world/weather/createCollisionRain.js';
import {collectCollisionHideObjects} from '../world/weather/collisionHideObjects.js';
import {createGround} from '../world/ground/createGround.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {createOriginalAtmosphereMaps} from './originalAtmosphereMaps.js';
export async function createAtmosphere({scene,renderer,camera,road,reflectionEffect=null}){
  Object.assign(performanceProfile,{collisionRainResolution:256,collisionRainFrameSkip:3,collisionRainCount:750,groundResolutionScale:.5,groundReflectionFrameSkip:3,bloom:false,ao:false,dof:false,lensflare:false,smaa:false});
  const maps={...createOriginalAtmosphereMaps(),...road.maps};
  const groundOptions={size:400,y:.03,uvRepeat:road.isUpstreamCity?14.9:18,textures:maps,fogNear:40,fogFar:180,reflectionStrength:.38,rippleScale:3,rippleNormalStrength:.007,rippleStrength:.016,projectiveReflection:!!road.isUpstreamCity};
  const rightGround=road.isUpstreamCity?createGround(scene,groundOptions):null;
  if(rightGround)rightGround.mesh.visible=false;
  const ground=createGround(scene,{...groundOptions,stereoReflection:rightGround?{texture:rightGround.renderTarget.texture,projection:rightGround.uniforms.reflectionProjection}:null});
  // Reuse upstream wet material on the road geometry; avoid covering sidewalks.
  ground.mesh.visible=false;road.mesh.material.dispose();road.mesh.material=ground.material;
  const height=createCollisionHeight({scene,renderer,width:64,height:96,resolution:256,cameraHeight:road.isUpstreamCity?120:50,depth:road.isUpstreamCity?160:80});
  const rain=await createCollisionRain({scene,renderer,camera,collisionHeight:height,count:750,rainArea:{width:30,height:54},splashTexture:maps.splash});
  rain.setFallSpeed(.20);rain.setOpacity(.28);rain.setSplashOpacity(.16);rain.setSplashSize(.75);
  road.originalRain.visible=false;
  const proxy=new THREE.PerspectiveCamera(),rotation=new THREE.Quaternion();let low=false,heightUpdates=0,frames=0,reflectionEye=0;const reflectionUpdates=[0,0];
  const hide=collectCollisionHideObjects({rain,sky:road.sky});
  scene.traverse(o=>{if(o.isSprite||o.isLine||(o.material?.transparent&&o.material!==ground.material))hide.push(o);});
  function update(s,dt){
    frames++;ground.update(dt);ground.setRippleAmount(s.rain&&!low?1:0);rain.setEnabled(s.rain&&!low);road.originalRain.visible=false;
    if(renderer.xr.isPresenting){const eyes=renderer.xr.getCamera().cameras;if(eyes.length===2){proxy.position.setFromMatrixPosition(eyes[0].matrixWorld);proxy.position.add(new THREE.Vector3().setFromMatrixPosition(eyes[1].matrixWorld)).multiplyScalar(.5);rotation.setFromRotationMatrix(eyes[0].matrixWorld);proxy.quaternion.copy(rotation);}}
    else{camera.getWorldPosition(proxy.position);camera.getWorldQuaternion(proxy.quaternion);}
    proxy.updateMatrixWorld(true);
    if(s.rain&&!low){height.update({camera:proxy,hideObjects:hide});if(frames%3===0)heightUpdates++;rain.update(dt,proxy);}
    const stereo=renderer.xr.isPresenting&&!!rightGround;
    ground.setReflectionEnabled(!low&&(!renderer.xr.isPresenting||stereo));rightGround?.setReflectionEnabled(!low);
    ground.uniforms.stereoReflection.value=stereo?1:0;
    if(!low&&(!renderer.xr.isPresenting||(stereo&&frames%4===1))){
      scene.updateMatrixWorld(true);const wasVisible=road.mesh.visible,wasXR=renderer.xr.enabled;road.mesh.visible=false;
      try{
        renderer.xr.enabled=false;
        reflectionEffect?.beginReflection();
        if(stereo){const eyes=renderer.xr.getCamera().cameras;if(eyes.length===2){const eye=reflectionEye++%2;(eye?rightGround:ground).updateReflection(renderer,eyes[eye],{allowXR:true,force:true,resolutionScale:.35});reflectionUpdates[eye]++;}}
        else ground.updateReflection(renderer,camera);
      }finally{reflectionEffect?.endReflection();renderer.xr.enabled=wasXR;road.mesh.visible=wasVisible;ground.mesh.visible=false;if(rightGround)rightGround.mesh.visible=false;}
    }
  }
  async function readRainSnapshot(){
    const [bytes,pixels]=await Promise.all([renderer.getArrayBufferAsync(rain.positionAttribute),renderer.readRenderTargetPixelsAsync(height.renderTarget,0,0,256,256)]);
    const positions=Array.from(new Float32Array(bytes)),floorY=Array.from(pixels).filter((_,i)=>i%4===1).map(v=>pixels instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v);
    return {positions,floorY,center:[height.collision.position.x,height.collision.position.z],area:[height.collision.width,height.collision.height],pixelType:pixels.constructor.name};
  }
  async function readReflectionSnapshot(){
    const targets=[ground,rightGround].filter(Boolean),captures=[];
    for(const g of targets){const rt=g.renderTarget,pixels=await renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);captures.push({width:rt.width,height:rt.height,projection:g.uniforms.reflectionProjection.value.toArray(),pixels:Array.from(pixels).map(v=>pixels instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v)});}
    return captures;
  }
  return {update,setQuality:value=>{low=value;},readRainSnapshot,readReflectionSnapshot,rain,height,ground,rightGround,diagnostics:()=>({upstreamRain:true,upstreamRippleGraph:true,dropCount:rain.params.count,heightResolution:256,heightFrameSkip:3,heightUpdates,reflectionResolutionScale:renderer.xr.isPresenting?.35:.5,reflectionFrameSkip:renderer.xr.isPresenting?4:3,reflectionActive:!low&&(!renderer.xr.isPresenting||!!rightGround),reflectionInXR:!!rightGround,reflectionMode:rightGround?'per-eye world-projected planar':'desktop screen UV',reflectionUpdates:[...reflectionUpdates],publicAssetsUsed:road.isUpstreamCity?{models:2,pavementMaps:3,hdri:1,videoPool:6,scope:'local evaluation only'}:0,useDedicatedPass:rain.useDedicatedPass,simulationFramebufferAdapter:!!window.__xrDevice})};
}
