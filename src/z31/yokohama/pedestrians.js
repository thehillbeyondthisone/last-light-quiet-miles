// Quiet stretches of the actual pavement ribbons, measured in metres along
// each OSM way. These are authored encounters, not a pedestrian simulation.
// Keep clear of junctions, lamps, mapped tree trunks and storefronts.
import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {rainIntensity} from '../driveWeather.js';

// way, first/last station, initial station, walking speed, umbrella, lateral override.
// Ordinary paving is only 1.09 m wide on the narrowest approaches. International
// Bridge has a wider 3.52–8.35 m outer footway on each carriageway.
const walks=[
  [220878911,28,52,43,-1.14,0xefae54],
  [220878911,98,173,105,1.27,0x95cad4],
  [72660301,34,183,128,-1.32,0xd06a62],
  [25944236,150,209,178,1.06,0xf3e1c7],
  [25944236,247,347,273,1.18,0x54958d],
  [301926833,55,82,67,-1.09,0xe6a058],
  [220878903,19,142,62,1.19,0xf2dbbd],
  [25831182,5,111,34,-1.14,0xe0504b,6.04],
  [25831182,9,116,59,1.03,0xcee5ef,7.36],
  [25758205,4,114,38,1.29,0xf3b65f,5.66],
  [36114181,14,90,76,-1.13,0x78b9c0],
  [328071941,41,142,63,1.18,0xe1ae73],
  [220878905,27,132,120,-1.22,0xb86b60],
  [220880600,24,114,47,1.31,0xf5d8ae],
  [25997895,27,113,88,-1.14,0x538b9c],
  [25997869,24,105,48,-1.21,0xc56762],
  [25997869,161,217,182,1.08,0xd2d5cb],
  [25997869,264,329,306,-1.18,0xe8af5f],
  [222974798,32,129,77,-1.12,0x7ab5ad],
  [222974798,186,274,246,1.24,0xf1cfaa]
];
const {PI,cos,sin,hypot}=Math,turn=PI*2;
const smooth=t=>THREE.MathUtils.smoothstep(t,0,1);
const mix=(a,b,t)=>a+(b-a)*t;

function prepareWalk([way,start,end,at,speed,color,outer],roads,bridge,index){
  const road=roads.get(way);
  if(!road||!road.points?.length||(outer&&!bridge))return null;
  const offset=outer??(road.width/2+.61)*(way===25997895?-1:1);
  let length=0;
  const path=road.points.map(([x,z],i,p)=>{
    const a=p[Math.max(i-1,0)],b=p[Math.min(i+1,p.length-1)];
    const dx=b[0]-a[0],dz=b[1]-a[1],norm=hypot(dx,dz)||1;
    if(i)length+=hypot(x-a[0],z-a[1]);
    // The same bisected vertices used by the asphalt and sidewalk strips.
    return {x:x+offset*dz/norm,z:z-offset*dx/norm,s:length};
  });
  if(length<end)return null;
  const span=end-start,pace=Math.abs(speed),pause=1.95*pace;
  const half=span+pause,initial=speed<0?half+end-at:at-start;
  const size=[.97,1.03,1,.95,1.05][index%5];
  const strides=Math.round(span/(1.19*size));
  const pose={way,offset,size,span,bridge:!!outer,color:new THREE.Color(color)};
  function sample(time){
    // Stop for a moment to turn at the end of the promenade. Walking phase
    // is a function of distance so feet stay planted at any frame rate.
    const clock=(initial+time*pace)%(2*half),back=clock>=half,t=clock%half;
    const d=Math.min(span,t),uEnd=Math.min(1,d,span-d);
    const easeDistance=uEnd*(1-uEnd)**2;
    const progress=d+(d<span/2?-easeDistance:easeDistance);
    const s=back?end-progress:start+progress;
    let i=1;
    while(i<path.length-1&&path[i].s<s)i++;
    const a=path[i-1],b=path[i],u=(s-a.s)/(b.s-a.s||1);
    const x=mix(a.x,b.x,u),z=mix(a.z,b.z,u);
    const yaw=Math.atan2(a.x-b.x,a.z-b.z)+PI*(Number(back)+smooth((t-span)/pause));
    const y=(bridge?.elevation(x,z)??0)+(outer ? .105 : -.055);
    const walking=smooth(uEnd);
    const phase=(progress*strides/span)%1;
    Object.assign(pose,{x,y,z,yaw,walking,phase,stride:span/(2*strides*size)});
    return pose;
  }
  return sample;
}

