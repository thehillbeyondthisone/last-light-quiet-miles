import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {glowTexture} from './visuals.js';
// Other cars in the alley. They follow a lane derived once from the drive map (route space:
// the city's starting frame, heading 0 faces -Z), keep to their right, queue behind whatever is
// ahead (including you), honk when blocked, flash back at high beams, react to your horn and
// are solid: the player's footprint test includes them.
const CAR={halfLength:2.15,halfWidth:.9},PLAYER={front:2.6,rear:1.9,halfWidth:.85};
// Lane centre line x(z) along the alley: per map row, the drivable run nearest the previous row.
export function buildLane(map,{start=0,smooth=6}={}){
  const n=map.resolution,half=map.size/2,cell=map.cell,rowOf=z=>Math.floor((z-map.center.z+half)/cell),colX=i=>map.center.x-half+(i+.5)*cell;
  const xs=new Float32Array(n).fill(NaN),hw=new Float32Array(n).fill(0),j0=rowOf(start);
  for(const step of [-1,1]){
    let prev=Math.floor((0-map.center.x+half)/cell);
    for(let j=j0;j>=0&&j<n;j+=step){
      let best=null;
      for(let i=0;i<n;){if(map.grid[j*n+i]!==4){i++;continue;}let k=i;while(k<n&&map.grid[j*n+k]===4)k++;const mid=(i+k-1)/2,d=prev<i?i-prev:prev>k-1?prev-(k-1):0;if(!best||d<best.d)best={d,mid,w:(k-i)*cell};i=k;}
      if(!best||best.d>6)break;
      xs[j]=colX(best.mid);hw[j]=best.w/2;prev=Math.round(best.mid);
    }
  }
  const rows=[];for(let j=0;j<n;j++)if(Number.isFinite(xs[j]))rows.push(j);
  const first=rows[0],last=rows[rows.length-1],sx=new Float32Array(n),sw=new Float32Array(n);
  for(const j of rows){let a=0,b=0,c=0;for(let k=-smooth;k<=smooth;k++){const r=j+k;if(r>=first&&r<=last&&Number.isFinite(xs[r])){a+=xs[r];b+=hw[r];c++;}}sx[j]=a/c;sw[j]=b/c;}
  const zOf=j=>map.center.z-half+(j+.5)*cell;
  const sample=(arr,z)=>{const f=(z-map.center.z+half)/cell-.5,j=Math.max(first,Math.min(last-1,Math.floor(f))),t=Math.max(0,Math.min(1,f-j));return arr[j]+(arr[j+1]-arr[j])*t;};
  return{zMin:zOf(first)+3,zMax:zOf(last)-3,x:z=>sample(sx,z),halfWidth:z=>sample(sw,z)};
}
// 2D oriented-box overlap (separating axis), boxes given as centre, heading and half extents.
function obbOverlap(a,b){
  const axes=[[Math.cos(a.h),-Math.sin(a.h)],[Math.sin(a.h),Math.cos(a.h)],[Math.cos(b.h),-Math.sin(b.h)],[Math.sin(b.h),Math.cos(b.h)]];
  const corners=o=>{const s=Math.sin(o.h),c=Math.cos(o.h),out=[];for(const lx of [-o.w,o.w])for(const lz of [-o.f,o.r])out.push([o.x+lx*c+lz*s,o.z-lx*s+lz*c]);return out;};
  const ca=corners(a),cb=corners(b);
  for(const [ax,az] of axes){let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;for(const [x,z] of ca){const p=x*ax+z*az;a0=Math.min(a0,p);a1=Math.max(a1,p);}for(const [x,z] of cb){const p=x*ax+z*az;b0=Math.min(b0,p);b1=Math.max(b1,p);}if(a1<b0||b1<a0)return false;}
  return true;
}
function buildCar(color){
  const g=new THREE.Group(),glow=glowTexture();
  const box=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
  const wheel=(x,z)=>new THREE.CylinderGeometry(.33,.33,.24,14).rotateZ(Math.PI/2).translate(x,.33,z);
  const paint=new THREE.MeshStandardMaterial({color,roughness:.32,metalness:.65});
  const dark=new THREE.MeshStandardMaterial({color:0x0b0d10,roughness:.25,metalness:.6});
  // Front of the car is -Z (heading 0), like the player's.
  g.add(new THREE.Mesh(mergeGeometries([box(1.78,.55,4.3,0,.62,0),box(1.6,.12,1.2,0,.95,-1.4),box(1.6,.12,1.0,0,.95,1.55)]),paint));
  g.add(new THREE.Mesh(mergeGeometries([box(1.5,.48,2.0,0,1.14,.15),box(1.82,.18,.2,0,.42,-2.12),box(1.82,.18,.2,0,.42,2.12),wheel(-.82,-1.35),wheel(.82,-1.35),wheel(-.82,1.35),wheel(.82,1.35)]),dark));
  const headMaterial=new THREE.MeshBasicMaterial({color:0xfff3d6,toneMapped:false}),tailMaterial=new THREE.MeshBasicMaterial({color:0x5a0806,toneMapped:false}),amberMaterial=new THREE.MeshBasicMaterial({color:0x2a1500,toneMapped:false});
  g.add(new THREE.Mesh(mergeGeometries([box(.42,.14,.04,-.6,.72,-2.16),box(.42,.14,.04,.6,.72,-2.16)]),headMaterial));
  g.add(new THREE.Mesh(mergeGeometries([box(.46,.13,.04,-.6,.75,2.16),box(.46,.13,.04,.6,.75,2.16)]),tailMaterial));
  g.add(new THREE.Mesh(mergeGeometries([box(.14,.1,.04,-.86,.6,-2.16),box(.14,.1,.04,.86,.6,-2.16),box(.14,.1,.04,-.86,.62,2.16),box(.14,.1,.04,.86,.62,2.16)]),amberMaterial));
  const sprite=(c,x,y,z,size)=>{const s=new THREE.Sprite(new THREE.SpriteMaterial({map:glow,color:c,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.8}));s.position.set(x,y,z);s.scale.set(size,size,1);g.add(s);return s;};
  const heads=[sprite(0xfff0d0,-.6,.72,-2.25,1.1),sprite(0xfff0d0,.6,.72,-2.25,1.1)],tails=[sprite(0xff2010,-.6,.75,2.25,.7),sprite(0xff2010,.6,.75,2.25,.7)];
  // Soft pool of headlight on the wet street ahead; additive, never written to depth.
  const beamMaterial=new THREE.MeshBasicMaterial({map:glow,color:0xfff0c8,transparent:true,opacity:.07,blending:THREE.AdditiveBlending,depthWrite:false});
  const beam=new THREE.Mesh(new THREE.PlaneGeometry(4.5,12).rotateX(-Math.PI/2).translate(0,.06,-8),beamMaterial);g.add(beam);
  g.traverse(o=>{o.castShadow=false;o.receiveShadow=false;});
  return{group:g,headMaterial,tailMaterial,amberMaterial,heads,tails,beamMaterial};
}
export function createTraffic({scene,driveMap,count=3,audio=null,notify=()=>{},enabled=false}){
  enabled=Boolean(enabled);
  const lane=buildLane(driveMap),route=new THREE.Group();route.name='Traffic (route space)';route.matrixAutoUpdate=false;route.visible=enabled;scene.add(route);
  const colors=[0x8a1f24,0x23415f,0xb9b4a6,0x2f4a32,0x4b3a5c];
  const cars=[];
  const length=lane.zMax-lane.zMin;
  for(let i=0;i<count;i++){
    const look=buildCar(colors[i%colors.length]);route.add(look.group);
    // Spread along the alley: alternate directions, none starting near the player.
    const dir=i%2?1:-1,z=lane.zMin+length*((i+.5)/count);
    cars.push({...look,dir,z:Math.abs(z)<25?z-40:z,x:0,h:0,speed:20+i*3,cruise:22+i*3,blockedFor:0,squeeze:0,honkAt:0,flashUntil:0,hazardUntil:0,braking:false,id:i});
  }
  // Keep right of the centre line; `squeeze` (0..1) hugs the wall to edge past a blocking car.
  const laneX=(z,dir,squeeze=0)=>{const hw=lane.halfWidth(z),base=Math.min(1.7,Math.max(0,hw-1.3));return lane.x(z)-dir*(base+squeeze*Math.max(0,hw-1.05-base));};
  const headingAt=(z,dir,squeeze=0)=>{const dx=laneX(z+dir,dir,squeeze)-laneX(z-dir,dir,squeeze);return Math.atan2(-dx,-2*dir);};
  for(const c of cars){c.x=laneX(c.z,c.dir);c.h=headingAt(c.z,c.dir);}
  let lastHighBeam=false,elapsed=0,contacts=0,low=false;const hornReplies=new Set();
  function setEnabled(value){
    enabled=Boolean(value);route.visible=enabled;
    if(!enabled){
      for(const timer of hornReplies)clearTimeout(timer);hornReplies.clear();lastHighBeam=false;
      for(const c of cars){c.hit=false;c.blockedFor=0;c.flashUntil=0;c.hazardUntil=0;}
    }
  }
  const box=(c)=>({x:c.x,z:c.z,h:c.h,w:CAR.halfWidth,f:CAR.halfLength,r:CAR.halfLength});
  // Is the player's footprint at (x,z,heading) clear of every car? Used by the drive model.
  function clear(x,z,heading){if(!enabled)return true;const p={x,z,h:heading,w:PLAYER.halfWidth,f:PLAYER.front,r:PLAYER.rear};for(const c of cars)if(obbOverlap(p,box(c))){c.hit=true;return false;}return true;}
  // Position of `o` in car c's frame: forward distance and lateral offset.
  const rel=(c,ox,oz)=>{const dx=ox-c.x,dz=oz-c.z,s=Math.sin(c.h),k=Math.cos(c.h);return{fwd:-(dx*s+dz*k),side:dx*k-dz*s};};
  function respawn(c,s){
    // Re-enter at the alley end farther from the player, heading back toward them.
    const far=Math.abs(lane.zMax-s.z)>Math.abs(lane.zMin-s.z)?lane.zMax:lane.zMin;
    c.z=far;c.dir=far===lane.zMax?-1:1;c.speed=c.cruise;c.x=laneX(c.z,c.dir);c.h=headingAt(c.z,c.dir);c.blockedFor=0;
  }
  function horn(s){
    if(!enabled)return;
    // Your horn: cars ahead within 35 m answer: flash, hazards, and a short toot if close.
    for(const c of cars){const r=rel({x:s.x,z:s.z,h:s.heading},c.x,c.z);if(r.fwd>0&&r.fwd<35&&Math.abs(r.side)<6){c.flashUntil=elapsed+.6;c.hazardUntil=elapsed+2.5;if(r.fwd<15&&elapsed>c.honkAt){c.honkAt=elapsed+2;const timer=setTimeout(()=>{hornReplies.delete(timer);honk(c,s);},350);hornReplies.add(timer);}}}
  }
  function honk(c,s){if(!enabled||!audio)return;const dx=c.x-s.x,dz=c.z-s.z,dist=Math.hypot(dx,dz),right=Math.cos(s.heading)*dx-Math.sin(s.heading)*dz;audio.otherHorn(Math.max(-1,Math.min(1,right/Math.max(4,dist))),dist);}
  function update(s,dt){
    if(!enabled)return;
    elapsed+=dt;
    route.matrix.makeTranslation(-s.x,0,-s.z).premultiply(new THREE.Matrix4().makeRotationY(-s.heading));route.matrixWorldNeedsUpdate=true;
    const highBeam=s.lights===2;
    for(const c of cars){
      // Gap to the nearest thing ahead in this lane: the player or another car.
      let gap=Infinity,player=false;
      const rp=rel(c,s.x,s.z);if(rp.fwd>0&&Math.abs(rp.side)<2.3-c.squeeze*.3){gap=rp.fwd-CAR.halfLength-PLAYER.front;player=true;}
      for(const o of cars){if(o===c)continue;const r=rel(c,o.x,o.z);if(r.fwd>0&&Math.abs(r.side)<2.0&&r.fwd-2*CAR.halfLength<gap){gap=r.fwd-2*CAR.halfLength;player=false;}}
      const want=c.hit?0:gap<3?0:gap<14?c.cruise*(gap-3)/11:c.cruise;c.hit=false;
      const before=c.speed;c.speed+=(want-c.speed)*Math.min(1,dt*(want<c.speed?2.5:.7));c.braking=c.speed<before-.05||c.speed<.5;
      if(c.speed<1&&gap<6&&player){c.blockedFor+=dt;if(c.blockedFor>3&&elapsed>c.honkAt){c.honkAt=elapsed+4;honk(c,s);c.flashUntil=elapsed+.4;}}else if(!player||gap>12)c.blockedFor=0;
      // Blocked a while: creep over to the wall and edge past; drift back once clear.
      c.squeeze+=((c.blockedFor>5?1:0)-c.squeeze)*Math.min(1,dt*(c.blockedFor>5?.6:.3));
      if(c.blockedFor>5&&c.speed<4&&Math.abs(rp.side)>1.95)c.speed=Math.min(8,c.speed+dt*4);
      c.z+=c.dir*c.speed/3.6*dt;c.x=laneX(c.z,c.dir,c.squeeze);c.h=headingAt(c.z,c.dir,c.squeeze);
      if(c.z>lane.zMax+1||c.z<lane.zMin-1){const r=rel({x:s.x,z:s.z,h:s.heading},c.x,c.z);if(Math.hypot(c.x-s.x,c.z-s.z)>30||r.fwd<0)respawn(c,s);else{c.z=Math.max(lane.zMin-1,Math.min(lane.zMax+1,c.z));c.speed=0;}}
      // High beams in an oncoming driver's eyes get a flash back.
      if(highBeam&&!lastHighBeam){const r=rel(c,s.x,s.z);if(r.fwd>0&&r.fwd<70&&Math.abs(r.side)<8)c.flashUntil=elapsed+.5;}
      c.group.position.set(c.x,0,c.z);c.group.rotation.y=c.h;
      const flash=elapsed<c.flashUntil,hazard=elapsed<c.hazardUntil&&Math.sin(elapsed*8)>0;
      c.headMaterial.color.setScalar(flash?1.6:1);c.heads.forEach(h=>h.scale.setScalar(flash?2.4:1.1));c.beamMaterial.opacity=flash?.5:.22;
      c.tailMaterial.color.set(c.braking?0xff1a0a:0x5a0806);c.tails.forEach(t=>t.scale.setScalar(c.braking?1.1:.7));
      c.amberMaterial.color.set(hazard?0xffa020:0x2a1500);
      c.group.visible=!low||Math.hypot(c.x-s.x,c.z-s.z)<80;
    }
    if(s.bumped){for(const c of cars)if(Math.hypot(c.x-s.x,c.z-s.z)<6&&elapsed>c.honkAt){c.honkAt=elapsed+3;c.hazardUntil=elapsed+4;contacts++;honk(c,s);notify('Another driver leans on the horn');}}
    lastHighBeam=highBeam;
  }
  return{update,clear,horn,lane,cars,route,get enabled(){return enabled;},setEnabled,setQuality(value){low=value;},diagnostics:()=>({enabled,cars:cars.map(c=>({z:+c.z.toFixed(1),x:+c.x.toFixed(1),dir:c.dir,speed:+c.speed.toFixed(1),flashing:elapsed<c.flashUntil,hazards:elapsed<c.hazardUntil})),lane:{zMin:+lane.zMin.toFixed(1),zMax:+lane.zMax.toFixed(1)},contacts})};
}
