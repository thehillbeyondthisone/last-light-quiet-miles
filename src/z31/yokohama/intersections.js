import * as THREE from 'three/webgpu';

// © OpenStreetMap contributors, ODbL. Traffic signal, name and crossing nodes
// from the two OSM API map boxes in tools/yokohama/trees.mjs. The placement of
// the metalwork, translated legends and road paint dimensions are illustrative.
// [signal id, incoming crossing id, outgoing crossing id, Japanese, English,
//  place the mast on the approach instead of after a turn].
const junctions=[
  [286622491,8458410191,2253966915,'日本丸','Nippon Maru'],
  [280902866,3245395519,3395058664,'さくら通り西','Sakura-dori W.'],
  [1064014694,3395058666,3395063374,'けやき通り西','Keyaki-dori W.',true],
  [283016301,3395063338,3395063356,'美術館南','Museum South'],
  [283015982,3395065206,3395065231,'みなとみらい駅前','Minato Mirai Sta.'],
  [283015872,3395065209,3395065212,'みなとみらいホール','Minato Mirai Hall'],
  [281755174,3395065219,3395063294,'パシフィコ横浜前','Pacifico Yokohama',true],
  [283626704,3395063343,3395058669,'国際橋','Kokusai Bridge'],
  [281755076,5151493683,5151493690,'カップヌードルパーク入口','Cupnoodles Park Ent.'],
  [290321919,3257601336,984969223,'赤レンガ倉庫','Red Brick Warehouse'],
  [281755133,3245776292,3245617742,'横浜税関前','Yokohama Customs',true],
  [292233751,3245776300,3245776128,'警察本部前','Police Headquarters'],
  [292233503,null,3123803411,'海岸通三丁目','Kaigan-dori 3'],
  [283626891,3245709816,null,'海岸通四丁目','Kaigan-dori 4',true],
  [286264384,3245393359,null,'本町四丁目','Honcho 4',true],
  [8521153908,8458130642,null,'市役所','City Hall',true],
];

// Leave the source road and the cruise line untouched. Use the actual width
// at each crossing, including the different carriageways of a divided street.
export function planIntersections(mapData,layout){
  const {nodeIds,points,segments}=mapData.route;
  const elevation=layout.internationalBridge?.elevation??(()=>0);
  const centers=[],crossings=[],signals=[];
  function crossing(id,incoming){
    if(!id)return null;
    const i=nodeIds.indexOf(id);
    if(i<=0||i>=points.length-1)return null;
    const road=segments.find(s=>i>=s.startIndex&&i<=s.endIndex);
    if(!road?.width)return null;
    // Align to the kerb that actually carries the mast. Averaging both
    // tangents on the Customs turn puts its footing in the outside lane.
    const [x,z]=points[i],a=points[incoming?i-1:i],b=points[incoming?i:i+1];
    const heading=Math.atan2(a[0]-b[0],a[1]-b[1]);
    const c=Math.cos(heading),s=Math.sin(heading);
    const local=(side,back)=>({x:x+c*side+s*back,z:z-s*side+c*back});
    const line=road.oneway==='yes'?road.width:road.width/2;
    const result={id,x,z,heading,local,half:road.width/2,stopWidth:incoming?line:0};
    crossings.push(result);
    return result;
  }
  junctions.forEach(([id,enter,exit,ja,en,near],index)=>{
    const i=nodeIds.indexOf(id);
    if(i<0)return;
    const [x,z]=points[i];
    centers.push({x,z});
    const before=crossing(enter,true),after=crossing(exit,false);
    const edge=near?before:after;
    if(!edge)return;
    const pole=edge.local(-edge.half-.82,near?2.85:-2.85);
    signals.push({...pole,y:elevation(pole.x,pole.z),id,index,ja,en,heading:edge.heading,
      reach:Math.min(edge.half+.55,5.5),aspect:'green'});
  });
  const blocked=[...centers,...crossings,...signals];
  // Keep lamp columns, studs and dash caps out of the crossing and turn box.
  const excludes=p=>blocked.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<7.5**2);
  return {crossings,signals,elevation,excludes};
}

