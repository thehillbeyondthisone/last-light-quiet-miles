import * as THREE from 'three/webgpu';
import {mix,positionLocal,smoothstep,texture,time,vec2,vec3} from 'three/tsl';

// A periodic, single-channel cloud bank generated once. The second sample
// slides at a different speed to break up the advancing edge of the storm.
function overcast(){
  const size=256,data=new Uint8Array(size**2),field=new Float32Array(size**2);
  let seed=9231;
  const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const ease=t=>t*t*(3-2*t);
  for(let n=4;n<=128;n*=2){
    const grid=Float32Array.from({length:n*n},noise),weight=.52*(4/n)**.84;
    for(let y=0;y<size;y++){
      const v=y*n/size,j=Math.floor(v),fy=ease(v-j);
      for(let x=0;x<size;x++){
        const u=x*n/size,i=Math.floor(u),fx=ease(u-i);
        const row=k=>grid[k*n+i]*(1-fx)+grid[k*n+(i+1)%n]*fx;
        field[y*size+x]+=weight*(row(j)*(1-fy)+row((j+1)%n)*fy);
      }
    }
  }
  data.set(field.map(v=>Math.min(255,v*246)));
  const map=new THREE.DataTexture(data,size,size,THREE.RedFormat);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

export function skyMaterial(clouds){
  const material=new THREE.MeshBasicNodeMaterial({name:'Yokohama / bay night sky',side:THREE.BackSide,depthWrite:false,fog:false});
  const view=positionLocal.normalize(),altitude=view.y.max(0);
  const horizon=smoothstep(.0,.42,altitude).oneMinus().pow2();
  const cityGlow=positionLocal.normalize().dot(vec3(-.92,0,-.39)).max(0).pow(3);
  const haze=mix(vec3(.018,.033,.069),vec3(.064,.030,.067),cityGlow);
  const night=vec3(.0013,.0026,.010);
  let sky=mix(night,haze,horizon);
  if(clouds){
    const map=overcast(),p=view.xz.div(altitude.add(.18)).mul(.31);
    const wind=vec2(time.mul(.0014),time.mul(.00042));
    const density=texture(map,p.add(wind)).r.mul(.76).add(texture(map,p.mul(2.17).add(wind.mul(1.53))).r.mul(.24));
    const banks=smoothstep(.29,.74,density);
    const scattered=mix(vec3(.009,.013,.029),vec3(.031,.017,.032),cityGlow);
    sky=sky.mul(banks.mul(.66).oneMinus()).add(scattered.mul(banks).mul(smoothstep(.05,.19,altitude)));
  }
  material.colorNode=sky;
  return material;
}

// One pool of camera-facing haloes. No scene-depth copies or extra lights.
export function createLampGlow(city,sources){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [at,alpha] of [[0,1],[.042,.72],[.11,.33],[.25,.12],[.62,.028],[1,0]])
    g.addColorStop(at,'rgba(255,255,255,'+alpha+')');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const haze=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,
    depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:false});
  const pool=new THREE.InstancedMesh(new THREE.PlaneGeometry(),haze,32);
  pool.frustumCulled=false;pool.userData.collisionHeightIgnore=true;pool.name='Yokohama / sodium lamp haloes';
  const dummy=new THREE.Object3D(),color=new THREE.Color();
  city.add(pool);
  return (s,low)=>{
    pool.count=0;
    for(const lamp of sources){
      const {x,y,z}=lamp.position,dx=s.x-x,dz=s.z-z;
      const d=Math.hypot(dx,dz),reach=low?130:285;
      if(d>=reach||pool.count>=32)continue;
      dummy.position.set(x,y-.12,z);
      dummy.rotation.y=Math.atan2(dx,dz);
      dummy.scale.setScalar(5.8+d*.017);
      dummy.updateMatrix();pool.setMatrixAt(pool.count,dummy.matrix);
      pool.setColorAt(pool.count++,color.copy(lamp.color).multiplyScalar(.88*Math.min(1,(reach-d)/65)));
    }
    if(pool.count){pool.instanceMatrix.needsUpdate=true;pool.instanceColor.needsUpdate=true;}
  };
}
