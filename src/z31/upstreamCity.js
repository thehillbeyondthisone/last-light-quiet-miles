import * as THREE from 'three/webgpu';
import {getGltfLoader} from '../world/loaders/createGltfLoaders.js';
import {applyBillboardMaterials} from '../world/billboards/applyBillboardMaterials.js';
import {loadEnvironmentMap,applyEnvironmentMap} from '../world/envMap.js';
import {createScene} from '../world/scene.js';
import {createCloudSky} from '../clouds/createCloudSky.js';
import {FEATURES} from '../world/features.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {createDriveMap} from './driveMap.js';

// Original city/billboard GLBs, meter scale 1. Only a rigid transform places the
// author's starting alley at the seated cockpit. No replacement building model.
export async function createUpstreamCity({scene,renderer,camera}) {
  const loader=getGltfLoader(renderer);
  const [cityGltf,billboardGltf,hdr,sky]=await Promise.all([
    loader.loadAsync('/models/cyberpunk_compressed.glb'),
    loader.loadAsync('/models/billboards.glb'),loadEnvironmentMap(),
    FEATURES.sky&&performanceProfile.cloudSky?createCloudSky(scene,{radius:400,verticalOffset:0}):null,
  ]);
  const frame=new THREE.Group();frame.name='Original Threejs-Punk alley (local evaluation)';
  const yaw=1.349,anchor=new THREE.Vector3(-138.564,-5.4,34.181);
  frame.rotation.y=yaw;frame.position.copy(anchor).applyAxisAngle(new THREE.Vector3(0,1,0),yaw).negate();
  scene.add(frame);
  const city=cityGltf.scene,billboards=billboardGltf.scene;
  city.position.y=billboards.position.y=-20;frame.add(city,billboards);
  frame.updateMatrixWorld(true);
  const billboardSystem=applyBillboardMaterials(billboards);
  applyEnvironmentMap(scene,renderer,hdr,{intensity:.30});
  const lighting=createScene(),moon=lighting.sunLight,fill=lighting.fillLight;
  moon.intensity=5;fill.intensity=.8;moon.shadow.mapSize.set(2048,2048);moon.shadow.needsUpdate=true;
  // All city casters and these lights share the same rigid transform; their
  // cached shadow map stays valid while the finite alley moves past the cockpit.
  frame.add(moon,moon.target,fill,fill.target);renderer.shadowMap.enabled=true;
  scene.traverse(o=>{if(o.isHemisphereLight)o.intensity=.35;});
  scene.background=new THREE.Color(0x080610);scene.fog=new THREE.Fog(0x161323,30,145);
  sky?.updateFromSun({night:1,skyTop:scene.background,skyBottom:scene.fog.color});
  // The city GLB has no street surface; this plane is the road. It covers the whole city
  // footprint (the alley runs past 200 m) and rides in the city frame so pavement moves with
  // the world. UVs scale with size to keep the original 400 m tiling density.
  const cityBox=new THREE.Box3().setFromObject(city),cityCenter=cityBox.getCenter(new THREE.Vector3());
  const groundSize=Math.ceil(Math.max(cityBox.max.x-cityBox.min.x,cityBox.max.z-cityBox.min.z))+20,groundGeometry=new THREE.PlaneGeometry(groundSize,groundSize);
  groundGeometry.attributes.uv.array.forEach((v,i,a)=>a[i]=v*groundSize/400);
  const ground=new THREE.Mesh(groundGeometry,new THREE.MeshStandardMaterial({color:0x2b2932,roughness:.28}));
  ground.rotation.x=-Math.PI/2;ground.position.set(cityCenter.x,.025,cityCenter.z);ground.name='Original wet-ground footprint';scene.add(ground);
  ground.receiveShadow=true;frame.attach(ground);
  const textures=new THREE.TextureLoader();
  const maps={albedo:textures.load('/textures/wet-puddles-albedo.jpg'),roughness:textures.load('/textures/wet-puddles-roughness.jpg'),normal:textures.load('/textures/wet-puddles-normal.jpg'),splash:textures.load('/textures/water-splash.webp')};
  const originalRain=new THREE.Group();originalRain.visible=false;
  const lights=[];
  for(const x of [-.47,.47]) {const light=new THREE.SpotLight(0xd7ddc6,38,70,.30,.65,1.4);light.position.set(x,.75,-1.72);light.target.position.set(x,.05,-24);scene.add(light,light.target);lights.push(light);}
  let low=false,meshCount=0,triangleCount=0,skyTime=0;
  const skyPosition=new THREE.Vector3();
  city.traverse(o=>{if(o.isMesh){meshCount++;triangleCount+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;o.castShadow=true;o.receiveShadow=true;}});
  const t0=performance.now(),driveMap=await createDriveMap({renderer,scene,root:frame,center:new THREE.Vector3(cityCenter.x,0,cityCenter.z),size:groundSize,resolution:1024,debug:new URLSearchParams(location.search).has('debug')}),driveMapMs=performance.now()-t0;
  // The cockpit and XR rig stay at the origin; the city frame takes the inverse of the car's
  // route pose (s.x, s.z, s.heading). Lights and shadow casters share the frame, so the
  // cached shadow map stays valid while the city turns and moves.
  frame.updateMatrix();const base=frame.matrix.clone(),carInverse=new THREE.Matrix4(),turn=new THREE.Matrix4();
  function update(s,dt){
    carInverse.makeTranslation(-s.x,0,-s.z).premultiply(turn.makeRotationY(-s.heading));
    frame.matrix.multiplyMatrices(carInverse,base).decompose(frame.position,frame.quaternion,frame.scale);
    frame.updateMatrixWorld(true);moon.shadow.updateMatrices(moon);billboardSystem.billboard?.update(camera);
    if(sky&&!low){skyTime+=dt;camera.getWorldPosition(skyPosition);sky.update({position:skyPosition},skyTime);}
    lights.forEach(l=>l.intensity=s.lights===2?55:s.lights===1?38:0);
  }
  return {update,mesh:ground,maps,sky,originalRain,isUpstreamCity:true,city,frame,billboards,billboardSystem,loopLength:80,driveMap,driveMapMs,cityBox,
    setQuality(value){low=!!value;sky?.setEnabled(!low);},diagnostics:()=>({actualCity:true,originalScale:1,cityMeshCount:meshCount,cityTriangles:triangleCount,publicAssetsLocalEvaluation:true,route:'full alley, kinematic steering, drive-map collision',driveMap:{cell:driveMap.cell,drivableCells:driveMap.reachable,corridorEnds:driveMap.corridorEnds,buildMs:Math.round(driveMapMs)},videoBillboards:true,cloudSky:!!sky?.mesh.visible,upstreamSplashTexture:true,low})};
}
