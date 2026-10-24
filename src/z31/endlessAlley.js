// The city is one finite alley. When cruise reaches either end, fade out, move the car to
// the start of the next leg (turned around, or back to the start), and fade in at speed.
// The fade is a multiplier for tone-mapping exposure, so it works in the headset too.
const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};

export function createEndlessAlley({guide,settings,clear,onCut=()=>{}}){
  let phase='idle',t=0,fade=1,failures=0;
  function update(state,dt){
    const mode=settings.values.endOfAlley,duration=settings.values.cutFade;
    if(phase==='idle'){
      if(mode!=='stop'&&guide?.diagnostics().cutPending){phase='out';t=0;}
      else return fade=1;
    }
    t+=dt;
    if(phase==='out'){
      fade=1-smooth(t/duration);
      if(t>=duration){
        const ok=guide.cut(state,mode==='loop'?'loop':'turn',clear);
        if(ok)onCut(mode);else failures++;
        phase='hold';t=0;fade=0;
      }
    }else if(phase==='hold'){fade=0;if(t>=.1){phase='in';t=0;}}
    else if(phase==='in'){fade=smooth(t/duration);if(t>=duration){phase='idle';fade=1;}}
    return fade;
  }
  return{update,get fade(){return fade;},diagnostics:()=>({phase,fade:+fade.toFixed(3),failures,mode:settings.values.endOfAlley})};
}
