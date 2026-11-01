// One slow expansion drives material coordinates, solid forms and timbre.
// Authored sensory pacing, independent of music and the device audio clock.
export const DMT_BREATH_RATE=.72;
export const DMT_BREATH_DRIFT=.11;
export const DMT_BREATH_WARP=.24;
const clamp=(value,max=1)=>Math.max(0,Math.min(max,Number.isFinite(value)?value:0));

export function sampleDmtSenses({clock=0,amount=0,fold=0,finish=0}={},out={}){
  const t=clamp(clock,1e9),gain=clamp(amount),opening=clamp(fold);
  const breath=.5+.5*Math.sin(t*DMT_BREATH_RATE+Math.sin(t*DMT_BREATH_DRIFT)*DMT_BREATH_WARP);
  out.clock=t;out.amount=gain;out.breath=gain>0?breath:.5;
  out.pressure=gain*(.28+.72*opening)*(.78+.22*breath);
  out.openness=gain*opening;
  out.resonance=gain*(.2+.8*clamp(finish))*(.72+.28*breath);
  return out;
}
