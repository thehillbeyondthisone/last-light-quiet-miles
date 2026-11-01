import test from 'node:test';
import assert from 'node:assert/strict';
import {installCameraPipelineCache} from '../src/z31/cameraPipelineCache.js';

test('mono, stereo and double-sided passes retain independent render objects',()=>{
  const entries=new Map(),objects={get(object,material,scene,camera,lights,context,clipping,pass){
    if(!entries.has(pass))entries.set(pass,{cameraLayout:camera.isArrayCamera?'stereo':'mono'});
    return entries.get(pass);
  }};
  const original=objects.get,renderer={backend:{isWebGLBackend:true},_objects:objects};
  const cache=installCameraPipelineCache(renderer),mono={},stereo={isArrayCamera:true,cameras:[{},{}]};
  const get=(camera,pass)=>objects.get({}, {}, {}, camera, {}, {}, null,pass);
  const mirror=get(mono),eyes=get(stereo),back=get(stereo,'backSide');
  for(let i=0;i<30;i++){
    assert.equal(get(mono),mirror);assert.equal(get(stereo),eyes);assert.equal(get(stereo,'backSide'),back);
  }
  assert.notEqual(mirror,eyes);assert.notEqual(back,eyes);
  assert.equal(entries.size,3);
  assert.equal(installCameraPipelineCache(renderer),cache);
  cache.dispose();assert.equal(objects.get,original);
});

test('recursive material invalidation does not keep nesting pass namespaces',()=>{
  const passes=[],objects={get(object,material,scene,camera,lights,context,clipping,pass){
    passes.push(pass);if(passes.length===1)return this.get(object,material,scene,camera,lights,context,clipping,pass);
    return pass;
  }};
  installCameraPipelineCache({backend:{isWebGLBackend:true},_objects:objects});
  objects.get({}, {}, {}, {isArrayCamera:true,cameras:[{},{}]}, {}, {}, null,'backSide');
  assert.equal(passes.length,2);assert.equal(passes[0],passes[1]);
});

test('unsupported renderer cache implementations are left alone',()=>{
  const renderer={backend:{isWebGLBackend:false}};
  assert.equal(installCameraPipelineCache(renderer).diagnostics().enabled,false);
  assert.deepEqual(Object.keys(renderer),['backend']);
});