// Round and tapered silhouettes keep their volume in mirrors and side views.
// Shapes share a vertex-colour material and one instanced draw per moving part.
function shape(){
  const parts=[];
  function add(g,hex){
    const color=new THREE.Color(hex),n=g.attributes.position.count,data=new Float32Array(n*3);
    for(let i=0;i<n;i++)color.toArray(data,3*i);
    g.setAttribute('color',new THREE.BufferAttribute(data,3));
    g.deleteAttribute('uv');
    parts.push(g);
  }
  function oval(hex,x,y,z,w,h,d,tilt=0){
    add(new THREE.SphereGeometry(1,10,7).scale(w,h,d).rotateX(tilt).translate(x,y,z),hex);
  }
  function rod(hex,start,end,base,top=base){
    const a=new THREE.Vector3(...start),b=new THREE.Vector3(...end),mid=a.clone().lerp(b,.5);
    const g=new THREE.CylinderGeometry(top,base,a.distanceTo(b),8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),b.sub(a).normalize()));
    add(g.translate(mid.x,mid.y,mid.z),hex);
  }
  function finish(){
    const result=mergeGeometries(parts);
    for(const g of parts)g.dispose();
    return result;
  }
  return {add,oval,rod,finish};
}

function commuter(){
  const {add,oval,rod,finish}=shape();
  const coat=0x64758b,cuff=0x374350,bag=0x774831,skin=0xd29679,hair=0x29232a;
  // Knee-length mac, turned collar, scarf and shoulder bag. Local forward is -Z.
  const profile=[[.70,.221,.178],[.76,.220,.166],[1.06,.160,.125],[1.24,.193,.136],
    [1.37,.205,.119],[1.42,.154,.099],[1.445,.078,.078]];
  const ring=profile.map(([y,w])=>new THREE.Vector2(w,y));
  const cloth=new THREE.LatheGeometry(ring,12),p=cloth.attributes.position;
  for(let i=0;i<p.count;i++){
    const [,,depth]=profile[i%profile.length];
    p.setZ(i,p.getZ(i)*depth/profile[i%profile.length][1]-.03*(p.getY(i)-.6));
  }
  cloth.computeVertexNormals();add(cloth,coat);
  oval(cuff,0,.704,0,.22,.017,.174);
  oval(cuff,0,1.415,-.031,.156,.065,.126);
  rod(0xe2b581,[-.024,1.45,-.134],[-.113,1.166,-.137],.051,.034);
  rod(0xe7c697,[0,1.433,-.033],[0,1.50,-.042],.113,.095);
  oval(skin,0,1.577,-.061,.092,.124,.096,.09);
  oval(skin,0,1.567,-.147,.019,.023,.023);
  oval(hair,0,1.636,-.048,.104,.091,.115);
  oval(hair,0,1.594,.012,.096,.099,.065);
  for(const side of [-1,1]){
    oval(hair,.088*side,1.611,-.05,.016,.043,.059);
    oval(skin,.091*side,1.578,-.04,.012,.024,.015);
    oval(coat,.173*side,1.32,-.026,.073,.081,.081);
  }
  // Right hand wraps around the pivot of the umbrella. Left hand grips the strap.
  rod(coat,[.185,1.332,-.028],[.233,1.071,-.118],.073,.056);
  oval(coat,.233,1.071,-.118,.057,.053,.058);
  rod(coat,[.233,1.071,-.118],[.198,1.211,-.252],.058,.047);
  oval(skin,.191,1.224,-.268,.044,.05,.048);
  rod(coat,[-.185,1.332,-.028],[-.234,1.076,-.11],.074,.055);
  oval(coat,-.234,1.076,-.11,.055,.053,.055);
  rod(coat,[-.234,1.076,-.11],[-.15,1.217,-.146],.055,.044);
  oval(skin,-.144,1.238,-.15,.041,.047,.042);
  rod(bag,[-.16,1.405,-.074],[-.205,.948,-.127],.015);
  rod(bag,[-.16,1.405,-.074],[-.205,.94,.137],.015);
  add(new THREE.BoxGeometry(.103,.241,.309).translate(-.217,.886,.025),bag);
  add(new THREE.BoxGeometry(.114,.123,.32).translate(-.217,.961,.025),0x9e6946);
  add(new THREE.BoxGeometry(.008,.03,.047).translate(-.276,.913,.025),0xe5bd77);
  return finish();
}

