import * as THREE from 'three/webgpu';
import {mix,positionLocal,sin,time,vec3} from 'three/tsl';
import {getGltfLoader} from '../world/loaders/createGltfLoaders.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {createEastPort} from './eastPort.js';
import {createJourneyLayout,createJourneyMap} from './journeyLayout.js';
import {createJourneyLife} from './journeyLife.js';
import {bindFarShore} from './farShore.js';
import {createRoadDelineators} from './roadDelineators.js';
import {createCoastWayfinding} from './coastWayfinding.js';
import {loadSceneryLodAsset,createSceneryLodBatches} from './sceneryLod.js';

// All drivable surfaces share the upstream wet material. Elevation lives in the
// moving world frame: the cockpit and tracked headset remain in seated space.
export function createJourneyRoadGeometry(segments,bays){
  const positions=[],uvs=[],surfaceUV=[],surfaceProfile=[],indices=[];
  for(const segment of segments){
    const start=positions.length/3;
    segment.samples.forEach((p,i)=>{
      const a=segment.samples[Math.max(0,i-1)],b=segment.samples[Math.min(segment.samples.length-1,i+1)];
      const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz)||1;
      const nx=-dz/length,nz=dx/length,half=segment.width/2;
      positions.push(p.x-nx*half,p.y+.025,p.z-nz*half,p.x+nx*half,p.y+.025,p.z+nz*half);
      uvs.push(0,p.distance/2.05,segment.width/2.05,p.distance/2.05);
      surfaceUV.push(-half,p.distance,half,p.distance);
      surfaceProfile.push(half,p.covered?1:0,half,p.covered?1:0);
      if(i){const k=start+i*2;indices.push(k-2,k-1,k,k-1,k+1,k);}
    });
  }
  // The overlook apron connects directly to the coastal road.
  for(const bay of bays){
    const start=positions.length/3,left=bay.x-bay.width/2,right=bay.x+bay.width/2,front=bay.z-bay.length/2,back=bay.z+bay.length/2;
    positions.push(left,bay.y+.025,front,right,bay.y+.025,front,left,bay.y+.025,back,right,bay.y+.025,back);
    uvs.push(0,0,bay.width/2.05,0,0,bay.length/2.05,bay.width/2.05,bay.length/2.05);indices.push(start,start+2,start+1,start+1,start+2,start+3);
    surfaceUV.push(-bay.width/2,0,bay.width/2,0,-bay.width/2,bay.length,bay.width/2,bay.length);
    surfaceProfile.push(bay.width/2,0,bay.width/2,0,bay.width/2,0,bay.width/2,0);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setAttribute('surfaceUV',new THREE.Float32BufferAttribute(surfaceUV,2));
  geometry.setAttribute('surfaceProfile',new THREE.Float32BufferAttribute(surfaceProfile,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry;
}

function harborNormalMap(){
  const size=64,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size*Math.PI*2,v=y/size*Math.PI*2;
    const dx=.26*Math.cos(u*3+Math.sin(v))+.13*Math.cos(u*7-v*2);
    const dy=.17*Math.cos(v*4-u)+.09*Math.sin(u*3+v*8);
    const normal=new THREE.Vector3(dx,dy,1).normalize(),i=(y*size+x)*4;
    data.set([Math.round((normal.x*.5+.5)*255),Math.round((normal.y*.5+.5)*255),Math.round((normal.z*.5+.5)*255),255],i);
  }
  const map=new THREE.DataTexture(data,size,size);map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.repeat.set(100,113);map.needsUpdate=true;return map;
}

function roadMarkings(segments,bays){
  const positions=[],indices=[];
  function dash(p,heading,offset,width,length){
    const dx=-Math.sin(heading),dz=-Math.cos(heading),nx=Math.cos(heading),nz=-Math.sin(heading),k=positions.length/3;
    for(const [side,end] of [[-1,-1],[1,-1],[-1,1],[1,1]])positions.push(p.x+nx*(offset+side*width/2)+dx*end*length/2,p.y+.042,p.z+nz*(offset+side*width/2)+dz*end*length/2);
    indices.push(k,k+1,k+2,k+1,k+3,k+2);
  }
  function edge(a,b,side,half){
    const k=positions.length/3;
    for(const p of [a,b])for(const offset of [half-.52,half-.38]){
      positions.push(p.x+Math.cos(p.heading)*offset*side,p.y+.044,p.z-Math.sin(p.heading)*offset*side);
    }
    if(side>0)indices.push(k,k+1,k+2,k+1,k+3,k+2);
    else indices.push(k,k+2,k+1,k+1,k+2,k+3);
  }
  // Paint the fork in this same batch. Use only the upper carriageway in
  // the overlap so the two road grids never draw competing lane guides.
  function arrow(p,side){
    const x=p.x+side*2.32;
    dash({...p,x},0,0,.32,3.7);
    dash({...p,x:x+side*.44,z:p.z-2.38},-side*.63,0,.32,1.67);
    const tip=positions.length/3;
    for(const [u,v] of [[.1,3.39],[1.87,4.85],[1.38,2.12]])
      positions.push(x+side*u,p.y+.043,p.z-v);
    if(side<0)indices.push(tip,tip+1,tip+2);
    else indices.push(tip+2,tip+1,tip);
  }
  function split(p){
    const distance=p.distance;
    const wedge=Math.max(0,(distance-9)/21);
    const center=-.0068*distance*distance;
    const width=.24+wedge*1.05;
    for(const side of [-1,1]){
      const nx=Math.cos(p.heading),nz=-Math.sin(p.heading);
      const x=p.x+nx*(center+side*width*.5),z=p.z+nz*(center+side*width*.5);
      dash({...p,x,z},p.heading+side*.84,0,.25,width*1.42);
    }
  }
  for(const segment of segments){
    const branch=segment.id==='local'||segment.id==='highway';
    let next=0;
    for(const p of segment.samples){
      if(segment.id==='approach'&&(p.distance===195||p.distance===222)){
        arrow(p,-1);arrow(p,1);
      }
      if(branch&&p.distance<34){
        if(segment.id==='highway'&&p.distance>=9&&p.distance<=30)split(p);
        continue;
      }
      if(branch&&segment.length-p.distance<27)continue;
      if(p.distance<next)continue;next=p.distance+7;
      // City kit already supplies its own paint through the first 155 metres.
      if(p.z<0&&p.z>-155&&Math.abs(p.x)<2)continue;
      dash(p,p.heading,0,.14,3);
      if(segment.width>12){dash(p,p.heading,-3.4,.14,3);dash(p,p.heading,3.4,.14,3);}
    }
    // Continuous paint traces the actual curved/graded surface. Leave branch
    // mouths and the overlook entrance open rather than painting across them.
    for(let i=0;i<segment.samples.length-1;i++){
      const a=segment.samples[i],b=segment.samples[i+1],half=segment.width/2;
      if(a.zone==='East Port'||b.zone==='East Port')continue;
      if(segment.id==='approach'&&b.distance>segment.length-3)continue;
      if(branch&&a.distance<35){
        edge(a,b,segment.id==='local'?-1:1,half);continue;
      }
      if(segment.id!=='approach'&&(a.distance<35||b.distance>segment.length-35))continue;
      for(const side of [-1,1]){
        const entrance=bays.some(bay=>[a,b].some(p=>{
          const x=p.x+Math.cos(p.heading)*(half-.45)*side;
          return Math.abs(x-bay.x)<bay.width/2+1&&Math.abs(p.z-bay.z)<bay.length/2+4;
        }));
        if(!entrance)edge(a,b,side,half);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({name:'Journey / reflective ivory lane paint',color:0xd3d9ca,roughness:.48}));
  mesh.name='Journey / lane markings';return mesh;
}

export async function createJourney({scene,renderer,camera}){
  const [road,[scenery,metadata]]=await Promise.all([
    createEastPort({scene,renderer,camera,lodReach:performanceProfile.journeyDistance+140}),
    Promise.all([loadSceneryLodAsset(getGltfLoader(renderer),'/journey/journey-scenery.glb','/journey/journey-scenery-lod.glb',performanceProfile),fetch('/journey/scenery-metadata.json').then(r=>{if(!r.ok)throw new Error('Journey scenery data unavailable');return r.json();})]),
  ]);
  const cityPieces=[...road.city.children];
  const layout=createJourneyLayout(),map=createJourneyMap(layout);
  const wayfinding=await createCoastWayfinding({frame:road.frame,renderer,layout,profile:performanceProfile});
  const corridorFree=map.footprintFree;
  map.footprintFree=(x,z,heading,options)=>corridorFree(x,z,heading,options)&&(!(z>-150&&z<10&&Math.abs(x)<8)||road.driveMap.footprintFree(x,z,heading,options));
  road.mesh.geometry.dispose();road.mesh.geometry=createJourneyRoadGeometry(layout.segments,layout.parkingBays);
  scene.fog=new THREE.Fog(0x0b1927,90,1100);scene.environmentIntensity=.16;
  road.mesh.name='Midnight Coast / continuous wet road';road.city.add(roadMarkings(layout.segments,layout.parkingBays));
  const sceneryGroup=new THREE.Group();sceneryGroup.name='Midnight Coast / Blender-authored scenery';road.city.add(sceneryGroup);
  const sceneryLod=createSceneryLodBatches({root:scenery.root,parent:sceneryGroup,profile:performanceProfile,enabled:scenery.enabled,
    exclude:set=>set.metadata.journeyMaterial==='water'||/Bay water/i.test(set.material.name)});
  const chunks=sceneryLod.records,sources=(metadata.neonSources||[]).map(p=>({...p,position:new THREE.Vector3(...p.position),color:new THREE.Color(...p.color)}));
  const sceneryTriangles=sceneryLod.sourceTriangles;
  const treatedMaterials=new Set();
  for(const object of sceneryLod.meshes){
    const materials=Array.isArray(object.material)?object.material:[object.material];
    for(const material of materials){
      if(treatedMaterials.has(material))continue;treatedMaterials.add(material);
      // Galvanized rails need a diffuse response under the restrained night
      // environment, rather than becoming black mirrors alongside the asphalt.
      if(/Galvanized rails/i.test(material.name)){material.metalness=.4;material.roughness=.48;}
    }
  }
  // Shallow, slow water motion is a material graph, with no additional pass.
  const waterNormals=harborNormalMap();
  const waterMaterial=new THREE.MeshStandardNodeMaterial({name:'Journey / harbor water',roughness:.36,metalness:.45,
    normalMap:waterNormals,normalScale:new THREE.Vector2(.75,.75),side:THREE.DoubleSide});
  const wave=sin(positionLocal.x.mul(.06).add(time.mul(.32))).mul(sin(positionLocal.y.mul(.19).sub(time.mul(.18)))).mul(.5).add(.5);
  waterMaterial.colorNode=mix(vec3(.004,.014,.026),vec3(.012,.044,.061),wave);
  waterMaterial.roughnessNode=wave.mul(.13).add(.24);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(3000,3400,1,1),waterMaterial);water.rotation.x=-Math.PI/2;water.position.set(2100,-2.6,-400);water.name='Journey / dark harbor water';road.frame.add(water);
  const skyMaterial=new THREE.MeshBasicNodeMaterial({side:THREE.BackSide,depthWrite:false,fog:false});
  skyMaterial.colorNode=mix(vec3(.027,.047,.073),vec3(.003,.008,.022),positionLocal.y.div(1400).add(.15).max(0).min(1));
  const updateShore=bindFarShore(skyMaterial,!performanceProfile.cloudSky||performanceProfile.standaloneXR);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1400,24,12),skyMaterial);sky.name='Journey / midnight sky';sky.userData.collisionHeightIgnore=true;scene.add(sky);
  const washes=Array.from({length:2},()=>{const light=new THREE.PointLight(0xffc17b,0,23,2);light.name='Journey / nearby road light';scene.add(light);return light;});
  const journeyLife=createJourneyLife({frame:road.frame,layout,profile:performanceProfile});
  const delineators=createRoadDelineators({frame:road.frame,layout,profile:performanceProfile});
  const originalUpdate=road.update,originalQuality=road.setQuality,originalDiagnostics=road.diagnostics;
  const inverse=new THREE.Matrix4(),yaw=new THREE.Matrix4(),pitch=new THREE.Matrix4();
  let low=false,clock=1,surface=map.sample(.5,0),visibleChunks=0;
  const stats={};
  function update(state,dt,elapsed){
    originalUpdate(state,dt,elapsed);
    surface=map.sample(state.x,state.z,{segmentId:state.roadSegment,y:state.roadHeight});
    map.setHint(surface);
    state.roadHeight=surface.y;state.roadPitch=surface.pitch;state.roadSegment=surface.segmentId;
    state.roadZone=surface.zone;state.roadCovered=surface.covered;
    inverse.makeTranslation(-state.x,-surface.y,-state.z);
    inverse.premultiply(yaw.makeRotationY(-state.heading));
    inverse.premultiply(pitch.makeRotationX(-surface.pitch));
    inverse.decompose(road.frame.position,road.frame.quaternion,road.frame.scale);road.frame.updateMatrixWorld(true);
    sky.quaternion.copy(road.frame.quaternion);
    updateShore(state,surface.y);
    journeyLife.update(state,dt,elapsed);
    delineators.update(state,dt);
    wayfinding?.update(state,dt);
    waterNormals.offset.set(elapsed*.00045,elapsed*-.00032);
    clock+=dt;
    if(clock>.2){
      clock=0;visibleChunks=0;
      const reach=low?performanceProfile.journeyLowDistance:performanceProfile.journeyDistance;
      const cityVisible=Math.hypot(state.x,state.z+75)<reach+140;
      cityPieces.forEach(object=>{object.visible=cityVisible;});
      visibleChunks=sceneryLod.update(state,reach).visible;
      const nearest=sources.map(source=>({source,d:Math.hypot(source.position.x-state.x,source.position.z-state.z)})).filter(p=>p.d<28).sort((a,b)=>a.d-b.d);
      washes.forEach((light,i)=>{const source=nearest[i]?.source;light.intensity=source&&(!low||!i)?42:0;if(source){light.color.copy(source.color);light.position.copy(source.position).applyMatrix4(inverse);}});
      stats.zone=surface.zone;stats.height=surface.y;stats.visibleChunks=visibleChunks;
    }
  }
  return {...road,isJourney:true,driveMap:map,trafficMap:null,layout,journeyLife,delineators,wayfinding,lightSources:[...road.neonSources,...sources],loopLength:layout.routes.highway.length,
    groundOptions:{...road.groundOptions,fogNear:90,fogFar:330,reflectionStrength:.28,fadeSurface:false,roadSaturation:.35},
    sky:{mesh:sky},update,
    setQuality(value){low=!!value;originalQuality(value);sceneryLod.setQuality(value);journeyLife.setQuality(value);delineators.setQuality(value);wayfinding?.setQuality(value);clock=1;},
    diagnostics:()=>{const original=originalDiagnostics();return {...original,journey:true,route:'Midnight Coast / connected city and expressway',sceneryTriangles,sceneryBatches:chunks.length,visibleChunks,surface:{...surface},map:map.diagnostics?.()||map.counts?.(),journeyLife:journeyLife.diagnostics(),delineators:delineators.diagnostics(),wayfinding:wayfinding?.diagnostics()??null,
      eastPortLod:original.sceneryLod,sceneryLod:{...sceneryLod.diagnostics(),asset:scenery.asset,loadMs:Math.round(scenery.loadMs),fallback:scenery.fallback},...stats};},
  };
}
