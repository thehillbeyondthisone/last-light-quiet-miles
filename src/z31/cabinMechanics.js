// Keep the little noises of a parked car on the vehicle bus. The bass input
// is a read-only reading from the stereo, already scaled by the volume knob.
const unit=value=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;
// The kick moves the card once. Steady bass and silence both let it settle.
export function createMirrorPendulum(){
  let vx=0,vz=0,previous=0;
  const pose={x:0,z:0};
  function update(s,dt,lateral,longitudinal){
    if(!(dt>0))return pose;
    const bass=s.muted?0:unit(s.speakerBass),hit=Math.max(0,bass-previous);
    previous=bass;
    vx+=hit*.92;
    const wind=(Number(!!s.window)-Number(!!s.windowDriver))*.14;
    const steps=Math.ceil(Math.min(dt,.25)*120),step=Math.min(dt,.25)/steps;
    for(let i=0;i<steps;i++){
      const length=.12,g=9.81;
      vz+=((-g*Math.sin(pose.z)+(wind-lateral)*Math.cos(pose.z))/length-1.2*vz)*step;
      vx+=((-g*Math.sin(pose.x)+longitudinal*Math.cos(pose.x))/length-1.2*vx)*step;
      pose.z=Math.max(-1,Math.min(1,pose.z+vz*step));
      pose.x=Math.max(-.8,Math.min(.8,pose.x+vx*step));
    }
    return pose;
  }
  return {pose,update,hang(speed){vz=speed;}};
}

export function createCabinMechanics(){
  let heat=0,untilTick=0,elapsed=0,index=0;
  let bass=0,hold=0;
  const output={ting:0,pan:0,frequency:0,rattle:0};
  // The first few clicks are close together. The exhaust never ticks like
  // the indicators, and the last few are almost lost in the rain.
  const intervals=[.74,1.55,.32,2.75,1.4,4.4,3.15,6.1,4.3,8.65,12.8];
  function update(s,dt){
    dt=Math.min(.25,Math.max(0,Number.isFinite(dt)?dt:0));
    output.ting=output.rattle=0;
    const on=!!s.ignition&&s.fuel!==0;
    if(on){
      heat=unit(s.coolant);
      index=elapsed=0;untilTick=intervals[0];
    }else if(heat>.08&&index<intervals.length){
      elapsed+=dt;untilTick-=dt;
      if(untilTick<=0){
        output.ting=heat*Math.exp(-elapsed/(12+21*heat));
        output.pan=index%3===1?-.34:.28;
        output.frequency=[1570,2120,1510,1090,1850][index%5];
        index++;
        untilTick+=(intervals[index]||0)*(1.42-.42*heat);
      }
    }
    const level=s.muted?0:unit(s.speakerBass);
    hold-=dt;
    const attack=level-bass;
    bass+=(level-bass)*(1-Math.exp(-dt*(attack>0?7:3.5)));
    if(dt>0&&level>.28&&attack>.095&&hold<=0&&!s.glovebox){
      output.rattle=unit(attack*2.4)*unit((level-.28)*3);
      hold=.38;
    }
    return output;
  }
  return {update};
}
