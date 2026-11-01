import * as THREE from 'three/webgpu';
import {canvasTexture,seeded,glowTexture,glow,label} from './visuals.js';
import {rainIntensity} from './driveWeather.js';
const LOOP=384;
export function roadCurve(u){return 2.5*Math.sin(u/LOOP*Math.PI*2)+1.2*Math.sin(u/LOOP*Math.PI*4);}
export function wrapRoad(z){return ((z+LOOP-18)%LOOP+LOOP)%LOOP-LOOP+18;}
export function createRoad(scene){
  const world=new THREE.Group();world.name='East Port — original 384m loop';scene.add(world);const random=seeded(1138),dummy=new THREE.Object3D(),gmap=glowTexture();
  const wet=canvasTexture(256,256,(c,w,h)=>{c.fillStyle='#26303b';c.fillRect(0,0,w,h);for(let i=0;i<12000;i++){const v=25+random()*65;c.fillStyle=`rgba(${v},${v+8},${v+12},.35)`;const x=random()*w,y=random()*h;c.fillRect(x,y,1+random()*2,1);}for(let i=0;i<25;i++){c.fillStyle='#50697712';c.fillRect(random()*w,random()*h,.4+random()*2,12+random()*110);}}).texture;wet.wrapS=wet.wrapT=THREE.RepeatWrapping;wet.repeat.set(4,9);
  const asphalt=new THREE.MeshStandardMaterial({map:wet,color:0x74828e,roughness:.25,metalness:.22});const pavement=new THREE.MeshStandardMaterial({color:0x242f3c,roughness:.7});const concrete=new THREE.MeshStandardMaterial({color:0x2d3944,roughness:.8});
  function instances(geometry,material,count){const m=new THREE.InstancedMesh(geometry,material,count);m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;world.add(m);return m;}
  const road=instances(new THREE.BoxGeometry(11,.08,24.1),asphalt,16),sidewalk=instances(new THREE.BoxGeometry(3,.18,24.1),pavement,32),edge=instances(new THREE.BoxGeometry(.1,.012,24.1),new THREE.MeshBasicMaterial({color:0x728b8e}),32);
  const dashes=instances(new THREE.BoxGeometry(.105,.014,2.7),new THREE.MeshBasicMaterial({color:0xbbaaa4}),64),curb=instances(new THREE.BoxGeometry(.15,.23,24.1),concrete,32);
  const poles=instances(new THREE.CylinderGeometry(.044,.075,7.6,6),new THREE.MeshStandardMaterial({color:0x1a2b38,metalness:.6,roughness:.5}),32),arms=instances(new THREE.BoxGeometry(2.6,.056,.058),new THREE.MeshStandardMaterial({color:0x344b56,metalness:.6}),32);
  const lamps=instances(new THREE.BoxGeometry(.63,.045,.22),new THREE.MeshBasicMaterial({color:0xeccbb3}),32);
  const reflections=instances(new THREE.PlaneGeometry(2.8,14),new THREE.MeshBasicMaterial({map:canvasTexture(64,128,(c,w,h)=>{const g=c.createLinearGradient(0,0,w,0);g.addColorStop(0,'rgba(166,181,197,0)');g.addColorStop(.5,'rgba(173,219,220,.16)');g.addColorStop(1,'rgba(166,181,197,0)');c.fillStyle=g;c.fillRect(0,0,w,h);c.globalCompositeOperation='destination-out';for(let i=0;i<35;i++){c.fillStyle=`rgba(0,0,0,${random()*.85})`;c.fillRect(0,random()*h,w,1+random()*3);}}).texture,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}),32);
  const windows=canvasTexture(128,256,(c,w,h)=>{c.fillStyle='#09131e';c.fillRect(0,0,w,h);for(let y=6;y<h;y+=15)for(let x=8;x<w;x+=19){if(random()>.42){const warm=random()>.58;c.fillStyle=warm?'#b29869':'#598fa0';c.globalAlpha=.2+random()*.65;c.fillRect(x,y,9,6);c.globalAlpha=1;}}}).texture;
  const buildingMat=new THREE.MeshStandardMaterial({map:windows,color:0x697987,emissiveMap:windows,emissive:0xffffff,emissiveIntensity:.8,roughness:.75});const buildings=instances(new THREE.BoxGeometry(1,1,1),buildingMat,96);
  const buildingData=Array.from({length:96},(_,i)=>({x:(i%2?1:-1)*(10+random()*25)-2.2,z:18-Math.floor(i/2)*8,w:4+random()*7,h:5+random()*31,d:5+random()*8,color:new THREE.Color().setHSL(.53+random()*.1,.15,.52+random()*.30)}));buildingData.forEach((b,i)=>buildings.setColorAt(i,b.color));
  const shopTexture=canvasTexture(512,256,(c,w,h)=>{c.fillStyle='#142631';c.fillRect(0,0,w,h);c.fillStyle='#31434a';c.fillRect(8,30,496,185);c.fillStyle='#111e29';for(let i=0;i<5;i++){c.fillRect(15+i*100,44,84,161);c.fillStyle=i%2?'#4b5a54':'#3a5f64';c.fillRect(20+i*100,49,74,144);c.fillStyle='#1a3136';c.fillRect(20+i*100,151,74,42);c.fillStyle='#111e29';}c.fillStyle='#9a8771';c.fillRect(7,20,498,4);c.fillStyle='#8ba4a1';for(let i=0;i<6;i++)c.fillRect(10+i*100,41,4,163);c.fillStyle='#263b45';c.fillRect(0,217,512,39);c.fillStyle='#495965';for(let y=221;y<h;y+=8)c.fillRect(0,y,w,1);}).texture;
  const shopMat=new THREE.MeshStandardMaterial({map:shopTexture,color:0x9bb0be,emissiveMap:shopTexture,emissive:0x7aa0a5,emissiveIntensity:.3,roughness:.48});const storefronts=instances(new THREE.BoxGeometry(7,2.7,4),shopMat,32);
  const lampGlows=instances(new THREE.PlaneGeometry(1.15,1.15),new THREE.MeshBasicMaterial({map:gmap,color:0xf0c79e,transparent:true,opacity:.42,depthWrite:false,blending:THREE.AdditiveBlending}),32);
  const signData=[];const signNames=['MIDNIGHT','NIGHTLINE','24 / CAFE','KASETTE','AFTER HOURS','EAST PORT','ZERO','STEREO'];
  for(let i=0;i<16;i++){
    const side=i%2?1:-1,group=new THREE.Group(),color=i%3===0?'#e8a780':i%3===1?'#81c8d0':'#b29be2';const sign=label(signNames[i%8],2.8,.56,color,'#142029',40);sign.rotation.y=side*-Math.PI/2;group.add(sign);
    const strip=new THREE.Mesh(new THREE.BoxGeometry(.055,.065,3.1),new THREE.MeshBasicMaterial({color}));strip.position.y=-.31;group.add(strip);
    const bloom=glow(gmap,new THREE.Color(color),3.1,group,[side*-.05,0,0]);bloom.material.opacity=.15;
    world.add(group);signData.push({group,side,z:-12-i*24});
  }
  const gantry=new THREE.Group();world.add(gantry);const gantryMat=new THREE.MeshStandardMaterial({color:0x455560,metalness:.65,roughness:.4});
  for(const x of [-8.5,4.1]){const post=new THREE.Mesh(new THREE.CylinderGeometry(.08,.08,8,8),gantryMat);post.position.set(x,4,0);gantry.add(post);}const rail=new THREE.Mesh(new THREE.BoxGeometry(12.6,.12,.13),gantryMat);rail.position.set(-2.2,7.2,0);gantry.add(rail);
  const highway=canvasTexture(1024,256,(c,w,h)=>{c.fillStyle='#144043';c.fillRect(0,0,w,h);c.strokeStyle='#adc8ac';c.lineWidth=7;c.strokeRect(12,12,w-24,h-24);c.fillStyle='#d4e6c9';c.font='50px sans-serif';c.fillText('EAST PORT',44,82);c.font='30px monospace';c.fillText('COAST ROAD / 01',44,145);c.font='64px sans-serif';c.fillText('↓       ↓',632,167);c.font='22px monospace';c.fillText('ALL NIGHT',44,213);});const sign=new THREE.Mesh(new THREE.PlaneGeometry(5.2,1.35),new THREE.MeshBasicMaterial({map:highway.texture}));sign.position.set(-1.0,6.24,.04);gantry.add(sign);
  // Distant silhouettes remain stable; the moving foreground is deterministic.
  const skyline=instances(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x17223c,emissive:0x090e1d,roughness:.9}),28);
  for(let i=0;i<28;i++){dummy.position.set((i-14)*12,10+random()*15,-290-random()*80);dummy.scale.set(9+random()*12,24+random()*28,12);dummy.rotation.set(0,0,0);dummy.updateMatrix();skyline.setMatrixAt(i,dummy.matrix);}
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(700,900),new THREE.MeshStandardMaterial({color:0x090f1c,roughness:.55}));ground.rotation.x=-Math.PI/2;ground.position.set(0,-.12,-240);world.add(ground);
  const sky=canvasTexture(32,256,(c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#050b17');g.addColorStop(.6,'#101c35');g.addColorStop(.9,'#363344');g.addColorStop(1,'#222c40');c.fillStyle=g;c.fillRect(0,0,w,h);}).texture;const dome=new THREE.Mesh(new THREE.SphereGeometry(440,24,12),new THREE.MeshBasicMaterial({map:sky,side:THREE.BackSide,fog:false}));world.add(dome);
  // Procedural rainfall stays outside the cabin: one draw, no per-drop raycasts.
  const rainCount=420,rainPositions=new Float32Array(rainCount*6),rainData=Array.from({length:rainCount},()=>({x:(random()-.5)*32,y:random()*18,z:-2-random()*55,len:.15+random()*.28}));const rainGeo=new THREE.BufferGeometry();rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPositions,3).setUsage(THREE.DynamicDrawUsage));const rain=new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0x809eaa,transparent:true,opacity:.22,depthWrite:false}));rain.frustumCulled=false;world.add(rain);
  const lights=[];for(const x of [-.47,.47]){const light=new THREE.SpotLight(0xd7ddc6,27,75,.29,.75,1.2);light.position.set(x,.75,-1.72);light.target.position.set(x,.05,-28);scene.add(light,light.target);lights.push(light);}
  const pools=[];for(const x of [-.55,.55]){const pool=new THREE.Mesh(new THREE.PlaneGeometry(2.4,26),new THREE.MeshBasicMaterial({map:gmap,color:0xe8dab5,transparent:true,opacity:.20,depthWrite:false,blending:THREE.AdditiveBlending}));pool.rotation.x=-Math.PI/2;pool.position.set(x,.047,-15);world.add(pool);pools.push(pool);}
  const streetLight=new THREE.PointLight(0xffc88d,5.5,21,2);streetLight.position.set(2.8,5,-10);scene.add(streetLight);const cyanLight=new THREE.PointLight(0x60beca,3.1,17,2);cyanLight.position.set(-6,2.5,-7);scene.add(cyanLight);
  let low=false,lastTravel=-1;
  function set(m,index,x,y,z,sx=1,sy=1,sz=1,yaw=0,pitch=0){dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.rotation.set(pitch,yaw,0);dummy.updateMatrix();m.setMatrixAt(index,dummy.matrix);}
  function xAt(z,s){return roadCurve(s.travel-z)-roadCurve(s.travel)-s.lane;}
  function update(s,dt,time){
    if(Math.abs(s.travel-lastTravel)>.008){lastTravel=s.travel;
      for(let i=0;i<16;i++){const z=wrapRoad(6-i*24+s.travel%24),cx=xAt(z,s),yaw=-(roadCurve(s.travel-z+1)-roadCurve(s.travel-z-1))*.5;set(road,i,cx-2.2,0,z,1,1,1,yaw);
        for(let side=0;side<2;side++){const j=i*2+side,dir=side?1:-1,x=cx-2.2+dir*5.75;set(sidewalk,j,x+dir*1.4,.05,z,1,1,1,yaw);set(edge,j,cx-2.2+dir*5.3,.049,z,1,1,1,yaw);set(curb,j,x,.06,z,1,1,1,yaw);set(poles,j,x+dir*.9,3.88,z);set(arms,j,x-dir*.35,7.63,z);set(lamps,j,x-dir*1.2,7.595,z);set(lampGlows,j,x-dir*1.2,7.58,z+.02);set(reflections,j,x-dir*1.15,.051,z,1,1,1,0,-Math.PI/2);reflections.setColorAt(j,new THREE.Color(side?0x80c5d3:0xe7b197));set(storefronts,j,cx-2.2+dir*10,1.35,z);}
        for(let k=0;k<4;k++){const dz=z-12+k*6,dx=xAt(dz,s);set(dashes,i*4+k,dx-2.2,.051,dz,1,1,1,yaw);}
      }
      buildingData.forEach((b,i)=>{const z=wrapRoad(b.z+s.travel%LOOP);set(buildings,i,b.x+xAt(z,s),b.h/2,z,b.w,b.h,b.d);});
      for(const b of signData){const z=wrapRoad(b.z+s.travel%LOOP);b.group.position.set(xAt(z,s)-2.2+b.side*8.2,2.4,z);}
      const gz=wrapRoad(-96+s.travel%LOOP);gantry.position.set(xAt(gz,s),0,gz);
      [road,sidewalk,edge,dashes,curb,poles,arms,lamps,lampGlows,reflections,buildings,storefronts].forEach(m=>m.instanceMatrix.needsUpdate=true);reflections.instanceColor.needsUpdate=true;
    }
    const storm=rainIntensity(s);rain.visible=storm>0&&!low;rainGeo.setDrawRange(0,Math.round(rainData.length*storm)*2);if(rain.visible){rainData.forEach((r,i)=>{r.y-=dt*12;r.z+=s.speed/3.6*dt*.35;if(r.y<.15){r.y=18;r.z=-2-random()*55;}rainPositions.set([r.x,r.y,r.z,r.x+.02,r.y-r.len,r.z+.01],i*6);});rainGeo.attributes.position.needsUpdate=true;}
    lights.forEach(l=>{l.intensity=s.lights===2?48:s.lights===1?27:0;l.distance=s.lights===2?100:70;});pools.forEach(p=>{p.visible=s.lights>0;p.material.opacity=s.lights===2?.26:.14;});
    streetLight.intensity=4+Math.sin(time*.7)*.7;cyanLight.intensity=low?1.2:3.1;
  }
  update({travel:0,lane:0,rain:true,lights:1,speed:0},0,0);
  return{update,mesh:road,sky:{mesh:dome},originalRain:rain,setQuality:(value)=>{low=value;reflections.visible=!value;lampGlows.visible=!value;signData.forEach(b=>b.group.children[2].visible=!value);},loopLength:LOOP};
}
