import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import data from './treePositions.json';

// © OpenStreetMap contributors, ODbL. See tools/yokohama/trees.mjs for the
// route-clearance filter. Only placement is mapped. Sizes and foliage are art.
function leafSpray(random){
  const n=128,pixels=new Uint8Array(n*n*4);
  for(let i=0;i<115;i++){
    const a=random()*Math.PI*2,r=Math.sqrt(random())*53;
    const x=64+r*Math.cos(a),y=64+r*Math.sin(a);
    const shade=(.4+.5*random())*(.48+y/128);
    for(let j=0;j<44;j++){
      const cx=Math.round(x+(random()+random()-1)*15),cy=Math.round(y+(random()+random()-1)*13);
      const v=shade*(.7+.5*random());
      for(let dy=-1;dy<=1;dy++)for(let dx=-2;dx<=2;dx++){
        if(Math.abs(dx-dy)>2||cx+dx<0||cx+dx>=n||cy+dy<0||cy+dy>=n)continue;
        const k=4*((cy+dy)*n+cx+dx);
        pixels[k]=70*v;pixels[k+1]=146*v;pixels[k+2]=85*v;pixels[k+3]=255;
      }
    }
  }
  const map=new THREE.DataTexture(pixels,n,n);
  map.colorSpace=THREE.SRGBColorSpace;map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
  return map;
}

export function createTrees({city,layout}){
  let seed=14100;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const bark=[new THREE.CylinderGeometry(.072,.18,5,6,1,true).translate(0,2.4,0)],leaves=[];
  for(let i=0;i<10;i++){
    const angle=i*2.4,r=i<6?1.46:.6,y=i<6?5.1+random()*.7:6.6+random()*.6;
    const x=r*Math.sin(angle),z=r*Math.cos(angle);
    if(i<6){
      const start=new THREE.Vector3(0,2.6+i*.23,0),axis=new THREE.Vector3(x,y,z).sub(start);
      const branch=new THREE.CylinderGeometry(.024,.087,axis.length(),4,1,true);
      branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.clone().normalize()));
      const mid=start.addScaledVector(axis,.5);bark.push(branch.translate(mid.x,mid.y,mid.z));
    }
    // Overlapping sprays hold their orientation as the car and mirror move.
    for(let j=0;j<3;j++){
      const spray=new THREE.PlaneGeometry(3.1+random()*.8,3.4+random()*.7);
      spray.rotateX(j===2?-1.1:random()-.5).rotateY(angle+j*1.3).translate(x,y,z);leaves.push(spray);
    }
  }
  const trees=data.positions.map(([x,z])=>{
    const height=.76+random()*.5,width=.7+random()*.49;
    return {x,z,matrix:new THREE.Matrix4().makeRotationY(random()*Math.PI*2)
      .scale(new THREE.Vector3(width,height,width)).setPosition(x,0,z)};
  });
  function batch(parts,material,name){
    const mesh=new THREE.InstancedMesh(mergeGeometries(parts,false),material,trees.length);
    parts.forEach(g=>g.dispose());mesh.name='Yokohama / '+name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;city.add(mesh);
    return mesh;
  }
  const trunks=batch(bark,new THREE.MeshLambertMaterial({color:0x675348}),'street tree trunks');
  const map=leafSpray(random),foliage=new THREE.MeshLambertMaterial({map,alphaTest:.38,side:THREE.DoubleSide,emissive:0x031008});
  foliage.addEventListener('dispose',()=>map.dispose());
  const canopy=batch(leaves,foliage,'street foliage');
  // Exclude the cutout quads from the opaque rain-height override.
  canopy.userData.collisionHeightIgnore=true;
  let low=false,timer=1,visible=0;
  function update(state,dt=0){
    timer+=dt;if(timer<.20)return;timer=0;
    const range=low?95:185;visible=0;
    for(const t of trees){
      if((t.x-state.x)**2+(t.z-state.z)**2>range**2)continue;
      trunks.setMatrixAt(visible,t.matrix);canopy.setMatrixAt(visible,t.matrix);visible++;
    }
    for(const mesh of [trunks,canopy]){
      mesh.count=visible;mesh.visible=visible>0;mesh.instanceMatrix.needsUpdate=true;
    }
  }
  update(layout.spawn);
  return {update,setQuality(value){low=!!value;timer=1;},
    diagnostics:()=>({source:data.source.credit,mapped:trees.length,visible,low,batches:2})};
}
