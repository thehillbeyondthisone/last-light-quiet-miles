import * as THREE from 'three/webgpu';
import {cabinScreen} from './cabinDisplays.js';
import {accessoryPower} from './state.js';
import {texture,uv,uniform,positionView,materialNormal,faceDirection} from 'three/tsl';
import {deinterleaveGeometry} from 'three/addons/utils/BufferGeometryUtils.js';
import {mergeCockpitGeometries} from './cockpitGeometry.js';
import {createCockpitMaterials,applyMetricUV} from './cockpitMaterials.js';
import {createWindshield} from './windshield.js';
import {WINDSHIELD} from './windshieldModel.js';
import {HEIGHT_PROXY_LAYER} from '../world/weather/createCollisionHeight.js';
import {beam,canvasTexture} from './visuals.js';

export const MASTER_CONTROL_LABELS={
  horn:'Horn',tape:'Play or pause tape · P',band:'AM / FM band',seek:'Seek station',volDown:'Volume down',volUp:'Volume up',
  cruise:'Cruise on / resume · C',cruiseUp:'Cruise speed up',cruiseSet:'Set cruise speed',lights:'Headlights · L',hazards:'Hazard lights · H',
  defrost:'Windscreen demister',dimmer:'Instrument brightness',wipers:'Wiper speed · V',climateAuto:'Automatic climate',fanOff:'Fan off',fanLo:'Fan low',fanHi:'Fan high',fan:'Fan speed',
  tempDown:'Temperature down',tempUp:'Temperature up',recirc:'Recirculate cabin air',ventC:'Center vents',ignition:'Ignition · I',clockMode:'Clock / drive timer',clockReset:'Reset drive timer',
  swapTape:'Swap tape',muted:'Mute audio',tuneDown:'Tune down',tuneUp:'Tune up',tapeRew:'Tape rewind',tapeFF:'Tape fast forward',
  bassDown:'Bass down',bassUp:'Bass up',trebleDown:'Treble down',trebleUp:'Treble up',balL:'Balance left',balR:'Balance right',
  park:'Park · Space',gearR:'Reverse',gearN:'Neutral',gearD:'Drive',gear2:'Hold second gear',gear1:'Hold first gear',
  windowDriver:'Driver window',window:'Passenger window',doorL:'Driver door',doorR:'Passenger door',locked:'Door locks',mirrorDim:'Rear-view mirror day / night',mapLight:'Cabin lamp',
  bodyUp:'Bodysonic level up',bodyDown:'Bodysonic level down',visorL:'Driver sun visor',visorR:'Passenger sun visor',ttopL:'Remove / refit driver T-top',ttopR:'Remove / refit passenger T-top',glovebox:'Glovebox · B',
};

// GLTFLoader clones a Texture per material slot (texCoord 1, KHR_texture_transform), and the renderer uploads
// every Texture object separately even when they share one image: 22 baked images became 186 uploads (~1 GB).
// Keep one canonical Texture per image + sampling state and point every slot at it.
const TEXTURE_SLOTS=['map','normalMap','aoMap','roughnessMap','metalnessMap','emissiveMap','alphaMap','bumpMap','lightMap','clearcoatMap','clearcoatNormalMap','clearcoatRoughnessMap','specularColorMap','specularIntensityMap','sheenColorMap','sheenRoughnessMap','transmissionMap','thicknessMap','iridescenceMap','anisotropyMap'];
export function shareMasterTextures(model){
  const canonical=new Map();let before=0;const after=new Set();
  const key=t=>[t.source?.uuid,t.channel,t.colorSpace,t.offset.x,t.offset.y,t.repeat.x,t.repeat.y,t.rotation,t.center.x,t.center.y,t.wrapS,t.wrapT,t.flipY,t.minFilter,t.magFilter,t.anisotropy,t.generateMipmaps].join('|');
  model.traverse(mesh=>{if(!mesh.isMesh)return;for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])for(const slot of TEXTURE_SLOTS){
    const t=m?.[slot];if(!t?.isTexture||!t.source)continue;before++;
    const k=key(t);if(!canonical.has(k))canonical.set(k,t);
    const c=canonical.get(k);if(c!==t){m[slot]=c;m.needsUpdate=true;}after.add(c);}});
  return{slots:before,textures:after.size};
}

