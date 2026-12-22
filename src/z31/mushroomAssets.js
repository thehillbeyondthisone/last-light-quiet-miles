import * as THREE from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export const MUSHROOMS={
  glowingMushroom:{label:'Glowing mushroom',file:'glowing_mushroom.glb',size:.078,position:[-.12,.045,-.032]},
  flyAgaric:{label:'Fly agaric mushroom',file:'fly_agaric_mushroom.glb',size:.076,position:[.115,.028,-.032]},
};
export async function loadMushroom(id){
  const entry=MUSHROOMS[id],gltf=await new GLTFLoader().loadAsync('/props/'+entry.file);
  const model=new THREE.Group();model.name=entry.label;model.userData.collisionHeightIgnore=true;model.add(gltf.scene);
  model.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(model,true),size=box.getSize(new THREE.Vector3());
  const scale=entry.size/Math.max(size.x,size.y,size.z);
  gltf.scene.scale.multiplyScalar(scale);gltf.scene.position.multiplyScalar(scale);model.updateMatrixWorld(true);
  box.setFromObject(model,true);gltf.scene.position.add(new THREE.Vector3(-(box.min.x+box.max.x)/2,-box.min.y,-(box.min.z+box.max.z)/2));
  const materials=new Map();
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.userData.collisionHeightIgnore=true;
    const convert=source=>{
      if(materials.has(source))return materials.get(source);
      const material=new THREE.MeshStandardNodeMaterial().copy(source);
      // Keep the supplied emissive cap luminous without blowing out its texture.
      if(id==='glowingMushroom')material.emissiveIntensity=.65;
      for(const value of Object.values(material))if(value?.isTexture)value.anisotropy=4;
      materials.set(source,material);return material;
    };
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(convert):convert(mesh.material);
  });
  for(const material of materials.keys())material.dispose();
  model.updateMatrixWorld(true);box.setFromObject(model,true);
  model.userData.bounds={min:box.min.toArray(),max:box.max.toArray()};return model;
}
