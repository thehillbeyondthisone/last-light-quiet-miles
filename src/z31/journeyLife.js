import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const wrap=(v,length)=>((v%length)+length)%length;

// Distance sampling keeps the few scenic vehicles on the authored road, including
// its elevation. They occupy the opposing lane and do not change driving physics.
export function sampleJourneyRoute(route,distance,lateral=0,reverse=false){
  const s=wrap(distance,route.length),points=route.samples;
  let lo=0,hi=points.length-1;
  while(lo<hi-1){const mid=(lo+hi)>>1;if(points[mid].distance<s)lo=mid;else hi=mid;}
  const a=points[lo],b=points[hi],t=(s-a.distance)/Math.max(1e-9,b.distance-a.distance);
  const heading=Math.atan2(-(b.x-a.x),-(b.z-a.z));
  return {x:a.x+(b.x-a.x)*t+Math.cos(heading)*lateral,
    y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t-Math.sin(heading)*lateral,
    heading:heading+(reverse?Math.PI:0),pitch:(a.pitch||0)*(reverse?-1:1),
    covered:!!a.covered,distance:s};
}

export function sampleJourneyChapter(state){
  if(state.roadCovered)return 'AMBER PASSAGE';
  if(state.roadZone==='Bay overlook')return 'STAY A WHILE';
  if(state.roadZone==='Coast road')return 'THE WATER OPENS';
  if(state.roadZone==='Harbor return'||state.roadZone==='Harbor streets')return 'WORKING HARBOR';
  if(state.roadZone==='Bay Expressway')return 'ABOVE THE CITY';
  return 'THE LONG WAY HOME';
}

function radialTexture(){
  const size=32,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const d=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2));
    const i=(y*size+x)*4,a=Math.max(0,1-d);
    data.set([255,255,255,Math.round(a*a*a*255)],i);
  }
  const texture=new THREE.DataTexture(data,size,size);texture.needsUpdate=true;return texture;
}

function batch(parent,material,parts,name){
  const geometries=parts.map(([size,position,rotation])=>{
    const geometry=new THREE.BoxGeometry(...size);
    const matrix=new THREE.Matrix4().compose(new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rotation||[0,0,0]))),new THREE.Vector3(1,1,1));
    return geometry.applyMatrix4(matrix);
  });
  const geometry=mergeGeometries(geometries);geometries.forEach(g=>g.dispose());
  const mesh=new THREE.Mesh(geometry,material);mesh.name=name;parent.add(mesh);return mesh;
}

function addGlow(parent,map,color,size,position){
  const material=new THREE.SpriteMaterial({map,color,transparent:true,opacity:.55,
    depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
  const sprite=new THREE.Sprite(material);sprite.scale.set(size,size,1);sprite.position.set(...position);
  sprite.userData.collisionHeightIgnore=true;parent.add(sprite);return sprite;
}

function makeTruck(parent,materials,glowMap,variant=0){
  const group=new THREE.Group();group.name=variant?'Journey / midnight delivery van':'Journey / harbor delivery truck';parent.add(group);
  batch(group,variant?materials.van:materials.truck,[
    [[2.18,1.10,2.1],[0,1.15,-2.1]],[[2.24,2.1,4.7],[0,1.65,1.05]],
    [[2.22,.32,7],[0,.53,-.25]],[[2.05,.12,2.04],[0,1.76,-2.12]],
  ],'Delivery vehicle / body');
  batch(group,materials.glass,[[[1.91,.64,.045],[0,1.38,-3.165]],
    [[.035,.62,1.42],[-1.101,1.40,-2.17]],[[.035,.62,1.42],[1.101,1.40,-2.17]]],
  'Delivery vehicle / dark windows');
  batch(group,materials.rubber,[-.99,.99].flatMap(x=>[-2.14,1.9].map(z=>[[.31,.76,.76],[x,.40,z]])),
    'Delivery vehicle / tires');
  batch(group,materials.steel,[[[2.15,.16,.16],[0,.46,-3.21]],[[2.20,.16,.16],[0,.46,3.47]],
    [[.15,.32,.15],[-1.26,1.40,-2.56]],[[.15,.32,.15],[1.26,1.40,-2.56]]],
  'Delivery vehicle / trim');
  batch(group,materials.headlamp,[-.78,.78].map(x=>[[.34,.22,.045],[x,.81,-3.22]]),
    'Delivery vehicle / headlights');
  batch(group,materials.tail,[-.88,.88].map(x=>[[.16,.25,.045],[x,.70,3.43]]),
    'Delivery vehicle / taillights');
  const glows=[-.78,.78].map(x=>addGlow(group,glowMap,0xffe5b0,2.2,[x,.81,-3.26]));
  // One instanced spray draw per truck, using a shared soft texture. It is only
  // visible nearby, in rain, and outside covered road sections.
  const sprayMaterial=new THREE.MeshBasicMaterial({map:glowMap,color:0xa9bdc3,
    transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide});
  const spray=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),sprayMaterial,8);
  spray.name='Delivery vehicle / wheel spray';spray.frustumCulled=false;spray.userData.collisionHeightIgnore=true;group.add(spray);
  const matrix=new THREE.Object3D();
  function updateSpray(t,wet){
    sprayMaterial.opacity=.15*wet;
    for(let i=0;i<8;i++){
      const phase=wrap(t*1.45+i*.137,1),side=i%2?1:-1;
      matrix.position.set(side*(1.02+phase*.43),.24+phase*.50,1.7+phase*3.8);
      matrix.rotation.set(-.1,side*.55,side*.15);matrix.scale.set(.7+phase*.7,.28+phase*.8,1);
      matrix.updateMatrix();spray.setMatrixAt(i,matrix.matrix);
    }
    spray.instanceMatrix.needsUpdate=true;
  }
  return {group,glows,spray,updateSpray};
}

