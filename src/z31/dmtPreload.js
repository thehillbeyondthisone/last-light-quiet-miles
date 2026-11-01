// Prepare optional vision materials in their real render attachments before the
// drive becomes interactive. Compilation does not render or advance the journey.
export function createDmtPreload(){
  let promise=null,status='idle',phase='idle',milliseconds=0,compiled=0;
  function prepare({renderer,scene,camera,roots=[],targets=[null],prepareBeauty=null,prepareTextures=null}){
    if(promise)return promise;
    promise=(async()=>{
      const start=performance.now(),target=renderer.getRenderTarget(),mrt=renderer.getMRT(),xrEnabled=renderer.xr.enabled;
      const objects=[],variants=new Set(),saved=new Map();
      // City kits repeat the same materials across thousands of meshes. Three
      // yields for every compiled object, even when its program is shared.
      // Keep the geometry features that affect a program, then prepare one
      // original render object for each variant against the real scene lights.
      for(const root of new Set(roots.filter(Boolean)))root.traverse(object=>{
        if(!object.material||!object.geometry)return;
        const materials=Array.isArray(object.material)?object.material:[object.material];
        const attributes=Object.entries(object.geometry.attributes).map(([name,a])=>`${name}:${a.itemSize}:${a.normalized}:${a.isInstancedBufferAttribute?1:0}`).sort();
        const key=[materials.map(m=>m.uuid).join(','),object.type,!!object.instanceColor,!!object.skeleton,
          attributes.join(','),Object.keys(object.geometry.morphAttributes).sort().join(',')].join('|');
        if(!variants.has(key)){variants.add(key);objects.push(object);}
      });
      status='preparing';renderer.xr.enabled=false;
      try{
        phase='textures';await prepareTextures?.();
        // Optional pools have zero instances and can be hidden at boot. Include
        // their materials and offscreen city faces, without filling the pools.
        for(const object of objects){
          saved.set(object,{visible:object.visible,frustumCulled:object.frustumCulled});
          object.visible=true;object.frustumCulled=false;
        }
        scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
        renderer.setMRT(null);
        for(const attachment of new Set(targets)){
          renderer.setRenderTarget(attachment);
          for(const object of objects){phase=object.name||object.type;await renderer.compileAsync(object,camera,scene);compiled++;}
        }
        if(prepareBeauty)for(const object of objects){phase=`beauty / ${object.name||object.type}`;await prepareBeauty(object);compiled++;}
        phase='complete';
        status='ready';
      }catch(error){status='failed';throw error;}
      finally{
        for(const [object,state] of saved){object.visible=state.visible;object.frustumCulled=state.frustumCulled;}
        renderer.setMRT(mrt);renderer.setRenderTarget(target);renderer.xr.enabled=xrEnabled;
        milliseconds=performance.now()-start;
      }
    })();
    return promise;
  }
  return {prepare,diagnostics:()=>({status,phase,milliseconds,compiled,changesJourney:false,extraRenderTargets:0})};
}
