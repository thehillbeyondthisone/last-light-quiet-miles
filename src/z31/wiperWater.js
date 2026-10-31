import {WINDSHIELD,WIPER_WATER_BINS} from './windshieldModel.js';

const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,value));
const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const sphereVolume=radius=>4/3*Math.PI*radius**3;

// Per-blade reservoirs use cubic metres, matching model film pickup and sphere
// bead volumes. Ridges depict retained water; smears and emitted beads debit
// the reservoir. The small film history is an optical approximation of release.
export function createWiperWater({bins=WIPER_WATER_BINS,maxSegments=96,maxBeads=12}={}){
  bins=Math.round(clamp(finite(bins,WIPER_WATER_BINS),4,32));
  maxSegments=Math.round(clamp(finite(maxSegments,96),0,192));
  maxBeads=Math.round(clamp(finite(maxBeads,12),0,24));
  const blades=WINDSHIELD.pivots.map(pivotX=>({pivotX,water:new Float64Array(bins),angle:WINDSHIELD.parkAngle,direction:0,speed:0}));
  const binWidth=(WINDSHIELD.bladeEnd-WINDSHIELD.bladeStart)/bins;
  const maxReservoir=.000002,minBeadVolume=sphereVolume(.00075),maxBeadVolume=sphereVolume(.0036);
  let collected=0,released=0,beadVolume=0,smearVolume=0,drained=0,reversals=0,beads=0,segments=0,frameSegments=0,frameBeads=0;
  function point(blade,radius,angle){return{x:blade.pivotX-Math.sin(angle)*radius,y:WINDSHIELD.pivotY+Math.cos(angle)*radius};}
  function sum(water){return water.reduce((total,value)=>total+value,0);}
  function draw(callback,a,b,radius,strength){
    if(!callback||frameSegments>=maxSegments||strength<.015)return false;
    const length=Math.hypot(b.x-a.x,b.y-a.y),steps=Math.max(1,Math.ceil(length/.035));
    if(length<.000001)return false;
    let accepted=false;
    for(let i=0;i<steps&&frameSegments<maxSegments;i++){
      const t0=i/steps,t1=(i+1)/steps;
      const result=callback(a.x+(b.x-a.x)*t0,a.y+(b.y-a.y)*t0,a.x+(b.x-a.x)*t1,a.y+(b.y-a.y)*t1,radius,strength);
      frameSegments++;segments++;if(result!==false)accepted=true;
    }
    return accepted;
  }
  function emit(blade,index,amount,angle,direction,callbacks){
    if(amount<minBeadVolume)return 0;
    const available=blade.water[index],volume=Math.min(available,amount,maxBeadVolume);
    if(volume<minBeadVolume)return 0;
    const radius=Math.cbrt(volume/(4/3*Math.PI)),radial=WINDSHIELD.bladeStart+(index+.5)*binWidth;
    const p=point(blade,radial,angle+direction*.018),tangentSpeed=.027+Math.min(8,blade.speed)*.005;
    // At the parking/sweep extremities a tip can pass beyond the actual pane.
    // Its runoff leaves the glass instead of waiting forever for a free bead.
    if(Math.abs(p.x)>WINDSHIELD.width/2-.002||Math.abs(p.y)>WINDSHIELD.height/2-.002){
      blade.water[index]-=volume;released+=volume;drained+=volume;return volume;
    }
    if(!callbacks.emitBead||frameBeads>=maxBeads)return 0;
    const vx=-Math.cos(angle)*direction*tangentSpeed-Math.sin(angle)*.018;
    const vy=-Math.sin(angle)*direction*tangentSpeed+Math.cos(angle)*.018-.012;
    if(callbacks.emitBead(p.x,p.y,radius,vx,vy)===false)return 0;
    blade.water[index]-=volume;released+=volume;beadVolume+=volume;beads++;frameBeads++;return volume;
  }
  function update(dt,sweeps=[],callbacks={}){
    const delta=clamp(finite(dt),0,.1);frameSegments=frameBeads=0;
    const smear=callbacks.depositSmear??callbacks.depositSegment;
    for(const sweep of Array.isArray(sweeps)?sweeps.slice(0,32):[]){
      const blade=blades[sweep?.blade];
      if(!blade||!Number.isFinite(sweep.fromAngle)||!Number.isFinite(sweep.toAngle))continue;
      const from=clamp(sweep.fromAngle,-2,2),to=clamp(sweep.toAngle,-2,2),direction=Math.sign(to-from)||Math.sign(finite(sweep.direction));
      if(!direction)continue;
      const elapsed=clamp(finite(sweep.dt,delta),.001,.3),arc=Math.abs(to-from);
      blade.speed=arc/elapsed;
      // Water already carried by a blade is shed where it changes direction.
      // Fresh pickup from the returning stroke is collected afterwards.
      if(blade.direction&&blade.direction!==direction){
        reversals++;
        for(let i=bins-1;i>=0&&frameBeads<maxBeads;i--)emit(blade,i,blade.water[i]*.34,from,blade.direction,callbacks);
      }
      blade.direction=direction;blade.angle=to;
      const input=sweep.waterByRadius;
      if(input?.length){
        for(let i=0;i<input.length;i++){
          const amount=clamp(finite(input[i]),0,.000001),index=Math.min(bins-1,Math.floor(i/input.length*bins));
          blade.water[index]+=amount;collected+=amount;
        }
      }
      const excess=Math.max(0,sum(blade.water)-maxReservoir);
      if(excess>0){
        const retain=maxReservoir/(excess+maxReservoir);
        for(let i=0;i<bins;i++)blade.water[i]*=retain;
        drained+=excess;released+=excess;
      }
      for(let i=0;i<bins;i++){
        const volume=blade.water[i];if(volume<1e-12)continue;
        const r0=WINDSHIELD.bladeStart+i*binWidth,r1=r0+binWidth;
        const amount=clamp(Math.sqrt(volume/.000000018)),width=.0007+amount*.0022;
        // The front ridge follows the signed leading side of the blade.
        draw(callbacks.depositSegment,point(blade,r0,to+direction*.018),point(blade,r1,to+direction*.018),width,.22+amount*.65);
        // Patchy transfer immediately behind the stroke, rather than identical
        // opaque radial spokes. Short angular ribbons vary by radius/direction.
        const striation=.5+.5*Math.sin(i*2.31+to*7+direction*1.4);
        const fraction=(1-Math.exp(-arc*.045))*(.25+.75*striation);
        const transfer=volume*fraction;
        if(transfer>1e-13&&i%2===0){
          const radius=(r0+r1)/2,behind=to-direction*(.018+.025*striation),start=from-direction*.014;
          const accepted=draw(smear,point(blade,radius,start),point(blade,radius,behind),.0006+striation*.0011,(.09+amount*.32)*(.4+.6*striation));
          if(accepted){blade.water[i]-=transfer;released+=transfer;smearVolume+=transfer;}
        }
      }
    }
    // Outward transport happens once per frame, including between sparse model
    // sweep events. Descending traversal prevents an instant multi-bin cascade.
    for(const blade of blades){
      const fraction=1-Math.exp(-delta*(.45+Math.min(10,blade.speed)*.20));
      for(let i=bins-2;i>=0;i--){const amount=blade.water[i]*fraction;blade.water[i]-=amount;blade.water[i+1]+=amount;}
      const outer=blade.water[bins-1],drip=outer*(1-Math.exp(-delta*3));
      emit(blade,bins-1,drip,blade.angle,blade.direction||1,callbacks);
      blade.speed*=Math.exp(-delta*3);
    }
  }
  function diagnostics(){
    const reservoirByBlade=blades.map(blade=>sum(blade.water)),reservoir=reservoirByBlade.reduce((a,b)=>a+b,0);
    let weighted=0;for(const blade of blades)for(let i=0;i<bins;i++)weighted+=blade.water[i]*(WINDSHIELD.bladeStart+(i+.5)*binWidth);
    return{bins,reservoir,reservoirByBlade,collected,released,beadVolume,smearVolume,drained,reversals,beads,segments,
      frameSegments,frameBeads,maxSegments,maxBeads,meanRadius:reservoir?weighted/reservoir:0,
      massError:collected-released-reservoir,units:'cubic metres',renderPasses:0};
  }
  return{update,diagnostics};
}
