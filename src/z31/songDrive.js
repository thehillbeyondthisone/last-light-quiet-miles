// First authored song treatment. These are measured passage boundaries, not
// inferred genres or verse/chorus labels. See evidence/nsane-reference-analysis.json.
export const NSANE_DRIVE = Object.freeze({
  id:'nsane-redux', title:'NSANE (REDUX)', duration:237.816, bpm:94.9,
  cues:[
    {at:0, phase:'intro', label:'Industrial approach', drive:.24, rain:.18, energy:.36, targetSpeed:76},
    {at:4, phase:'building', label:'Industrial approach', drive:.46, rain:.24, energy:.69, targetSpeed:82},
    {at:20, phase:'driving', label:'Industrial streets', drive:.42, rain:.23, energy:.58, targetSpeed:84},
    {at:56, phase:'driving', label:'Open road', drive:.76, rain:.32, energy:.77, targetSpeed:94},
    {at:120, phase:'release', label:'A little breathing room', drive:.23, rain:.18, energy:.50, targetSpeed:78},
    {at:136, phase:'building', label:'Back into the night', drive:.58, rain:.26, energy:.63, targetSpeed:90},
    {at:160, phase:'driving', label:'Expressway energy', drive:.92, rain:.36, energy:.79, targetSpeed:95},
    {at:220, phase:'release', label:'Distant lights', drive:.15, rain:.15, energy:.24, targetSpeed:74},
  ],
});

const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:a));
const follow=(value,target,dt,seconds)=>value+(target-value)*(1-Math.exp(-dt/seconds));

export function createSongDirector({profile=NSANE_DRIVE}={}){
  let output=null,selectedCue=0,lastTime=0;
  function update(dt,frame={},enabled=true){
    // Loading a new file increments trackId, including a file with the same name.
    // Never apply this hand-authored cue sheet to another cassette or the radio.
    const authoredCassette=frame.cassetteId?frame.cassetteId==='nsane-redux':frame.trackId===0;
    if(!enabled||!authoredCassette||frame.title!==profile.title||frame.status==='unavailable'){
      output=null;selectedCue=0;lastTime=0;return null;
    }
    const time=frame.ended?profile.duration:clamp(frame.time,0,profile.duration);
    selectedCue=profile.cues.findLastIndex(cue=>time>=cue.at);
    const cue=profile.cues[Math.max(0,selectedCue)];
    if(!output)output={active:true,profile:profile.id,phase:cue.phase,label:cue.label,
      energy:cue.energy,drive:cue.drive,rain:cue.rain,targetSpeed:clamp(cue.targetSpeed??82,30,95),playing:false};
    // Pausing freezes the treatment; a seek while paused selects the new target
    // on resume. Time is the actual media clock, so repeats cannot drift.
    if(frame.ended){
      // Leave the last stretch to the engine and rain. The physical roadbook
      // alone decides when we arrive, even after a seek or a manual detour.
      const step=clamp(dt,0,.1);
      output.phase='runout';output.label='End of side A';
      output.drive=follow(output.drive,.045,step,4);
      output.energy=follow(output.energy,0,step,3);
      output.rain=follow(output.rain,.52,step,10);
      lastTime=time;
    }else if(frame.playing){
      const seconds=clamp(dt,0,.1),energy=frame.status==='ready'?clamp(frame.energy):cue.energy;
      output.energy=follow(output.energy,energy,seconds,5);
      output.drive=follow(output.drive,clamp(cue.drive+(output.energy-cue.energy)*.15),seconds,7);
      output.rain=follow(output.rain,cue.rain,seconds,12);
      // This track's half-time tempo underestimates its propulsive character.
      // Author pace by whole passages; ordinary route/collision limits still
      // govern the actual speed and no individual kick changes the target.
      output.targetSpeed=follow(output.targetSpeed,clamp(cue.targetSpeed??82,30,95),seconds,4);
      output.phase=cue.phase;output.label=cue.label;
      lastTime=time;
    }
    output.playing=!!frame.playing;
    return output;
  }
  return{update,diagnostics:()=>({profile:profile.id,active:!!output,mediaTime:lastTime,
    cueIndex:selectedCue,authored:true,...output})};
}