// Baked cabin atlases and grain tiles arrive at desktop size (1024/512). A profile scale below 1 (Quest:
// cabinTextureScale .5) resizes each image once after loading, quartering its GPU memory. No extra passes.
export async function scaleMasterTextures(model,scale=1){
  if(!(scale<1)||typeof createImageBitmap!=='function')return{scaled:0,scale};
  // glTF texture-transform clones share one Source: resize each Source exactly once, then flag every user.
  const sources=new Map();
  model.traverse(mesh=>{if(!mesh.isMesh)return;for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])
    for(const key of ['map','normalMap','aoMap','roughnessMap','metalnessMap']){const t=m?.[key];if(!t?.source)continue;
      if(!sources.has(t.source))sources.set(t.source,new Set());sources.get(t.source).add(t);}});
  let images=0,scaled=0;
  for(const [source,users] of sources){
    const image=source.data;
    if(!(image?.width>=256))continue;
    source.data=await createImageBitmap(image,{resizeWidth:Math.round(image.width*scale),resizeHeight:Math.round(image.height*scale),resizeQuality:'high'});
    source.needsUpdate=true;images++;
    for(const t of users){t.needsUpdate=true;scaled++;}
  }
  return{scaled,images,scale};
}

// Seat leather folds. glTF has one normal slot (the tiling grain on UV0), so the large crease bump from the Blender
// source material ships as a slope map on the seats bake atlas (UV1), written by bake_z31_zone.py crease_slope().
// R/G hold dH/du and dH/dv (glTF V-down) in noise units per UV unit over +/-SEAT_CREASE_SLOPE_RANGE; 0.5 is flat.
// Slopes rather than heights: one sample, bilinear-smooth up close, and chart borders cannot invent a fold.
export const SEAT_CREASE_URL='/models/z31-seats-crease.png';
export const SEAT_CREASE_SLOPE_RANGE=112;            // must match CREASE_SLOPE_RANGE in authoring/bake_z31_zone.py
// Metres of relief per noise unit. The Blender source reads as 4 mm x 0.3 strength (~1.2 mm); the night cabin
// needs about three times that before the folds catch the street light.
export const SEAT_CREASE_DEPTH=.0035;
export const isMasterSeatLeather=m=>m?.userData?.z31_baked_from==='Z31 seat leather'&&m.userData.z31_zone==='seats';

export async function loadMasterSeatCrease(url=SEAT_CREASE_URL,scale=1,loader=new THREE.TextureLoader()){
  let map;
  try{map=await loader.loadAsync(url);}catch(error){console.warn('Seat crease map unavailable; seats keep their grain only',error);return null;}
  if(scale<1&&typeof createImageBitmap==='function'&&map.image?.width>=256){
    const image=map.image;map.image=await createImageBitmap(image,{resizeWidth:Math.round(image.width*scale),resizeHeight:Math.round(image.height*scale),resizeQuality:'high'});
  }
  map.name='Z31 seat crease slope';map.flipY=false;map.colorSpace=THREE.NoColorSpace;map.channel=1;
  map.wrapS=map.wrapT=THREE.ClampToEdgeWrapping;map.anisotropy=4;map.needsUpdate=true;
  return map;
}

// Replace the seats-zone seat leather with a physical node material (keeps its clearcoat) whose normal is the
// grain normal perturbed by the crease slope (Mikkelsen surface gradient, same frame as cabinBreathing).
// Must run before batchMasterStatics and before createCabinBreathing, which chains on material.normalNode.
export function applyMasterSeatCreases(model,map,{depth=SEAT_CREASE_DEPTH}={}){
  const amount=uniform(depth),converted=new Map();
  if(!map)return{materials:0,meshes:0,amount};
  const convert=source=>{
    if(converted.has(source))return converted.get(source);
    const material=source.isNodeMaterial?source.clone():new (source.isMeshPhysicalMaterial?THREE.MeshPhysicalNodeMaterial:THREE.MeshStandardNodeMaterial)().copy(source);
    const st=uv(1),slope=texture(map,st).xy.mul(2).sub(1).mul(amount.mul(SEAT_CREASE_SLOPE_RANGE));
    const dHdx=slope.dot(st.dFdx()),dHdy=slope.dot(st.dFdy());
    const n=(material.normalNode||materialNormal).normalize(),dx=positionView.dFdx(),dy=positionView.dFdy();
    const r1=dy.cross(n),r2=n.cross(dx),det=dx.dot(r1).mul(faceDirection);
    material.normalNode=n.mul(det.abs()).sub(r1.mul(dHdx).add(r2.mul(dHdy)).mul(det.sign())).normalize();
    material.userData.seatCrease=true;              // a flag only: clone() JSON-copies userData
    converted.set(source,material);return material;
  };
  let meshes=0;
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const list=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(!list.some(isMasterSeatLeather))return;
    mesh.material=Array.isArray(mesh.material)?list.map(m=>isMasterSeatLeather(m)?convert(m):m):convert(mesh.material);meshes++;
  });
  return{materials:converted.size,meshes,amount};
}

