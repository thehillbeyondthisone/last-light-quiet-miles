import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {rainIntensity} from '../driveWeather.js';

// Consecutive one-way stretches of Kokusai-Odori, facing Minato Mirai.
// Stop before the junctions. There is no return path through the player's lane.
const WAY_IDS=[328071944,25758205,36114184];
const clamp=value=>Math.min(1,Math.max(0,value));
function opposingLane(layout,mapData,bridge){
  const points=[];
  for(const id of WAY_IDS){
    const road=mapData.roads.find(r=>r.id===id),segment=layout.segments.find(s=>s.id==='road-'+id);
    if(!segment||road?.oneway!=='yes'||(id===WAY_IDS[1]&&!road.bridge))return null;
    for(const [i,p] of segment.samples.entries()){
      if(!i&&points.length)continue;
      const x=p.x-Math.cos(p.heading)*1.4,z=p.z+Math.sin(p.heading)*1.4;
      points.push(new THREE.Vector3(x,bridge.elevation(x,z)+.035,z));
    }
  }
  return new THREE.CatmullRomCurve3(points,false);
}

// Batch painted metal, glass, tyres and fittings into one draw, lamps into a
// second. Local -Z is forward. The taxi and delivery van share running gear.
function vehicle(van){
  const body=[],lamps=[],paint=van?0xbac8c5:0x197164,glass=0x102431,trim=0x202733,chrome=0xaab7b9;
  function part(geometry,hex,power=0){
    const g=geometry.index?geometry.toNonIndexed():geometry;
    if(g!==geometry)geometry.dispose();
    g.deleteAttribute('uv');
    const c=new THREE.Color(hex).multiplyScalar(power||1);
    const color=new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for(let i=0;i<color.count;i++)color.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',color);
    (power?lamps:body).push(g);
  }
  function box(hex,x,y,z,w,h,d,power){
    part(new THREE.BoxGeometry(w,h,d).translate(x,y,z),hex,power);
  }
  function shell(hex,width,outline,bevel){
    const shape=new THREE.Shape(outline.map(([z,y])=>new THREE.Vector2(z,y)));
    part(new THREE.ExtrudeGeometry(shape,{depth:width,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2})
      .translate(0,0,-width/2).rotateY(-Math.PI/2),hex);
  }
  shell(paint,1.64,[[-2.23,.39],[-2.23,.73],[-1.28,.89],[1.54,.92],[2.24,.86],[2.24,.39]],.07);
  shell(glass,1.51,van?[[-2.18,.88],[-1.76,1.82],[2.2,1.82],[2.2,.88]]:
    [[-1.29,.88],[-.64,1.4],[.93,1.4],[1.58,.88]],.045);
  if(van){
    box(paint,0,1.37,1.08,1.72,.98,2.31);
    box(paint,0,1.87,.22,1.71,.1,4.04);
    box(trim,0,1.35,2.24,.023,.94,.02);
  }else{
    box(paint,0,1.44,.14,1.58,.075,1.72);
    box(trim,0,1.5,.14,.51,.06,.24);
    box(0xffcd64,0,1.6,.14,.44,.16,.2,2.1);
  }
  box(trim,0,.68,-2.31,1.64,.24,.05);
  for(const z of [-2.33,2.33]){
    box(trim,0,.43,z,1.79,.14,.13);
    box(chrome,0,.51,z,1.8,.035,.14);
    box(0xe7e7c9,0,.44,z*1.034,.34,.17,.015);
  }
  for(const side of [-1,1]){
    for(const z of [-1.45,1.41]){
      for(const [r,depth,x,color] of [[.326,.2,.79,0x0c1014],[.2,.024,.89,chrome],[.124,.025,.9,trim]]){
        part(new THREE.CylinderGeometry(r,r,depth,16).rotateZ(Math.PI/2).translate(x*side,.326,z),color);
      }
    }
    box(paint,.8*side,van?1.36:1.16,van?-.83:.1,.055,van?.89:.52,.09);
    box(trim,.94*side,1.03,van?-1.73:-1.03,.22,.14,.15);
    box(van?0xd96830:0xffebae,.896*side,.77,0,.019,.104,4.43);
    box(chrome,.898*side,.86,0,.024,.022,4.43);
    for(const z of [-.18,1.06])box(chrome,.91*side,.826,z,.022,.033,.18);
    box(0xffe0ae,.585*side,.687,-2.348,.37,.154,.038,3.6);
    box(0xff8e27,.817*side,.687,-2.34,.076,.154,.035,1.7);
    box(0xff2216,.689*side,.7,2.32,.323,.165,.048,2.8);
  }
  const group=new THREE.Group();
  group.name=van?'Yokohama / night delivery van':'Yokohama / harbor taxi';
  for(const parts of [body,lamps]){
    const material=parts===body?new THREE.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.24,transparent:true}):
      new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,toneMapped:false});
    group.add(new THREE.Mesh(mergeGeometries(parts),material));
    parts.forEach(g=>g.dispose());
  }
  return group;
}

