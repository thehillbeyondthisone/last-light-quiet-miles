// Three r185 keys render objects by material/attachments/lights, excluding the
// camera layout. A mono mirror and stereo beauty target can share attachments,
// causing each to dispose/relink the other's shaders every time they alternate.
// Keep those layouts in distinct pass caches. No shader or image changes.
export function installCameraPipelineCache(renderer){
  if(renderer.__z31CameraPipelineCache)return renderer.__z31CameraPipelineCache;
  const objects=renderer._objects;
  if(!renderer.backend?.isWebGLBackend||typeof objects?.get!=='function'){
    return {diagnostics:()=>({enabled:false,reason:'WebGL render-object cache unavailable'})};
  }
  const original=objects.get,prefix='z31-camera-cache/',layouts=new Set();
  function get(object,material,scene,camera,lightsNode,context,clipping,passId){
    const layout=camera?.isArrayCamera?`stereo-${camera.cameras.length}-${camera.isMultiViewCamera?'multiview':'dual'}`:
      camera?.isOrthographicCamera?'orthographic':'perspective';
    let base=String(passId??'default');
    // get() can recurse after a material change; preserve the original pass ID.
    if(base.startsWith(prefix))base=base.slice(base.indexOf('/',prefix.length)+1);
    layouts.add(layout);
    return original.call(this,object,material,scene,camera,lightsNode,context,clipping,`${prefix}${layout}/${base}`);
  }
  objects.get=get;
  const api={diagnostics:()=>({enabled:true,layouts:[...layouts],separateMonoStereo:true}),
    dispose(){if(objects.get===get)objects.get=original;delete renderer.__z31CameraPipelineCache;}};
  renderer.__z31CameraPipelineCache=api;
  return api;
}