export function finishMasterMaterials(model){
  const maps=createCockpitMaterials(),glass=new Map(),fallbacks=new Map();
  let mapped=0,panes=0,authored=0;
  const textureSlots=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','bumpMap','lightMap'];
  const hasTextures=material=>Object.entries(material).some(([name,value])=>name!=='envMap'&&(name==='map'||name.endsWith('Map'))&&value?.isTexture);
  function fallback(material,channel){
    const key=material.uuid+':'+channel;
    if(!fallbacks.has(key)){
      const copy=material.clone();
      for(const slot of textureSlots)if(copy[slot]){copy[slot]=copy[slot].clone();copy[slot].channel=channel;}
      fallbacks.set(key,copy);
    }
    return fallbacks.get(key);
  }
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const before=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    const isGlass=/^ROOF_.*_glass$|^SHELL_(?:windscreen|ttop_glass)/.test(mesh.name);
    if(isGlass){
      mesh.userData.collisionHeightIgnore=true;panes++;
      if(!before.some(hasTextures)){
        const roof=/ttop/.test(mesh.name),kind=roof?'roof':'window';
        if(!glass.has(kind))glass.set(kind,new THREE.MeshBasicMaterial({name:'Master '+kind+' glass',color:0x8aaebc,transparent:true,opacity:roof?.20:.045,depthWrite:false,side:THREE.DoubleSide}));
        mesh.material=glass.get(kind);return;
      }
    }
    const replacement=material=>{
      // A baked/exported material owns its textures and UVs. Only untextured
      // authoring placeholders receive the procedural preview library.
      if(hasTextures(material)){authored++;return material;}
      const name=material.name.toLowerCase();
      if(/padded vinyl/.test(name))return maps.vinyl;
      if(/leather/.test(name))return maps.leather;
      if(/carpet|headliner cloth/.test(name))return maps.carpet;
      if(/moulded plastic|molded plastic/.test(name))return maps.plastic;
      return material;
    };
    const after=before.map(replacement);
    if(after.some((material,index)=>material!==before[index])){
      mesh.geometry=mesh.geometry.clone();
      const channels=['uv','uv1','uv2','uv3'],channel=channels.findIndex(name=>!mesh.geometry.attributes[name]);
      if(channel>=0){
        const metric=mesh.geometry.clone();
        metric.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(metric.attributes.position.count*2),2));
        applyMetricUV(metric);mesh.geometry.setAttribute(channels[channel],metric.attributes.uv.clone());metric.dispose();
        after.forEach((material,index)=>{if(material!==before[index])after[index]=fallback(material,channel);});
        mesh.material=Array.isArray(mesh.material)?after:after[0];mapped++;
      }
    }
    for(const material of after){
      material.side=THREE.DoubleSide;
      if(material.transmission>0){material.transmission=0;material.transparent=true;material.opacity=.08;material.depthWrite=false;material.roughness=.08;}
    }
  });
  return{materials:maps,mappedMeshes:mapped,glassPanes:panes,authoredMaterials:authored};
}

// Hinges and axes are authored beside the controls in Blender. Angles remain
// estimated visual feedback; their action mapping is documented in the backlog.
export function createMasterControlMotion(model){
  const controls=[];
  model.traverse(node=>{
    const spec=node.userData.masterControlMotion;
    if(!spec)return;
    // Blender axes (+Z up, +Y forward) become glTF (+Y up, -Z forward).
    const axis=new THREE.Vector3(spec.axis[0],spec.axis[2],-spec.axis[1]).normalize();
    controls.push({node,spec,axis,rest:node.quaternion.clone(),angle:0});
  });
  const turn=new THREE.Quaternion();
  return{roots:controls.map(control=>control.node),update(state,dt){
    for(const control of controls){
      const {node,spec,axis,rest}=control;
      let value=state[spec.state];
      if(spec.state==='tuning')value=state.band==='AM'?((state.AM??760)-530)/1180:((state.FM??94.7)-87.9)/20;
      const amount=spec.kind==='boolean'?(value?1:0):Math.max(0,Math.min(1,Number(value??spec.default??0)/(spec.max??1)));
      const target=spec.minAngle+(spec.maxAngle-spec.minAngle)*amount;
      control.angle+=(target-control.angle)*Math.min(1,dt*12);
      node.quaternion.copy(rest).multiply(turn.setFromAxisAngle(axis,control.angle));
    }
  },diagnostics:()=>Object.fromEntries(controls.map(({node,angle})=>[node.name,angle]))};
}

