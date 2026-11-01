import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,InstancedMesh,BoxGeometry,MeshBasicNodeMaterial} from 'three/webgpu';
import {createDmtPreload} from '../src/z31/dmtPreload.js';
import {createDmtJourney} from '../src/z31/dmtJourney.js';

function harness(){
  const root=new Group(),mesh=new InstancedMesh(new BoxGeometry(),new MeshBasicNodeMaterial(),4);
  root.add(mesh);root.visible=false;mesh.visible=false;mesh.count=0;
  const originalTarget={},originalMRT={},reflection={},calls=[];
  let target=originalTarget,mrt=originalMRT;
  const renderer={xr:{enabled:true},getRenderTarget:()=>target,setRenderTarget:v=>target=v,
    getMRT:()=>mrt,setMRT:v=>mrt=v,
    async compileAsync(object,camera,scene){calls.push({object,camera,scene,target,mrt});
      assert.equal(root.visible,false);assert.equal(mesh.visible,true);assert.equal(mesh.frustumCulled,false);assert.equal(mesh.count,0);
    }};
  return {root,mesh,renderer,reflection,calls,originalTarget,originalMRT};
}

test('vision preparation waits for assets, compiles each attachment once and preserves the idle experience',async()=>{
  const h=harness(),journey=createDmtJourney(),before=journey.diagnostics(),preload=createDmtPreload();
  let resolveAssets,beautyCalls=0;
  const textures=new Promise(resolve=>resolveAssets=resolve);
  const request=preload.prepare({renderer:h.renderer,scene:new Group(),camera:new Group(),roots:[h.root,h.root,null],
    targets:[null,h.reflection,h.reflection],prepareTextures:()=>textures,prepareBeauty:async object=>{assert.equal(object,h.mesh);beautyCalls++;}});
  assert.equal(preload.prepare({}),request);assert.equal(h.calls.length,0,'shader work must wait for texture decode');
  resolveAssets();await request;
  assert.equal(h.calls.length,2);assert.equal(beautyCalls,1);assert.deepEqual(journey.diagnostics(),before);
  assert.equal(h.root.visible,false);assert.equal(h.mesh.visible,false);assert.equal(h.mesh.frustumCulled,true);assert.equal(h.mesh.count,0);
  assert.equal(h.renderer.getRenderTarget(),h.originalTarget);assert.equal(h.renderer.getMRT(),h.originalMRT);assert.equal(h.renderer.xr.enabled,true);
  assert.equal(preload.diagnostics().status,'ready');assert.equal(preload.diagnostics().compiled,3);
  h.mesh.geometry.dispose();h.mesh.material.dispose();h.mesh.dispose();
});

test('repeated city meshes share preparation while distinct geometry attributes retain their variant',async()=>{
  const h=harness(),preload=createDmtPreload();
  for(let i=0;i<100;i++)h.root.add(new InstancedMesh(h.mesh.geometry,h.mesh.material,4));
  const other=new InstancedMesh(h.mesh.geometry.clone(),h.mesh.material,4);
  other.geometry.deleteAttribute('uv');h.root.add(other);
  await preload.prepare({renderer:h.renderer,scene:new Group(),camera:new Group(),roots:[h.root]});
  assert.equal(h.calls.length,2,'preparation scales with program variants, not the number of city meshes');
  h.root.traverse(o=>{if(o.isInstancedMesh)o.dispose();});other.geometry.dispose();h.mesh.geometry.dispose();h.mesh.material.dispose();
});

test('failed vision preparation restores hidden objects and renderer attachments',async()=>{
  const h=harness(),preload=createDmtPreload();h.renderer.compileAsync=async()=>{throw new Error('GPU compile failed');};
  await assert.rejects(preload.prepare({renderer:h.renderer,scene:new Group(),camera:new Group(),roots:[h.root]}),/GPU compile failed/);
  assert.equal(h.root.visible,false);assert.equal(h.mesh.visible,false);assert.equal(h.mesh.frustumCulled,true);
  assert.equal(h.renderer.getRenderTarget(),h.originalTarget);assert.equal(h.renderer.getMRT(),h.originalMRT);assert.equal(h.renderer.xr.enabled,true);
  assert.equal(preload.diagnostics().status,'failed');
  h.mesh.geometry.dispose();h.mesh.material.dispose();h.mesh.dispose();
});
