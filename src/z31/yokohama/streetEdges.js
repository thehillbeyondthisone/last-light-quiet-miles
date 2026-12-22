import * as THREE from 'three/webgpu';
import {materialColor,mix,normalLocal,positionLocal,texture,vec2} from 'three/tsl';

// A single mipmapped sample stores worn stone, aggregate and wet roughness.
// Project in geographic metres so the joints stay fixed on the moving frame.
export function pavementMaterial(){
  const size=256,pixels=new Uint8Array(size*size*2);
  let seed=31084;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const slabs=Array.from({length:8*16},random);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const row=y>>4,u=(x+(row%2)*16)%size;
    const slab=slabs[row*8+(u>>5)],grain=random()-.5;
    const joint=Math.min(u%32,y%16),bevel=joint===0?.55:joint===1?1.1:1;
    const cycle=2*Math.PI/size;
    const wet=.5+.5*Math.sin(2*cycle*x+Math.sin(3*cycle*y))*Math.cos(cycle*(2*y-x));
    const tone=(.73+.36*slab+.30*grain-.19*wet)*bevel;
    const i=(y*size+x)*2;
    pixels[i]=Math.min(255,tone*185);
    pixels[i+1]=(.76+.09*grain-.36*wet+.08*slab)*255;
  }
  const map=new THREE.DataTexture(pixels,size,size,THREE.RGFormat);
  map.name='Yokohama / staggered quay pavers';
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;map.anisotropy=4;map.needsUpdate=true;
  const material=new THREE.MeshStandardNodeMaterial({name:'Yokohama / pavement and quay stone',color:0x505659});
  material.addEventListener('dispose',()=>map.dispose());
  const p=positionLocal,n=normalLocal;
  const plan=vec2(p.x.mul(.82).add(p.z.mul(.572)),p.z.mul(.82).sub(p.x.mul(.572)));
  const wall=vec2(p.x.mul(n.z).sub(p.z.mul(n.x)),p.y);
  const stone=texture(map,mix(wall,plan,n.y.abs()).div(5.76));
  material.colorNode=materialColor.rgb.mul(stone.r.mul(1.36));
  material.roughnessNode=stone.g;
  return material;
}

// Same bisected normals as ribbonGeometry. Subdivide the actual edges, not
// the cruise line, which rounds corners and moves into the left travel lane.
function sections({points}){
  return points.map(([x,z,y=0],i)=>{
    const a=points[Math.max(0,i-1)],b=points[Math.min(i+1,points.length-1)];
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz)||1;
    return {x,y,z,nx:-dz/length,nz:dx/length};
  });
}

function crossStreets(roads){
  const segments=[];
  for(const road of roads){
    for(let i=1;i<road.points.length;i++){
      const [x,z]=road.points[i-1],[u,v]=road.points[i],dx=u-x,dz=v-z;
      const r=road.width/2+1.8;
      segments.push({road,x,z,dx,dz,lengthSq:dx*dx+dz*dz||1,radiusSq:r*r,
        x0:Math.min(x,u)-r,x1:Math.max(x,u)+r,z0:Math.min(z,v)-r,z1:Math.max(z,v)+r});
    }
  }
  return (road,a,b)=>{
    const pad=.66*road.width;
    const candidates=segments.filter(s=>s.road!==road&&s.x0<=Math.max(a.x,b.x)+pad&&s.x1>=Math.min(a.x,b.x)-pad&&
      s.z0<=Math.max(a.z,b.z)+pad&&s.z1>=Math.min(a.z,b.z)-pad);
    return ([x,,z])=>candidates.some(s=>{
      const u=x-s.x,v=z-s.z,t=Math.max(0,Math.min(1,(u*s.dx+v*s.dz)/s.lengthSq));
      return (u-s.dx*t)**2+(v-s.dz*t)**2<s.radiusSq;
    });
  };
}

export function createStreetEdges({city,mapData,roads}){
  const route=new Set(mapData.route.segments.map(s=>s.wayId));
  const nearJunction=crossStreets(roads);
  const positions=[],colors=[],indices=[],drains=[];
  const concrete=new THREE.Color(0x818589),lip=new THREE.Color(0xabb0ab),gutter=new THREE.Color(0x292e33);
  const paint=new THREE.Color(0xd1cdbc),slot=new THREE.Color(0x12171c),iron=new THREE.Color(0x646867);
  let meters=0,runs=0,low=false;
  // One indexed static draw. The optional grate bars are appended after the
  // continuous strips, so reduced quality can omit them with a draw range.
  function strip(edge,t0,t1,inside,bottom,outside,top,color){
    const k=positions.length/3;
    for(const t of [t0,t1]){
      positions.push(...edge(t,inside,bottom),...edge(t,outside,top));
      colors.push(color.r,color.g,color.b,color.r,color.g,color.b);
    }
    if(edge.side>0)indices.push(k,k+1,k+2,k+1,k+3,k+2);
    else indices.push(k,k+2,k+1,k+1,k+2,k+3);
  }
  for(const road of roads){
    if(!route.has(road.id)||road.bridge||road.tunnel)continue;
    const path=sections(road),half=road.width/2;
    let station=0;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],length=Math.hypot(b.x-a.x,b.z-a.z);
      if(length<.01)continue;
      const steps=Math.ceil(length/3.8),blocked=nearJunction(road,a,b);
      for(const side of [-1,1]){
        const edge=(t,offset,height=0)=>{
          const d=(half+offset)*side;
          const x=a.x+(b.x-a.x)*t+d*(a.nx+(b.nx-a.nx)*t);
          const z=a.z+(b.z-a.z)*t+d*(a.nz+(b.nz-a.nz)*t);
          return [x,(road.elevation?.(x,z)??a.y+(b.y-a.y)*t)+height,z];
        };
        edge.side=side;
        for(let j=0;j<steps;j++){
          const t0=j/steps,t1=(j+1)/steps,mid=(t0+t1)/2;
          if([t0,mid,t1].some(t=>blocked(edge(t,0))))continue;
          strip(edge,t0,t1,-.38,.042,-.26,.042,paint);
          strip(edge,t0,t1,-.22,.034,0,.034,gutter);
          strip(edge,t0,t1,0,.026,0,.13,concrete);
          strip(edge,t0,t1,0,.13,.025,.15,lip);
          strip(edge,t0,t1,.025,.15,.21,.15,concrete);
          strip(edge,t0,t1,.21,.15,.21,-.065,gutter);
          runs++;meters+=length/steps;
          const center=station+mid*length;
          if(length/steps>1&&center%21<length/steps)drains.push({edge,mid,length});
        }
      }
      station+=length;
    }
  }
  const core=indices.length;
  for(const {edge,mid,length} of drains){
    strip(edge,mid-.32/length,mid+.32/length,-.215,.042,0,.042,slot);
    for(let i=-3;i<=3;i++){
      const t=mid+i*.085/length;
      strip(edge,t-.015/length,t+.015/length,-.21,.05,-.01,.05,iron);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.53}));
  mesh.name='Yokohama / edge paint, concrete curbs and storm drains';
  city.add(mesh);
  const full=indices.length,grates=drains.length;
  return {
    setQuality(value){low=!!value;geometry.setDrawRange(0,low?core:full);},
    diagnostics:()=>({runs,meters:Math.round(meters),drains:low?0:grates,triangles:(low?core:full)/3,drawCalls:1,additionalRenderTargets:0})
  };
}
