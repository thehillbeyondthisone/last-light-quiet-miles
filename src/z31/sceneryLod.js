import * as THREE from 'three/webgpu';

const triangleCount=geometry=>(geometry.index?.count??geometry.attributes.position.count)/3;
const optionsFromUrl=()=>new URLSearchParams(globalThis.location?.search??'');

/** Load the authored distance levels together, sharing their textures/materials. */
export async function loadSceneryLodAsset(loader,source,packed,profile={}){
  const started=performance.now(),enabled=profile.sceneryLod!==false&&optionsFromUrl().get('lod')!=='off';
  let gltf,fallback=false;
  if(enabled){
    try{gltf=await loader.loadAsync(packed);}
    catch(error){
      fallback=true;
      console.warn(`Scenery LOD pack unavailable, loading original scenery: ${packed}`,error.message);
      gltf=await loader.loadAsync(source);
    }
  }else gltf=await loader.loadAsync(source);
  return {root:gltf.scene,asset:enabled&&!fallback?packed:source,loadMs:performance.now()-started,enabled:enabled&&!fallback,fallback};
}

function meshMetadata(mesh){
  let node=mesh;
  while(node){
    if(node.userData.sceneryLodKey!==undefined)return {...node.userData};
    node=node.parent;
  }
  return {...mesh.userData};
}

/** Keep actual authored geometry, UVs and materials; only its distance level changes. */
export function collectSceneryLodSets(root){
  root.updateMatrixWorld(true);
  const sets=new Map();
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const metadata=meshMetadata(mesh),materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(materials.length!==1)throw new Error('Scenery LOD assets must contain one material per primitive');
    const material=materials[0],key=`${metadata.sceneryLodKey??mesh.uuid}/${material.name}`;
    let set=sets.get(key);
    if(!set){set={key,material,metadata,name:metadata.sceneryLodSourceName??mesh.name,levels:[]};sets.set(key,set);}
    const level=metadata.sceneryLodLevel??0;
    const geometry=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    geometry.computeBoundingBox();geometry.computeBoundingSphere();
    set.levels[level]=geometry;
  });
  for(const set of sets.values()){
    if(!set.levels[0])throw new Error(`Missing high scenery level for ${set.key}`);
    set.levels[1]??=set.levels[0];set.levels[2]??=set.levels[1];
  }
  return [...sets.values()];
}

export function sceneryLodLevel(distance,current,mid,far,hysteresis=.1){
  const desired=distance>=far?2:distance>=mid?1:0;
  if(desired===current)return current;
  if(desired>current){
    const threshold=current===0?mid:far;
    return distance>=threshold*(1+hysteresis)?desired:current;
  }
  const threshold=current===2?far:mid;
  return distance<threshold*(1-hysteresis)?desired:current;
}

