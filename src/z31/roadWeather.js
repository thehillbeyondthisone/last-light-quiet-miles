import * as THREE from 'three/webgpu';
import {performanceProfile} from '../platform/performanceProfile.js';
import {rainIntensity} from './driveWeather.js';

// Local spray/mist is a bounded pool of quads, with no offscreen pass. All of it
// is ignored by the collision-height pass so it can never become a false roof.
export function createRoadWeather(scene){
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
  const c=canvas.getContext('2d'),g=c.createRadialGradient(32,32,1,32,32,31);
  g.addColorStop(0,'#ffffff');g.addColorStop(.35,'#a7b4be');g.addColorStop(1,'#000000');
  c.fillStyle=g;c.fillRect(0,0,64,64);
  const map=new THREE.CanvasTexture(canvas);
  const material=new THREE.MeshBasicMaterial({color:0x91adbc,alphaMap:map,transparent:true,opacity:.025,depthWrite:false,side:THREE.DoubleSide});
  const count=performanceProfile.roadMistCount,mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),material,count);
  mesh.name='Weather / headlight mist and curb runoff';mesh.userData.collisionHeightIgnore=true;mesh.frustumCulled=false;scene.add(mesh);
  const matrix=new THREE.Object3D();let low=false,clock=1,visible=0;
  function update(s,dt,time){
    const storm=rainIntensity(s);
    clock+=dt;mesh.visible=storm>0&&!low&&!s.roadCovered;
    if(!mesh.visible||clock<1/15)return;clock=0;
    const speed=Math.abs(s.speed||0)/3.6,wind=s.weatherWindX||0;
    material.opacity=storm*.026;
    mesh.count=Math.round(count*storm);
    for(let i=0;i<count;i++){
      const phase=(i*.61803398875)%1,near=i<count/2;
      // Stationary curb runoff approaches the seat as the road passes beneath
      // it. Adding travel moved this near-field layer away from a forward car.
      const roadPhase=i*3.71-(s.travel||0)+time*.34;
      const z=-3-((roadPhase%65+65)%65);
      const x=near?Math.sin(i*7.9)*6+wind*.15:Math.sign(i%2-.5)*(4.5+Math.sin(i)*.35);
      matrix.position.set(x,near?.22+phase*.6:.05,z);
      matrix.rotation.set(near?0:-Math.PI/2,near?Math.sin(i)*.4:0,0);
      matrix.scale.set(near?5+phase*5:.12+phase*.35,near?.6+phase*.7:.65+speed*.06,1);
      matrix.updateMatrix();mesh.setMatrixAt(i,matrix.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;visible=mesh.count;
  }
  return{update,setQuality:value=>{low=!!value;mesh.visible=!low;},mesh,
    diagnostics:()=>({pool:count,visible:mesh.visible?visible:0,updateHz:15,passes:0,heightPassExcluded:true})};
}
