import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {getGltfLoader} from '../world/loaders/createGltfLoaders.js';
import {EAST_PORT_BLOCKS,EAST_PORT_STREET,eastPortPosition,createEastPortDriveMap} from './eastPortLayout.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {loadSceneryLodAsset,createSceneryLodBatches} from './sceneryLod.js';

export async function createEastPort({scene,renderer,lodReach=180}){
  const textures=new THREE.TextureLoader();
  const [scenery,metadata,albedo,roughness,normal]=await Promise.all([
    loadSceneryLodAsset(getGltfLoader(renderer),'/east-port/city-kit.glb','/east-port/city-kit-lod.glb',performanceProfile),
    fetch('/east-port/kit-metadata.json').then(response=>{if(!response.ok)throw new Error('East Port placement data could not load');return response.json();}),
    textures.loadAsync('/east-port/asphalt-albedo.jpg'),textures.loadAsync('/east-port/asphalt-roughness.jpg'),textures.loadAsync('/east-port/asphalt-normal.jpg'),
  ]);
  const frame=new THREE.Group();frame.name='East Port / route frame';scene.add(frame);
  const city=new THREE.Group();city.name='East Port / authored modular street';frame.add(city);
  const placements=EAST_PORT_BLOCKS.map(block=>new THREE.Matrix4().compose(new THREE.Vector3(block.x,0,block.z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),block.yaw),new THREE.Vector3(1,1,1)));
  const sceneryLod=createSceneryLodBatches({root:scenery.root,parent:city,placements,profile:performanceProfile,kind:'east-port',enabled:scenery.enabled});
  const batches=sceneryLod.meshes.length,triangles=sceneryLod.sourceTriangles;
  // The runtime wet road has one continuous surface and metric UVs, rather than
  // repeating the preview's road slabs or importing its puddle/fog shaders.
  const geometry=new THREE.PlaneGeometry(130,220).rotateX(-Math.PI/2).translate(.5,.025,-72);
  const uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*130/2.05,uv.getY(i)*220/2.05);
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:0x303c43,roughness:.3}));
  mesh.name='East Port / wet road';mesh.receiveShadow=true;frame.add(mesh);

  const paint=new THREE.MeshStandardMaterial({name:'East Port road markings',color:0xb4aa89,roughness:.55});
  const markings=[];
  for(let z=6;z>-155;z-=6)markings.push(new THREE.BoxGeometry(.11,.012,2.6).translate(.5,.04,z));
  for(let block=0;block<3;block++)for(let x=-3.6;x<5.1;x+=1.12)markings.push(new THREE.BoxGeometry(.56,.015,3.2).translate(x,.042,-36.5-block*42));
  const roadPaint=new THREE.Mesh(mergeGeometries(markings),paint);roadPaint.name='East Port / road markings';city.add(roadPaint);markings.forEach(g=>g.dispose());

  const signCanvas=document.createElement('canvas');signCanvas.width=1024;signCanvas.height=256;
  const ctx=signCanvas.getContext('2d');ctx.fillStyle='#103d38';ctx.fillRect(0,0,1024,256);
  ctx.strokeStyle='#abc4ac';ctx.lineWidth=5;ctx.strokeRect(16,16,992,224);
  ctx.fillStyle='#d8e6c3';ctx.font='500 78px sans-serif';ctx.fillText('EAST PORT',60,115);
  ctx.font='30px sans-serif';ctx.fillText('NIGHT MARKET   /   04',65,182);ctx.font='84px sans-serif';ctx.fillText('↓',865,160);
  const signMap=new THREE.CanvasTexture(signCanvas);signMap.colorSpace=THREE.SRGBColorSpace;
  const signMaterial=new THREE.MeshStandardMaterial({name:'East Port entry sign',map:signMap,emissiveMap:signMap,emissive:0xffffff,emissiveIntensity:.7,roughness:.5});
  const sign=new THREE.Mesh(new THREE.BoxGeometry(5,.95,.08),signMaterial);sign.position.set(.5,5.7,-9);city.add(sign);
  const steel=new THREE.MeshStandardMaterial({color:0x25383c,metalness:.6,roughness:.5});
  const poles=[new THREE.BoxGeometry(.1,6.5,.1).translate(-5.25,3.25,-9),new THREE.BoxGeometry(.1,6.5,.1).translate(6.25,3.25,-9),new THREE.BoxGeometry(11.6,.1,.1).translate(.5,6.4,-9)];
  city.add(new THREE.Mesh(mergeGeometries(poles),steel));poles.forEach(g=>g.dispose());

  const driveMap=createEastPortDriveMap(metadata);
  const trafficMap=createEastPortDriveMap(metadata,{includeAlleys:false});
  const neonSources=EAST_PORT_BLOCKS.flatMap(block=>metadata.neonSources.map(source=>{
    const p=eastPortPosition(source.position,block),color=new THREE.Color(...source.color),peak=Math.max(color.r,color.g,color.b);
    if(peak>0)color.multiplyScalar(1/peak);
    return {position:new THREE.Vector3(p.x,p.y,p.z),color,power:source.power,name:source.name};
  }));
  // A fixed small pool lights the nearest shopfronts. New blocks add instances,
  // rather than hundreds of PointLights or any extra full-screen render passes.
  const pools=Array.from({length:3},()=>{const light=new THREE.PointLight(0xffffff,0,23,2);light.name='East Port / nearby sign wash';scene.add(light);return light;});
  const moon=new THREE.DirectionalLight(0x8ba9d2,1.6);moon.position.set(-20,50,-20);frame.add(moon,moon.target);
  scene.traverse(o=>{if(o.isHemisphereLight)o.intensity=.48;});
  scene.background=new THREE.Color(0x07101a);scene.fog=new THREE.Fog(0x101a27,42,155);
  const headlights=[];
  for(const x of [-.47,.47]){
    const light=new THREE.SpotLight(0xe1e7d9,145,85,.30,.75,1.4);light.name='East Port / headlight';light.position.set(x,.75,-1.72);light.target.position.set(x,.025,-19);scene.add(light,light.target);headlights.push(light);
  }
  let low=false,lightTimer=1,lodTimer=1;
  const inverse=new THREE.Matrix4(),turn=new THREE.Matrix4();
  function update(state,dt){
    inverse.makeTranslation(-state.x,0,-state.z).premultiply(turn.makeRotationY(-state.heading));
    inverse.decompose(frame.position,frame.quaternion,frame.scale);frame.updateMatrixWorld(true);
    lodTimer+=dt;
    if(lodTimer>=.2){lodTimer=0;sceneryLod.update(state,lodReach);}
    headlights.forEach(light=>{
      const high=state.lights===2;
      light.intensity=high?245:state.lights===1?145:0;
      light.distance=high?115:85;light.target.position.z=high?-34:-19;
    });
    lightTimer+=dt;
    if(lightTimer<.1)return;lightTimer=0;
    const candidates=neonSources.filter(s=>s.position.y<4.5).map(s=>({source:s,distance:Math.hypot(s.position.x-state.x,s.position.z-state.z)})).filter(s=>s.distance<30).sort((a,b)=>a.distance-b.distance);
    const selected=[];
    for(const {source} of candidates){if(selected.every(s=>s.position.distanceTo(source.position)>4))selected.push(source);if(selected.length>=pools.length)break;}
    pools.forEach((light,i)=>{
      const source=selected[i];light.intensity=source&&(!low||i===0)?70*source.power:0;
      if(source){light.color.copy(source.color);light.position.copy(source.position).applyMatrix4(inverse);light.position.y=Math.max(2.3,light.position.y-.15);}
    });
  }
  return {isEastPort:true,frame,city,mesh,maps:{albedo,roughness,normal},driveMap,trafficMap,neonSources,sky:{mesh:null},originalRain:new THREE.Group(),
    projectiveReflection:true,groundOptions:{uvRepeat:1,roughnessScale:.38,reflectionStrength:.46,normalWarp:.006},loopLength:EAST_PORT_STREET.back-EAST_PORT_STREET.front,
    update,setQuality(value){low=!!value;lightTimer=1;lodTimer=1;sceneryLod.setQuality(value);},
    diagnostics:()=>({eastPort:true,route:'East Port / three two-sided blocks and service alleys',blocks:EAST_PORT_BLOCKS.length,materialBatches:batches,cityTriangles:triangles,
      sourceTriangles:metadata.summary.triangles,driveMap:{cell:driveMap.cell,drivableCells:driveMap.reachable,corridorEnds:driveMap.corridorEnds},authoredColliders:metadata.colliders.length,
      assets:'Original geometry and Poly Haven CC0',publicAssetsLocalEvaluation:false,localLightPool:pools.length,
      sceneryLod:{...sceneryLod.diagnostics(),asset:scenery.asset,loadMs:Math.round(scenery.loadMs),fallback:scenery.fallback},low}),
  };
}
