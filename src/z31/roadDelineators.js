import * as THREE from 'three/webgpu';
import {positionWorld,uniform,vec3} from 'three/tsl';

// Real metre-spaced road furniture supplies near-field parallax in both eyes.
// A bounded pool shows only nearby static placements; no screen pass or camera motion.
export function createRoadDelineators({frame,layout,profile={}}){
  const placements=[];
  for(const segment of layout.segments){
    let nextStud=0,nextPost=0;
    for(const p of segment.samples){
      if(p.zone==='East Port')continue;
      const stud=p.distance>=nextStud,post=p.distance>=nextPost;
      if(stud)nextStud=p.distance+6;
      if(post)nextPost=p.distance+12;
      for(const side of [-1,1]){
        const add=(offset,height,scale)=>placements.push({
          x:p.x+Math.cos(p.heading)*offset*side,y:p.y+height,
          z:p.z-Math.sin(p.heading)*offset*side,heading:p.heading,scale});
        if(stud)add(segment.width/2-.65,.065,[.14,.045,.24]);
        // Keep junction mouths and the coastal parking entrance clear.
        const entrance=layout.parkingBays.some(bay=>Math.abs(p.x+Math.cos(p.heading)*(segment.width/2+.2)*side-bay.x)<bay.width/2+2&&Math.abs(p.z-bay.z)<bay.length/2+5);
        if(post&&p.distance>35&&segment.length-p.distance>35&&!entrance)add(segment.width/2+.2,.35,[.10,.70,.10]);
      }
    }
  }
  const reach=uniform(profile.roadDelineatorDistance??130),headlights=uniform(1);
  // The world is transformed around the seated car, as with the skyline fade.
  // This also keeps mirror and stereo builds independent of camera-array nodes.
  const fade=positionWorld.xz.length().div(reach).oneMinus().clamp().pow(2);
  const material=new THREE.MeshStandardNodeMaterial({name:'Road / headlight reflectors',color:0x6b7066,roughness:.3});
  material.emissiveNode=vec3(.65,.70,.53).mul(fade).mul(headlights);
  const capacity=profile.roadDelineatorCount??240;
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,capacity);
  mesh.name='Journey / roadside reflectors';mesh.count=0;
  // The pool is already distance-culled. Compile even its initially empty draw
  // during startup, before the first markers enter view while driving.
  mesh.frustumCulled=false;
  // Tiny non-solid markers do not belong in the precipitation height texture.
  mesh.userData.collisionHeightIgnore=true;frame.add(mesh);
  const pose=new THREE.Object3D();let clock=1,low=false;
  function update(state,dt=0){
    headlights.value=state.lights===2?1.25:state.lights===1?1:.04;
    clock+=dt;if(clock<.2)return;clock=0;
    const distance=low?profile.roadDelineatorLowDistance??75:profile.roadDelineatorDistance??130;
    reach.value=distance;
    const nearby=placements.map(p=>({p,d:(p.x-state.x)**2+(p.z-state.z)**2+(p.y-(state.roadHeight||0))**2}))
      .filter(p=>p.d<distance*distance).sort((a,b)=>a.d-b.d).slice(0,capacity);
    nearby.forEach(({p},i)=>{
      pose.position.set(p.x,p.y,p.z);pose.rotation.set(0,p.heading,0);pose.scale.set(...p.scale);
      pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
    });
    mesh.count=nearby.length;mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  }
  return{mesh,update,setQuality(value){low=!!value;clock=1;},
    diagnostics:()=>({placements:placements.length,visible:mesh.count,capacity,distance:reach.value,updateHz:5,draws:1,extraPasses:0,worldAnchored:true,heightExcluded:true})};
}