function triangleSubset(source,indices,materialIds){
  const result=new THREE.BufferGeometry();
  for(const [name,attribute] of Object.entries(source.attributes)){
    const values=new attribute.array.constructor(indices.length*attribute.itemSize);
    const stride=attribute.isInterleavedBufferAttribute?attribute.data.stride:attribute.itemSize,offset=attribute.isInterleavedBufferAttribute?attribute.offset:0;
    indices.forEach((vertex,index)=>{for(let n=0;n<attribute.itemSize;n++)values[index*attribute.itemSize+n]=attribute.array[vertex*stride+offset+n];});
    result.setAttribute(name,new THREE.BufferAttribute(values,attribute.itemSize,attribute.normalized));
  }
  let start=0;
  for(let i=1;i<=materialIds.length;i++)if(i===materialIds.length||materialIds[i]!==materialIds[start]){
    result.addGroup(start*3,(i-start)*3,materialIds[start]);start=i;
  }
  result.computeBoundingBox();result.computeBoundingSphere();return result;
}

export function openMasterGlovebox(model,latch,material){
  const body=model.getObjectByName('DASH_body');
  if(!body?.isMesh||!latch)return 0;
  model.updateMatrixWorld(true);
  const center=model.worldToLocal(new THREE.Box3().setFromObject(latch).getCenter(new THREE.Vector3()));
  const source=body.geometry.index?body.geometry.toNonIndexed():body.geometry.clone(),p=source.attributes.position;
  const transform=new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(body.matrixWorld);
  const vertices=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()],normal=new THREE.Vector3(),edge=new THREE.Vector3(),mid=new THREE.Vector3();
  const indices=[],materials=[];let groupIndex=0,removed=0;
  for(let offset=0;offset<p.count;offset+=3){
    while(groupIndex+1<source.groups.length&&offset>=source.groups[groupIndex].start+source.groups[groupIndex].count)groupIndex++;
    mid.set(0,0,0);
    vertices.forEach((v,i)=>{v.fromBufferAttribute(p,offset+i).applyMatrix4(transform);mid.add(v);});mid.multiplyScalar(1/3);
    normal.copy(vertices[1]).sub(vertices[0]).cross(edge.copy(vertices[2]).sub(vertices[0])).normalize();
    const opening=Math.abs(mid.x-center.x)<.174&&mid.y>center.y-.112&&mid.y<center.y+.022&&normal.z>.3;
    if(opening){removed++;continue;}
    indices.push(offset,offset+1,offset+2);materials.push(source.groups[groupIndex]?.materialIndex||0);
  }
  if(removed){
    const original=body.geometry;body.geometry=triangleSubset(source,indices,materials);original.dispose();
    const cavity=new THREE.Mesh(new THREE.BoxGeometry(.346,.132,.06),material);
    cavity.name='Master glovebox dark inner cavity';cavity.position.set(center.x,center.y-.045,center.z-.034);model.add(cavity);
  }
  source.dispose();return removed;
}

// Preserve each original material group while extracting the door skin between
// the authored Boolean shut lines. The source mesh's other panels stay in place.
export function splitMasterDoorSkins(body,model){
  if(!body)return[];
  if(!body.isMesh){
    // A multi-primitive glTF node becomes a Group in GLTFLoader. Keep one
    // moving skin root per door while extracting all of its material pieces.
    const source=[];body.traverse(mesh=>{if(mesh.isMesh)source.push(mesh);});
    const groups=Object.fromEntries(['L','R'].map(side=>{const group=new THREE.Group();group.name='MASTER_door_skin_'+side;body.parent.add(group);return[side,group];}));
    for(const mesh of source)for(const piece of splitMasterDoorSkins(mesh,model)){
      const side=piece.name.endsWith('_L')?'L':'R',group=groups[side];
      model.updateMatrixWorld(true);group.attach(piece);piece.name=group.name+'_part_'+group.children.length;
    }
    for(const group of Object.values(groups))if(!group.children.length)group.removeFromParent();
    return Object.values(groups).filter(group=>group.children.length);
  }
  model.updateMatrixWorld(true);
  const source=body.geometry.index?body.geometry.toNonIndexed():body.geometry.clone();
  const p=source.attributes.position,point=new THREE.Vector3(),transform=new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(body.matrixWorld);
  const buckets=[[],[],[]],materials=[[],[],[]];
  let groupIndex=0;
  for(let offset=0;offset<p.count;offset+=3){
    while(groupIndex+1<source.groups.length&&offset>=source.groups[groupIndex].start+source.groups[groupIndex].count)groupIndex++;
    point.set(0,0,0);
    for(let vertex=offset;vertex<offset+3;vertex++)point.add(new THREE.Vector3().fromBufferAttribute(p,vertex).applyMatrix4(transform));
    point.multiplyScalar(1/3);
    const door=point.z>.659&&point.z<1.878&&point.y>.19&&point.y<.885&&Math.abs(point.x)>.55;
    const bucket=door?(point.x<0?1:2):0;
    buckets[bucket].push(offset,offset+1,offset+2);
    materials[bucket].push(source.groups[groupIndex]?.materialIndex||0);
  }
  if(!buckets[1].length||!buckets[2].length){source.dispose();return[];}
  const doors=[];
  for(const [bucket,side] of [[1,'L'],[2,'R']]){
    const mesh=new THREE.Mesh(triangleSubset(source,buckets[bucket],materials[bucket]),body.material);
    mesh.name='MASTER_door_skin_'+side;mesh.position.copy(body.position);mesh.quaternion.copy(body.quaternion);mesh.scale.copy(body.scale);
    body.parent.add(mesh);doors.push(mesh);
  }
  const original=body.geometry;body.geometry=triangleSubset(source,buckets[0],materials[0]);
  original.dispose();source.dispose();return doors;
}

