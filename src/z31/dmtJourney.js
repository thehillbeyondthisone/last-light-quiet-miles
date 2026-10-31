import {Vector4} from 'three/webgpu';
import {uniform} from 'three/tsl';

const bounded=(value,min,max,fallback)=>Math.max(min,Math.min(max,Number.isFinite(value)?value:fallback));
const smooth=(a,b,value)=>{const t=bounded((value-a)/(b-a),0,1,0);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const follow=(value,target,dt,tau)=>mix(value,target,1-Math.exp(-dt/tau));

// One experience clock and four independent shape/material channels. These
// timings are an artistic sequence, not a clinical or dose-dependent model.
export function createDmtJourney({settings={values:{}}}={}){
  const uniforms={amount:uniform(0),clock:uniform(0),form:uniform(new Vector4(0,0,0,0))};
  let progress=0,elapsed=0,cycles=0,wasEnabled=false,stage='idle',duration=90,evolution='journey';
  function update(delta,paused=false){
    if(paused)return;
    const dt=bounded(delta,0,.1,0),values=settings.values||{};
    const enabled=!!values.dmtMode,intensity=bounded(values.dmtIntensity,0,1.5,.75);
    duration=bounded(values.dmtJourneyDuration,45,240,90);
    evolution=values.dmtEvolution==='hold'?'hold':'journey';
    if(enabled&&!wasEnabled){progress=0;elapsed=0;cycles=0;}
    wasEnabled=enabled;
    if(enabled){
      elapsed+=dt;
      if(evolution==='journey'){
        progress+=dt/duration;
        if(progress>=1){cycles+=Math.floor(progress);progress%=1;}
      }
    }
    if(enabled||uniforms.amount.value>0)uniforms.clock.value+=dt;

    let morph=0,fold=0,detail=0,finish=0,envelope=0;
    if(enabled&&evolution==='hold'){
      stage='hold';envelope=1;
      morph=.68+Math.sin(uniforms.clock.value*.055)*.18;
      fold=.82;detail=.86;finish=.9;
    }else if(enabled){
      if(progress<.18){
        stage='onset';const t=smooth(0,.18,progress);
        morph=mix(.04,.18,t);fold=mix(.02,.15,t);detail=mix(.12,.25,t);finish=mix(.1,.3,t);
        envelope=smooth(0,.055,progress)*mix(.9,.95,t);
      }else if(progress<.46){
        stage='unfolding';const t=smooth(.18,.46,progress);
        morph=mix(.18,.73,t);fold=mix(.15,.9,t);detail=mix(.25,.85,t);finish=mix(.3,.9,t);envelope=mix(.95,1,t);
      }else if(progress<.76){
        stage='chamber';const t=Math.sin(smooth(.46,.76,progress)*Math.PI)**2;
        morph=.73+t*.18;fold=.9+t*.1;detail=.85+t*.15;finish=.9+t*.1;envelope=1;
      }else{
        stage='return';const t=smooth(.76,1,progress);
        morph=mix(.73,.04,t);fold=mix(.9,.02,t);detail=mix(.85,.12,t);finish=mix(.9,.1,t);envelope=1-t;
      }
    }else stage=uniforms.amount.value>0?'return':'idle';

    uniforms.amount.value=follow(uniforms.amount.value,intensity*envelope,dt,enabled?.45:.8);
    const form=uniforms.form.value,targets=[morph,fold,detail,finish];
    ['x','y','z','w'].forEach((key,index)=>{form[key]=follow(form[key],targets[index],dt,.9);});
    if(intensity===0&&uniforms.amount.value<.0001)uniforms.amount.value=0;
    if(!enabled&&uniforms.amount.value<.0001){
      uniforms.amount.value=0;uniforms.clock.value=0;form.set(0,0,0,0);
      progress=0;elapsed=0;cycles=0;stage='idle';
    }
  }
  return {uniforms,update,diagnostics:()=>({stage,progress,elapsed,cycles,duration,evolution,
    active:uniforms.amount.value>0,amount:uniforms.amount.value,clock:uniforms.clock.value,
    morph:uniforms.form.value.x,fold:uniforms.form.value.y,detail:uniforms.form.value.z,finish:uniforms.form.value.w})};
}
