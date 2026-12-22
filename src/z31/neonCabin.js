import * as THREE from 'three/webgpu';

const MAX_MOVING_SOURCES=256,GRID=5,SAMPLE_TRIANGLES=6000;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const textureColors=new WeakMap();

// Only CPU-readable pixels, once per texture. Compressed KTX/video/node graphs
// use their authored emissive color instead; this never reads the GPU back.
function textureColor(texture){
  if(!texture)return null;
  if(textureColors.has(texture))return textureColors.get(texture);
  let result=null;
  const image=texture.image||texture.source?.data;
  try{
    let pixels,channels=4;
    if(image?.data&&image.width&&image.height){
      // HDR/half-float/compressed data is not ordinary RGBA image data.
      if(image.data instanceof Uint8Array||image.data instanceof Uint8ClampedArray){pixels=image.data;channels=pixels.length/(image.width*image.height);}
    }else if(image&&!texture.isVideoTexture&&typeof document!=='undefined'){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=8;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(ctx){ctx.drawImage(image,0,0,8,8);pixels=ctx.getImageData(0,0,8,8).data;}
    }
    if(pixels&&(channels===3||channels===4)){
      let red=0,green=0,blue=0,weight=0;
      const stride=Math.max(1,Math.floor(pixels.length/channels/64));
      for(let p=0;p<pixels.length;p+=channels*stride){
        const r=pixels[p]/255,g=pixels[p+1]/255,b=pixels[p+2]/255;
        // Favor the lit lettering, rather than a sign's dark background.
        const w=Math.max(r,g,b)**2*(channels===4?pixels[p+3]/255:1);
        red+=r*w;green+=g*w;blue+=b*w;weight+=w;
      }
      if(weight>.01)result=new THREE.Color().setRGB(red/weight,green/weight,blue/weight,texture.colorSpace===THREE.SRGBColorSpace?THREE.SRGBColorSpace:THREE.LinearSRGBColorSpace);
    }
  }catch{/* Cross-origin images and compressed texture blocks have no CPU pixels. */}
  textureColors.set(texture,result);
  return result;
}

function sourceColor(material,billboard=false){
  const color=material.emissive?.clone()||material.color?.clone()||new THREE.Color(0xffffff);
  const sampled=textureColor(material.emissiveMap||(!material.emissive?material.map:null));
  if(sampled)color.multiply(sampled);
  // The billboard shader replaces emissive with a video node. Its material's
  // default emissive is black and has no representative static video frame.
  if(billboard&&color.getHex()===0)color.set(0x9acbdf);
  const peak=Math.max(color.r,color.g,color.b);
  if(peak<.005)return null;
  color.multiplyScalar(1/peak);
  // A little reflected ambient light keeps saturated neon readable on trim.
  color.r=Math.max(.025,color.r);color.g=Math.max(.025,color.g);color.b=Math.max(.025,color.b);
  return {color,power:clamp(.4+Math.log2(1+peak*(material.emissiveIntensity??1))*.18,.35,1.5)};
}

function collectCitySources(road){
  const bins=new Map(),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),edge=new THREE.Vector3(),cross=new THREE.Vector3();
  let meshCount=0,triangleSamples=0;
  for(const root of [road.city,road.billboards])root?.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isBatchedMesh||!mesh.visible)return;
    const geometry=mesh.geometry,positions=geometry?.attributes.position,index=geometry?.index;
    if(!positions)return;
    mesh.updateWorldMatrix(true,false);
    const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    const groups=Array.isArray(mesh.material)?geometry.groups:[{start:0,count:index?.count||positions.count,materialIndex:0}];
    for(const group of groups){
      const material=materials[group.materialIndex],name=material?.name||'',billboard=/billboard/i.test(name);
      // Shared window/room surfaces and vehicles are not passing street signs.
      if(!material||material.visible===false||/floor|ground|road|sky|window|room|truck|\boff\b/i.test(name))continue;
      if(!billboard&&!material.emissiveMap&&(!material.emissive||Math.max(material.emissive.r,material.emissive.g,material.emissive.b)*(material.emissiveIntensity??1)<.08))continue;
      const light=sourceColor(material,billboard);if(!light)continue;
      meshCount++;
      const end=Math.min(group.start+group.count,index?.count||positions.count),step=3*Math.max(1,Math.ceil((end-group.start)/(SAMPLE_TRIANGLES*3)));
      for(let i=group.start;i+2<end;i+=step){
        a.fromBufferAttribute(positions,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(positions,index?index.getX(i+1):i+1).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(positions,index?index.getX(i+2):i+2).applyMatrix4(mesh.matrixWorld);
        triangleSamples++;
        cross.subVectors(b,a).cross(edge.subVectors(c,a));
        const area=cross.length()*.5;
        // Ignore huge emissive slabs and nearly horizontal floor geometry.
        if(area<1e-7||area>180||Math.abs(cross.y)>area*1.85)continue;
        a.add(b).add(c).multiplyScalar(1/3);
        if(a.y<.4||a.y>32)continue;
        const key=`${Math.floor(a.x/GRID)},${Math.floor(a.y/GRID)},${Math.floor(a.z/GRID)},${material.uuid}`;
        let bin=bins.get(key);
        if(!bin){bin={position:new THREE.Vector3(),color:light.color,power:light.power,area:0,name:name||mesh.name};bins.set(key,bin);}
        // Compensate sampled triangles for comparable source power.
        const weight=area*step/3;
        bin.position.addScaledVector(a,weight);bin.area+=weight;
      }
    }
  });
  const sources=[...bins.values()].map(source=>{
    source.position.multiplyScalar(1/source.area);
    source.power*=clamp(.45+Math.sqrt(source.area)*.16,.45,1.2);
    return source;
  });
  // Keep every authored cell. A global brightness cap would remove a modest
  // nearby sign in favor of a distant one; the route-space grid below bounds
  // the work to the car's current neighborhood instead.
  return {sources,meshCount,triangleSamples};
}

