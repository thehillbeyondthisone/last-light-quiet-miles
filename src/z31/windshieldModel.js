// A small local history field, not a scene render target. Coordinates are meters
// in the actual windshield plane; the two blade pivots match cockpit.js.
import {rainIntensity} from './driveWeather.js';
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const finite=(v,fallback=0)=>Number.isFinite(v)?v:fallback;
export const WINDSHIELD={width:1.40,height:.59,pivotY:-.277,pivots:[-.335,.365],bladeStart:.20,bladeEnd:.462,parkAngle:1.48};
export const WIPER_WATER_BINS=16;
// A normalized wetness cell represents this much water-film thickness. Pickups
// therefore share cubic-metre units with the actual bead volumes.
export const WIPER_FILM_THICKNESS=.000012;
const DEMISTER_OUTLETS=[-.51,0,.51];

export function windshieldAirflow(s={}){
  const heading=finite(s.heading),wx=finite(s.weatherWindX),wz=finite(s.weatherWindZ),speed=finite(s.speed)/3.6;
  const crosswind=Math.cos(heading)*wx-Math.sin(heading)*wz;
  const headwind=speed+Math.sin(heading)*wx+Math.cos(heading)*wz;
  return {x:clamp(crosswind*.006,-.065,.065),y:clamp(-.016+Math.max(0,headwind)*.0027,-.025,.10),speed:Math.abs(speed),crosswind};
}

