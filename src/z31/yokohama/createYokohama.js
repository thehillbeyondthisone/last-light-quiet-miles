import * as THREE from 'three/webgpu';
import {createLampGlow,skyMaterial} from './harborSky.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import mapData from './map.json';
import {performanceProfile} from '../../platform/performanceProfile.js';
import {createYokohamaLayout,createYokohamaDriveMap,createYokohamaGuide,roadWidth} from './route.js';
import {boxGeometry,polygonGeometry,polygonMetrics,ribbonGeometry} from './geometry.js';
import {createCosmoClock} from './cosmoClock.js';
import {createBridgeResponse} from './bridgeResponse.js';
import {createBridgeTraffic} from './bridgeTraffic.js';
import {facadeMaterial} from './nightFacade.js';
import {addSkyline,loadSkyline} from './skyline.js';
import {createHarborWater} from './harborWater.js';
import {createStreetEdges,pavementMaterial} from './streetEdges.js';
import {createTrees} from './trees.js';
import {createIntersections} from './intersections.js';
import {createPedestrians} from './pedestrians.js';
import {createStreetLife} from './streetLife.js';

const point=p=>Array.isArray(p)?{x:p[0],z:p[1],y:p[2]??0}:p;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const DRIVABLE=new Set(['motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link','residential','unclassified','service','living_street']);

function signTexture(){
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;const c=canvas.getContext('2d');
  c.fillStyle='#123a43';c.fillRect(0,0,1024,256);c.strokeStyle='#adc9c5';c.lineWidth=5;c.strokeRect(12,12,1000,232);
  c.fillStyle='#e2e6cf';c.font='46px sans-serif';c.fillText('みなとみらい   新港',42,83);c.font='31px sans-serif';c.fillText('MINATO MIRAI  /  SHINKO',44,138);
  c.font='26px monospace';c.fillText('YOKOHAMA WATERFRONT',44,202);c.font='76px sans-serif';c.fillText('↑',900,155);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}

