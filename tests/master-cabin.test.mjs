import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {splitMasterDoorSkins,createMasterMotion,createMasterControlMotion,finishMasterMaterials,shareMasterTextures,scaleMasterTextures,batchMasterStatics,createMasterHeightProxies,MASTER_CONTROL_LABELS,openMasterGlovebox,createMasterDisplayFaceGeometry,applyMasterSeatCreases,isMasterSeatLeather,SEAT_CREASE_DEPTH,SEAT_CREASE_SLOPE_RANGE} from '../src/z31/masterCabin.js';

test('texture clones of one image with the same sampling state collapse to one texture; different transforms stay apart',()=>{
  const base=new THREE.Texture({width:1024,height:1024});base.channel=1;
  const a=new THREE.MeshStandardMaterial({map:base.clone(),aoMap:base.clone()}),b=new THREE.MeshStandardMaterial({map:base.clone()});
  const tiled=base.clone();tiled.channel=0;tiled.repeat.set(25,25);const c=new THREE.MeshStandardMaterial({normalMap:tiled});
  const model=new THREE.Group();for(const m of [a,b,c])model.add(new THREE.Mesh(new THREE.BoxGeometry(),m));
  assert.deepEqual(shareMasterTextures(model),{slots:4,textures:2});
  assert.equal(a.map,b.map);assert.equal(a.map,a.aoMap);assert.notEqual(c.normalMap,a.map);assert.equal(c.normalMap.repeat.x,25);
});

test('baked cabin textures are resized once per shared image for a reduced profile and left alone at full scale',async()=>{
  // GLTFLoader clones a texture per KHR_texture_transform; the clones share one Source.
  const atlas=new THREE.Texture({width:1024,height:1024}),atlasClone=atlas.clone(),orm=new THREE.Texture({width:1024,height:1024}),small=new THREE.Texture({width:64,height:64});
  const material=new THREE.MeshStandardMaterial({map:atlas,aoMap:orm,roughnessMap:orm,normalMap:small});
  const other=new THREE.MeshStandardMaterial({map:atlasClone});
  const model=new THREE.Group();model.add(new THREE.Mesh(new THREE.BoxGeometry(),material),new THREE.Mesh(new THREE.BoxGeometry(),other));
  assert.deepEqual(await scaleMasterTextures(model,1),{scaled:0,scale:1});
  const calls=[];const previous=globalThis.createImageBitmap;
  globalThis.createImageBitmap=async(source,options)=>{calls.push(options);return{width:options.resizeWidth,height:options.resizeHeight};};
  try{
    const result=await scaleMasterTextures(model,.5);
    assert.equal(result.images,2);assert.equal(calls.length,2);
    assert.equal(material.map.image.width,512);assert.equal(other.map.image.width,512);assert.equal(material.aoMap.image.height,512);
    assert.equal(material.normalMap.image.width,64);
  }finally{globalThis.createImageBitmap=previous;}
});

test('seat creases convert only seats-zone seat leather, keep clearcoat and chain on the grain normal',()=>{
  const leather=()=>{const m=new THREE.MeshPhysicalMaterial({name:'Z31 seat leather · seats',clearcoat:.1,clearcoatRoughness:.35,normalMap:new THREE.Texture()});m.userData={z31_baked_from:'Z31 seat leather',z31_zone:'seats'};return m;};
  const seat=leather(),door=leather();door.name='Z31 seat leather · doors';door.userData.z31_zone='doors';
  const thread=new THREE.MeshStandardMaterial({name:'Z31 seat stitching thread · seats'});thread.userData={z31_baked_from:'Z31 seat stitching thread',z31_zone:'seats'};
  const model=new THREE.Group(),a=new THREE.Mesh(new THREE.BoxGeometry(),seat),b=new THREE.Mesh(new THREE.BoxGeometry(),[thread,seat]),c=new THREE.Mesh(new THREE.BoxGeometry(),door);
  model.add(a,b,c);
  assert.deepEqual((({materials,meshes})=>({materials,meshes}))(applyMasterSeatCreases(model,null)),{materials:0,meshes:0});
  assert.equal(a.material,seat,'no map: seats keep their glTF material');
  const map=new THREE.Texture({width:512,height:512}),result=applyMasterSeatCreases(model,map);
  assert.equal(result.materials,1);assert.equal(result.meshes,2);assert.equal(result.amount.value,SEAT_CREASE_DEPTH);
  assert.ok(a.material.isMeshPhysicalNodeMaterial&&a.material.clearcoat===.1&&a.material.normalNode);
  assert.equal(b.material[1],a.material);assert.equal(b.material[0],thread);assert.equal(c.material,door);
  assert.equal(a.material.normalMap,seat.normalMap,'the grain normal map stays the base of the crease normal');
  assert.equal(a.material.userData.seatCrease,true);assert.equal(seat.userData.seatCrease,undefined);
  assert.equal(a.material.clone().userData.seatCrease,true,'clones (cabin breathing, glow) keep the flag');
  assert.ok(isMasterSeatLeather(seat)&&!isMasterSeatLeather(door)&&!isMasterSeatLeather(thread));
});