export function createMasterMotion(model,targets,hitMaterial){
  const roots=[],doors={},windows={},tops={},visors={},lights=[],lampLenses=[];
  const outerDoorSkins=splitMasterDoorSkins(model.getObjectByName('BODY_shell'),model);
  function root(name,position){const group=new THREE.Group();group.name=name;group.position.set(...position);model.add(group);roots.push(group);return group;}
  function attach(group,objects){model.updateMatrixWorld(true);for(const object of objects.filter(Boolean))group.attach(object);}
  function hit(group,id,size,position){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),hitMaterial);mesh.position.set(...position);mesh.userData.action=id;mesh.userData.label=MASTER_CONTROL_LABELS[id];group.add(mesh);targets.push(mesh);
  }
  const source=[];model.traverse(object=>source.push(object));
  for(const mesh of source)if(mesh.isMesh&&/^EXT_headlamp_lens_/.test(mesh.name)){
    mesh.material=mesh.material.clone();mesh.material.emissive=new THREE.Color(0xffe6ba);mesh.material.emissiveIntensity=0;lampLenses.push(mesh);
  }
  for(const [tag,sign] of [['L',-1],['R',1]]){
    const side=sign<0?'left':'right',doorId=sign<0?'doorL':'doorR',windowId=sign<0?'windowDriver':'window';
    const door=root('Master '+side+' door hinge',[sign*.80,.70,.657]);doors[doorId]=door;
    attach(door,source.filter(object=>{
      for(let parent=object.parent;parent&&parent!==model;parent=parent.parent)if(parent.userData.masterControlMotion)return false;
      return object.name.startsWith(sign<0?'DOOR_driver_':'DOOR_passenger_')||object.name==='CONTROL_'+(sign<0?'driver':'passenger')+'_door_handle'||object.name.startsWith('ROOF_door_'+side+'_')||new Set(['MASTER_door_skin_'+tag,'BODY_door_handle_'+tag,'BODY_door_handle_pull_'+tag,'BODY_mirror_'+tag]).has(object.name);
    }));
    const pane=model.getObjectByName('ROOF_door_'+side+'_glass');
    if(pane){attach(door,[pane]);windows[windowId]={pane,position:pane.position.clone()};}
    const top=root('Master '+side+' removable T-top',[0,0,0]);tops[sign<0?'ttopL':'ttopR']=top;
    attach(top,source.filter(object=>object.name.startsWith('ROOF_ttop_'+side+'_')));
    const footprint=new THREE.Mesh(new THREE.BoxGeometry(.51,.014,.59),new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}));
    footprint.name='Master '+side+' T-top rain footprint';footprint.position.set(sign*.313,1.25,1.625);top.add(footprint);
    // The stationary opening stays selectable when its glass panel is removed.
    hit(model,sign<0?'ttopL':'ttopR',[.43,.035,.44],[sign*.32,1.228,1.62]);
    const visor=model.getObjectByName('SHELL_visor_'+side);
    if(visor){
      const bounds=new THREE.Box3().setFromObject(visor),center=model.worldToLocal(bounds.getCenter(new THREE.Vector3()));
      const hinge=root('Master '+side+' visor hinge',[center.x,center.y,center.z-.06]);attach(hinge,[visor]);visors[sign<0?'visorL':'visorR']=hinge;
      hit(hinge,sign<0?'visorL':'visorR',[.30,.035,.105],[0,-.01,.055]);
    }
    const lamp=model.getObjectByName('EXT_headlamp_pivot_'+tag);if(lamp){roots.push(lamp);lights.push({lamp,rest:lamp.quaternion.clone()});}
  }
  const lampTurn=new THREE.Quaternion(),xAxis=new THREE.Vector3(1,0,0);
  const ease=(current,target,dt,rate=5)=>current+(target-current)*Math.min(1,dt*rate);
  let lampAngle=0;
  return{roots,update(s,dt){
    for(const [id,door] of Object.entries(doors))door.rotation.y=ease(door.rotation.y,s[id]?(id==='doorL'?-.95:.95):0,dt);
    for(const [id,{pane,position}] of Object.entries(windows))pane.position.y=ease(pane.position.y,position.y-(s[id]?.36:0),dt);
    for(const [id,top] of Object.entries(tops))top.visible=s[id]!==false;
    for(const [id,visor] of Object.entries(visors))visor.rotation.x=ease(visor.rotation.x,s[id]?1.2:0,dt);
    lampAngle=ease(lampAngle,s.lights>0?.45:0,dt,7);
    for(const {lamp,rest} of lights)lamp.quaternion.copy(rest).multiply(lampTurn.setFromAxisAngle(xAxis,lampAngle));
    for(const lens of lampLenses)lens.material.emissiveIntensity=s.lights>1?1.8:s.lights>0?1:0;
  },diagnostics:()=>({doors:Object.fromEntries(Object.entries(doors).map(([id,o])=>[id,o.rotation.y])),windows:Object.fromEntries(Object.entries(windows).map(([id,{pane,position}])=>[id,position.y-pane.position.y])),tops:Object.fromEntries(Object.entries(tops).map(([id,o])=>[id,o.visible])),headlampAngle:lampAngle,outerDoorSkins:outerDoorSkins.length})};
}

