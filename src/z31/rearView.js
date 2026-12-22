import * as THREE from 'three/webgpu';
import {performanceProfile} from '../platform/performanceProfile.js';
// Live rear-view mirror: a small rear camera rendered into a low-resolution target every few
// frames (every 6th in XR), off in Reduced effects. The cockpit mirror shows it mirrored.
export function createRearView({renderer,scene,cockpit,width=performanceProfile.rearViewWidth,height=performanceProfile.rearViewHeight}){
  const target=new THREE.RenderTarget(width,height,{type:THREE.HalfFloatType,depthBuffer:true});
  const camera=new THREE.PerspectiveCamera(24,width/height,.6,160);camera.name='Rear-view camera';
  // Behind the seats at mirror height, looking back along +Z (out of the open rear of the cabin).
  camera.position.copy(cockpit.rearViewPosition||new THREE.Vector3(0,1.28,1.05));camera.rotation.set(-.035,Math.PI,0);cockpit.car.add(camera);
  // Render-target textures use top-left sampling in the node renderer. Correct
  // the plane's vertical UV direction independently of its left/right reflection.
  const geometry=cockpit.mirrorFace.geometry;
  if(!geometry.userData.rearViewUpright){
    const uv=geometry.attributes.uv;for(let i=0;i<uv.count;i++)uv.setY(i,1-uv.getY(i));
    uv.needsUpdate=true;geometry.userData.rearViewUpright=true;
  }
  cockpit.setMirrorTexture(target.texture);
  let frame=0,low=false,renders=0;
  function update(){
    if(frame++%(renderer.xr.isPresenting?performanceProfile.xrRearViewFrameSkip:3)||low)return;
    camera.updateMatrixWorld(true);
    const mirror=cockpit.mirrorFace,wasVisible=mirror.visible,prevTarget=renderer.getRenderTarget(),prevMRT=renderer.getMRT?.()??null,wasXR=renderer.xr.enabled,prevAutoClear=renderer.autoClear;
    mirror.visible=false;
    try{renderer.xr.enabled=false;renderer.setMRT?.(null);renderer.setRenderTarget(target);renderer.autoClear=true;renderer.render(scene,camera);renders++;}
    finally{renderer.setMRT?.(prevMRT);renderer.setRenderTarget(prevTarget);renderer.autoClear=prevAutoClear;renderer.xr.enabled=wasXR;mirror.visible=wasVisible;}
  }
  return{update,camera,target,setQuality(value){low=value;},diagnostics:()=>({renders,resolution:[width,height],frameSkip:renderer.xr.isPresenting?performanceProfile.xrRearViewFrameSkip:3,active:!low})};
}
