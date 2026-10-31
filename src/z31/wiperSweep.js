import {WINDSHIELD} from './windshieldModel.js';

// Signed annular sweep in the same glass-local coordinates as cockpit blades.
export function wiperSweepPoint(x,y,sweep,padding=0){
  const dx=x-sweep.pivotX,dy=y-WINDSHIELD.pivotY,radius=Math.hypot(dx,dy);
  if(radius<WINDSHIELD.bladeStart-padding||radius>WINDSHIELD.bladeEnd+padding)return null;
  const angle=Math.atan2(-dx,dy),angularPadding=(padding+.002)/Math.max(.18,radius);
  if(angle<Math.min(sweep.fromAngle,sweep.toAngle)-angularPadding||angle>Math.max(sweep.fromAngle,sweep.toAngle)+angularPadding)return null;
  return{radius,angle,bin:Math.max(0,Math.min(15,Math.floor((radius-WINDSHIELD.bladeStart)/(WINDSHIELD.bladeEnd-WINDSHIELD.bladeStart)*16)))};
}