function collectProceduralSources(road){
  const sources=[];
  // The optional procedural road exposes its root through the pavement mesh.
  // Its shop sign groups move/wrap themselves, so track their real transforms.
  road.mesh?.parent?.traverse(object=>{
    if(!object.isGroup||!object.children.some(child=>child.isSprite))return;
    const face=object.children.find(child=>child.isMesh&&child.material?.map),strip=object.children.find(child=>child.isMesh&&child.material?.isMeshBasicMaterial&&!child.material.map);
    if(!face||!strip)return;
    face.geometry.computeBoundingBox();
    const local=face.geometry.boundingBox.getCenter(new THREE.Vector3());
    sources.push({object:face,local,position:new THREE.Vector3(),color:strip.material.color.clone(),power:.85,name:'Procedural shop sign'});
  });
  return {sources:sources.slice(0,MAX_MOVING_SOURCES),meshCount:sources.length,triangleSamples:0};
}

/** Passing reflected sign light, evaluated in route space; no render pass. */
export function createNeonCabin({scene,road={},cockpit={}}={}){
  road||={};cockpit||={};
  // Coast adds road and tunnel lamps to the original East Port signs. The
  // waterfront also supplies route-space emitters, even though it has a mesh.
  const authored=road.lightSources??road.neonSources;
  const procedural=!authored&&!road.isUpstreamCity&&!road.isEastPort&&!!road.mesh;
  const collected=authored?{sources:authored,meshCount:0,triangleSamples:0}:procedural?collectProceduralSources(road):collectCitySources(road);
  const sources=collected.sources,lamps=[],weights=[[],[]];
  const windows=[-1,1].map(()=>({color:new THREE.Color(),power:0,aimZ:-.45}));
  const sourceBuckets=new Map();
  if(!procedural)for(const source of sources){
    const key=`${Math.floor(source.position.x/GRID)},${Math.floor(source.position.z/GRID)}`;
    if(!sourceBuckets.has(key))sourceBuckets.set(key,[]);
    sourceBuckets.get(key).push(source);
  }
  let enabled=true,low=false,sampleTimer=1,previousX=NaN,previousZ=NaN,previousHeading=NaN,previousHeight=0,previousPitch=0;
  let activeSources=0,nearbyCandidates=0,nearestDistance=null,hadMovingLights=false;
  if(scene&&cockpit.car){
    for(const side of [-1,1]){
      const light=new THREE.PointLight(0xffffff,0,2.8,2);
      light.name=`Passing neon cabin ${side<0?'left':'right'}`;
      light.position.set(side*.64,1.16,-.10);light.castShadow=false;
      // Keep the two lights in the graph even when off: toggles/quality changes
      // adjust uniforms without changing shader light counts or recompiling.
      cockpit.car.add(light);lamps.push(light);
    }
  }

  function sample(state){
    weights[0].length=weights[1].length=0;activeSources=0;nearbyCandidates=0;nearestDistance=null;
    const heading=state.heading||0,cos=Math.cos(heading),sin=Math.sin(heading),radius=low?16:23;
    const pitch=state.roadPitch||0,cosPitch=Math.cos(pitch),sinPitch=Math.sin(pitch),floor=state.roadHeight||0;
    const consider=source=>{
      nearbyCandidates++;
      if(!(source.power>0))return;
      let x,y,z;
      if(source.object){
        source.object.updateWorldMatrix(true,false);source.position.copy(source.local).applyMatrix4(source.object.matrixWorld);
        ({x,y,z}=source.position);
      }else{
        // Match the driving frame's inverse yaw and pitch on ramps and bridges.
        const dx=source.position.x-(state.x||0),dy=source.position.y-floor,dz=source.position.z-(state.z||0);
        const depth=sin*dx+cos*dz;
        x=cos*dx-sin*dz;y=cosPitch*dy+sinPitch*depth;z=cosPitch*depth-sinPitch*dy;
      }
      // On the bridge the opposite carriageway is beyond the shop-sign grid.
      const reach=source.radius?clamp(source.radius,radius,64):radius;
      const distance=Math.hypot(x,z);
      if(distance>=reach)return;
      const height=y-1.16;
      const fade=(1-distance/reach)**2/(1+(height/8)**2);
      // Side windows receive more light from signs alongside the car. Turning
      // naturally changes both window exposure and the sign's left/right side.
      const windowExposure=.25+.75*Math.abs(x)/(distance+.1),power=source.power*fade*windowExposure;
      if(power<.005)return;
      activeSources++;nearestDistance=nearestDistance===null?distance:Math.min(distance,nearestDistance);
      for(let side=0;side<2;side++){
        const sideExposure=clamp(.5+x*(side===0?-.15:.15),.035,1);
        const weight=power*sideExposure,list=weights[side];
        let insert=0;while(insert<list.length&&list[insert].weight>=weight)insert++;
        // At most four contributors per window, even in a dense sign cluster.
        if(insert<4){list.splice(insert,0,{source,weight,z});if(list.length>4)list.pop();}
      }
    };
    if(procedural){
      for(const source of sources)consider(source);
    }else{
      const routeX=state.x||0,routeZ=state.z||0;
      for(let x=Math.floor((routeX-radius)/GRID);x<=Math.floor((routeX+radius)/GRID);x++){
        for(let z=Math.floor((routeZ-radius)/GRID);z<=Math.floor((routeZ+radius)/GRID);z++){
          const bucket=sourceBuckets.get(`${x},${z}`);
          if(bucket)for(const source of bucket)consider(source);
        }
      }
    }
    // A small pool of moving headlights shares the same four slots per side.
    hadMovingLights=!!road.movingLightSources?.length;
    if(hadMovingLights)for(const source of road.movingLightSources)consider(source);
    for(let side=0;side<2;side++){
      const wash=windows[side],target=wash.color;
      target.setRGB(0,0,0);let sum=0,depth=0;
      for(const {source,weight,z} of weights[side]){
        const {color}=source;
        target.r+=color.r*weight;target.g+=color.g*weight;target.b+=color.b*weight;sum+=weight;
        depth+=weight*clamp(z/7,-1,1);
      }
      wash.power=sum;
      if(sum>0){
        target.multiplyScalar(1/sum);
        wash.aimZ=-.45+.6*depth/sum;
      }
    }
    previousHeight=floor;previousPitch=pitch;
    previousX=procedural?state.travel:state.x;previousZ=procedural?state.lane:state.z;previousHeading=heading;
  }

  // pulse (optional): an external music multiplier, e.g. from the music reactor.
  function update(state={},dt=0,vibe={},beatVisuals=false,pulse){
    const delta=clamp(Number.isFinite(dt)?dt:0,0,.1);sampleTimer+=delta;
    const x=procedural?state.travel:state.x,z=procedural?state.lane:state.z;
    const moved=!Number.isFinite(previousX)||Math.abs((x||0)-(previousX||0))>.015||Math.abs((z||0)-(previousZ||0))>.015||
      Math.abs((state.heading||0)-previousHeading)>.001||Math.abs((state.roadHeight||0)-previousHeight)>.015||Math.abs((state.roadPitch||0)-previousPitch)>.001;
    if(enabled&&sampleTimer>=(low?.12:1/15)&&(moved||hadMovingLights||road.movingLightSources?.length)){sample(state);sampleTimer=0;}
    const boost=Number.isFinite(pulse)?Math.max(0,pulse):beatVisuals&&vibe.playing?1+clamp(vibe.beat||0,0,1)*.16+clamp(vibe.energy||0,0,1)*.06:1;
    // Music pulses need a fast attack to land on the beat; ordinary drift stays smooth.
    const ease=1-Math.exp(-delta*(Number.isFinite(pulse)?30:8));
    for(let i=0;i<lamps.length;i++){
      lamps[i].color.lerp(windows[i].color,1-Math.exp(-delta*8));
      const target=enabled?(low?2.4:3.8)*(1-Math.exp(-windows[i].power))*boost:0;
      lamps[i].intensity+=(target-lamps[i].intensity)*ease;
      if(lamps[i].intensity<.00001)lamps[i].intensity=0;
    }
  }
  return {update,
    windowLight:side=>enabled?windows[side]:null,
    setEnabled(value){enabled=!!value;sampleTimer=1;previousX=NaN;},
    setQuality(value){low=!!value;sampleTimer=1;previousX=NaN;},
    diagnostics:()=>({enabled,low,sourceMode:procedural?'rendered procedural shop signs':'authored city emissive geometry',sourceCount:sources.length,spatialBuckets:sourceBuckets.size,nearbyCandidates,emissiveMeshes:collected.meshCount,triangleSamples:collected.triangleSamples,activeSources,nearestDistance:nearestDistance===null?null:+nearestDistance.toFixed(2),updateHz:low?8.3:15,lightCount:lamps.length,range:2.8,shadows:false,passes:0,lights:lamps.map(light=>({side:light.position.x<0?'left':'right',intensity:+light.intensity.toFixed(3),color:`#${light.color.getHexString()}`}))}),
  };
}
