import * as THREE from 'three/webgpu';
import {positionGeometry,normalGeometry,materialColor,modelWorldMatrix,vec2,vec4,sin,float,fract,smoothstep,texture,normalMap} from 'three/tsl';
import {applyBotanicalSurface,applyBotanicalDeformation} from '../tsl/botanicalBreathing.js';
import {createRoomSurfaceTextures} from './surfaceTextures.js';
import {createBotanicalAtlas} from './botanicalAtlas.js';

// RoundedBoxGeometry concentrates every subdivision in its bevels and leaves
// each broad center as one quad. Here the flat regions need regular vertices
// too, so adjoining surfaces follow the same nonlinear breathing field.
function createDeformableRoundedBox(size,radius,fine,upholstery=null){
  const half=size.map(length=>length*.5),r=Math.min(radius,...half);
  const bevelSteps=fine?4:3,spacing=upholstery?(fine?.09:.155):(fine?.08:.16);
  const knots=half.map(h=>{
    const inner=h-r,values=[];
    for(let i=0;i<bevelSteps;i++)values.push(-h+r*i/bevelSteps);
    const middleSteps=Math.max(1,Math.ceil(inner*2/spacing));
    for(let i=0;i<=middleSteps;i++)values.push(-inner+inner*2*i/middleSteps);
    for(let i=1;i<=bevelSteps;i++)values.push(inner+r*i/bevelSteps);
    // Fully rounded thin pillows have no flat center along their depth axis.
    // Keep one center knot so that zero-area faces cannot poison folded normals.
    return upholstery?values.filter((value,index)=>!index||Math.abs(value-values[index-1])>1e-8):values;
  });
  const geometry=new THREE.BoxGeometry(...size,...knots.map(axis=>axis.length-1));
  const positions=geometry.attributes.position,normals=geometry.attributes.normal;
  const source=new THREE.Vector3(),closest=new THREE.Vector3(),normal=new THREE.Vector3();
  for(let i=0;i<positions.count;i++){
    source.fromBufferAttribute(positions,i);
    for(let axis=0;axis<3;axis++){
      const values=knots[axis],index=Math.round((source.getComponent(axis)/size[axis]+.5)*(values.length-1));
      source.setComponent(axis,values[Math.max(0,Math.min(values.length-1,index))]);
      closest.setComponent(axis,Math.max(-half[axis]+r,Math.min(half[axis]-r,source.getComponent(axis))));
    }
    normal.copy(source).sub(closest).normalize();
    source.copy(closest).addScaledVector(normal,r);
    positions.setXYZ(i,source.x,source.y,source.z);normals.setXYZ(i,normal.x,normal.y,normal.z);
  }
  if(upholstery)softenUpholstery(geometry,size,upholstery.seed);
  geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}

const clamp=value=>Math.max(0,Math.min(1,value));
const ease=(a,b,value)=>{const t=clamp((value-a)/(b-a));return t*t*(3-2*t);};
const bell=(value,width)=>Math.exp(-Math.pow(value/width,2));