export function createMasterRain(car,offset){
  const glass=new THREE.Group();glass.name='Master fitted windshield water';glass.position.set(0,1.046,.997);glass.position.add(offset);glass.rotation.x=Math.atan2(.53,.325);car.add(glass);
  const black=new THREE.MeshStandardMaterial({color:0x101314,roughness:.7}),wipers=[];
  for(const x of WINDSHIELD.pivots){
    const arm=new THREE.Group();arm.position.set(x,WINDSHIELD.pivotY,.012);glass.add(arm);
    beam([0,0,0],[.01,.25,.013],.0045,black,arm);beam([.01,.20,.016],[.01,.462,.016],.007,black,arm);wipers.push(arm);
  }
  const windshield=createWindshield({glass,wipers}),matrix=new THREE.Matrix4(),zero=new THREE.Vector3(0,0,0);
  const halfWidth=y=>.70*(.977-.235*Math.max(0,Math.min(1,y/WINDSHIELD.height+.5)));
  const planes=new Set();let beads;
  glass.traverse(mesh=>{
    if(mesh.isInstancedMesh&&/airflow beads/.test(mesh.name))beads=mesh;
    if(mesh.isMesh&&mesh.geometry.type==='PlaneGeometry')planes.add(mesh.geometry);
  });
  for(const geometry of planes){
    const p=geometry.attributes.position,uv=geometry.attributes.uv;
    for(let i=0;i<p.count;i++){const x=p.getX(i)*halfWidth(p.getY(i))/.70;p.setX(i,x);uv.setX(i,x/WINDSHIELD.width+.5);}
    p.needsUpdate=uv.needsUpdate=true;geometry.computeBoundingSphere();
  }
  let version=-1;
  return{...windshield,update(s,dt){
    windshield.update(s,dt);
    if(!beads||version===beads.instanceMatrix.version)return;
    for(let i=0;i<beads.count;i++){beads.getMatrixAt(i,matrix);if(Math.abs(matrix.elements[12])>halfWidth(matrix.elements[13])){matrix.scale(zero);beads.setMatrixAt(i,matrix);}}
    version=beads.instanceMatrix.version;
  },diagnostics:()=>({...windshield.diagnostics(),fittedMasterGlass:true,tapered:true})};
}

