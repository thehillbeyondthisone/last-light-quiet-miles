import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {canvasTexture, sevenSegment} from '../z31/visuals.js';
import {WHEEL_LOCK} from '../z31/state.js';

// An independent cabin in the same seated metre space as the full Z31. Scenery
// moves around it; this module loads no authored meshes, PBR maps or targets.
export function createLiteCockpit(scene, targets) {
  const firstTarget=targets.length,car=new THREE.Group();
  car.name='Z31 / XR Lite cabin';scene.add(car);
  const vinyl=new THREE.MeshStandardNodeMaterial({color:0x252d33,roughness:1});
  const dark=new THREE.MeshStandardNodeMaterial({color:0x10191e,roughness:1});
  const trim=new THREE.MeshStandardNodeMaterial({color:0x9c9477,roughness:.8});
  const caps=new THREE.MeshStandardNodeMaterial({color:0x354a4d,roughness:1});
  const invisible=new THREE.MeshBasicNodeMaterial({visible:false});
  const batches=new Map(),transform=new THREE.Object3D();
  function batch(geometry,material,parent=car,position=[0,0,0],rotation=[0,0,0]) {
    transform.position.set(...position);transform.rotation.set(...rotation);transform.updateMatrix();
    const source=geometry.index?geometry.toNonIndexed():geometry.clone();
    source.applyMatrix4(transform.matrix);geometry.dispose();
    if(!batches.has(parent))batches.set(parent,new Map());
    const group=batches.get(parent);if(!group.has(material))group.set(material,[]);
    group.get(material).push(source);
  }
  function box(w,h,d,x,y,z,material=vinyl,parent=car,rotation) {
    batch(new THREE.BoxGeometry(w,h,d),material,parent,[x,y,z],rotation);
  }
  function beam(a,b,width,depth,material=vinyl) {
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),along=end.clone().sub(start);
    const geometry=new THREE.BoxGeometry(width,along.length(),depth);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),along.normalize()));
    batch(geometry,material,car,start.add(end).multiplyScalar(.5).toArray());
  }
  // Low passenger shelf and broad digital cluster preserve the forward view
  // from the established (-.36,1.15,.36) driving position.
  box(1.48,.17,.24,0,.82,-.80);
  box(.79,.035,.20,-.36,1.088,-.77);
  box(.80,.025,.028,-.36,.845,-.598,dark);
  box(.77,.007,.016,-.36,.863,-.574,trim);
  box(.76,.20,.038,-.36,.965,-.652,dark);
  box(.54,.30,.07,.29,.86,-.637,dark);
  box(.53,.012,.015,.29,1.016,-.593,trim);
  box(.24,.36,.43,.12,.57,-.38);
  box(.24,.018,.39,.12,.757,-.38,dark);
  box(1.49,.045,1.86,0,.085,-.04,dark);
  box(1.46,.44,.045,0,.32,-.91,dark);
  box(1.42,.08,.84,0,.70,-1.35);
  for(const side of [-1,1]) {
    box(.075,.55,1.58,side*.77,.42,.02);
    box(.09,.045,1.59,side*.755,.716,.02,dark);
    box(.06,.045,1.34,side*.74,.875,-.02);
    box(.012,.009,1.25,side*.708,.898,-.02,trim);
    beam([side*.733,.905,-.91],[side*.69,1.61,-.52],.041,.047);
    beam([side*.69,1.61,-.52],[side*.72,1.63,.80],.05,.05);
    beam([side*.73,.85,.82],[side*.72,1.63,.80],.065,.065);
    box(.52,.12,.58,side*.37,.32,.37,dark);
    box(.50,.66,.13,side*.37,.70,.74,dark,car,[-.08,0,0]);
    box(.24,.18,.10,side*.37,1.105,.79,dark);
  }
  box(1.40,.045,.075,0,1.61,-.53);
  box(.12,.035,1.30,0,1.64,.12);

  // All control labels share one small opaque atlas and one merged mesh.
  const atlas=canvasTexture(1024,192,(ctx,w,h)=>{
    ctx.fillStyle='#15292a';ctx.fillRect(0,0,w,h);
    ['IGNITION','CRUISE','PARK','RECENTER','LIGHTS','300ZX','Z'].forEach((name,i)=>{
      const x=i%4*256,y=Math.floor(i/4)*96;
      ctx.strokeStyle=i===2?'#bca985':'#5a8e84';ctx.lineWidth=2;ctx.strokeRect(x+8,y+8,240,80);
      ctx.fillStyle=i===2?'#e4c694':'#c5e3c4';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font=`${name==='Z'?66:name==='300ZX'?44:31}px monospace`;ctx.fillText(name,x+128,y+49,224);
    });
  });
  atlas.texture.generateMipmaps=false;atlas.texture.minFilter=THREE.LinearFilter;atlas.texture.anisotropy=1;
  const print=new THREE.MeshBasicNodeMaterial({map:atlas.texture,toneMapped:false});
  function label(index,w,h,x,y,z,parent=car) {
    const geometry=new THREE.PlaneGeometry(w,h),uv=geometry.attributes.uv,col=index%4,row=Math.floor(index/4);
    for(let i=0;i<uv.count;i++)uv.setXY(i,(col*256+1+uv.getX(i)*254)/1024,1-(row*96+1+(1-uv.getY(i))*94)/192);
    batch(geometry,print,parent,[x,y,z]);
  }
  const controls=[['ignition',0,.075,.961],['cruise',1,.29,.961],['park',2,.075,.865],['recenter',3,.29,.865]];
  for(const [action,index,x,y] of controls) {
    box(.188,.075,.016,x,y,-.582,caps);label(index,.179,.067,x,y,-.572);
    const target=new THREE.Mesh(new THREE.BoxGeometry(.192,.081,.026),invisible);
    target.position.set(x,y,-.575);target.userData.action=action;target.name=`XR Lite / ${action}`;car.add(target);targets.push(target);
  }
  label(5,.13,.038,.30,.764,-.572);

  // Rim radius, location and fixed tilt match createXR's wheelPlanePoint math.
  const wheel=new THREE.Group();wheel.name='Z31 / Lite two-spoke wheel';
  wheel.position.set(-.36,.774,-.190);wheel.rotation.x=-.22;car.add(wheel);
  batch(new THREE.TorusGeometry(.19,.018,6,32),dark,wheel);
  box(.31,.066,.037,0,-.012,.006,dark,wheel);
  box(.096,.09,.043,0,-.022,.027,dark,wheel);
  box(.022,.031,.006,0,-.022,.053,trim,wheel);
  label(6,.020,.028,0,-.022,.057,wheel);
  beam([-.36,.68,-.70],[-.36,.774,-.235],.04,.04,dark);
  const wheelGrip=new THREE.Mesh(new THREE.TorusGeometry(.19,.031,6,32),invisible);
  wheelGrip.name='XR Lite / wheel grip';wheelGrip.userData.wheelGrip=true;wheel.add(wheelGrip);

  const screen=canvasTexture(512,192);screen.texture.generateMipmaps=false;
  screen.texture.minFilter=THREE.LinearFilter;screen.texture.anisotropy=1;
  const display=new THREE.Mesh(new THREE.PlaneGeometry(.708,.198),new THREE.MeshBasicNodeMaterial({map:screen.texture,toneMapped:false}));
  display.position.set(-.36,.968,-.630);display.name='Z31 / Lite digital cluster';car.add(display);
  let displayTime=.1,uploads=0,lastDisplay='';
  function draw(state) {
    const speed=Math.round(Math.abs(state.speed||0));
    const key=[speed,state.gear,state.ignition,state.cruise,Math.round((state.rpm||0)/300)].join(':');
    if(key===lastDisplay)return;lastDisplay=key;
    const c=screen.ctx,on=!!state.ignition;c.fillStyle='#071716';c.fillRect(0,0,512,192);
    c.strokeStyle='#224f42';c.lineWidth=2;c.strokeRect(7,7,498,178);
    c.fillStyle=on?'#87c799':'#476454';c.font='16px monospace';c.fillText('NISSAN',22,30);c.fillText('300ZX / DIGITAL',299,30);
    sevenSegment(c,String(speed).padStart(3,'0'),25,45,96,on?'#a6f1a7':'#315b45');
    c.fillStyle=on?'#a6f1a7':'#436e51';c.font='19px monospace';c.fillText('km/h',249,137);
    c.font='58px monospace';c.fillText(state.gear||'P',344,112);
    c.fillStyle=state.cruise?'#b3efbc':'#587466';c.font='17px monospace';c.fillText(state.cruise?'CRUISE ON':state.parked?'PARKED':'MANUAL',334,142);
    c.fillStyle=on?'#89b69a':'#456757';c.font='15px monospace';c.fillText(on?'IGNITION ON':'IGNITION OFF',23,170);
    const rpm=Math.min(18,Math.round((state.rpm||0)/350));
    for(let i=0;i<18;i++){c.fillStyle=on&&i<rpm?'#8acda7':'#183b30';c.fillRect(218+i*12,157,8,13);}
    screen.texture.needsUpdate=true;uploads++;
  }
  let batchCount=0,triangles=0;
  for(const [parent,materials] of batches)for(const [material,geometries] of materials){
    const geometry=mergeGeometries(geometries,false);geometries.forEach(g=>g.dispose());geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,material);mesh.name=`XR Lite / cabin batch ${batchCount++}`;parent.add(mesh);triangles+=geometry.attributes.position.count/3;
  }
  triangles+=display.geometry.index.count/3;
  function update(state,dt) {
    wheel.rotation.z=-(state.steer||0)*WHEEL_LOCK;displayTime+=dt;
    if(displayTime>=.1){displayTime=0;draw(state);}
  }
  draw({speed:0,gear:'P',ignition:false,cruise:false,parked:true,rpm:0});
  return {car,wheel,wheelGrip,update,diagnostics:()=>({mode:'xr-lite',draws:batchCount+1,triangles,controlTargets:targets.length-firstTarget,
    displayUploads:uploads,displayHz:10,wheelDiameterMeters:.416,seatMeters:[-.36,1.15,.36],textures:2,authoredGeometryBytes:0,reflectionPasses:0})};
}
