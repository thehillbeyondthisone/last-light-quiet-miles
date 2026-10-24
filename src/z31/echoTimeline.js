// A bounded phrase history shared by the real facades and their earlier reflection.
// Only the light has a delayed clock: head tracking and scene transforms stay current.
export const ECHO_LEAD = 1.2;
export const ECHO_LIFE = 6.5;
export const ECHO_CAPACITY = 3;
export const ECHO_SPEED = 9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createEchoTimeline({projectPose=state=>state}={}) {
  const events = Array.from({length:ECHO_CAPACITY}, () => ({x:0,z:0,born:-100,strength:0,bend:0,heading:0}));
  let time=0,enabled=false,head=0,lastCue=-100,phrase=null,track=null,mediaTime=null,total=0;
  function clear() { for(const event of events) event.strength=0; phrase=null; mediaTime=null; }
  function setEnabled(value) { enabled=!!value; if(!enabled) {clear();lastCue=-100;} }
  function trigger(state={},strength=1) {
    if(!enabled || time-lastCue<.65) return false;
    const cue=projectPose(state);
    Object.assign(events[head],{x:cue.x||0,z:cue.z||0,born:time,
      strength:clamp(strength,.35,1),bend:clamp(cue.steer||0,-1,1),heading:cue.heading||0});
    head=(head+1)%ECHO_CAPACITY;lastCue=time;total++;return true;
  }
  function update(dt,state={},music={},paused=false) {
    if(paused || !enabled) return;
    time+=clamp(Number.isFinite(dt)?dt:0,0,.1);
    for(const event of events) if(time-event.born>ECHO_LIFE) event.strength=0;
    const nextTrack=`${state.source}:${state.tapeIndex}:${music.trackId}`;
    const seek=mediaTime!==null && music.playing && (music.time<mediaTime-.05 || music.time-mediaTime>Math.max(.4,dt*4));
    if((track!==null && nextTrack!==track)||seek) clear();
    track=nextTrack;mediaTime=music.playing?music.time:null;
    if(!music.playing || music.status!=='ready' || !(music.bpm>0) || music.confidence<.25) {phrase=null;return;}
    const nextPhrase=Math.floor(music.time/(8*60/music.bpm));
    if(phrase!==nextPhrase) {
      phrase=nextPhrase;
      trigger(state,.55+clamp(music.energy||0,0,1)*.45);
    }
  }
  return {events,setEnabled,trigger,update,get time(){return time;},get enabled(){return enabled;},
    diagnostics:()=>({enabled,time,leadSeconds:ECHO_LEAD,activePhrases:events.filter(e=>e.strength>0).length,
      totalPhrases:total,capacity:ECHO_CAPACITY,source:phrase===null?'manual':'tape · eight-beat phrases'})};
}
