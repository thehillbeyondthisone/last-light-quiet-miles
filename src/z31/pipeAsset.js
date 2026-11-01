import * as THREE from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Scan by MSU Campus Archaeology Program, CC BY 4.0; see public/props/CREDITS.txt.
// The prepared asset retains the scan's vertex colors at 12% of its original triangles.
export async function loadHistoricPipe(){
  const {scene}=await new GLTFLoader().loadAsync('/props/historic-smoking-pipe.glb');
  const model=new THREE.Group();model.name='Historic Smoking Pipe · MSU Campus Archaeology';
  model.add(scene);scene.rotation.y+=Math.PI/2;
  model.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(model,true),size=box.getSize(new THREE.Vector3());
  model.scale.setScalar(.15/size.x);model.updateMatrixWorld(true);box.setFromObject(model,true);
  // Bowl at the existing item pivot, stem along +X, base on the tray.
  model.position.set(-box.min.x-.026,-box.min.y,-(box.min.z+box.max.z)/2);
  model.updateMatrixWorld(true);
  const points=[];
  model.traverse(o=>{if(o.isMesh){const positions=o.geometry.attributes.position;
    for(let i=0;i<positions.count;i++)points.push(new THREE.Vector3().fromBufferAttribute(positions,i).applyMatrix4(o.matrixWorld));
  }});
  box.setFromPoints(points);
  const mean=selected=>selected.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).divideScalar(selected.length);
  const bowl=mean(points.filter(p=>p.y>box.max.y-.003));bowl.y=box.max.y-.002;
  model.userData.pipeBounds={min:box.min.toArray(),max:box.max.toArray()};
  model.userData.pipeBowl=bowl.toArray();
  model.userData.pipeMouth=mean(points.filter(p=>p.x>box.max.x-.004)).toArray();
  model.userData.collisionHeightIgnore=true;
  return model;
}