// Give the cloth an authored resting shape before the live breathing graph:
// depressed seat centers, soft filled bolsters, corner gathers and a pillow tuck.
// These are actual millimetre/centimetre folds, rather than dark crease decals.
function softenUpholstery(geometry,size,seed=0){
  const p=geometry.attributes.position,n=geometry.attributes.normal;
  const half=size.map(length=>length*.5),seat=size[1]<size[2]*.5;
  const pillow=size[0]<.85&&size[1]<.85&&size[2]<.35;
  for(let i=0;i<p.count;i++){
    let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
    const qx=x/half[0],qy=y/half[1],qz=z/half[2];
    const tangent=(q,normal)=>clamp(1-q*q*(1-Math.abs(normal)));
    const fullness=tangent(qx,nx)*tangent(qy,ny)*tangent(qz,nz);
    const fill=(pillow?.016:.010)*fullness;
    x+=nx*fill;y+=ny*fill;z+=nz*fill;
    if(seat){
      const dish=Math.pow(clamp(1-qx*qx)*clamp(1-qz*qz),1.25);
      y-=.026*dish*Math.max(0,ny);
    }else{
      const belly=clamp(1-qx*qx)*clamp(1-qy*qy);
      z+=nz*(pillow?.011:.006)*belly;
    }
    const a=qx,b=seat?qz:qy,facing=seat?Math.max(0,ny):Math.abs(nz);
    let gathers=0;
    for(const sx of [-1,1])for(const sy of [-1,1]){
      const da=a-sx*.79,db=b-sy*.79;
      const across=(da*sy-db*sx)*Math.SQRT1_2;
      const inward=-(da*sx+db*sy)*Math.SQRT1_2;
      const length=bell(inward-.16,.23);
      const valley=bell(across,.105);
      const shoulders=bell(Math.abs(across)-.14,.085)*.39;
      const amplitude=(pillow?.010:.007)*(1+Math.sin(seed*2.3+sx+sy)*.18);
      gathers+=(shoulders-valley)*length*amplitude;
    }
    x+=nx*gathers*facing;y+=ny*gathers*facing;z+=nz*gathers*facing;
    if(pillow){
      const tuck=bell(qx,.25)*ease(.42,.98,qy);
      y-=.038*tuck;
      z-=nz*.013*tuck*ease(.25,.9,Math.abs(qz));
    }
    p.setXYZ(i,x,y,z);
  }
  geometry.computeVertexNormals();
  // Box faces have separate indices/UVs. Weld their normals by position after
  // shaping so the rounded silhouette stays smooth across those authoring seams.
  const groups=new Map(),normals=geometry.attributes.normal;
  for(let i=0;i<p.count;i++){
    const key=`${Math.round(p.getX(i)*1e5)},${Math.round(p.getY(i)*1e5)},${Math.round(p.getZ(i)*1e5)}`;
    let group=groups.get(key);if(!group){group={indices:[],x:0,y:0,z:0};groups.set(key,group);}
    group.indices.push(i);group.x+=normals.getX(i);group.y+=normals.getY(i);group.z+=normals.getZ(i);
  }
  for(const group of groups.values()){
    const length=Math.hypot(group.x,group.y,group.z)||1;
    for(const i of group.indices)normals.setXYZ(i,group.x/length,group.y/length,group.z/length);
  }
}

/** Small original scene for comparing the reference's material and motion.
 * Everything is procedural; no video, reference pixels or downloaded assets. */
