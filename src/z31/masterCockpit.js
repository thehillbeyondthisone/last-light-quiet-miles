// The Blender-authored car (public/models/z31-master.glb) as a drop-in for createCockpit(), switched on with ?car=master.
// The 1.08 m driver eye is a photo-fitted estimate with clearance over the revised horn pad.
// File axes: +Y up, -Z is the car's front, origin on the ground under the front axle centre.
// What works: the body and cabin, the live instrument display, the steering wheel (drag and XR grab), the accessory
// mount, click zones on the modelled switches (CONTROLS below), keys that travel and stay lit, and a shifter, parking
// brake, ignition key, volume knob, heater lever and wiper stalk that follow the car's state.
// The refined model shares the game's live rain, mirror, glovebox and head-unit systems.
import * as THREE from 'three/webgpu';
import {createCabinDisplays,cabinScreen} from './cabinDisplays.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {WHEEL_LOCK} from './state.js';
import {createZ31Instruments} from './z31Instruments.js';
import {createGloveboxKit} from './gloveboxKit.js';
import {MASTER_CONTROL_LABELS,finishMasterMaterials,shareMasterTextures,scaleMasterTextures,SEAT_CREASE_URL,loadMasterSeatCrease,applyMasterSeatCreases,createMasterMotion,createMasterControlMotion,createMasterRain,batchMasterStatics,createMasterHeightProxies,openMasterGlovebox,createMasterDisplays} from './masterCabin.js';
import {performanceProfile} from '../platform/performanceProfile.js';

// The model's driver eye is 1.60 m behind the front axle; the drive keeps its seat at z 0.36.
export const MASTER_SEAT=new THREE.Vector3(-.37,1.08,.36);
const MODEL_OFFSET=new THREE.Vector3(0,0,MASTER_SEAT.z-1.60);
const STAND_INS=/^CLUSTER_(art|text|cover|lower_strip)/;
const Y_AXIS=new THREE.Vector3(0,1,0);

