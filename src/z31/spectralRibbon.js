import * as THREE from 'three/webgpu';
import {attribute,uniform,positionLocal,positionWorld,float,vec3,rotate,smoothstep} from 'three/tsl';
import {spectralRibbonPosition,spectralRibbonLight} from '../tsl/spectralRibbon.js';
import {createRibbonSignal} from './ribbonSignal.js';

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
const follow=(v,target,dt,seconds)=>v+(target-v)*(1-Math.exp(-dt/seconds));

// Select real road locations once. Journey samples carry the road elevation;
// the baked city map supplies the widest drivable span of each sampled row.
export function collectSpectralRibbonAnchors(road,{spacing=38}={}){
  const anchors=[];
  for(const segment of road?.layout?.segments??[]){
    let next=20;
    for(const p of segment.samples){
      if(p.distance<next||p.covered)continue;
      next=p.distance+spacing;
      anchors.push({x:p.x,y:p.y,z:p.z,heading:p.heading??0,pitch:p.pitch??0,width:segment.width});
    }
  }
  if(anchors.length)return anchors;
  const map=road?.driveMap;
  if(!map?.grid||!map.cell)return anchors;
  road.frame.updateWorldMatrix(true,false);
  const inverse=new THREE.Matrix4().copy(road.frame.matrixWorld).invert(),point=new THREE.Vector3();
  const n=map.resolution,half=map.size/2,stride=Math.max(1,Math.round(spacing/map.cell));
  for(let row=Math.floor(stride/2);row<n;row+=stride){
    let start=-1,bestStart=0,bestLength=0;
    for(let col=0;col<=n;col++){
      const open=col<n&&map.grid[row*n+col]===4;
      if(open&&start<0)start=col;
      if(!open&&start>=0){if(col-start>bestLength){bestStart=start;bestLength=col-start;}start=-1;}
    }
    if(bestLength*map.cell<4)continue;
    point.set(map.center.x-half+(bestStart+bestLength/2)*map.cell,map.roadY??0,map.center.z-half+(row+.5)*map.cell).applyMatrix4(inverse);
    anchors.push({x:point.x,y:point.y,z:point.z,heading:0,pitch:0,width:Math.min(18,bestLength*map.cell*1.1)});
  }
  // The city grid's rows are world -Z, transformed back into the route frame.
  const forward=new THREE.Vector3(0,0,-1).transformDirection(inverse);
  const heading=Math.atan2(-forward.x,-forward.z);
  anchors.forEach(a=>a.heading=heading);
  return anchors;
}

function geometry(segments){
  const positions=new Float32Array((segments+1)*6),coords=new Float32Array((segments+1)*4),indices=[];
  for(let i=0;i<=segments;i++){
    coords.set([i/segments,-1,i/segments,1],i*4);
    if(i){const k=i*2;indices.push(k-2,k-1,k,k-1,k+1,k);}
  }
  const result=new THREE.BufferGeometry();result.setAttribute('position',new THREE.BufferAttribute(positions,3));
  result.setAttribute('ribbonCoord',new THREE.BufferAttribute(coords,2));result.setIndex(indices);return result;
}