test('the seat crease slope range matches the bake script',async()=>{
  const {readFile}=await import('node:fs/promises');
  const script=await readFile(new URL('../authoring/bake_z31_zone.py',import.meta.url),'utf8');
  assert.equal(Number(/^CREASE_SLOPE_RANGE = ([\d.]+)/m.exec(script)[1]),SEAT_CREASE_SLOPE_RANGE);
});

test('door extraction preserves body triangles and their original material groups',()=>{
  const model=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(1.7,.6,1.22),Array.from({length:6},()=>new THREE.MeshStandardMaterial()));
  body.name='BODY_shell';body.position.set(0,.5,1.2);model.add(body);
  const count=body.geometry.index.count;
  const doors=splitMasterDoorSkins(body,model);
  assert.equal(doors.length,2);
  assert.equal(body.geometry.attributes.position.count+doors.reduce((sum,door)=>sum+door.geometry.attributes.position.count,0),count);
  assert.deepEqual(doors.map(door=>door.geometry.groups[0].materialIndex),[1,0]);
  assert.ok(doors.every(door=>door.geometry.attributes.uv.count===door.geometry.attributes.position.count));
});

test('multi-primitive glTF body nodes retain one door skin root per side',()=>{
  const model=new THREE.Group(),body=new THREE.Group();body.name='BODY_shell';model.add(body);
  for(const y of [.4,.7]){const mesh=new THREE.Mesh(new THREE.BoxGeometry(1.7,.15,1.22),new THREE.MeshStandardMaterial());mesh.position.set(0,y,1.2);body.add(mesh);}
  const doors=splitMasterDoorSkins(body,model);
  assert.equal(doors.length,2);
  assert.ok(doors.every(door=>door.children.length===2));
  assert.deepEqual(doors.map(door=>door.name),['MASTER_door_skin_L','MASTER_door_skin_R']);
});

test('master door, windows and T-tops move together and restore their closed pose',()=>{
  const model=new THREE.Group(),targets=[],hitMaterial=new THREE.MeshBasicMaterial();
  const pane=new THREE.Mesh(new THREE.PlaneGeometry(.5,.3),hitMaterial);pane.name='ROOF_door_left_glass';pane.position.set(-.8,1,1.3);model.add(pane);
  const card=new THREE.Mesh(new THREE.BoxGeometry(.02,.4,1),hitMaterial);card.name='DOOR_driver_panel';card.position.set(-.79,.6,1.2);model.add(card);
  const top=new THREE.Mesh(new THREE.PlaneGeometry(.4,.5),hitMaterial);top.name='ROOF_ttop_left_glass';model.add(top);
  model.updateMatrixWorld(true);const rest=card.getWorldPosition(new THREE.Vector3());
  const motion=createMasterMotion(model,targets,hitMaterial);
  motion.update({doorL:true,windowDriver:true,ttopL:false,ttopR:true},1);
  assert.equal(motion.diagnostics().doors.doorL,-.95);
  assert.ok(Math.abs(motion.diagnostics().windows.windowDriver-.36)<1e-6);
  assert.equal(top.parent.visible,false);
  assert.equal(targets.find(target=>target.userData.action==='ttopL').parent,model);
  assert.ok(card.getWorldPosition(new THREE.Vector3()).distanceTo(rest)>.1);
  motion.update({doorL:false,windowDriver:false,ttopL:true,ttopR:true},1);
  assert.ok(card.getWorldPosition(new THREE.Vector3()).distanceTo(rest)<1e-6);
  assert.equal(top.parent.visible,true);
  assert.equal(targets.find(target=>target.userData.action==='ttopL').userData.label,MASTER_CONTROL_LABELS.ttopL);
});