// Which modelled part does what. Keys are object names from the Blender file; values are the drive's action ids
// (state.js). A pair splits one part into a left and a right half. Where the real switch has no matching
// action in the game the nearest one is used; authoring/Z31-ACCURACY-BACKLOG.md lists those as stand-ins.
const CONTROLS={
  WHEEL_pad:'horn',WHEEL_sw_sw_play_0:'tape',WHEEL_sw_sw_play_1:'tape',WHEEL_sw_fmam_scan_0:'band',WHEEL_sw_fmam_scan_1:'seek',WHEEL_sw_volume_0:['volDown','volUp'],
  WHEEL_sw_resume_0:'cruise',WHEEL_sw_accel_0:'cruiseUp',WHEEL_sw_set_0:'cruiseSet',
  CLUSTER_pod_left_cap_0:'lights',CLUSTER_pod_left_cap_1:'hazards',CLUSTER_pod_left_cap_2:'cruise',
  CLUSTER_pod_right_cap_0:'defrost',CLUSTER_pod_right_cap_1:'dimmer',CLUSTER_pod_right_cap_2:'wipers',
  DASH_climate_mode_key_0:'climateAuto',DASH_climate_mode_key_1:'fanOff',DASH_climate_key_0:'tempDown',DASH_climate_key_1:'tempUp',DASH_climate_key_2:'defrost',DASH_climate_key_3:'recirc',DASH_climate_key_4:'ventC',
  DASH_fan_key_0:'fanOff',DASH_fan_key_1:'fanLo',DASH_fan_key_2:'fanHi',DASH_fan_key_3:'fan',DASH_lever:'ventC',
  DASH_ignition_lock:'ignition',DASH_clock_button_select:'clockMode',DASH_clock_button_reset:'clockReset',
  DASH_cassette_slot:'tape',DASH_cassette_eject:'swapTape',DASH_radio_key_0:'band',DASH_radio_key_1:'seek',DASH_radio_key_2:'muted',
  DASH_radio_preset_0:'tuneDown',DASH_radio_preset_1:'tuneUp',DASH_radio_preset_2:'tapeRew',DASH_radio_preset_3:'tapeFF',DASH_radio_preset_4:'seek',
  DASH_knob_volume:'volUp',DASH_knob_tune:'tuneUp',
  DASH_tone_key_0:'bassDown',DASH_tone_key_1:'bassUp',DASH_tone_key_2:'trebleDown',DASH_tone_key_3:'trebleUp',DASH_tone_key_4:'balL',DASH_tone_key_5:'balR',
  CONSOLE_shift_letter_P:'park',CONSOLE_shift_letter_R:'gearR',CONSOLE_shift_letter_N:'gearN',CONSOLE_shift_letter_D:'gearD',CONSOLE_shift_letter_2:'gear2',CONSOLE_shift_letter_1:'gear1',CONSOLE_shifter_handle:'park',CONSOLE_brake_grip:'park',
  CONSOLE_toggle_0:'windowDriver',CONSOLE_toggle_1:'window',CONSOLE_rocker_0:'locked',CONSOLE_rocker_1:'mirrorDim',CONSOLE_rocker_2:'mapLight',CONSOLE_knob_A:'bodyUp',CONSOLE_knob_B:'bodyDown',
  DOOR_driver_handle_lever:'doorL',DOOR_passenger_handle_lever:'doorR',DOOR_driver_switch_0:'windowDriver',DOOR_driver_switch_1:'window',DOOR_passenger_switch_0:'window',DOOR_passenger_switch_1:'window',
  SHELL_stalk_turn:'lights',SHELL_stalk_wiper:'wipers',SHELL_mirror_housing:'mirrorDim'
};
const MIN_HIT=.022;                                  // depth of a click zone through its thinnest side, metres
const label=id=>MASTER_CONTROL_LABELS[id]||id.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase());
const PRESS_TRAVEL=.0025;                            // how far a key goes in, metres
const GATE_STEP=.0165;                               // spacing of P R N D on the shift plate (author_z31_console.py)
const BRAKE_RELEASED=-.17;                           // the lever is modelled applied, as photographed; released drops the tip about 3 cm
// Parts that have a click zone but should not be pushed in, or should not light up, when used.
const NO_TRAVEL=/letter|shifter|brake|stalk|mirror|knob|toggle|rocker|handle_lever|DASH_lever|ignition|cassette_slot/;
const NO_GLOW=/shifter|brake|stalk|mirror|knob|toggle|rocker|handle_lever|DASH_lever|ignition|cassette_slot|WHEEL_pad/;
const MOVERS=new Set(['CONSOLE_shifter_handle','CONSOLE_shifter_neck','CONSOLE_shifter_shaft','CONSOLE_shifter_button','CONSOLE_shift_position_lamp',
  'CONSOLE_brake_grip','CONSOLE_brake_button','CONSOLE_brake_stem','SHELL_stalk_wiper','SHELL_stalk_wiper_ring','DASH_lever','DASH_ignition_lock','DASH_knob_volume','WHEEL_column_shroud']);
// Is the state behind this action currently on? Decides whether its switch stays in and lit.
function held(s,id){
  switch(id){
    case 'fanLo':return s.fan===1;case 'fanHi':return s.fan===3;case 'fan':case 'fanOff':return false;
    case 'lights':return s.lights>0;case 'wipers':return s.wipers>0;
    case 'park':return s.gear==='P';case 'gearR':return s.gear==='R';case 'gearN':return s.gear==='N';case 'gearD':return s.gear==='D';case 'gear2':return s.gear==='2';case 'gear1':return s.gear==='1';
    default:return s[id]===true;
  }
}