function parasol(){
  const {add,rod,finish}=shape();
  const ribs=8,steps=4,sub=5;
  const hem=[],trim=[];
  // Curved gores, fine ribs, and a stitched hem. The rim is a single
  // strip so the small rolled edge doesn't cost a cylinder per stitch.
  for(let k=0;k<ribs;k++){
    const verts=[0,.836,0],indices=[];
    for(let j=0;j<=sub;j++){
      const t=j/sub,round=sin(t*PI);
      for(let i=1;i<=steps;i++){
        const a=(k+t)*turn/ribs,u=i/steps,r=u*(.571-.034*round);
        const p=[r*cos(a),.836-.277*u*u+.027*round*u,r*sin(a)];
        const n=verts.length/3;
        verts.push(...p);
        if(j){
          if(i===1)indices.push(0,n,n-steps);
          else indices.push(n-steps-1,n-1,n,n-steps-1,n,n-steps);
        }
        if(i===steps){
          if(!j)rod(0x433f43,[0,.704,0],p,.005);
          const v=hem.length/3;
          hem.push(...p,p[0],p[1]-.019,p[2]);
          if(j)trim.push(v-2,v,v-1,v-1,v,v+1);
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
    g.setIndex(indices);g.computeVertexNormals();
    add(g,k%2?0xe3dfdc:0xffffff);
  }
  const border=new THREE.BufferGeometry();
  border.setAttribute('position',new THREE.Float32BufferAttribute(hem,3));
  border.setIndex(trim);border.computeVertexNormals();add(border,0xffeed4);
  rod(0x63575a,[0,-.124,0],[0,.88,0],.011);
  rod(0x363339,[0,-.123,0],[0,.065,0],.018);
  return finish();
}

function shoe(){
  const {oval,finish}=shape();
  oval(0x191b22,0,-.036,-.054,.064,.049,.144);
  oval(0x494448,0,-.066,-.054,.068,.019,.154);
  return finish();
}

function footShadow(){
  const data=new Uint8Array(32*32*4);
  for(let i=0;i<1024;i++){
    const r=hypot((i%32)-15.5,Math.floor(i/32)-15.5)/16;
    data[i*4+3]=Math.round(175*Math.max(0,1-r*r)**2);
  }
  const map=new THREE.DataTexture(data,32,32);
  map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  material.addEventListener('dispose',()=>map.dispose());
  return material;
}

export function createPedestrians({city,bridge,roads=[]}){
  const byId=new Map(roads.map(r=>[r.id,r]));
  const paths=walks.map((r,i)=>prepareWalk(r,byId,bridge,i)).filter(Boolean);
  const group=new THREE.Group();
  group.name='Yokohama / night pedestrians';group.userData.collisionHeightIgnore=true;
  city.add(group);
  const cloth=new THREE.MeshLambertMaterial({vertexColors:true,emissive:0x08080b});
  const nylon=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,emissive:0x17131a});
  const trousers=new THREE.MeshLambertMaterial({color:0x293140});
  const batches=[];
  function batch(name,geo,material,multiplier=1){
    const mesh=new THREE.InstancedMesh(geo,material,Math.max(1,paths.length)*multiplier);
    mesh.name='Yokohama / '+name;mesh.count=0;
    mesh.frustumCulled=false;mesh.userData.collisionHeightIgnore=true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);batches.push(mesh);
    return mesh;
  }
  const body=batch('raincoats',commuter(),cloth);
  const shade=batch('rain umbrellas',parasol(),nylon);
  const leg=batch('trousers',new THREE.CylinderGeometry(.088,.069,1,8).translate(0,-.5,0),trousers,4);
  const boots=batch('shoes',shoe(),cloth,2);
  const shadow=batch('soft foot shadows',new THREE.PlaneGeometry(.91,1.48).rotateX(-PI/2),footShadow());
  // Establish per-instance colours before compiling even if the starting point is empty.
  shade.setColorAt(0,new THREE.Color());body.setColorAt(0,new THREE.Color());
  const coats=[0x938485,0xfff1dc,0xa5d3cc,0x989bc5,0xe8b789].map(hex=>new THREE.Color(hex));
  const root=new THREE.Object3D(),pose=new THREE.Object3D(),matrix=new THREE.Matrix4();
  function put(mesh,parent,x,y,z,angle=0,length=1){
    pose.position.set(x,y,z);pose.rotation.set(angle,0,0);pose.scale.set(1,length,1);
    pose.updateMatrix();mesh.setMatrixAt(mesh.count++,matrix.multiplyMatrices(parent,pose.matrix));
  }
  function segment(side,ay,az,by,bz){
    const dy=ay-by,dz=az-bz;
    put(leg,root.matrix,side*.091,ay,az,Math.atan2(dz,dy),hypot(dy,dz)+.022);
  }
  let elapsed=0,timer=0,open,low=false;
  const active=[];
  function animate(p,i,state){
    const {x,y,z,yaw,phase,stride,size,walking}=p;
    const wave=cos(phase*turn)*walking;
    const hip=.845-.022*cos(phase*turn*2)*walking;
    root.position.set(x,y,z);root.rotation.y=yaw;root.scale.setScalar(size);root.updateMatrix();
    const base=bridge?.elevation(x,z)??0;
    const slope=base?(bridge.elevation(x+sin(yaw)*.4,z+cos(yaw)*.4)-base)/.4:0;
    put(shadow,root.matrix,0,.012,0,-Math.atan(slope));
    for(const side of [-1,1]){
      const t=(phase+(side>0 ? .5 : 0))%1;
      const swing=Math.max(0,t*2-1);
      const ankleZ=(t<.5?t*2-.5:.5-smooth(swing))*stride*walking;
      const ankleY=.085+ankleZ*slope+.126*sin(PI*swing)**2*walking;
      // Two-link sagittal IK. During stance the heel moves backward at
      // walking speed. During swing the knee flexes and the foot clears.
      const rise=hip-ankleY,length=hypot(ankleZ,rise);
      const bend=Math.sqrt(Math.max(0,.419**2-.25*length*length))/length;
      const kneeZ=.5*ankleZ-rise*bend,kneeY=.5*(hip+ankleY)-ankleZ*bend;
      segment(side,hip,0,kneeY,kneeZ);segment(side,kneeY,kneeZ,ankleY,ankleZ);
      put(boots,root.matrix,side*.091,ankleY,ankleZ,-Math.atan(slope)-.16*sin(turn*swing)*walking);
    }
    pose.position.set(.018*sin(phase*turn)*walking,hip-.845,0);
    pose.rotation.set(-.023,.063*wave,0);
    pose.scale.setScalar(1);pose.updateMatrix();
    const upper=matrix.multiplyMatrices(root.matrix,pose.matrix);
    body.setColorAt(body.count,coats[i%coats.length]);body.setMatrixAt(body.count++,upper);
    const spread=smooth((open-.43)/.57),lift=smooth(open/.53);
    const wind=.036*(state.weatherGust||0)*sin(elapsed*2+i);
    pose.position.set(.191,1.224,-.268);
    pose.rotation.set(.185+.022*wave+wind,0,mix(-2.83,.153,lift));
    pose.scale.set(.09+.91*spread,1,.09+.91*spread);pose.updateMatrix();
    shade.setColorAt(shade.count,p.color);
    shade.setMatrixAt(shade.count++,upper.multiply(pose.matrix));
  }
  function update(state,dt=0){
    const wet=rainIntensity(state)>.025?1:0;
    elapsed+=dt;timer+=dt;
    if(open===undefined)open=wet;
    open=THREE.MathUtils.clamp(wet,open-dt*.91,open+dt*.91);
    if(dt>0&&timer<(low?1/20:1/40))return;
    timer=0;active.length=0;
    for(const mesh of batches)mesh.count=0;
    for(let i=0;i<paths.length;i++){
      const p=paths[i](elapsed);
      if((p.x-state.x)**2+(p.z-state.z)**2>(low?70:125)**2)continue;
      animate(p,i,state);active.push(p);
    }
    group.visible=active.length>0;
    if(group.visible)for(const mesh of batches){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  }
  group.visible=false;
  return {update,setQuality(value){low=!!value;timer=1;},
    diagnostics:()=>({mappedPaths:paths.length,visible:active.length,umbrellaOpen:open,low,
      drawCalls:group.visible?batches.length:0,additionalRenderTargets:0,
      walkers:active.map(({way,x,y,z,yaw,offset,bridge})=>({way,x,y,z,yaw,offset,bridge}))})};
}