test('low beams deploy and light the pods, and a visor swings downward',()=>{
  const model=new THREE.Group(),lamp=new THREE.Group();lamp.name='EXT_headlamp_pivot_L';model.add(lamp);
  const lens=new THREE.Mesh(new THREE.PlaneGeometry(.1,.05),new THREE.MeshStandardMaterial());lens.name='EXT_headlamp_lens_L';lamp.add(lens);
  const visor=new THREE.Mesh(new THREE.BoxGeometry(.3,.02,.12),new THREE.MeshStandardMaterial());visor.name='SHELL_visor_left';visor.position.set(-.3,1.18,1.4);model.add(visor);
  const motion=createMasterMotion(model,[],new THREE.MeshBasicMaterial());
  motion.update({lights:1,visorL:true},1);
  assert.equal(motion.diagnostics().headlampAngle,.45);
  assert.equal(lens.material.emissiveIntensity,1);
  assert.equal(visor.parent.rotation.x,1.2);
  motion.update({lights:0,visorL:false},1);
  assert.equal(motion.diagnostics().headlampAngle,0);
  assert.equal(lens.material.emissiveIntensity,0);
  assert.equal(visor.parent.rotation.x,0);
});

test('static material batches retain interactive parents and independent moving roots',()=>{
  const model=new THREE.Group(),wheel=new THREE.Group(),material=new THREE.MeshStandardMaterial();model.add(wheel);
  const make=parent=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(.1,.1,.1),material);parent.add(mesh);return mesh;};
  make(model);make(model);make(wheel);make(wheel);
  const button=make(wheel);button.userData.masterInteractive=true;
  const result=batchMasterStatics(model,[wheel],[button]);
  assert.equal(result.removedMeshes,4);
  assert.equal(result.staticBatches,2);
  assert.equal(button.parent,wheel);
  assert.equal(wheel.children.length,2);
  assert.equal(model.children.length,2);
});

test('glovebox opening removes only its front hatch and retains a dark enclosed back',()=>{
  const model=new THREE.Group(),material=new THREE.MeshStandardMaterial();
  const body=new THREE.Mesh(new THREE.BoxGeometry(.348,.132,.04),material);body.name='DASH_body';body.position.set(.52,.622,1);model.add(body);
  const latch=new THREE.Mesh(new THREE.BoxGeometry(.05,.024,.01),material);latch.position.set(.52,.667,1.025);model.add(latch);
  const removed=openMasterGlovebox(model,latch,material);
  assert.equal(removed,2);
  assert.equal(body.geometry.attributes.position.count,30);
  assert.ok(model.getObjectByName('Master glovebox dark inner cavity'));
  assert.equal(Array.from({length:body.geometry.attributes.normal.count},(_,i)=>body.geometry.attributes.normal.getZ(i)).filter(z=>z<-.9).length,6);
});

test('live display faces follow the tilted authored front face and stand clear of its thickness',()=>{
  const model=new THREE.Group(),panel=new THREE.Mesh(new THREE.BoxGeometry(.062,.022,.012),new THREE.MeshStandardMaterial());
  panel.position.set(.1,.7,1);panel.rotation.x=-.22;model.add(panel);model.updateMatrixWorld(true);
  const face=createMasterDisplayFaceGeometry(panel,model),positions=face.attributes.position,uv=face.attributes.uv;
  const normal=new THREE.Vector3(0,0,1).applyQuaternion(panel.quaternion),surface=panel.position.clone().addScaledVector(normal,.006);
  for(let i=0;i<positions.count;i++){
    const point=new THREE.Vector3().fromBufferAttribute(positions,i);
    assert.ok(Math.abs(point.sub(surface).dot(normal)-.0012)<1e-6);
    assert.ok(uv.getX(i)>=0&&uv.getX(i)<=1&&uv.getY(i)>=0&&uv.getY(i)<=1);
  }
});

