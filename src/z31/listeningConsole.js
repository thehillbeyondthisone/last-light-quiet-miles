import * as THREE from 'three/webgpu';

// One fold-up folio carries the existing live surfaces. The smaller Blender
// cockpit needs its own anchor: the old accessory mount is inside its dash.
// No new housing geometry, lights, render targets or per-eye work is created.
const consoles=new WeakMap();
export const LISTENING_CONSOLE=Object.freeze({
  screen:{width:.254,height:.166,x:-.091,y:-.205},
  keys:{width:.166,height:.166,x:.137,y:-.205},
  route:{width:.254,height:.036,x:-.091,y:-.310},
});
export function getListeningConsole(cockpit){
  if(!cockpit.car)return null;
  if(consoles.has(cockpit))return consoles.get(cockpit);
  const hinge=new THREE.Group();hinge.name='Passenger listening folio / shared hinge';
  hinge.userData.collisionHeightIgnore=true;hinge.rotation.order='YXZ';hinge.rotation.y=-.20;
  hinge.position.set(...(cockpit.master?[.50,.90,-.235]:[.51,1.04,-.425]));cockpit.car.add(hinge);
  let fold=0;
  const console={hinge,layout:LISTENING_CONSOLE,update(state,dt){
    const open=state.glovebox||cockpit.glovebox?.doorAmount?.()>.02;
    fold+=((open?1:0)-fold)*Math.min(1,dt*6);
    // Lift the printed face towards the driver. Folding forwards pushes it
    // through the rebuilt dashboard and exposes a black slit across its top.
    hinge.rotation.x=(cockpit.master?-1.35:1.35)*fold;
  }};
  consoles.set(cockpit,console);return console;
}