export async function createMasterCockpit(scene,targets=[]){
  const draco=new DRACOLoader();draco.setDecoderPath('/libs/draco/');
  const loader=new GLTFLoader();loader.setDRACOLoader(draco);
  let gltf;
  try{gltf=await loader.loadAsync('/models/z31-master.glb');}finally{draco.dispose();}
  const car=new THREE.Group();car.name='1984 Z31 Anniversary automatic - Blender master';scene.add(car);
  const model=gltf.scene;model.position.copy(MODEL_OFFSET);car.add(model);
  const finish=finishMasterMaterials(model);
  const textureSharing=shareMasterTextures(model);
  const textureScale=await scaleMasterTextures(model,performanceProfile.cabinTextureScale??1);
  const seatCreaseMap=performanceProfile.cabinSeatCreases===false?null:await loadMasterSeatCrease(SEAT_CREASE_URL,performanceProfile.cabinTextureScale??1);
  const seatCreases=applyMasterSeatCreases(model,seatCreaseMap);
  let wheel=null,cluster=null;const seen=new Set();
  model.traverse(o=>{
    if(o.name==='WHEEL_pivot')wheel=o;else if(o.name==='CLUSTER_pivot')cluster=o;
    if(STAND_INS.test(o.name))o.visible=false;      // Blender-only display artwork and its cover; the live canvas replaces them
    if(/^EXT_wiper_(?:arm|blade)_/.test(o.name))o.visible=false; // animated rain-system blades replace the parked authoring props
    if(!o.isMesh)return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(seen.has(m))continue;seen.add(m);
      m.side=THREE.DoubleSide;                      // stitches, emblems and legends are single quads
      // No transmission pass in the drive: glass is a faint tinted sheet that never hides the road.
      if(m.transmission>0){m.transmission=0;m.transparent=true;m.opacity=.12;m.depthWrite=false;m.roughness=.05;}
    }
  });
  if(!wheel||!cluster)throw new Error('z31-master.glb is missing WHEEL_pivot or CLUSTER_pivot');

  // The fitted surface and UVs come from Blender, including the lens shoulders
  // and lower trip strip. Keep its transform/outline intact for future bakes.
  const instruments=createZ31Instruments(),displays=createCabinDisplays();
  instruments.texture.flipY=false; // glTF UVs already use the image-space V convention
  const screen=model.getObjectByName('CLUSTER_live_display_surface');
  if(!screen?.isMesh||!screen.geometry.attributes.uv)throw new Error('z31-master.glb is missing its fitted live instrument surface and UVs; run refine_z31_prebake.py and export');
  screen.material=cabinScreen(instruments.texture,displays,{side:THREE.DoubleSide});
  screen.visible=true;screen.userData.masterInteractive=true;

  // Steering: the rim turns about the pivot's own +Y. The grab zone is an unseen ring on the rim.
  const wheelRest=wheel.quaternion.clone(),turn=new THREE.Quaternion();
  const wheelGrip=new THREE.Mesh(new THREE.TorusGeometry(.1745,.03,6,40),new THREE.MeshBasicMaterial({visible:false,transparent:true,opacity:0,depthWrite:false}));
  wheelGrip.name='Wheel rim grab zone';wheelGrip.userData.wheelGrip=true;wheelGrip.rotation.x=Math.PI/2;wheel.add(wheelGrip);

  // Passenger fascia, where the drive hangs its own panels.
  const accessoryMount=new THREE.Group();accessoryMount.name='Passenger fascia accessory mount';
  accessoryMount.position.set(.50,.80,.90).add(MODEL_OFFSET);car.add(accessoryMount);

  // Click zones: an unseen box round each mapped part, a child of that part so it follows the steering wheel.
  // Each part also remembers which way is "in" (away from the driver's eye, through its thinnest side) so it can travel when pressed.
  // visible:false skips the draw; raycasts ignore it. A transparent material alone still costs one draw per zone.
  const hitMaterial=new THREE.MeshBasicMaterial({visible:false,transparent:true,opacity:0,depthWrite:false}),glows=new Map(),parts=[],inverse=new THREE.Matrix4();
  const bodyMotion=createMasterMotion(model,targets,hitMaterial);
  const controlMotion=createMasterControlMotion(model);
  const factoryDisplays=createMasterDisplays(model,displays);
  car.updateMatrixWorld(true);
  const glow=material=>{let g=glows.get(material);if(!g){g=material.clone();g.emissive=new THREE.Color(0x9fb3a6);g.emissiveIntensity=.35;glows.set(material,g);}return g;};
  function register(o,ids,box){
    const size=box.getSize(new THREE.Vector3()),thin=size.x<=size.y&&size.x<=size.z?'x':size.y<=size.z?'y':'z';
    const dir=new THREE.Vector3(+(thin==='x'),+(thin==='y'),+(thin==='z')).transformDirection(o.matrixWorld);
    if(dir.dot(box.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld).sub(MASTER_SEAT))<0)dir.negate();
    dir.transformDirection(inverse.copy(o.parent.matrixWorld).invert());
    o.userData.masterInteractive=true;
    const part={mesh:o,ids,base:o.position.clone(),dir,travel:NO_TRAVEL.test(o.name)?0:PRESS_TRAVEL,glows:!NO_GLOW.test(o.name),kick:0,amount:0,material:o.isMesh?o.material:null,lit:false};
    parts.push(part);return part;
  }
  function zone(part,id,box){
    // Keep the part's own footprint so neighbouring keys do not overlap; only its thinnest side is padded, so the zone stands proud.
    const size=box.getSize(new THREE.Vector3()),thin=size.x<=size.y&&size.x<=size.z?'x':size.y<=size.z?'y':'z';
    size[thin]=Math.max(size[thin]+.008,MIN_HIT);
    const hit=new THREE.Mesh(new THREE.BoxGeometry(size.x,size.y,size.z),hitMaterial);
    box.getCenter(hit.position);hit.name='Click zone: '+id;hit.userData.action=id;hit.userData.label=label(id);hit.userData.onPress=()=>{part.kick=1;};
    part.mesh.add(hit);targets.push(hit);
  }
  const wired=[],names=new Set(),named={};
  model.traverse(o=>{
    if(MOVERS.has(o.name))named[o.name]=o;
    const id=CONTROLS[o.name];if(!id||names.has(o.name))return;
    const box=new THREE.Box3();
    for(const m of o.isMesh?[o]:o.children.filter(c=>c.isMesh)){m.geometry.computeBoundingBox();box.union(m.geometry.boundingBox);}
    if(box.isEmpty())return;
    names.add(o.name);wired.push(o.name);
    if(typeof id==='string'){zone(register(o,[id],box),id,box);return;}
    const axis='x',mid=(box.min[axis]+box.max[axis])/2;          // left half, right half (part geometry is in its pivot's frame: x is the car's right)
    const low=box.clone(),high=box.clone(),part=register(o,id,box);low.max[axis]=mid;high.min[axis]=mid;zone(part,id[0],low);zone(part,id[1],high);
  });

  // Parts that follow the car's state. Points and axes are given in the model's own frame (x right, y up, z towards the rear).
  const point=new THREE.Vector3(),q=new THREE.Quaternion();
  const toParent=(o,v,isPoint)=>{inverse.copy(o.parent.matrixWorld).invert();return isPoint?model.localToWorld(v).applyMatrix4(inverse):v.transformDirection(model.matrixWorld).transformDirection(inverse);};
  const group=list=>list.map(n=>named[n]).filter(Boolean).map(o=>({o,position:o.position.clone(),quaternion:o.quaternion.clone()}));
  function slider(list,axis){                       // slide a group along a model-frame direction
    const items=group(list).map(i=>({...i,dir:toParent(i.o,new THREE.Vector3(...axis),false)}));
    return amount=>{for(const i of items)i.o.position.copy(i.position).addScaledVector(i.dir,amount);};
  }
  function swinger(list,pivot,axis){                // swing a group about a model-frame hinge
    const items=group(list).map(i=>({...i,pivot:toParent(i.o,new THREE.Vector3(...pivot),true),axis:toParent(i.o,new THREE.Vector3(...axis),false)}));
    return angle=>{for(const i of items){q.setFromAxisAngle(i.axis,angle);i.o.position.copy(point.copy(i.position).sub(i.pivot).applyQuaternion(q).add(i.pivot));i.o.quaternion.copy(q).multiply(i.quaternion);}};
  }
  function twister(name){                           // turn one part about its own axis (the exported +Y of a lathed part)
    const o=named[name],rest=o?.quaternion.clone();
    return angle=>{if(o)o.quaternion.copy(rest).multiply(q.setFromAxisAngle(Y_AXIS,angle));};
  }
  const shaftBox=new THREE.Box3().setFromObject(named.CONSOLE_shifter_shaft),handleBox=new THREE.Box3().setFromObject(named.CONSOLE_shifter_handle);
  const selectorHinge=model.worldToLocal(shaftBox.getCenter(new THREE.Vector3()));
  selectorHinge.y=model.worldToLocal(new THREE.Vector3(0,shaftBox.min.y,0)).y-.06;
  const selectorLength=Math.max(.12,model.worldToLocal(handleBox.getCenter(new THREE.Vector3())).y-selectorHinge.y);
  const selector=swinger(['CONSOLE_shifter_handle','CONSOLE_shifter_neck','CONSOLE_shifter_shaft','CONSOLE_shifter_button'],selectorHinge.toArray(),[1,0,0]);
  const shiftLamp=slider(['CONSOLE_shift_position_lamp'],[0,0,1]);
  const brake=swinger(['CONSOLE_brake_grip','CONSOLE_brake_button','CONSOLE_brake_stem'],[.105,.468,1.345],[1,0,0]);
  const wiperStalk=swinger(['SHELL_stalk_wiper','SHELL_stalk_wiper_ring'],[-.321,.742,1.095],[0,0,1]);
  const heat=slider(['DASH_lever'],[0,1,0]),volume=twister('DASH_knob_volume');
  const ignition=named.DASH_ignition_lock,ignitionRest=ignition?.quaternion.clone(),ignitionAxis=new THREE.Vector3(0,0,1);
  const key=angle=>{if(ignition)ignition.quaternion.copy(ignitionRest).multiply(q.setFromAxisAngle(ignitionAxis,angle));};
  const shroud=named.WHEEL_column_shroud,shroudRest=shroud?.quaternion.clone();
  const live={shift:0,brake:0,wiper:0,heat:0,key:0,volume:0};
  const ease=(name,goal,dt,rate=10)=>live[name]+=(goal-live[name])*Math.min(1,dt*rate);
  const unwired=Object.keys(CONTROLS).filter(n=>!names.has(n));
  if(unwired.length)console.warn('Master cockpit: parts named in CONTROLS but missing from the model:',unwired.join(', '));

  const defaults={ignition:true,speed:0,rpm:0,gear:'P',steer:0,dimmer:1};
  try{instruments.draw(defaults,0);}catch{/* the first real frame draws it */}
  let displayTimer=1;
  const windshield=createMasterRain(car,MODEL_OFFSET);
  // Replace the authored mirror's reflective box with one live video plane.
  const oldMirror=model.getObjectByName('SHELL_mirror_glass'),mirrorMaterial=new THREE.MeshBasicMaterial({color:0x10151b});
  const mirrorFace=new THREE.Mesh(new THREE.PlaneGeometry(.210,.048),mirrorMaterial);mirrorFace.name='Master live rear-view mirror';car.add(mirrorFace);
  if(oldMirror){car.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(oldMirror);mirrorFace.position.copy(car.worldToLocal(box.getCenter(new THREE.Vector3())));mirrorFace.position.z+=.006;oldMirror.visible=false;}
  else mirrorFace.position.set(0,1.13,-.028);
  const mirrorUV=mirrorFace.geometry.attributes.uv;for(let i=0;i<mirrorUV.count;i++)mirrorUV.setX(i,1-mirrorUV.getX(i));
  let mirrorTexture=null;
  const glovebox=createGloveboxKit({car,targets,hitMaterial,materials:finish.materials,anchors:{freshener_hang:{position:mirrorFace.position.clone().add(new THREE.Vector3(0,-.055,.012)).toArray(),quaternion:[0,0,0,1]}}});
  const gloveDoor=glovebox.nodes.gb_door;
  const latch=model.getObjectByName('DASH_glovebox_latch');
  if(latch){car.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(latch),center=car.worldToLocal(box.getCenter(new THREE.Vector3()));gloveDoor.position.set(center.x,center.y-.115,center.z+.012);}
  else gloveDoor.position.set(.52,.556,-.40);
  gloveDoor.scale.set(.95,.67,.95);
  const gloveboxOpeningTriangles=openMasterGlovebox(model,latch,finish.materials.black);
  if(latch)latch.visible=false;
  const lock=model.getObjectByName('DASH_glovebox_lock');if(lock)lock.visible=false;
  const accessoryHinge=new THREE.Group();accessoryHinge.name='Master accessory clearance hinge';
  accessoryHinge.position.copy(accessoryMount.position).add(new THREE.Vector3(0,.08,0));car.add(accessoryHinge);
  accessoryHinge.attach(accessoryMount);let accessoryLift=0;glovebox.setClearance(()=>accessoryLift);
  // The existing deck modules use the same metre-sized fascia and action IDs.
  const stock=[];model.traverse(o=>{if(/^DASH_(?:radio|cassette|tone|knob)/.test(o.name)){stock.push(o);o.userData.masterInteractive=true;}});
  const radio=model.getObjectByName('DASH_radio_unit')||model.getObjectByName('DASH_knob_volume');
  const deckMount=new THREE.Group();deckMount.name='Master stereo replacement mount';car.add(deckMount);
  if(radio){car.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(radio),center=car.worldToLocal(box.getCenter(new THREE.Vector3()));deckMount.position.set(.095,center.y+.06,box.max.z+.012);}
  else deckMount.position.set(.095,.62,-.29);
  let deck='stock',alpine=null,alpineLoad=null,winamp=null,winampLoad=null,skin=null,spectrumSource=null;
  function syncDeck(){stock.forEach(o=>o.visible=deck==='stock');alpine?.setVisible(deck==='alpine');winamp?.setVisible(deck==='winamp');}
  function setDeck(kind){
    deck=['alpine','winamp'].includes(kind)?kind:'stock';syncDeck();
    if(deck==='stock')return Promise.resolve(deck);
    if(deck==='winamp'){
      winampLoad??=import('./winampDeck.js').then(({createWinampDeck})=>{winamp=createWinampDeck({parent:deckMount,targets,hitMaterial,displays});winamp.setSkin(skin);winamp.setSpectrumSource(spectrumSource);return winamp;}).catch(error=>{winampLoad=null;throw error;});
      return winampLoad.then(()=>{syncDeck();return deck;});
    }
    alpineLoad??=import('./alpineDeck.js').then(({createAlpineDeck})=>{alpine=createAlpineDeck({parent:deckMount,targets,hitMaterial,displays});alpine.setSpectrumSource(spectrumSource);return alpine;}).catch(error=>{alpineLoad=null;throw error;});
    return alpineLoad.then(()=>{syncDeck();return deck;});
  }
  const mapLight=new THREE.PointLight(0xffd9b4,0,1.7,2);mapLight.position.set(.1,1.19,.02);car.add(mapLight);
  const batch=batchMasterStatics(model,[wheel,...bodyMotion.roots,...controlMotion.roots],[...parts.map(p=>p.mesh),...Object.values(named),...stock]);
  const heightProxies=createMasterHeightProxies(model,[wheel,...bodyMotion.roots]);
  function update(s,dt,time){
    wheel.quaternion.copy(wheelRest).multiply(turn.setFromAxisAngle(Y_AXIS,-s.steer*WHEEL_LOCK));
    displayTimer+=dt;if(displayTimer>.10){displayTimer=0;instruments.draw(s,time);}
    // The shroud is a child of the wheel pivot in the file; hold it still while the rim turns.
    if(shroud)shroud.quaternion.copy(turn).invert().multiply(shroudRest);
    // Switches: a click travels in and springs back; a switch whose state is on stays part-way in and lit.
    for(const p of parts){
      const on=p.ids.some(id=>held(s,id));
      p.kick=Math.max(0,p.kick-dt/.16);
      p.amount+=((p.kick>0?1:on?.55:0)-p.amount)*Math.min(1,dt*28);
      if(p.travel)p.mesh.position.copy(p.base).addScaledVector(p.dir,p.travel*p.amount);
      const lit=p.glows&&(on||p.kick>0);
      if(p.material&&lit!==p.lit){p.lit=lit;p.mesh.material=lit?glow(p.material):p.material;}
    }
    const selection=ease('shift',GATE_STEP*Math.max(0,'PRND21'.indexOf(s.gear)),dt);
    selector(Math.asin(Math.min(.65,selection/selectorLength)));shiftLamp(selection);
    brake(ease('brake',s.gear==='P'?0:BRAKE_RELEASED,dt));
    wiperStalk(ease('wiper',-.07*(s.wipers||0),dt));
    heat(ease('heat',.016*Math.max(-1,Math.min(1,((s.setTemp??75)-75)/15)),dt));
    key(ease('key',s.ignition?1.1:0,dt,14));volume(ease('volume',((s.volume??.5)-.5)*4.5,dt));
    bodyMotion.update(s,dt);controlMotion.update(s,dt);windshield.update(s,dt);factoryDisplays.update(s,dt);
    accessoryLift+=((s.glovebox||glovebox.doorAmount()>.02?1:0)-accessoryLift)*Math.min(1,dt*6);
    accessoryHinge.rotation.x=1.3*accessoryLift;
    glovebox.update(s,dt,time);alpine?.update(s,dt,time);winamp?.update(s,dt,time);
    // attach() preserves world scale. Restore authored item scale in its current
    // holder, allowing the shallow tray to compress its contents only while stowed.
    for(const item of Object.values(glovebox.items))item.group.scale.set(1,1,1);
    mapLight.intensity=s.mapLight||s.doorL||s.doorR?1.1:0;
    if(mirrorTexture)mirrorMaterial.color.setScalar(s.mirrorDim?.28:1);
  }
  return{update,setQuality(low){windshield.setQuality(low);},car,displays,accessoryMount,seatCreaseDepth:seatCreases.amount,wheel,wheelGrip,instruments,master:true,wiredControls:wired,glovebox,windshield,mirrorFace,rearViewPosition:new THREE.Vector3(0,1.08,.95),setDeck,
    get deck(){return deck;},setSkin(value){skin=value;winamp?.setSkin(value);},setSpectrumSource(fn){spectrumSource=fn;alpine?.setSpectrumSource(fn);winamp?.setSpectrumSource(fn);},
    alpineDiagnostics:()=>alpine?.diagnostics()||null,winampDiagnostics:()=>winamp?.diagnostics()||null,windshieldDiagnostics:()=>windshield.diagnostics(),
    setMirrorTexture(texture){mirrorTexture=texture;mirrorMaterial.map=texture;mirrorMaterial.color.set(0xffffff);mirrorMaterial.needsUpdate=true;},
    diagnostics:()=>({revision:'master-prebake-1',master:true,controlTargets:targets.length,wiredControls:wired,unwiredControls:unwired,materials:{mappedMeshes:finish.mappedMeshes,glassPanes:finish.glassPanes,authoredMaterials:finish.authoredMaterials,textureSharing,seatCreases:{materials:seatCreases.materials,meshes:seatCreases.meshes,depth:seatCreases.amount.value,size:seatCreaseMap?.image?.width??0},textureScale},batching:batch,heightProxies,motion:bodyMotion.diagnostics(),controlMotion:controlMotion.diagnostics(),displays:factoryDisplays.diagnostics(),gloveboxOpeningTriangles,capabilities:{windshield:true,mirror:true,glovebox:true,headUnits:true,windows:true,tTops:true,doors:bodyMotion.diagnostics().outerDoorSkins===2},factoryMeasured:false})};
}