export function createBreathingRoom({clock,amount,growth,detail,rolling=float(.75)}){
  const root=new THREE.Group(),resources=new Set();
  root.name='Botanical breathing / room';
  const fine=detail.value>.5;
  const surfaceTextures=createRoomSurfaceTextures({fine});
  Object.values(surfaceTextures).forEach(value=>resources.add(value));
  const atlas=createBotanicalAtlas({fine});resources.add(atlas);
  // Original (undeformed) world coordinates keep growth continuous over the
  // wall corner and across separate cushions rather than restarting each mesh.
  const world=modelWorldMatrix.mul(vec4(positionGeometry,1)).xyz;
  const surfacePoint=vec2(world.x.add(world.z.mul(.6)),world.y.add(world.z.mul(.8)));
  function material(color,{pattern=true,scale=3.5,relief=.035,fabric=false,
    kind='room',size,seed=0,strength=1}={}){
    const Material=fabric&&fine?THREE.MeshPhysicalNodeMaterial:THREE.MeshStandardNodeMaterial;
    const m=new Material({color,roughness:fabric?.92:.89});
    if(fabric&&fine){
      m.sheen=.24;m.sheenRoughness=.88;m.sheenColor.set(color).multiplyScalar(.55);
    }
    if(kind==='cushion')m.userData.upholstery={seed};
    let substrate=float(.5);
    if(pattern){
      const grainPoint=fabric?vec2(positionGeometry.x.add(positionGeometry.z.mul(.25)),
        positionGeometry.y.add(positionGeometry.z.mul(.85))).mul(3.5):surfacePoint.mul(2.1);
      const grain=texture(fabric?surfaceTextures.linen:surfaceTextures.plaster,grainPoint.add(vec2(seed*.19,seed*.31)));
      substrate=grain.a;
      m.colorNode=materialColor.rgb.mul(substrate.sub(.5).mul(fabric?.43:.24).add(1));
      m.normalNode=normalMap(grain.rgb,vec2(fabric?.36:.22));
      m.roughnessNode=substrate.sub(.5).mul(fabric?.12:.09).add(fabric?.93:.88).clamp(.75,.99);
    }
    if(kind==='cushion'&&size){
      // Piping and shallow crease shading stay in the original material graph,
      // so the seams stretch with each cushion without additional mesh draws.
      const q=positionGeometry.div(vec4(size[0]*.5,size[1]*.5,size[2]*.5,1).xyz);
      const seat=size[1]<size[2];
      const a=q.x,b=seat?q.z:q.y;
      const facing=seat?normalGeometry.y.abs():normalGeometry.z.abs();
      const edge=a.abs().max(b.abs());
      const ring=edge.sub(.85).abs();
      const piping=float(1).sub(smoothstep(.012,.038,ring)).mul(smoothstep(.55,.92,facing));
      const seamShadow=float(1).sub(smoothstep(.02,.075,ring)).mul(smoothstep(.55,.92,facing));
      const creases=sin(a.mul(13).add(b.mul(3)).add(seed)).abs().pow(18)
        .mul(smoothstep(.50,.95,edge)).mul(smoothstep(.55,.92,facing));
      m.colorNode=m.colorNode.mul(float(1).sub(seamShadow.mul(.10)).sub(creases.mul(.025))).add(materialColor.rgb.mul(piping).mul(.065));
      m.roughnessNode=m.roughnessNode.add(piping.mul(.025)).add(creases.mul(.018)).clamp(.75,.99);
    }
    if(pattern)applyBotanicalSurface(m,{point:surfacePoint,clock,amount,patternAmount:growth,detail,scale,relief,
      atlas,substrate,kind:fabric?'fabric':'plaster',seed});
    applyBotanicalDeformation(m,{clock,amount,rolling,kind,size,seed,strength});resources.add(m);return m;
  }
  const plaster=material(0xd0d2c5,{scale:2.8,relief:.042});
  const darkLinen=material(0x777b79,{scale:3.1,fabric:true});
  const wood=material(0x695047,{pattern:false}),ivory=material(0xe2d9c7,{pattern:false});
  // Analytic floor boards replace dozens of seam meshes and their shadow draws.
  const grain=sin(positionGeometry.z.mul(8).add(sin(positionGeometry.x.mul(55)))).mul(.035).add(.97);
  const seam=float(1).sub(smoothstep(.0,.025,fract(positionGeometry.x.div(.24)).sub(.5).abs()));
  wood.colorNode=materialColor.rgb.mul(grain).mul(float(1).sub(seam.mul(.30)));
  const bronze=material(0x665c4b,{pattern:false});
  function box(name,size,position,m,round=0){
    const segments=size.map(length=>Math.max(1,Math.min(fine?96:56,Math.ceil(length*(fine?10:6)))));
    const geometry=round?createDeformableRoundedBox(size,round,fine,m.userData.upholstery):new THREE.BoxGeometry(...size,...segments);
    const mesh=new THREE.Mesh(geometry,m);mesh.name=name;mesh.position.set(...position);
    mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);resources.add(geometry);return mesh;
  }
  box('Back wall',[7.8,3.35,.12],[0,1.67,-1.9],plaster);
  box('Right wall',[.12,3.35,6],[3.9,1.67,.95],plaster);
  box('Ceiling',[7.8,.12,6],[0,3.38,.95],plaster);
  box('Oak floor',[7.8,.12,6],[0,-.08,.95],wood);
  // Trim embeds into plaster instead of floating just in front of it. Its
  // regular center vertices resolve the same bow as the surrounding wall.
  box('Crown / back',[7.8,.11,.16],[0,3.14,-1.81],ivory,.02);
  box('Crown / right',[.16,.11,6],[3.81,3.14,.95],ivory,.02);
  box('Skirting / back',[7.8,.13,.14],[0,.075,-1.81],ivory,.012);
  box('Skirting / right',[.14,.13,6],[3.81,.075,.95],ivory,.012);
  box('Woven rug',[4.25,.025,2.2],[.1,.005,1.0],material(0xa49585,{scale:3.8,fabric:true}),.02);
  for(const x of [-2.05,1.85])for(const z of [-1.36,-.42])box('Sofa foot',[.10,.17,.10],[x,.085,z],wood,.018);
  box('Sofa lower body',[4.45,.35,1.3],[-.1,.31,-.97],darkLinen,.12);
  const cushionMaterial=(size,seed,color=0x9b9e94,strength=1)=>material(color,{scale:3.2,
    fabric:true,relief:.045,kind:'cushion',size,seed,strength});
  box('Sofa back',[4.3,1.02,.30],[-.1,.92,-1.46],cushionMaterial([4.3,1.02,.30],.15,0x9b9e94,.45),.11);
  for(const [i,x] of [-2.25,2.05].entries())box('Sofa rounded arm',[.33,.65,1.38],[x,.59,-.94],
    cushionMaterial([.33,.65,1.38],i*.7+.8,0x9b9e94,.7),.14);
  for(let i=0;i<3;i++){
    const x=-1.52+i*1.42;
    box(`Seat cushion ${i+1}`,[1.38,.25,1.08],[x,.57,-.845],cushionMaterial([1.38,.25,1.08],i*.53+.4),.10);
    const back=box(`Back cushion ${i+1}`,[1.35,.74,.30],[x,1.03,-1.28],
      cushionMaterial([1.35,.74,.30],i*.53+.6),.12);back.rotation.x=-.11;
  }
  const pillow=box('Mauve pillow',[.65,.63,.22],[1.42,.94,-1.03],
    cushionMaterial([.65,.63,.22],1.9,0x80646c,1.15),.11);pillow.rotation.z=-.18;pillow.rotation.x=-.17;
  const cushion=box('Olive pillow',[.59,.57,.23],[-1.72,.94,-1.02],
    cushionMaterial([.59,.57,.23],2.7,0x8c8b69,1.15),.11);cushion.rotation.z=.2;
  // Draped textile with actual folds; the same broad deformation crosses it.
  const clothGeometry=new THREE.PlaneGeometry(1.25,1.9,fine?42:24,fine?52:30),positions=clothGeometry.attributes.position;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),v=(positions.getY(i)+.95)/1.9;
    positions.setXYZ(i,x-1.1,.12+Math.min(1,v*1.6)*.58+Math.sin(x*28+v*5)*.035,
      .20-v*1.55+Math.max(0,v-.67)*1.7);
  }
  clothGeometry.computeVertexNormals();resources.add(clothGeometry);
  const clothMaterial=material(0x89828a,{scale:2.7,fabric:true});clothMaterial.side=THREE.DoubleSide;
  const cloth=new THREE.Mesh(clothGeometry,clothMaterial);cloth.castShadow=cloth.receiveShadow=true;root.add(cloth);
  // A recognizable framed seascape is an important stable visual reference.
  box('Picture wooden frame',[1.43,1.03,.065],[-.35,2.16,-1.79],wood,.018);
  box('Picture mat',[1.33,.93,.022],[-.35,2.16,-1.739],ivory);
  const art=new THREE.MeshStandardNodeMaterial({roughness:1});resources.add(art);
  const x=positionGeometry.x,y=positionGeometry.y;
  const horizon=sin(x.mul(9)).mul(.02).add(.015);
  const sea=y.lessThan(horizon);
  art.colorNode=sea.select(
    float(.5).add(sin(x.mul(24).add(y.mul(67))).mul(.15)).mul(new THREE.Color(0x6a929b)),
    float(.84).add(sin(x.mul(6).add(y.mul(13))).mul(.10)).mul(new THREE.Color(0xa4b9be)));
  applyBotanicalDeformation(art,{clock,amount,rolling});
  box('Seascape',[1.10,.69,.014],[-.35,2.16,-1.717],art);
  const lamp=new THREE.Mesh(new THREE.CylinderGeometry(.022,.022,1.88,16),bronze);lamp.position.set(2.95,.97,-1.02);root.add(lamp);resources.add(lamp.geometry);
  const shade=new THREE.Mesh(new THREE.CylinderGeometry(.27,.36,.43,40,8,true),ivory);shade.position.set(2.95,2.03,-1.02);root.add(shade);resources.add(shade.geometry);ivory.side=THREE.DoubleSide;
  const lampLight=new THREE.PointLight(0xffd5a4,7,4,2);lampLight.position.set(2.95,1.95,-1.02);root.add(lampLight);
  const base=new THREE.Mesh(new THREE.CylinderGeometry(.22,.25,.045,32),bronze);base.position.set(2.95,.025,-1.02);root.add(base);resources.add(base.geometry);
  return {root,dispose(){resources.forEach(r=>r.dispose());root.removeFromParent();}};
}