export function createSpectralRibbon({road,settings={values:{}},visionJourney=null,profile={},getWaveform=out=>out.fill(0)}){
  const root=new THREE.Group();root.name='Music / spectral silk';root.visible=false;
  root.userData.collisionHeightIgnore=true;road.frame.add(root);
  const coarse=!!profile.standaloneXR||profile.dmtFineDetail===false;
  const capacity=Math.max(1,profile.spectralRibbonAnchors??2),rows=profile.spectralRibbonTrails??6;
  const strands=2,maxInstances=capacity*rows*strands;
  const signal=createRibbonSignal({width:profile.spectralRibbonSamples??256,rows});
  const signalTexture=new THREE.DataTexture(signal.data,signal.width,signal.rows,THREE.RGBAFormat,THREE.UnsignedByteType);
  signalTexture.name='Music / waveform and spectrum history';signalTexture.minFilter=signalTexture.magFilter=THREE.LinearFilter;
  signalTexture.generateMipmaps=false;signalTexture.needsUpdate=true;
  const samples=new Float32Array(2048),anchors=collectSpectralRibbonAnchors(road);
  const u={clock:uniform(0),head:uniform(signal.head),energy:uniform(new THREE.Vector3()),gain:uniform(0),
    vision:uniform(0),visionClock:visionJourney?.uniforms.clock??uniform(0),
    form:visionJourney?.uniforms.form??uniform(new THREE.Vector4()),fold:uniform(.7),reach:uniform(100)};
  const coord=attribute('ribbonCoord','vec2'),trace=attribute('ribbonTrace','vec4');
  const sharedClock=u.clock.add(u.visionClock.mul(u.vision).mul(.05));
  const position=spectralRibbonPosition({coord,trace,signal:signalTexture,head:u.head,rows,clock:sharedClock,
    energy:u.energy,vision:u.vision,form:u.form,fold:u.fold});
  const light=spectralRibbonLight({coord,trace,clock:sharedClock,energy:u.energy,vision:u.vision,form:u.form});
  const range=positionWorld.length();
  const fade=smoothstep(5,12,range).mul(float(1).sub(smoothstep(u.reach.mul(.7),u.reach,range)));
  const material=new THREE.MeshBasicNodeMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,toneMapped:false});
  // r185 applies instancing before positionNode. The zero base positions
  // retain each anchor's translation in positionLocal; rotate the new strip
  // explicitly before adding it, rather than overwriting the instance pose.
  const orientation=attribute('ribbonOrientation','vec2');
  material.name='Music / frequency-woven phosphor silk';
  material.positionNode=positionLocal.add(rotate(position,vec3(orientation.x,orientation.y,0)));
  material.colorNode=light.color.mul(u.gain);material.emissiveNode=material.colorNode.mul(.3);
  material.opacityNode=light.opacity.mul(fade);
  const fullGeometry=geometry(coarse?96:(profile.spectralRibbonSegments??192)),lowGeometry=geometry(96);
  for(const g of [fullGeometry,lowGeometry]){
    g.setAttribute('ribbonTrace',new THREE.InstancedBufferAttribute(new Float32Array(maxInstances*4),4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('ribbonOrientation',new THREE.InstancedBufferAttribute(new Float32Array(maxInstances*2),2).setUsage(THREE.DynamicDrawUsage));
  }
  const mesh=new THREE.InstancedMesh(fullGeometry,material,maxInstances);mesh.name='Music / spatial waveform and afterimages';
  mesh.count=0;mesh.frustumCulled=false;mesh.userData.collisionHeightIgnore=true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(mesh);
  const pose=new THREE.Object3D(),point=new THREE.Vector3(),candidates=[];
  let disposed=false,low=false,clock=0,gate=0,uploadTimer=1,selectionTimer=1,lastSource=null,musicActive=false,selected=0;
  function select(){
    road.frame.updateWorldMatrix(true,false);candidates.length=0;
    for(let i=0;i<anchors.length;i++){
      const anchor=anchors[i];point.set(anchor.x,anchor.y,anchor.z);root.localToWorld(point);
      const distance=point.length();
      if(distance<u.reach.value&&distance>7)candidates.push({anchor,index:i,distance,behind:point.z>0});
    }
    candidates.sort((a,b)=>Number(a.behind)-Number(b.behind)||a.distance-b.distance);
    selected=Math.min(candidates.length,low||coarse?1:capacity);
    const trails=low||coarse?Math.min(rows,profile.spectralRibbonLowTrails??3):rows;
    const traces=mesh.geometry.attributes.ribbonTrace;
    const orientations=mesh.geometry.attributes.ribbonOrientation;
    let count=0;
    for(let i=0;i<selected;i++){
      const {anchor,index}=candidates[i];
      pose.position.set(anchor.x,anchor.y,anchor.z);pose.rotation.set(anchor.pitch??0,anchor.heading??0,0,'YXZ');pose.updateMatrix();
      for(let age=trails-1;age>=0;age--)for(let strand=0;strand<strands;strand++){
        mesh.setMatrixAt(count,pose.matrix);traces.setXYZW(count,age,strand,index*.71,clamp(anchor.width*1.25,8,20));
        orientations.setXY(count,anchor.pitch??0,anchor.heading??0);count++;
      }
    }
    mesh.count=count;mesh.instanceMatrix.needsUpdate=true;traces.needsUpdate=true;orientations.needsUpdate=true;
  }
  function update(state={},delta=0,levels={},paused=false){
    if(disposed)return;
    const values=settings.values||{},enabled=values.spectralRibbon!==false;
    const master=clamp(values.intensity??1.5,0,3)/1.5,gain=clamp(values.spectralRibbonIntensity??.85,0,2)*master;
    if(!enabled||gain===0){root.visible=false;return;}
    if(paused)return;
    const dt=clamp(delta,0,.1);
    const prism=state.nightMix?.lsd||0;
    u.vision.value=Math.max(prism*.55,values.dmtSpatial===false?0:clamp(visionJourney?.uniforms.amount.value??0,0,1.5));
    const transport=(state.ignition!==false||state.parked===true)&&!state.muted&&(state.volume??1)>0&&(state.source==='radio'||state.tape!==false);
    musicActive=values.reactive!==false&&transport&&clamp(levels.gate)>.002&&
      clamp(levels.energy)+clamp(levels.bass)+clamp(levels.mid)+clamp(levels.high)>.002;
    const source=`${state.source??'tape'}:${state.tapeIndex??0}:${state.band??''}:${state[state.band]??''}`;
    if(lastSource!==source||!musicActive&&signal.frames){signal.clear();signalTexture.needsUpdate=true;u.head.value=signal.head;uploadTimer=1;}
    lastSource=source;
    gate=follow(gate,(musicActive||u.vision.value>.002)&&!state.roadCovered?1:0,dt,.6);
    if(gate<.0001)gate=0;
    ['bass','mid','high'].forEach((channel,i)=>{const key=['x','y','z'][i];u.energy.value[key]=follow(u.energy.value[key],musicActive?clamp(levels[channel]):0,dt,.18+i*.08);});
    if(gate>0)clock+=dt*(.65+u.energy.value.y*.35);
    u.clock.value=clock;u.fold.value=clamp((values.spectralRibbonFold??.7)+prism*.25);u.gain.value=gain*gate*(low?.8:1)*(1+prism*.28);
    u.reach.value=low||coarse?(profile.spectralRibbonLowDistance??65):(profile.spectralRibbonDistance??100);
    selectionTimer+=dt;
    if(selectionTimer>=.2){selectionTimer=0;select();}
    uploadTimer+=dt;
    const hz=low||coarse?(profile.spectralRibbonLowUpdateHz??15):(profile.spectralRibbonUpdateHz??30);
    if(musicActive&&uploadTimer>=1/hz){
      uploadTimer%=1/hz;getWaveform(samples);signal.push(samples,levels.spectrum);u.head.value=signal.head;signalTexture.needsUpdate=true;
    }
    root.visible=mesh.count>0&&u.gain.value>.0001;
  }
  return {root,mesh,material,uniforms:u,signal,signalTexture,anchors,visionJourney,update,
    setQuality(value){low=!!value;mesh.geometry=low?lowGeometry:fullGeometry;selectionTimer=1;},
    diagnostics:()=>({enabled:settings.values.spectralRibbon!==false,active:root.visible,musicActive,low:low||coarse,
      anchors:anchors.length,selectedAnchors:selected,instances:mesh.count,trails:low||coarse?Math.min(rows,profile.spectralRibbonLowTrails??3):rows,
      waveformFrames:signal.frames,waveformRms:signal.rms,textureBytes:signal.data.byteLength,clock,vision:u.vision.value,
      intensity:u.gain.value,distance:u.reach.value,draws:root.visible?1:0,triangles:mesh.count*mesh.geometry.index.count/3,
      worldAnchored:true,heightExcluded:true,sharedVisionClock:!!visionJourney,extraRenderTargets:0,extraPostPasses:0}),
    dispose(){if(disposed)return;disposed=true;root.visible=false;root.removeFromParent();mesh.dispose();fullGeometry.dispose();lowGeometry.dispose();material.dispose();signalTexture.dispose();},
  };
}
