import * as THREE from 'three/webgpu';

const point=p=>Array.isArray(p)?{x:p[0],z:p[1],y:p[2]??0}:p;

export function polygonGeometry(points,{height=0,base=0,holes=[]}={}){
  const ring=points.map(point).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.z));
  if(ring.length<3)return null;
  const shape=new THREE.Shape();ring.forEach((p,i)=>i?shape.lineTo(p.x,-p.z):shape.moveTo(p.x,-p.z));shape.closePath();
  for(const inner of holes){const hole=new THREE.Path();inner.map(point).forEach((p,i)=>i?hole.lineTo(p.x,-p.z):hole.moveTo(p.x,-p.z));hole.closePath();shape.holes.push(hole);}
  const geometry=height>0?new THREE.ExtrudeGeometry(shape,{depth:height,steps:1,bevelEnabled:false,curveSegments:1}):new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI/2).translate(0,base,0);
  return geometry.index?geometry.toNonIndexed():geometry;
}

export function ribbonGeometry(roads,{widthScale=1,height=.03,surface=false}={}){
  const positions=[],uv=[],indices=[],surfaceUV=[],surfaceProfile=[];
  for(const road of roads){
    const points=(road.samples??road.points).map(point),start=positions.length/3,width=road.width*widthScale;
    let distance=0;
    points.forEach((p,i)=>{
      const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
      const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz)||1,nx=-dz/length,nz=dx/length;
      if(i)distance+=Math.hypot(p.x-points[i-1].x,p.z-points[i-1].z);
      for(const side of [-1,1]){
        // A crossing street on an incline needs the SAME elevation profile
        // at its edges. A flat strip here forms a step across Sakura-dori.
        const x=p.x+nx*width*.5*side,z=p.z+nz*width*.5*side;
        positions.push(x,(road.elevation?.(x,z)??p.y??0)+height,z);
        uv.push((side+1)*width*.25,distance*.5);surfaceUV.push(side*width*.5,distance);surfaceProfile.push(width*.5,p.covered?1:0);
      }
      if(i){const k=start+i*2;indices.push(k-2,k-1,k,k-1,k+1,k);}
    });
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  if(surface){geometry.setAttribute('surfaceUV',new THREE.Float32BufferAttribute(surfaceUV,2));geometry.setAttribute('surfaceProfile',new THREE.Float32BufferAttribute(surfaceProfile,2));}
  geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}

export function polygonMetrics(points){
  const p=points.map(point);let area=0,x=0,z=0;
  for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],cross=a.x*b.z-b.x*a.z;area+=cross;x+=(a.x+b.x)*cross;z+=(a.z+b.z)*cross;}
  if(Math.abs(area)<.01)return {x:p[0]?.x??0,z:p[0]?.z??0,area:0};
  return {x:x/(area*3),z:z/(area*3),area:Math.abs(area)*.5};
}

export function boxGeometry(width,height,depth,x,y,z,yaw=0){
  return new THREE.BoxGeometry(width,height,depth).rotateY(yaw).translate(x,y,z).toNonIndexed();
}
