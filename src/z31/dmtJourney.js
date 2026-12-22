import {Vector4} from 'three/webgpu';
import {uniform} from 'three/tsl';
import {sampleDmtSenses} from './dmtSenses.js';

const bounded=(value,min,max,fallback)=>Math.max(min,Math.min(max,Number.isFinite(value)?value:fallback));
const smooth=(a,b,value)=>{const t=bounded((value-a)/(b-a),0,1,0);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const follow=(value,target,dt,tau)=>mix(value,target,1-Math.exp(-dt/tau));

// One experience clock and four independent shape/material channels. These
// timings are an artistic sequence, not a clinical or dose-dependent model.
export function createDmtJourney({settings={values:{}}}={}){
  const uniforms={amount:uniform(0),clock:uniform(0),form:uniform(new Vector4(0,0,0,0))};
  const senses=sampleDmtSenses();
  let progress=0,elapsed=0,cycles=0,wasEnabled=false,stage='idle',duration=90,evolution='journey';
  let session=null;
  function reset(){
    progress=0;elapsed=0;cycles=0;wasEnabled=false;stage='idle';
    uniforms.amount.value=0;uniforms.clock.value=0;uniforms.form.value.set(0,0,0,0);
    sampleDmtSenses({},senses);
  }
  function startSession(seconds=20){
    reset();duration=bounded(seconds,1,240,20);evolution='journey';
    session={duration,elapsed:0};
  }
  function cancelSession(){if(session){session=null;reset();}}
  function update(delta,paused=false){
    if(paused)return;
    const dt=bounded(delta,0,.1,0),values=settings.values||{};
    if(session){
      session.elapsed+=bounded(delta,0,.25,0);
      if(session.elapsed>=session.duration-1e-9){session=null;reset();return;}
    }
    const enabled=!!session||!!values.dmtMode,intensity=bounded(values.dmtIntensity,0,1.5,.75);
    duration=session?.duration??bounded(values.dmtJourneyDuration,45,240,90);
    evolution=session?'journey':values.dmtEvolution==='hold'?'hold':'journey';
    if(enabled&&!wasEnabled){
      progress=0;elapsed=0;cycles=0;
      // Arrive with a composed, legible field. Only its light fades in; starting
      // every form channel at zero left the first several seconds almost bare.
      if(uniforms.amount.value===0)uniforms.form.value.set(.56,.48,.7,.74);
    }
    wasEnabled=enabled;
    if(enabled){
      elapsed=session?.elapsed??elapsed+dt;
      if(evolution==='journey'){
        progress=session?elapsed/duration:progress+dt/duration;
        if(progress>=1){cycles+=Math.floor(progress);progress%=1;}
      }
    }
    if(session)uniforms.clock.value=session.elapsed;
    else if(enabled||uniforms.amount.value>0)uniforms.clock.value+=dt;

    let morph=0,fold=0,detail=0,finish=0,envelope=0;
    if(enabled&&evolution==='hold'){
      stage='hold';envelope=1;
      morph=.68+Math.sin(uniforms.clock.value*.055)*.18;
      fold=.82;detail=.86;finish=.9;
    }else if(enabled){
      if(progress<.18){
        stage='onset';const t=smooth(0,.18,progress);
        morph=mix(.56,.64,t);fold=mix(.48,.62,t);detail=mix(.7,.78,t);finish=mix(.74,.84,t);
        envelope=smooth(0,cycles===0?.004:.055,progress)*mix(.86,.95,t);
      }else if(progress<.46){
        stage='unfolding';const t=smooth(.18,.46,progress);
        morph=mix(.64,.73,t);fold=mix(.62,.9,t);detail=mix(.78,.85,t);finish=mix(.84,.9,t);envelope=mix(.95,1,t);
      }else if(progress<.76){
        stage='chamber';const t=Math.sin(smooth(.46,.76,progress)*Math.PI)**2;
        morph=.73+t*.18;fold=.9+t*.1;detail=.85+t*.15;finish=.9+t*.1;envelope=1;
      }else{
        stage='return';const t=smooth(.76,1,progress);
        morph=mix(.73,.56,t);fold=mix(.9,.48,t);detail=mix(.85,.7,t);finish=mix(.9,.74,t);envelope=1-t;
      }
    }else stage=uniforms.amount.value>0?'return':'idle';

    uniforms.amount.value=follow(uniforms.amount.value,intensity*envelope,dt,enabled?.18:.8);
    const form=uniforms.form.value,targets=[morph,fold,detail,finish];
    ['x','y','z','w'].forEach((key,index)=>{form[key]=follow(form[key],targets[index],dt,.9);});
    if(intensity===0&&uniforms.amount.value<.0001)uniforms.amount.value=0;
    if(!enabled&&uniforms.amount.value<.0001){
      uniforms.amount.value=0;uniforms.clock.value=0;form.set(0,0,0,0);
      progress=0;elapsed=0;cycles=0;stage='idle';
    }
    sampleDmtSenses({clock:uniforms.clock.value,amount:uniforms.amount.value,fold:form.y,finish:form.w},senses);
  }
  return {uniforms,senses,update,startSession,cancelSession,clear(){session=null;reset();},get duration(){return duration;},diagnostics:()=>({stage,progress,elapsed,cycles,duration,evolution,
    session:!!session,remaining:session?Math.max(0,session.duration-session.elapsed):0,senses:{...senses},
    active:uniforms.amount.value>0,amount:uniforms.amount.value,clock:uniforms.clock.value,
    morph:uniforms.form.value.x,fold:uniforms.form.value.y,detail:uniforms.form.value.z,finish:uniforms.form.value.w})};
}
