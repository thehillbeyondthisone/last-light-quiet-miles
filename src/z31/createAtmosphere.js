import * as THREE from 'three/webgpu';
import {createCollisionHeight} from '../world/weather/createCollisionHeight.js';
import {createCollisionRain} from '../world/weather/createCollisionRain.js';
import {collectCollisionHideObjects} from '../world/weather/collisionHideObjects.js';
import {createGround} from '../world/ground/createGround.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {createOriginalAtmosphereMaps} from './originalAtmosphereMaps.js';
import {createRoadWeather} from './roadWeather.js';
import {rainIntensity} from './driveWeather.js';
export async function createAtmosphere({scene,renderer,camera,road,reflectionEffect=null}){
  Object.assign(performanceProfile,{collisionRainResolution:256,collisionRainFrameSkip:3,bloom:false,ao:false,dof:false,lensflare:false,smaa:false});
  if(!performanceProfile.standaloneXR)Object.assign(performanceProfile,{groundResolutionScale:.5,groundReflectionFrameSkip:3});
  const maps={...createOriginalAtmosphereMaps(),...road.maps};
  const projectiveReflection=road.projectiveReflection??!!road.isUpstreamCity;
  const groundOptions={size:400,y:.03,uvRepeat:road.isUpstreamCity?14.9:18,textures:maps,fogNear:40,fogFar:180,reflectionStrength:.38,rippleScale:3,rippleNormalStrength:.007,rippleStrength:.016,projectiveReflection,...road.groundOptions,roadDetail:true,roadSurfaceAttributes:road.mesh.geometry.hasAttribute('surfaceUV')};
  const rightGround=projectiveReflection?createGround(scene,groundOptions):null;
  if(rightGround)rightGround.mesh.visible=false;
  const ground=createGround(scene,{...groundOptions,stereoReflection:rightGround?{texture:rightGround.renderTarget.texture,projection:rightGround.uniforms.reflectionProjection}:null});
  // Reuse upstream wet material on the road geometry; avoid covering sidewalks.
  ground.mesh.visible=false;road.mesh.material.dispose();road.mesh.material=ground.material;
  reflectionEffect?.bindGround?.(ground.material);
  const height=createCollisionHeight({scene,renderer,width:64,height:96,resolution:256,cameraHeight:projectiveReflection?120:50,depth:projectiveReflection?160:80});
  // Concentrate the bounded pool around the seated view instead of spending
  // most drops high above the windshield. Roof respawns still clear geometry.
  const rain=await createCollisionRain({scene,renderer,camera,collisionHeight:height,count:performanceProfile.driveRainCount,rainArea:{width:24,height:48},spawnHeight:12,splashTexture:maps.splash,useDedicatedPass:!road.isYokohama&&!performanceProfile.standaloneXR});
  const rainCapacity=rain.params.count;
  rain.setFallSpeed(.13);rain.setOpacity(.56);rain.setSplashOpacity(.26);rain.setSplashSize(.85);
  const roadWeather=createRoadWeather(scene);
  road.originalRain.visible=false;
  const proxy=new THREE.PerspectiveCamera(),rotation=new THREE.Quaternion(),rightEyePosition=new THREE.Vector3();let low=false,heightUpdates=0,frames=0,reflectionEye=0,weatherTime=0;const reflectionUpdates=[0,0];
  const hide=collectCollisionHideObjects({rain,sky:road.sky});
  scene.traverse(o=>{if(o.userData?.collisionHeightIgnore||o.isSprite||o.isLine||(o.material?.transparent&&o.material!==ground.material))hide.push(o);});
  function update(s,dt){
    const storm=rainIntensity(s),raining=storm>0;
    frames++;ground.update(dt);ground.setRippleAmount(raining?storm:0);rain.setEnabled(raining);road.originalRain.visible=false;
    // Reuse the preallocated GPU pool; the amount changes real draw density
    // without rebuilding buffers or introducing work when the slider moves.
    rain.setDropCount(raining?Math.round(rainCapacity*storm*(low?.5:1)):0);
    ground.uniforms.roadWetness.value=s.roadWetness??.88;
    if(rightGround)rightGround.uniforms.roadWetness.value=ground.uniforms.roadWetness.value;
    // Density is already controlled by the draw count; avoid applying the
    // shader's stochastic presence mask a second time (quadratic drizzle).
    rain.setIntensity(1);
    rain.setSplashOpacity(.26*storm);
    const cos=Math.cos(s.heading||0),sin=Math.sin(s.heading||0),wx=s.weatherWindX||0,wz=s.weatherWindZ||0;
    rain.setWind(wx*cos-wz*sin,wx*sin+wz*cos+(s.speed||0)/3.6);
    rain.setSurfaceVelocity(0,(s.speed||0)/3.6);
    weatherTime+=dt;roadWeather.update(s,dt,weatherTime);
    if(renderer.xr.isPresenting){const eyes=renderer.xr.getCamera().cameras;if(eyes.length===2){proxy.position.setFromMatrixPosition(eyes[0].matrixWorld);proxy.position.add(rightEyePosition.setFromMatrixPosition(eyes[1].matrixWorld)).multiplyScalar(.5);rotation.setFromRotationMatrix(eyes[0].matrixWorld);proxy.quaternion.copy(rotation);}}
    else{camera.getWorldPosition(proxy.position);camera.getWorldQuaternion(proxy.quaternion);}
    proxy.updateMatrixWorld(true);
    if(raining){if(height.update({camera:proxy,hideObjects:hide,frame:frames}))heightUpdates++;rain.update(dt,proxy);}
    const stereo=renderer.xr.isPresenting&&!!rightGround;
    ground.setReflectionEnabled(!low&&(!renderer.xr.isPresenting||stereo));rightGround?.setReflectionEnabled(!low);
    ground.uniforms.stereoReflection.value=stereo?1:0;
    // At the desktop three-frame cadence, the height map runs on frame 0,
    // the rear mirror on 1 and the pavement mirror on 2.
    const skip=Math.max(1,performanceProfile.groundReflectionFrameSkip);
    const reflectionDue=renderer.xr.isPresenting?stereo&&frames%performanceProfile.xrReflectionFrameSkip===1:frames%skip===2%skip;
    if(!low&&reflectionDue){
      const wasVisible=road.mesh.visible,wasXR=renderer.xr.enabled;road.mesh.visible=false;
      try{
        renderer.xr.enabled=false;
        reflectionEffect?.beginReflection();
        if(stereo){const eyes=renderer.xr.getCamera().cameras;if(eyes.length===2){const eye=reflectionEye++%2;(eye?rightGround:ground).updateReflection(renderer,eyes[eye],{allowXR:true,force:true,resolutionScale:performanceProfile.xrReflectionResolutionScale});reflectionUpdates[eye]++;}}
        else ground.updateReflection(renderer,camera,{force:true});
      }finally{reflectionEffect?.endReflection();renderer.xr.enabled=wasXR;road.mesh.visible=wasVisible;ground.mesh.visible=false;if(rightGround)rightGround.mesh.visible=false;}
    }
  }
  async function readRainSnapshot(){
    const [bytes,pixels]=await Promise.all([renderer.getArrayBufferAsync(rain.positionAttribute),renderer.readRenderTargetPixelsAsync(height.renderTarget,0,0,256,256)]);
    const packed=new Float32Array(bytes);
    const positions=Array.from(rain.positionAttribute.itemSize===4?packed.filter((_,i)=>i%4!==3):packed),floorY=Array.from(pixels).filter((_,i)=>i%4===1).map(v=>pixels instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v);
    return {positions,floorY,center:[height.collision.position.x,height.collision.position.z],area:[height.collision.width,height.collision.height],pixelType:pixels.constructor.name};
  }
  async function readReflectionSnapshot(){
    const targets=[ground,rightGround].filter(Boolean),captures=[];
    for(const g of targets){const rt=g.renderTarget,pixels=await renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);captures.push({width:rt.width,height:rt.height,projection:g.uniforms.reflectionProjection.value.toArray(),pixels:Array.from(pixels).map(v=>pixels instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v)});}
    return captures;
  }
  return {update,excludeFromHeight:(...objects)=>hide.push(...objects),setQuality:value=>{low=value;roadWeather.setQuality(value);},readRainSnapshot,readReflectionSnapshot,rain,height,ground,rightGround,roadWeather,diagnostics:()=>({upstreamRain:true,upstreamRippleGraph:true,dropCount:rain.params.count,rain:rain.diagnostics(),heightResolution:256,heightFrameSkip:performanceProfile.collisionRainFrameSkip,heightUpdates,reflectionResolutionScale:renderer.xr.isPresenting?performanceProfile.xrReflectionResolutionScale:performanceProfile.groundResolutionScale,reflectionFrameSkip:renderer.xr.isPresenting?performanceProfile.xrReflectionFrameSkip:performanceProfile.groundReflectionFrameSkip,reflectionActive:!low&&(!renderer.xr.isPresenting||!!rightGround),reflectionInXR:!!rightGround,reflectionMode:rightGround?'per-eye world-projected planar':'desktop screen UV',reflectionUpdates:[...reflectionUpdates],roadWeather:roadWeather.diagnostics(),wetRoadDetail:true,rainPassResolutionScale:performanceProfile.rainPassResolutionScale,publicAssetsUsed:road.isUpstreamCity?{models:2,pavementMaps:3,hdri:1,videoPool:6,scope:'local evaluation only'}:0,useDedicatedPass:rain.useDedicatedPass,simulationFramebufferAdapter:!!window.__xrDevice})};
}
