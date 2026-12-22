import * as THREE from 'three/webgpu';
import {uniform,attribute,positionLocal,positionWorld,vec2,vec3,float,sin,mix,smoothstep} from 'three/tsl';
import {applyVisionSurface} from '../tsl/visionSurface.js';
import {visionPhase} from '../tsl/visionPhase.js';
import {createDmtJourney} from './dmtJourney.js';
import {createVisionArchitecture} from './visionArchitecture.js';

const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,Number.isFinite(value)?value:min));
const smooth=(min,max,value)=>{const t=clamp((value-min)/(max-min));return t*t*(3-2*t);};
const follow=(current,target,dt,seconds)=>current+(target-current)*(1-Math.exp(-dt/seconds));

/** A closed, bevelled architectural rib. Thickness and the rounded bevel are
 * actual geometry, so both stereo eyes see the same solid edge and underside. */
export function createUnfoldingRibGeometry({angular=false}={}){
  const shape=new THREE.Shape();
  if(angular){
    // An open-topped hexagonal chamber: the two feet remain attached to a facade.
    const points=[[-1,0],[-1,.63],[-.54,1.12],[.54,1.12],[1,.63],[1,0],
      [.79,0],[.79,.54],[.44,.91],[-.44,.91],[-.79,.54],[-.79,0]];
    points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();
  }else{
    shape.moveTo(1,0);shape.absarc(0,0,1,0,Math.PI,false);
    shape.lineTo(-.81,0);shape.absarc(0,0,.81,Math.PI,0,true);shape.closePath();
  }
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:.17,bevelEnabled:true,
    bevelThickness:.025,bevelSize:.025,bevelSegments:2,curveSegments:18,steps:1});
  geometry.translate(0,0,-.085);geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
}

/** Pick a sparse set of real upper facades once, in the moving world's local
 * coordinates. Instanced East Port placements are sampled individually. The
 * original geometry, materials, instance matrices and collision map stay intact. */