// One atlas for all overhead signs. Reserve the upper left swatch of the
// first panel for the light lenses, which multiply it by a linear HDR tint.
function nameAtlas(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#ebefe9';ctx.fillRect(0,0,1024,1024);
  ctx.textAlign='center';ctx.textBaseline='middle';
  junctions.forEach(([,,,ja,en],i)=>{
    const x=(i%2)*512,y=(i>>1)*128;
    ctx.strokeStyle='#18466f';ctx.lineWidth=4;
    ctx.strokeRect(x+9,y+8,494,112);
    ctx.fillStyle='#063359';ctx.font='bold 58px "Yu Gothic", "Meiryo", sans-serif';
    ctx.fillText(ja,x+256,y+46,465);
    ctx.font='bold 32px Arial, sans-serif';
    ctx.fillText(en,x+256,y+94,460);
  });
  ctx.fillStyle='white';ctx.fillRect(0,0,7,6);
  const atlas=new THREE.CanvasTexture(canvas);
  atlas.colorSpace=THREE.SRGBColorSpace;
  return atlas;
}

// Reuse the same templates for every junction and upload a single indexed
// buffer for each material. Only the road paint samples the slope per vertex.
function batch(lit=false){
  const positions=[],normals=[],colors=[],uvs=[],indices=[];
  const m=new THREE.Matrix4(),matrix=new THREE.Matrix3(),v=new THREE.Vector3();
  const color=new THREE.Color(),rotation=new THREE.Matrix4(),frame=new THREE.Matrix4();
  function place({x,y,z,heading}){
    frame.makeRotationY(heading).setPosition(x,y,z);
  }
  function add(g,tint,x,y,z,w,h,d,{label,angle=0,pitch=0,grade}={}){
    color.set(tint);
    m.makeRotationY(angle);
    if(pitch)m.multiply(rotation.makeRotationZ(pitch));
    m.scale(v.set(w,h,d)).setPosition(x,y,z).premultiply(frame);
    matrix.getNormalMatrix(m);
    const start=positions.length/3,{position,normal,uv}=g.attributes;
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(m);
      if(grade)v.y+=grade(v.x,v.z);
      positions.push(v.x,v.y,v.z);
      v.fromBufferAttribute(normal,i).applyNormalMatrix(matrix);
      normals.push(v.x,v.y,v.z);colors.push(color.r,color.g,color.b);
      if(lit){
        if(label===undefined)uvs.push(3/1024,1-3/1024);
        else uvs.push((label%2+uv.getX(i))/2,1-((label>>1)+1-uv.getY(i))/8);
      }
    }
    for(const index of g.index.array)indices.push(start+index);
  }
  function mesh(material,name){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    if(lit)g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    g.setIndex(indices);g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,material);
    mesh.name='Yokohama / '+name;
    return mesh;
  }
  return {place,add,mesh,count:()=>indices.length};
}

function lensGlow(city,lights){
  const data=new Uint8Array(64*64*4);
  for(let i=0;i<4096;i++){
    const r=Math.hypot(i%64-31.5,(i>>6)-31.5)/32;
    data.set([255,255,255,Math.min(255,240*Math.max(0,1-r)**3/(1+12*r))],4*i);
  }
  const map=new THREE.DataTexture(data,64,64);
  map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,color:new THREE.Color(.058,1.55,.88)});
  material.addEventListener('dispose',()=>map.dispose());
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(),material,lights.length);
  mesh.name='Yokohama / signal lens glints';
  mesh.userData.collisionHeightIgnore=true;mesh.frustumCulled=false;
  mesh.visible=false;
  city.add(mesh);
  const m=new THREE.Matrix4(),scale=new THREE.Vector3();
  return (state,low)=>{
    mesh.count=0;
    if(!low)for(const p of lights){
      const dx=state.x-p.x,dz=state.z-p.z,d=Math.hypot(dx,dz);
      const facing=(dx*Math.sin(p.heading)+dz*Math.cos(p.heading))/Math.max(.1,d);
      if(d>=235||facing<=.38)continue;
      const fade=THREE.MathUtils.smoothstep(facing,.38,.89)*(1-THREE.MathUtils.smoothstep(d,165,235));
      m.makeRotationY(p.heading).scale(scale.setScalar((2.8+d*.011)*fade)).setPosition(p.x,p.y,p.z);
      mesh.setMatrixAt(mesh.count++,m);
    }
    mesh.visible=mesh.count>0;
    if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;
    return mesh.count;
  };
}

