import * as THREE from 'three/webgpu';
import {performanceProfile} from '../../platform/performanceProfile.js';
import {signs,shopfrontAtlas} from './shopfrontAtlas.js';
import {streetPlaces} from './streetPlaces.js';

// The fittings share three draws. Each location occupies a contiguous index
// range in each draw so moving around the circuit only changes nearby indices.
function layer(city,material,label,transparent=false){
  const xyz=[],rgb=[],uv=[],indices=[],spans=[],tint=new THREE.Color();
  let start=0;
  function quad(corners,color,power,tile){
    const base=xyz.length/3;
    tint.set(color).multiplyScalar(power);
    for(const p of corners){
      xyz.push(...p);rgb.push(tint.r,tint.g,tint.b);
    }
    if(tile){
      const [l,b,r,t]=tile;uv.push(l,b,r,b,r,t,l,t);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  function end(site){
    if(start!==indices.length)spans.push({site,start,end:indices.length});
    start=indices.length;
  }
  function build(){
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    if(uv.length)geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    const source=xyz.length/3>65535?Uint32Array.from(indices):Uint16Array.from(indices);
    const index=new THREE.BufferAttribute(source.slice(),1).setUsage(THREE.DynamicDrawUsage);
    geometry.setIndex(index);
    if(!material.isMeshBasicMaterial)geometry.computeVertexNormals();
    xyz.length=rgb.length=uv.length=indices.length=0;
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='Yokohama / '+label;
    mesh.frustumCulled=false;mesh.visible=false;mesh.userData.collisionHeightIgnore=transparent;
    city.add(mesh);
    return ()=>{
      let size=0;
      for(const {site,start,end} of spans){
        if(!site.active)continue;
        index.array.set(source.subarray(start,end),size);
        size+=end-start;
      }
      mesh.visible=size>0;geometry.setDrawRange(0,size);
      if(size){index.clearUpdateRanges();index.addUpdateRange(0,size);index.needsUpdate=true;}
      return size/3;
    };
  }
  return {quad,end,build};
}

export function createStreetLife({city,layout,model,atlas=shopfrontAtlas(performanceProfile.standaloneXR)}){
  const {texture,tiles}=atlas;
  const places=streetPlaces(layout,model);
  const metal=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.12});
  const luminous=new THREE.MeshBasicMaterial({map:texture,vertexColors:true});
  const paving=new THREE.MeshBasicMaterial({map:texture,vertexColors:true,transparent:true,depthWrite:false});
  luminous.addEventListener('dispose',()=>texture.dispose());
  const solid=layer(city,metal,'shop fittings and kerbside furniture');
  const lights=layer(city,luminous,'illuminated storefronts and projecting signs');
  const shadows=layer(city,paving,'light on the sidewalk',true);
  const batches=[solid,lights,shadows];
  // The existing cabin sampler uses these points with its two window lights.
  // They do not enter the streetlamp pool or add new lights to the scene.
  const cabinEmitters=[];
  const steel=0x293034,black=0x12181c,bronze=0x936643;
  for(const site of places){
    const {design,width:w,yaw}=site,c=Math.cos(yaw),s=Math.sin(yaw);
    // Local +z faces out of the building. The pavement outside the graded
    // roadway lies at -0.16 m, with supporting plinths entering the ground.
    const point=(x,y,z)=>[site.x+x*c+z*s,y,site.z-x*s+z*c];
    function face(x,y,z,width,height,tile,color=0xffffff,gain=1,angle=0){
      const u=Math.cos(angle)*width/2,v=-Math.sin(angle)*width/2,h=height/2;
      lights.quad([point(x-u,y-h,z-v),point(x+u,y-h,z+v),point(x+u,y+h,z+v),point(x-u,y+h,z-v)],color,gain,tiles[tile]);
    }
    function box(x,y,z,width,height,depth,color=steel){
      const l=x-width/2,r=x+width/2,b=y-height/2,t=y+height/2,f=z+depth/2,a=z-depth/2;
      const p=[point(l,b,f),point(r,b,f),point(r,t,f),point(l,t,f),
        point(l,b,a),point(r,b,a),point(r,t,a),point(l,t,a)];
      for(const q of [[0,1,2,3],[5,4,7,6],[1,5,6,2],[4,0,3,7],[3,2,6,7],[4,5,1,0]]){
        solid.quad(q.map(i=>p[i]),color,1);
      }
    }
    function pool(x,z,w,d,color,gain){
      const l=x-w/2,r=x+w/2,b=z+d/2,t=z-d/2;
      shadows.quad([point(l,-.145,b),point(r,-.145,b),point(r,-.145,t),point(l,-.145,t)],color,gain,tiles.falloff);
    }
    if(design==='drinks'){
      cabinEmitters.push({position:new THREE.Vector3(...point(0,1.39,.43)),color:new THREE.Color(0xa1deff),power:.47});
      box(0,-.10,0,2.94,.19,1.06,0x5f6566);
      for(let i=0;i<2;i++){
        const x=i*1.16-.85;
        box(x,.92,0,1.12,1.86,.81,i?0x193f6e:0x891419);
        box(x,.06,.32,1.12,.14,.22,black);
        face(x,.955,.414,1.09,1.79,'drinks'+i,0xffffff,.98);
        // The pickup flap and a projecting stainless hood catch the headlights.
        box(x,.254,.438,.90,.047,.098);
        box(x,1.86,.405,1.14,.05,.16);
        face(x,1.79,.49,.99,.025,'white',0xffedc7,2);
      }
      box(1.13,.39,0,.54,1,.60,0x738080);
      box(1.13,.83,.22,.57,.24,.28);
      face(1.13,.83,.367,.31,.078,'white',0x12161b);
      pool(0,.86,4.6,3.1,0x96d7fd,.18);pool(0,0,4,1.75,0x080d11,.25);
    }else if(design==='seats'){
      for(const side of [-1,1]){
        box(.82*side,.05,0,.13,.52,.55);
        box(.82*side,.46,-.26,.10,.71,.09);
        box(1.72*side,.12,0,.94,.57,.80,0x5d6266);
        box(1.72*side,.43,0,1.01,.09,.87,0x989689);
        for(let n=-1;n<=1;n++)box(1.72*side+n*.28,.5,.02,.32,.26+Math.abs(n)*.095,.55,n?0x2e5738:0x425739);
      }
      for(let n=-1;n<=1;n++)box(0,.315,n*.17,2.1,.065,.148,bronze);
      for(let n=0;n<2;n++)box(0,.58+n*.16,-.24,2.1,.136,.048,bronze);
      pool(0,0,6.6,2,0x0d1116,.34);
    }else if(design==='directory'){
      box(0,-.02,0,1.25,.31,.57,0x666963);
      box(0,1.2,0,.99,2.28,.25);
      face(0,1.33,.136,.9,1.87,'guide',0xffffff,.9);
      face(0,1.33,-.136,.9,1.87,'guide',0xffffff,.9,Math.PI);
      face(0,2.31,.138,.92,.042,'white',0x9fece7,2);
      for(const side of [-1,1]){
        for(const x of [1,2.9]){
          box(side*x,.26,0,.083,.86,.083);
          face(side*x,.6,.05,.08,.047,'white',0xffc779,.64);
        }
        for(const y of [.27,.66])box(side*1.95,y,0,1.88,.052,.052,0x60727a);
      }
      pool(0,0,2.1,1.3,0x080d11,.28);
    }else{
      const [,,,bg,ink,accent,windowType]=signs[design];
      const large=windowType===undefined;
      const h=large?5.45:3.12,cap=large?1.72:1.12;
      const color=new THREE.Color(ink).lerp(new THREE.Color(accent),.26);
      if(design==='market')color.set(0x6cffe9);
      cabinEmitters.push({position:new THREE.Vector3(...point(0,h+cap/2,.84)),color,power:large?1.3:.95});
      box(0,h+cap/2,.37,w,cap,.89,bg);
      face(0,h+cap/2,.829,w-.1,cap-.082,design,0xffffff,large?1.62:1.22);
      box(0,h-.08,.57,w+.16,.17,1.17,black);
      face(0,h-.08,1.163,w-.17,.048,'white',ink,2.25);
      // The blade projects perpendicular to the facade and reads from both
      // directions, including in the rear-view and road reflections.
      const bladeH=large?4.15:2.95,bx=w/2-.48,by=h+bladeH*.51;
      box(bx,by,.98,.27,bladeH,1.15,bg);
      for(const y of [by-bladeH*.39,by+bladeH*.39])box(bx,y,.23,.135,.15,.64);
      for(const side of [-1,1])face(bx+side*.15,by,.98,1.10,bladeH-.06,design+'Blade',0xffffff,1.82,side*Math.PI/2);
      face(bx,by,1.566,.15,bladeH-.10,'white',accent,1.65);
      if(!large){
        // Displays behind physical mullions, door rails and roller shades.
        box(0,1.43,.08,w,3.23,.26);
        face(0,1.46,.22,w-.1,2.89,'glass'+windowType,0xffffff,design==='market'?1.08:.85);
        const panes=Math.max(4,Math.round(w/2.1));
        for(let i=0;i<=panes;i++)box((i/panes-.5)*(w-.12),1.41,.27,.088,3.14,.11);
        box(0,2.43,.28,w,.084,.11);
        box(0,.027,.295,w,.34,.19,black);
        box(0,.96,.30,w,.066,.068);
        for(const side of [-1,1])box(.17*side,1.06,.38,.04,.56,.046,0xbab7aa);
        if(design==='noodles'||design==='bar'){
          for(let i=-3;i<=3;i++){
            box(i*.59,2.42,.89,.566,.87,.06,bg);
            face(i*.59,2.23,.928,.51,.044,'white',ink,.62);
          }
          for(const side of [-1,1]){
            const x=side*(w/2-1.03);
            box(x,2.46,.76,.38,.86,.40,black);
            face(x,2.46,.973,.38,.68,'white',0xff531f,2.9);
            for(const y of [2.21,2.71])box(x,y,.765,.404,.029,.44);
          }
        }
        pool(0,.77,w*1.12,3.6,ink,.145);
      }
    }
    for(const batch of batches)batch.end(site);
  }
  const draws=batches.map(b=>b.build());
  let low=false,timer=1,visible=0,triangles=0;
  function update(state,dt=0){
    timer+=dt;
    if(timer<.2)return;
    timer=0;
    let changed=false;
    visible=0;
    for(const site of places){
      const range=(site.id?(low?155:290):(low?85:165))+(site.active?12:0);
      const active=(site.x-state.x)**2+(site.z-state.z)**2<range*range;
      if(active!==site.active){site.active=active;changed=true;}
      if(active)visible++;
    }
    if(changed)triangles=draws.reduce((n,draw)=>n+draw(),0);
  }
  const frontages=places.filter(p=>p.id).length,vendingMachines=places.filter(p=>p.design==='drinks').length*2;
  return {update,cabinEmitters,setQuality(value){low=!!value;timer=1;},
    diagnostics:()=>({frontages,vendingMachines,sites:places.length,visible,triangles,low,batches:draws.length,additionalRenderTargets:0})};
}
