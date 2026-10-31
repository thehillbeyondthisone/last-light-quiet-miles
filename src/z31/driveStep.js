import {tick} from './state.js';

// Preserve wall-clock speed through ordinary slow frames. Collision and route
// guidance still run in steps of at most 50 ms; never catch up a suspended tab.
export function advanceDrive(state,delta,input={},world=null,guide=null,afterTick=()=>{}){
  const seconds=Math.max(0,Math.min(.25,Number.isFinite(delta)?delta:0));
  const steps=Math.max(1,Math.ceil(seconds/.05)),dt=seconds/steps;
  for(let i=0;i<steps;i++){
    const guidance=guide?.update(state,dt,input);
    tick(state,dt,guidance?{...input,steer:guidance.steer,cruiseSpeedLimit:guidance.speedLimit}:input,world);
    afterTick(state);
  }
  return steps;
}