export function createIntersections({city,mapData,layout}){
  const {crossings,signals,elevation,excludes}=planIntersections(mapData,layout);
  const hardware=batch(),lamps=batch(true),lights=[];
  const box=new THREE.BoxGeometry(),tube=new THREE.CylinderGeometry(.5,.5,1,8,1,false);
  const face=new THREE.PlaneGeometry(),roadPlane=new THREE.PlaneGeometry().rotateX(-Math.PI/2);
  const disk=new THREE.CircleGeometry(.5,16);
  const steel=0x53616b,trim=0x879696,rubber=0x171f26;
  let stripes=0;
  for(const p of crossings){
    hardware.place({...p,y:0});
    const paint=(x,z,w,d,color,height=.046)=>hardware.add(roadPlane,color,x,height,z,w,1,d,{grade:elevation});
    const count=Math.floor((2*p.half-.46)/.93);
    for(let i=0;i<count;i++){
      const x=.93*(i-(count-1)/2);
      paint(x,0,.48,3.55,i%3?0xcacac0:0xb8bdb5);
      stripes++;
    }
    if(p.stopWidth)paint(-p.half+p.stopWidth/2,3.35,p.stopWidth-.78,.40,0xe5e1ce);
    for(const side of [-1,1])for(let j=0;j<5;j++){
      paint((p.half+.60)*side,(j-2)*.31,.55,.288,0xd59d43,-.039);
    }
  }

  for(const p of signals){
    const arm=p.reach,head=arm-.48;
    hardware.place(p);lamps.place(p);
    // Column, concrete footing and braced outreach. The lowest point over
    // the carriageway is 4.86 m above the sidewalk datum.
    hardware.add(tube,steel,0,3.18,0,.20,6.60,.20);
    hardware.add(tube,trim,0,.29,0,.31,.82,.31);
    hardware.add(box,steel,arm/2,5.87,0,arm+.12,.115,.12);
    hardware.add(box,steel,arm/4,6.12,0,Math.hypot(arm/2,.5),.06,.07,{pitch:-Math.atan2(.5,arm/2)});
    hardware.add(box,steel,head,5.60,.015,.10,.56,.10);
    hardware.add(box,trim,head,5.30,.105,1.48,.57,.24);
    hardware.add(box,rubber,head,5.30,.232,1.40,.49,.04);
    const plateWidth=Math.min(2.95,head-1.05),plateX=.14+plateWidth/2;
    hardware.add(box,steel,plateX,5.30,.06,plateWidth+.07,plateWidth/4+.07,.12);
    for(const x of [.28,plateWidth])hardware.add(box,steel,x,5.64,.03,.06,.44,.07);
    lamps.add(face,0xffffff,plateX,5.30,.13,plateWidth,plateWidth/4,1,{label:p.index});
    // The cruise route has a continuous green phase. Dark amber and red
    // lenses remain in their hoods, and no timing logic changes the car.
    for(let i=0;i<3;i++){
      const xx=head+(i-1)*.45;
      hardware.add(box,steel,xx,5.50,.357,.39,.027,.26);
      if(i===0){
        lamps.add(disk,new THREE.Color(.025,4.7,2.15),xx,5.30,.261,.342,.342,1);
        const c=Math.cos(p.heading),s=Math.sin(p.heading);
        lights.push({x:p.x+xx*c+.47*s,y:p.y+5.3,z:p.z-xx*s+.47*c,heading:p.heading});
      }else hardware.add(disk,i===1?0x4a4228:0x4b252c,xx,5.30,.261,.342,.342,1);
    }
  }
  const essentials=hardware.count();
  for(const p of signals){
    hardware.place(p);
    // Service panel, fastening collars and pole reflectors are close details.
    hardware.add(box,steel,-.11,1.18,0,.30,.55,.39);
    hardware.add(box,trim,-.11,1.18,.203,.265,.496,.027);
    for(const y of [.73,.86,5.87,6.37])hardware.add(tube,trim,0,y,0,.24,.075,.24);
    hardware.add(box,0xe6bc4b,0,1.73,.097,.10,.29,.025);
  }
  for(const g of [box,tube,face,roadPlane,disk])g.dispose();
  const metal=hardware.mesh(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.52}),
    'zebra crossings and signal masts');
  const atlas=nameAtlas();
  const material=new THREE.MeshBasicMaterial({map:atlas,vertexColors:true});
  material.addEventListener('dispose',()=>atlas.dispose());
  const faces=lamps.mesh(material,'intersection names and green lights');
  faces.userData.collisionHeightIgnore=true;
  city.add(metal,faces);
  const glow=lensGlow(city,lights);
  let low=false,timer=1,visibleGlints=0;
  function update(state,dt=0){
    timer+=dt;if(timer<.15)return;
    timer=0;visibleGlints=glow(state,low);
  }
  function setQuality(value){
    low=!!value;timer=1;
    metal.geometry.setDrawRange(0,low?essentials:metal.geometry.index.count);
  }
  return {update,setQuality,excludes,diagnostics:()=>({signals:signals.length,crossings:crossings.length,
    stripes,visibleGlints,low,drawCalls:2+Number(!!visibleGlints),additionalRenderTargets:0})};
}
