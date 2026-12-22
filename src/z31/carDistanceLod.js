import * as THREE from 'three/webgpu';

const LEVELS=[
  {distance:14,url:'/models/z31-master-lod1.glb'},
  {distance:30,url:'/models/z31-master-lod2.glb'},
];

function triangles(root){
  let count=0;
  root.traverse(mesh=>{if(mesh.isMesh)count+=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;});
  return count;
}

// Distance assets are authored in Blender. The normal driver and garage views
// keep the original geometry, materials, controls and displays exactly as loaded.
export function createCarDistanceLod({fullDetail,load,prepare=()=>{},levels=LEVELS}){
  fullDetail.updateWorldMatrix(true,true);
  const center=fullDetail.worldToLocal(new THREE.Box3().setFromObject(fullDetail).getCenter(new THREE.Vector3()));
  const eye=new THREE.Vector3(),worldCenter=new THREE.Vector3();
  const entries=levels.map(level=>({...level,root:null,promise:null,error:null,retryAt:0}));
  const originalVisible=fullDetail.visible;
  const highTriangles=triangles(fullDetail);
  let current=0,requested=0,forceFull=false,disposed=false,distance=0;

  function request(entry){
    if(entry.root||entry.promise||performance.now()<entry.retryAt)return;
    entry.promise=Promise.resolve().then(()=>load(entry.url)).then(result=>{
      if(disposed)return;
      const root=result.scene??result;
      if(!root?.isObject3D)throw new Error('Invalid car LOD asset '+entry.url);
      prepare(root);
      entry.triangles=triangles(root);
      root.position.copy(fullDetail.position);root.quaternion.copy(fullDetail.quaternion);root.scale.copy(fullDetail.scale);
      root.visible=false;fullDetail.parent.add(root);entry.root=root;entry.error=null;
    }).catch(error=>{entry.error=error.message;entry.retryAt=performance.now()+30000;})
      .finally(()=>{entry.promise=null;});
  }

  function show(level){
    current=level;fullDetail.visible=level===0;
    entries.forEach((entry,index)=>{if(entry.root)entry.root.visible=index+1===level;});
  }

  function update(camera){
    if(disposed)return;
    camera.getWorldPosition(eye);fullDetail.localToWorld(worldCenter.copy(center));distance=eye.distanceTo(worldCenter);
    let level=0;
    if(!forceFull){
      for(let index=0;index<entries.length;index++){
        const threshold=entries[index].distance+(current>index?-.7:.7);
        if(distance>=threshold)level=index+1;
      }
    }
    requested=level;
    if(level){request(entries[level-1]);if(!entries[level-1].root)level=0;}
    show(level);
  }

  return{update,setForceFull(value){forceFull=!!value;if(forceFull)show(0);},
    diagnostics:()=>({level:current,requestedLevel:requested,distance,forceFull,nearDetailPreserved:true,
      highTriangles,activeTriangles:current?entries[current-1].triangles:highTriangles,
      assets:entries.map(entry=>({url:entry.url,distance:entry.distance,loaded:!!entry.root,pending:!!entry.promise,error:entry.error,triangles:entry.triangles??null}))}),
    dispose(){disposed=true;entries.forEach(entry=>entry.root?.removeFromParent());fullDetail.visible=originalVisible;},
  };
}