test('exported texture maps and authored UV channels survive material finishing',()=>{
  const model=new THREE.Group(),geometry=new THREE.BoxGeometry(.1,.1,.1);
  geometry.setAttribute('uv1',geometry.attributes.uv.clone());
  const uv=Array.from(geometry.attributes.uv.array),uv1=Array.from(geometry.attributes.uv1.array);
  const material=new THREE.MeshStandardMaterial({map:new THREE.Texture(),normalMap:new THREE.Texture(),aoMap:new THREE.Texture()});
  material.name='Z31 padded vinyl';material.aoMap.channel=1;
  const mesh=new THREE.Mesh(geometry,material);model.add(mesh);
  const finish=finishMasterMaterials(model);
  assert.equal(mesh.material,material);assert.equal(mesh.geometry,geometry);
  assert.equal(mesh.material.aoMap.channel,1);assert.equal(finish.mappedMeshes,0);
  assert.deepEqual(Array.from(mesh.geometry.attributes.uv.array),uv);
  assert.deepEqual(Array.from(mesh.geometry.attributes.uv1.array),uv1);
  const glass=new THREE.Mesh(geometry,material.clone());glass.name='ROOF_windscreen_glass';model.add(glass);
  const original=glass.material;
  finishMasterMaterials(model);
  assert.equal(glass.material,original,'Authored glass smears/normals are preserved too');
  assert.equal(glass.userData.collisionHeightIgnore,true);
});

test('procedural preview grain uses a free channel without overwriting unwrap or bake UVs',()=>{
  const model=new THREE.Group(),material=new THREE.MeshStandardMaterial();material.name='Z31 padded vinyl';
  const geometry=new THREE.BoxGeometry(.1,.1,.1);geometry.setAttribute('uv1',geometry.attributes.uv.clone());
  const uv=Array.from(geometry.attributes.uv.array),uv1=Array.from(geometry.attributes.uv1.array);
  const mesh=new THREE.Mesh(geometry,material);model.add(mesh);
  assert.equal(finishMasterMaterials(model).mappedMeshes,1);
  assert.deepEqual(Array.from(mesh.geometry.attributes.uv.array),uv);
  assert.deepEqual(Array.from(mesh.geometry.attributes.uv1.array),uv1);
  assert.equal(mesh.material.normalMap.channel,2);assert.ok(mesh.geometry.attributes.uv2);
  assert.notDeepEqual(Array.from(mesh.geometry.attributes.uv2.array),uv);
});

test('material batches preserve bake UVs, tangents and colours and separate incompatible layouts',()=>{
  const model=new THREE.Group(),material=new THREE.MeshStandardMaterial();
  const make=extra=>{
    const geometry=new THREE.BoxGeometry(.1,.1,.1);
    if(extra){
      geometry.setAttribute('uv1',geometry.attributes.uv.clone());geometry.computeTangents();
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(.4),3));
    }
    const mesh=new THREE.Mesh(geometry,material);model.add(mesh);return mesh;
  };
  const source=make(true),flat=make(true);make(false);
  flat.geometry=flat.geometry.toNonIndexed();
  const expected=source.geometry.toNonIndexed();
  const result=batchMasterStatics(model,[],[]);
  assert.equal(result.staticBatches,2);assert.equal(result.removedMeshes,3);
  const baked=model.children.find(mesh=>mesh.geometry.attributes.uv1);
  assert.ok(baked.geometry.index,'shared vertices survive a batch with an unindexed part');
  assert.equal(baked.geometry.attributes.position.count,source.geometry.attributes.position.count+flat.geometry.attributes.position.count);
  const expanded=baked.geometry.toNonIndexed();
  for(const [name,attribute] of Object.entries(expected.attributes)){
    assert.deepEqual(Array.from(expanded.attributes[name].array),[...attribute.array,...attribute.array],name);
  }
  assert.equal(baked.geometry.attributes.tangent.itemSize,4);
  assert.ok(model.children.some(mesh=>!mesh.geometry.attributes.uv1));
});

test('indexed parts without authored normals keep the original flat shading when batched',()=>{
  const model=new THREE.Group(),geometry=new THREE.BufferGeometry();
  const vertices=[1,1,1, -1,-1,1, -1,1,-1, 1,-1,-1];
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex([0,1,2, 0,3,1, 0,2,3, 1,3,2]);
  const expected=geometry.toNonIndexed();expected.computeVertexNormals();
  model.add(new THREE.Mesh(geometry,new THREE.MeshStandardMaterial()));
  batchMasterStatics(model,[],[]);
  const result=model.children[0].geometry;
  assert.deepEqual(result.attributes.normal.array,expected.attributes.normal.array);
});

