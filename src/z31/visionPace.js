const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));

// Temporal activity changes with music; physical object placement remains metric
// and route-anchored, so stereo parallax agrees with the vehicle movement.
export function tempoMotionGain(levels={},active=true){
  if(!active||!(levels.gate>.01))return 1;
  const tempo=clamp(((levels.bpm||levels.liveBpm||80)-80)/90);
  return 1+tempo*.75+clamp(levels.energy)*.35+clamp(levels.high)*.15;
}

export function sampleVisionPassage(clock,duration=90,out=[1,0,0]){
  const length=Number.isFinite(duration)?Math.max(1,duration):90;
  const phase=(Math.max(0,Number.isFinite(clock)?clock:0)/length%1)*3;
  const index=Math.floor(phase),t=clamp(((phase-index)-.65)/.35),blend=t*t*(3-2*t);
  out.fill(0);out[index]=1-blend;out[(index+1)%3]=blend;return out;
}