export function collectUnfoldingAnchors(road,{limit=96,spacing=19}={}){
  if(!road?.city||!road.frame)return [];
  road.frame.updateWorldMatrix(true,true);
  const inverse=new THREE.Matrix4().copy(road.frame.matrixWorld).invert(),base=road.frame.matrixWorld.clone();
  const matrix=new THREE.Matrix4(),instance=new THREE.Matrix4(),normalMatrix=new THREE.Matrix3();
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),ab=new THREE.Vector3(),ac=new THREE.Vector3();
  const center=new THREE.Vector3(),normal=new THREE.Vector3(),routePoint=new THREE.Vector3(),routeNormal=new THREE.Vector3();
  const buckets=new Map();
  road.city.traverse(mesh=>{
    if(!mesh.isMesh||mesh.userData?.collisionHeightIgnore||mesh.userData?.journeyWater)return;
    const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(!materials.some(material=>material?.isMeshStandardMaterial&&!material.transparent))return;
    if(/water|road marking|lane marking|rail|train|ship|crane|pole/i.test(mesh.name))return;
    const position=mesh.geometry?.attributes.position,index=mesh.geometry?.index;
    if(!position)return;
    const triangles=Math.floor((index?.count??position.count)/3);
    // Large imported city batches are inspected at a bounded sampling density.
    const stride=Math.max(1,Math.floor(triangles/1800));
    const count=mesh.isInstancedMesh?mesh.count:1;
    for(let copy=0;copy<count;copy++){
      matrix.multiplyMatrices(inverse,mesh.matrixWorld);
      if(mesh.isInstancedMesh){mesh.getMatrixAt(copy,instance);matrix.multiply(instance);}
      normalMatrix.getNormalMatrix(base);
      for(let triangle=0;triangle<triangles;triangle+=stride){
        const offset=triangle*3;
        a.fromBufferAttribute(position,index?index.getX(offset):offset).applyMatrix4(matrix);
        b.fromBufferAttribute(position,index?index.getX(offset+1):offset+1).applyMatrix4(matrix);
        c.fromBufferAttribute(position,index?index.getX(offset+2):offset+2).applyMatrix4(matrix);
        ab.subVectors(b,a);ac.subVectors(c,a);normal.crossVectors(ab,ac);
        const area=normal.length()/2;if(area<2.5)continue;normal.normalize();
        if(Math.abs(normal.y)>.18)continue;
        center.copy(a).add(b).add(c).multiplyScalar(1/3);
        if(center.y<7||center.y>85)continue;
        routePoint.copy(center).applyMatrix4(base);routeNormal.copy(normal).applyMatrix3(normalMatrix).normalize();
        const map=road.driveMap;
        let distance=0,facing=false;
        if(map?.nearest){
          const nearest=map.nearest(routePoint.x,routePoint.z,null);
          if(!nearest||nearest.covered||nearest.lateralDistance>115)continue;
          const dx=nearest.x-routePoint.x,dz=nearest.z-routePoint.z;
          distance=Math.hypot(dx,dz);facing=dx*routeNormal.x+dz*routeNormal.z>distance*.35;
        }else if(map?.isDrivable){
          for(const probe of [3,7,14,25,42]){
            if(map.isDrivable(routePoint.x+routeNormal.x*probe,routePoint.z+routeNormal.z*probe)){
              distance=probe;facing=true;break;
            }
          }
        }else facing=true;
        if(!facing)continue;
        const orientation=Math.round(Math.atan2(normal.x,normal.z)/(Math.PI/2));
        const key=`${Math.round(center.x/spacing)},${Math.round(center.z/spacing)},${orientation}`;
        const score=Math.sqrt(Math.min(area,240))/(1+distance*.06)/(1+Math.abs(center.y-15)*.07);
        if(score<=(buckets.get(key)?.score??-1))continue;
        buckets.set(key,{x:center.x,y:clamp(center.y,8,46),z:center.z,nx:normal.x,nz:normal.z,
          width:clamp(Math.sqrt(area)*.68,3.8,9),score,routeX:routePoint.x,routeZ:routePoint.z,
          phase:(Math.sin(center.x*12.9898+center.z*78.233)*43758.5453)%1});
      }
    }
  });
  // Keep large spatial coverage, rather than allowing one detailed building to
  // consume the complete pool. Clusters only select their highest-area facade.
  const candidates=[...buckets.values()].sort((a,b)=>b.score-a.score);
  const near=candidates.filter(anchor=>Math.hypot(anchor.routeX,anchor.routeZ)<190).slice(0,Math.floor(limit*.5));
  const kept=new Set(near);
  return [...near,...candidates.filter(anchor=>!kept.has(anchor))].slice(0,limit)
    .map((anchor,index)=>({...anchor,phase:Math.abs(anchor.phase)*Math.PI*2,index}));
}

/** Upper facade layers peel into nested chambers, then dissolve during DMT
 * into the phasing spatial field. Shared city batches, rain and collision keep
 * their authored geometry. No image pass or camera motion is introduced. */
