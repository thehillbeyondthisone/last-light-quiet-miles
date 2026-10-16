import * as THREE from 'three/webgpu';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {canvasTexture,beam,seeded,glowTexture,glow} from './visuals.js';
import {createZ31Instruments} from './z31Instruments.js';
import {createCockpitMaterials,applyMetricUV} from './cockpitMaterials.js';
import driverGeometry from './authored/driverGeometry.json';

export function createCockpit(scene,targets){
  const car=new THREE.Group();car.name='1984 Z31 Anniversary automatic - reference refined';scene.add(car);
  const random=seeded(1984),staticParts=new Map();
  const {vinyl,leather,plastic,graphite,silver,gold,black,carpet,buttonCap,quiltMat,gaugeGlass}=createCockpitMaterials();
  const authoredMaterials={vinyl,leather,plastic,graphite,black};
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
  function knob(x,y,z,r=.014,mat=graphite,parent=car,action=null){
    const m=new THREE.Mesh(applyMetricUV(new THREE.CylinderGeometry(r,r,.016,24)),mat);m.rotation.x=Math.PI/2;m.position.set(x,y,z);parent.add(m);
    if(action){const hit=box(r*2+.012,r*2+.012,.022,x,y,z,hitMaterial,parent,0,false);hit.userData.action=action;targets.push(hit);}
    for(let i=0;i<12;i++){const a=i*Math.PI/6;box(.0010,.003,.008,x+Math.sin(a)*r,y+Math.cos(a)*r,z-.002,graphite,parent,0,false);}return m;
  }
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
  knob(-.068,.821,-.602,.006,black);knob(-.041,.821,-.602,.006,black);
  // Left slatted vent and the compact factory switch pod.
  box(.088,.193,.060,-.777,.926,-.605,plastic,car,.008);
  box(.068,.083,.014,-.777,.979,-.566,black,car,.003);
  for(let n=0;n<6;n++)box(.062,.003,.010,-.777,.944+n*.013,-.552,graphite);
  for(let n=0;n<3;n++)box(.002,.077,.009,-.801+n*.024,.979,-.550,graphite);
  const pod=new THREE.Group();pod.position.set(-.747,.836,-.554);car.add(pod);
  box(.060,.167,.038,0,0,-.013,plastic,pod,.006,false);
  control('lights','◐',0,.061,.010,.043,.026,pod);
  control('hazards','△',0,.021,.010,.043,.026,pod);
  control('wipers','WIPE',0,-.020,.010,.043,.025,pod);
  control('dimmer','DIM',0,-.060,.010,.043,.023,pod);
  // Reference two-spoke wheel: broad tapered wings and recessed central horn pad.
  const wheel=new THREE.Group();wheel.position.set(-.36,.774,-.190);wheel.rotation.x=-.22;wheel.name='Z31 two-spoke audio cruise wheel';car.add(wheel);
  authored('wheel_oval_grip',wheel);authored('wheel_swept_hub',wheel);authored('wheel_padded_horn',wheel);
  const seam=new THREE.Mesh(new THREE.TorusGeometry(.1915,.00065,4,112),graphite);seam.position.z=-.0105;wheel.add(seam);
  for(const side of [-1,1]){
    const rail=box(.028,.156,.004,side*.126,-.008,.047,black,wheel,.003,false);rail.rotation.z=side*.16;
    const edge=beam([side*.091,.075,.049],[side*.110,-.070,.049],.0011,silver,wheel);edge.name='Narrow switch wing trim';
  }

  // Three factory switch assemblies on each wing. Volume rocker has two hits.
  control('tape','',-.126,.030,.050,.024,.016,wheel,{face:buttonCap,minW:.032,minH:.028});
  box(.024,.016,.008,-.138,-.024,.050,buttonCap,wheel,.0015,false);
  control('volDown','',-.155,-.077,.050,.011,.017,wheel,{face:buttonCap,minW:.023,minH:.028});
  control('volUp','',-.137,-.077,.050,.011,.017,wheel,{face:buttonCap,minW:.023,minH:.028});
  plate('SW PLAY',-.126,.047,.058,.033,.008,'#bfc3ba',null,wheel);
  plate('FM/AM SCAN',-.136,-.005,.058,.039,.007,'#bfc3ba',null,wheel);plate('VOLUME',-.148,-.059,.058,.033,.007,'#bfc3ba',null,wheel);
  control('cruise','',.126,.030,.050,.024,.016,wheel,{face:buttonCap,minW:.032,minH:.028});
  control('park','',.138,-.024,.050,.024,.016,wheel,{face:buttonCap,minW:.032,minH:.028});
  box(.024,.016,.008,.148,-.077,.050,buttonCap,wheel,.0015,false);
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
  accelerationPointer.name='Anniversary representational acceleration needle';accelerationPointer.position.set(.134,.96262,-.646);car.add(accelerationPointer);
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

        c.font='18px Arial';c.fillText('ACCELERATION',cx,cy+15);c.strokeRect(cx-73,cy+94,146,57);c.font='36px monospace';c.fillText(s.ignition?'40':'',cx-22,cy+126);c.font='22px Arial';c.fillText('MPG',cx+42,cy+126);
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

  for(const x of [.044,.352]){box(.049,.127,.013,x,.960,-.614,black,car,.003);for(let n=0;n<8;n++)box(.044,.003,.008,x,.906+n*.015,-.604,graphite);box(.011,.005,.008,x,.949,-.598,plastic,car,.001);}
  // Narrow sloped center stack: HVAC above, period radio and cassette below.
  const stack=new THREE.Group();stack.position.set(.202,.738,-.571);stack.rotation.x=-.24;car.add(stack);
  authored('stack_molded_surround',stack);
  box(.268,.310,.013,0,0,-.007,black,stack,.004,false);
  // Factory HVAC face: two mode keys, four fan switches, SET/AMB windows and clock.
  box(.256,.143,.011,0,.077,.009,graphite,stack,.004,false);
  control('fan','AUTO',-.105,.115,.028,.036,.023,stack,{face:buttonCap,minW:.040,minH:.030});
  box(.038,.023,.007,-.063,.115,.024,buttonCap,stack,.002,false);plate('DEMIST',-.063,.119,.029,.034,.007,'#303a37',null,stack);plate('DEF',-.063,.111,.029,.030,.007,'#303a37',null,stack);
  for(let n=0;n<4;n++){const x=-.115+n*.023;plate(['OFF','LO','HI','REC'][n],x,.080,.029,.019,.007,'#b9bfb6',null,stack);if(n!==1)box(.012,.018,.008,x,.059,.023,buttonCap,stack,.0015,false);}
  control('fan','',-.092,.059,.026,.012,.018,stack,{face:buttonCap,minW:.028,minH:.028});
  const climate=canvasTexture(512,384,(c,w,h)=>{
    c.fillStyle='#193126';c.fillRect(0,0,w,h);c.strokeStyle='#b3b8ac';c.lineWidth=3;c.strokeRect(8,8,w-16,h-16);c.strokeRect(70,20,183,154);c.strokeRect(70,191,183,172);c.strokeRect(268,20,224,343);
    for(let i=0;i<18;i++){c.fillStyle=i<8?'#b96858':'#5fabb0';c.fillRect(26,31+i*17,23,10);}c.fillStyle='#b8c2ae';c.font='22px Arial';c.textAlign='center';c.fillText('H',38,24);c.fillText('C',38,378);c.fillText('SET',160,159);c.fillText('AMB',160,349);c.font='67px monospace';c.fillStyle='#71ad77';c.fillText('75',160,116);c.fillText('81',160,298);c.font='18px Arial';c.fillStyle='#365943';c.fillText('AIR FLOW',380,220);
  });
  const climateFace=new THREE.Mesh(new THREE.PlaneGeometry(.098,.073),new THREE.MeshBasicMaterial({map:climate.texture,toneMapped:false}));climateFace.position.set(.010,.099,.023);climateFace.userData.factoryPrint=true;stack.add(climateFace);
  box(.008,.074,.007,-.047,.099,.023,black,stack,.001,false);plate('SET',-.047,.110,.028,.019,.006,'#b3b7ae',null,stack);plate('TEMP',-.047,.097,.028,.022,.006,'#b3b7ae',null,stack);
  for(const y of [.136,.064])box(.009,.011,.006,-.047,y,.028,buttonCap,stack,.001,false);
  const clock=canvasTexture(256,96,(c,w,h)=>{c.fillStyle='#a79e75';c.fillRect(0,0,w,h);c.fillStyle='#202923';c.font='62px monospace';c.textAlign='center';c.fillText('12:00',w/2,72);});
  box(.061,.032,.007,.092,.116,.018,black,stack,.003,false);
  const clockFace=new THREE.Mesh(new THREE.PlaneGeometry(.054,.023),new THREE.MeshBasicMaterial({map:clock.texture,toneMapped:false}));clockFace.position.set(.092,.116,.023);clockFace.userData.factoryPrint=true;stack.add(clockFace);
  plate('SELECT',.075,.085,.027,.028,.007,'#b3b7ae',null,stack);plate('RESET',.112,.085,.027,.025,.007,'#b3b7ae',null,stack);box(.014,.010,.006,.074,.071,.024,buttonCap,stack,.001,false);box(.007,.010,.006,.114,.071,.024,buttonCap,stack,.001,false);
  plate('MANUAL DEF',.036,.145,.026,.077,.006,'#a5aba2',null,stack);
  // Factory stereo assembly: transport keys at the top, tape slot to the left,
  // a central metal volume knob, tuner to the right, and tone controls below.
  box(.256,.145,.012,0,-.086,.011,graphite,stack,.004,false);box(.248,.137,.006,0,-.086,.020,black,stack,.002,false);
  for(let n=0;n<5;n++){const x=-.110+n*.028;box(.025,.020,.007,x,-.040,.026,buttonCap,stack,.0015,false);plate(String(n+1),x,-.037,.031,.020,.006,'#303b37',null,stack);plate(['FF','REW','APS','STOP/EJ','PRO'][n],x,-.045,.031,.023,.0045,'#303b37',null,stack);}
  const tapeDisplay=canvasTexture(512,128),tapePlane=new THREE.Mesh(new THREE.PlaneGeometry(.087,.021),new THREE.MeshBasicMaterial({map:tapeDisplay.texture,toneMapped:false}));tapePlane.position.set(.067,-.046,.028);tapePlane.name='Period green tuner readout';stack.add(tapePlane);
  box(.087,.023,.009,-.070,-.084,.025,black,stack,.002,false);plate('AUTO REVERSE',-.070,-.084,.031,.078,.006,'#929c8c',null,stack);
  control('tape','',-.013,-.084,.028,.012,.024,stack,{face:buttonCap,minW:.028,minH:.032});plate('PLAY',-.013,-.064,.035,.024,.006,'#b9bfb6',null,stack);
  knob(.022,-.084,.035,.015,silver,stack,'volUp');plate('SW · VOL',.026,-.062,.035,.052,.007,'#b9bfb6',null,stack);
  box(.052,.009,.006,.073,-.085,.028,buttonCap,stack,.001,false);plate('MANUAL',.073,-.071,.032,.052,.007,'#b9bfb6',null,stack);plate('SCAN',.073,-.102,.031,.041,.006,'#b9bfb6',null,stack);
  control('volDown','−',.048,-.113,.028,.018,.012,stack,{face:buttonCap,minW:.030,minH:.024});control('volUp','+',.075,-.113,.028,.018,.012,stack,{face:buttonCap,minW:.030,minH:.024});
  box(.016,.044,.007,.113,-.091,.026,graphite,stack,.002,false);for(const y of [-.078,-.104])box(.010,.016,.006,.113,y,.032,buttonCap,stack,.001,false);
  for(let n=0;n<5;n++){const x=-.113+n*.021;box(.013,.016,.006,x,-.137,.025,buttonCap,stack,.001,false);plate(['FM/AM','DX','DOLBY','METAL','DEFEAT'][n],x,-.124,.031,.021,.0045,'#aeb5aa',null,stack);}
  for(let n=0;n<4;n++){const x=.025+n*.025;knob(x,-.139,.031,.0045,silver,stack);plate(['BASS','TREB','BAL','FAD'][n],x,-.125,.031,.023,.005,'#aeb5aa',null,stack);}
  box(.236,.0015,.003,0,-.153,.026,silver,stack);plate('OUTPUT 80 WATTS',.070,-.153,.030,.079,.005,'#afb7ad',null,stack);

  const spools=[]; // Factory tape slot is closed; no exposed cassette reels.
  // Glove-box seam, latch and passenger rectangular vent.
  box(.389,.209,.015,.551,.761,-.665,black,car,.008);
  box(.374,.194,.016,.551,.763,-.654,vinyl,car,.006);
  box(.061,.012,.017,.552,.841,-.640,graphite,car,.003);
  box(.067,.125,.018,.704,.951,-.611,black,car,.003);for(let n=0;n<8;n++)box(.059,.003,.011,.704,.899+n*.014,-.595,graphite);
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
  const shifter=new THREE.Group();shifter.position.set(.168,.541,-.155);shifter.rotation.x=-.12;car.add(shifter);
  beam([0,0,0],[0,.11,0],.007,silver,shifter);box(.070,.035,.038,0,.122,0,leather,shifter,.012,false);
  box(.013,.019,.027,-.037,.120,0,silver,shifter,.003,false);
  const gearTexture=canvasTexture(128,768,(c,w,h)=>{c.fillStyle='#101214';c.fillRect(0,0,w,h);c.font='58px Arial';c.textAlign='center';c.textBaseline='middle';['P','R','N','D','2','1'].forEach((t,i)=>{c.fillStyle=i===0?'#bd4b42':'#b4b8ad';c.fillText(t,64,64+i*126);});});
  const gear=new THREE.Mesh(new THREE.PlaneGeometry(.027,.164),new THREE.MeshBasicMaterial({map:gearTexture.texture,toneMapped:false}));gear.position.set(.229,.540,-.142);gear.rotation.x=-Math.PI/2;car.add(gear);
  const pHit=box(.053,.020,.165,.225,.541,-.140,hitMaterial,car,0,false);pHit.userData.action='park';targets.push(pHit);
  // Bodysonic and ancillary controls stay on the tunnel, as in the photograph.
  const consolePlate=new THREE.Group();consolePlate.position.set(.188,.509,.186);consolePlate.rotation.x=-Math.PI/2;car.add(consolePlate);
  box(.214,.191,.010,0,0,-.004,graphite,consolePlate,.006,false);
  knob(-.064,.035,.015,.020,silver,consolePlate);plate('BODYSONIC',-.064,-.002,.017,.071,.010,'#acada7',null,consolePlate);
  knob(.060,.035,.015,.020,silver,consolePlate);plate('INTENSITY',.060,-.002,.017,.061,.010,'#acada7',null,consolePlate);
  const auxPlane=roundCovers[1];

  control('recenter','SELECT',.044,-.018,.011,.050,.017,consolePlate);
  control('mapLight','LAMP',.044,-.064,.011,.050,.017,consolePlate);
  box(.250,.068,.265,.188,.490,.410,leather,car,.016);
  beam([.355,.495,.268],[.355,.531,.018],.017,black,car);
  box(.044,.030,.105,.355,.532,.079,leather,car,.013);
  // Seats (RM Sotheby's Anniversary cabin photos): puffed 2x2 cushion panels, 2x3 backrest
  // insert, rolled wrap-around bolsters, large separate headrest, gold 50th crest.
  const crest=canvasTexture(256,256,(c)=>{c.clearRect(0,0,256,256);c.strokeStyle='#9d8455';c.lineWidth=3;c.beginPath();c.arc(128,128,69,0,Math.PI*2);c.stroke();c.fillStyle='#a28a5b';c.font='18px Arial';c.textAlign='center';c.fillText('NISSAN',128,108);c.font='bold 39px Arial';c.fillText('50',128,145);c.font='12px Arial';c.fillText('ANNIVERSARY',128,168);}).texture;
  const crestMaterial=new THREE.MeshBasicMaterial({map:crest,transparent:true,toneMapped:false,alphaTest:.1});

  for(const x of [-.36,.50]){
    box(.431,.120,.535,x,.337,.435,leather,car,.050);
    box(.290,.010,.430,x,.398,.415,quiltMat,car,.004);
    for(let i of [-1,1])for(let k of [-1,1])box(.136,.032,.200,x+i*.071,.410,.415+k*.103,leather,car,.015);
    for(let side of [-1,1])box(.085,.135,.520,x+side*.191,.410,.436,leather,car,.040);
    const back=new THREE.Group();back.position.set(x,.454,.700);back.rotation.x=.12;car.add(back);
    polygon([[-.185,-.017],[.185,-.017],[.207,.249],[.181,.412],[.129,.456],[-.129,.456],[-.181,.412],[-.207,.249]],.107,0,0,-.060,leather,back,.017);
    box(.281,.312,.012,0,.152,-.084,quiltMat,back,.006,false);
    for(let i of [-1,1])for(let row=0;row<3;row++)box(.134,.096,.026,i*.069,.050+row*.102,-.093,leather,back,.012,false);
    for(let side of [-1,1])box(.080,.430,.128,side*.180,.222,-.040,leather,back,.036,false);
    box(.290,.198,.122,0,.540,.020,leather,back,.058,false);
    for(let side of [-1,1])beam([side*.070,.430,.009],[side*.070,.452,.009],.004,silver,back);
    const badge=new THREE.Mesh(new THREE.PlaneGeometry(.062,.064),crestMaterial);badge.position.set(0,.365,-.103);badge.rotation.y=Math.PI;back.add(badge);
    beam([x-.166,.408,.178],[x+.166,.408,.178],.0015,graphite,car);
    box(.024,.028,.043,x+.230,.438,.503,graphite,car,.005);
    box(.016,.014,.025,x+.230,.454,.503,new THREE.MeshStandardMaterial({color:0x812726,roughness:.6}),car,.002);
  }
  // Pleated door insert, armrest and narrow chrome pull surround.
  for(let side of [-1,1]){
    box(.044,.474,1.35,side*.760,.606,.103,vinyl,car,.017);
    box(.026,.187,.757,side*.731,.617,.128,graphite,car,.013);
    for(let n=0;n<22;n++)box(.007,.164,.012,side*.714,.617,-.231+n*.033,leather,car,.003);
    box(.075,.070,.601,side*.715,.520,.182,leather,car,.016);
    box(.045,.013,.761,side*.742,.826,.091,graphite,car,.004);
    box(.047,.073,.122,side*.729,.754,-.235,black,car,.003);
    box(.029,.013,.089,side*.702,.758,-.235,silver,car,.003);
    beam([side*.704,.517,.400],[side*.704,.696,-.055],.018,graphite,car);
    box(.022,.117,.821,side*.730,.351,.143,black,car,.008);
    box(.012,.007,.173,side*.713,.505,.129,silver);
    if(side===-1){const windowControl=control('window','',side*.697,.565,.083,.036,.063);windowControl.rotation.x=-Math.PI/2;}
    const courtesy=new THREE.Mesh(new THREE.BoxGeometry(.018,.034,.072),new THREE.MeshStandardMaterial({color:0x962421,roughness:.48}));courtesy.position.set(side*.706,.419,.327);add(courtesy);
    // Padded top roll under the glass and a chrome lock knob at the rear of the sill.
    box(.062,.036,1.30,side*.742,.851,.098,vinyl,car,.016);
    const lock=new THREE.Mesh(new THREE.CylinderGeometry(.0065,.0075,.034,12),silver);lock.position.set(side*.726,.884,.585);add(lock);
  }
  // Existing windshield, wipers and glass behavior retained.
  // Cabin shell (replaces the earlier round tubes): broad molded A-pillar trims angled toward
  // the driver, padded header, trimmed roof rails, a 26 cm T-bar between smoked T-top glass
  // panels, folded sun visors and side glass shaped to the door opening.
  for(const side of [-1,1]){
    trim([side*.748,.93,-.975],[side*.700,1.565,-.600],.092,.048,vinyl,[-side*.55,-.45,.75],.016);
    trim([side*.703,1.592,-.565],[side*.716,1.626,.800],.088,.046,vinyl,[-side*.45,-.9,0],.016);
    // Sun visor folded up against the header on a hinge rod, with a clip at the inner end.
    slab(.345,.024,.152,side*.355,1.548,-.497,-.10,0,0,vinyl,.011);
    beam([side*.545,1.568,-.565],[side*.53,1.555,-.565],.0045,graphite,car);
    box(.020,.016,.026,side*.172,1.570,-.555,graphite,car,.004);
  }
  trim([-.705,1.585,-.600],[.705,1.585,-.600],.110,.054,vinyl,[0,-.65,.76],.018);
  trim([0,1.606,-.548],[0,1.636,.812],.262,.040,vinyl,[0,-1,0],.016);
  box(1.48,.055,.134,0,1.63,.852,leather,car,.018);
  const smoked=new THREE.MeshBasicMaterial({color:0x05070b,transparent:true,opacity:.42,side:THREE.DoubleSide,depthWrite:false});
  for(const side of [-1,1]){const t=new THREE.Mesh(new THREE.PlaneGeometry(.53,1.33),smoked);t.rotation.x=-Math.PI/2;t.position.set(side*.40,1.648,.118);add(t);}
  // Invisible roof footprint: only the top-down rain height pass sees it (colour/depth off).
  const rainRoof=new THREE.Mesh(new THREE.BoxGeometry(1.46,.02,1.42),new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}));rainRoof.position.set(0,1.66,.12);rainRoof.name='Roof rain footprint';car.add(rainRoof);
  const sideGlassShape=shape([[-.925,.862],[-.615,1.535],[.785,1.585],[.785,.862]]);
  box(1.366,.099,.962,0,.855,-1.45,paint,car,.018);box(.033,.03,.85,0,.913,-1.4,paint);
  beam([0,1.563,-.577],[0,1.483,-.65],.012,graphite,car);box(.255,.078,.024,0,1.479,-.645,black,car,.01);
  const mirror=canvasTexture(384,128,(c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#071b31');g.addColorStop(.52,'#39374f');g.addColorStop(1,'#080f16');c.fillStyle=g;c.fillRect(0,0,w,h);c.fillStyle='#0c1625';for(let i=0;i<12;i++)c.fillRect(i*34,random()*60,25,85);c.fillStyle='#ecb88f';c.fillRect(191,77,4,3);c.fillRect(209,77,4,3);});
  const mirrorFace=new THREE.Mesh(new THREE.PlaneGeometry(.232,.058),new THREE.MeshBasicMaterial({map:mirror.texture}));mirrorFace.position.set(0,1.48,-.629);car.add(mirrorFace);
  const glass=new THREE.Group();glass.position.set(0,1.28,-.895);glass.rotation.x=.47;car.add(glass);glass.add(new THREE.Mesh(new THREE.PlaneGeometry(1.43,.61),new THREE.MeshBasicMaterial({color:0x81a9bb,transparent:true,opacity:.019,side:THREE.DoubleSide,depthWrite:false})));
  const beadMat=new THREE.MeshBasicMaterial({color:0x9bbfca,transparent:true,opacity:.20,depthWrite:false});const beads=new THREE.InstancedMesh(new THREE.SphereGeometry(1,5,4),beadMat,130);
  const beadData=Array.from({length:130},()=>({x:(random()-.5)*1.37,y:(random()-.5)*.58,r:.0012+random()*.0018,speed:.008+random()*.014}));glass.add(beads);beads.frustumCulled=false;
  const dummy=new THREE.Object3D(),wipers=[];for(const x of [-.335,.365]){const arm=new THREE.Group();arm.position.set(x,-.277,.012);glass.add(arm);beam([0,0,0],[.01,.25,.013],.0045,black,arm);beam([.01,.20,.016],[.01,.462,.016],.007,graphite,arm);wipers.push(arm);}
  // Side glass follows the door opening (shape x = car z, y = height); the passenger pane drops
  // into the door with the window switch, the driver pane stays closed.
  const sideGlassMaterial=new THREE.MeshBasicMaterial({color:0x93b9c7,transparent:true,opacity:.045,side:THREE.DoubleSide,depthWrite:false});
  const sideGlassGeometry=new THREE.ShapeGeometry(sideGlassShape).rotateY(-Math.PI/2);
  const passengerGlass=new THREE.Mesh(sideGlassGeometry,sideGlassMaterial);passengerGlass.position.set(.742,0,0);car.add(passengerGlass);
  const driverGlass=new THREE.Mesh(sideGlassGeometry.clone(),sideGlassMaterial);driverGlass.position.set(-.742,0,0);add(driverGlass);
  const mapLight=new THREE.PointLight(0xffd19b,0,1.8,2);mapLight.position.set(.21,1.51,.015);scene.add(mapLight);
  glow(glowTexture(),0xf0b576,.08,car,[-.08,.770,-.38]).material.opacity=.10;
  // Static pieces, including all print/button/vent meshes, are merged by material
  // within each static or moving root. Interactive hits and displays stay separate.
  for(const [material,geometries] of staticParts){car.add(new THREE.Mesh(mergeGeometries(geometries,false),material));geometries.forEach(g=>g.dispose());}
  const movingRoots=[wheel,key,accelerationPointer,glass,...wipers,passengerGlass,dashScreen,tapePlane,auxPlane,mapLight];
  car.updateMatrixWorld(true);
  for(const root of [wheel,car]){
    const groups=new Map(),remove=[],inverse=root.matrixWorld.clone().invert();
    root.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isInstancedMesh||mesh.userData.action||mesh.material===hitMaterial||mesh.material.transparent&&!mesh.userData.factoryPrint)return;
      if(root===car&&movingRoots.some(part=>{let n=mesh;while(n){if(n===part)return true;n=n.parent;}return false;}))return;
      if(root===car&&mesh.parent===car&&!mesh.userData.factoryPrint)return;
      const g=(mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()).applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));if(!groups.has(mesh.material))groups.set(mesh.material,[]);groups.get(mesh.material).push(g);remove.push(mesh);
    });
    for(const [material,parts] of groups){root.add(new THREE.Mesh(mergeGeometries(parts,false),material));parts.forEach(g=>g.dispose());}remove.forEach(m=>{m.removeFromParent();m.geometry.dispose();});
  }
  atlas.texture.needsUpdate=true;
  let displayTimer=1,low=false,wiperPhase=0,lastTape=null,lastAux=null;
  function update(s,dt,time){
    accelerationPointer.rotation.z=-Math.max(-1,Math.min(1,s.steer))*.70;wheel.rotation.z=-s.steer*.5;key.rotation.z=s.ignition?-.65:0;mapLight.intensity=s.mapLight?1.5:0;
    passengerGlass.position.y+=((s.window?-.70:0)-passengerGlass.position.y)*Math.min(1,dt*2.5);
    wiperPhase+=dt*(s.wipers===2?3.4:1.9);for(const arm of wipers){const target=s.wipers?.62+Math.sin(wiperPhase)*.92:1.48;arm.rotation.z+=(target-arm.rotation.z)*Math.min(1,dt*14);}
    beads.visible=s.rain&&!low;beadMat.opacity=s.wipers?.085:.20;if(beads.visible){beadData.forEach((b,i)=>{b.y-=dt*b.speed;if(b.y<-.29)b.y=.29;dummy.position.set(b.x,b.y,.002);dummy.scale.set(b.r,b.r*(1.8+b.speed*90),b.r*.35);dummy.rotation.set(0,0,0);dummy.updateMatrix();beads.setMatrixAt(i,dummy.matrix);});beads.instanceMatrix.needsUpdate=true;}
    displayTimer+=dt;if(displayTimer>.10){displayTimer=0;instruments.draw(s,time);dashMaterial.color.setScalar(s.dimmer);
      if(lastTape!==s.tape){lastTape=s.tape;const c=tapeDisplay.ctx;c.fillStyle='#07120d';c.fillRect(0,0,512,128);c.fillStyle=s.tape?'#39ce79':'#28533b';c.font='26px Arial';c.fillText(s.tape?'TAPE   ▶   SIDE A':'TAPE   II   SIDE A',17,45);c.font='20px Arial';c.fillText('LOCAL TAPE',17,99);tapeDisplay.texture.needsUpdate=true;}
      if(s.ignition!==lastAux){lastAux=s.ignition;drawRoundGauges(s);accelerationPointer.material.color.set(s.ignition?0x71d49b:0x244535);}


    }
  }
  instruments.draw({ignition:false,lights:1,hazards:false,parked:true,speed:0,rpm:0,trip:0,dimmer:1},0);
  return{update,setQuality:value=>low=value,car,wheel,instruments,diagnostics:()=>({referenceTrim:'1984 Z31 Turbo 50th Anniversary automatic',revision:'cabin-shell-1',authoring:'Blender 5.2.1 original curved meshes',authoredMeshTriangles:Object.values(driverGeometry.meshes).reduce((total,m)=>total+m.index.length/3,0),materials:'authored normal, pigment, roughness and seat-seam AO; no displacement',factoryMeasured:false,labelAtlasCount:atlasIndex,controlTargets:targets.length,clusterSizeMeters:[.740,.271],wheelDiameterMeters:.410})};
}