test('authored handle hinges remain on the moving door and return to their rest transforms',()=>{
  const model=new THREE.Group(),hinge=new THREE.Group();hinge.name='CONTROL_driver_door_handle';
  hinge.position.set(-.7,.7,1);hinge.userData.masterControlMotion={state:'doorL',axis:[0,0,1],kind:'boolean',minAngle:0,maxAngle:-.22};model.add(hinge);
  const handle=new THREE.Mesh(new THREE.BoxGeometry(.02,.02,.07),new THREE.MeshStandardMaterial());handle.name='DOOR_driver_handle_lever';hinge.add(handle);
  model.updateMatrixWorld(true);const rest=handle.matrixWorld.clone();
  const doors=createMasterMotion(model,[],new THREE.MeshBasicMaterial()),controls=createMasterControlMotion(model);
  assert.equal(handle.parent,hinge);assert.equal(hinge.parent.name,'Master left door hinge');
  batchMasterStatics(model,[...doors.roots,...controls.roots],[handle]);
  doors.update({doorL:true},1);controls.update({doorL:true},1);model.updateMatrixWorld(true);
  assert.notDeepEqual(handle.matrixWorld.elements,rest.elements);
  assert.ok(Math.abs(hinge.rotation.y+.22)<1e-6,'Blender Z hinge becomes glTF Y');
  doors.update({doorL:false},1);controls.update({doorL:false},1);model.updateMatrixWorld(true);
  handle.matrixWorld.elements.forEach((value,index)=>assert.ok(Math.abs(value-rest.elements[index])<1e-6));
});

test('rain height proxies follow moving roots, hide with their T-top and replace the detailed meshes in that pass',()=>{
  const model=new THREE.Group(),solid=new THREE.MeshStandardMaterial(),make=(parent,name)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(.1,.1,.1),solid);mesh.name=name;parent.add(mesh);return mesh;};
  model.position.set(0,0,-1.24);
  const door=new THREE.Group(),top=new THREE.Group();door.position.set(-.8,.7,.6);model.add(door,top);
  const body=make(model,'body'),panel=make(door,'panel'),roof=make(top,'footprint'),key=make(body,'key');
  roof.material=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false});key.position.set(.3,0,0);panel.position.z=.4;
  const glass=make(model,'glass');glass.material=new THREE.MeshBasicMaterial({transparent:true});
  const parked=make(model,'parked');parked.visible=false;
  const result=createMasterHeightProxies(model,[door,top]);
  assert.deepEqual([result.proxies,result.sources,result.triangles],[3,4,48]);
  for(const mesh of [body,panel,roof,key])assert.equal(mesh.userData.collisionHeightIgnore,true,mesh.name);
  for(const object of [model,door,top,glass,parked])assert.ok(!object.userData.collisionHeightIgnore,object.name);
  const proxy=root=>root.children.find(child=>/height proxy/.test(child.name)),main=new THREE.PerspectiveCamera();
  for(const root of [model,door,top])assert.equal(proxy(root).layers.test(main.layers),false,'never drawn by an ordinary camera');
  const box=object=>new THREE.Box3().setFromObject(object,true);
  door.rotation.y=-.95;model.updateMatrixWorld(true);
  assert.ok(box(proxy(door)).min.distanceTo(box(panel).min)<1e-6);assert.ok(box(proxy(door)).max.distanceTo(box(panel).max)<1e-6);
  top.visible=false;let drawn=0;model.traverseVisible(object=>{if(/height proxy/.test(object.name))drawn++;});assert.equal(drawn,2);
});

test('a mirrored part keeps its upward faces in the rain height proxy',()=>{
  const model=new THREE.Group(),mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial());
  mesh.scale.x=-1;model.add(mesh);createMasterHeightProxies(model,[]);
  const geometry=model.children.find(child=>/height proxy/.test(child.name)).geometry.toNonIndexed();geometry.computeVertexNormals();
  for(let i=0;i<geometry.attributes.normal.count;i++)assert.ok(geometry.attributes.normal.getY(i)>.99);
});
