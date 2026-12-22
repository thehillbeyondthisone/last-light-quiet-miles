// Eight bars of electric piano and bass. Render two passes off the audio
// thread and loop the second so the previous bar's release crosses the seam.
const chords=[
  [38,53,57,60,64],[43,53,57,59,64],[36,52,55,59,62],[33,52,55,59,60],
  [41,52,55,57,60],[40,50,55,59,62],[38,53,57,60,64],[33,52,55,58,61]
];
const melody=[
  [1.5,69],[2.25,72],[3,76],[5.5,74],[6.5,71],[8.75,67],[10,71],[10.5,74],
  [12,72],[14.5,67],[17,69],[18.5,67],[19,64],[21,62],[22.5,59],[24.5,64],
  [25.5,65],[26.25,69],[28.5,67],[29.5,64],[31,61]
];
export async function renderTheme(Offline=OfflineAudioContext){
  const bpm=80,beat=60/bpm,seconds=beat*32,rate=24000;
  const mix=new Offline(2,2*seconds*rate,rate);
  const bus=mix.createGain();bus.gain.value=.65;bus.connect(mix.destination);
  const echo=mix.createDelay(),send=mix.createGain(),pan=mix.createStereoPanner();
  echo.delayTime.value=beat*.75;send.gain.value=.24;pan.pan.value=-.4;
  echo.connect(send);send.connect(pan);pan.connect(bus);send.connect(echo);
  function play(at,note,length,level,position,soft=false){
    const t=beat*at,end=t+beat*length,hz=440*2**((note-69)/12);
    const stereo=mix.createStereoPanner();stereo.pan.value=position;
    stereo.connect(bus);if(!soft)stereo.connect(echo);
    for(const [ratio,gain,release] of [[1,level,end],[2.002,level*.22,Math.min(t+.42,end)]]){
      const voice=mix.createOscillator(),amp=mix.createGain();
      voice.frequency.value=hz*ratio;
      amp.gain.setValueAtTime(0,t);
      amp.gain.linearRampToValueAtTime(gain,t+(soft?.045:.009));
      amp.gain.exponentialRampToValueAtTime(.00001,release);
      voice.connect(amp);amp.connect(stereo);voice.start(t);voice.stop(release);
    }
  }
  for(const pass of [0,32]){
    chords.forEach(([root,...notes],bar)=>{
      const t=pass+bar*4;
      play(t,root,3.7,.12,0,true);
      play(t+2.65,root+12,1.25,.052,0,true);
      notes.forEach((n,i)=>{
        const offset=.016*i;
        play(t+offset,n,6.5,.043,(i-1.5)*.36);
        play(t+2.5+offset,n,2.65,.018,(1.5-i)*.28);
      });
    });
    for(const [at,pitch] of melody)play(pass+at,pitch,3.5,.048,.2);
  }
  return {buffer:await mix.startRendering(),seconds};
}

export function setupTitleTheme(){
  const button=document.getElementById('night-theme'),label=button.querySelector('span');
  let ctx,rendering,source,level,ticket=0,playing=false;
  function status(active){
    playing=active;
    if(!active)delete button.dataset.playing;
    button.setAttribute('aria-pressed',String(active));
    label.textContent=active?'Stop theme':'Play theme';
  }
  function stop(){
    ticket++;status(false);
    if(!source)return;
    const now=ctx.currentTime;
    const gain=level.gain.value;
    level.gain.cancelScheduledValues(now);
    level.gain.setValueAtTime(gain,now);
    level.gain.linearRampToValueAtTime(0,now+.36);
    source.stop(now+.38);source=null;
  }
  button.addEventListener('click',async()=>{
    if(playing){stop();return;}
    const id=++ticket;
    try{
      ctx??=new AudioContext();
      status(true);
      const resumed=ctx.resume();
      rendering??=renderTheme();
      const [,{buffer,seconds}]=await Promise.all([resumed,rendering]);
      if(id!==ticket)return;
      source=ctx.createBufferSource();
      source.buffer=buffer;source.loop=true;
      source.loopStart=seconds;source.loopEnd=seconds*2;
      level=ctx.createGain();
      level.gain.setValueAtTime(0,ctx.currentTime);
      level.gain.linearRampToValueAtTime(1,ctx.currentTime+.55);
      source.connect(level);level.connect(ctx.destination);
      source.start(0,seconds);
      button.dataset.playing='true';
    }catch{
      if(ticket===id){status(false);label.textContent='Audio unavailable';rendering=null;}
    }
  });
  const hide=()=>{if(document.hidden&&playing)stop();};
  document.addEventListener('visibilitychange',hide);
  document.addEventListener('night-depart',()=>{
    stop();document.removeEventListener('visibilitychange',hide);
    if(ctx)setTimeout(()=>ctx.close().catch(()=>{}),450);
    rendering=null;
  },{once:true});
}