export function createWindshieldModel({width=96,height=40}={}){
  const count=width*height,wetness=new Float32Array(count).fill(.55),trails=new Float32Array(count),clear=new Float32Array(count),pixels=new Uint8Array(count*4);
  const cells=Array.from({length:count},(_,i)=>{
    const x=((i%width+.5)/width-.5)*WINDSHIELD.width,y=(Math.floor(i/width)+.5)/height*WINDSHIELD.height-WINDSHIELD.height/2;
    const blades=WINDSHIELD.pivots.map(pivot=>{const dx=x-pivot,dy=y-WINDSHIELD.pivotY;return {radius:Math.hypot(dx,dy),angle:Math.atan2(-dx,dy)};});
    const breath=Math.exp(-(((x+.326)/.155)**2+((y+.19)/.096)**2));
    return {x,y,blades,breath,grain:.72+.28*Math.sin(x*137+y*79)**2,edge:clamp(Math.min(.7-Math.abs(x),.295-Math.abs(y))/.025)};
  });
  let angle=WINDSHIELD.parkAngle,phase=0,timer=1,defrostCharge=0,version=0,totalWiped=0,low=false,airflow=windshieldAirflow(),lastRain=1,lastFog=0;
  let breathClock=0,breathFog=0;
  const pendingSweeps=[],sweepQueue=[],cellArea=WINDSHIELD.width*WINDSHIELD.height/count;
  function update(s={},dt=0){
    if(version===0&&rainIntensity(s)===0)wetness.fill(0);
    const delta=clamp(finite(dt),0,.1),mode=finite(s.wipers),before=angle;
    if(mode)phase+=delta*(mode===2?3.4:1.9);
    const target=mode?.62+Math.sin(phase)*.92:WINDSHIELD.parkAngle;
    angle+=(target-angle)*(1-Math.exp(-delta*14));
    if(Math.abs(angle-before)>.00005){
      const direction=Math.sign(angle-before),previous=pendingSweeps.at(-1);
      if(previous?.direction===direction){previous.toAngle=angle;previous.dt+=delta;}
      else {pendingSweeps.push({fromAngle:before,toAngle:angle,direction,dt:delta});if(pendingSweeps.length>8)pendingSweeps.shift();}
    }
    airflow=windshieldAirflow(s);timer+=delta;
    if(timer<(low?.2:1/15))return false;
    const step=Math.min(timer,.22);timer=0;
    lastRain=rainIntensity(s)*(s.roadCovered?.025:1);
    lastFog=clamp(finite(s.fog));
    const fan=s.ignition?clamp(finite(s.fan)/3):0,demist=fan*(s.defrost?1:.10),open=s.window||s.windowDriver||s.doorL||s.doorR;
    // An oval on the inside of the lower glass gathers with each breath.
    // Use the existing condensation channel. Outside blades cannot erase it.
    const sealed=!open&&s.ttopL!==false&&s.ttopR!==false;
    breathClock+=step;
    const exhale=.5+.5*Math.sin(1.37*breathClock+.24*Math.sin(breathClock*.52));
    const chill=clamp((72-finite(s.ambient,72))/18);
    const breathTarget=s.parked&&sealed&&!s.ignition?chill*clamp(lastFog*4)*(.07+.26*exhale):0;
    breathFog+=(breathTarget-breathFog)*(1-Math.exp(-step*(sealed?.86:1.7)));
    defrostCharge=clamp(defrostCharge+step*(demist>.01?demist*.32:-.09),0,3.8);
    const wetRate=lastRain*(.11+Math.min(40,airflow.speed)*.0018),dryRate=.008+airflow.speed*.0004;
    const sweeps=low?[]:pendingSweeps.flatMap(sweep=>WINDSHIELD.pivots.map((pivotX,blade)=>({
      ...sweep,blade,pivotX,waterByRadius:new Float32Array(WIPER_WATER_BINS),
    })));
    let wiped=0;
    for(let i=0;i<count;i++){
      const cell=cells[i];
      let wet=clamp(wetness[i]+step*(wetRate*(1-wetness[i])-dryRate*wetness[i])),trail=trails[i]*Math.exp(-step*1.1);
      if(sweeps.length){
        for(const sweep of sweeps){
          const blade=cell.blades[sweep.blade];
          const thickness=.008/Math.max(.18,blade.radius);
          if(blade.radius<WINDSHIELD.bladeStart||blade.radius>WINDSHIELD.bladeEnd+.012
            ||blade.angle<Math.min(sweep.fromAngle,sweep.toAngle)-thickness
            ||blade.angle>Math.max(sweep.fromAngle,sweep.toAngle)+thickness)continue;
          const beforeWipe=wet;
          // A thin uneven residual depends on radius and stroke direction. A
          // dry blade cannot manufacture a smear or a fresh bead at its tip.
          const striation=.5+.5*Math.sin(blade.radius*137+sweep.toAngle*9+sweep.direction*1.7);
          if(blade.radius>WINDSHIELD.bladeEnd-.009)wet*=.65;
          else {wet=Math.min(wet,.018+.020*(1-cell.grain)+striation*.010);wiped++;}
          const removed=Math.max(0,beforeWipe-wet);
          const bin=clamp(Math.floor((blade.radius-WINDSHIELD.bladeStart)/(WINDSHIELD.bladeEnd-WINDSHIELD.bladeStart)*WIPER_WATER_BINS),0,WIPER_WATER_BINS-1);
          sweep.waterByRadius[bin]+=removed*cellArea*WIPER_FILM_THICKNESS;
          trail=Math.max(trail,Math.min(1,beforeWipe/.55)*(.12+.15*cell.grain)*(.7+.3*striation));
        }
      }
      wetness[i]=wet;trails[i]=trail;
      const rise=cell.y+WINDSHIELD.height/2,reach=.075+defrostCharge*.16,spread=.072+rise*.35;
      let plume=0;
      for(const source of DEMISTER_OUTLETS)plume=Math.max(plume,Math.exp(-(((cell.x-source)/spread)**2))*Math.exp(-rise/reach));
      const clearing=plume*demist*2.2+(open?.14:0);
      clear[i]=clamp(clear[i]+step*(clearing*(1-clear[i])-(demist>.01?.018:.065)*clear[i]));
      const k=i*4;
      pixels[k]=Math.round(wet*cell.grain*cell.edge*255);
      pixels[k+1]=Math.round(clamp(lastFog+breathFog*cell.breath)*(1-clear[i])*(.65+.35*cell.grain)*cell.edge*255);
      pixels[k+2]=Math.round(trail*cell.edge*255);pixels[k+3]=255;
    }
    totalWiped+=wiped;pendingSweeps.length=0;
    for(const sweep of sweeps){sweepQueue.push(sweep);if(sweepQueue.length>64)sweepQueue.shift();}
    version++;return true;
  }
  function indexAt(x,y){return clamp(Math.floor((y/WINDSHIELD.height+.5)*height),0,height-1)*width+clamp(Math.floor((x/WINDSHIELD.width+.5)*width),0,width-1);}
  return {width,height,pixels,wetness,trails,clear,update,
    consumeWiperSweeps(){return sweepQueue.splice(0);},
    setQuality(value){low=!!value;timer=1;},
    sample(x,y){const i=indexAt(x,y);return {wetness:wetness[i],trail:trails[i],clear:clear[i]};},
    wetnessAt(x,y){return wetness[indexAt(x,y)];},
    get angle(){return angle;},get phase(){return phase;},get airflow(){return airflow;},get version(){return version;},
    diagnostics(){let wet=0,streak=0,demisted=0;for(let i=0;i<count;i++){wet+=wetness[i];streak+=trails[i];demisted+=clear[i];}return {historyResolution:[width,height],historyUpdateHz:low?5:15,version,low,wiperAngle:+angle.toFixed(3),wipedCells:totalWiped,meanWetness:+(wet/count).toFixed(3),meanTrail:+(streak/count).toFixed(3),meanDemisted:+(demisted/count).toFixed(3),defrostReach:+(.075+defrostCharge*.16).toFixed(3),rainExposure:+lastRain.toFixed(3),fog:lastFog,airflow:{...airflow},renderPasses:0};}
  };
}