export function createMasterDisplayFaceGeometry(original,model){
  model.updateMatrixWorld(true);
  const inverse=model.matrixWorld.clone().invert(),triangles=[];
  let best=null;
  original.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const geometry=mesh.geometry,p=geometry.attributes.position,index=geometry.index,transform=inverse.clone().multiply(mesh.matrixWorld);
    const count=index?index.count:p.count;
    for(let i=0;i<count;i+=3){
      const points=[0,1,2].map(n=>new THREE.Vector3().fromBufferAttribute(p,index?index.getX(i+n):i+n).applyMatrix4(transform));
      const normal=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])),area=normal.length();
      if(!area)continue;
      normal.multiplyScalar(1/area);
      if(normal.z<.5)continue;
      const face={points,normal,area,distance:normal.dot(points[0])};triangles.push(face);
      if(!best||area>best.area)best=face;
    }
  });
  if(!best)throw new Error('No driver-facing display surface on '+original.name);
  const front=triangles.filter(face=>face.normal.dot(best.normal)>.999&&Math.abs(face.distance-best.distance)<.00005);
  const right=new THREE.Vector3(1,0,0).addScaledVector(best.normal,-best.normal.x).normalize(),up=best.normal.clone().cross(right).normalize();
  const points=front.flatMap(face=>face.points),xs=points.map(p=>p.dot(right)),ys=points.map(p=>p.dot(up));
  const left=Math.min(...xs),bottom=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-bottom;
  const position=[],uv=[];
  for(const point of points){
    position.push(...point.clone().addScaledVector(best.normal,.0012).toArray());
    uv.push((point.dot(right)-left)/width,(point.dot(up)-bottom)/height);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.computeVertexNormals();geometry.computeBoundingSphere();
  return geometry;
}

export function createMasterDisplays(model,displays){
  const two=n=>String(n).padStart(2,'0');
  const panels=[];
  const definitions=[
    ['DASH_climate_window_set',s=>String(Math.round(s.setTemp??75))+'°'],
    ['DASH_climate_window_ambient',s=>String(Math.round(s.ambient??57))+'°'],
    ['DASH_clock_display',s=>{
      if(s.clockMode===1)return two(Math.floor((s.driveTime||0)/60))+':'+two(Math.floor(s.driveTime||0)%60);
      const date=new Date(),hours=date.getHours();return(s.clock24?two(hours):String(hours%12||12))+':'+two(date.getMinutes());
    }],
    ['DASH_radio_dial_window',s=>s.source==='radio'?String(s.band==='AM'?s.AM:Math.round(s.FM*10)/10):(s.tape?'PLAY':'PAUS')],
  ];
  model.updateMatrixWorld(true);
  for(const [name,read] of definitions){
    const original=model.getObjectByName(name);if(!original)continue;
    const display=canvasTexture(512,192),material=cabinScreen(display.texture,displays);
    const mesh=new THREE.Mesh(createMasterDisplayFaceGeometry(original,model),material);mesh.name='Master live display / '+name;
    model.add(mesh);model.updateMatrixWorld(true);original.attach(mesh);
    original.userData.masterInteractive=true;mesh.userData.masterInteractive=true;
    panels.push({name,read,display,material,last:''});
  }
  let timer=1;
  return{update(s,dt){
    timer+=dt;if(timer<.10)return;timer=0;
    for(const panel of panels){
      const on=panel.name==='DASH_clock_display'||panel.name==='DASH_radio_dial_window'?accessoryPower(s):s.ignition;
      const text=panel.read(s),key=[text,on,s.dimmer].join('|');if(key===panel.last)continue;panel.last=key;panel.text=text;
      const c=panel.display.ctx;c.fillStyle='#030b09';c.fillRect(0,0,512,192);
      c.fillStyle=on?'#71e8a7':'#17352b';c.font='500 126px monospace';c.textAlign='center';c.textBaseline='middle';c.fillText(text,256,105,490);
      panel.material.color.setScalar(on?(s.dimmer??1):.45);panel.display.texture.needsUpdate=true;
    }
  },diagnostics:()=>({livePanels:panels.map(panel=>panel.name),readouts:Object.fromEntries(panels.map(panel=>[panel.name,panel.text||''])),updateHz:10})};
}

