import * as THREE from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Painted ceramic, carved wood and metal by OlegCoder, CC BY 4.0.
// See public/props/CREDITS.txt and authoring/prepare_painted_pipe.py. Geometry is
// already in meters, resting on Y=0, with the stem along +X (15cm overall).
export const PIPE_MODELS=[
  {id:'glass',label:'Glass pipe',file:'glass-smoking-pipe.glb'},
  {id:'historic',label:'Historic smoking pipe',file:'historic-smoking-pipe.glb'},
  {id:'capped',label:'Smoking pipe with cap',file:'capped-smoking-pipe.glb'},
  {id:'painted',label:'Painted smoking pipe',file:'painted-smoking-pipe-original.glb'},
  {id:'painted-1',label:'Painted smoking pipe (1) · current',file:'painted-smoking-pipe.glb'},
];
export function disposeSmokingPipe(model){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  model.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
  for(const m of materials){for(const value of Object.values(m))if(value?.isTexture)textures.add(value);m.dispose();}
  for(const g of geometries)g.dispose();for(const t of textures)t.dispose();
}
export async function loadSmokingPipe(id='painted-1'){
  const entry=PIPE_MODELS.find(p=>p.id===id);
  if(!entry)throw new Error('Unknown pipe model: '+id);
  const {scene}=await new GLTFLoader().loadAsync('/props/'+entry.file);
  const model=new THREE.Group();model.name=entry.label;model.userData.pipeModel=id;
  model.add(scene);model.updateMatrixWorld(true);
  if(id==='historic'){
    scene.rotation.y+=Math.PI/2;model.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(model,true);
    // Bake the existing scan's presentation transform into the child so the
    // wrapper, bounds and anchors share the glovebox pivot's coordinate space.
    const scale=.15/box.getSize(new THREE.Vector3()).x;
    scene.scale.multiplyScalar(scale);scene.position.multiplyScalar(scale);
    model.updateMatrixWorld(true);box.setFromObject(model,true);
    scene.position.add(new THREE.Vector3(-box.min.x-.026,-box.min.y,-(box.min.z+box.max.z)/2));
    model.updateMatrixWorld(true);box.setFromObject(model,true);
    const points=[];model.traverse(o=>{if(o.isMesh){const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++)points.push(new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld));}});
    const mean=selected=>selected.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).divideScalar(selected.length);
    const bowl=mean(points.filter(p=>p.y>box.max.y-.003));bowl.y=box.max.y-.002;
    model.userData.pipeBowl=bowl.toArray();model.userData.pipeMouth=mean(points.filter(p=>p.x>box.max.x-.004)).toArray();
  }
  let anchors=null;
  const materials=new Map();
  model.traverse(o=>{
    if(o.userData.pipeBowl&&o.userData.pipeMouth)anchors=o;
    if(!o.isMesh)return;
    const nodeMaterial=source=>{
      if(materials.has(source))return materials.get(source);
      const material=new THREE.MeshStandardNodeMaterial().copy(source);
      for(const key of ['map','normalMap','roughnessMap','metalnessMap','aoMap'])if(material[key])material[key].anisotropy=4;
      materials.set(source,material);return material;
    };
    o.material=Array.isArray(o.material)?o.material.map(nodeMaterial):nodeMaterial(o.material);
  });
  if(!anchors&&id!=='historic'){disposeSmokingPipe(model);throw new Error('Pipe is missing its bowl and mouth anchors');}
  const box=new THREE.Box3().setFromObject(model,true);
  // Explicit authored anchors keep smoke and lighter contact on the open bowl,
  // rather than inferring them from the highest vertex of the decorative lid.
  const localAnchor=value=>model.worldToLocal(anchors.localToWorld(new THREE.Vector3().fromArray(value))).toArray();
  model.userData.pipeBounds={min:box.min.toArray(),max:box.max.toArray()};
  if(anchors){model.userData.pipeBowl=localAnchor(anchors.userData.pipeBowl);
    model.userData.pipeMouth=localAnchor(anchors.userData.pipeMouth);}
  model.userData.collisionHeightIgnore=true;
  for(const source of materials.keys())source.dispose();
  return model;
}
