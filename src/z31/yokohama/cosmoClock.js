import * as THREE from 'three/webgpu';
import {attribute,cos,mix,positionLocal,sin,smoothstep,time,uniform,vec3} from 'three/tsl';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {bindClockReflection} from './clockReflection.js';

// Senyo's dimensions and ride duration. Bearing estimated against PLATEAU
// orthophoto 18/232752/103428, not an engineering survey of the frame.
export const CLOCK={radius:50,height:112.5,cars:60,seconds:900,bearing:8};
const step=Math.PI*2/CLOCK.cars;
export const clockAngle=seconds=>seconds*(2*Math.PI/CLOCK.seconds);

function clockPanel(wheel){
  const canvas=document.createElement('canvas');canvas.width=384;canvas.height=128;
  const ctx=canvas.getContext('2d'),texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const panel=new THREE.MeshBasicMaterial({map:texture,color:new THREE.Color(2.7,2.4,2.2)});
  for(const side of [-1,1]){
    const face=new THREE.Mesh(new THREE.PlaneGeometry(14,4.8),panel);
    face.position.z=side*3.25;face.rotation.y=side<0?Math.PI:0;
    face.name='Cosmo Clock / time display';wheel.add(face);
  }
  let last='';
  return ()=>{
    const now=new Date(),label=[now.getHours(),now.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':');
    if(label===last)return;
    last=label;
    ctx.fillStyle='#0e111c';ctx.fillRect(0,0,384,128);
    ctx.fillStyle='#ff9766';ctx.font='bold 114px monospace';ctx.textAlign='center';
    ctx.fillText(label,192,104);texture.needsUpdate=true;
  };
}

