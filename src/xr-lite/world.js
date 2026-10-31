import * as THREE from 'three/webgpu';
import {createJourneyLayout,createJourneyMap} from '../z31/journeyLayout.js';

// A generated coast, sharing the full game's route and collision authority.
// Culling changes instanced batches at 5 Hz; no asset requests or extra passes.
export function createLiteWorld(scene){
  const layout=createJourneyLayout(),driveMap=createJourneyMap(layout),frame=new THREE.Group();
  frame.name='XR Lite / Midnight Coast';scene.add(frame);
  const box=new THREE.BoxGeometry(1,1,1),dummy=new THREE.Object3D(),batches=[];
  let seed=1984,clock=1,low=false,surface=driveMap.sample(.5,0),visibleInstances=0;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};
  const standard=(color,extra={})=>new THREE.MeshStandardNodeMaterial({color,roughness:.85,...extra});
  const light=(color,extra={})=>new THREE.MeshBasicNodeMaterial({color,toneMapped:false,...extra});
  function texture(w,h,paint){const c=document.createElement('canvas');c.width=w;c.height=h;paint(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
  function batch(name,material,reach=220,geometry=box){
    const data=[];let mesh;
    const b={data,reach,
      add(x,y,z,sx,sy,sz,yaw=0,pitch=0,color=null){dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.rotation.set(pitch,yaw,0,'YXZ');dummy.updateMatrix();data.push({x,z,radius:Math.max(sx,sz)/2,matrix:dummy.matrix.clone(),color:color?new THREE.Color(color):null});},
      finish(){mesh=new THREE.InstancedMesh(geometry,material,data.length);mesh.name=name;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;mesh.count=0;frame.add(mesh);batches.push(b);},
      refresh(x,z){let count=0;for(const p of data){if(Math.hypot(p.x-x,p.z-z)>reach*(low?.78:1)+p.radius)continue;mesh.setMatrixAt(count,p.matrix);if(p.color)mesh.setColorAt(count,p.color);count++;}mesh.count=count;mesh.visible=count>0;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;return count;}
    };return b;
  }
  function place(b,p,offset,y,sx,sy,sz,color=null,pitch=0){b.add(p.x+Math.cos(p.heading)*offset,p.y+y,p.z-Math.sin(p.heading)*offset,sx,sy,sz,p.heading,pitch,color);}
  function mesh(name,positions,indices,material){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();const m=new THREE.Mesh(g,material);m.name=name;frame.add(m);return m;}
  const positions=[],indices=[],paint=[],paintIndices=[];
  function quad(pos,ind,corners){const k=pos.length/3;corners.forEach(p=>pos.push(...p));ind.push(k,k+1,k+2,k+1,k+3,k+2);}
  function stripe(p,offset,width,length){const nx=Math.cos(p.heading),nz=-Math.sin(p.heading),dx=-Math.sin(p.heading),dz=-Math.cos(p.heading);quad(paint,paintIndices,[[-1,-1],[1,-1],[-1,1],[1,1]].map(([s,e])=>[p.x+nx*(offset+s*width/2)+dx*e*length/2,p.y+.047,p.z+nz*(offset+s*width/2)+dz*e*length/2]));}
  for(const segment of layout.segments){const start=positions.length/3;segment.samples.forEach((p,i)=>{const nx=Math.cos(p.heading)*segment.width/2,nz=-Math.sin(p.heading)*segment.width/2;positions.push(p.x-nx,p.y+.025,p.z-nz,p.x+nx,p.y+.025,p.z+nz);if(i){const k=start+i*2;indices.push(k-2,k-1,k,k-1,k+1,k);}if(i%3===0){stripe(p,0,.12,3);if(segment.width>12){stripe(p,-3.4,.1,3);stripe(p,3.4,.1,3);}}});}
  for(const b of layout.parkingBays)quad(positions,indices,[[b.x-b.width/2,b.y+.025,b.z-b.length/2],[b.x-b.width/2,b.y+.025,b.z+b.length/2],[b.x+b.width/2,b.y+.025,b.z-b.length/2],[b.x+b.width/2,b.y+.025,b.z+b.length/2]]);
  const road=mesh('XR Lite / continuous coast road',positions,indices,standard(0x1a2a39,{roughness:.62,metalness:.12,emissive:0x03080f}));
  mesh('XR Lite / lane paint',paint,paintIndices,light(0x91a8aa));
  const rails=batch('XR Lite / safety barriers',standard(0x526577));
  const edges=batch('XR Lite / cyan edge lights',light(0x346875),190);
  const piers=batch('XR Lite / expressway supports',standard(0x1b2b38),250);
  const poles=batch('XR Lite / light poles',standard(0x344857));
  const lamps=batch('XR Lite / amber and cyan lamps',light(0xffffff),250);
  const roofs=batch('XR Lite / tunnel walls and roof',standard(0x273644),240);
  const tunnelLights=batch('XR Lite / tunnel amber strips',light(0xe9a56f),180);
  const windows=texture(128,256,(c,w,h)=>{c.fillStyle='#182b3b';c.fillRect(0,0,w,h);for(let y=8;y<h;y+=16)for(let x=9;x<w;x+=19){c.fillStyle=random()<.35?'#223c4a':random()<.5?'#b89b72':'#658e9c';c.fillRect(x,y,7,5);}});
  const buildings=batch('XR Lite / East Port buildings',standard(0xffffff,{map:windows,emissiveMap:windows,emissive:0x7599af,emissiveIntensity:.48}),280);
  const skyline=batch('XR Lite / skyline',standard(0x1b2b43,{emissive:0x060c18}),600);
  const neon=batch('XR Lite / shop neon',light(0xffffff),200);
  const docks=batch('XR Lite / harbor and Bay Rest',standard(0x3a4c59),280);
  const streak=texture(32,64,(c,w,h)=>{const g=c.createRadialGradient(w/2,h/2,1,w/2,h/2,h/2);g.addColorStop(0,'rgba(230,255,255,.35)');g.addColorStop(1,'rgba(180,220,255,0)');c.fillStyle=g;c.fillRect(0,0,w,h);});
  const pools=batch('XR Lite / painted neon light pools',light(0xffffff,{map:streak,transparent:true,opacity:.2,depthWrite:false,blending:THREE.AdditiveBlending}),110,new THREE.PlaneGeometry(1,1));
  const signs=[],names=['MIDNIGHT','EAST PORT','KASETTE','24 H / CAFE','AFTER HOURS','BAY REST','COAST / 01','NOODLES'];
  const signMap=texture(1024,512,(c,w)=>{c.textAlign='center';c.textBaseline='middle';c.font='bold 40px sans-serif';names.forEach((label,i)=>{const y=i*64;c.fillStyle='#102631';c.fillRect(0,y,w,64);c.strokeStyle=i%2?'#e7ad88':'#85d8df';c.lineWidth=2;c.strokeRect(4,y+4,w-8,56);c.fillStyle=c.strokeStyle;c.fillText(label,w/2,y+33);});});
  let signIndex=0;
  for(const segment of layout.segments)for(let i=0;i<segment.samples.length-1;i+=3){
    const p=segment.samples[i],next=segment.samples[Math.min(i+3,segment.samples.length-1)],length=Math.hypot(next.x-p.x,next.z-p.z),mid={...p,x:(p.x+next.x)/2,y:(p.y+next.y)/2,z:(p.z+next.z)/2};
    if(segment.id==='highway'||segment.id==='return')for(const side of [-1,1]){if(segment.id==='return'&&Math.cos(p.heading)*side>0&&Math.abs(p.z)<43&&p.x>620)continue;place(rails,mid,side*(segment.width/2-.1),.55,.2,.75,length+.15);place(edges,mid,side*(segment.width/2-.18),.96,.035,.035,length+.15);}
    if(p.covered){place(roofs,mid,0,5.6,segment.width+1,.45,length+.2);for(const side of [-1,1]){place(roofs,mid,side*(segment.width/2+.1),2.8,.4,5.6,length+.2);place(tunnelLights,mid,side*3.7,5.32,.15,.05,length+.2);}}
    if(i%12===0&&!p.covered){for(const side of [-1,1]){const color=side===1?0xe5ae78:0x80cad7,offset=side*(segment.width/2+1.2);place(poles,p,offset,3.25,.12,6.5,.12);place(poles,p,offset-side*.9,6.45,1.9,.09,.09);place(lamps,p,offset-side*1.65,6.36,.65,.05,.25,color);place(pools,p,side*(segment.width/2-1),.06,2.6,10,1,color,-Math.PI/2);}if(p.y>3)place(piers,p,0,-p.y/2-.1,2.3,p.y,2.3);}
    const urban=segment.id==='approach'||segment.id==='local'||segment.id==='return'&&(p.zone==='East Port'||p.zone==='Harbor return');
    if(urban&&i%12===0)for(const side of [-1,1]){const w=8+random()*9,h=9+random()*24,d=9+random()*10,offset=side*(segment.width/2+d/2+5),x=p.x+Math.cos(p.heading)*offset,z=p.z-Math.sin(p.heading)*offset;if(driveMap.isDrivable(x,z,{y:p.y}))continue;place(buildings,p,offset,h/2,w,h,d,new THREE.Color().setHSL(.54+random()*.09,.18,.55+random()*.3));place(neon,p,side*(segment.width/2+3.2),3.9,.07,.11,6,side>0?0x76ced2:0xdf9f87);if(signIndex<64){const q=new THREE.Object3D();q.position.set(p.x+Math.cos(p.heading)*side*(segment.width/2+3.15),p.y+3.1,p.z-Math.sin(p.heading)*side*(segment.width/2+3.15));q.rotation.y=p.heading-side*Math.PI/2;q.updateMatrix();signs.push({matrix:q.matrix.clone(),index:signIndex++%8});}}
  }
  for(let i=0;i<65;i++){const x=-180+random()*1050,z=-1150+random()*1400,h=25+random()*75;if(layout.segments.some(s=>s.samples.some((p,j)=>j%6===0&&Math.hypot(p.x-x,p.z-z)<35)))continue;skyline.add(x,h/2-2,z,12+random()*20,h,15+random()*20,random()*.2);}
  for(let i=0;i<5;i++){const x=760+i*75,z=-120+i*105;docks.add(x,.8,z,12,2,90);docks.add(x,16,z-22,2,32,2);docks.add(x-13,30,z-22,46,2,2);docks.add(x-34,21,z-22,.4,18,.4);lamps.add(x,31.2,z-22,.4,.2,.4,0,0,0xd9a57e);docks.add(x+30,1.2,z+10,13,3,42);docks.add(x+30,4,z+17,8,3,9);}
  for(const b of layout.parkingBays){docks.add(b.x+b.width*.32,1.7,b.z+b.length*.32,8,3.4,5);for(const side of [-1,1])docks.add(b.x+b.width*.35,.45,b.z+side*b.length*.42,3,.9,.8);}
  [rails,edges,piers,poles,lamps,roofs,tunnelLights,buildings,skyline,neon,docks,pools].forEach(b=>b.finish());
  const signPos=[],signUV=[],signIndices=[],point=new THREE.Vector3();
  for(const s of signs){const k=signPos.length/3;[[-1.65,-.4],[1.65,-.4],[-1.65,.4],[1.65,.4]].forEach(([x,y],i)=>{point.set(x,y,0).applyMatrix4(s.matrix);signPos.push(point.x,point.y,point.z);signUV.push(i%2,1-(s.index+(i<2?1:0))/8);});signIndices.push(k,k+1,k+2,k+1,k+3,k+2);}
  const signMesh=mesh('XR Lite / neon sign atlas',signPos,signIndices,light(0xffffff,{map:signMap,side:THREE.DoubleSide}));signMesh.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(signUV,2));
  const land=new THREE.Mesh(new THREE.PlaneGeometry(1380,2100),standard(0x0a1721));land.rotation.x=-Math.PI/2;land.position.set(-10,-.6,-450);land.name='XR Lite / coast';frame.add(land);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(1800,2500),standard(0x0b2536,{roughness:.42,metalness:.18,emissive:0x020b12}));water.rotation.x=-Math.PI/2;water.position.set(1580,-1.2,-400);water.name='XR Lite / bay water';frame.add(water);
  const inverse=new THREE.Matrix4(),yaw=new THREE.Matrix4(),pitch=new THREE.Matrix4();
  function update(state,dt=0){surface=driveMap.sample(state.x,state.z,{segmentId:state.roadSegment,y:state.roadHeight})||surface;driveMap.setHint(surface);state.roadHeight=surface.y;state.roadPitch=surface.pitch;state.roadSegment=surface.segmentId;state.roadZone=surface.zone;state.roadCovered=surface.covered;inverse.makeTranslation(-state.x,-surface.y,-state.z);inverse.premultiply(yaw.makeRotationY(-state.heading));inverse.premultiply(pitch.makeRotationX(-surface.pitch));inverse.decompose(frame.position,frame.quaternion,frame.scale);frame.updateMatrixWorld(true);clock+=dt;if(clock>=.2){clock=0;visibleInstances=batches.reduce((sum,b)=>sum+b.refresh(state.x,state.z),0);}}
  update({x:0,z:0,heading:0},0);
  return {update,driveMap,layout,frame,mesh:road,loopLength:layout.routes.highway.length,setQuality(value){low=!!value;clock=1;},diagnostics:()=>({lite:true,externalAssets:0,renderTargets:0,batches:batches.length,visibleInstances,route:'Midnight Coast',surface:{...surface},map:driveMap.diagnostics()})};
}

