const clamp=value=>Math.max(0,Math.min(1,value));
const smooth=(a,b,value)=>{const t=clamp((value-a)/(b-a));return t*t*(3-2*t);};

// One unhurried arrival per journey, including Hold. The clear interval is
// about four seconds at the default 90 s length; pause uses the shared clock.
export function sampleSkyArtwork(clock,duration=90,out={}){
  const length=Number.isFinite(duration)?Math.max(1,Math.min(240,duration)):90;
  const phase=(Math.max(0,Number.isFinite(clock)?clock:0)%length)/length;
  out.phase=phase;
  out.reveal=smooth(.12,.39,phase)*(1-smooth(.64,.85,phase));
  out.clarity=smooth(.49,.54,phase)*(1-smooth(.585,.64,phase));
  return out;
}
