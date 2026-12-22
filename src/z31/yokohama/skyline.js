import * as THREE from 'three/webgpu';

// Small local triangles in the same geographic frame as the streets. The offline
// overlap list only takes effect after the whole replacement has loaded.
export function unpackSkyline(metadata,bytes){
  const raw=new Int16Array(bytes);
  const {buildings,scale}=metadata;
  if(!buildings?.length||scale!==.05||raw.length%9)throw Error('Invalid PLATEAU skyline');
  let cursor=0;
  for(const b of buildings){
    if(b.first!==cursor||b.count%3||b.count<=0)throw Error('Invalid PLATEAU building range');
    cursor+=b.count;
  }
  if(cursor*3!==raw.length)throw Error('Incomplete PLATEAU tile');
  const points=Float32Array.from(raw,n=>n*scale);
  return {buildings,replaced:new Set(metadata.replaced),triangles:raw.length/9,tiles:metadata.sources.length,
    geometry({first,count}){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.BufferAttribute(points.subarray(3*first,3*(first+count)),3));
      g.computeVertexNormals();
      // Match the street batches' attribute layout. Facades use metre coordinates.
      g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(count*2),2));
      return g;
    }};
}

export async function loadSkyline(){
  const get=async (name,method)=>{
    const res=await fetch('/yokohama/skyline.'+name);
    if(!res.ok)throw Error('PLATEAU asset '+res.status);
    return res[method]();
  };
  try{
    return unpackSkyline(...await Promise.all([get('json','json'),get('bin','arrayBuffer')]));
  }catch(error){
    console.warn('Yokohama using mapped footprint fallback',error);
    return {buildings:[],replaced:new Set(),triangles:0,tiles:0};
  }
}

export function addSkyline({model,city,batch,palette,pois}){
  const redBrick=pois.filter(p=>p.type==='red-brick'),tips=[];
  for(const b of model.buildings){
    const {x,z,peak}=b,height=peak[1];
    const kind=redBrick.some(p=>Math.hypot(x-p.x,z-p.z)<38)?'brick':height>50?'glass':'stone';
    batch(model.geometry(b),palette[kind],x,z,'PLATEAU / '+kind,height>80?900:0);
    if(height>80)tips.push(peak);
  }
  if(tips.length){
    const lamps=new THREE.InstancedMesh(new THREE.SphereGeometry(.56,6,4),
      new THREE.MeshBasicMaterial({color:new THREE.Color(3.5,.048,.016),toneMapped:false}),tips.length);
    tips.forEach(([x,y,z],i)=>lamps.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,y+.48,z)));
    lamps.name='Yokohama / tower beacons';
    city.add(lamps);
  }
}
