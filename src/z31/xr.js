import * as THREE from 'three/webgpu';
import {canvasTexture} from './visuals.js';
import {WHEEL_LOCK} from './state.js';
import {performanceProfile} from '../platform/performanceProfile.js';
const X_AXIS=new THREE.Vector3(1,0,0);
// Hand position in the steering wheel's own plane (before its steering rotation): x right, y up,
// z out of the rim plane. Shared by VR grip steering and its tests.
export function wheelPlanePoint(wheel,world,out=new THREE.Vector3()){
  wheel.parent.updateWorldMatrix(true,false);out.copy(world);wheel.parent.worldToLocal(out);out.sub(wheel.position).applyAxisAngle(X_AXIS,-wheel.rotation.x);return out;
}
// Unwrapped angle change between two hand angles.
export const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
// Hysteresis prevents a held pinch from repeatedly clicking. Tracking must first
// see an open hand, including after a tracking loss or a controller/hand switch.
export function updatePinch(state,distance){
  if(!Number.isFinite(distance)){state.armed=false;state.pinching=false;return 'lost';}
  if(distance>.032){const released=state.pinching;state.armed=true;state.pinching=false;return released?'end':null;}
  if(state.armed&&!state.pinching&&distance<.022){state.pinching=true;return 'start';}
  return null;
}
export function recenterTransform(position, yaw, seat) {
  const rotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-yaw);
  return { rotation, position:seat.clone().sub(new THREE.Vector3(position.x,position.y,position.z).applyQuaternion(rotation)) };
}
// onEvent(type,detail) and onPulse(intensity) feed the optional session log (sessionLog.js).
// items (optional, the glove box kit's xrItems): grip or pinch near an item to hold it, trigger
// to use it, let go to put it back.
export function createXR({renderer,camera,rig,seat,targets,activate,notify,park,wheel=null,getSteer=()=>0,onGesture=()=>{},onEvent=()=>{},onPulse=()=>{},items=null}) {
  renderer.xr.enabled=true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setFramebufferScaleFactor(performanceProfile.xrFramebufferScale);
  renderer.xr.setFoveation(performanceProfile.xrFoveation);
  const controllers=[],raycaster=new THREE.Raycaster(),q=new THREE.Quaternion(),origin=new THREE.Vector3(),direction=new THREE.Vector3(),tipTextures=new Map();
  const jointDummy=new THREE.Object3D(),nearBounds=new THREE.Box3(),handTip=new THREE.Vector3(),handThumb=new THREE.Vector3();
  let pending=false,rawPose=null,frames=0,views=0,lastInput={},visible=true;
  const button=document.querySelector('#enter-vr'),status=document.querySelector('#xr-status');
  for(let i=0;i<2;i++){
    const c=renderer.xr.getController(i),grip=renderer.xr.getControllerGrip(i);
    rig.add(c,grip);controllers.push(c);c.userData.buttons=[];
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,0,-1)]),new THREE.LineBasicMaterial({color:i?0x81dcbb:0xe2b481,transparent:true,opacity:.75}));
    line.scale.z=1;line.visible=false;c.add(line);c.userData.line=line;
    const cursor=new THREE.Mesh(new THREE.SphereGeometry(.005,6,4),new THREE.MeshBasicMaterial({color:0xadffc5,depthTest:false}));cursor.visible=false;const tip=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,depthTest:false,depthWrite:false}));tip.scale.set(.18,.03,1);tip.visible=false;sceneAdd(cursor);sceneAdd(tip);c.userData.cursor=cursor;c.userData.tip=tip;
    const handle=new THREE.Mesh(new THREE.CapsuleGeometry(.021,.075,3,6),new THREE.MeshStandardMaterial({color:0x293d47,roughness:.6}));handle.rotation.x=Math.PI/4;grip.add(handle);grip.visible=false;
    const joints=new THREE.InstancedMesh(new THREE.SphereGeometry(1,6,4),new THREE.MeshBasicMaterial({color:0xa4d5c2}),25);
    joints.name='Tracked hand joints';joints.visible=false;joints.frustumCulled=false;joints.userData.collisionHeightIgnore=true;rig.add(joints);
    c.userData.handVisual=joints;c.userData.handPoint=new THREE.Vector3();c.userData.pinch={armed:false,pinching:false};
    c.addEventListener('connected',e=>{c.userData.source=e.data;c.userData.grab=null;c.userData.pinch={armed:false,pinching:false};line.visible=true;grip.visible=!e.data.hand;handle.visible=!e.data.hand;});
    c.addEventListener('disconnected',()=>{items?.release(i);items?.lost(i);const heldHand=!!c.userData.source?.hand&&!!c.userData.grab;c.userData.source=null;c.userData.grab=null;c.userData.pinch={armed:false,pinching:false};line.visible=false;grip.visible=false;joints.visible=false;cursor.visible=false;tip.visible=false;grabBase();if(heldHand&&!controllers.some(other=>other.userData.grab))park();});
    c.addEventListener('selectstart',()=>{
      onGesture();// resume audio inside the runtime's user gesture, including hand selects
      if(c.userData.source?.hand)return;// hand pinches are handled once from tracked joints
      if(c.userData.grab)return;// that hand's trigger is the pedal while it holds the wheel
      if(items?.holding(i)){const message=items.use(i);if(message)notify(message);return;}// trigger uses what the hand holds
      const hit=pick(c);if(hit){hit.object.userData.onPress?.();activate(hit.object.userData.action);buzz(c,.3,25);}
    });
    // Grip (squeeze) near the rim takes hold of the wheel; turning the hand turns the wheel.
    c.addEventListener('squeezestart',()=>{
      // A glove box item within reach of the grip comes first; otherwise the rim.
      if(!c.userData.source?.hand&&!items?.grab(i,gripPosition(c).clone()))startGrab(c);
    });
    c.addEventListener('squeezeend',()=>{if(!c.userData.source?.hand&&!items?.release(i))releaseGrab(c);});
    c.userData.grip=grip;
  }
  const RIM=.19,GRAB_REACH=.11,handLocal=new THREE.Vector3(),haptics={sent:0,noActuator:0,rejected:0,resolvedFalse:0};
  items?.bindHaptics((i,intensity,ms)=>buzz(controllers[i],intensity,ms));
  // One controller pulse, counted so a headset log shows whether the runtime accepted it.
  function buzz(c,intensity,ms){
    if(c.userData.source?.hand)return;
    const a=c.userData.source?.gamepad?.hapticActuators?.[0];if(!c.userData.source)return;
    if(!a?.pulse){haptics.noActuator++;return;}
    haptics.sent++;onPulse(intensity);a.pulse(intensity,ms)?.then?.(ok=>{if(ok===false)haptics.resolvedFalse++;},()=>haptics.rejected++);
  }
  // When the number of hands on the wheel changes, every hand restarts from the current angle.
  function gripPosition(c){return c.userData.source?.hand?origin.copy(c.userData.handPoint):c.userData.grip.getWorldPosition(origin);}
  function grabBase(){const steer=getSteer();for(const c of controllers){const g=c.userData.grab;if(!g)continue;const p=wheelPlanePoint(wheel,gripPosition(c),handLocal);g.angle=Math.atan2(p.y,p.x);g.steer=steer;}}
  function startGrab(c){
    if(!wheel)return false;const p=wheelPlanePoint(wheel,gripPosition(c),handLocal),miss=Math.hypot(Math.hypot(p.x,p.y)-RIM,p.z);
    // Bare fingertips must actually touch the rim. A controller grip gets the
    // wider reach allowance needed for its handle; using that for hands steals
    // pinches aimed at the nearby ignition and wheel switches.
    if(miss>(c.userData.source?.hand ? .045 : GRAB_REACH))return false;
    c.userData.grab={angle:Math.atan2(p.y,p.x),steer:getSteer()};grabBase();
    onEvent('grab',{hand:c.userData.source?.handedness,fromRim:+miss.toFixed(3),hands:controllers.filter(o=>o.userData.grab).length});buzz(c,.4,30);return true;
  }
  function releaseGrab(c){if(c.userData.grab)onEvent('release',{hand:c.userData.source?.handedness,steer:+getSteer().toFixed(2)});c.userData.grab=null;grabBase();}
  function updateHand(c,frame){
    const source=c.userData.source,visual=c.userData.handVisual,reference=renderer.xr.getReferenceSpace();
    if(!source?.hand){visual.visible=false;return;}
    const tip=frame.getJointPose(source.hand.get('index-finger-tip'),reference),thumb=frame.getJointPose(source.hand.get('thumb-tip'),reference);
    const distance=tip&&thumb?handTip.copy(tip.transform.position).distanceTo(handThumb.copy(thumb.transform.position)):NaN;
    const event=updatePinch(c.userData.pinch,distance);
    if(!Number.isFinite(distance)){
      items?.release(controllers.indexOf(c));items?.lost(controllers.indexOf(c));
      const held=!!c.userData.grab;releaseGrab(c);visual.visible=false;c.userData.line.visible=false;c.userData.cursor.visible=false;c.userData.tip.visible=false;
      if(held&&!controllers.some(other=>other.userData.grab))park();return;
    }
    c.userData.handPoint.copy(handTip).add(handThumb).multiplyScalar(.5);rig.localToWorld(c.userData.handPoint);
    let count=0;
    for(const joint of source.hand.values()){
      const pose=frame.getJointPose(joint,reference);if(!pose)continue;
      jointDummy.position.copy(pose.transform.position);jointDummy.scale.setScalar(Math.min(.012,pose.radius||.007));jointDummy.updateMatrix();visual.setMatrixAt(count++,jointDummy.matrix);
    }
    visual.count=count;visual.instanceMatrix.needsUpdate=true;visual.visible=count>0;
    if(event==='end'){releaseGrab(c);items?.release(controllers.indexOf(c));}
    if(event!=='start')return;
    // A pinch on a glove box item holds it until the fingers open.
    if(items?.grab(controllers.indexOf(c),c.userData.handPoint,.03))return;
    // Close controls use the pinch position; beyond arm's reach use the runtime's
    // standard aiming ray. A pinch on the rim holds it until the fingers open.
    let near=null,best=.025;
    for(const target of targets){const distance=nearBounds.setFromObject(target).distanceToPoint(c.userData.handPoint);if(distance<best){best=distance;near=target;}}
    if(!near&&startGrab(c))return;
    const hit=near|| (c.visible?pick(c)?.object:null);
    if(hit){hit.userData.onPress?.();activate(hit.userData.action);}
  }
  function sceneAdd(object){rig.parent.add(object);}
  function pick(c){
    c.getWorldPosition(origin);c.getWorldQuaternion(q);direction.set(0,0,-1).applyQuaternion(q);raycaster.set(origin,direction);raycaster.far=2.5;
    const hit=raycaster.intersectObjects(targets,false)[0];c.userData.line.scale.z=hit?hit.distance:1.5;c.userData.cursor.visible=!!hit;c.userData.tip.visible=!!hit;
    if(hit){c.userData.cursor.position.copy(hit.point);c.userData.tip.position.copy(hit.point);c.userData.tip.position.y+=.044;const id=hit.object.userData.action;if(!tipTextures.has(id)){tipTextures.set(id,canvasTexture(384,64,(ctx,w,h)=>{ctx.fillStyle='#152820';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#9ad5ac';ctx.strokeRect(1,1,w-2,h-2);ctx.fillStyle='#baf0ca';ctx.font='27px monospace';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(id.replace(/([A-Z])/g,' $1').toUpperCase(),w/2,h/2);}).texture);}if(c.userData.tip.material.map!==tipTextures.get(id)){c.userData.tip.material.map=tipTextures.get(id);c.userData.tip.material.needsUpdate=true;}}return hit;
  }
  function recenter(){if(renderer.xr.isPresenting){pending=true;onEvent('recenter');notify('Seat centered — look forward');}else{rig.position.set(0,0,0);rig.quaternion.identity();camera.position.copy(seat);camera.rotation.set(-.10,0,0,'YXZ');notify('View centered');}}
  function onSessionStart(){park();pending=true;frames=0;views=0;visible=true;document.body.classList.add('xr-active');camera.position.set(0,0,0);camera.quaternion.identity();button.textContent='Exit VR';const session=renderer.xr.getSession(),targetHz=performanceProfile.xrTargetHz;if(session.supportedFrameRates?.includes(targetHz))session.updateTargetFrameRate?.(targetHz)?.catch(()=>{});session.addEventListener('visibilitychange',()=>{visible=session.visibilityState==='visible';onEvent('visibility',{state:session.visibilityState});if(!visible)park();});}
  renderer.xr.addEventListener('sessionstart',onSessionStart);
  renderer.xr.addEventListener('sessionend',()=>{park();controllers.forEach(c=>{c.userData.grab=null;c.userData.pinch={armed:false,pinching:false};c.userData.handVisual.visible=false;c.userData.cursor.visible=false;c.userData.tip.visible=false;});rig.position.set(0,0,0);rig.quaternion.identity();camera.position.copy(seat);camera.rotation.set(-.10,0,0,'YXZ');camera.fov=69;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();document.body.classList.remove('xr-active');button.textContent='Enter VR';rawPose=null;[0,1].forEach(i=>{items?.release(i);items?.lost(i);});});
  async function check(){try{const supported=!!navigator.xr&&await navigator.xr.isSessionSupported('immersive-vr');button.textContent=supported?'Enter VR':'Check VR runtime';status.textContent=supported?(performanceProfile.standaloneXR?'Quest optimized · sit, look forward, enter VR.':'VR runtime available · sit, look forward, enter VR.'):'Open in Quest Browser, or connect Quest Link / SteamVR and retry in Chrome or Edge.';return supported;}catch(e){status.textContent=e.message;return false;}}
  button.addEventListener('click',async()=>{try{
    onGesture();
    if(renderer.xr.isPresenting){await renderer.xr.getSession().end();return;}
    if(!await check()){notify('No immersive VR runtime detected');return;}
    const session=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor','layers','hand-tracking']});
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
    if(!visible){for(const c of controllers){c.userData.grab=null;c.userData.pinch={armed:false,pinching:false};c.userData.handVisual.visible=false;}return lastInput;}
    for(const c of controllers)updateHand(c,frame);
    // Both thumbsticks drive; per axis the stick pushed furthest wins, so a resting or drifting
    // stick cannot cancel the other one.
    let grabTurn=0,grabs=0,grabSteer=0;
    for(const c of controllers){if(!c.userData.source)continue;const g=c.userData.grab,gp=c.userData.source.gamepad,index=controllers.indexOf(c);
      if(items){if(!c.userData.source.hand){c.userData.grip.getWorldPosition(origin);c.userData.grip.getWorldQuaternion(q);items.track(index,origin,q);}
        else if(c.userData.handVisual.visible){c.getWorldQuaternion(q);items.track(index,c.userData.handPoint,q);}}
      if(g){c.userData.line.visible=false;c.userData.cursor.visible=false;c.userData.tip.visible=false;
        const p=wheelPlanePoint(wheel,gripPosition(c),handLocal);grabTurn+=angleDelta(g.angle,Math.atan2(p.y,p.x));grabSteer=g.steer;grabs++;
        // Right trigger accelerates, left trigger brakes (and reverses from a stop).
        const pedal=c.userData.source.hand?0:gp?.buttons[0]?.value||0;if(pedal>.05)lastInput.throttle=(c.userData.source.handedness==='left'?-1:1)*pedal;
      }else if(items?.holding(index)){c.userData.line.visible=false;c.userData.cursor.visible=false;c.userData.tip.visible=false;}
      else if(c.visible&&(!c.userData.source.hand||c.userData.handVisual.visible)){c.userData.line.visible=true;pick(c);}
      if(c.userData.source.hand)continue;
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
  return {update,recenter,check,pulse,
    collisionHideObjects:controllers.flatMap(c=>[c.userData.line,c.userData.grip,c.userData.cursor,c.userData.tip,c.userData.handVisual]),
    diagnostics:()=>({presenting:renderer.xr.isPresenting,frames,views,controllers:controllers.filter(c=>c.userData.source&&!c.userData.source.hand).length,trackedHands:controllers.filter(c=>c.userData.source?.hand&&c.userData.handVisual.visible).length,handTrackingRequested:true,handGestures:'pinch to select; pinch the rim to steer; use Cruise and Park',handPoints:controllers.filter(c=>c.userData.source?.hand).map(c=>({hand:c.userData.source.handedness,position:c.userData.handPoint.toArray()})),handsOnWheel:controllers.filter(c=>c.userData.grab).length,haptics:{...haptics},rawPosition:rawPose?{x:rawPose.position.x,y:rawPose.position.y,z:rawPose.position.z}:null,rigPosition:rig.position.toArray(),worldScale:rig.scale.toArray()})};
}