export function createUnfoldingCity({road,settings={values:{}},profile={},echoCity=null,visionJourney=null,milkdrop=null}={}){
  const root=new THREE.Group();root.name='City / unfolding architectural chambers';
  root.userData.collisionHeightIgnore=true;road?.frame?.add(root);
  const anchors=collectUnfoldingAnchors(road);
  const capacity=Math.max(1,Math.floor(profile.unfoldingCityCount??12)),layers=4;
  const sharedJourney=visionJourney??echoCity?.visionJourney;
  const ownJourney=!sharedJourney;
  const journey=sharedJourney??createDmtJourney({settings});
  const architecture=createVisionArchitecture({road,settings,journey,profile,facades:anchors,milkdrop});
  const vision=uniform(0),detail=uniform(profile.dmtFineDetail===false?0:1),glow=uniform(.02);
  const clock=journey.uniforms.clock,form=journey.uniforms.form;
  const geometries=[createUnfoldingRibGeometry(),createUnfoldingRibGeometry({angular:true})];
  const materials=geometries.map((_,i)=>{
    const material=new THREE.MeshPhysicalNodeMaterial({name:i?'Unfolding / pearlescent enamel':'Unfolding / brushed bronze',
      color:i?0x95a5a8:0x987458,roughness:i?.42:.48,metalness:i?.25:.42,clearcoat:.18,clearcoatRoughness:.4,
      transparent:true,depthWrite:false});
    // As the vision arrives the old facade chambers lose their mass, revealing
    // the free-standing fractals. Keep only intermittent traces of their shape.
    const dissolve=visionPhase(attribute('position','vec3'),clock,float(i*2));
    material.opacityNode=mix(float(1),dissolve.mul(.12),smoothstep(0,.7,vision));
    // Actual bevels supply the small edge shape. Only a broad satin variation
    // remains in the finish: subpixel brushed noise sparkles while driving.
    const satin=sin(positionLocal.x.mul(2.4).add(positionLocal.y.mul(3.1))).mul(.018);
    material.roughnessNode=satin.add(i?.42:.48);
    material.emissiveNode=mix(vec3(.11,.035,.008),vec3(.025,.08,.10),sin(positionLocal.y.mul(3)).mul(.5).add(.5)).mul(glow);
    const reliefFade=float(1).sub(smoothstep(float(20),float(55),positionWorld.xz.length()));
    applyVisionSurface(material,{point:vec2(positionLocal.x,positionLocal.y).mul(7),clock,amount:vision,detail,form,
      fade:reliefFade,reliefDetail:detail,strength:.028,scale:.65});
    return material;
  });
  const meshes=geometries.map((geometry,i)=>{
    const mesh=new THREE.InstancedMesh(geometry,materials[i],capacity*layers);
    mesh.name=i?'City / nested angular chambers':'City / peeling facade ribs';
    mesh.count=0;mesh.frustumCulled=false;mesh.userData.collisionHeightIgnore=true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(mesh);return mesh;
  });
  const pose=new THREE.Object3D(),candidatePoint=new THREE.Vector3();
  const palette=[new THREE.Color(0xdab894),new THREE.Color(0x97b5bb),new THREE.Color(0xbda2ba)];
  let low=false,disposed=false,amount=0,music=0,elapsed=0,visible=0,spatial=0,selected=[];
  let nearestDistance=Infinity,peakHeight=0,selectionTimer=1;
  function update(state={},delta=0,time=0,levels={}){
    if(disposed)return;
    const dt=clamp(delta,0,.1),values=settings.values||{};
    elapsed+=dt;
    if(ownJourney)journey.update(dt,false);
    architecture.update(state,dt,levels);
    const cleared=spatial>0&&journey.uniforms.amount.value===0;
    spatial=values.dmtSpatial===false?0:clamp(journey.uniforms.amount.value,0,1.5);
    vision.value=spatial;
    const gate=(state.ignition!==false||state.parked===true)&&!state.muted&&values.reactive!==false?clamp(levels.gate):0;
    music=follow(music,gate*clamp((levels.energy??0)*.55+(levels.bass??0)*.25+(levels.drop??0)*.2),dt,.65);
    const enabled=values.unfoldingCity!==false;
    const intensity=enabled?clamp(values.unfoldingIntensity??.75,0,1.5):0;
    // The architecture switch and intensity own the complete geometry effect.
    // DMT changes its form, but cannot bypass an explicitly disabled master.
    const target=clamp(intensity*(.38+music*.62+spatial*.58),0,1.35);
    if(cleared)amount=Math.min(amount,target);
    amount=follow(amount,target,dt,target>0?1.3:.75);
    if(target===0&&amount<.0001)amount=0;
    glow.value=.13+music*.17+spatial*.18;
    const reach=low?(profile.unfoldingCityLowDistance??95):(profile.unfoldingCityDistance??210);
    selectionTimer+=dt;
    if(selectionTimer>=.2){
      selectionTimer=0;road?.frame?.updateWorldMatrix(true,false);
      selected=anchors.map(anchor=>{
        candidatePoint.set(anchor.x,anchor.y,anchor.z);root.localToWorld(candidatePoint);
        const depth=-candidatePoint.z,distance=Math.hypot(candidatePoint.x,candidatePoint.z);
        // Spend the small pool on architecture through the windshield. Closest
        // alone selected side walls beside/behind the seat or above its roof.
        const score=Math.abs(depth-72)*.32+Math.abs(candidatePoint.x)/Math.max(1,depth)*45+
          Math.max(0,candidatePoint.y-1.15)/Math.max(1,depth)*35;
        return {anchor,distance,worldY:candidatePoint.y,depth,side:candidatePoint.x,score};
      }).filter(item=>item.distance<reach&&item.worldY>5&&
        item.depth>Math.max(20,item.worldY*2.2)&&Math.abs(item.side)<item.depth*.9)
        .sort((a,b)=>a.score-b.score).slice(0,low?Math.max(2,Math.floor(capacity*.5)):capacity);
    }
    const counts=[0,0];visible=0;nearestDistance=Infinity;peakHeight=0;
    for(const {anchor,distance} of selected){
      const fade=1-smooth(reach*.68,reach,distance),weight=amount*fade;
      if(weight<.0001)continue;
      visible++;nearestDistance=Math.min(nearestDistance,distance);
      const yaw=Math.atan2(anchor.nx,anchor.nz),phase=anchor.phase+elapsed*.17;
      const fold=clamp(form.value.y),morph=clamp(form.value.x);
      const spread=weight*(.7+fold*.45),layerCount=low?2:layers;
      const breathing=(journey.senses.breath-.5)*journey.senses.pressure*clamp(spatial);
      for(let layer=0;layer<layerCount;layer++){
        const type=layer%2,index=counts[type]++,depth=layer/(layers-1);
        const unfold=clamp(spread*(1-depth*.12),0,1.4);
        const size=anchor.width*(1-depth*.16)*(low?.9:1)*(1+breathing*.045);
        const outward=.20+unfold*(1.2+layer*.65)+breathing*(.15+depth*.35);
        const lift=unfold*(.5+layer*.73);
        const side=Math.sin(phase+layer*.85)*unfold*(.24+morph*.55);
        pose.position.set(anchor.x+anchor.nx*outward+Math.cos(yaw)*side,
          anchor.y+lift,anchor.z+anchor.nz*outward-Math.sin(yaw)*side);
        // Separate local rotations reveal the rib's thick underside and let
        // several actual depth planes remain visible at the same time.
        pose.rotation.set(0,yaw,0);pose.rotateX(unfold*(.30+depth*.62));
        pose.rotateY(Math.sin(phase*.55+layer*.8)*unfold*(.1+morph*.17));
        pose.rotateZ(Math.sin(phase+layer*.6)*unfold*.12);
        const reveal=smooth(0,.20,weight);
        pose.scale.set(size*reveal,size*(.84+depth*.16)*reveal,size*(.75+depth*.2)*reveal);
        pose.updateMatrix();meshes[type].setMatrixAt(index,pose.matrix);
        meshes[type].setColorAt(index,palette[(anchor.index+layer)%palette.length]);
        peakHeight=Math.max(peakHeight,anchor.y+lift+size*1.15);
      }
    }
    meshes.forEach((mesh,i)=>{
      mesh.count=counts[i];mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    });
  }
  function setQuality(value){low=!!value;detail.value=!low&&profile.dmtFineDetail!==false?1:0;selectionTimer=1;architecture.setQuality(low);}
  // Keep the entire geometric effect under the existing root so reflection,
  // visibility and rain-height isolation apply to it as one feature.
  root.add(architecture.root);
  return {root,meshes,anchors,materials,architecture,visionJourney:journey,update,setQuality,
    diagnostics:()=>({anchors:anchors.length,visibleFacades:visible,ribs:meshes.reduce((sum,mesh)=>sum+mesh.count,0),
      capacity,layers:low?2:layers,amount,music,spatial,nearestDistance:Number.isFinite(nearestDistance)?nearestDistance:null,peakHeight,
      selectedFacades:selected.map(({anchor,depth,side,worldY})=>({x:anchor.x,y:anchor.y,z:anchor.z,depth,side,worldY})),
      low,solidGeometry:false,phasing:true,worldAnchored:true,sharedDmtClock:!ownJourney,originalCityUnmodified:true,
      architecture:architecture.diagnostics(),
      trackedCameraMotion:false,heightExcluded:true,extraPasses:0,extraRenderTargets:0,draws:2+architecture.diagnostics().draws}),
    dispose(){if(disposed)return;disposed=true;architecture.dispose();root.removeFromParent();geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose());},
  };
}