// One additive draw for both vehicles' halos, light on wet asphalt and spray.
function makeGlow(){
  const data=new Uint8Array(32*32*4);
  for(let i=0;i<1024;i++){
    const d=Math.hypot(i%32-15.5,Math.floor(i/32)-15.5)/16;
    data.set([255,255,255,255*clamp(1-d)**2],i*4);
  }
  const map=new THREE.DataTexture(data,32,32);
  map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  const material=new THREE.MeshBasicMaterial({map,transparent:true,blending:THREE.AdditiveBlending,
    side:THREE.DoubleSide,depthWrite:false,forceSinglePass:true});
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(),material,32);
  mesh.name='Yokohama / traffic lamps and wheel spray';
  mesh.userData.collisionHeightIgnore=true;mesh.frustumCulled=false;
  return mesh;
}

export function createBridgeTraffic({city,layout,mapData,bridge}){
  const lane=bridge&&opposingLane(layout,mapData,bridge);
  if(!lane)return null;
  const root=new THREE.Group(),glow=makeGlow(),length=lane.getLength();
  root.name='Yokohama / opposing bridge traffic';root.userData.collisionHeightIgnore=true;
  city.add(root);root.add(glow);
  const movingLightSources=[];
  const cars=[false,true].map(van=>{
    const group=vehicle(van),lamp={position:new THREE.Vector3(),color:new THREE.Color(0xffdda8),power:0,radius:54};
    root.add(group);movingLightSources.push(lamp);
    return {group,lamp,offset:van?.92:.42,id:van?'bridge-van':'bridge-taxi',kind:van?'truck':'car'};
  });
  const direction=new THREE.Vector3(),sprite=new THREE.Object3D(),matrix=new THREE.Matrix4(),color=new THREE.Color();
  const speed=10.8;
  let elapsed=0,visible=0,wetPlumes=0,low=false;
  function addGlow(group,tint,strength,x,y,z,w,h,tilt=0,yaw=0){
    if(strength<.001)return;
    sprite.position.set(x,y,z);sprite.rotation.set(tilt,yaw,0);sprite.scale.set(w,h,1);sprite.updateMatrix();
    glow.setMatrixAt(glow.count,matrix.multiplyMatrices(group.matrix,sprite.matrix));
    glow.setColorAt(glow.count++,color.setHex(tint).multiplyScalar(strength));
  }
  function update(state,dt=0){
    elapsed+=dt;visible=wetPlumes=glow.count=0;state.bridgePass=null;
    const wet=rainIntensity(state),heading=state.heading||0;
    const sameLane=WAY_IDS.some(id=>state.roadSegment==='road-'+id);
    for(const {group,lamp,offset,id,kind} of cars){
      const t=(offset+elapsed*speed/length)%1;
      const p=lane.getPointAt(t,group.position);
      const dx=p.x-state.x,dz=p.z-state.z,distance=Math.hypot(dx,dz);
      const fade=clamp(Math.min(t,1-t)*length/48)*clamp(((low?170:235)-distance)/55);
      group.visible=!sameLane&&distance>7&&fade>0;lamp.power=0;
      if(!group.visible)continue;
      visible++;
      lane.getTangentAt(t,direction);
      group.rotation.set(Math.asin(direction.y),Math.atan2(-direction.x,-direction.z),0,'YXZ');
      group.updateMatrix();
      for(const mesh of group.children)mesh.material.opacity=fade;
      const facing=-(dx*direction.x+dz*direction.z)/distance;
      lamp.position.set(0,.68,-2.36).applyMatrix4(group.matrix);
      lamp.power=fade*(.34+.85*clamp(facing));
      if(distance<155&&(!state.bridgePass||distance<state.bridgePass.distance)){
        state.bridgePass={id,kind,distance,visibility:fade,speed:speed*3.6,pan:(dx*Math.cos(heading)-dz*Math.sin(heading))/distance,
          front:-(dx*Math.sin(heading)+dz*Math.cos(heading))/distance};
      }
      for(const side of [-1,1]){
        addGlow(group,0xffdaaa,fade*clamp(.35+facing),side*.59,.69,-2.39,2.8,2.1);
        addGlow(group,0xf62316,fade*clamp(.25-facing)*.64,side*.69,.7,2.38,1.7,1.3);
        addGlow(group,0xffdcac,fade*(.14+.26*wet),side*.74,.043,-5.88,3.4,10,-Math.PI/2);
        addGlow(group,0xff251f,fade*wet*.27,side*.69,.042,3.69,1.7,4.1,-Math.PI/2);
        if(low||wet<.05||distance>100)continue;
        for(let i=0;i<4;i++){
          const a=(elapsed*1.55+i*.25+(side+1)*.06)%1;
          addGlow(group,0xa8c8d8,fade*wet*.23*(1-a),side*(.85+a*.43),.15+a*.55,
            1.63+a*3.5,1.22+a,.56+a*.73,-.12,side*.84);
          wetPlumes++;
        }
      }
    }
    glow.visible=glow.count>0;
    if(glow.visible){glow.instanceMatrix.needsUpdate=true;glow.instanceColor.needsUpdate=true;}
    root.visible=visible>0;
  }
  return {update,movingLightSources,setQuality(value){low=value;},diagnostics:()=>({
    wayIds:WAY_IDS,visible,wetPlumes,additionalRenderTargets:0,collisionChanges:false,
    vehicles:cars.filter(car=>car.group.visible).map(({id,group,lamp})=>({id,x:group.position.x,y:group.position.y,z:group.position.z,power:lamp.power})),
  })};
}
