import * as THREE from 'three/webgpu';
import {canvasTexture} from './visuals.js';
import {WHEEL_LOCK} from './state.js';
const X_AXIS=new THREE.Vector3(1,0,0);
// Hand position in the steering wheel's own plane (before its steering rotation): x right, y up,
// z out of the rim plane. Shared by VR grip steering and its tests.
export function wheelPlanePoint(wheel,world,out=new THREE.Vector3()){
  wheel.parent.updateWorldMatrix(true,false);out.copy(world);wheel.parent.worldToLocal(out);out.sub(wheel.position).applyAxisAngle(X_AXIS,-wheel.rotation.x);return out;
}
// Unwrapped angle change between two hand angles.
export const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export function recenterTransform(position, yaw, seat) {
  const rotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-yaw);
  return { rotation, position:seat.clone().sub(new THREE.Vector3(position.x,position.y,position.z).applyQuaternion(rotation)) };
}
// onEvent(type,detail) and onPulse(intensity) feed the optional session log (sessionLog.js).
export function createXR({renderer,camera,rig,seat,targets,activate,notify,park,wheel=null,getSteer=()=>0,onEvent=()=>{},onPulse=()=>{}}) {
  renderer.xr.enabled=true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setFramebufferScaleFactor(1);
  renderer.xr.setFoveation(.5);
  const controllers=[],raycaster=new THREE.Raycaster(),q=new THREE.Quaternion(),origin=new THREE.Vector3(),direction=new THREE.Vector3(),tipTextures=new Map();
  let pending=false,rawPose=null,frames=0,views=0,lastInput={},visible=true;
  const button=document.querySelector('#enter-vr'),status=document.querySelector('#xr-status');
  for(let i=0;i<2;i++){
    const c=renderer.xr.getController(i),grip=renderer.xr.getControllerGrip(i);
    rig.add(c,grip);controllers.push(c);c.userData.buttons=[];
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,0,-1)]),new THREE.LineBasicMaterial({color:i?0x81dcbb:0xe2b481,transparent:true,opacity:.75}));
    line.scale.z=1;line.visible=false;c.add(line);c.userData.line=line;
    const cursor=new THREE.Mesh(new THREE.SphereGeometry(.005,6,4),new THREE.MeshBasicMaterial({color:0xadffc5,depthTest:false}));cursor.visible=false;const tip=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,depthTest:false,depthWrite:false}));tip.scale.set(.18,.03,1);tip.visible=false;sceneAdd(cursor);sceneAdd(tip);c.userData.cursor=cursor;c.userData.tip=tip;
    const handle=new THREE.Mesh(new THREE.CapsuleGeometry(.021,.075,3,6),new THREE.MeshStandardMaterial({color:0x293d47,roughness:.6}));handle.rotation.x=Math.PI/4;grip.add(handle);grip.visible=false;
    c.addEventListener('connected',e=>{c.userData.source=e.data;line.visible=true;grip.visible=true;});
    c.addEventListener('disconnected',()=>{c.userData.source=null;line.visible=false;grip.visible=false;cursor.visible=false;tip.visible=false;});
    c.addEventListener('selectstart',()=>{
      if(c.userData.grab)return;// that hand's trigger is the pedal while it holds the wheel
      const hit=pick(c);if(hit){hit.object.userData.onPress?.();activate(hit.object.userData.action);buzz(c,.3,25);}
    });
    // Grip (squeeze) near the rim takes hold of the wheel; turning the hand turns the wheel.
    c.addEventListener('squeezestart',()=>{
      if(!wheel)return;grip.getWorldPosition(origin);const p=wheelPlanePoint(wheel,origin,handLocal),miss=Math.hypot(Math.hypot(p.x,p.y)-RIM,p.z);
      if(miss>GRAB_REACH){onEvent('grabMiss',{hand:c.userData.source?.handedness,fromRim:+miss.toFixed(3)});return;}
      c.userData.grab={angle:Math.atan2(p.y,p.x),steer:getSteer()};grabBase();
      onEvent('grab',{hand:c.userData.source?.handedness,fromRim:+miss.toFixed(3),angle:+c.userData.grab.angle.toFixed(2),hands:controllers.filter(o=>o.userData.grab).length});
      buzz(c,.4,30);
    });
    c.addEventListener('squeezeend',()=>{if(c.userData.grab)onEvent('release',{hand:c.userData.source?.handedness,steer:+getSteer().toFixed(2)});c.userData.grab=null;grabBase();});
    c.userData.grip=grip;
  }
  const RIM=.19,GRAB_REACH=.11,handLocal=new THREE.Vector3(),haptics={sent:0,noActuator:0,rejected:0,resolvedFalse:0};
  // One controller pulse, counted so a headset log shows whether the runtime accepted it.
  function buzz(c,intensity,ms){
    const a=c.userData.source?.gamepad?.hapticActuators?.[0];if(!c.userData.source)return;
    if(!a?.pulse){haptics.noActuator++;return;}
    haptics.sent++;onPulse(intensity);a.pulse(intensity,ms)?.then?.(ok=>{if(ok===false)haptics.resolvedFalse++;},()=>haptics.rejected++);
  }
  // When the number of hands on the wheel changes, every hand restarts from the current angle.
  function grabBase(){const steer=getSteer();for(const c of controllers){const g=c.userData.grab;if(!g)continue;c.userData.grip.getWorldPosition(origin);const p=wheelPlanePoint(wheel,origin,handLocal);g.angle=Math.atan2(p.y,p.x);g.steer=steer;}}
  function sceneAdd(object){rig.parent.add(object);}
  function pick(c){
    c.getWorldPosition(origin);c.getWorldQuaternion(q);direction.set(0,0,-1).applyQuaternion(q);raycaster.set(origin,direction);raycaster.far=2.5;
    const hit=raycaster.intersectObjects(targets,false)[0];c.userData.line.scale.z=hit?hit.distance:1.5;c.userData.cursor.visible=!!hit;c.userData.tip.visible=!!hit;
    if(hit){c.userData.cursor.position.copy(hit.point);c.userData.tip.position.copy(hit.point);c.userData.tip.position.y+=.044;const id=hit.object.userData.action;if(!tipTextures.has(id)){tipTextures.set(id,canvasTexture(384,64,(ctx,w,h)=>{ctx.fillStyle='#152820';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#9ad5ac';ctx.strokeRect(1,1,w-2,h-2);ctx.fillStyle='#baf0ca';ctx.font='27px monospace';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(id.replace(/([A-Z])/g,' $1').toUpperCase(),w/2,h/2);}).texture);}if(c.userData.tip.material.map!==tipTextures.get(id)){c.userData.tip.material.map=tipTextures.get(id);c.userData.tip.material.needsUpdate=true;}}return hit;
  }
  function recenter(){if(renderer.xr.isPresenting){pending=true;onEvent('recenter');notify('Seat centered — look forward');}else{rig.position.set(0,0,0);rig.quaternion.identity();camera.position.copy(seat);camera.rotation.set(-.10,0,0,'YXZ');notify('View centered');}}
  function onSessionStart(){park();pending=true;frames=0;views=0;visible=true;document.body.classList.add('xr-active');camera.position.set(0,0,0);camera.quaternion.identity();button.textContent='Exit VR';const session=renderer.xr.getSession();if(session.supportedFrameRates?.includes(72))session.updateTargetFrameRate?.(72)?.catch(()=>{});session.addEventListener('visibilitychange',()=>{visible=session.visibilityState==='visible';onEvent('visibility',{state:session.visibilityState});if(!visible)park();});}
  renderer.xr.addEventListener('sessionstart',onSessionStart);
  renderer.xr.addEventListener('sessionend',()=>{park();controllers.forEach(c=>{c.userData.cursor.visible=false;c.userData.tip.visible=false;});rig.position.set(0,0,0);rig.quaternion.identity();camera.position.copy(seat);camera.rotation.set(-.10,0,0,'YXZ');camera.fov=69;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();document.body.classList.remove('xr-active');button.textContent='Enter VR';rawPose=null;});
  async function check(){try{const supported=!!navigator.xr&&await navigator.xr.isSessionSupported('immersive-vr');button.textContent=supported?'Enter VR':'Check VR runtime';status.textContent=supported?'VR runtime available · sit, look forward, enter VR.':'Connect Quest Link / SteamVR, then retry in Chrome or Edge.';return supported;}catch(e){status.textContent=e.message;return false;}}
  button.addEventListener('click',async()=>{try{
    if(renderer.xr.isPresenting){await renderer.xr.getSession().end();return;}
    if(!await check()){notify('No immersive VR runtime detected');return;}
    const session=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor','layers']});
    await renderer.xr.setSession(session);
  }catch(e){status.textContent=`VR entry: ${e.message}`;notify('VR entry failed — see runtime status');console.warn('XR entry',e);}});
  check();
  function update(frame){
    lastInput={throttle:0,steer:0};if(!frame||!renderer.xr.isPresenting)return lastInput;
    frames++;const pose=frame.getViewerPose(renderer.xr.getReferenceSpace());
    if(pose){views=pose.views.length;rawPose=pose.transform; if(pending){
      const orientation=pose.transform.orientation;q.set(orientation.x,orientation.y,orientation.z,orientation.w);
      const yaw=new THREE.Euler().setFromQuaternion(q,'YXZ').y;
      const t=recenterTransform(pose.transform.position,yaw,seat);rig.position.copy(t.position);rig.quaternion.copy(t.rotation);rig.updateMatrixWorld(true);pending=false;
    }}
    if(!visible)return lastInput;
    // Both thumbsticks drive; per axis the stick pushed furthest wins, so a resting or drifting
    // stick cannot cancel the other one.
    let grabTurn=0,grabs=0,grabSteer=0;
    for(const c of controllers){if(!c.userData.source)continue;const g=c.userData.grab,gp=c.userData.source.gamepad;
      if(g){c.userData.line.visible=false;c.userData.cursor.visible=false;c.userData.tip.visible=false;
        c.userData.grip.getWorldPosition(origin);const p=wheelPlanePoint(wheel,origin,handLocal);grabTurn+=angleDelta(g.angle,Math.atan2(p.y,p.x));grabSteer=g.steer;grabs++;
        // Right trigger accelerates, left trigger brakes (and reverses from a stop).
        const pedal=gp?.buttons[0]?.value||0;if(pedal>.05)lastInput.throttle=(c.userData.source.handedness==='left'?-1:1)*pedal;
      }else{c.userData.line.visible=true;pick(c);}
      if(!gp)continue;
      const axes=gp.axes.length>=4?gp.axes.slice(2,4):gp.axes;
      if(Math.abs(axes[1]||0)>.15&&Math.abs(axes[1])>Math.abs(lastInput.throttle))lastInput.throttle=-(axes[1]||0);
      if(Math.abs(axes[0]||0)>.15&&Math.abs(axes[0])>Math.abs(lastInput.steer))lastInput.steer=axes[0];
      if(gp.buttons[4]?.pressed&&!c.userData.buttons[4])recenter();
      if(gp.buttons[5]?.pressed&&!c.userData.buttons[5])park();
      // Thumbstick click drops a marker in the session log ("something felt off here"), confirmed by a double tap.
      if(gp.buttons[3]?.pressed&&!c.userData.buttons[3]){onEvent('marker',{hand:c.userData.source.handedness});buzz(c,.6,40);setTimeout(()=>buzz(c,.6,40),120);}
      c.userData.buttons=gp.buttons.map(b=>b.pressed);
    }
    // Turning the hands clockwise (negative angle) steers right; the drawn wheel follows exactly.
    if(grabs){lastInput.steer=Math.max(-1,Math.min(1,grabSteer-grabTurn/grabs/WHEEL_LOCK));lastInput.directSteer=true;}
    lastInput.hands=grabs;
    return lastInput;
  }
  function pulse(intensity,ms){for(const c of controllers)buzz(c,intensity,ms);}
  return {update,recenter,check,pulse,diagnostics:()=>({presenting:renderer.xr.isPresenting,frames,views,controllers:controllers.filter(c=>c.userData.source).length,handsOnWheel:controllers.filter(c=>c.userData.grab).length,haptics:{...haptics},rawPosition:rawPose?{x:rawPose.position.x,y:rawPose.position.y,z:rawPose.position.z}:null,rigPosition:rig.position.toArray(),worldScale:rig.scale.toArray()})};
}
