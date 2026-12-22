import * as THREE from 'three/webgpu';
import {getGltfLoader} from '../world/loaders/createGltfLoaders.js';
import {createCoastWayfindingPlan} from './coastWayfindingPlan.js';

// Blender supplies every visible surface. Runtime only groups and distance-culls
// the eight stations; no light, simulation texture or render pass is added.
export async function createCoastWayfinding({frame,renderer,layout,profile={}}){
  const plan=createCoastWayfindingPlan(layout);
  let gltf;
  try{gltf=await getGltfLoader(renderer).loadAsync('/journey/coast-wayfinding.glb');}
  catch(error){console.warn('Coast wayfinding could not load',error);return null;}
  const root=new THREE.Group();root.name='Coast / authored night-road wayfinding';root.userData.collisionHeightIgnore=true;
  const groups=new Map(),meshes=[];
  gltf.scene.traverse(object=>{if(object.isMesh)meshes.push(object);});
  for(const mesh of meshes){
    const id=mesh.userData.coastStation;
    if(!id)continue;
    let group=groups.get(id);
    if(!group){group=new THREE.Group();group.name=`Coast / ${id}`;group.userData.collisionHeightIgnore=true;root.add(group);groups.set(id,group);}
    mesh.userData.collisionHeightIgnore=true;mesh.castShadow=false;mesh.receiveShadow=true;group.add(mesh);
  }
  frame.add(root);
  let low=false,clock=1,visible=0;
  const distance=()=>Math.min(low?profile.journeyLowDistance??220:profile.journeyDistance??360,low?180:280);
  function update(state,dt=0){
    clock+=dt;if(clock<.2)return;clock=0;visible=0;
    const reach=distance();
    for(const anchor of [...plan.anchors,...plan.edgeChunks]){
      const group=groups.get(anchor.id);if(!group)continue;
      group.visible=(anchor.x-state.x)**2+(anchor.z-state.z)**2+(anchor.y-(state.roadHeight??0))**2<reach*reach;
      if(group.visible)visible++;
    }
  }
  update({x:.5,z:0,roadHeight:0});
  return {root,plan,parking:plan.parking,update,setQuality(value){low=!!value;clock=1;},
    diagnostics:()=>({authored:'Blender',stations:plan.anchors.filter(a=>groups.has(a.id)).length,edgeChunks:plan.edgeChunks.length,visible,meshBatches:meshes.length,distance:distance(),updateHz:5,extraLights:0,extraPasses:0,heightExcluded:true,parking:{...plan.parking}})};
}