/** One material batch can draw different authored geometries for every placement. */
export function createSceneryLodBatches({root,parent,placements=[new THREE.Matrix4()],profile={},kind='journey',enabled=true,exclude=()=>false}){
  const sets=collectSceneryLodSets(root).filter(set=>!exclude(set));
  const groups=new Map(),records=[],meshes=[];
  for(const set of sets){
    const skyline=!!set.metadata.distantScenery||/skyline|distant|ship/i.test(set.name);
    // Skyline wrappers and near facades use different music fields in the drive.
    const key=`${set.material.uuid}/${skyline?'skyline':'near'}/${set.metadata.journeyMaterial??''}`;
    if(!groups.has(key))groups.set(key,{material:set.material,skyline,sets:[]});
    groups.get(key).sets.push(set);
  }
  for(const group of groups.values()){
    const unique=[...new Set(group.sets.flatMap(set=>set.levels))];
    const vertices=unique.reduce((total,geometry)=>total+geometry.attributes.position.count,0);
    const indices=unique.reduce((total,geometry)=>total+(geometry.index?.count??0),0);
    const mesh=new THREE.BatchedMesh(group.sets.length*placements.length,vertices,indices,group.material);
    mesh.name=`${kind} / authored scenery ${group.skyline?'skyline':'near'} / ${group.material.name}`;
    mesh.userData={...group.sets[0].metadata,sceneryLodBatch:true};
    if(group.skyline)mesh.userData.journeyChunk='skyline';
    mesh.receiveShadow=true;
    mesh.sortObjects=false;
    const ids=new Map(unique.map(geometry=>[geometry,mesh.addGeometry(geometry)]));
    for(const set of group.sets){
      const geometryIds=set.levels.map(geometry=>ids.get(geometry));
      placements.forEach(matrix=>{
        const id=mesh.addInstance(geometryIds[0]);mesh.setMatrixAt(id,matrix);
        const bounds=set.levels[0].boundingBox.clone().applyMatrix4(matrix),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
        records.push({mesh,id,geometryIds,levels:set.levels,bounds,center,radius:Math.hypot(size.x,size.z)/2,skyline:group.skyline,level:0,visible:true,highTriangles:triangleCount(set.levels[0])});
      });
    }
    mesh.computeBoundingBox();mesh.computeBoundingSphere();parent.add(mesh);meshes.push(mesh);
  }
  // The batches now own copies of the geometry. Release temporary import buffers.
  const originals=new Set();root.traverse(mesh=>{if(mesh.isMesh)originals.add(mesh.geometry);});
  originals.forEach(geometry=>geometry.dispose());
  const temporary=new Set(sets.flatMap(set=>set.levels));temporary.forEach(geometry=>geometry.dispose());
  let low=false;
  const stats={visible:records.length,culled:0,levels:[records.length,0,0],highTriangles:records.reduce((total,record)=>total+record.highTriangles,0),activeTriangles:0,visibleHighTriangles:0};
  function update(state,reach=Infinity){
    const city=kind==='east-port',mid=city?(profile.cityLodMidDistance??45):(profile.sceneryLodMidDistance??120),far=city?(profile.cityLodFarDistance??95):(profile.sceneryLodFarDistance??270);
    stats.visible=0;stats.culled=0;stats.levels.fill(0);stats.activeTriangles=0;stats.visibleHighTriangles=0;
    for(const mesh of meshes)mesh.visible=false;
    for(const record of records){
      const centerDistance=Math.hypot(record.center.x-state.x,record.center.z-state.z);
      const visible=centerDistance<(record.skyline?reach*2.5:reach)+record.radius;
      if(visible!==record.visible){record.mesh.setVisibleAt(record.id,visible);record.visible=visible;}
      if(!visible){stats.culled++;continue;}
      record.mesh.visible=true;
      const dx=Math.max(record.bounds.min.x-state.x,0,state.x-record.bounds.max.x),dz=Math.max(record.bounds.min.z-state.z,0,state.z-record.bounds.max.z);
      const distance=Math.hypot(dx,dz),factor=low||profile.standaloneXR ? .72 : 1;
      const level=enabled?sceneryLodLevel(distance,record.level,mid*factor,far*factor,profile.sceneryLodHysteresis??.1):0;
      if(level!==record.level){record.mesh.setGeometryIdAt(record.id,record.geometryIds[level]);record.level=level;}
      stats.visible++;stats.levels[level]++;stats.activeTriangles+=triangleCount(record.levels[level]);stats.visibleHighTriangles+=record.highTriangles;
    }
    return stats;
  }
  return {meshes,records,sourceTriangles:stats.highTriangles,update,setQuality(value){low=!!value;},
    diagnostics:()=>({enabled,batches:meshes.length,sourceObjects:sets.length,placements:placements.length,
      high:stats.levels[0],mid:stats.levels[1],far:stats.levels[2],visible:stats.visible,culled:stats.culled,
      highTriangles:stats.highTriangles,visibleHighTriangles:stats.visibleHighTriangles,activeTriangles:stats.activeTriangles,
      trianglesSaved:stats.visibleHighTriangles-stats.activeTriangles,triangleBudget:'distance-visible before camera frustum culling',perCameraFrustumCulling:true}),
    dispose(){meshes.forEach(mesh=>{mesh.removeFromParent();mesh.dispose();});}};
}