export function batchMasterStatics(model,roots,protectedObjects){
  const protectedSet=new Set(protectedObjects),rootSet=new Set(roots);
  let removed=0,batches=0;
  model.updateMatrixWorld(true);
  for(const root of [model,...roots]){
    const inverse=root.matrixWorld.clone().invert(),groups=new Map(),remove=[];
    root.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.visible||Array.isArray(mesh.material)||mesh.material.transparent||mesh.isInstancedMesh||mesh.isSkinnedMesh||Object.keys(mesh.geometry.morphAttributes).length||protectedSet.has(mesh)||mesh.userData.masterInteractive)return;
      for(let node=mesh;node&&node!==root;node=node.parent)if(rootSet.has(node)||protectedSet.has(node)||node.userData.masterInteractive)return;
      const source=mesh.geometry;
      // Assets without authored normals get a separate face normal per triangle.
      const geometry=source.index&&!source.hasAttribute('normal')?source.toNonIndexed():new THREE.BufferGeometry().copy(source);
      geometry.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
      deinterleaveGeometry(geometry);
      if(!geometry.attributes.uv)geometry.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*2),2));
      if(!geometry.attributes.normal)geometry.computeVertexNormals();
      // Merge only compatible layouts. Preserve bake/rain UVs, vertex colours
      // and tangents rather than flattening every mesh to position/normal/UV0.
      const layout=Object.entries(geometry.attributes).sort(([a],[b])=>a.localeCompare(b)).map(([name,a])=>[name,a.itemSize,a.normalized,a.array.constructor.name,a.gpuType]);
      const ignore=!!mesh.userData.collisionHeightIgnore,key=mesh.material.uuid+JSON.stringify([layout,ignore]);
      if(!groups.has(key))groups.set(key,{material:mesh.material,parts:[],ignore});
      groups.get(key).parts.push(geometry);remove.push(mesh);
    });
    for(const {material,parts,ignore} of groups.values()){const geometry=mergeCockpitGeometries(parts);if(!geometry)throw new Error('Could not merge master material '+material.name);const mesh=new THREE.Mesh(geometry,material);mesh.name='Master batch / '+material.name;mesh.userData.collisionHeightIgnore=ignore;root.add(mesh);parts.forEach(g=>g.dispose());batches++;}
    for(const mesh of remove)mesh.removeFromParent();removed+=remove.length;
  }
  return{removedMeshes:removed,staticBatches:batches};
}

// The rain height map only needs surfaces, at 25 x 37 cm per texel, yet it redrew every batch, key and knob (about
// 225 draws). Give that pass one position-only copy per moving root and hide the originals from it. Small controls
// stay at their rest pose. Run after batchMasterStatics and before createAtmosphere collects its hide list.
export function createMasterHeightProxies(model,roots){
  const rootSet=new Set(roots),material=new THREE.MeshBasicMaterial({name:'Master rain height proxy'});
  const relative=new THREE.Matrix4(),point=new THREE.Vector3(),sources=[],proxies=[];
  model.updateMatrixWorld(true);
  for(const root of [model,...roots]){
    const inverse=root.matrixWorld.clone().invert(),parts=[];
    const visit=object=>{
      if(object!==root&&rootSet.has(object)||!object.visible||object.userData.collisionHeightIgnore)return;
      if(object.isMesh&&!object.isInstancedMesh&&!object.isSkinnedMesh){
        const materials=Array.isArray(object.material)?object.material:[object.material];
        if(materials.every(m=>m.visible&&!m.transparent))parts.push(object);
      }
      object.children.forEach(visit);
    };
    visit(root);
    if(!parts.length)continue;
    let vertices=0,corners=0;
    for(const {geometry} of parts){vertices+=geometry.attributes.position.count;corners+=geometry.index?.count??geometry.attributes.position.count;}
    const positions=new Float32Array(vertices*3),indices=vertices>65535?new Uint32Array(corners):new Uint16Array(corners);
    let vertex=0,corner=0;
    for(const mesh of parts){
      const p=mesh.geometry.attributes.position,index=mesh.geometry.index,count=index?.count??p.count;
      relative.multiplyMatrices(inverse,mesh.matrixWorld);
      // The pass culls back faces, so a mirrored part needs its winding reversed once its transform is baked in.
      const mirrored=relative.determinant()<0;
      for(let i=0;i<p.count;i++)point.fromBufferAttribute(p,i).applyMatrix4(relative).toArray(positions,(vertex+i)*3);
      for(let i=0;i<count;i++){
        const from=mirrored&&i%3?i+(i%3===1?1:-1):i;
        indices[corner++]=vertex+(index?index.getX(from):from);
      }
      vertex+=p.count;
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setIndex(new THREE.BufferAttribute(indices,1));geometry.computeBoundingSphere();
    const proxy=new THREE.Mesh(geometry,material);proxy.name='Master rain height proxy / '+(root===model?'body':root.name);
    proxy.layers.set(HEIGHT_PROXY_LAYER);proxies.push({root,proxy});sources.push(...parts);
  }
  // Flag and attach last, so no root sees another root's proxy or a half-flagged tree.
  for(const mesh of sources)mesh.userData.collisionHeightIgnore=true;
  for(const {root,proxy} of proxies){
    if(root.userData.collisionHeightIgnore)throw new Error('Rain height root is itself a hidden mesh: '+root.name);
    root.add(proxy);
  }
  return{proxies:proxies.length,sources:sources.length,triangles:proxies.reduce((sum,{proxy})=>sum+proxy.geometry.index.count/3,0)};
}
