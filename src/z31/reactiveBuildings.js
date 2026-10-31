import * as THREE from 'three/webgpu';
import {attribute,float,uniform,uv,vec2,vec3,texture,positionWorld,mix,smoothstep,sin,fract,floor,step,abs,hue} from 'three/tsl';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
const TYPES=['spectrum-slab','terrace-stack','twin-spires'];

// Use the outside of the entire reachable street strip, including each building's
// ends. Nothing decorative becomes an obstacle inside the car's collision map.
export function planReactiveBuildings(map,{count=12}={}){
  if(!map?.grid||!map.resolution)return [];
  const {resolution:n,cell,size,center,grid}=map,half=size/2;
  const rows=[];
  for(let j=0;j<n;j++){
    let left=n,right=-1;
    for(let i=0;i<n;i++)if(grid[j*n+i]===4){left=Math.min(left,i);right=Math.max(right,i);}
    if(right>=left)rows.push({j,z:center.z-half+(j+.5)*cell,left:center.x-half+left*cell,right:center.x-half+(right+1)*cell});
  }
  if(!rows.length)return [];
  const minZ=rows[0].z,maxZ=rows.at(-1).z,span=maxZ-minZ;
  const plans=[];
  // Start with a near pair, then alternate landmarks down the full alley.
  const start=Math.min(-15,maxZ-12),end=minZ+12;
  for(let i=0;i<count;i++){
    const fraction=Math.floor(i/2)/Math.max(1,Math.ceil(count/2)-1);
    const z=start+(end-start)*fraction+(i%2? -7:0),length=[17,15,13][i%3];
    const strip=rows.filter(row=>Math.abs(row.z-z)<=length/2+1);
    if(!strip.length||strip.length*cell<length*.75)continue;
    const side=i%2?1:-1;
    const edge=side<0?Math.min(...strip.map(row=>row.left))-.65:Math.max(...strip.map(row=>row.right))+.65;
    plans.push({id:i,type:TYPES[i%3],side,x:edge,z,length,depth:6.5+(i%3),height:[29,36,43][i%3],base:3.6,palette:i%3});
  }
  return span>14?plans:[];
}

function tag(geometry,columns,rows,palette,type){
  const count=geometry.attributes.position.count,data=new Float32Array(count*4);
  for(let i=0;i<count;i++)data.set([columns,rows,palette,type],i*4);
  geometry.setAttribute('facadeData',new THREE.BufferAttribute(data,4));return geometry;
}

// A sidewalk can be inset from the upper wall: its drivable boundary is not a
// useful mounting surface. Sample the original facade once, before the world
// starts moving, so window retrofits sit on visible masonry rather than behind
// it. These upper elevations all clear the 2.2 m vehicle envelope.
const FACADE_HEIGHTS=[4,7.2,10.6];
const materialIsWall=m=>/concrete|plaster|window|\broom\b/i.test(m?.name||'');

