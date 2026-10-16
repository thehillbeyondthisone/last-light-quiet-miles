import * as THREE from 'three/webgpu';
import {getGltfLoader} from '../world/loaders/createGltfLoaders.js';
import {applyBillboardMaterials} from '../world/billboards/applyBillboardMaterials.js';
import {loadEnvironmentMap,applyEnvironmentMap} from '../world/envMap.js';
import {createScene} from '../world/scene.js';

// Original city/billboard GLBs, meter scale 1. Only a rigid transform places the
// author's starting alley at the seated cockpit. No replacement building model.
export async function createUpstreamCity({scene,renderer,camera}) {
  const loader=getGltfLoader(renderer);
  const [cityGltf,billboardGltf,hdr]=await Promise.all([
    loader.loadAsync('/models/cyberpunk_compressed.glb'),
    loader.loadAsync('/models/billboards.glb'),loadEnvironmentMap(),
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
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(400,400),new THREE.MeshStandardMaterial({color:0x2b2932,roughness:.28}));
  ground.rotation.x=-Math.PI/2;ground.position.y=.025;ground.name='Original wet-ground footprint';scene.add(ground);
  ground.receiveShadow=true;
  const textures=new THREE.TextureLoader();
  const maps={albedo:textures.load('/textures/wet-puddles-albedo.jpg'),roughness:textures.load('/textures/wet-puddles-roughness.jpg'),normal:textures.load('/textures/wet-puddles-normal.jpg')};
  const sky={mesh:null};
  const originalRain=new THREE.Group();originalRain.visible=false;
  const lights=[];
  for(const x of [-.47,.47]) {const light=new THREE.SpotLight(0xd7ddc6,38,70,.30,.65,1.4);light.position.set(x,.75,-1.72);light.target.position.set(x,.05,-24);scene.add(light,light.target);lights.push(light);}
  let low=false,meshCount=0,triangleCount=0;
  city.traverse(o=>{if(o.isMesh){meshCount++;triangleCount+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;o.castShadow=true;o.receiveShadow=true;}});
  // Keep motion modest inside the real finite alley; extension can come later.
  const basePosition=frame.position.clone(),forward=new THREE.Vector3(0,0,1);
  function update(s,dt){
    const progress=(s.travel%80),offset=progress<40?progress:80-progress;
    frame.position.copy(basePosition).addScaledVector(forward,offset);frame.position.x-=s.lane;
    frame.updateMatrixWorld(true);moon.shadow.updateMatrices(moon);billboardSystem.billboard?.update(camera);
    lights.forEach(l=>l.intensity=s.lights===2?55:s.lights===1?38:0);
  }
  return {update,mesh:ground,maps,sky,originalRain,isUpstreamCity:true,city,frame,billboards,billboardSystem,loopLength:80,
    setQuality(value){low=value;},diagnostics:()=>({actualCity:true,originalScale:1,cityMeshCount:meshCount,cityTriangles:triangleCount,publicAssetsLocalEvaluation:true,route:'40m alley preview, mirrored return; no driving collision',videoBillboards:true,low})};
}