/** Geographic OSM footprints and street centre-lines; night finishes are art direction. */
export async function createYokohama({scene,startAt}={}){
  const layout=createYokohamaLayout(mapData),driveMap=createYokohamaDriveMap(layout);
  const bridge=layout.internationalBridge;
  const bridgeResponse=createBridgeResponse(mapData,bridge);
  const model=await loadSkyline();
  let spawn=layout.spawn;
  const startAtBridge=!!bridge&&startAt==='international-bridge';
  const startAtShops=startAt==='kaigan-dori';
  if(startAtBridge||startAtShops){
    const distance=startAtBridge?bridge.stations.approach:2630;
    const approach=layout.samples.find(sample=>sample.distance>=distance);
    spawn={x:approach.x,z:approach.z,heading:approach.heading,roadHeight:approach.y,roadPitch:approach.pitch,roadSegment:approach.segmentId};
  }
  const frame=new THREE.Group();frame.name='Yokohama / geographic route frame';scene.add(frame);
  const city=new THREE.Group();city.name='Yokohama / mapped waterfront';frame.add(city);
  const chunks=[],materials=new Map(),sharedGeometries=[],textures=[];
  const palette={brick:facadeMaterial('brick'),stone:facadeMaterial('stone'),glass:facadeMaterial('glass'),
    pavement:pavementMaterial(),
    steel:new THREE.MeshStandardMaterial({name:'Yokohama / harbor steel',color:0x293f48,roughness:.55,metalness:.55}),
    paint:new THREE.MeshStandardMaterial({name:'Yokohama / road paint',color:0xc6c9b6,roughness:.53}),
    amber:new THREE.MeshBasicMaterial({name:'Yokohama / warm practical lamps',color:new THREE.Color(4.5,2.6,1.17)}),
    teal:new THREE.MeshBasicMaterial({name:'Yokohama / harbor navigation lights',color:0x78c5d7})};
  Object.values(palette).forEach(material=>materials.set(material.uuid,material));
  function mesh(geometry,material,name,parent=city){
    if(!geometry)return null;
    geometry.computeBoundingSphere();const object=new THREE.Mesh(geometry,material);object.name=name;parent.add(object);object.receiveShadow=true;sharedGeometries.push(geometry);return object;
  }
  const buckets=new Map();
  function batch(geometry,material,x,z,name='city',reach=0){
    if(!geometry)return;
    const key=`${Math.floor(x/160)}:${Math.floor(z/160)}:${material.uuid}`;
    if(!buckets.has(key))buckets.set(key,{geometries:[],material,name,x,z,reach});
    const bucket=buckets.get(key);bucket.geometries.push(geometry);bucket.reach=Math.max(bucket.reach,reach);
  }
  const roads=(mapData.roads??[]).filter(road=>DRIVABLE.has(road.highway)&&road.points?.length>=2).map(road=>{
    const surface={...road,width:roadWidth(road)};
    return bridge?bridge.gradeRoad(surface):surface;
  });
  if(!roads.length)roads.push({points:layout.centerlineSamples,width:14});
  // Road shoulders and intersections share the same surveyed centre-lines.
  mesh(ribbonGeometry(roads,{widthScale:1.32,height:-.055}),palette.pavement,'Yokohama / street pavements');
  const roadMaterial=new THREE.MeshStandardMaterial({name:'Yokohama / wet asphalt placeholder',color:0x28363d,roughness:.33});
  const roadMesh=mesh(ribbonGeometry(roads,{height:.025,surface:true}),roadMaterial,'Yokohama / continuous geographic streets',frame);
  if(bridge)city.add(bridge.createScenery());
  const edges=createStreetEdges({city,mapData,roads});
  const trees=createTrees({city,layout});
  const bridgeTraffic=createBridgeTraffic({city,layout,mapData,bridge});
  if(performanceProfile.standaloneXR){
    edges.setQuality(true);trees.setQuality(true);bridgeTraffic?.setQuality(true);
  }
  for(const joint of bridgeResponse.joints){
    const {x,y,z,width,heading}=joint;
    batch(boxGeometry(width,.016,.235,x,y+.05,z,heading),palette.steel,x,z,'Deck expansion joints');
  }

  const bounds=mapData.bounds??{minX:-2000,maxX:2000,minZ:-2000,maxZ:2000};
  const width=bounds.maxX-bounds.minX,depth=bounds.maxZ-bounds.minZ,cx=(bounds.minX+bounds.maxX)/2,cz=(bounds.minZ+bounds.maxZ)/2;
  const landAreas=mapData.land??mapData.landPolygons??[];
  if(landAreas.length){
    for(const area of landAreas)mesh(polygonGeometry(area.points??area,{base:-.16}),palette.pavement,'Yokohama / mapped land');
  }else{
    mesh(new THREE.PlaneGeometry(width+300,depth+300).rotateX(-Math.PI/2).translate(cx,-.45,cz),palette.pavement,'Yokohama / base ground');
  }
  const {material:waterMaterial,waveNormal}=createHarborWater();
  materials.set(waterMaterial.uuid,waterMaterial);
  const sea=mesh(new THREE.PlaneGeometry(width+7000,depth+7000).rotateX(-Math.PI/2).translate(cx,-.72,cz),waterMaterial,'Yokohama / harbor sea',frame);sea.userData.collisionHeightIgnore=true;
  for(const area of mapData.water??[]){
    const object=mesh(polygonGeometry(area.points??area,{base:landAreas.length?-.12:-.30,holes:area.holes??[]}),waterMaterial,'Yokohama / mapped water');if(object)object.userData.collisionHeightIgnore=true;
  }
  // Quays follow geographic coastlines, with no scenery inside the drive map.
  for(const coast of mapData.coastline??[]){
    const points=(coast.points??coast).map(point);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],length=distance(a,b);if(length<1||length>350)continue;
      const x=(a.x+b.x)/2,z=(a.z+b.z)/2,yaw=Math.atan2(b.x-a.x,b.z-a.z);
      batch(boxGeometry(.65,.85,length,x,-.40,z,yaw),palette.pavement,x,z,'Mapped harbor quays');
    }
  }

  addSkyline({model,city,batch,palette,pois:mapData.pois});
  let buildingCount=0,footprintVertices=0,measuredHeights=0;
  for(const building of mapData.buildings??[]){
    if(!building.points?.length||model.replaced.has(building.id))continue;
    if(building.kind==='ferris-wheel'||/cosmo clock|コスモクロック/i.test(building.name??''))continue;
    const center=polygonMetrics(building.points);if(center.area<12)continue;
    const height=Math.max(3,Math.min(320,Number(building.height)||Number(building.levels)*3.2||11));
    const name=building.name||'',kind=/赤レンガ|red brick/i.test(name)?'brick':height>55?'glass':'stone';
    const roof=building.kind==='roof',base=Number.isFinite(building.minHeight)?Math.max(0,building.minHeight):(roof?Math.max(4.5,height-.7):0);
    const geometry=polygonGeometry(building.points,{height:Math.max(.2,height-base),base:base-.05});
    batch(geometry,palette[kind],center.x,center.z,name||'Mapped building',height>85?900:0);buildingCount++;footprintVertices+=building.points.length;
    if(building.heightSource==='height'||building.heightSource==='osm-height'||building.heightSource==='osm:height')measuredHeights++;
  }

  const lightSources=[],roadPaint=[],poleData=[],lampData=[],studData=[];
  const intersections=createIntersections({city,mapData,layout});
  const route=layout.centerlineSamples;
  let nextDash=0,nextPole=12,nextStud=0;
  for(let i=1;i<route.length-1;i++){
    const p=route[i],heading=p.heading,half=p.width/2;
    if(intersections.excludes(p))continue;
    if(p.distance>=nextDash){
      nextDash=p.distance+8;roadPaint.push(boxGeometry(.12,.008,3.2,p.x,p.y+.045,p.z,heading));
    }
    if(p.distance>=nextStud){
      nextStud=p.distance+14;
      for(const side of [-1,1])studData.push({x:p.x+Math.cos(heading)*(half-.5)*side,y:p.y+.07,z:p.z-Math.sin(heading)*(half-.5)*side,yaw:heading});
    }
    if(p.distance>=nextPole){
      nextPole=p.distance+34;
      const onBridge=bridge&&p.distance>=bridge.stations.entry&&p.distance<=bridge.stations.exit;
      const side=onBridge?-1:(poleData.length%2?1:-1),offset=(half+1.4)*side;
      const x=p.x+Math.cos(heading)*offset,z=p.z-Math.sin(heading)*offset;
      poleData.push({x,y:p.y+4.5,z,yaw:heading});
      const lx=x-Math.cos(heading)*side*1.6,lz=z+Math.sin(heading)*side*1.6;
      lampData.push({x:lx,y:p.y+8.9,z:lz,yaw:heading});
      lightSources.push({name:'Yokohama / waterfront road light',position:new THREE.Vector3(lx,p.y+8.8,lz),color:new THREE.Color(1,.72,.42),power:.75});
    }
  }
  if(roadPaint.length){mesh(mergeGeometries(roadPaint,false),palette.paint,'Yokohama / lane paint');roadPaint.forEach(g=>g.dispose());}

  function instance(geometry,material,data,name,scale,parent=city){
    if(!data.length)return null;
    const object=new THREE.InstancedMesh(geometry,material,data.length),dummy=new THREE.Object3D();object.name=name;
    data.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.yaw??0,0);dummy.scale.set(...scale);dummy.updateMatrix();object.setMatrixAt(i,dummy.matrix);});
    object.instanceMatrix.needsUpdate=true;object.computeBoundingBox();object.computeBoundingSphere();parent.add(object);sharedGeometries.push(geometry);return object;
  }
  instance(new THREE.CylinderGeometry(.06,.11,1,6),palette.steel,poleData,'Yokohama / instanced lamp posts',[1,9,1]);
  instance(new THREE.BoxGeometry(1,1,1),palette.amber,lampData,'Yokohama / instanced practical lamps',[.8,.10,.35]);
  const updateLampGlow=createLampGlow(city,lightSources);
  instance(new THREE.BoxGeometry(1,1,1),palette.teal,studData,'Yokohama / road-edge reflectors',[.10,.025,.16]);
  const arms=poleData.map((p,i)=>({...p,x:(p.x+lampData[i].x)/2,y:p.y+4.4,z:(p.z+lampData[i].z)/2}));
  instance(new THREE.BoxGeometry(1,1,1),palette.steel,arms,'Yokohama / lamp arms',[1.9,.07,.09]);
  const streetLife=createStreetLife({city,layout,model});
  const pedestrians=createPedestrians({city,bridge,roads});
  const streetDetails=[intersections,streetLife,pedestrians];
  for(const detail of streetDetails)detail.setQuality(!!performanceProfile.standaloneXR);

  // Source-positioned waterfront landmarks get restrained silhouettes rather
  // than importing unrelated building kits or inventing a replacement city.
  const landmarkNames=[];
  const wheelBuilding=(mapData.buildings??[]).find(p=>p.kind==='ferris-wheel'||/cosmo clock|コスモクロック/i.test(p.name??''));
  const wheelPoi=(mapData.pois??[]).find(p=>/cosmo clock|コスモクロック/i.test(p.name??''))??(wheelBuilding?{...wheelBuilding,...polygonMetrics(wheelBuilding.points)}:null);
  const clockWheel=wheelPoi?createCosmoClock({city,poi:wheelPoi,steel:palette.steel,waterMaterial,waveNormal}):null;
  if(clockWheel)landmarkNames.push(wheelPoi.name);

  const signMap=signTexture();textures.push(signMap);
  const signMat=new THREE.MeshStandardMaterial({name:'Yokohama / bilingual direction sign',map:signMap,emissiveMap:signMap,emissive:0xffffff,emissiveIntensity:.32,roughness:.55});materials.set(signMat.uuid,signMat);
  // The bridge-side sign belongs on the approach embankment. The inner
  // edge of the actual deck opens directly onto the channel between spans.
  for(const station of [0,bridge?bridge.stations.approach-25:layout.length*.36,layout.length*.7]){
    const p=route.find(point=>point.distance>=station)??route.at(-1),offset=p.width/2+2.2;
    const group=new THREE.Group();group.position.set(p.x+Math.cos(p.heading)*offset,p.y,p.z-Math.sin(p.heading)*offset);group.rotation.y=p.heading;city.add(group);
    mesh(new THREE.CylinderGeometry(.08,.12,5.7,7).translate(0,2.85,0),palette.steel,'Waterfront wayfinding / pole',group);
    mesh(new THREE.PlaneGeometry(4.2,1.05).translate(-1.2,5.15,0),signMat,'Waterfront wayfinding / sign',group);
  }
  for(const bucket of buckets.values()){
    const geometry=mergeGeometries(bucket.geometries,false);bucket.geometries.forEach(g=>g.dispose());
    const object=mesh(geometry,bucket.material,`Yokohama / geographic batch / ${bucket.name}`);if(!object)continue;
    const sphere=geometry.boundingSphere;chunks.push({object,x:sphere.center.x,z:sphere.center.z,radius:sphere.radius,reach:bucket.reach});
  }
  const sky=mesh(new THREE.SphereGeometry(1700,32,24),skyMaterial(performanceProfile.cloudSky&&!performanceProfile.standaloneXR),'Yokohama / midnight dome',scene);sky.userData.collisionHeightIgnore=true;
  const moon=new THREE.DirectionalLight(0x9fc0dc,.56);moon.position.set(-150,300,-100);scene.add(moon,moon.target);
  scene.background=new THREE.Color(0x06101d);scene.fog=new THREE.Fog(0x112138,95,1150);
  const pools=Array.from({length:performanceProfile.standaloneXR?1:3},()=>{const light=new THREE.PointLight(0xffcf91,0,29,2);light.name='Yokohama / nearby road light';scene.add(light);return light;});
  const headlights=[-.47,.47].map(x=>{const light=new THREE.SpotLight(0xe6ead7,0,100,.31,.7,1.5);light.name='Yokohama / headlight';light.position.set(x,.75,-1.72);light.target.position.set(x,.025,-25);scene.add(light,light.target);return light;});
  const originalRain=new THREE.Group();originalRain.visible=false;
  const inverse=new THREE.Matrix4(),yaw=new THREE.Matrix4(),pitch=new THREE.Matrix4();let low=false,clock=1,visibleChunks=0,surface=driveMap.sample(layout.spawn.x,layout.spawn.z);
  let nearby=[];
  function update(state,dt=0){
    surface=driveMap.sample(state.x,state.z,{y:state.roadHeight,segmentId:state.roadSegment})??surface;
    if(surface){driveMap.setHint(surface);Object.assign(state,{roadHeight:surface.y,roadPitch:surface.pitch,roadSegment:surface.segmentId,roadZone:surface.zone||'Yokohama waterfront',roadCovered:surface.covered});}
    bridgeResponse.update(state,dt);
    bridgeTraffic?.update(state,dt);
    trees.update(state,dt);
    for(const detail of streetDetails)detail.update(state,dt);
    clockWheel?.update(dt,state,low||performanceProfile.standaloneXR);
    inverse.makeTranslation(-state.x,-(surface?.y??0),-state.z).premultiply(yaw.makeRotationY(-state.heading)).premultiply(pitch.makeRotationX(-(surface?.pitch??0)));
    inverse.decompose(frame.position,frame.quaternion,frame.scale);frame.updateMatrixWorld(true);
    sky.quaternion.copy(frame.quaternion);
    headlights.forEach(light=>{light.intensity=state.lights===2?230:state.lights===1?145:0;light.distance=state.lights===2?125:90;});
    clock+=dt;
    const reduced=low||performanceProfile.standaloneXR;
    if(clock>=.2){
      clock=0;
      const reach=reduced?560:1050;visibleChunks=0;
      for(const chunk of chunks){chunk.object.visible=Math.hypot(chunk.x-state.x,chunk.z-state.z)<reach+chunk.radius+chunk.reach;if(chunk.object.visible)visibleChunks++;}
      nearby=lightSources.filter(source=>distance(source.position,state)<40).sort((a,b)=>distance(a.position,state)-distance(b.position,state));
      updateLampGlow(state,reduced);
    }
    // Only the neighbourhood search is throttled. Calling this transform every
    // frame keeps specular pools from jumping forward under a moving car.
    pools.forEach((light,i)=>{
      const source=nearby[i];
      light.intensity=source&&(!low||!i)?148*(1-THREE.MathUtils.smoothstep(distance(source.position,state),17,29)):0;
      if(source)light.position.copy(source.position).applyMatrix4(inverse);
    });
  }
  update({...spawn,lights:1},0);
  return {isYokohama:true,startAtBridge,startAtShops,frame,city,mesh:roadMesh,maps:{},driveMap,trafficMap:null,layout,spawn,
    lightSources:[...lightSources,...streetLife.cabinEmitters],movingLightSources:bridgeTraffic?.movingLightSources??[],neonSources:lightSources,sky:{mesh:sky},originalRain,projectiveReflection:true,loopLength:layout.length,
    groundOptions:{uvRepeat:1,fogNear:120,fogFar:650,reflectionStrength:.54,roughnessScale:.52,normalWarp:.005,fadeSurface:false,roadSaturation:.55},
    createGuide:options=>createYokohamaGuide(layout,driveMap,options),update,
    setQuality(value){
      low=!!value;clock=1;
      edges.setQuality(low||performanceProfile.standaloneXR);
      trees.setQuality(low||performanceProfile.standaloneXR);
      for(const detail of streetDetails)detail.setQuality(low||performanceProfile.standaloneXR);
      bridgeTraffic?.setQuality(low||performanceProfile.standaloneXR);
    },
    diagnostics:()=>({yokohama:true,geographic:true,name:layout.name,routeMeters:layout.length,routeSamples:layout.samples.length,closed:layout.closed,source:mapData.source,
      mappedBuildings:buildingCount,footprintVertices,explicitHeightBuildings:measuredHeights,buildingBatches:chunks.length,visibleChunks,roads:roads.length,
      waterPolygons:(mapData.water??[]).length,coastlineWays:(mapData.coastline??[]).length,landmarks:landmarkNames,internationalBridge:bridge?.diagnostics,
      plateau:{tiles:model.tiles,buildings:model.buildings.length,triangles:model.triangles,replaced:model.replaced.size},
      streetEdges:edges.diagnostics(),trees:trees.diagnostics(),
      intersections:intersections.diagnostics(),streetLife:streetLife.diagnostics(),pedestrians:pedestrians.diagnostics(),
      bridgeResponse:bridgeResponse.diagnostics(),bridgeTraffic:bridgeTraffic?.diagnostics(),cosmoClock:clockWheel?.diagnostics(),
      heightPolicy:'PLATEAU LOD2 where available, otherwise OSM height, levels or inferred defaults',landmarkPolicy:'Mapped landmarks with illustrative lighting',surface:{...surface},localLightPool:pools.length,additionalRenderTargets:0,low}),
  };
}