function facadeRaycastBuckets(walls,plans){
  const buckets=new Map(),geometries=[],fallback=[],epsilon=1e-6;
  const zs=plans.flatMap(plan=>Array.from({length:16},(_,column)=>(plan.id<2?-26-plan.id*9:plan.z)+column+.5-8));
  const first=Math.floor(Math.min(...zs)-epsilon),last=Math.floor(Math.max(...zs)+epsilon);
  for(const mesh of walls){
    // Keep custom/instanced raycasts intact. The original alley uses static meshes.
    if(mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.raycast!==THREE.Mesh.prototype.raycast){fallback.push(mesh);continue;}
    const source=mesh.geometry,position=source.attributes.position;
    if(!position)continue;
    const local=new Float64Array(position.count*3),worldY=new Float64Array(position.count),worldZ=new Float64Array(position.count),vertex=new THREE.Vector3();
    // Quantized GLB attributes otherwise get decoded for every triangle of every
    // ray. Float64 keeps exactly the coordinates returned by getVertexPosition.
    for(let i=0;i<position.count;i++){
      mesh.getVertexPosition(i,vertex);vertex.toArray(local,i*3);vertex.applyMatrix4(mesh.matrixWorld);worldY[i]=vertex.y;worldZ[i]=vertex.z;
    }
    const decoded=new THREE.BufferAttribute(local,3),bounds=new THREE.Box3().setFromBufferAttribute(decoded),sphere=bounds.getBoundingSphere(new THREE.Sphere());
    const index=source.index,count=index?.count??position.count,range=source.drawRange;
    const groups=Array.isArray(mesh.material)?source.groups:[{start:0,count,materialIndex:0}];
    const materialBuckets=new Map();
    for(const group of groups){
      const material=Array.isArray(mesh.material)?mesh.material[group.materialIndex]:mesh.material;
      if(!materialIsWall(material))continue;
      const begin=Math.max(0,group.start,range.start),end=Math.min(count,group.start+group.count,range.start+range.count);
      for(let i=begin;i<end;i+=3){
        const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
        const minY=Math.min(worldY[a],worldY[b],worldY[c]),maxY=Math.max(worldY[a],worldY[b],worldY[c]);
        if(!FACADE_HEIGHTS.some(y=>y>=minY-epsilon&&y<=maxY+epsilon))continue;
        const minZ=Math.max(first,Math.floor(Math.min(worldZ[a],worldZ[b],worldZ[c])-epsilon)),maxZ=Math.min(last,Math.floor(Math.max(worldZ[a],worldZ[b],worldZ[c])+epsilon));
        for(let z=minZ;z<=maxZ;z++){
          let materials=materialBuckets.get(z);if(!materials)materialBuckets.set(z,materials=new Map());
          let indices=materials.get(material);if(!indices)materials.set(material,indices=[]);indices.push(a,b,c);
        }
      }
    }
    for(const [z,materials] of materialBuckets)for(const [material,indices] of materials){
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',decoded);geometry.setIndex(indices);geometry.boundingBox=bounds;geometry.boundingSphere=sphere;geometries.push(geometry);
      const proxy=new THREE.Mesh(geometry,material);proxy.matrixWorld.copy(mesh.matrixWorld);proxy.matrixWorldAutoUpdate=false;proxy.layers.mask=mesh.layers.mask;
      let candidates=buckets.get(z);if(!candidates)buckets.set(z,candidates=[]);candidates.push(proxy);
    }
  }
  return {at:z=>fallback.concat(buckets.get(Math.floor(z))||[]),dispose:()=>geometries.forEach(geometry=>geometry.dispose())};
}

export function planFacadeRetrofits(road,plans){
  if(!road?.city||!road?.driveMap||!plans.length)return [];
  const walls=[];
  road.city.updateWorldMatrix(true,true);
  road.city.traverse(mesh=>{if(mesh.isMesh&&(Array.isArray(mesh.material)?mesh.material.some(materialIsWall):materialIsWall(mesh.material)))walls.push(mesh);});
  if(!walls.length)return [];
  const map=road.driveMap,{resolution:n,cell,size,center,grid}=map,half=size/2;
  const ray=new THREE.Raycaster(),origin=new THREE.Vector3(),direction=new THREE.Vector3(),normal=new THREE.Vector3(),normalMatrix=new THREE.Matrix3();
  const panels=[],candidates=facadeRaycastBuckets(walls,plans);
  for(const plan of plans){
    const zCenter=plan.id<2?-26-plan.id*9:plan.z,length=16,base=3.2;
    for(let column=0;column<16;column++){
      const z=zCenter+(column+.5-8)*length/16,j=Math.floor((z-center.z+half)/cell);
      if(j<0||j>=n)continue;
      let left=n,right=-1;
      for(let i=0;i<n;i++)if(grid[j*n+i]===4){left=Math.min(left,i);right=Math.max(right,i);}
      if(right<left)continue;
      const middle=center.x-half+(left+right+1)*cell/2;
      direction.set(plan.side,0,0);let wallX=null,best=Infinity;
      // A projecting column/ledge must not sit in front of our new windows.
      // Taking the nearest valid masonry hit at all sampled heights handles it.
      for(const y of FACADE_HEIGHTS){
        origin.set(middle,y,z);ray.set(origin,direction);ray.near=.5;ray.far=34;
        for(const hit of ray.intersectObjects(candidates.at(z),false)){
          if(!hit.face)continue;
          const material=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;
          if(!materialIsWall(material))continue;
          normalMatrix.getNormalMatrix(hit.object.matrixWorld);normal.copy(hit.face.normal).applyNormalMatrix(normalMatrix);
          if(Math.abs(normal.y)>.3||normal.dot(direction)>-.4)continue;
          if(hit.distance<best){best=hit.distance;wallX=hit.point.x;}
          break;
        }
      }
      if(wallX===null||best<2.2)continue;
      const type=TYPES.indexOf(plan.type),height=type===1?6.3+Math.floor(column/6)*1.2:type===2?(column<5||column>10?9.8:6.7):8.6;
      panels.push({building:plan.id,column,type,palette:plan.palette,side:plan.side,x:wallX-plan.side*.22,z,width:length/16,height,base,wallX});
    }
  }
  candidates.dispose();
  return panels;
}

