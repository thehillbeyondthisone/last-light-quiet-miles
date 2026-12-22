// Glovebox kit: the drop-down door with a tray molded into its inner face, and the things kept
// in it. All geometry is Blender-authored (authoring/author_glovebox_kit.py); printed faces are
// canvases drawn here. Click the latch to open, click an item to take it, click it again to use
// it, Q returns it to its remembered home. Existing door pockets and the console
// armrest can hold the same props; no additional visible compartment is built.
import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import data from './authored/gloveboxGeometry.json';
import {canvasTexture,glowTexture} from './visuals.js';
import {createMirrorPendulum} from './cabinMechanics.js';
import {loadSmokingPipe,disposeSmokingPipe,PIPE_MODELS} from './pipeAsset.js';
import {createCabinStorage,STORAGE_SPOTS,CABIN_ITEMS} from './cabinStorage.js';
import {createKeepsakeInventory} from './keepsakeInventory.js';
import {MUSHROOMS,loadMushroom} from './mushroomAssets.js';

const ITEMS=CABIN_ITEMS;
const ANSWERS=['Keep driving.','Ask the radio.','Signs point to the coast.','Not on this road.','Take the long way.','Outlook: neon.',
  'Pull over and ask again.','Yes — after midnight.','The tape knows.',"Don't count on it.",'Turn left. Trust me.','Fog. Try again.',
  'Definitely not the highway.','It is written on the overpass.','Mirror says yes.','Reply hazy, wipers on.','Ask at the next light.','All green from here.'];
const PAPER='#ece4cf',INK='#2a2622',RED='#b3261e';
const HAND_FONT='"Segoe Print","Bradley Hand","Comic Sans MS",cursive';
const e=(x,y,z)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
// Camera-space poses (camera looks down -Z). Printed faces turn toward the viewer.
const POSE={
  map:{p:new THREE.Vector3(.075,-.105,-.34),q:e(Math.PI/2-.3,0,-.08)},
  mapOpen:{p:new THREE.Vector3(-.19,-.035,-.36),q:e(Math.PI/2-.12,0,0)},
  manual:{p:new THREE.Vector3(.03,-.10,-.30),q:e(Math.PI/2-.3,0,-.06)},
  manualOpen:{p:new THREE.Vector3(0,-.04,-.255),q:e(Math.PI/2-.18,0,0)},
  eightball:{p:new THREE.Vector3(.07,-.075,-.25),q:e(-.15,0,0)},
  lighter:{p:new THREE.Vector3(.075,-.105,-.25),q:e(-.1,-.3,0)},
  lighterLeft:{p:new THREE.Vector3(-.085,-.105,-.26),q:e(-.1,.35,0)},
  pipe:{p:new THREE.Vector3(.05,-.115,-.27),q:e(.55,-2.35,0)},  // bowl tipped so the ember shows
  freshener:{p:new THREE.Vector3(.06,.005,-.26),q:e(0,-.15,0)},
  wallet:{p:new THREE.Vector3(.025,-.06,-.35),q:e(Math.PI/2-.34,0,-.035)},
  receipt:{p:new THREE.Vector3(.035,-.06,-.27),q:e(Math.PI/2-.18,0,-.02)},
  postcard:{p:new THREE.Vector3(.03,-.055,-.27),q:e(Math.PI/2-.18,0,-.025)},
  glowingMushroom:{p:new THREE.Vector3(.07,-.095,-.27),q:e(.1,-.3,-.12)},
  flyAgaric:{p:new THREE.Vector3(.065,-.095,-.27),q:e(.1,.2,.08)},
};
// VR: poses in the controller's grip space (-Z forward along the hand, +Y up); printed faces
// turn back and up toward the eyes.
const GRIP={
  map:{p:new THREE.Vector3(-.048,.01,-.10),q:e(Math.PI/2-.55,0,0)},
  mapOpen:{p:new THREE.Vector3(-.19,.05,-.13),q:e(Math.PI/2-.65,0,0)},
  manual:{p:new THREE.Vector3(-.055,.01,-.10),q:e(Math.PI/2-.55,0,0)},
  manualOpen:{p:new THREE.Vector3(0,.04,-.12),q:e(Math.PI/2-.65,0,0)},
  eightball:{p:new THREE.Vector3(0,.012,-.07),q:e(-.35,0,0)},
  lighter:{p:new THREE.Vector3(0,-.02,-.035),q:e(-.25,0,0)},
  pipe:{p:new THREE.Vector3(0,-.012,-.045),q:e(.35,-Math.PI/2,0)},
  freshener:{p:new THREE.Vector3(0,.025,-.04),q:e(0,0,0)},
  wallet:{p:new THREE.Vector3(0,.015,-.12),q:e(Math.PI/2-.55,0,0)},
  receipt:{p:new THREE.Vector3(0,.018,-.085),q:e(Math.PI/2-.55,0,0)},
  postcard:{p:new THREE.Vector3(0,.018,-.085),q:e(Math.PI/2-.55,0,0)},
  glowingMushroom:{p:new THREE.Vector3(0,-.012,-.05),q:e(0,0,0)},
  flyAgaric:{p:new THREE.Vector3(0,-.012,-.05),q:e(0,0,0)},
};

