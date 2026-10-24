import * as THREE from 'three/webgpu';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {canvasTexture,beam,seeded,glowTexture,glow} from './visuals.js';
import {createZ31Instruments} from './z31Instruments.js';
import {createCockpitMaterials,applyMetricUV} from './cockpitMaterials.js';
import driverGeometry from './authored/driverGeometry.json';
import {WHEEL_LOCK,GEARS,reception,createState} from './state.js';

export function createCockpit(scene,targets){
  const car=new THREE.Group();car.name='1984 Z31 Anniversary automatic - reference refined';scene.add(car);
  const random=seeded(1984),staticParts=new Map();
  const {vinyl,leather,plastic,graphite,silver,gold,black,carpet,buttonCap,quiltMat,gaugeGlass}=createCockpitMaterials();
  const authoredMaterials={vinyl,leather,plastic,graphite,black,quiltMat,silver};
  function authored(name,parent=car){
    const data=driverGeometry.meshes[name],g=new THREE.BufferGeometry();
    for(const [attribute,size] of [['position',3],['normal',3],['uv',2]])g.setAttribute(attribute,new THREE.Float32BufferAttribute(data[attribute],size));
    g.setIndex(data.index);g.computeBoundingSphere();const m=new THREE.Mesh(g,authoredMaterials[data.material]);m.name=name;return add(m,parent);
  }
  const paint=new THREE.MeshStandardMaterial({color:0x879396,roughness:.26,metalness:.8});
  const hitMaterial=new THREE.MeshBasicMaterial({visible:false});
  // Factory print is one atlas, then merged by material. No per-letter meshes.
  const atlas=canvasTexture(2048,1024),atlasMaterial=new THREE.MeshBasicMaterial({map:atlas.texture,transparent:true,alphaTest:.15,toneMapped:false,depthWrite:false});let atlasIndex=0;
  function add(mesh,parent=car,merge=true){
    if(mesh.material.userData.metricUV)applyMetricUV(mesh.geometry);
    if(merge&&parent===car){mesh.updateMatrix();const g=(mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()).applyMatrix4(mesh.matrix);if(!staticParts.has(mesh.material))staticParts.set(mesh.material,[]);staticParts.get(mesh.material).push(g);mesh.geometry.dispose();}else parent.add(mesh);return mesh;
  }
  function box(w,h,d,x,y,z,mat=plastic,parent=car,round=0,merge=true){const mesh=new THREE.Mesh(round?new RoundedBoxGeometry(w,h,d,2,Math.min(round,Math.min(w,h,d)/2)):new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);return add(mesh,parent,merge);}
  function plate(text,x,y,z,w,h,fg='#aaaead',bg=null,parent=car){
    const index=atlasIndex++,col=index%8,row=Math.floor(index/8),cx=col*256,cy=row*64;
    if(index>=128)throw new Error('Cockpit label atlas exhausted');
    const c=atlas.ctx;c.clearRect(cx,cy,256,64);if(bg){c.fillStyle=bg;c.fillRect(cx,cy,256,64);}c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';c.font='42px Arial, sans-serif';c.save();c.translate(cx+128,cy+32);const printScale=4*h/w;c.scale(printScale,1);c.fillText(text,0,0,240/printScale);c.restore();
    const g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,(cx+uv.getX(i)*256)/2048,1-(cy+(1-uv.getY(i))*64)/1024);
    const p=new THREE.Mesh(g,atlasMaterial);p.position.set(x,y,z);parent.add(p);p.userData.factoryPrint=true;return p;
  }
  function shape(points){const s=new THREE.Shape();points.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));s.closePath();return s;}
  function roundedShape(points,radius=.009){
    const s=new THREE.Shape();points.forEach(([x,y],i)=>{const before=points[(i+points.length-1)%points.length],after=points[(i+1)%points.length];const a=new THREE.Vector2(before[0]-x,before[1]-y),b=new THREE.Vector2(after[0]-x,after[1]-y);a.setLength(Math.min(radius,a.length()/3));b.setLength(Math.min(radius,b.length()/3));i?s.lineTo(x+a.x,y+a.y):s.moveTo(x+a.x,y+a.y);s.quadraticCurveTo(x,y,x+b.x,y+b.y);});s.closePath();return s;
  }
  function polygon(points,depth,x,y,z,mat=plastic,parent=car,bevel=.002){
    const g=new THREE.ExtrudeGeometry(shape(points),{depth,bevelEnabled:bevel>0,bevelSegments:2,steps:1,bevelSize:bevel,bevelThickness:bevel,curveSegments:4});
    const m=new THREE.Mesh(g,mat);m.position.set(x,y,z);return add(m,parent);
  }
  // Rounded trim strip from a to b; its broad face turns toward `inward` (a cabin-facing hint).
  function trim(a,b,width,depth,mat,inward,round=.012){
    const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),along=B.clone().sub(A),length=along.length();along.normalize();
    const n=new THREE.Vector3(...inward);n.addScaledVector(along,-n.dot(along)).normalize();const across=new THREE.Vector3().crossVectors(along,n);
    const m=new THREE.Mesh(new RoundedBoxGeometry(width,length,depth,2,Math.min(round,width/2,depth/2)),mat);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across,along,n));m.position.copy(A).add(B).multiplyScalar(.5);return add(m);
  }
  function slab(w,h,d,x,y,z,rx,ry,rz,mat,round=.01,parent=car){const m=new THREE.Mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(round,w/2,h/2,d/2)),mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);return add(m,parent);}
  function control(id,text,x,y,z,w=.052,h=.023,parent=car,{face=graphite,minW=.045,minH=.032}={}){
    const unit=new THREE.Group();unit.position.set(x,y,z);parent.add(unit);
    box(w+.005,h+.005,.010,0,0,-.004,black,unit,.002,false);
    box(w,h,.008,0,0,.001,face,unit,.0015,false);
    const hit=box(Math.max(w,minW),Math.max(h,minH),.013,0,0,.003,hitMaterial,unit,0,false);hit.userData.action=id;targets.push(hit);
    if(text)plate(text,0,0,.0055,w*.91,h*.67,'#bdc0b7',null,unit);return unit;
  }
  function hitBox(id,w,h,d,x,y,z,parent=car){const hit=box(w,h,d,x,y,z,hitMaterial,parent,0,false);hit.userData.action=id;targets.push(hit);return hit;}
  // Knob with an optional single action, or [down,up] actions on its left/right halves, and an
  // indicator line that rotates with its value (see `dials`).
  const dials=[];
  function knob(x,y,z,r=.014,mat=graphite,parent=car,action=null,value=null){
    const m=new THREE.Mesh(applyMetricUV(new THREE.CylinderGeometry(r,r,.016,24)),mat);m.rotation.x=Math.PI/2;m.position.set(x,y,z);parent.add(m);
    // Half targets are shallow plates on the knob face, so angled rays from the seat do not
    // clip the neighbouring half first.
    if(Array.isArray(action)){const w=Math.max(r+.006,.011);hitBox(action[0],w,r*2+.012,.004,x-w/2,y,z+.009,parent);hitBox(action[1],w,r*2+.012,.004,x+w/2,y,z+.009,parent);}
    else if(action)hitBox(action,r*2+.012,r*2+.012,.022,x,y,z,parent);
    for(let i=0;i<12;i++){const a=i*Math.PI/6;box(.0010,.003,.008,x+Math.sin(a)*r,y+Math.cos(a)*r,z-.002,graphite,parent,0,false);}
    if(value){const pivot=new THREE.Group();pivot.position.set(x,y,z+.0085);pivot.userData.dynamic=true;parent.add(pivot);const mark=new THREE.Mesh(new THREE.PlaneGeometry(Math.max(.0012,r*.14),r*.8),indicatorMaterial);mark.position.y=r*.5;pivot.add(mark);dials.push({pivot,value});}
    return m;
  }
  const indicatorMaterial=new THREE.MeshBasicMaterial({color:0xe8e4d4,toneMapped:false});
  // Broad, low passenger shelf and closed carpeted firewall/footwells.
  authored('continuous_padded_dash');
  box(1.47,.54,.075,0,.357,-.886,carpet,car,.012);
  box(1.49,.038,1.88,0,.076,-.065,carpet,car,.007);
  box(.55,.010,.59,-.38,.101,-.195,carpet,car,.006);
  box(.55,.010,.59,.46,.101,-.195,carpet,car,.006);
  // Long narrow demister grille, visibly recessed into the top shelf.
  box(.91,.004,.045,.07,1.005,-.878,black,car,.003);
  for(let n=0;n<5;n++)box(.905,.002,.002,.07,1.009,-.896+n*.009,graphite);
  for(let n=0;n<14;n++)box(.002,.003,.038,-.363+n*.066,1.008,-.878,graphite);
  for(let side of [-1,1]){box(.075,.008,.040,side*.644,1.002,-.87,black);for(let k=0;k<4;k++)box(.064,.004,.002,side*.644,1.007,-.886+k*.010,graphite);}
  // Tapered hood with a true recess and beveled lip, rather than a flat rectangle.
  const outer=[[-.399,-.158],[.398,-.158],[.385,-.073],[.334,.070],[.254,.156],[-.252,.156],[-.337,.098],[-.388,-.008]];
  const inner=[[-.370,-.139],[.370,-.139],[.356,-.061],[.308,.057],[.231,.132],[-.229,.132],[-.314,.082],[-.360,-.012]];
  authored('rolled_cluster_cowl');
  polygon(inner,.006,-.36,.963,-.649,black,car,0);
  const instruments=createZ31Instruments(),faceGeometry=new THREE.ShapeGeometry(roundedShape(inner,.006)),uv=faceGeometry.attributes.uv,positions=faceGeometry.attributes.position;
  for(let i=0;i<uv.count;i++)uv.setXY(i,(positions.getX(i)+.370)/.740,(positions.getY(i)+.139)/.271);
  const dashMaterial=new THREE.MeshBasicMaterial({map:instruments.texture,toneMapped:false}),dashScreen=new THREE.Mesh(faceGeometry,dashMaterial);dashScreen.position.set(-.36,.963,-.638);dashScreen.name='Reference-layout Z31 digital instruments';car.add(dashScreen);
  const cover=new THREE.Mesh(faceGeometry.clone(),gaugeGlass);cover.name='Gauge protective glass';cover.position.copy(dashScreen.position);cover.position.z+=.003;car.add(cover);
  // Bottom sill is charcoal, with a narrow muted metal edge and trip knobs.
  box(.749,.020,.036,-.36,.800,-.606,graphite,car,.005);
  box(.745,.002,.007,-.36,.808,-.586,silver);
  // Trip knobs: left switches trip A/B, right resets the shown trip.
  knob(-.068,.821,-.602,.006,black,car,'tripMode');knob(-.041,.821,-.602,.006,black,car,'trip');
  // Vent louvres are one instanced mesh; each vent opens/closes by rotating its slats.
  const slats=[];function slat(vent,w,h,d,x,y,z){slats.push({vent,w,h,d,x,y,z});}
  // Left slatted vent and the compact factory switch pod.
  box(.088,.193,.060,-.777,.926,-.605,plastic,car,.008);
  box(.068,.083,.014,-.777,.979,-.566,black,car,.003);
  for(let n=0;n<6;n++)slat('ventL',.062,.003,.010,-.777,.944+n*.013,-.552);
  for(let n=0;n<3;n++)box(.002,.077,.009,-.801+n*.024,.979,-.550,graphite);
  hitBox('ventL',.070,.085,.02,-.777,.979,-.55);
  const pod=new THREE.Group();pod.position.set(-.747,.836,-.554);car.add(pod);
  box(.060,.167,.038,0,0,-.013,plastic,pod,.006,false);
  control('lights','◐',0,.061,.010,.043,.026,pod);
  control('hazards','△',0,.021,.010,.043,.026,pod);
  control('wipers','WIPE',0,-.020,.010,.043,.025,pod);
  control('dimmer','DIM',0,-.060,.010,.043,.023,pod);
  // Reference two-spoke wheel: broad tapered wings and recessed central horn pad.
  const wheel=new THREE.Group();wheel.position.set(-.36,.774,-.190);wheel.rotation.x=-.22;wheel.name='Z31 two-spoke audio cruise wheel';car.add(wheel);
  authored('wheel_oval_grip',wheel);authored('wheel_swept_hub',wheel);authored('wheel_padded_horn',wheel);
  // Rim grab zone for desktop drag-steering (not a switch, so not in `targets`).
  const wheelGrip=new THREE.Mesh(new THREE.TorusGeometry(.19,.03,6,40),hitMaterial);wheelGrip.name='Wheel rim grab zone';wheelGrip.userData.wheelGrip=true;wheel.add(wheelGrip);
  const seam=new THREE.Mesh(new THREE.TorusGeometry(.1915,.00065,4,112),graphite);seam.position.z=-.0105;wheel.add(seam);
  for(const side of [-1,1]){
    const rail=box(.028,.156,.004,side*.126,-.008,.047,black,wheel,.003,false);rail.rotation.z=side*.16;
    const edge=beam([side*.091,.075,.049],[side*.110,-.070,.049],.0011,silver,wheel);edge.name='Narrow switch wing trim';
  }

  // Three factory switch assemblies on each wing. Volume rocker has two hits.
  control('tape','',-.126,.030,.050,.024,.016,wheel,{face:buttonCap,minW:.032,minH:.028});
  control('seek','',-.138,-.024,.050,.024,.016,wheel,{face:buttonCap,minW:.032,minH:.028});
  control('volDown','',-.155,-.077,.050,.011,.017,wheel,{face:buttonCap,minW:.018,minH:.028});
  control('volUp','',-.137,-.077,.050,.011,.017,wheel,{face:buttonCap,minW:.018,minH:.028});
  plate('SW PLAY',-.126,.047,.058,.033,.008,'#bfc3ba',null,wheel);
  plate('FM/AM SCAN',-.136,-.005,.058,.039,.007,'#bfc3ba',null,wheel);plate('VOLUME',-.148,-.059,.058,.033,.007,'#bfc3ba',null,wheel);
  control('cruise','',.126,.030,.050,.024,.016,wheel,{face:buttonCap,minW:.032,minH:.028});
  control('cruiseCancel','',.138,-.024,.050,.024,.016,wheel,{face:buttonCap,minW:.032,minH:.028});
  control('cruiseSet','',.148,-.077,.050,.024,.016,wheel,{face:buttonCap,minW:.032,minH:.028});
  plate('RESUME',.126,.048,.058,.034,.008,'#bfc3ba',null,wheel);plate('CANCEL',.138,-.005,.058,.034,.008,'#bfc3ba',null,wheel);plate('SET',.148,-.058,.058,.027,.008,'#bfc3ba',null,wheel);
  box(.030,.034,.002,0,-.024,.088,silver,wheel,.001,false);
  box(.026,.030,.002,0,-.024,.090,new THREE.MeshStandardMaterial({color:0x362016,roughness:.29,metalness:.3}),wheel,.001,false);
  plate('Z',0,-.024,.092,.021,.024,'#c3aa72',null,wheel);
  const horn=box(.074,.077,.015,0,-.024,.086,hitMaterial,wheel,0,false);horn.userData.action='horn';targets.push(horn);

  beam([-.36,.68,-.70],[-.36,.774,-.235],.022,black,car);
  box(.167,.061,.215,-.36,.739,-.373,leather,car,.013);
  const ignition=new THREE.Group();ignition.position.set(-.081,.770,-.418);car.add(ignition);
  const keyHole=new THREE.Mesh(new THREE.CylinderGeometry(.020,.020,.012,24),silver);keyHole.rotation.x=Math.PI/2;ignition.add(keyHole);
  box(.026,.019,.021,.003,-.002,.020,graphite,ignition,.003,false);
  const key=box(.026,.020,.011,.003,-.002,.034,black,ignition,.003,false),keyHit=box(.062,.044,.020,.003,-.002,.030,hitMaterial,ignition,0,false);keyHit.userData.action='ignition';targets.push(keyHit);
  // Anniversary twin auxiliary instruments, verified from close photographs.
  const roundGauges=canvasTexture(1024,512,null,{willReadFrequently:true}),roundCovers=[];
  // Preserve filtered static faces; a moving needle avoids canvas/mipmap work on steering.
  const pointerShape=new THREE.Shape();pointerShape.moveTo(-.00062,0);pointerShape.lineTo(.00062,0);pointerShape.lineTo(.00062,.023);pointerShape.lineTo(-.00062,.023);pointerShape.closePath();
  const accelerationPointer=new THREE.Mesh(new THREE.ShapeGeometry(pointerShape),new THREE.MeshBasicMaterial({color:0x244535,toneMapped:false}));
  accelerationPointer.name='Anniversary lateral acceleration needle';accelerationPointer.position.set(.134,.96262,-.646);car.add(accelerationPointer);
  // Compass: needle points to the car's heading on the fixed N/E/S/W card.
  const compassShape=new THREE.Shape();compassShape.moveTo(-.0016,0);compassShape.lineTo(.0016,0);compassShape.lineTo(0,.031);compassShape.closePath();
  const compassPointer=new THREE.Mesh(new THREE.ShapeGeometry(compassShape),new THREE.MeshBasicMaterial({color:0x5a2a22,toneMapped:false}));
  compassPointer.name='Anniversary compass heading needle';compassPointer.position.set(.255,.962,-.646);car.add(compassPointer);
  const roundMaterial=new THREE.MeshBasicMaterial({map:roundGauges.texture,toneMapped:false});
  function drawRoundGauges(s){
    const c=roundGauges.ctx;c.fillStyle='#050b08';c.fillRect(0,0,1024,512);
    for(let dial=0;dial<2;dial++){
      const cx=256+512*dial,cy=252;c.fillStyle='#101d17';c.beginPath();c.arc(cx,cy,230,0,Math.PI*2);c.fill();
      const ink=s.ignition?'#71d49b':'#244535';c.strokeStyle=ink;c.fillStyle=ink;c.lineWidth=3;c.beginPath();c.arc(cx,cy,216,0,Math.PI*2);c.stroke();
      c.font='26px Arial';c.textAlign='center';c.textBaseline='middle';
      if(dial===0){
        for(let i=0;i<=20;i++){const a=Math.PI+i*Math.PI/20,r=i%5?196:187;c.beginPath();c.moveTo(cx+Math.cos(a)*r,cy+Math.sin(a)*r);c.lineTo(cx+Math.cos(a)*209,cy+Math.sin(a)*209);c.stroke();}
        c.fillText('0',cx,cy-158);c.fillText('0.5',cx-164,cy+16);c.fillText('0.5',cx+164,cy+16);

        c.font='18px Arial';c.fillText('ACCELERATION',cx,cy+15);c.strokeRect(cx-73,cy+94,146,57);c.font='36px monospace';c.fillText(s.ignition?(s.mpg>=1?String(Math.round(s.mpg)):'--'):'',cx-22,cy+126);c.font='22px Arial';c.fillText('MPG',cx+42,cy+126);
      }else{
        for(let i=0;i<32;i++){const a=i*Math.PI/16,r=i%4?184:128;c.lineWidth=i%4?2:4;c.beginPath();c.moveTo(cx+Math.cos(a)*r,cy+Math.sin(a)*r);c.lineTo(cx+Math.cos(a)*205,cy+Math.sin(a)*205);c.stroke();if(i%4===0){c.beginPath();c.moveTo(cx,cy);c.lineTo(cx+Math.cos(a)*115,cy+Math.sin(a)*115);c.stroke();}}
        c.font='32px Arial';[['N',0,-170],['E',170,0],['S',0,170],['W',-170,0]].forEach(([t,x,y])=>c.fillText(t,cx+x,cy+y));c.fillText('N',cx,cy);
      }
    }
    roundGauges.texture.needsUpdate=true;
  }
  for(const [dial,x] of [.134,.255].entries()){
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.054,.0045,12,48),plastic);ring.position.set(x,.962,-.608);car.add(ring);
    const bowl=new THREE.Mesh(new THREE.CylinderGeometry(.049,.038,.059,40,1,true),black);bowl.rotation.x=Math.PI/2;bowl.position.set(x,.962,-.640);car.add(bowl);
    const g=new THREE.CircleGeometry(.0395,64);for(let i=0;i<g.attributes.uv.count;i++)g.attributes.uv.setX(i,(g.attributes.uv.getX(i)+dial)/2);
    const face=new THREE.Mesh(g,roundMaterial);face.position.set(x,.962,-.649);add(face);
    const glassCover=new THREE.Mesh(new THREE.CircleGeometry(.041,64),gaugeGlass);glassCover.position.set(x,.962,-.638);car.add(glassCover);roundCovers.push(glassCover);
  }

  for(const x of [.044,.352]){box(.049,.127,.013,x,.960,-.614,black,car,.003);for(let n=0;n<8;n++)slat('ventC',.044,.003,.008,x,.906+n*.015,-.604);box(.011,.005,.008,x,.949,-.598,plastic,car,.001);hitBox('ventC',.050,.120,.02,x,.960,-.600);}
  // Narrow sloped center stack: HVAC above, period radio and cassette below.
  const stack=new THREE.Group();stack.position.set(.202,.738,-.571);stack.rotation.x=-.24;car.add(stack);
  authored('stack_molded_surround',stack);
  box(.268,.310,.013,0,0,-.007,black,stack,.004,false);
  // Factory HVAC face: two mode keys, four fan switches, SET/AMB windows and clock.
  box(.256,.143,.011,0,.077,.009,graphite,stack,.004,false);
  control('climateAuto','AUTO',-.105,.115,.028,.036,.023,stack,{face:buttonCap,minW:.040,minH:.030});
  control('defrost','',-.063,.115,.024,.038,.023,stack,{face:buttonCap,minW:.038,minH:.030});plate('DEMIST',-.063,.119,.029,.034,.007,'#303a37',null,stack);plate('DEF',-.063,.111,.029,.030,.007,'#303a37',null,stack);
  for(let n=0;n<4;n++){const x=-.115+n*.023;plate(['OFF','LO','HI','REC'][n],x,.080,.029,.019,.007,'#b9bfb6',null,stack);control(['fanOff','fanLo','fanHi','recirc'][n],'',x,.059,.026,.012,.018,stack,{face:buttonCap,minW:.021,minH:.028});}
  // Live climate readout: temperature bar, SET point, outside (AMB) air, fan and mode.
  const climate=canvasTexture(512,384);
  function drawClimate(s){
    const c=climate.ctx,w=512,h=384,on=s.ignition;c.fillStyle='#193126';c.fillRect(0,0,w,h);c.strokeStyle='#b3b8ac';c.lineWidth=3;c.strokeRect(8,8,w-16,h-16);c.strokeRect(70,20,183,154);c.strokeRect(70,191,183,172);c.strokeRect(268,20,224,343);
    const hot=Math.round((s.setTemp-65)/20*18);for(let i=0;i<18;i++){const lit=on&&17-i<hot;c.fillStyle=i<8?(lit?'#e0705a':'#4a3530'):(lit?'#6fd0d6':'#2b4446');c.fillRect(26,31+i*17,23,10);}
    c.fillStyle='#b8c2ae';c.font='22px Arial';c.textAlign='center';c.fillText('H',38,24);c.fillText('C',38,378);c.fillText('SET',160,159);c.fillText('AMB',160,349);
    c.font='67px monospace';c.fillStyle=on?'#71ad77':'#2c4a33';c.fillText(on?String(s.setTemp):'',160,116);c.fillText(on?String(Math.round(s.ambient)):'',160,298);
    c.font='18px Arial';c.fillStyle=on?'#8fd09a':'#365943';c.fillText('AIR FLOW',380,220);
    if(on){for(let i=0;i<3;i++){c.fillStyle=i<s.fan?'#8fd09a':'#2b4a35';c.fillRect(312+i*40,250-i*14,30,30+i*14);}
      c.font='24px Arial';c.fillText(s.climateAuto?'AUTO':'MANUAL',380,70);c.fillText(s.defrost?'DEF':s.recirc?'REC':'FRESH',380,120);c.fillText(`IN ${Math.round(s.cabinTemp)}°`,380,170);
      c.font='18px Arial';c.fillText(['FAN OFF','FAN LO','FAN MID','FAN HI'][s.fan],380,330);}
    climate.texture.needsUpdate=true;
  }
  const climateFace=new THREE.Mesh(new THREE.PlaneGeometry(.098,.073),new THREE.MeshBasicMaterial({map:climate.texture,toneMapped:false}));climateFace.position.set(.010,.099,.023);stack.add(climateFace);
  box(.008,.074,.007,-.047,.099,.023,black,stack,.001,false);plate('SET',-.047,.110,.028,.019,.006,'#b3b7ae',null,stack);plate('TEMP',-.047,.097,.028,.022,.006,'#b3b7ae',null,stack);
  control('tempUp','',-.047,.136,.026,.009,.011,stack,{face:buttonCap,minW:.018,minH:.018});control('tempDown','',-.047,.064,.026,.009,.011,stack,{face:buttonCap,minW:.018,minH:.018});
  // Clock: real local time (12/24 h), or elapsed driving time after SELECT.
  const clock=canvasTexture(256,96);
  function drawClock(text){const c=clock.ctx;c.fillStyle='#a79e75';c.fillRect(0,0,256,96);c.fillStyle='#202923';c.font=`${text.length>5?50:62}px monospace`;c.textAlign='center';c.fillText(text,128,72);clock.texture.needsUpdate=true;}
  box(.061,.032,.007,.092,.116,.018,black,stack,.003,false);
  const clockFace=new THREE.Mesh(new THREE.PlaneGeometry(.054,.023),new THREE.MeshBasicMaterial({map:clock.texture,toneMapped:false}));clockFace.position.set(.092,.116,.023);stack.add(clockFace);
  plate('SELECT',.075,.085,.027,.028,.007,'#b3b7ae',null,stack);plate('RESET',.112,.085,.027,.025,.007,'#b3b7ae',null,stack);
  control('clockMode','',.074,.071,.022,.014,.010,stack,{face:buttonCap,minW:.024,minH:.018});control('clockReset','',.114,.071,.022,.007,.010,stack,{face:buttonCap,minW:.020,minH:.018});
  plate('MANUAL DEF',.036,.145,.026,.077,.006,'#a5aba2',null,stack);
  // Factory stereo assembly: transport keys at the top, tape slot to the left,
  // a central metal volume knob, tuner to the right, and tone controls below.
  // It is its own group so the Alpine CDA-7894 (alpineDeck.js) can be fitted in its place.
  const stockDeck=new THREE.Group();stockDeck.name='Factory stereo';stack.add(stockDeck);const stockFirstTarget=targets.length;
  box(.256,.145,.012,0,-.086,.011,graphite,stockDeck,.004,false);box(.248,.137,.006,0,-.086,.020,black,stockDeck,.002,false);
  // Transport keys: FF/REW wind 15 s, APS returns to the start of the program, STOP/EJ stops
  // then ejects (swaps cassettes), PRO toggles repeat.
  for(let n=0;n<5;n++){const x=-.110+n*.028;control(['tapeFF','tapeRew','tapeAps','tapeStop','repeat'][n],'',x,-.040,.026,.025,.020,stockDeck,{face:buttonCap,minW:.026,minH:.022});plate(String(n+1),x,-.037,.031,.020,.006,'#303b37',null,stockDeck);plate(['FF','REW','APS','STOP/EJ','PRO'][n],x,-.045,.031,.023,.0045,'#303b37',null,stockDeck);}
  const tapeDisplay=canvasTexture(512,128),tapePlane=new THREE.Mesh(new THREE.PlaneGeometry(.087,.021),new THREE.MeshBasicMaterial({map:tapeDisplay.texture,toneMapped:false}));tapePlane.position.set(.067,-.046,.028);tapePlane.name='Period green tuner readout';stockDeck.add(tapePlane);
  // Cassette door: pressing it ejects and loads the other cassette.
  box(.087,.023,.009,-.070,-.084,.025,black,stockDeck,.002,false);plate('AUTO REVERSE',-.070,-.084,.031,.078,.006,'#929c8c',null,stockDeck);hitBox('swapTape',.072,.024,.016,-.074,-.084,.030,stockDeck);
  control('tape','',-.013,-.084,.028,.012,.024,stockDeck,{face:buttonCap,minW:.024,minH:.032});plate('PLAY',-.013,-.064,.035,.024,.006,'#b9bfb6',null,stockDeck);
  knob(.022,-.084,.035,.015,silver,stockDeck,['volDown','volUp'],s=>s.volume*2-1);plate('SW · VOL',.026,-.062,.035,.052,.007,'#b9bfb6',null,stockDeck);
  control('seek','',.073,-.085,.028,.052,.009,stockDeck,{face:buttonCap,minW:.040,minH:.018});plate('MANUAL',.073,-.071,.032,.052,.007,'#b9bfb6',null,stockDeck);plate('SCAN',.073,-.102,.031,.041,.006,'#b9bfb6',null,stockDeck);
  control('volDown','−',.048,-.113,.028,.018,.012,stockDeck,{face:buttonCap,minW:.024,minH:.018});control('volUp','+',.075,-.113,.028,.018,.012,stockDeck,{face:buttonCap,minW:.024,minH:.018});
  box(.016,.044,.007,.113,-.091,.026,graphite,stockDeck,.002,false);control('tuneUp','',.113,-.078,.032,.010,.016,stockDeck,{face:buttonCap,minW:.016,minH:.022});control('tuneDown','',.113,-.104,.032,.010,.016,stockDeck,{face:buttonCap,minW:.016,minH:.022});
  for(let n=0;n<5;n++){const x=-.113+n*.021;control(['band','dx','dolby','metal','defeat'][n],'',x,-.137,.025,.013,.016,stockDeck,{face:buttonCap,minW:.019,minH:.020});plate(['FM/AM','DX','DOLBY','METAL','DEFEAT'][n],x,-.124,.031,.021,.0045,'#aeb5aa',null,stockDeck);}
  const tone=[['bassDown','bassUp',s=>s.bass/5],['trebleDown','trebleUp',s=>s.treble/5],['balL','balR',s=>s.balance/5],['fadeF','fadeR',s=>s.fader/5]];
  for(let n=0;n<4;n++){const x=.025+n*.025;knob(x,-.139,.031,.0045,silver,stockDeck,tone[n].slice(0,2),tone[n][2]);plate(['BASS','TREB','BAL','FAD'][n],x,-.125,.031,.023,.005,'#aeb5aa',null,stockDeck);}
  box(.236,.0015,.003,0,-.153,.026,silver,stockDeck);plate('OUTPUT 80 WATTS',.070,-.153,.030,.079,.005,'#afb7ad',null,stockDeck);
  const stockTargets=targets.slice(stockFirstTarget);

  const spools=[]; // Factory tape slot is closed; no exposed cassette reels.
  // Glove-box seam, latch and passenger rectangular vent.
  // Tilt-out glove bin hinged at its lower edge; the spare cassette inside swaps tapes.
  box(.389,.209,.015,.551,.761,-.665,black,car,.008);
  const glovebox=new THREE.Group();glovebox.position.set(.551,.666,-.646);glovebox.name='Glove bin';car.add(glovebox);
  box(.374,.194,.016,0,.097,-.008,vinyl,glovebox,.006);
  box(.061,.012,.017,.001,.175,.006,graphite,glovebox,.003);
  const binLining=new THREE.MeshStandardMaterial({color:0x1d1f22,roughness:.9});
  box(.35,.008,.13,0,.012,-.08,binLining,glovebox);box(.35,.10,.008,0,.06,-.145,binLining,glovebox);for(const x of [-.172,.172])box(.006,.12,.13,x,.07,-.08,binLining,glovebox);
  const cassette=new THREE.Group();cassette.position.set(-.06,.03,-.055);cassette.rotation.x=-1.25;glovebox.add(cassette);
  box(.102,.064,.012,0,0,0,new THREE.MeshStandardMaterial({color:0x2f3a40,roughness:.35,transparent:false}),cassette,.002);
  const cassetteLabel=canvasTexture(256,128);const cassetteFace=new THREE.Mesh(new THREE.PlaneGeometry(.088,.038),new THREE.MeshBasicMaterial({map:cassetteLabel.texture,toneMapped:false}));cassetteFace.position.set(0,.006,.0065);cassette.add(cassetteFace);
  function drawCassette(name){const c=cassetteLabel.ctx;c.fillStyle='#d9d1b8';c.fillRect(0,0,256,128);c.fillStyle='#b8452f';c.fillRect(0,0,256,18);c.fillStyle='#2a2622';c.font='22px Arial';c.textAlign='center';c.fillText(name,128,64,236);c.font='14px Arial';c.fillText('SIDE A',128,100);cassetteLabel.texture.needsUpdate=true;}
  hitBox('swapTape',.11,.075,.03,0,0,.004,cassette);hitBox('glovebox',.10,.03,.03,.001,.175,.012,glovebox);
  box(.067,.125,.018,.704,.951,-.611,black,car,.003);for(let n=0;n<8;n++)slat('ventR',.059,.003,.011,.704,.899+n*.014,-.595);hitBox('ventR',.068,.125,.02,.704,.951,-.594);
  // Narrow automatic tunnel and lever; dark trim replaces decorative gold strips.
  authored('curved_console_tunnel');
  box(.262,.014,.840,.188,.476,.071,graphite,car,.010);
  box(.250,.008,.819,.188,.486,.075,plastic,car,.006);
  authored('console_waterfall');
  box(.231,.009,.076,.188,.510,-.389,black,car,.004);
  box(.165,.023,.220,.183,.509,-.141,graphite,car,.004);
  box(.153,.005,.207,.183,.524,-.141,silver,car,.002);
  box(.142,.008,.195,.183,.530,-.141,black,car,.003);
  box(.016,.012,.139,.166,.538,-.139,graphite);
  // Selector: each legend position is a target; the lever travels along the gate to the gear.
  const gearZ=i=>-.2097+i*.0269;
  const shifter=new THREE.Group();shifter.position.set(.168,.541,gearZ(0)+.012);shifter.rotation.x=-.12;car.add(shifter);
  beam([0,0,0],[0,.11,0],.007,silver,shifter);box(.070,.035,.038,0,.122,0,leather,shifter,.012,false);
  box(.013,.019,.027,-.037,.120,0,silver,shifter,.003,false);
  const gearTexture=canvasTexture(128,768);
  function drawGear(active){const c=gearTexture.ctx;c.fillStyle='#101214';c.fillRect(0,0,128,768);c.font='58px Arial';c.textAlign='center';c.textBaseline='middle';GEARS.forEach((t,i)=>{if(t===active){c.fillStyle='#2b3a33';c.fillRect(8,64+i*126-52,112,104);}c.fillStyle=t===active?'#f2e7c4':i===0?'#bd4b42':'#7d817a';c.fillText(t,64,64+i*126);});gearTexture.texture.needsUpdate=true;}
  drawGear('P');
  const gear=new THREE.Mesh(new THREE.PlaneGeometry(.027,.164),new THREE.MeshBasicMaterial({map:gearTexture.texture,toneMapped:false}));gear.position.set(.229,.540,-.142);gear.rotation.x=-Math.PI/2;car.add(gear);
  // Hits lie flat like the legend (face up), so a ray from above picks one position.
  GEARS.forEach((g,i)=>{hitBox(g==='P'?'park':'gear'+g,.053,.0262,.020,.225,.541,gearZ(i)).rotation.x=-Math.PI/2;});
  // Bodysonic: left knob switches the seat transducer on/off, right knob sets its intensity.
  const consolePlate=new THREE.Group();consolePlate.position.set(.188,.509,.186);consolePlate.rotation.x=-Math.PI/2;car.add(consolePlate);
  box(.214,.191,.010,0,0,-.004,graphite,consolePlate,.006,false);
  knob(-.064,.035,.015,.020,silver,consolePlate,'bodysonic',s=>s.bodysonic?.6:-.6);plate('BODYSONIC',-.064,-.002,.017,.071,.010,'#acada7',null,consolePlate);
  knob(.060,.035,.015,.020,silver,consolePlate,['bodyDown','bodyUp'],s=>s.bodyLevel*2-1);plate('INTENSITY',.060,-.002,.017,.061,.010,'#acada7',null,consolePlate);
  const auxPlane=roundCovers[1];

  control('recenter','SELECT',.044,-.018,.011,.050,.017,consolePlate);
  control('mapLight','LAMP',.044,-.064,.011,.050,.017,consolePlate);
  box(.250,.068,.265,.188,.490,.410,leather,car,.016);
  beam([.355,.495,.268],[.355,.531,.018],.017,black,car);
  box(.044,.030,.105,.355,.532,.079,leather,car,.013);
  // Seats (RM Sotheby's Anniversary cabin photos), Blender-authored in seat-local coordinates:
  // rolled cushion with puffed 2x2 stitched panels, wrap-around backrest bolsters with a
  // horizontal seam, large separate headrest on two stalks, gold 50th crest.
  const crest=canvasTexture(256,256,(c)=>{c.clearRect(0,0,256,256);c.strokeStyle='#9d8455';c.lineWidth=3;c.beginPath();c.arc(128,128,69,0,Math.PI*2);c.stroke();c.fillStyle='#a28a5b';c.font='18px Arial';c.textAlign='center';c.fillText('NISSAN',128,108);c.font='bold 39px Arial';c.fillText('50',128,145);c.font='12px Arial';c.fillText('ANNIVERSARY',128,168);}).texture;
  const crestMaterial=new THREE.MeshBasicMaterial({map:crest,transparent:true,toneMapped:false,alphaTest:.1});

  const {position:crestAt,normal:crestNormal}=driverGeometry.anchors.seatCrest;
  const belts=[],strapMaterial=new THREE.MeshStandardMaterial({color:0x26282a,roughness:.75});
  for(const x of [-.36,.50]){
    const seat=new THREE.Group();seat.position.x=x;seat.name='Anniversary leather seat';car.add(seat);
    for(const name of ['seat_cushion_shell','seat_cushion_panels','seat_back_shell','seat_back_panels','seat_headrest','seat_headrest_stalks'])authored(name,seat);
    // Crest sits just proud of the authored upper backrest panel, tilted with the backrest.
    const badge=new THREE.Mesh(new THREE.PlaneGeometry(.062,.064),crestMaterial);badge.position.fromArray(crestAt).addScaledVector(new THREE.Vector3(...crestNormal),.003);badge.rotation.set(.12,Math.PI,0);seat.add(badge);
    // Inboard buckle (red release button) toggles the belt: buckled lap/shoulder strap, or
    // the stowed strap hanging on the B-pillar.
    const id=x<0?'beltL':'beltR',out=x<0?-1:1;
    box(.024,.028,.043,x+.230,.438,.503,graphite,car,.005);
    box(.016,.014,.025,x+.230,.454,.503,new THREE.MeshStandardMaterial({color:0x812726,roughness:.6}),car,.002);
    hitBox(id,.04,.05,.06,x+.230,.445,.503);
    const buckled=new THREE.Group(),stowed=new THREE.Group();buckled.userData.dynamic=stowed.userData.dynamic=true;car.add(buckled,stowed);
    beam([x+out*.30,1.12,.66],[x+.15,.74,.42],.004,strapMaterial,buckled);beam([x+.15,.74,.42],[x+.22,.46,.50],.004,strapMaterial,buckled);beam([x+out*.26,.47,.45],[x+.22,.46,.50],.004,strapMaterial,buckled);
    beam([x+out*.31,1.14,.66],[x+out*.33,.55,.62],.004,strapMaterial,stowed);
    belts.push({id,buckled,stowed});
  }
  // Doors hinge at the front of the opening. Pull handle opens/closes (parked or slow, and
  // unlocked); lock knob locks both. Driver door carries both window switches.
  const doors={},glassPanes={},courtesyLights=[],lockKnobs=[];
  const courtesyMaterial=new THREE.MeshStandardMaterial({color:0x962421,roughness:.48,emissive:0xff2a18,emissiveIntensity:0});
  for(let side of [-1,1]){
    const hx=side*.782,hz=-.57,door=new THREE.Group();door.position.set(hx,0,hz);door.name=side<0?'Driver door':'Passenger door';car.add(door);doors[side<0?'doorL':'doorR']=door;
    const dbox=(w,h,d,x,y,z,mat,round)=>box(w,h,d,x-hx,y,z-hz,mat,door,round);
    dbox(.044,.474,1.35,side*.760,.606,.103,vinyl,.017);
    dbox(.026,.187,.757,side*.731,.617,.128,graphite,.013);
    for(let n=0;n<22;n++)dbox(.007,.164,.012,side*.714,.617,-.231+n*.033,leather,.003);
    dbox(.075,.070,.601,side*.715,.520,.182,leather,.016);
    dbox(.045,.013,.761,side*.742,.826,.091,graphite,.004);
    dbox(.047,.073,.122,side*.729,.754,-.235,black,.003);
    dbox(.029,.013,.089,side*.702,.758,-.235,silver,.003);
    hitBox(side<0?'doorL':'doorR',.05,.06,.11,side*.705-hx,.756,-.235-hz,door);
    beam([side*.704-hx,.517,.400-hz],[side*.704-hx,.696,-.055-hz],.018,graphite,door);
    dbox(.022,.117,.821,side*.730,.351,.143,black,.008);
    dbox(.012,.007,.173,side*.713,.505,.129,silver,0);
    if(side===-1){
      control('windowDriver','',side*.697-hx,.565,.033-hz,.036,.040,door,{minH:.045}).rotation.x=-Math.PI/2;
      control('window','',side*.697-hx,.565,.083-hz,.036,.040,door,{minH:.045}).rotation.x=-Math.PI/2;
    }
    const courtesy=new THREE.Mesh(new THREE.BoxGeometry(.018,.034,.072),courtesyMaterial);courtesy.position.set(side*.706-hx,.419,.327-hz);door.add(courtesy);courtesyLights.push(courtesy);
    // Padded top roll under the glass and a chrome lock knob at the rear of the sill.
    dbox(.062,.036,1.30,side*.742,.851,.098,vinyl,.016);
    const lock=new THREE.Mesh(new THREE.CylinderGeometry(.0065,.0075,.034,12),silver);lock.position.set(side*.726-hx,.884,.585-hz);lock.userData.dynamic=true;door.add(lock);lockKnobs.push(lock);
    hitBox('locked',.03,.05,.03,side*.726-hx,.89,.585-hz,door);
  }
  // Existing windshield, wipers and glass behavior retained.
  // Cabin shell (replaces the earlier round tubes): broad molded A-pillar trims angled toward
  // the driver, padded header, trimmed roof rails, a 26 cm T-bar between smoked T-top glass
  // panels, folded sun visors and side glass shaped to the door opening.
  const visors={};
  for(const side of [-1,1]){
    trim([side*.748,.93,-.975],[side*.700,1.565,-.600],.092,.048,vinyl,[-side*.55,-.45,.75],.016);
    trim([side*.703,1.592,-.565],[side*.716,1.626,.800],.088,.046,vinyl,[-side*.45,-.9,0],.016);
    // Sun visor on its hinge rod: folded up against the header, or swung down.
    const visor=new THREE.Group();visor.position.set(side*.355,1.558,-.572);visor.name='Sun visor';car.add(visor);visors[side<0?'visorL':'visorR']=visor;
    slab(.345,.024,.152,0,-.010,.075,-.10,0,0,vinyl,.011,visor);hitBox(side<0?'visorL':'visorR',.30,.04,.14,0,-.014,.075,visor);
    beam([side*.545,1.568,-.565],[side*.53,1.555,-.565],.0045,graphite,car);
    box(.020,.016,.026,side*.172,1.570,-.555,graphite,car,.004);
  }
  trim([-.705,1.585,-.600],[.705,1.585,-.600],.110,.054,vinyl,[0,-.65,.76],.018);
  trim([0,1.606,-.548],[0,1.636,.812],.262,.040,vinyl,[0,-1,0],.016);
  box(1.48,.055,.134,0,1.63,.852,leather,car,.018);
  // Removable T-top panels. Each panel's invisible rain footprint (colour/depth off, seen only by
  // the top-down rain height pass) goes with it, so rain falls into the cabin with a panel out.
  const smoked=new THREE.MeshBasicMaterial({color:0x05070b,transparent:true,opacity:.42,side:THREE.DoubleSide,depthWrite:false});
  const rainFootprint=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}),tTops={};
  for(const side of [-1,1]){
    const id=side<0?'ttopL':'ttopR',t=new THREE.Mesh(new THREE.PlaneGeometry(.53,1.33),smoked);t.rotation.x=-Math.PI/2;t.position.set(side*.40,1.648,.118);car.add(t);
    const roof=new THREE.Mesh(new THREE.BoxGeometry(.60,.02,1.42),rainFootprint);roof.position.set(side*.43,1.66,.12);roof.name='T-top rain footprint';car.add(roof);
    hitBox(id,.45,.9,.03,side*.40,1.640,.0).rotation.x=Math.PI/2;tTops[id]={glass:t,roof};// faces down into the cabin
  }
  const rainRoof=new THREE.Mesh(new THREE.BoxGeometry(.26,.02,1.42),rainFootprint);rainRoof.position.set(0,1.66,.12);rainRoof.name='Roof rain footprint (T-bar)';car.add(rainRoof);
  const sideGlassShape=shape([[-.925,.862],[-.615,1.535],[.785,1.585],[.785,.862]]);
  box(1.366,.099,.962,0,.855,-1.45,paint,car,.018);box(.033,.03,.85,0,.913,-1.4,paint);
  beam([0,1.563,-.577],[0,1.483,-.65],.012,graphite,car);box(.255,.078,.024,0,1.479,-.645,black,car,.01);
  // Rear-view mirror shows a live rear camera (see rearView.js); the tab flips it to night dim.
  const mirrorMaterial=new THREE.MeshBasicMaterial({color:0x111111});
  const mirrorFace=new THREE.Mesh(new THREE.PlaneGeometry(.232,.058),mirrorMaterial);mirrorFace.position.set(0,1.48,-.629);mirrorFace.name='Rear-view mirror glass';car.add(mirrorFace);
  box(.03,.008,.012,0,1.437,-.640,graphite,car,.002);hitBox('mirrorDim',.06,.022,.03,0,1.437,-.636);
  const glass=new THREE.Group();glass.position.set(0,1.28,-.895);glass.rotation.x=.47;car.add(glass);glass.add(new THREE.Mesh(new THREE.PlaneGeometry(1.43,.61),new THREE.MeshBasicMaterial({color:0x81a9bb,transparent:true,opacity:.019,side:THREE.DoubleSide,depthWrite:false})));
  const beadMat=new THREE.MeshBasicMaterial({color:0x9bbfca,transparent:true,opacity:.20,depthWrite:false});const beads=new THREE.InstancedMesh(new THREE.SphereGeometry(1,5,4),beadMat,130);
  const beadData=Array.from({length:130},()=>({x:(random()-.5)*1.37,y:(random()-.5)*.58,r:.0012+random()*.0018,speed:.008+random()*.014}));glass.add(beads);beads.frustumCulled=false;
  const dummy=new THREE.Object3D(),wipers=[];for(const x of [-.335,.365]){const arm=new THREE.Group();arm.position.set(x,-.277,.012);glass.add(arm);beam([0,0,0],[.01,.25,.013],.0045,black,arm);beam([.01,.20,.016],[.01,.462,.016],.007,graphite,arm);wipers.push(arm);}
  // Interior condensation on the windshield; HVAC airflow, defrost and open glass clear it.
  const fogTexture=canvasTexture(256,128,(c,w,h)=>{const img=c.createImageData(w,h);for(let i=0;i<w*h;i++){const x=i%w,y=Math.floor(i/w),n=.55+.45*Math.sin(x*.11+Math.sin(y*.07)*3)*Math.sin(y*.13+x*.02)+(random()-.5)*.3;const edge=Math.min(1,Math.min(x,w-x,y,h-y)/18);img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=255;img.data[i*4+3]=Math.max(0,Math.min(255,(.55+.45*n)*edge*255));}c.putImageData(img,0,0);});
  const fogMaterial=new THREE.MeshBasicMaterial({color:0x9aa7ad,alphaMap:fogTexture.texture,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide});
  const fogPlane=new THREE.Mesh(new THREE.PlaneGeometry(1.40,.59),fogMaterial);fogPlane.position.z=.006;fogPlane.name='Windshield condensation';glass.add(fogPlane);
  // Side glass follows the door opening (shape x = car z, y = height) and rides in the door;
  // each pane drops into its door with its window switch.
  const sideGlassMaterial=new THREE.MeshBasicMaterial({color:0x93b9c7,transparent:true,opacity:.045,side:THREE.DoubleSide,depthWrite:false});
  const sideGlassGeometry=new THREE.ShapeGeometry(sideGlassShape).rotateY(-Math.PI/2);
  for(const [side,id] of [[1,'window'],[-1,'windowDriver']]){const door=doors[side<0?'doorL':'doorR'],pane=new THREE.Mesh(side<0?sideGlassGeometry.clone():sideGlassGeometry,sideGlassMaterial);pane.position.set(side*.742-door.position.x,0,-door.position.z);door.add(pane);glassPanes[id]=pane;}
  const mapLight=new THREE.PointLight(0xffd19b,0,1.8,2);mapLight.position.set(.21,1.51,.015);scene.add(mapLight);
  glow(glowTexture(),0xf0b576,.08,car,[-.08,.770,-.38]).material.opacity=.10;
  // All vent louvres in one draw call; `placeSlats` repositions them as vents open/close.
  const slatMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),graphite,slats.length);slatMesh.name='Vent louvres';car.add(slatMesh);
  const slatAngle=slats.map(()=>0);
  function placeSlats(){slats.forEach((v,i)=>{dummy.position.set(v.x,v.y,v.z);dummy.rotation.set(slatAngle[i],0,0);dummy.scale.set(v.w,v.h,v.d);dummy.updateMatrix();slatMesh.setMatrixAt(i,dummy.matrix);});slatMesh.instanceMatrix.needsUpdate=true;}
  placeSlats();
  // Static pieces, including all print/button/vent meshes, are merged by material
  // within each static or moving root. Interactive hits and displays stay separate.
  for(const [material,geometries] of staticParts){car.add(new THREE.Mesh(mergeGeometries(geometries,false),material));geometries.forEach(g=>g.dispose());}
  // Moving parts merge only within themselves; `userData.dynamic` parts stay separate meshes.
  const visorRoots=Object.values(visors),doorRoots=Object.values(doors);
  const movingRoots=[wheel,key,accelerationPointer,compassPointer,glass,...wipers,dashScreen,tapePlane,auxPlane,mapLight,shifter,glovebox,stockDeck,...doorRoots,...visorRoots];
  const frozenUnder=(mesh,root)=>{for(let n=mesh;n&&n!==root;n=n.parent)if(n.userData.dynamic||movingRoots.includes(n))return true;return false;};
  car.updateMatrixWorld(true);
  for(const root of [wheel,car,shifter,glovebox,stockDeck,...doorRoots,...visorRoots]){
    const groups=new Map(),remove=[],inverse=root.matrixWorld.clone().invert();
    root.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isInstancedMesh||mesh.userData.action||mesh.userData.wheelGrip||mesh.material===hitMaterial||mesh.material.transparent&&!mesh.userData.factoryPrint)return;
      if(frozenUnder(mesh,root))return;
      if(root===car&&mesh.parent===car&&!mesh.userData.factoryPrint)return;
      const g=(mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()).applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));if(!groups.has(mesh.material))groups.set(mesh.material,[]);groups.get(mesh.material).push(g);remove.push(mesh);
    });
    for(const [material,parts] of groups){root.add(new THREE.Mesh(mergeGeometries(parts,false),material));parts.forEach(g=>g.dispose());}remove.forEach(m=>{m.removeFromParent();m.geometry.dispose();});
  }
  atlas.texture.needsUpdate=true;
  const cassetteHit=targets.find(t=>t.userData.action==='swapTape'&&t.parent===cassette);cassetteHit.userData.requires={glovebox:true};
  lockKnobs.forEach(k=>k.userData.y=k.position.y);
  {const uv=mirrorFace.geometry.attributes.uv;for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i));}// a mirror reverses left/right
  const defaults=createState(),glowMaterials=[dashMaterial,tapePlane.material,climateFace.material,clockFace.material];
  let displayTimer=1,auxTimer=1,low=false,wiperPhase=0,lastTape='',lastAux='',lastClimate='',lastClock='',lastGear='',lastCassette='',lastAuxIgnition=null,mirrorTexture=null;
  const ease=(object,key,target,rate,dt)=>{object[key]+=(target-object[key])*Math.min(1,dt*rate);};
  const two=n=>String(n).padStart(2,'0');
  function update(s,dt,time){
    if(s.setTemp===undefined)s={...defaults,...s};// partial states (materials guide)
    accelerationPointer.rotation.z=Math.max(-1,Math.min(1,s.lateralG/.5))*Math.PI/2;
    compassPointer.rotation.z=s.heading-Math.PI/2;// heading 0 = east along the alley
    wheel.rotation.z=-s.steer*WHEEL_LOCK;key.rotation.z=s.ignition?-.65:0;
    const doorOpen=s.doorL||s.doorR;mapLight.intensity=s.mapLight||doorOpen?1.5:0;
    ease(glassPanes.window.position,'y',s.window?-.70:0,2.5,dt);ease(glassPanes.windowDriver.position,'y',s.windowDriver?-.70:0,2.5,dt);
    ease(doors.doorL.rotation,'y',s.doorL?-1.05:0,3,dt);ease(doors.doorR.rotation,'y',s.doorR?1.05:0,3,dt);
    courtesyMaterial.emissiveIntensity=doorOpen?2.5:0;
    lockKnobs.forEach(k=>ease(k.position,'y',k.userData.y-(s.locked?.014:0),12,dt));
    ease(glovebox.rotation,'x',s.glovebox?.85:0,5,dt);cassetteHit.layers.set(s.glovebox?0:31);
    ease(visors.visorL.rotation,'x',s.visorL?1.4:0,5,dt);ease(visors.visorR.rotation,'x',s.visorR?1.4:0,5,dt);
    for(const [id,t] of Object.entries(tTops)){t.glass.visible=t.roof.visible=s[id]!==false;}
    for(const b of belts){b.buckled.visible=!!s[b.id];b.stowed.visible=!s[b.id];}
    ease(shifter.position,'z',gearZ(Math.max(0,GEARS.indexOf(s.gear)))+.012,10,dt);
    let moved=false;slats.forEach((v,i)=>{const target=s[v.vent]===false?1.35:0;if(Math.abs(target-slatAngle[i])>.001){ease(slatAngle,i,target,8,dt);moved=true;}});if(moved)placeSlats();
    for(const d of dials){const v=d.value(s);d.pivot.rotation.z=-(Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0)*2.4;}
    fogMaterial.opacity=Math.min(.82,s.fog*.9);
    if(mirrorTexture)mirrorMaterial.color.setScalar(s.mirrorDim?.3:1);
    wiperPhase+=dt*(s.wipers===2?3.4:1.9);for(const arm of wipers){const target=s.wipers?.62+Math.sin(wiperPhase)*.92:1.48;arm.rotation.z+=(target-arm.rotation.z)*Math.min(1,dt*14);}
    beads.visible=s.rain&&!low;beadMat.opacity=s.wipers?.085:.20;if(beads.visible){beadData.forEach((b,i)=>{b.y-=dt*b.speed;if(b.y<-.29)b.y=.29;dummy.position.set(b.x,b.y,.002);dummy.scale.set(b.r,b.r*(1.8+b.speed*90),b.r*.35);dummy.rotation.set(0,0,0);dummy.updateMatrix();beads.setMatrixAt(i,dummy.matrix);});beads.instanceMatrix.needsUpdate=true;}
    displayTimer+=dt;auxTimer+=dt;if(displayTimer>.10){displayTimer=0;instruments.draw(s,time);glowMaterials.forEach(m=>m.color.setScalar(s.dimmer));
      const radio=s.source==='radio',rx=radio?reception(s):null,mm=Math.floor((s.tapeTime||0)/60),ss=Math.floor((s.tapeTime||0)%60);
      const tapeKey=radio?[s.band,s[s.band],rx.station?.name,Math.round(rx.strength*5),s.dx]:[s.tape,s.tapeName,mm,ss,s.dolby,s.metal,s.repeat,s.defeat];
      if(tapeKey.join('|')!==lastTape){lastTape=tapeKey.join('|');const c=tapeDisplay.ctx;c.fillStyle='#07120d';c.fillRect(0,0,512,128);c.textAlign='left';
        if(radio){c.fillStyle='#39ce79';c.font='30px Arial';c.fillText(`${s.band}  ${s.band==='FM'?s.FM.toFixed(1):s.AM}`,17,45);c.font='20px Arial';c.fillText(rx.station&&rx.strength>.3?rx.station.name:'— — —',17,99);for(let i=0;i<5;i++){c.fillStyle=i<Math.round(rx.strength*5)?'#39ce79':'#1c3a2a';c.fillRect(380+i*22,70-i*9,16,20+i*9);}if(s.dx){c.fillStyle='#39ce79';c.fillText('DX',330,45);}}
        else{c.fillStyle=s.tape?'#39ce79':'#28533b';c.font='26px Arial';c.fillText(`TAPE  ${s.tape?'▶':'II'}  SIDE A  ${two(mm)}:${two(ss)}`,17,45);c.font='20px Arial';c.fillText((s.tapeName||'LOCAL TAPE').toUpperCase().slice(0,22),17,99);c.font='15px Arial';c.fillText([s.dolby&&'DOLBY B',s.metal&&'METAL',s.repeat&&'REP',s.defeat&&'DEFEAT'].filter(Boolean).join('  '),330,99);}
        tapeDisplay.texture.needsUpdate=true;}
      const climateKey=[s.ignition,s.setTemp,Math.round(s.ambient),Math.round(s.cabinTemp),s.fan,s.climateAuto,s.defrost,s.recirc].join('|');if(climateKey!==lastClimate){lastClimate=climateKey;drawClimate(s);}
      const now=new Date(),h=now.getHours(),t=s.driveTime||0;
      const clockText=s.clockMode===1?(t>=3600?`${Math.floor(t/3600)}h${two(Math.floor(t/60)%60)}`:`${two(Math.floor(t/60))}:${two(Math.floor(t%60))}`):`${s.clock24?two(h):h%12||12}:${two(now.getMinutes())}`;
      if(clockText+s.clockMode!==lastClock){lastClock=clockText+s.clockMode;drawClock(clockText);}
      if(s.gear!==lastGear){lastGear=s.gear;drawGear(s.gear);}
      const spare=s.tapeNames?.[1-s.tapeIndex]||'Spare tape';if(spare!==lastCassette){lastCassette=spare;drawCassette(spare);}
      // Dial faces repaint on ignition change, and at most twice a second for the MPG readout.
      const auxKey=[s.ignition,Math.round(s.mpg)].join('|');if(auxKey!==lastAux&&(auxTimer>.5||s.ignition!==lastAuxIgnition)){auxTimer=0;lastAux=auxKey;lastAuxIgnition=s.ignition;drawRoundGauges(s);accelerationPointer.material.color.set(s.ignition?0x71d49b:0x244535);compassPointer.material.color.set(s.ignition?0xd0573f:0x5a2a22);}
    }
  }
  instruments.draw(defaults,0);drawClimate(defaults);drawClock('12:00');drawCassette('Spare tape');
  // Head unit: factory stereo, or the Alpine CDA-7894 in a dash kit. The Alpine module and its
  // authored geometry load on first use.
  let alpine=null,alpineLoad=null,deck='stock',skin=null,spectrumSource=null;
  function setDeck(kind){
    deck=kind==='alpine'?'alpine':'stock';
    const stock=deck==='stock';stockDeck.visible=stock;stockTargets.forEach(t=>t.layers.set(stock?0:31));alpine?.setVisible(!stock);
    if(stock||alpine)return Promise.resolve(deck);
    alpineLoad??=import('./alpineDeck.js').then(({createAlpineDeck})=>{
      alpine=createAlpineDeck({parent:stack,targets,hitMaterial});alpine.setSkin(skin);alpine.setSpectrumSource(spectrumSource);return alpine;});
    return alpineLoad.then(()=>{alpine.setVisible(deck==='alpine');return deck;});
  }
  const updateStock=update;
  function updateAll(s,dt,time){updateStock(s,dt,time);alpine?.update(s,dt,time);}
  return{update:updateAll,setQuality:value=>low=value,car,wheel,wheelGrip,instruments,mirrorFace,setDeck,
    get deck(){return deck;},
    setSkin(next){skin=next;alpine?.setSkin(next);},
    setSpectrumSource(fn){spectrumSource=fn;alpine?.setSpectrumSource(fn);},
    alpineDiagnostics:()=>alpine?.diagnostics()||null,
    setMirrorTexture(texture){mirrorTexture=texture;mirrorMaterial.map=texture;mirrorMaterial.color.set(0xffffff);mirrorMaterial.needsUpdate=true;},
    diagnostics:()=>({referenceTrim:'1984 Z31 Turbo 50th Anniversary automatic',revision:'interactive-1',authoring:'Blender 5.2.1 original curved meshes',authoredMeshTriangles:Object.values(driverGeometry.meshes).reduce((total,m)=>total+m.index.length/3*(m.parent==='seat'?2:1),0),materials:'authored normal, pigment, roughness and seat-seam AO; no displacement',factoryMeasured:false,labelAtlasCount:atlasIndex,controlTargets:targets.length,clusterSizeMeters:[.740,.271],wheelDiameterMeters:.410})};
}