export function createCosmoClock({city,poi,steel,waterMaterial,waveNormal}){
  const {radius,height,cars,bearing}=CLOCK;
  const wheel=new THREE.Group(),rotor=new THREE.Group();
  wheel.name='Yokohama / Cosmo Clock silhouette';wheel.position.set(poi.x,height-radius,poi.z);
  wheel.rotation.y=(90-bearing)*Math.PI/180;
  city.add(wheel);wheel.add(rotor);
  function draw(geometry,material,label,parent=wheel){
    const mesh=new THREE.Mesh(geometry,material);mesh.name='Cosmo Clock / '+label;
    parent.add(mesh);return mesh;
  }
  function merge(parts){
    const geometry=mergeGeometries(parts);
    parts.forEach(g=>g.dispose());return geometry;
  }
  const frame=[],ribs=[],diagonals=[];
  for(const side of [-1,1]){
    for(const front of [-1,1]){
      const bottom=new THREE.Vector3(side*21,-height+radius,front*6.8);
      const top=new THREE.Vector3(0,0,front*2.65);
      const center=bottom.clone().lerp(top,.5);
      const leg=new THREE.CylinderGeometry(.87,1.25,bottom.distanceTo(top),8);
      leg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),top.sub(bottom).normalize()));
      frame.push(leg.translate(center.x,center.y,center.z));
    }
  }
  draw(merge(frame),new THREE.MeshStandardMaterial({color:0x8eabbc,emissive:0x102336}),'supports');
  const rim=new THREE.MeshBasicMaterial({color:new THREE.Color(.12,2.3,2.85)});
  draw(new THREE.TorusGeometry(radius,.32,5,180),rim,'illuminated rim',rotor);
  draw(new THREE.TorusGeometry(radius-2.85,.15,5,180),rim,'inner rim',rotor);
  for(let i=0;i<cars;i++){
    const angle=i*step;
    const rib=new THREE.BoxGeometry(.21,radius-3,.23,1,16,1).translate(0,(radius+1)/2,0).rotateZ(angle);
    rib.setAttribute('sector',new THREE.Float32BufferAttribute(new Float32Array(rib.attributes.position.count).fill(angle),1));
    ribs.push(rib);
    for(const sign of [-1,1]){
      const diagonal=new THREE.BoxGeometry(.13,3.83,.18).rotateZ(sign*.735)
        .translate(sign*1.29,radius-1.46,0).rotateZ(angle);
      diagonals.push(diagonal);
    }
  }
  draw(merge(diagonals),steel,'lattice',rotor);
  // Real 3D bars carry a slow moving light program. Nothing fills the gaps.
  const lights=new THREE.MeshBasicNodeMaterial(),a=attribute('sector','float'),r=positionLocal.xy.length();
  const wave=sin(a.mul(3).add(r.mul(.065)).sub(time.mul(.42))).mul(.5).add(.5);
  const bright=cos(r.mul(.42).sub(time.mul(1.55)).add(a.mul(6))).mul(.5).add(.5).pow(4);
  // Fold the existing spokes, preserving their attachment to the hub and
  // rim. The real clock, rim and carriages keep running independently.
  const fold=uniform(0),prism=uniform(0),music=uniform(0),clockPhase=uniform(0);
  const petal=sin(a.mul(10).add(r.mul(.17)).sub(clockPhase));
  const anchored=sin(r.sub(2).div(radius-3).clamp(0,1).mul(Math.PI));
  const relief=anchored.mul(fold).mul(petal);
  lights.positionNode=positionLocal.add(vec3(cos(a).mul(6),sin(a).mul(6),9).mul(relief));
  const silk=smoothstep(-.8,.95,cos(r.mul(.38).add(petal.mul(3)).sub(clockPhase)));
  const lacquer=mix(vec3(2.9,.47,.035),vec3(.07,2.65,1.42),silk);
  const color=mix(mix(vec3(.025,1.25,2.5),vec3(2.5,.09,.70),wave),lacquer,prism);
  lights.colorNode=color.mul(bright.mul(1.9).add(.54).add(music)).mul(r.div(37).clamp(.28,1));
  draw(merge(ribs),lights,'LED spokes',rotor);
  const axle=new THREE.CylinderGeometry(3.55,3.55,6,20).rotateX(Math.PI/2);
  draw(axle,steel,'axle');
  const clock=clockPanel(wheel);clock();
  const carsBody=new THREE.InstancedMesh(new THREE.BoxGeometry(2.5,2.55,2.55),steel,cars);
  const glazing=new THREE.InstancedMesh(new THREE.BoxGeometry(2.53,1.22,2.57),new THREE.MeshBasicMaterial(),cars);
  for(let i=0;i<cars;i++)glazing.setColorAt(i,i%3?new THREE.Color(1.65,.66,.22):new THREE.Color(.23,1.36,2.25));
  carsBody.name='Cosmo Clock / suspended gondolas';glazing.name='Cosmo Clock / windows';
  // Upright cars have the same bounds at any angle.
  carsBody.boundingSphere=glazing.boundingSphere=new THREE.Sphere(new THREE.Vector3(),radius+4);
  wheel.add(carsBody,glazing);
  bindClockReflection(waterMaterial,wheel,radius,waveNormal);
  let elapsed=0,next=0;
  const m=new THREE.Matrix4();
  function update(dt,state,low){
    elapsed+=dt;
    const score=state.nightMix;
    if(score){
      const fade=THREE.MathUtils.smoothstep(Math.hypot(state.x-poi.x,state.z-poi.z),low?240:380,low?390:580);
      fold.value=Math.min(1,score.dmt)*(1-fade);
      prism.value=Math.min(1,fold.value+score.lsd*.84);
      music.value=score.pulse*.34+score.phrase*.45;
      clockPhase.value=score.clock*.86+score.phrase*2;
      rim.color.setRGB(.12+prism.value*1.95,2.3-prism.value*.8,2.85-prism.value*2.2);
    }
    if(elapsed<next)return;
    const near=Math.hypot(state.x-poi.x,state.z-poi.z)<420;
    next=elapsed+(near?(low?.15:.066):.6);
    rotor.rotation.z=clockAngle(elapsed);
    clock();
    for(let i=0;i<cars;i++){
      const a=rotor.rotation.z+i*step,x=-Math.sin(a)*radius,y=Math.cos(a)*radius-1.24;
      carsBody.setMatrixAt(i,m.makeTranslation(x,y,0));
      glazing.setMatrixAt(i,m.makeTranslation(x,y+.14,0));
    }
    carsBody.instanceMatrix.needsUpdate=glazing.instanceMatrix.needsUpdate=true;
  }
  update(0,poi,false);
  return {update,diagnostics:()=>({...CLOCK,angle:rotor.rotation.z,fold:fold.value,prism:prism.value})};
}