export function createGloveboxKit({car,targets,hitMaterial,materials,anchors:anchorOverrides={}}){
  let camera=null,notify=()=>{},route=null,clearance=()=>1,onPipePuff=()=>{},mushroomExperience=null;
  const mushroomAssets=Object.fromEntries(Object.keys(MUSHROOMS).map(id=>[id,{status:'loading',error:null}]));
  const storage=createCabinStorage();let journeyContext=null,journeyKey='',nightPagesInserted=false;
  const keepsakes=createKeepsakeInventory({notify:text=>notify(text)});let keepsakeProps=null,keepsakesStatus='loading',keepsakesError=null,walletOpen=0,receiptFlip=0,postcardFlip=0;
  let pipeAsset='loading',pipeAssetError=null;
  let pipeModel='painted-1',pipeRequested=pipeModel,pipeRequest=0,pipeVisual=null,pipeCoal=null;
  // ---- printed faces ------------------------------------------------------------------------
  const mapPrint=canvasTexture(2048,1024),mapCover=canvasTexture(2048,1024),mapBase=document.createElement('canvas');mapBase.width=2048;mapBase.height=1024;
  const pages={cover:canvasTexture(512,776),pageL:canvasTexture(512,776),pageR:canvasTexture(512,776),leafF:canvasTexture(512,776),leafB:canvasTexture(512,776)};
  const card=canvasTexture(1024,560),die=canvasTexture(256,256),ballPrint=canvasTexture(128,128),label=canvasTexture(512,198);
  const paperMaterials=[];
  const paper=(texture,glow=.08)=>{const m=new THREE.MeshStandardMaterial({map:texture,emissiveMap:texture,emissive:0xffffff,emissiveIntensity:glow,roughness:.92});m.userData.glow=glow;paperMaterials.push(m);return m;};
  const std=(color,roughness,metalness=0,extra={})=>new THREE.MeshStandardMaterial({color,roughness,metalness,...extra});
  const dieMaterial=new THREE.MeshBasicMaterial({map:die.texture,transparent:true,opacity:0,depthWrite:false,toneMapped:false});
  const ember=std(0x2b1a10,.95,0,{emissive:0xff5a14,emissiveIntensity:0});
  const mats={...materials,tray:std(0x1d1f22,.95),manualCoverMat:std(0x16233d,.55),pageEdge:std(0xdcd6c6,.95),
    manualCover:paper(pages.cover.texture,.06),pageL:paper(pages.pageL.texture),pageR:paper(pages.pageR.texture),leafF:paper(pages.leafF.texture),leafB:paper(pages.leafB.texture),
    mapPrint:paper(mapPrint.texture),mapCover:paper(mapCover.texture,.06),
    cassetteShell:std(0x2f3a40,.35),cassetteLabel:paper(label.texture,.06),cassetteWindow:std(0x0b0d10,.1),reel:std(0xd8d8d2,.5),
    freshenerCard:paper(card.texture,.06),freshenerEdge:std(0xd9d2bd,.9),string:std(0xe8e4da,.9),
    ballBlack:std(0x060607,.12),ballLiquid:new THREE.MeshBasicMaterial({color:0x061440}),ballDie:dieMaterial,
    ballGlass:std(0x0c1a33,.05,0,{transparent:true,opacity:.32,depthWrite:false}),ballPrint:std(0xffffff,.3,0,{map:ballPrint.texture}),
    chrome:std(0xc7cacd,.28,1),steelDark:std(0x55585c,.5,.9),wick:std(0xd6c8a6,.95),
    briar:std(0x5c2611,.38),vulcanite:std(0x0b0b0c,.22),ember};
  for(const m of [pages.cover,pages.pageL,pages.pageR,pages.leafF,pages.leafB,mapPrint,mapCover,card,label])m.texture.anisotropy=8;

  // ---- authored nodes and meshes ----------------------------------------------------------------
  const nodes={car};
  for(const [name,n] of Object.entries(data.nodes)){const g=new THREE.Group();g.name='Glovebox · '+name;g.position.fromArray(n.position);g.quaternion.fromArray(n.quaternion);nodes[n.parent].add(g);nodes[name]=g;}
  const paperRest=new THREE.Quaternion().fromArray(data.nodes.map.quaternion);
  for(const [id,entry] of Object.entries(MUSHROOMS)){
    const group=new THREE.Group();group.name='Glovebox · '+entry.label;group.position.fromArray(entry.position);
    group.rotation.x=-Math.PI/2;group.userData.masterInteractive=true;nodes.gb_door.add(group);nodes[id]=group;
    data.bounds[id]={min:[-.03,0,-.03],max:[.03,.08,.03]};
  }
  for(const [name,position,bounds] of [
    ['wallet',[-.10,.103,.014],{min:[-.095,0,-.065],max:[.105,.029,.064]}],
    ['receipt',[-.126,.033,-.043],{min:[-.036,-.001,-.072],max:[.036,.003,.072]}],
    ['postcard',[-.106,.105,-.035],{min:[-.075,-.001,-.05],max:[.075,.003,.05]}],
  ]){const group=new THREE.Group();group.name='Glovebox · '+name;group.position.fromArray(position);group.quaternion.copy(paperRest);group.userData.masterInteractive=true;nodes.gb_door.add(group);nodes[name]=group;data.bounds[name]=bounds;}
  nodes.pipe_mouth=new THREE.Object3D();nodes.pipe_mouth.position.set(.14,.02,0);nodes.pipe.add(nodes.pipe_mouth);
  nodes.pipe_bowl=new THREE.Object3D();nodes.pipe_bowl.position.fromArray(data.anchors.pipe_smoke.position);nodes.pipe.add(nodes.pipe_bowl);
  const batches=new Map();
  for(const m of Object.values(data.meshes)){
    const g=new THREE.BufferGeometry();
    for(const [attribute,size] of [['position',3],['normal',3],['uv',2]])g.setAttribute(attribute,new THREE.Float32BufferAttribute(m[attribute],size));
    g.setIndex(m.index);const key=m.parent+'|'+m.material;if(!batches.has(key))batches.set(key,[]);batches.get(key).push(g);
  }
  // Static pieces merge by material within each pivot; pivots stay separate so they can move.
  for(const [key,list] of batches){
    const [parent,material]=key.split('|');if(!mats[material])throw new Error('Glovebox kit: unknown material '+material);
    const mesh=new THREE.Mesh(list.length>1?mergeGeometries(list,false):list[0],mats[material]);mesh.name=`Glovebox · ${parent} ${material}`;
    if(material==='ballGlass'||material==='ballDie')mesh.renderOrder=2;
    nodes[parent].add(mesh);if(list.length>1)list.forEach(g=>g.dispose());
  }
  async function setPipeModel(id){
    if(!PIPE_MODELS.some(p=>p.id===id))return false;
    const request=++pipeRequest;pipeRequested=id;pipeAsset='loading';pipeAssetError=null;
    try{
    const model=await loadSmokingPipe(id);
    if(request!==pipeRequest){disposeSmokingPipe(model);return false;}
    if(pipeVisual){nodes.pipe.remove(pipeVisual);disposeSmokingPipe(pipeVisual);}
    if(pipeCoal){nodes.pipe.remove(pipeCoal);pipeCoal.geometry.dispose();}
    pipeVisual=model;
    // Replace only the old pipe's visible meshes; its pivot and hit target stay intact.
    for(const mesh of [...nodes.pipe.children])if(mesh.isMesh&&mesh.material!==hitMaterial){nodes.pipe.remove(mesh);mesh.geometry.dispose();}
    nodes.pipe.add(model);nodes.pipe.updateWorldMatrix(true,true);
    // Use model-local bounds for controller proximity and the click volume.
    const modelBox=new THREE.Box3(new THREE.Vector3().fromArray(model.userData.pipeBounds.min),new THREE.Vector3().fromArray(model.userData.pipeBounds.max));
    data.bounds.pipe={min:modelBox.min.toArray(),max:modelBox.max.toArray()};
    const h=items.pipe.hits[0],extent=modelBox.getSize(new THREE.Vector3()).addScalar(.008);
    h.geometry.dispose();h.geometry=new THREE.BoxGeometry(extent.x,extent.y,extent.z);modelBox.getCenter(h.position);
    anchors.pipe_smoke.position=model.userData.pipeBowl;
    nodes.pipe_bowl.position.fromArray(model.userData.pipeBowl);
    nodes.pipe_mouth.position.fromArray(model.userData.pipeMouth);
    const coal=new THREE.Mesh(new THREE.SphereGeometry(.008,12,6),ember);
    coal.position.fromArray(anchors.pipe_smoke.position);coal.position.y-=.004;coal.scale.y=.25;nodes.pipe.add(coal);pipeCoal=coal;
    pipeModel=id;pipeAsset='ready';pipeLit=false;lighting=-1;lightContact=0;puff=0;exhaleAt=-1;
    return true;
    }catch(error){if(request===pipeRequest){pipeAsset='error';pipeAssetError=error.message;console.warn('Pipe could not load',error);}return false;}
  }
  const pipeReady=setPipeModel(pipeModel);
  const door=nodes.gb_door,anchors={...data.anchors,...anchorOverrides};
  const anchorPose=name=>({p:new THREE.Vector3().fromArray(anchors[name].position),q:new THREE.Quaternion().fromArray(anchors[name].quaternion)});

  // ---- hit volumes ----------------------------------------------------------------------------
  function hit(action,min,max,parent){
    const size=new THREE.Vector3().fromArray(max).sub(new THREE.Vector3().fromArray(min)).addScalar(.008);
    const m=new THREE.Mesh(new THREE.BoxGeometry(size.x,size.y,size.z),hitMaterial);
    m.position.fromArray(min).add(new THREE.Vector3().fromArray(max)).multiplyScalar(.5);m.userData.action=action;parent.add(m);targets.push(m);return m;
  }
  const latchHit=hit('glovebox',[-.09,.145,-.004],[.09,.20,.025],door);
  const trayHit=hit('gb.tray',[-.18,.0,-.021],[.18,.19,-.017],door);
  const MW=.095,MH=.19,FOLD=Math.PI-.03,W=.11,H=.165;
  const items={};
  for(const name of ITEMS){
    const group=nodes[name],b=data.bounds[name];group.userData.collisionHeightIgnore=true;
    const it=items[name]={name,group,rest:{p:group.position.clone(),q:group.quaternion.clone()},mode:'tray',parent:door,slide:0,slideV:0,hits:[hit('gb.'+name,b.min,b.max,group)],controls:[]};
    // Unfolded map and open manual get a second, larger hit volume.
    if(name==='map')it.hits.push(hit('gb.map',[0,-.004,-MH/2],[4*MW,.004,MH/2],group));
    if(name==='manual')it.hits.push(hit('gb.manual',[-W,-.005,-H/2],[W,.005,H/2],group));
  }
  const mushroomsReady=Promise.all(Object.keys(MUSHROOMS).map(async id=>{
    try{
      const model=await loadMushroom(id),it=items[id],bounds=model.userData.bounds;
      it.group.add(model);data.bounds[id]=bounds;
      const target=it.hits[0],size=new THREE.Vector3().fromArray(bounds.max).sub(new THREE.Vector3().fromArray(bounds.min)).addScalar(.012);
      target.geometry.dispose();target.geometry=new THREE.BoxGeometry(size.x,size.y,size.z);
      target.position.fromArray(bounds.min).add(new THREE.Vector3().fromArray(bounds.max)).multiplyScalar(.5);
      mushroomAssets[id].status='ready';return true;
    }catch(error){mushroomAssets[id]={status:'error',error:error.message};console.warn('Mushroom could not load',id,error);return false;}
  }));
  const cassette=nodes.cassette;const cassetteHit=hit('swapTape',data.bounds.cassette.min,data.bounds.cassette.max,cassette);
  cassetteHit.userData.label='Load the spare cassette';
  // Mounts sit on actual authored surfaces. A door-pocket mount follows its door
  // hinge, while the armrest surface stays clear of the selector and Bodysonic.
  const masterDoor=car.getObjectByName('Master right door hinge'),passengerDoor=masterDoor||car.getObjectByName('Passenger door');
  const isMaster=!!masterDoor,storageMounts={};
  function storageMount(id,parent,position){
    const root=new THREE.Group();root.name='Cabin storage / '+id;root.userData.masterInteractive=true;root.userData.collisionHeightIgnore=true;
    car.updateMatrixWorld(true);root.position.copy(parent.worldToLocal(car.localToWorld(new THREE.Vector3(...position))));parent.add(root);storageMounts[id]=root;return root;
  }
  const pocket=storageMount('door-pocket',passengerDoor||car,isMaster?[.681,.435,-.025]:[.699,.402,.10]);
  const lidSurface=car.getObjectByName('CONSOLE_armrest_lid');let armrestPosition=isMaster?[-.039,.57,.355]:[.100,.527,.410];
  if(lidSurface){car.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(lidSurface),top=car.worldToLocal(bounds.getCenter(new THREE.Vector3()).setY(bounds.max.y));armrestPosition=[top.x,top.y+.004,top.z];}
  const armrest=storageMount('armrest',car,armrestPosition);
  const storageHits={
    'door-pocket':hit('gb.store.door-pocket',[-.025,.025,-.21],[.025,.13,.21],pocket),
    armrest:hit('gb.store.armrest',[-.052,-.002,-.13],[.052,.024,.13],armrest),
  };
  for(const [id,target] of Object.entries(storageHits)){target.userData.label='Leave held item in '+STORAGE_SPOTS[id].label.toLowerCase();target.layers.set(31);}
  const mapHinges=[nodes.map_h1,nodes.map_h2,nodes.map_h3],lid=nodes.lighter_lid,manualLeft=nodes.manual_left,leaf=nodes.manual_leaf;
  leaf.visible=false;
  const keepsakesReady=import('./nightMemoryProps.js').then(({createNightMemoryProps})=>createNightMemoryProps()).then(props=>{
    keepsakeProps=props;
    for(const name of ['wallet','receipt','postcard']){
      const it=items[name],asset=props[name];it.group.add(asset.group);data.bounds[name]=asset.bounds;
      for(const face of Object.values(asset.faces))if(face?.isMesh)for(const material of Array.isArray(face.material)?face.material:[face.material])if(material.emissiveMap&&!paperMaterials.includes(material)){material.userData.glow=material.emissiveIntensity||.08;paperMaterials.push(material);}
      const body=it.hits[0],size=new THREE.Vector3().fromArray(asset.bounds.max).sub(new THREE.Vector3().fromArray(asset.bounds.min)).addScalar(.008);
      body.geometry.dispose();body.geometry=new THREE.BoxGeometry(size.x,size.y,size.z);body.position.fromArray(asset.bounds.min).add(new THREE.Vector3().fromArray(asset.bounds.max)).multiplyScalar(.5);
    }
    for(const [name,action] of Object.entries(props.wallet.actions)){
      const id={prev:'walletPrev',next:'walletNext',load:'walletLoad'}[name];if(!id)continue;
      const target=hit('gb.'+id,action.min,action.max,items.wallet.group);target.userData.label={prev:'Previous cassette',next:'Next cassette',load:'Load this cassette'}[name];target.layers.set(31);items.wallet.controls.push({target,side:'open'});
    }
    for(const name of ['receipt','postcard'])for(const side of ['front','back'])for(const direction of [-1,1]){
      const width=name==='receipt'?.024:.038,edge=name==='receipt'?.063:.039,x=(name==='receipt'?.021:.054)*direction,z=side==='front'?edge:-edge;
      const target=hit(`gb.${name}${direction<0?'Prev':'Next'}`,[x-width/2,-.004,z-.011],[x+width/2,.004,z+.011],items[name].group);
      target.userData.label=`${direction<0?'Previous':'Next'} ${name==='receipt'?'listening record':'postcard'}`;target.layers.set(31);items[name].controls.push({target,side});
    }
    keepsakes.bindProps(props);keepsakesStatus='ready';return true;
  }).catch(error=>{keepsakesStatus='error';keepsakesError=error?.message||'The night kit could not be opened';return false;});

  // ---- effects: lighter flame, pipe smoke -------------------------------------------------------
  const glow=glowTexture(),flame=new THREE.Group();flame.position.fromArray(anchors.lighter_flame.position);nodes.lighter.add(flame);
  const flameCore=new THREE.Sprite(new THREE.SpriteMaterial({map:glow,color:0xfff1c4,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));flameCore.scale.set(.015,.034,1);flameCore.position.y=.008;
  const flameHalo=new THREE.Sprite(new THREE.SpriteMaterial({map:glow,color:0xff8a2a,transparent:true,opacity:.55,depthWrite:false,blending:THREE.AdditiveBlending}));flameHalo.scale.set(.065,.09,1);flameHalo.position.y=.012;
  flame.add(flameCore,flameHalo);flame.visible=false;
  const smokeGroup=new THREE.Group();smokeGroup.name='Glovebox · pipe smoke';smokeGroup.userData.collisionHeightIgnore=true;car.add(smokeGroup);
  // Smoke: a soft, low-contrast puff texture (not the bright glow) kept out of tone mapping.
  const puffTexture=canvasTexture(64,64,(c,w,h)=>{const g=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);g.addColorStop(0,'rgba(255,255,255,.55)');g.addColorStop(.5,'rgba(255,255,255,.22)');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(0,0,w,h);}).texture;
  const smoke=Array.from({length:32},()=>{const s=new THREE.Sprite(new THREE.SpriteMaterial({map:puffTexture,color:0x7d7a75,transparent:true,opacity:0,depthWrite:false,toneMapped:false}));s.visible=false;smokeGroup.add(s);return{s,age:9,life:1,v:new THREE.Vector3(),size:.02,alpha:.3};});
  let smokeNext=0;
  const tmp=new THREE.Vector3(),tmp2=new THREE.Vector3(),tmpQ=new THREE.Quaternion();
  function puffAt(worldPos,velocity,count,alpha=.2){
    for(let i=0;i<count;i++){const p=smoke[smokeNext++%smoke.length];p.age=0;p.life=2.4+Math.random()*1.6;p.alpha=alpha*(.7+Math.random()*.5);p.size=.03+Math.random()*.02;
      p.s.position.copy(car.worldToLocal(tmp.copy(worldPos))).add(tmp2.set((Math.random()-.5)*.012,Math.random()*.01,(Math.random()-.5)*.012));
      p.v.copy(velocity).add(tmp2.set((Math.random()-.5)*.03,.02+Math.random()*.03,(Math.random()-.5)*.03));p.s.visible=true;}
  }

  // ---- item state ------------------------------------------------------------------------------
  let hand=null,left=null,mapOpen=0,mapTarget=0,lidOpen=0,lighterLit=false,lighting=-1,pipeLit=false,pipeLitUntil=0,puff=0,exhaleAt=-1,
    shake=0,dieFade=0,answer='',answerAt=-1,doorAngle=0,wasOpen=false,wasBumped=false,lastSpeed=0,
    manualOpen=0,manualTarget=0,spread=0,flipping=-1,time=0,mapTimer=1,trail=[],lastTrail=null,lastLabel='',now=0,trailResets=0;
  const trailFrame={x:0,z:0,ready:false};
  // VR hands: one holder per controller/hand, posed each frame by xr.js through `xrItems.track`.
  const holders=[0,1].map(i=>{const o=new THREE.Object3D();o.name='Glovebox · VR hand '+i;return o;});
  const xrHeld=[null,null],xrMotion=[0,1].map(()=>({p:new THREE.Vector3(),v:new THREE.Vector3(),t:0,shake:0,live:false}));
  let haptic=()=>{},lastState=null,puffReady=0,lightContact=0;
  function setMode(it,mode,xrHand){
    const parent=mode==='tray'?door:mode==='stored'?storageMounts[storage.where(it.name)]:mode==='mirror'?car:mode==='xr'?holders[xrHand]:camera;if(!parent)return false;
    if(it.mode==='xr'&&xrHeld[it.xrHand]===it)xrHeld[it.xrHand]=null;
    if(mode==='xr'){if(it===hand)hand=null;if(it===left)left=null;it.xrHand=xrHand;xrHeld[xrHand]=it;}
    if(['hand','left','xr'].includes(mode))storage.hold(it.name);
    parent.attach(it.group);it.mode=mode;it.parent=parent;it.slide=it.slideV=0;return true;
  }
  function toTray(it,destination=null){
    if(!it)return false;
    const result=destination?storage.store(it.name,destination):{ok:true,spot:storage.returnHome(it.name)};
    if(!result.ok)return false;
    if(it===hand)hand=null;if(it===left)left=null;
    if(it.name==='map')mapTarget=0;if(it.name==='manual'){manualTarget=0;flipping=-1;leaf.visible=false;}
    if(it.name==='lighter'){lighterLit=false;lighting=-1;}
    keepsakes.stow(it.name);
    it.atMouth=false;if(it.name==='pipe'&&result.spot==='armrest'){pipeLit=false;lighting=-1;}
    setMode(it,result.spot==='glovebox'?'tray':result.spot==='mirror'?'mirror':'stored');return result;
  }
  function stowAll(destination=null){const held=[hand,left].filter(Boolean);let count=0;for(const it of held)if(toTray(it,destination))count++;return count>0;}
  function storeHeld(destination){
    if(!STORAGE_SPOTS[destination])return null;
    if(!hand&&!left)return'Choose something to leave here first';
    const item=hand||left,result=storage.canStore(item.name,destination);
    if(!result.ok)return result.reason==='full'?`${STORAGE_SPOTS[destination].label} is full`:`That item does not fit in ${STORAGE_SPOTS[destination].label.toLowerCase()}`;
    const placed=toTray(item,destination),changed=placed.displaced?.length?` · ${placed.displaced.join(' and ')} now returns to the glovebox`:'';
    return`Left ${item.name==='eightball'?'fortune ball':item.name} in ${STORAGE_SPOTS[destination].label.toLowerCase()}${changed}`;
  }
  function take(it){
    if(!camera)return null;
    if(it.name==='pipe'&&hand?.name==='lighter'){left=hand;left.mode='left';}else{toTray(hand);if(left&&it.name!=='lighter')toTray(left);}
    if(it===left)left=null;
    setMode(it,'hand');hand=it;
    if(MUSHROOMS[it.name])return`${MUSHROOMS[it.name].label} · U begins slow cabin breathing`;
    return{map:'Road map · click to unfold',manual:"Owner's manual · click to open",eightball:'Fortune ball · click to shake',
      lighter:'Lighter · click to flip it open',freshener:'Midnight Musk air freshener · click to hang it on the mirror',
      wallet:'Cassette wallet · U opens it; the tabs choose and load a real tape',receipt:'Listening records · U turns the slip over; tap its edges to browse',postcard:'Postcards · U turns the card over; tap its edges to browse',
      pipe:pipeLit?'Pipe · click or U to puff · 20 s vision':left?.name==='lighter'&&lighterLit?'Click the pipe or press U to light it':'Pipe · it’s cold — open the lighter first, then take the pipe'}[it.name];
  }
  function use(it,s){
    if(MUSHROOMS[it.name]){
      if(!mushroomExperience)return'Cabin breathing is not ready yet';
      return mushroomExperience.use(it.name)?'The cabin will slowly bloom · use again to let it settle':'The cabin is slowly settling';
    }
    if(['wallet','receipt','postcard'].includes(it.name))return keepsakes.use(it.name);
    switch(it.name){
      case 'map':mapTarget=mapTarget?0:1;if(mapTarget)drawMap(s);return mapTarget?'Map unfolded · you are here':'Map folded (not the way it came)';
      case 'manual':
        if(flipping>=0)return null;
        if(!manualTarget){spread=0;drawSpread(0);manualTarget=1;return"Owner's manual · click to turn the page";}
        if(spread<SPREADS.length-1){startFlip();return null;}
        manualTarget=0;return'Manual closed';
      case 'eightball':shake=.9;dieFade=0;answer=ANSWERS[Math.floor(Math.random()*ANSWERS.length)];answerAt=now+1.6;return'Shaking…';
      case 'lighter':lighterLit=!lighterLit;return lighterLit?'Click — lit':'Lid snapped shut';
      case 'pipe':
        if(lighting>=0)return null;
        if(pipeLit){beginPuff();return null;}
        if(left?.name==='lighter'&&lighterLit){lighting=0;return'Lighting the pipe…';}
        return'The pipe is cold — open the lighter, then take the pipe';
      case 'freshener':
        if(it===hand)hand=null;storage.store(it.name,'mirror');setMode(it,'mirror');pendulum.hang(.8);return'Hung on the mirror · it swings in the corners';
    }
    return null;
  }
  function beginPuff(){
    puff=1;exhaleAt=now+1.1;pipeLitUntil=Math.max(pipeLitUntil,now+90);
    onPipePuff();
  }
  // ---- VR hands: grab, release, use, gestures --------------------------------------------------
  const center=new THREE.Vector3(),size=new THREE.Vector3(),mouth=new THREE.Vector3(),bowl=new THREE.Vector3(),mouthpiece=new THREE.Vector3(),flamePos=new THREE.Vector3();
  // Nearest item by distance from the hand to its box; inside several (a pile), the one whose
  // middle is closest wins.
  const box=new THREE.Box3();
  function grabTarget(point,reach){
    let best=null,bestGap=reach,bestMiddle=Infinity;
    for(const it of Object.values(items)){
      if(MUSHROOMS[it.name]&&mushroomAssets[it.name].status!=='ready')continue;
      if(['wallet','receipt','postcard'].includes(it.name)&&keepsakesStatus!=='ready')continue;
      if(it.mode==='tray'&&!(lastState?.glovebox&&doorAngle>data.doorOpen*.85))continue;
      const b=data.bounds[it.name];box.min.fromArray(b.min);box.max.fromArray(b.max);
      const gap=box.distanceToPoint(it.group.worldToLocal(center.copy(point)));
      const middle=it.group.localToWorld(box.getCenter(size)).distanceTo(point);
      if(gap<bestGap-1e-4||(Math.abs(gap-bestGap)<=1e-4&&middle<bestMiddle)){bestGap=gap;best=it;bestMiddle=middle;}
    }
    return best;
  }
  const xrItems={
    bindHaptics(fn){haptic=fn;},
    holding:i=>!!xrHeld[i],
    // Grip/pinch at a world point: picks up the nearest item within reach. Returns true if taken.
    grab(i,point,reach=.05){
      const it=grabTarget(point,reach);if(!it)return false;
      if(xrHeld[i])toTray(xrHeld[i]);
      if(it.name==='lighter'&&it===left)left=null;
      setMode(it,'xr',i);haptic(i,.35,30);
      notify({map:'Map · trigger unfolds it',manual:"Owner's manual · trigger turns the page",eightball:'Fortune ball · shake it',
        lighter:'Lighter · trigger flips it open',pipe:pipeLit?'Pipe · raise it to your mouth':'Pipe · hold a lit lighter to the bowl',
        wallet:'Wallet · trigger opens it; point at the tabs to choose and load',receipt:'Listening records · trigger flips; point at a lower edge to browse',postcard:'Postcards · trigger flips; point at a lower edge to browse',
        freshener:'Air freshener · let go of it by the mirror to hang it',glowingMushroom:'Glowing mushroom · trigger begins slow cabin breathing',flyAgaric:'Fly agaric · trigger begins slow cabin breathing'}[it.name]);
      return true;
    },
    // Letting go: the freshener hangs if it is by the mirror; anything else goes back in the tray.
    release(i){
      const it=xrHeld[i];if(!it)return false;
      const hang=anchorPose('freshener_hang');car.localToWorld(hang.p);
      if(it.name==='freshener'&&holders[i].position.distanceTo(hang.p)<.2){storage.store(it.name,'mirror');setMode(it,'mirror');pendulum.hang(1.2);notify('Hung on the mirror');}
      else{
        let destination=null,distance=.21;
        for(const [id,root] of Object.entries(storageMounts)){const d=holders[i].position.distanceTo(root.getWorldPosition(tmp));if(d<distance&&storage.canStore(it.name,id).ok){destination=id;distance=d;}}
        toTray(it,destination);if(destination)notify(`Left in ${STORAGE_SPOTS[destination].label.toLowerCase()}`);
      }
      haptic(i,.2,20);return true;
    },
    use(i){const it=xrHeld[i];if(!it||!lastState)return null;const m=use(it,lastState);haptic(i,.3,25);return m;},
    // Each frame: the hand's world pose. Hard back-and-forth motion shakes a held fortune ball.
    track(i,position,quaternion){
      const h=holders[i];if(!h.parent&&car.parent)car.parent.add(h);h.position.copy(position);h.quaternion.copy(quaternion);h.updateMatrixWorld(true);
      const m=xrMotion[i],t=performance.now()/1000,step=t-m.t;
      if(m.live&&step>0&&step<.2){tmp.copy(position).sub(m.p).divideScalar(step);const accel=tmp2.copy(tmp).sub(m.v).length()/step;m.v.copy(tmp);
        m.shake=accel>28?m.shake+step:Math.max(0,m.shake-step*.5);
        if(m.shake>.18&&xrHeld[i]?.name==='eightball'&&shake<=0&&lastState){use(xrHeld[i],lastState);haptic(i,.7,90);m.shake=0;}}
      m.p.copy(position);m.t=t;m.live=true;
    },
    lost(i){xrMotion[i].live=false;},
  };
  function xrGestures(dt){
    if(!camera)return;
    camera.getWorldQuaternion(tmpQ);mouth.set(0,-.07,-.04).applyQuaternion(tmpQ).add(camera.getWorldPosition(tmp));
    for(const i of [0,1]){
      const it=xrHeld[i];if(it?.name!=='pipe')continue;
      nodes.pipe.localToWorld(bowl.fromArray(anchors.pipe_smoke.position));
      // Pipe to the lips: a puff when lit (or a reminder when it is cold).
      const atMouth=nodes.pipe_mouth.getWorldPosition(mouthpiece).distanceTo(mouth)<.075;
      if(atMouth&&!it.atMouth&&now>puffReady){
        if(pipeLit){beginPuff();puffReady=now+2.5;haptic(i,.25,60);}
        else{notify('The pipe is cold — hold a lit lighter to the bowl');puffReady=now+5;}
      }
      it.atMouth=atMouth;
      // Lighter flame held to the bowl lights it.
      const other=xrHeld[1-i];
      if(!pipeLit&&other?.name==='lighter'&&lighterLit&&flame.visible&&flame.getWorldPosition(flamePos).distanceTo(bowl)<.06){
        lightContact+=dt;if(lightContact>.5){pipeLit=true;pipeLitUntil=now+180;puff=1;haptic(i,.5,80);haptic(1-i,.3,40);notify('Pipe lit · raise it to your mouth to puff');}
      }else if(!pipeLit)lightContact=0;
    }
  }
  function handleAction(id,s){
    if(typeof id!=='string'||!id.startsWith('gb.'))return undefined;
    const key=id.slice(3);
    if(key==='settle'){mushroomExperience?.stop();return'The cabin is slowly settling';}
    const keepsakeAction=keepsakes.handleAction(key,hand?.name||xrHeld.find(Boolean)?.name);if(keepsakeAction!==undefined)return keepsakeAction;
    if(key.startsWith('store.'))return storeHeld(key.slice(6));
    if(key==='use')return hand?use(hand,s):'Choose an item from the glovebox first';
    if(key==='stow'||key==='tray')return stowAll(key==='tray'?'glovebox':null)?key==='tray'?'Back in the glovebox':'Returned to its place':key==='stow'?'Nothing in hand':null;
    const it=items[key];if(!it)return null;
    if(MUSHROOMS[key]&&mushroomAssets[key].status!=='ready')return mushroomAssets[key].status==='loading'?'Taking out the mushroom…':'This mushroom could not be loaded';
    if(['wallet','receipt','postcard'].includes(key)&&keepsakesStatus!=='ready')return keepsakesStatus==='loading'?'Taking out the night kit…':'The night kit could not be opened';
    if(it.mode==='tray')return s.glovebox?take(it):'Open the glovebox to reach it';
    if(it.mode==='stored'||it.mode==='mirror')return take(it);
    return use(it,s);
  }

  // ---- owner's manual pages ----------------------------------------------------------------------
  function wrap(c,text,x,y,width,lineHeight){
    for(const para of text.split('\n')){let line='';for(const word of para.split(' ')){const test=line?line+' '+word:word;if(c.measureText(test).width>width&&line){c.fillText(line,x,y);y+=lineHeight;line=word;}else line=test;}c.fillText(line,x,y);y+=lineHeight;}
    return y;
  }
  function page(t,{title,body,hand:handText,number,list}){
    const c=t.ctx;c.fillStyle='#efe9da';c.fillRect(0,0,512,776);c.fillStyle='rgba(120,100,60,.06)';for(let i=0;i<40;i++)c.fillRect(Math.random()*512,Math.random()*776,2,2);
    c.fillStyle=INK;c.textAlign='left';c.textBaseline='alphabetic';let y=78;
    if(title){c.font='bold 30px Georgia, serif';c.fillText(title,40,y);c.fillRect(40,y+12,432,2);y+=58;}
    if(body){c.font='24px Georgia, serif';y=wrap(c,body,40,y,432,32)+8;}
    if(list){for(const [k,v] of list){c.font='bold 21px "Courier New", monospace';c.fillText(k,40,y);c.font='22px Georgia, serif';y=wrap(c,v,150,y,322,28)+8;}}
    if(handText){c.fillStyle='#1d3a8a';c.font=`25px ${HAND_FONT}`;y=wrap(c,handText,44,y+10,424,36);}
    if(number){c.fillStyle='#7a7264';c.font='16px Georgia, serif';c.textAlign='center';c.fillText(String(number),256,750);}
    t.texture.needsUpdate=true;
  }
  const SPREADS=[
    [{title:'This manual belongs to',hand:'whoever is driving tonight\n\n\nGlove box (checked 11/84):\n✓ road map\n✓ fortune ball\n✓ lighter\n✓ dad’s pipe\n✓ moon freshener\n✓ spare tape'},
     {title:'Contents',list:[['1','Driving'],['2','Looking around'],['3','Audio'],['4','The glove box'],['5','Weather and roof'],['6','Service record'],['7','Notes']],number:1}],
    [{title:'1  Driving',list:[['W / ↑','Accelerate'],['S / ↓','Brake, then reverse'],['A D ← →','Steer, or drag the wheel rim'],['I','Ignition'],['C','Cruise; − and = set the speed'],['Space','Park'],['F','Horn'],['H','Hazards'],['L','Lights'],['V','Wipers']],number:2},
     {title:'2  Looking around',body:'Hold the right mouse button and drag to look around the cabin. The mouse wheel zooms. R recenters the view and Tab hides the on-screen controls.\n\nEvery switch in the car works: click it.',number:3}],
    [{title:'3  Audio',body:'P plays or pauses the tape. The spare cassette lives in the glove box tray — click it to swap tapes. The radio, Dolby and tone controls are on the stereo, and the Bodysonic seat knobs are on the console.',number:4},
     {title:'4  Your night kit',body:'B opens the glovebox. Choose an item or click it in the car to take it. U uses it; Q returns it where you left it. Leave folded papers in the passenger map pocket, or one small item on the console armrest. The car remembers those places.',hand:'pipe: open the lighter, THEN take the pipe. Crack a window for the smoke.',number:5}],
    [{title:'5  Weather and roof',body:'Weather at the top of the screen adjusts rain from clear to heavy. V cycles the wipers; the demister clears inside mist. The T-top glass lifts out — click a panel — and the rain comes in.',number:6},
     {title:'6  Service record',hand:'12/84  delivered — 6 mi\n3/85  oil + filter, 3,012 mi\n8/86  tape deck belt\n2/87  new moon freshener\n6/87  new moon freshener (again)\n???  map refolded',number:7}],
    [{title:'7  Notes',hand:'don’t trust the ball on freeway exits.\n\nthe map is folded wrong. it is always folded wrong.\n\nsmoke goes out the passenger window if it’s down.',number:8},
     {body:'\n\n\n\n\n\n\n\nZ31 · night drive edition\nPrinted in the glove box',number:null}],
  ];
  function refreshNightPages(){
    if(!journeyContext)return;
    const c=journeyContext,next=c.nextLandmark,stops=c.visitedStops||[],distance=(c.progress?.meters||0)/1000;
    const record=[`${distance.toFixed(1)} km into tonight`,`${c.lapCount||0} completed ${c.lapCount===1?'lap':'laps'}`,c.lastTrip?`Last trip: ${((c.lastTrip.distanceMeters||0)/1000).toFixed(1)} km`:null].filter(Boolean).join('\n');
    const leaves=[{title:'Tonight’s drive',body:`${c.title||'Midnight Coast'}\n\n${c.routeLabel||''}\n${next?`Ahead: ${next.label} · ${Math.round(next.meters/10)*10} m`:'The road is yours.'}`,hand:record},
      {title:'Places remembered',body:stops.length?stops.map(stop=>`${stop.label}\n${stop.visits||1} ${(stop.visits||1)===1?'visit':'visits'}${stop.title?`\n${stop.title}`:''}`).join('\n\n'):'No places written down yet. A quiet stop at the overlook belongs here when you find one.',hand:c.stop?.remembered?`Tonight: ${c.stop.label}\n${Math.floor(c.stop.listeningSeconds||0)} seconds with the music.`:'Nothing to collect. Just somewhere to come back to.'}];
    if(!nightPagesInserted){SPREADS.unshift(leaves);nightPagesInserted=true;}else SPREADS[0]=leaves;
    if(spread===0)drawSpread(0);
  }
  function drawSpread(n){page(pages.pageL,SPREADS[n][0]);page(pages.pageR,SPREADS[n][1]);}
  function startFlip(){page(pages.leafF,SPREADS[spread][1]);page(pages.leafB,SPREADS[spread+1][0]);page(pages.pageR,SPREADS[spread+1][1]);leaf.visible=true;leaf.rotation.z=0;flipping=0;}
  function drawCover(){
    const c=pages.cover.ctx;const g=c.createLinearGradient(0,0,0,776);g.addColorStop(0,'#1b2a4a');g.addColorStop(1,'#0f1830');c.fillStyle=g;c.fillRect(0,0,512,776);
    c.strokeStyle='#b89a5a';c.lineWidth=3;c.strokeRect(28,28,456,720);c.fillStyle='#c9ab68';c.textAlign='center';
    c.font='bold 92px Georgia, serif';c.fillText('300ZX',256,250);c.font='30px Georgia, serif';c.fillText("OWNER'S MANUAL",256,310);
    c.fillRect(150,350,212,2);c.font='22px Georgia, serif';c.fillText('1984 · 50th ANNIVERSARY',256,400);
    c.font='italic 18px Georgia, serif';c.fillStyle='#8f7c52';c.fillText('Keep this manual in the glove box',256,700);pages.cover.texture.needsUpdate=true;
  }

  // ---- road map --------------------------------------------------------------------------------
  // The map is rotated a quarter turn: north (-z) runs to the right, east (+x) runs down.
  let proj=null;
  function project(x,z){return[proj.ox+(proj.maxZ-z)*proj.k,proj.oy+(x-proj.minX)*proj.k];}
  function fit(b){const m=90,k=Math.min((2048-2*m)/(b.maxZ-b.minZ),(1024-2*m)/(b.maxX-b.minX));proj={...b,k,ox:(2048-(b.maxZ-b.minZ)*k)/2,oy:(1024-(b.maxX-b.minX)*k)/2};}
  function drawMapBase(){
    const c=mapBase.getContext('2d');c.fillStyle=PAPER;c.fillRect(0,0,2048,1024);
    c.strokeStyle='rgba(90,120,140,.12)';c.lineWidth=1;for(let x=0;x<2048;x+=64){c.beginPath();c.moveTo(x,0);c.lineTo(x,1024);c.stroke();}for(let y=0;y<1024;y+=64){c.beginPath();c.moveTo(0,y);c.lineTo(2048,y);c.stroke();}
    if(route){
      fit(route.bounds);
      const [, coast]=project(760,0);c.fillStyle='#b9d3dc';c.fillRect(0,coast,2048,1024-coast);c.fillStyle='#5f8796';c.font='italic 34px Georgia, serif';c.textAlign='left';c.fillText('Harbor',80,coast+70);
      for(const pass of [0,1])for(const seg of route.segments){
        const fast=(seg.speedLimit||35)>=50;c.lineCap=c.lineJoin='round';
        c.strokeStyle=pass?(fast?'#d2553a':'#e8c25a'):'#5b4636';c.lineWidth=Math.max(fast?9:6,seg.width*proj.k*.6)+(pass?0:4);
        c.beginPath();seg.samples.forEach((p,i)=>{if(i%3&&i!==seg.samples.length-1)return;const [X,Y]=project(p.x,p.z);i?c.lineTo(X,Y):c.moveTo(X,Y);});c.stroke();
      }
      const zones=new Map();for(const seg of route.segments){const p=seg.samples[Math.floor(seg.samples.length/2)];if(seg.zone&&!zones.has(seg.zone))zones.set(seg.zone,p);}
      c.fillStyle=INK;c.font='italic 28px Georgia, serif';c.textAlign='center';for(const [name,p] of zones){const [X,Y]=project(p.x,p.z);c.fillText(name,X,Y-22);}
      for(const bay of route.parkingBays||[]){const [X,Y]=project(bay.x,bay.z);c.fillStyle='#2a5aa8';c.fillRect(X-14,Y-14,28,28);c.fillStyle='#fff';c.font='bold 22px Arial';c.fillText('P',X,Y+8);}
    }
    // compass (north to the right), title block, fold creases
    c.save();c.translate(1880,150);c.fillStyle=INK;c.beginPath();c.moveTo(50,0);c.lineTo(-20,-16);c.lineTo(-8,0);c.lineTo(-20,16);c.closePath();c.fill();c.font='bold 26px Georgia, serif';c.textAlign='center';c.fillText('N',78,9);c.restore();
    c.fillStyle='rgba(236,228,207,.92)';c.fillRect(70,40,520,110);c.strokeStyle=INK;c.lineWidth=2;c.strokeRect(70,40,520,110);c.fillStyle=INK;c.textAlign='left';
    c.font='bold 34px Georgia, serif';c.fillText(route?'MIDNIGHT COAST':'EAST PORT',92,88,475);c.font='20px Georgia, serif';c.fillText(route?'Harbor streets · expressway · coast':'Trip log — your route in red',92,124,475);
    c.strokeStyle='rgba(80,60,40,.18)';c.lineWidth=3;for(const x of [512,1024,1536]){c.beginPath();c.moveTo(x,0);c.lineTo(x,1024);c.stroke();}
  }
  function drawMap(s){
    if(!route){const xs=trail.map(p=>p[0]).concat(s.x),zs=trail.map(p=>p[1]).concat(s.z),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2;
      const r=Math.max(200,(Math.max(...xs)-Math.min(...xs))*.6,(Math.max(...zs)-Math.min(...zs))*.3);fit({minX:cx-r,maxX:cx+r,minZ:cz-2*r,maxZ:cz+2*r});}
    const c=mapPrint.ctx;c.drawImage(mapBase,0,0);
    if(journeyContext){const context=journeyContext,next=context.nextLandmark;c.fillStyle='rgba(236,228,207,.96)';c.fillRect(70,868,1000,112);c.fillStyle=INK;c.textAlign='left';c.font='bold 28px Georgia, serif';c.fillText(context.title||context.routeLabel||'Tonight’s drive',90,906,950);c.font='22px Georgia, serif';c.fillText(next?`Next: ${next.label} · ${Math.round(next.meters/10)*10} m`:'Take the long way home.',90,942,950);c.font=`20px ${HAND_FONT}`;c.fillText(`${context.lapCount||0} laps · ${(context.visitedStops||[]).length} places remembered`,90,970,950);}
    if(trail.length>1){c.strokeStyle=RED;c.lineWidth=4;c.lineCap=c.lineJoin='round';c.beginPath();trail.forEach(([x,z],i)=>{const [X,Y]=project(x,z);i?c.lineTo(X,Y):c.moveTo(X,Y);});const [X,Y]=project(s.x,s.z);c.lineTo(X,Y);c.stroke();}
    const [X,Y]=project(s.x,s.z),[AX,AY]=project(s.x-Math.sin(s.heading)*40,s.z-Math.cos(s.heading)*40),a=Math.atan2(AY-Y,AX-X);
    c.save();c.translate(X,Y);c.rotate(a);c.fillStyle=RED;c.beginPath();c.moveTo(26,0);c.lineTo(-14,-14);c.lineTo(-6,0);c.lineTo(-14,14);c.closePath();c.fill();c.restore();
    c.strokeStyle=RED;c.lineWidth=3;c.beginPath();c.arc(X,Y,30,0,Math.PI*2);c.stroke();c.fillStyle=RED;c.font=`26px ${HAND_FONT}`;c.textAlign='left';c.fillText('you are here',X+38,Y-26);
    mapPrint.texture.needsUpdate=true;
  }
  function drawMapCover(){
    const c=mapCover.ctx;c.fillStyle='#e6dcc4';c.fillRect(0,0,2048,1024);
    // panel 3 is the outside of the folded map
    const x0=1536;c.fillStyle='#b8352a';c.fillRect(x0,0,512,1024);c.fillStyle='#efe6d0';c.fillRect(x0+30,300,452,330);
    c.fillStyle='#f4ecd8';c.textAlign='center';c.font='bold 54px Georgia, serif';c.fillText('ROAD MAP',x0+256,170);c.font='26px Georgia, serif';c.fillText('COAST · HARBOR · CITY',x0+256,225);
    c.strokeStyle='#d2553a';c.lineWidth=16;c.lineCap='round';c.beginPath();c.moveTo(x0+70,590);c.bezierCurveTo(x0+180,420,x0+300,560,x0+440,340);c.stroke();
    c.strokeStyle='#e8c25a';c.lineWidth=9;c.beginPath();c.moveTo(x0+90,360);c.bezierCurveTo(x0+200,470,x0+280,380,x0+420,600);c.stroke();
    c.fillStyle='#f4ecd8';c.font='italic 30px Georgia, serif';c.fillText('Midnight Coast',x0+256,720);c.font='22px Georgia, serif';c.fillText('Z31 TOURING CLUB · 50¢',x0+256,950);
    c.fillStyle=INK;c.textAlign='left';c.font='bold 30px Georgia, serif';c.fillText('LEGEND',60,90);
    [['#d2553a','Expressway'],['#e8c25a','Harbor streets'],['#2a5aa8','Parking / overlook'],['#b9d3dc','Water']].forEach(([col,t],i)=>{c.fillStyle=col;c.fillRect(60,130+i*60,70,26);c.fillStyle=INK;c.font='24px Georgia, serif';c.fillText(t,150,152+i*60);});
    c.font='bold 30px Georgia, serif';c.fillText('FOLDING',572,90);c.font='22px Georgia, serif';wrap(c,'Fold along the creases in the order printed. (Nobody has ever managed this.)',572,130,400,32);
    c.font='bold 30px Georgia, serif';c.fillText('NIGHT DRIVING',1084,90);c.font='22px Georgia, serif';wrap(c,'Dim the dash for the long coast road. Keep a tape you like within reach.',1084,130,400,32);
    mapCover.texture.needsUpdate=true;
  }

  // ---- small prints --------------------------------------------------------------------------
  function drawCard(){
    const c=card.ctx;c.clearRect(0,0,1024,560);
    for(const half of [0,1]){const x0=half*512,g=c.createLinearGradient(x0,0,x0+512,560);g.addColorStop(0,'#2b2f6b');g.addColorStop(1,'#141634');c.fillStyle=g;c.fillRect(x0,0,512,560);}
    c.fillStyle='#f1e6b8';for(let i=0;i<40;i++){const x=Math.random()*1024,y=Math.random()*560;c.fillRect(x,y,2,2);}
    c.save();c.translate(170,330);c.rotate(-1.1);c.font='bold 46px Georgia, serif';c.textAlign='center';c.fillText('MIDNIGHT',0,0);c.restore();
    c.font='italic 30px Georgia, serif';c.textAlign='center';c.fillText('musk',150,420);
    c.fillStyle='#f1e6b8';c.font='bold 24px Georgia, serif';c.fillText('MIDNIGHT MUSK',512+150,250);c.font='18px Georgia, serif';c.fillText('Hang from mirror.',512+150,290);c.fillText('Lasts 4–6 weeks.',512+150,316);c.fillText('Z31 Scent Co.',512+150,360);
    card.texture.needsUpdate=true;
  }
  function drawDie(text){
    const c=die.ctx;c.clearRect(0,0,256,256);c.fillStyle='#1b30b0';c.fillRect(0,0,256,256);c.fillStyle='#e8eeff';c.textAlign='center';c.textBaseline='middle';c.font='bold 27px Arial, sans-serif';
    const words=text.split(' '),lines=[];let line='';for(const w of words){const t=line?line+' '+w:w;if(c.measureText(t).width>(lines.length?132:96)&&line){lines.push(line);line=w;}else line=t;}lines.push(line);
    lines.forEach((l,i)=>c.fillText(l,128,152+(i-(lines.length-1)/2)*29));die.texture.needsUpdate=true;
  }
  function drawBallPrint(){const c=ballPrint.ctx;c.fillStyle='#060607';c.fillRect(0,0,128,128);c.fillStyle='#f4f2ea';c.beginPath();c.arc(64,64,62,0,Math.PI*2);c.fill();c.fillStyle='#111';c.font='bold 82px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText('8',64,70);ballPrint.texture.needsUpdate=true;}
  function drawLabel(name){const c=label.ctx;c.fillStyle='#d9d1b8';c.fillRect(0,0,512,198);c.fillStyle='#b8452f';c.fillRect(0,0,512,30);c.fillStyle=INK;c.textAlign='center';c.font=`34px ${HAND_FONT}`;c.fillText(name,256,110,480);c.font='18px Arial';c.fillText('SIDE A',256,170);label.texture.needsUpdate=true;}
  drawCover();drawSpread(0);drawMapBase();drawMapCover();drawCard();drawDie('Ask again.');drawBallPrint();drawLabel('Spare tape');
  drawMap({x:0,z:0,heading:0});

  // ---- per frame -------------------------------------------------------------------------------
  const ease=(v,t,r,dt)=>v+(t-v)*Math.min(1,dt*r);
  const handPose={p:new THREE.Vector3(),q:new THREE.Quaternion()},swingQ=new THREE.Quaternion(),swingE=new THREE.Euler(),rollQ=new THREE.Quaternion(),Y=new THREE.Vector3(0,1,0);
  const pendulum=createMirrorPendulum();
  const storedRotations={paper:e(0,0,Math.PI/2),postcard:e(0,0,Math.PI/2).multiply(e(0,Math.PI/2,0)),freshener:e(0,-Math.PI/2,0),lighter:e(Math.PI/2,0,0),pipe:e(0,Math.PI/2,0),eightball:e(0,0,0)};
  const printFlip=new THREE.Quaternion(),printAxis=new THREE.Vector3(1,0,0);
  function storagePose(it){
    const home=storage.where(it.name),index=storage.slot(it.name);
    if(home==='door-pocket'){
      handPose.p.set(0,it.name==='freshener'?.15:it.name==='receipt'||it.name==='postcard'?.075:0,index>0?.105:-.105);
      handPose.q.copy(it.name==='freshener'?storedRotations.freshener:it.name==='postcard'?storedRotations.postcard:storedRotations.paper);
    }else{
      handPose.p.set(0,it.name==='eightball'?.045:.009,it.name==='pipe'?.075:it.name==='lighter'?-.03:0);
      handPose.q.copy(storedRotations[it.name]||storedRotations.eightball);
    }
    return handPose;
  }
  function targetPose(it,s){
    if(it.mode==='tray'){handPose.p.copy(it.rest.p);handPose.p.x+=it.slide;handPose.q.copy(it.rest.q);
      if(it.name==='eightball')handPose.q.premultiply(rollQ.setFromAxisAngle(Y,-it.slide/.042));return handPose;}
    if(it.mode==='stored')return storagePose(it);
    if(it.mode==='mirror'){const a=anchorPose('freshener_hang');handPose.p.copy(a.p);swingE.set(pendulum.pose.x,0,pendulum.pose.z);handPose.q.copy(a.q).multiply(swingQ.setFromEuler(swingE));return handPose;}
    const table=it.mode==='xr'?GRIP:POSE;
    const pose=it.mode==='left'?POSE.lighterLeft:it.name==='map'?(mapOpen>.5?table.mapOpen:table.map):it.name==='manual'?(manualOpen>.5?table.manualOpen:table.manual):table[it.name];
    handPose.p.copy(pose.p);handPose.q.copy(pose.q);
    if(it.name==='receipt'||it.name==='postcard')handPose.q.multiply(printFlip.setFromAxisAngle(printAxis,Math.PI*(it.name==='receipt'?receiptFlip:postcardFlip)));
    // hand sway: breathing bob, and a lean against the corners (VR hands move on their own)
    if(it.mode!=='xr'){handPose.p.x+=Math.sin(time*1.3+it.name.length)*.0018-(s.lateralG||0)*.018;handPose.p.y+=Math.cos(time*1.7)*.0014;}
    if(it.name==='lighter'&&lighting>=0&&it.mode!=='xr'){const pipe=POSE.pipe.p;handPose.p.set(pipe.x-.035+Math.min(1,lighting/.5)*.02,pipe.y+.012,pipe.z-.01);handPose.q.copy(e(0,0,-.5));}
    if(it.name==='eightball'&&shake>0){handPose.p.x+=Math.sin(time*55)*.012*shake;handPose.p.y+=Math.cos(time*47)*.010*shake;handPose.q.multiply(rollQ.setFromEuler(swingE.set(Math.sin(time*40)*.4*shake,0,Math.cos(time*33)*.3*shake)));}
    return handPose;
  }
  function update(s,dt,t){
    time=t;now=t;lastState=s;xrGestures(dt);keepsakes.update(dt);
    walletOpen=ease(walletOpen,keepsakes.pose('wallet').open?1:0,8,dt);receiptFlip=ease(receiptFlip,keepsakes.pose('receipt').back?1:0,11,dt);postcardFlip=ease(postcardFlip,keepsakes.pose('postcard').back?1:0,11,dt);
    if(keepsakeProps){keepsakeProps.wallet.setOpen(walletOpen);data.bounds.wallet=walletOpen>.5?keepsakeProps.wallet.openBounds:keepsakeProps.wallet.bounds;}
    // Door: eases open/closed; a hard bump can pop it.
    const bumped=!!s.bumped;if(bumped&&!wasBumped&&Math.abs(s.speed)>25&&!s.glovebox&&Math.random()<.3){s.glovebox=true;notify('The glove box popped open on that bump');}
    if(bumped&&!wasBumped&&hand?.name==='eightball'&&shake<=0)use(hand,s);
    wasBumped=bumped;
    if(wasOpen&&!s.glovebox)stowAll();wasOpen=!!s.glovebox;
    // The door swings only once anything mounted in front of it has moved clear.
    doorAngle=ease(doorAngle,s.glovebox&&clearance()>.9?data.doorOpen:0,5,dt);if(doorAngle<1e-4)doorAngle=0;door.rotation.x=doorAngle;
    const trayOpen=doorAngle>data.doorOpen*.85,trayVisible=doorAngle>.04;
    latchHit.layers.set(0);trayHit.layers.set(trayOpen&&(hand||left)?0:31);cassetteHit.layers.set(trayOpen?0:31);cassette.visible=trayVisible;
    for(const [id,target] of Object.entries(storageHits))target.layers.set(hand&&storage.canStore(hand.name,id).ok?0:31);
    // Loose cargo: things in the tray slide against the turns.
    const aLat=(s.lateralG||0)*9.81,v=s.speed/3.6,aLong=dt>0?(v-lastSpeed)/dt:0;lastSpeed=v;
    for(const it of Object.values(items)){
      if(it.mode==='tray'){const ball=it.name==='eightball',lim=ball?.018:.006;it.slideV+=(-90*it.slide-9*it.slideV-aLat*(ball?.06:.025))*dt;it.slide=Math.max(-lim,Math.min(lim,it.slide+it.slideV*dt));if(Math.abs(it.slide)>=lim)it.slideV*=-.3;}
      const pose=targetPose(it,s),k=1-Math.exp(-dt*(it.mode==='mirror'||it.mode==='xr'?20:11));
      it.group.position.lerp(pose.p,k);it.group.quaternion.slerp(pose.q,k);
      it.group.visible=it.mode!=='tray'||trayVisible;
      for(const h of it.hits){h.layers.set(it.mode!=='tray'||trayOpen?0:31);h.userData.heldGloveboxItem=it.mode==='hand'||it.mode==='left';}
      if(MUSHROOMS[it.name]&&mushroomAssets[it.name].status!=='ready'){it.group.visible=false;it.hits.forEach(h=>h.layers.set(31));}
      if(['wallet','receipt','postcard'].includes(it.name)){
        const held=it.mode==='hand'||it.mode==='xr',ready=keepsakesStatus==='ready';it.group.visible=ready&&it.group.visible;
        if(!ready)it.hits.forEach(target=>target.layers.set(31));
        // Grip proximity still uses the full authored bounds. Ray use goes to
        // the small tabs/edges while held, so a free VR ray cannot hit an
        // enclosing item box before the actual key. U/holding trigger flips it.
        if(ready&&(it.name==='wallet'?held&&walletOpen>.15:held))it.hits.forEach(target=>target.layers.set(31));
        const back=it.name==='receipt'?receiptFlip:postcardFlip;
        for(const {target,side} of it.controls)target.layers.set(ready&&held&&(side==='open'?walletOpen>.8:side==='front'?back<.15:back>.85)?0:31);
      }
    }
    // Hanging freshener: a damped pendulum against the car's acceleration.
    pendulum.update(s,dt,aLat,Math.max(-6,Math.min(6,aLong)));
    // Map unfolds along its hinges; its hit volume follows.
    const inHand=it=>it.mode==='hand'||it.mode==='xr';
    mapOpen=ease(mapOpen,inHand(items.map)?mapTarget:0,4,dt);
    mapHinges.forEach((h,i)=>{h.rotation.z=(i%2?-1:1)*FOLD*(1-mapOpen);});
    const held=it=>it.mode!=='tray',hitLayer=(it,open,big)=>held(it)?((open>.5)===big?0:31):(!big&&trayOpen?0:31);
    items.map.hits.forEach((h,i)=>h.layers.set(hitLayer(items.map,mapOpen,i===1)));
    const relocated=trailFrame.ready&&Math.hypot(s.x-trailFrame.x,s.z-trailFrame.z)>12+Math.abs(s.speed||0)/3.6*Math.max(.001,dt)*3;
    if(relocated){trail.length=0;lastTrail=null;mapTimer=1;trailResets++;}
    trailFrame.x=s.x;trailFrame.z=s.z;trailFrame.ready=true;
    if(trail.length===0||Math.hypot(s.x-lastTrail[0],s.z-lastTrail[1])>8){lastTrail=[s.x,s.z];trail.push(lastTrail);if(trail.length>3000)trail.splice(0,trail.length-3000);}
    mapTimer+=dt;if(inHand(items.map)&&mapOpen>.1&&mapTimer>.5){mapTimer=0;drawMap(s);}
    // Manual: front cover swings open, pages turn on the leaf.
    manualOpen=ease(manualOpen,inHand(items.manual)?manualTarget:0,5,dt);manualLeft.rotation.z=-Math.PI*(1-manualOpen);
    if(flipping>=0){flipping+=dt/.6;leaf.rotation.z=Math.PI*Math.min(1,flipping)**1.2;if(flipping>=1){flipping=-1;leaf.visible=false;spread++;page(pages.pageL,SPREADS[spread][0]);}}
    items.manual.hits.forEach((h,i)=>h.layers.set(hitLayer(items.manual,manualOpen,i===1)));
    // Fortune ball: the die sinks while it shakes, then floats up with the answer.
    if(shake>0){shake=Math.max(0,shake-dt);dieFade=0;if(shake===0)drawDie(answer);}else dieFade=Math.min(1,dieFade+dt/1.4);
    dieMaterial.opacity=dieFade*dieFade*.95;if(answerAt>0&&now>=answerAt){answerAt=-1;notify(`Fortune ball: ${answer}`);}
    // Lighter: lid, flame, and lighting the pipe.
    lidOpen=ease(lidOpen,lighterLit?1:0,14,dt);lid.rotation.z=-2.25*lidOpen;
    flame.visible=lighterLit&&lidOpen>.8;if(flame.visible){const f=.85+Math.sin(t*31)*.08+Math.sin(t*17.3)*.07+(Math.random()-.5)*.06;flameCore.scale.set(.015*f,.034*f,1);flameHalo.material.opacity=.42+(f-.85)*1.4;}
    if(lighting>=0){lighting+=dt;if(lighting>.9&&!pipeLit){pipeLit=true;pipeLitUntil=now+180;puff=1;exhaleAt=now+1.2;}
      if(lighting>1.7){lighting=-1;lighterLit=false;toTray(items.lighter);notify('Pipe lit · click it to puff');}}
    // Pipe: ember glow and smoke.
    if(pipeLit&&now>pipeLitUntil){pipeLit=false;notify('The pipe went out');}
    puff=Math.max(0,puff-dt*.8);ember.emissiveIntensity=pipeLit?.35+Math.sin(t*3.1)*.1+puff*3.2:0;
    if(pipeLit&&items.pipe.group.visible&&items.pipe.mode!=='tray'&&Math.random()<dt*(puff>.2?18:1.6)){nodes.pipe.localToWorld(tmp2.fromArray(anchors.pipe_smoke.position));puffAt(tmp2.clone(),tmp.set(0,.04,0),1,puff>.2?.18:.08);}
    if(exhaleAt>0&&now>=exhaleAt&&camera){exhaleAt=-1;camera.getWorldQuaternion(tmpQ);const mouth=camera.localToWorld(new THREE.Vector3(0,-.07,-.09));puffAt(mouth,new THREE.Vector3(0,0,-.35).applyQuaternion(tmpQ),10,.2);}
    const drift=s.window?.5:s.windowDriver?-.5:0,roofOpen=s.ttopL===false||s.ttopR===false;
    for(const p of smoke){if(!p.s.visible)continue;p.age+=dt;if(p.age>=p.life){p.s.visible=false;continue;}
      if(s.smokeLight!==undefined)p.s.material.color.setHex(s.smokeLight);
      p.v.x+=drift*dt;p.v.y+=(roofOpen?.25:.035)*dt;p.v.multiplyScalar(Math.exp(-dt*(drift||roofOpen?.3:1.4)));p.s.position.addScaledVector(p.v,dt);
      const u=p.age/p.life,size=p.size+u*(drift||roofOpen?.16:.10);p.s.scale.set(size,size,1);p.s.material.opacity=p.alpha*Math.min(1,p.age*4)*(1-u)*(drift||roofOpen?Math.max(0,1-u*1.5):1);}
    // Reading light: printed paper picks up the map lamp.
    const readGlow=s.mapLight?3:1;for(const m of paperMaterials)m.emissiveIntensity=m.userData.glow*readGlow;
    const spare=s.tapeNames?.[1-s.tapeIndex]||'Spare tape';if(spare!==lastLabel){lastLabel=spare;drawLabel(spare);}
  }
  // Restore homes only after every item and pose exists. No held pose, flame or
  // pipe ignition is persisted across sessions.
  for(const it of Object.values(items))if(storage.where(it.name)!=='glovebox'){
    toTray(it,storage.where(it.name));const pose=targetPose(it,{});it.group.position.copy(pose.p);it.group.quaternion.copy(pose.q);
  }
  // Submit real draws behind the loading screen without opening the door or enabling hits.
  function warmTray(){
    const roots=[cassette,...Object.values(items).filter(it=>it.mode==='tray').map(it=>it.group)];
    const hidden=roots.filter(root=>!root.visible),culled=[];
    for(const root of roots){
      root.visible=true;
      root.traverseVisible(node=>{
        if(node.isMesh&&node.frustumCulled){culled.push(node);node.frustumCulled=false;}
      });
    }
    return ()=>{
      for(const root of hidden)root.visible=false;
      for(const node of culled)node.frustumCulled=true;
    };
  }
  return{update,handleAction,warmTray,pipeReady,keepsakesReady,mushroomsReady,setPipeModel,pipeModels:PIPE_MODELS,storageMounts,storageDestinations:STORAGE_SPOTS,
    connect(options={}){if(options.camera)camera=options.camera;if(options.notify)notify=options.notify;if(options.onPipePuff)onPipePuff=options.onPipePuff;if(options.mushroomExperience)mushroomExperience=options.mushroomExperience;keepsakes.connect(options);},
    setNightMemory(snapshot){keepsakes.setMemory(snapshot);},
    importCassettes:files=>keepsakes.importFiles(files),removeCassette:()=>keepsakes.removeSelected(),
    setRoute(layout){route=layout?.segments&&layout.bounds?layout:null;drawMapBase();},
    setJourneyContext(context){
      if(!context)return;journeyContext=context;
      const key=JSON.stringify([context.title,context.chapter,context.routeId,Math.round((context.nextLandmark?.meters||0)/50),context.nextLandmark?.id,context.lapCount,context.visitedStops,context.stop?.remembered,Math.floor((context.stop?.listeningSeconds||0)/5)]);
      if(key!==journeyKey){journeyKey=key;refreshNightPages();}
    },
    setClearance(fn){clearance=fn;},
    mushroomDiagnostics:()=>({assets:mushroomAssets,experience:mushroomExperience?.diagnostics()||null}),
    doorAmount:()=>doorAngle/data.doorOpen,
    stow:stowAll,xrItems,
    diagnostics:()=>({door:+doorAngle.toFixed(3),hand:hand?.name||null,left:left?.name||null,vrHands:xrHeld.map(it=>it?.name||null),modes:Object.fromEntries(Object.values(items).map(i=>[i.name,i.mode])),storage:storage.snapshot(),keepsakes:{...keepsakes.diagnostics(),status:keepsakesStatus,assetError:keepsakesError,walletOpen:+walletOpen.toFixed(2),receiptFlip:+receiptFlip.toFixed(2),postcardFlip:+postcardFlip.toFixed(2)},journey:journeyContext?{title:journeyContext.title,chapter:journeyContext.chapter,nextLandmark:journeyContext.nextLandmark,lapCount:journeyContext.lapCount,visitedStops:journeyContext.visitedStops}:null,mapTrail:{points:trail.length,resets:trailResets},mapOpen:+mapOpen.toFixed(2),manualOpen:+manualOpen.toFixed(2),spread,lighterLit,pipeLit,pipeAsset,pipeAssetError,pipeModel,pipeRequested,answer}),
    items,nodes};
}