/** Three architectural silhouettes, with real per-frequency window columns.
 * Window cells live in one TSL graph; each update uploads only 16 spectrum bytes.
 * All geometry is static and merged into three draws. Existing wet-road captures
 * naturally see the same windows; there is no new fullscreen or reflection pass. */
export function createReactiveBuildings({road,settings={values:{}},profile={}}={}){
  const plans=planReactiveBuildings(road?.driveMap,{count:profile.reactiveCityBuildings??12});
  const group=new THREE.Group();group.name='Spectrum district · slabs, terraces and twin spires';
  // Express authored vertices in the drive map's initial scene space. Following
  // the inverse initial city matrix keeps them registered to the moving alley.
  if(road?.frame){road.frame.updateMatrixWorld(true);group.matrix.copy(road.frame.matrixWorld).invert();group.matrixAutoUpdate=false;road.frame.add(group);}
  const bodies=[],facades=[],trims=[];
  function box(x,y,z,w,h,d,palette,type,trim=false){
    const geometry=new THREE.BoxGeometry(w,h,d).translate(x,y,z);
    (trim?trims:bodies).push(tag(geometry,1,1,palette,type));
  }
  function facade(x,y,z,width,height,rotation,palette,type){
    const geometry=new THREE.PlaneGeometry(width,height).rotateY(rotation).translate(x,y,z);
    facades.push(tag(geometry,Math.max(5,Math.round(width/.7)),Math.max(8,Math.round(height/.9)),palette,type));
  }
  function block(plan,z,length,height,inset=0,depth=plan.depth){
    const {side,x,base,palette}=plan,type=TYPES.indexOf(plan.type),front=x+side*inset,cx=front+side*depth/2,y=base+height/2;
    box(cx,y,z,depth,height,length,palette,type);
    // Street-facing windows plus both end elevations remain visible on return legs.
    facade(front-side*.025,y,z,length,height,side<0?Math.PI/2:-Math.PI/2,palette,type);
    facade(cx,y,z+length/2+.025,depth,height,0,palette,type);
    facade(cx,y,z-length/2-.025,depth,height,Math.PI,palette,type);
    for(const zz of [z-length/2,z+length/2])box(front-side*.05,y,zz,.09,height,.10,palette,type,true);
    box(cx,base+height+.08,z,depth+.18,.16,length+.18,palette,type,true);
  }
  for(const plan of plans){
    if(plan.type==='spectrum-slab'){
      block(plan,plan.z,plan.length,plan.height);
      // The crown and a set-back plant room make a broad office monolith.
      box(plan.x+plan.side*plan.depth*.6,plan.base+plan.height+1.6,plan.z,plan.depth*.55,3.1,plan.length*.6,plan.palette,0);
    }else if(plan.type==='terrace-stack'){
      for(let tier=0;tier<3;tier++)block({...plan,base:plan.base+tier*10},plan.z,plan.length-tier*2.1,10,tier*.9,plan.depth-tier*.45);
    }else{
      for(const offset of [-1,1])block(plan,plan.z+offset*plan.length*.29,plan.length*.39,plan.height+(offset>0?4:0),0,plan.depth*.72);
      box(plan.x+plan.side*plan.depth*.36,plan.base+plan.height*.66,plan.z,plan.depth*.65,1.2,plan.length,plan.palette,2);
    }
  }
  const planningStarted=performance.now(),retrofits=planFacadeRetrofits(road,plans),facadePlanningMs=performance.now()-planningStarted;
  for(const panel of retrofits){
    const {x,z,side,base,height,width,column,palette,type}=panel,y=base+height/2;
    const geometry=new THREE.PlaneGeometry(width,height).rotateY(side<0?Math.PI/2:-Math.PI/2).translate(x,y,z);
    // Preserve the full 16-column FFT coordinate over independently mounted
    // strips, even where the original facade steps in and out along the block.
    const coordinates=geometry.attributes.uv;
    for(let i=0;i<coordinates.count;i++)coordinates.setX(i,(coordinates.getX(i)+column)/16);
    facades.push(tag(geometry,16,Math.max(8,Math.round(height/.66)),palette,type));
    box(x+side*.055,base+height+.045,z,.12,.09,width,palette,type,true);
    // Fine vertical mullions and low sills read as building windows at rest.
    box(x+side*.045,y,z-width/2,.09,height,.045,palette,type,true);
    box(x+side*.055,base-.045,z,.12,.09,width,palette,type,true);
  }
  const spectrumBytes=new Uint8Array(16*4);
  for(let i=0;i<16;i++)spectrumBytes[i*4+3]=255;
  const spectrumTexture=new THREE.DataTexture(spectrumBytes,16,1,THREE.RGBAFormat,THREE.UnsignedByteType);
  spectrumTexture.minFilter=spectrumTexture.magFilter=THREE.NearestFilter;spectrumTexture.generateMipmaps=false;spectrumTexture.needsUpdate=true;
  const uniforms={gate:uniform(0),intensity:uniform(1.4),height:uniform(1),hue:uniform(0),beat:uniform(0),bass:uniform(0),drop:uniform(0),time:uniform(0),distance:uniform(profile.reactiveCityDistance??95)};
  const data=attribute('facadeData','vec4'),p=uv(),cells=vec2(data.x,data.y),cell=floor(p.mul(cells)),local=fract(p.mul(cells));
  const mask=step(.16,local.x).mul(float(1).sub(step(.84,local.x))).mul(step(.19,local.y)).mul(float(1).sub(step(.81,local.y)));
  const row=cell.y.add(.5).div(data.y),column=cell.x.div(data.x);
  const band=floor(column.mul(16)).mod(16);
  const spectral=texture(spectrumTexture,vec2(band.add(.5).div(16),.5));
  const level=spectral.r,spire=step(1.5,data.w);
  // Slabs expose the FFT directly; the tall spires also rise with the kick's
  // low end, while terrace setbacks break the column silhouette into tiers.
  const height=mix(level.mul(.91).add(uniforms.bass.mul(.07)),level.mul(.45).add(uniforms.bass.mul(.53)),spire).mul(uniforms.height).clamp(0,.99);
  const peakHeight=mix(spectral.g.mul(.91).add(uniforms.bass.mul(.07)),spectral.g.mul(.45).add(uniforms.bass.mul(.53)),spire).mul(uniforms.height).clamp(0,.99);
  const bar=float(1).sub(smoothstep(height.sub(.025),height.add(.025),row));
  const cap=float(1).sub(smoothstep(.015,.05,abs(row.sub(peakHeight)))).mul(step(.025,peakHeight));
  const sweep=sin(row.mul(15).sub(uniforms.time.mul(2.5)).add(data.z.mul(2))).mul(.5).add(.5).pow(5).mul(uniforms.beat);
  const seed=fract(sin(cell.x.mul(127.1).add(cell.y.mul(311.7)).add(data.z.mul(17))).mul(43758.5453));
  const occupancy=step(.72,seed).mul(.055);
  const colour=hue(mix(vec3(.015,.70,1),vec3(.65,.055,1),column.add(data.z.mul(.27)).fract()),uniforms.hue);
  const hot=mix(colour,vec3(1,.3,.07),smoothstep(.65,1,row));
  const fade=float(1).sub(smoothstep(uniforms.distance.mul(.65),uniforms.distance,positionWorld.xz.length()));
  const strength=bar.mul(3.8).add(cap.mul(4.2)).add(sweep.mul(2.6)).add(uniforms.drop.mul(2)).mul(uniforms.gate).mul(uniforms.intensity);
  const windowMaterial=new THREE.MeshStandardNodeMaterial({color:0x0a111c,roughness:.36,metalness:.28});
  windowMaterial.name='Architecture · 16-band window equalizers';
  windowMaterial.emissiveNode=hot.mul(strength).add(vec3(.65,.55,.33).mul(occupancy)).mul(mask).mul(fade);
  const bodyMaterial=new THREE.MeshStandardNodeMaterial({color:0x141a25,roughness:.6,metalness:.35});bodyMaterial.name='Architecture · graphite shells';
  const trimMaterial=new THREE.MeshBasicNodeMaterial();trimMaterial.name='Architecture · musical crowns';
  trimMaterial.colorNode=colour.mul(float(.12).add(uniforms.gate.mul(uniforms.intensity).mul(uniforms.beat.mul(2).add(uniforms.bass).add(.25)))).mul(fade);
  const windowCells=facades.reduce((total,g)=>total+Math.round(Math.abs(g.attributes.uv.array[2]-g.attributes.uv.array[0])*g.attributes.facadeData.array[0])*g.attributes.facadeData.array[1],0),batches=[];
  for(const [source,material,name] of [[bodies,bodyMaterial,'Sculpted towers'],[facades,windowMaterial,'Frequency windows'],[trims,trimMaterial,'Crown light ribbons']]){
    if(!source.length)continue;
    const merged=mergeGeometries(source);source.forEach(g=>g.dispose());source.length=0;
    const mesh=new THREE.Mesh(merged,material);mesh.name=name;mesh.castShadow=false;mesh.receiveShadow=false;group.add(mesh);batches.push(mesh);
  }
  let low=false,time=0,uploadClock=0,uploads=0,active=false;
  const levels=new Float32Array(16);
  function update(state,dt,music={}){
    dt=clamp(dt,0,.1);time+=dt;uploadClock+=dt;
    const values=settings.values||{},enabled=values.reactiveBuildings!==false;
    group.visible=enabled;
    const gate=clamp(music.gate??0);active=enabled&&gate>.001;
    uniforms.gate.value=enabled?gate:0;
    uniforms.intensity.value=clamp(values.buildingIntensity??1.4,0,3)*clamp(values.intensity??1.2,0,3)*(low?.7:1);
    uniforms.height.value=clamp(values.equalizerHeight??1,0,2);uniforms.hue.value=Number.isFinite(music.hue)?music.hue:0;
    uniforms.beat.value=clamp(music.beat);uniforms.bass.value=clamp(music.bass);uniforms.drop.value=clamp(music.drop);uniforms.time.value=time;
    const hz=low?(profile.reactiveCityLowUpdateHz??15):(profile.reactiveCityUpdateHz??30);
    if(uploadClock>=1/hz){
      uploadClock%=1/hz;
      for(let i=0;i<16;i++){
        const next=clamp(music.spectrum?.[i]??0);levels[i]=next;spectrumBytes[i*4]=Math.round(next*255);spectrumBytes[i*4+1]=Math.round(clamp(music.peaks?.[i]??next)*255);
      }
      spectrumTexture.needsUpdate=true;uploads++;
    }
  }
  function setQuality(value){low=!!value;uniforms.distance.value=low?(profile.reactiveCityLowDistance??55):(profile.reactiveCityDistance??95);}
  function dispose(){for(const mesh of batches)mesh.geometry.dispose();windowMaterial.dispose();bodyMaterial.dispose();trimMaterial.dispose();spectrumTexture.dispose();group.removeFromParent();}
  return {group,plans,retrofits,update,setQuality,dispose,uniforms,spectrumTexture,
    diagnostics:()=>({buildings:plans.length,types:[...new Set(plans.map(p=>p.type))],windowCells,facadeRetrofitColumns:retrofits.length,facadeRetrofitBuildings:new Set(retrofits.map(p=>p.building)).size,facadePlanningMs,draws:batches.length,extraRenderTargets:0,extraPasses:0,low,active,distanceFade:uniforms.distance.value,spectrumUploads:uploads,spectrum:Array.from(levels),gate:uniforms.gate.value})};
}