// Authored moments are a small set of moving silhouettes, warm practical lights
// and opposing headlights. There are no additional render targets or CPU rain
// raycasts, and the whole group is excluded from the height collision pass.
export function createJourneyLife({frame,layout,profile={}}){
  const root=new THREE.Group();root.name='Journey / after midnight';root.userData.collisionHeightIgnore=true;frame.add(root);
  const materials={
    truck:new THREE.MeshStandardMaterial({color:0x24434b,roughness:.37,metalness:.32}),
    van:new THREE.MeshStandardMaterial({color:0xaaa590,roughness:.42,metalness:.22}),
    glass:new THREE.MeshStandardMaterial({color:0x06141d,roughness:.12,metalness:.65}),
    steel:new THREE.MeshStandardMaterial({color:0x273d46,roughness:.50,metalness:.62}),
    rubber:new THREE.MeshStandardMaterial({color:0x090e12,roughness:.95}),
    headlamp:new THREE.MeshBasicMaterial({color:0xffe3aa,toneMapped:false}),
    tail:new THREE.MeshBasicMaterial({color:0xe83324,toneMapped:false}),
    warm:new THREE.MeshBasicMaterial({color:0xffbc69,toneMapped:false}),
    ferry:new THREE.MeshStandardMaterial({color:0xb1c3c5,roughness:.5,metalness:.2}),
    hull:new THREE.MeshStandardMaterial({color:0x11333e,roughness:.36,metalness:.4}),
  };
  const glowMap=radialTexture(),route=layout.routes.highway;
  const trucks=[makeTruck(root,materials,glowMap),makeTruck(root,materials,glowMap,1)];
  const speeds=[13.7,10.9],offsets=[880,2900];

  // A commuter train crosses above the last city block. The viaduct is high
  // enough for every drivable vehicle; piers remain outside the road corridor.
  const rail=new THREE.Group();rail.position.set(0,0,-176);rail.name='Journey / elevated night railway';root.add(rail);
  batch(rail,materials.steel,[[[250,.44,3.4],[0,8.3,0]],[[250,.08,.08],[0,8.61,-1.1]],[[250,.08,.08],[0,8.61,1.1]],
    ...[-12,12,36,-36].map(x=>[[.62,8.1,.7],[x,4.05,0]])],'Night railway / viaduct');
  const train=new THREE.Group();train.name='Journey / last train';train.position.set(-90,8.7,-176);root.add(train);
  batch(train,materials.hull,Array.from({length:4},(_,i)=>[[7.6,2.1,2.40],[i*8.1,1.18,0]]),'Last train / carriages');
  batch(train,materials.warm,Array.from({length:4},(_,i)=>Array.from({length:5},(_,j)=>[
    [[.92,.62,.035],[i*8.1-2.7+j*1.32,1.46,-1.215]],[[.92,.62,.035],[i*8.1-2.7+j*1.32,1.46,1.215]],
  ])).flat(2),'Last train / warm windows');
  batch(train,materials.steel,Array.from({length:4},(_,i)=>[[7.4,.13,2.48],[i*8.1,2.30,0]]),'Last train / roof');
  const trainGlow=addGlow(train,glowMap,0xffd198,3,[32.3,1.0,0]);

  // A low ferry crosses the view from Bay Rest as a typical highway lap reaches
  // the coast. Navigation lights and a slow beacon make the bay legible at night.
  const ferry=new THREE.Group();ferry.name='Journey / harbor night ferry';root.add(ferry);
  batch(ferry,materials.hull,[[[9,3.4,43],[0,-1.0,0]],[[8.1,.55,37],[0,.5,0]]],'Night ferry / hull');
  batch(ferry,materials.ferry,[[[7.5,2.3,27],[0,1.85,3]],[[6.8,2.1,12],[0,3.9,7]],
    [[.17,7,.17],[0,7.5,9]],[[7.8,.18,29],[0,3.1,3]]],'Night ferry / bridge');
  const ferryWindows=materials.warm.clone(),lampBase=materials.warm.color;
  batch(ferry,ferryWindows,[-1,1].flatMap(side=>Array.from({length:10},(_,i)=>[[.035,.63,1.4],[side*3.78,2.0,-8+i*2.35]])),
    'Night ferry / cabin windows');
  const navigation=[addGlow(ferry,glowMap,0xff5734,3,[-4.4,2,-15]),addGlow(ferry,glowMap,0x62ffb7,3,[4.4,2,-15]),
    addGlow(ferry,glowMap,0xffd5a1,4,[0,10.95,9])];
  const wakeMaterial=new THREE.MeshBasicMaterial({map:glowMap,color:0x98c4cd,transparent:true,opacity:.09,
    depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending});
  const wake=new THREE.Mesh(new THREE.PlaneGeometry(18,65),wakeMaterial);wake.rotation.x=-Math.PI/2;
  wake.position.set(0,-2.49,37);wake.userData.collisionHeightIgnore=true;ferry.add(wake);
  const beacon=new THREE.Group();beacon.position.set(795,0,85);beacon.name='Journey / breakwater beacon';root.add(beacon);
  batch(beacon,materials.steel,[[[1,5.8,1],[0,.5,0]],[[1.8,.14,1.8],[0,3.5,0]]],'Breakwater / beacon tower');
  const beaconLamp=addGlow(beacon,glowMap,0xffd39a,5,[0,3.85,0]);

  // A small silhouette waits under the existing Bay Rest canopy. It remains
  // beyond the through road, beside the already-authored solid kiosk footprint.
  const bay=layout.parkingBays[0],person=new THREE.Group();person.name='Journey / late shift';root.add(person);
  batch(person,materials.rubber,[[[.38,.65,.23],[0,1.02,0]],[[.22,.24,.22],[0,1.48,0]],
    [[.13,.64,.16],[-.11,.40,0]],[[.13,.64,.16],[.11,.40,0]],[[.13,.48,.13],[-.26,1.0,0]],
    [[.13,.48,.13],[.26,1.0,0]]],'Bay Rest / late shift silhouette');
  const restGlow=addGlow(root,glowMap,0xffbf76,5.5,[bay.x+bay.width*.29,2.0,bay.z+bay.length*.32-3.4]);

  let low=false,visibilityTimer=1,visible=0,nearest=null,chapter='THE LONG WAY HOME';
  const eventCandidates=[];
  // A title-screen seat at the bay starts just before the crossing. Drivers
  // arriving by road see the original ferry clock for the entire journey.
  let boardingTime=null;
  // One or two short taps at the railing. Light travels first, then the
  // answer comes back over the water. Everything runs on the scene clock.
  let lastHorn=-10,lastCall=-100,reply=null;
  function answerHorn(state,t,distance){
    const at=state.hornAt;
    state.ferryInRange=ferry.visible&&distance<245&&state.parked===true&&
      Math.abs(state.x-bay.x)<=bay.width/2&&Math.abs(state.z-bay.z)<=bay.length/2;
    if(Number.isFinite(at)&&at>lastHorn){
      lastHorn=at;
      if(state.ferryInRange&&t-at<.5){
        if(at-lastCall>9){
          lastCall=at;
          const travel=distance/343;
          reply={start:at+1.25+travel,travel,taps:[0]};
        }else if(reply&&reply.taps.length===1&&at-lastCall<=1.1){
          reply.taps.push(Math.max(.46,at-lastCall));
        }
      }
    }
    let glow=0;
    if(reply){
      for(const offset of reply.taps){
        const age=t-reply.start-offset;
        if(age>=0&&age<.46)glow=Math.sin(Math.PI*age/.46);
        if(age>=reply.travel&&age<reply.travel+.36)
          candidate(state,ferry.position,'reply','ferry-answer-'+lastCall+'-'+offset,300);
      }
      if(t>reply.start+reply.travel+1.6)reply=null;
    }
    return glow;
  }
  function candidate(state,position,kind,id,range){
    const dx=position.x-state.x,dz=position.z-state.z,distance=Math.hypot(dx,dz);
    if(distance>range)return;
    eventCandidates.push({id,kind,distance,pan:clamp((dx*Math.cos(state.heading||0)-dz*Math.sin(state.heading||0))/Math.max(1,distance),-1,1)});
  }
  function update(state,dt,elapsed){
    const t=Number.isFinite(elapsed)?elapsed:0,reach=low?(profile.journeyLifeLowDistance??180):(profile.journeyLifeDistance??420);
    eventCandidates.length=0;chapter=sampleJourneyChapter(state);
    state.journeyChapter=chapter;
    trucks.forEach((truck,i)=>{
      const p=sampleJourneyRoute(route,offsets[i]-t*speeds[i],-3.50,true);
      truck.group.position.set(p.x,p.y+.03,p.z);truck.group.rotation.set(-p.pitch,p.heading,0,'YXZ');
      const distance=Math.hypot(p.x-state.x,p.z-state.z),wet=state.rain===false?0:(state.weatherIntensity??.65);
      truck.group.visible=distance<Math.min(reach,240)&&(!low||i===0);
      truck.glows.forEach(glow=>{glow.visible=!low&&distance<95;glow.material.opacity=.46*Math.max(0,1-distance/120);});
      truck.spray.visible=truck.group.visible&&!low&&!p.covered&&wet>.05&&distance<90;
      if(truck.spray.visible)truck.updateSpray(t+i,wet);
      if(truck.group.visible)candidate(state,truck.group.position,'truck',`delivery-${i}-${Math.floor((offsets[i]-t*speeds[i])/route.length)}`,65);
    });
    const trainCycle=Math.floor(t/58),trainProgress=wrap(t,58)/58;
    train.position.x=-105+trainProgress*210;
    const trainDistance=Math.hypot(train.position.x+15-state.x,-176-state.z);
    train.visible=trainDistance<reach;trainGlow.visible=!low;
    candidate(state,{x:train.position.x+15,z:-176},'train',`last-train-${trainCycle}`,95);
    const sailing=boardingTime===null?t:t-boardingTime+204;
    const shipCycle=Math.floor(sailing/760),shipPhase=wrap(sailing,760);
    ferry.position.set(842+Math.sin(sailing*.004)*10,Math.sin(t*.38)*.07,205-shipPhase*.83);
    ferry.rotation.set(Math.sin(t*.21)*.007,Math.sin(t*.004)*.04,Math.sin(t*.29)*.011);
    const shipDistance=Math.hypot(ferry.position.x-state.x,ferry.position.z-state.z);
    ferry.visible=shipDistance<reach*1.7;wake.visible=!low;
    navigation.forEach((glow,i)=>{glow.visible=!low||i===2;glow.material.opacity=i===2?.48+.13*Math.sin(t*.4):.6;});
    const mix=state.nightMix,replyGlow=answerHorn(state,t,shipDistance);
    const size=4+replyGlow*11;
    navigation[2].scale.set(size,size,1);
    navigation[2].material.opacity+=replyGlow*.38;
    ferryWindows.color.copy(lampBase).multiplyScalar(1+(mix?.phrase||0)*.62+replyGlow*.9);
    if(t-lastCall>6&&(boardingTime===null||shipPhase>=240||shipCycle>0))
      candidate(state,ferry.position,'ship',`night-ferry-${shipCycle}`,420);
    const beaconDistance=Math.hypot(795-state.x,85-state.z);
    beacon.visible=beaconDistance<reach*1.7;
    beaconLamp.material.opacity=.10+.64*Math.pow(Math.max(0,Math.cos(t*.44-Math.atan2(state.x-795,state.z-85))),18);
    person.position.set(bay.x+bay.width*.29+Math.sin(t*.11)*.55,0,bay.z+bay.length*.32-3.2);
    person.rotation.y=Math.sin(t*.11)*.18;
    person.visible=Math.hypot(person.position.x-state.x,person.position.z-state.z)<(low?60:100);
    restGlow.visible=!low&&person.visible;restGlow.material.opacity=.12;
    eventCandidates.sort((a,b)=>a.distance-b.distance);
    nearest=eventCandidates.find(event=>event.kind==='reply')||eventCandidates[0]||null;state.ambientEvent=nearest;
    visibilityTimer+=dt;
    if(visibilityTimer>.2){
      visibilityTimer=0;rail.visible=Math.hypot(state.x,state.z+176)<reach;
      visible=trucks.filter(t=>t.group.visible).length+Number(train.visible)+Number(ferry.visible)+Number(person.visible)+Number(beacon.visible);
    }
  }
  return {root,update,setQuality:value=>{low=!!value;visibilityTimer=1;},
    startAtBay(elapsed){boardingTime=elapsed;},
    diagnostics:()=>({enabled:true,scriptedScenery:true,collisionChanges:false,chapter,visibleActors:visible,
      deliveryVehicles:trucks.length,train:true,ferry:true,lateShift:true,beacon:true,nearestEvent:nearest?{...nearest,distance:+nearest.distance.toFixed(1)}:null,
      additionalRenderTargets:0,low}),
  };
}
