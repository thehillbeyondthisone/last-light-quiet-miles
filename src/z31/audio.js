// Head unit and cabin synthesis, plus local licensed engine samples and the user's cassette file.
// Signal path: tape/radio -> tone (bass, treble, METAL) -> balance -> fader -> volume -> master.
// DMT ambience joins the master directly with its own headphone-stereo volume.
import {reception,STATIONS} from './state.js';
import {MUSIC_SAMPLE_RATE,sampleMusicAnalysis} from './musicAnalysis.js';
import {createDriveSoundscape} from './driveSoundscape.js';
import {createDmtSoundscape} from './dmtSoundscape.js';
const SYNTH_TAPE='Night Demo (synth)';
export function createTapeAudio(notify,{initialTape=null,settings=null,getDmtExperience=()=>null}={}){
  let ctx,master,music,volumeGain,bass,treble,metal,balance,front,rear,hissGain,radioBus,radioTone,staticGain,fanGain,analyser,freq,tapeOut,bandAnalyser,bandFreq,soundscape;
  let loaded=null,loadedSource=null,objectURL=null,playError=false,decodeError=false,pendingMedia=null,lastEvents=0,volumeLevel=0;
  let resumePending=null,resumeAfter=0,resumeAttempts=0,resumeError=null;
  let dmtSoundscape=null,musicDucking=null,lastState=null;
  const stations=new Map(),synthTape={buffer:null,source:null,offset:0,startedAt:0};
  const fileInput=document.querySelector('#audio-file'),name=document.querySelector('#tape-name');
  let tapeName=initialTape?.name||SYNTH_TAPE;
  let trackId=0,vibeRequested=false,vibeStatus='idle',vibeAnalysis=null,vibePromise=null,cancelVibeWork=null,vibeError=null;
  const vibe={status:'idle',title:tapeName,trackId,bpm:null,confidence:0,time:0,duration:0,playing:false,beat:0,energy:0};
  if(initialTape){loaded=new Audio(initialTape.url);loaded.loop=true;name.textContent=initialTape.name;const media=loaded;media.addEventListener('error',()=>{if(media!==loaded)return;decodeError=true;playError=true;notify('Local cassette unavailable — load a supported file');});}
  else name.textContent=SYNTH_TAPE;
  const noiseBuffer=(seconds,amp=.15)=>{const b=ctx.createBuffer(1,ctx.sampleRate*seconds,ctx.sampleRate),a=b.getChannelData(0);let seed=31;for(let i=0;i<a.length;i++){seed=(seed*1664525+1013904223)>>>0;a[i]=(seed/4294967296*2-1)*amp;}return b;};
  const loop=(buffer,dest)=>{const src=ctx.createBufferSource();src.buffer=buffer;src.loop=true;src.connect(dest);src.start();return src;};
  const filter=(type,frequency,gain=0,Q=.7)=>{const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=frequency;f.gain.value=gain;f.Q.value=Q;return f;};
  // Built synchronously inside the first user gesture so the context starts running.
  function build(){
    ctx=new AudioContext();master=ctx.createGain();master.gain.value=.6;master.connect(ctx.destination);
    music=ctx.createGain();bass=filter('lowshelf',120);treble=filter('highshelf',3500);metal=filter('highshelf',8000);balance=ctx.createStereoPanner();
    volumeGain=ctx.createGain();volumeGain.gain.value=0;front=ctx.createGain();rear=ctx.createGain();
    // Rear speakers sit behind the seats: duller and slightly later than the dash speakers.
    const rearTone=filter('lowpass',2400),rearDelay=ctx.createDelay(.05);rearDelay.delayTime.value=.006;
    music.connect(bass);bass.connect(treble);treble.connect(metal);metal.connect(balance);balance.connect(front);balance.connect(rear);
    musicDucking=ctx.createGain();musicDucking.gain.value=1;
    front.connect(volumeGain);rear.connect(rearTone);rearTone.connect(rearDelay);rearDelay.connect(volumeGain);volumeGain.connect(musicDucking);musicDucking.connect(master);
    analyser=ctx.createAnalyser();analyser.fftSize=256;freq=new Uint8Array(analyser.frequencyBinCount);metal.connect(analyser);
    // Finer, less smoothed spectrum for music-reactive lights (kick drums need ~40 Hz bins and fast attack).
    bandAnalyser=ctx.createAnalyser();bandAnalyser.fftSize=2048;bandAnalyser.smoothingTimeConstant=.2;bandAnalyser.minDecibels=-85;bandAnalyser.maxDecibels=-15;bandFreq=new Uint8Array(bandAnalyser.frequencyBinCount);metal.connect(bandAnalyser);
    tapeOut=ctx.createGain();tapeOut.connect(music);
    hissGain=ctx.createGain();hissGain.gain.value=0;const hiss=filter('highpass',4200);loop(noiseBuffer(2,.5),hiss);hiss.connect(hissGain);hissGain.connect(music);
    radioBus=ctx.createGain();radioTone=filter('lowpass',15000);radioBus.connect(radioTone);radioTone.connect(music);radioBus.gain.value=0;
    staticGain=ctx.createGain();staticGain.gain.value=0;loop(noiseBuffer(2,.4),staticGain);staticGain.connect(radioBus);
    soundscape=createDriveSoundscape(ctx,master);
    dmtSoundscape=createDmtSoundscape(ctx,master);
    fanGain=ctx.createGain();fanGain.gain.value=0;fanGain.connect(master);const ff=filter('bandpass',700,0,.6);loop(noiseBuffer(3,.6),ff);ff.connect(fanGain);
    if(loaded)attach(loaded);
    // Desktop output-device changes and browser interruptions can suspend the
    // entire graph while the cassette's media clock keeps advancing.
    ctx.addEventListener('statechange',recover);
  }
  function resume(gesture=false){
    if(!ctx||ctx.state==='running'||ctx.state==='closed'||document.hidden)return Promise.resolve();
    // Use wall time: an interrupted AudioContext's clock is frozen. A fresh
    // gesture may retry even when a previous policy-blocked resume is pending.
    if(!gesture&&(resumePending||performance.now()<resumeAfter))return resumePending||Promise.resolve();
    resumeAfter=performance.now()+1000;resumeAttempts++;
    let attempt;
    try{attempt=Promise.resolve(ctx.resume());}catch(error){attempt=Promise.reject(error);}
    const pending=attempt.then(()=>{resumeError=null;},error=>{resumeError=error.message||'Audio output could not resume';throw error;})
      .finally(()=>{if(resumePending===pending)resumePending=null;});
    resumePending=pending;return pending;
  }
  function recover(){if(ctx&&ctx.state!=='running')void resume().catch(()=>{});}
  async function ensure(){if(!ctx)build();await resume(true);}
  // These listeners only recover an existing graph; they never start one.
  window.addEventListener('focus',recover);window.addEventListener('pageshow',recover);
  document.addEventListener('visibilitychange',()=>{syncDmt(lastState);recover();});
  window.addEventListener('pagehide',()=>dmtSoundscape?.dispose());
  const gestureRecovery=()=>{void resume(true).catch(()=>{});};
  window.addEventListener('pointerdown',gestureRecovery);window.addEventListener('keydown',gestureRecovery);
  function attach(media){
    loadedSource?.disconnect();loadedSource=null;
    try{loadedSource=ctx.createMediaElementSource(media);loadedSource.connect(tapeOut);}catch(error){console.warn('tape routing',error);}
  }
  // ---- procedural program material -------------------------------------------------------
  function render(seconds,fn){const b=ctx.createBuffer(2,ctx.sampleRate*seconds,ctx.sampleRate),L=b.getChannelData(0),R=b.getChannelData(1),sr=ctx.sampleRate;for(let i=0;i<L.length;i++){const [l,r]=fn(i/sr,i);L[i]=l;R[i]=r;}return b;}
  const sin=x=>Math.sin(x*Math.PI*2);
  const programs={
    pad:()=>{const chords=[[130.81,155.56,196,233.08],[103.83,130.81,155.56,196],[116.54,146.83,174.61,220],[98,123.47,146.83,174.61]];return render(16,(t)=>{const ch=chords[Math.floor(t/4)%4],p=t%4,env=Math.min(1,p/.6,(4-p)/.8);let v=0;for(const hz of ch)v+=sin(t*hz)*.03*env;const step=t%.5,walk=ch[Math.floor(t*2)%4]/2;v+=sin(walk*t)*Math.exp(-step*5)*.08;return[v,v*.96];});},
    synth:()=>render(8,(t)=>{const beat=t%.5,bar=Math.floor(t/2)%4,root=[55,55,49,41.2][bar];const kick=sin(45*t+Math.exp(-beat*30)*8)*Math.exp(-beat*9)*.25;const bassline=Math.sign(sin(root*t*(Math.floor(t*4)%2?2:1)))*Math.exp(-(t%.25)*8)*.05;const lead=sin(root*8*t+sin(t*5)*.3)*.03*(1-Math.exp(-(t%2)*3));return[kick+bassline+lead,kick+bassline+lead*.7];}),
    arp:()=>{const notes=[440,523.25,659.25,783.99,659.25,523.25];return render(8,(t)=>{const n=notes[Math.floor(t*8)%6]*(Math.floor(t/4)%2?.89:1),e=Math.exp(-(t%.125)*18);const v=(sin(n*t)+.4*sin(n*2*t))*e*.05;return[v,v];});},
    voice:()=>{let p1=0,b1=0,b2=0,c1=0,c2=0;const sr=ctx.sampleRate;return render(8,(t,i)=>{
      // Glottal buzz through two moving formant resonators, gated into syllables and phrases.
      const syl=Math.floor(t*4.3),phrase=(t%2.6)<2.1,gate=phrase?Math.pow(Math.sin(Math.PI*((t*4.3)%1)),.6):0,pitch=118+18*Math.sin(t*1.7)+((syl*37)%11);
      p1+=pitch/sr;const src=(p1%1)-.5;const vowels=[[730,1090],[270,2290],[530,1840],[570,840],[440,1020]],[f1,f2]=vowels[(syl*7)%5];
      const res=(x,f,s)=>{const r=.97,w=2*Math.PI*f/sr,a1=2*r*Math.cos(w),a2=-r*r;const y=x+a1*s[0]+a2*s[1];s[1]=s[0];s[0]=y;return y;};
      const s1=[b1,b2],s2=[c1,c2];const v=(res(src,f1,s1)*.02+res(src,f2,s2)*.012)*gate;b1=s1[0];b2=s1[1];c1=s2[0];c2=s2[1];return[v,v];});},
  };
  function station(st){if(!stations.has(st)){const gain=ctx.createGain();gain.gain.value=0;gain.connect(radioBus);loop(programs[st.kind](),gain);stations.set(st,gain);}return stations.get(st);}
  // ---- cassette transport ------------------------------------------------------------------
  function synthPlaying(){return !!synthTape.source;}
  function synthPosition(){return synthPlaying()?(synthTape.offset+ctx.currentTime-synthTape.startedAt)%synthTape.buffer.duration:synthTape.offset;}
  function synthPlay(){if(synthPlaying())return;synthTape.buffer??=programs.pad();const src=ctx.createBufferSource();src.buffer=synthTape.buffer;src.loop=true;src.connect(tapeOut);src.start(0,synthTape.offset%synthTape.buffer.duration);synthTape.source=src;synthTape.startedAt=ctx.currentTime;}
  function synthPause(){if(!synthPlaying())return;synthTape.offset=synthPosition();synthTape.source.stop();synthTape.source.disconnect();synthTape.source=null;}
  function synthSeek(t){const playing=synthPlaying();synthPause();synthTape.offset=Math.max(0,t);if(playing)synthPlay();}
  const useFile=s=>s.tapeIndex===0&&!!loaded;
  function transport(s){
    if(s.tapeEvents===lastEvents)return;lastEvents=s.tapeEvents;const e=s.tapeEvent;
    if(e==='tapeEject'){loaded?.pause();synthPause();notify(`Cassette: ${currentName(s)}`);return;}
    const file=useFile(s),now=file?loaded.currentTime:ctx?synthPosition():0,dur=file?loaded.duration:synthTape.buffer?.duration||16;
    const target=e==='tapeFF'?now+15:e==='tapeRew'?now-15:0;
    const clamped=Math.max(0,Number.isFinite(dur)?Math.min(dur-.25,target):target);
    if(file)loaded.currentTime=clamped;else if(ctx)synthSeek(clamped);
  }
  function currentName(s){return s.tapeIndex===0?tapeName:SYNTH_TAPE;}
  function resetVibe(){
    trackId++;cancelVibeWork?.();cancelVibeWork=null;vibePromise=null;vibeAnalysis=null;vibeStatus='idle';vibeError=null;
    if(vibeRequested)void prepareVibe();
  }
  async function monoForAnalysis(buffer,generation){
    const channels=[];for(let channel=0;channel<buffer.numberOfChannels;channel++)channels.push(buffer.getChannelData(channel));
    const ratio=buffer.sampleRate/MUSIC_SAMPLE_RATE,mono=new Float32Array(Math.floor(buffer.duration*MUSIC_SAMPLE_RATE));
    // Average source intervals as well as channels. Yield between small chunks so
    // decoding a long local cassette never monopolizes the driving render loop.
    for(let chunk=0;chunk<mono.length;chunk+=16384){
      if(generation!==trackId)return null;
      const limit=Math.min(mono.length,chunk+16384);
      for(let i=chunk;i<limit;i++){
        const start=Math.floor(i*ratio),end=Math.min(buffer.length,Math.max(start+1,Math.floor((i+1)*ratio)));
        let sum=0;for(let channel=0;channel<channels.length;channel++)for(let j=start;j<end;j++)sum+=channels[channel][j];
        mono[i]=sum/Math.max(1,(end-start)*channels.length);
      }
      if(limit<mono.length)await new Promise(resolve=>setTimeout(resolve,0));
    }
    return mono;
  }
  function prepareVibe(){
    vibeRequested=true;
    if(vibePromise)return vibePromise;
    if(!loaded){vibeStatus='unavailable';return Promise.resolve(null);}
    const generation=trackId,url=loaded.currentSrc||loaded.src,abort=new AbortController();
    let worker=null,rejectWorker=null;
    const cancel=()=>{abort.abort();worker?.terminate();rejectWorker?.(new DOMException('Cassette replaced','AbortError'));};
    cancelVibeWork=cancel;vibeStatus='analyzing';vibeError=null;
    vibePromise=(async()=>{
      try{
        if(Number.isFinite(loaded.duration)&&loaded.duration>1200){vibeStatus='unavailable';return null;}
        const response=await fetch(url,{signal:abort.signal});
        if(!response.ok)throw new Error('Could not read the loaded cassette');
        const encoded=await response.arrayBuffer();
        if(generation!==trackId)return null;
        // Offline decoding does not start playback or alter the head-unit graph.
        const decoder=ctx||new OfflineAudioContext(1,1,44100);
        const decoded=await decoder.decodeAudioData(encoded);
        if(generation!==trackId)return null;
        if(decoded.duration>1200){vibeStatus='unavailable';return null;}
        const samples=await monoForAnalysis(decoded,generation);
        if(!samples||generation!==trackId)return null;
        const result=await new Promise((resolve,reject)=>{
          rejectWorker=reject;
          worker=new Worker(new URL('./musicAnalysisWorker.js',import.meta.url),{type:'module'});
          worker.onmessage=event=>{worker.terminate();worker=null;rejectWorker=null;resolve(event.data);};
          worker.onerror=()=>{worker.terminate();worker=null;rejectWorker=null;reject(new Error('Music analysis worker failed'));};
          worker.postMessage({samples,sampleRate:MUSIC_SAMPLE_RATE},[samples.buffer]);
        });
        if(generation!==trackId)return null;
        if(result.status==='error')throw new Error(result.message);
        vibeAnalysis=result.status==='ready'?result:null;vibeStatus=result.status;
        return result;
      }catch(error){
        if(generation!==trackId||error.name==='AbortError')return null;
        vibeStatus='error';vibeError=error.message||'Music analysis failed';return null;
      }finally{if(cancelVibeWork===cancel)cancelVibeWork=null;}
    })();
    return vibePromise;
  }
  function vibeFrame(s){
    const selected=s.source==='tape'&&useFile(s),duration=loaded?.duration;
    vibe.status=selected?vibeStatus:'unavailable';vibe.title=currentName(s);vibe.trackId=trackId;
    vibe.bpm=selected?vibeAnalysis?.bpm??null:null;vibe.confidence=selected?vibeAnalysis?.confidence??0:0;
    vibe.time=selected?loaded.currentTime||0:0;vibe.duration=selected?(Number.isFinite(duration)?duration:vibeAnalysis?.duration||0):0;
    vibe.playing=!!(selected&&s.tape&&s.ignition&&!s.muted&&s.volume>0&&ctx?.state==='running'&&!loaded.paused&&!loaded.ended&&!decodeError&&!playError);
    vibe.beat=0;vibe.energy=0;vibe.beatIndex=-1;vibe.beatElapsed=Infinity;
    if(vibe.playing&&vibeAnalysis)sampleMusicAnalysis(vibeAnalysis,vibe.time,vibe);
    return vibe;
  }
  fileInput.addEventListener('change',()=>{const file=fileInput.files?.[0];if(!file)return;if(file.size>150*1024*1024){notify('Choose an audio file under 150 MB');return;}if(loaded){loaded.pause();loaded.src='';}if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(file);loaded=new Audio(objectURL);loaded.loop=true;playError=false;decodeError=false;pendingMedia=null;tapeName=file.name;name.textContent=file.name;const media=loaded;if(ctx)attach(media);media.addEventListener('error',()=>{if(media!==loaded)return;decodeError=true;playError=true;notify('This browser could not decode the tape');});resetVibe();notify('Local tape loaded — press Play');});
  function updateMedia(s){
    const tapeOn=s.source==='tape'&&s.tape;
    if(ctx&&(!tapeOn||useFile(s)))synthPause();
    if(!loaded)return tapeOn&&ctx&&synthPlay();
    loaded.loop=s.repeat;
    // Through WebAudio the element plays at unity; the head unit applies volume and tone.
    loaded.volume=loadedSource?1:s.muted?0:s.volume*.6;
    if(!tapeOn||!useFile(s)){if(!loaded.paused||pendingMedia===loaded)loaded.pause();if(tapeOn&&ctx)synthPlay();return;}
    if(loaded.ended&&!s.repeat){s.tape=false;loaded.currentTime=0;return;}
    if(!loaded.paused||playError||pendingMedia===loaded)return;
    const media=loaded;pendingMedia=media;
    // One request at a time; a later Play gesture can retry a blocked request.
    try{Promise.resolve(media.play()).catch(error=>{
      if(media!==loaded||error.name==='AbortError')return;
      playError=true;
      notify(error.name==='NotAllowedError'?'Audio blocked — pause, then press Play on desktop':'Tape playback unavailable — load supported audio');
    }).finally(()=>{if(pendingMedia===media)pendingMedia=null;});}catch(error){pendingMedia=null;playError=true;notify('Tape playback unavailable — load supported audio');}
  }
  function start(s){
    if(!decodeError)playError=false;
    if(!ctx)build();// inside the click/select gesture
    // Start HTML audio inside the click/select gesture, before awaiting resume.
    updateMedia(s);
    return ensure().then(()=>update(s));
  }
  let chimeAt=0,lastHazard=false,lastIgnition=false,ignitionAt=-10;
  function syncDmt(s){
    const values=settings?.values;
    dmtSoundscape?.update({enabled:!!(values?.dmtMode&&values.dmtAudio),volume:(values?.dmtAudioVolume??0)/100,muted:!!s?.muted,hidden:document.hidden,
      experience:getDmtExperience(),texture:values?.dmtResonance??.6});
  }
  function update(s){lastState=s;volumeLevel=s.muted?0:s.volume*.6;syncDmt(s);if(!ctx)return;recover();if(ctx.state!=='running')return;const now=ctx.currentTime,set=(param,value,tc=.06)=>param.setTargetAtTime(value,now,tc);
    transport(s);
    set(master.gain,s.muted?0:.6,.035);set(volumeGain.gain,s.volume*1.2);
    set(musicDucking.gain,dmtSoundscape?.musicDuck()??1,.65);
    const flat=s.defeat;set(bass.gain,flat?0:s.bass*2.4);set(treble.gain,flat?0:s.treble*2.4);set(metal.gain,s.source==='tape'&&s.metal?3:0);
    set(balance.pan,s.balance/5);set(front.gain,Math.min(1,1-s.fader/5));set(rear.gain,Math.min(1,1+s.fader/5)*.8);
    const tapeOn=s.source==='tape'&&s.tape;set(tapeOut.gain,tapeOn?1:0);set(hissGain.gain,tapeOn?(s.dolby?.002:.012):0);
    const radio=s.source==='radio',rx=radio?reception(s):{station:null,strength:0};
    set(radioBus.gain,radio?1:0);set(radioTone.frequency,s.band==='AM'?3200:15000,.02);
    for(const st of STATIONS.FM.concat(STATIONS.AM)){if(st===rx.station)station(st);if(stations.has(st))set(stations.get(st).gain,radio&&st===rx.station?Math.pow(rx.strength,1.5):0,.03);}
    set(staticGain.gain,radio?.09*(1-rx.strength)**2+.004:0,.03);
    soundscape.update(s);
    set(fanGain.gain,s.ignition?(s.fan/3)*.05*(.3+.7*((s.ventL+s.ventC+s.ventR)/3||0))+(s.defrost?.02:0):0,.2);
    // Chimes: door open with the key on, and the seat-belt reminder for six seconds after start.
    if(s.ignition&&!lastIgnition)ignitionAt=now;lastIgnition=s.ignition;
    if(s.ignition&&now>chimeAt&&((s.doorL||s.doorR)||(!s.beltL&&now-ignitionAt<6))){chimeAt=now+1;tone(880,.18,.02,'sine');tone(660,.25,.016,'sine',.14);}
    // Hazard flasher relay ticks with the dash arrows.
    const flash=s.hazards&&Math.sin(performance.now()/1000*8)>0;if(flash!==lastHazard&&s.hazards)tone(flash?1800:1300,.012,.03,'square');lastHazard=flash;
    updateMedia(s);
    s.tapeTime=useFile(s)?loaded?.currentTime||0:synthPosition();s.tapeName=currentName(s);
    const length=useFile(s)?loaded?.duration:synthTape.buffer?.duration;s.tapeDuration=Number.isFinite(length)?length:0;
  }
  function tone(hz,duration,level,type='sine',delay=0,pan=0){if(!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain(),p=ctx.createStereoPanner(),t=ctx.currentTime+delay;o.type=type;o.frequency.value=hz;p.pan.value=pan;g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.0005,t+duration);o.connect(g);g.connect(p);p.connect(master);o.start(t);o.stop(t+duration+.02);}
  function beep(){tone(610,.035,.025);}
  function horn(){ensure().then(()=>{tone(220,.35,.02,'square');tone(277,.35,.014,'square');}).catch(()=>{});}
  // Other cars: pan from their bearing, quieter with distance.
  function otherHorn(pan,distance){if(!ctx)return;const level=.03/Math.max(1,distance/8);tone(330,.45,level,'square',0,pan);tone(415,.45,level*.7,'square',0,pan);}
  // Low-frequency energy of the music bus (0..1), for the Bodysonic seat transducer.
  function lowEnergy(){if(!ctx||!analyser)return 0;analyser.getByteFrequencyData(freq);let sum=0;for(let i=1;i<5;i++)sum+=freq[i];return sum/(4*255);}
  // Live band levels (0..1, dB-scaled) of the head unit's music bus, before the volume knob.
  function bands(out={}){
    out.bass=out.mid=out.high=0;out.live=false;out.spectrum=null;out.sampleRate=out.fftSize=0;
    if(!ctx||!bandAnalyser||ctx.state!=='running')return out;
    bandAnalyser.getByteFrequencyData(bandFreq);
    // Read-only view of the existing music analyser for the city's window equalizers.
    out.spectrum=bandFreq;out.sampleRate=ctx.sampleRate;out.fftSize=bandAnalyser.fftSize;
    const hz=ctx.sampleRate/bandAnalyser.fftSize,top=bandFreq.length-1;
    const avg=(a,b)=>{let sum=0,n=0;for(let i=Math.max(1,Math.floor(a/hz));i<=Math.min(top,Math.ceil(b/hz));i++){sum+=bandFreq[i];n++;}return n?sum/(n*255):0;};
    out.bass=avg(35,140);out.mid=avg(300,2000);out.high=avg(4000,11000);out.live=true;return out;
  }
  // Log-spaced spectrum (0..1 per bar, 40 Hz-16 kHz) for head-unit analyzers; zeros when silent.
  function spectrum(out){
    out.fill(0);
    if(!ctx||!bandAnalyser||ctx.state!=='running')return out;
    bandAnalyser.getByteFrequencyData(bandFreq);
    const hz=ctx.sampleRate/bandAnalyser.fftSize,top=bandFreq.length-1,n=out.length;
    for(let b=0;b<n;b++){
      const lo=40*Math.pow(400,b/n),hi=40*Math.pow(400,(b+1)/n);let peak=0;
      for(let i=Math.max(1,Math.floor(lo/hz));i<=Math.min(top,Math.ceil(hi/hz));i++)peak=Math.max(peak,bandFreq[i]);
      out[b]=peak/255;
    }
    return out;
  }
  // Read-only tap of music after tone controls, before engine/rain and the speakers.
  // Visualizers connect an analyser here without reconnecting audible output.
  const visualizerSource=()=>ctx&&metal?{context:ctx,node:metal}:null;
  return{ensure,start,update,beep,horn,otherHorn,lowEnergy,bands,spectrum,prepareVibe,vibeFrame,visualizerSource,tapeNames:()=>[tapeName,SYNTH_TAPE],
    diagnostics:()=>({context:ctx?.state||'not started',recovery:{attempts:resumeAttempts,pending:!!resumePending,error:resumeError},source:loaded?'local file':'original synth',title:name.textContent,mediaPaused:loaded?.paused??null,mediaTime:loaded?.currentTime??null,mediaDuration:Number.isFinite(loaded?.duration)?loaded.duration:null,volume:volumeLevel,routedThroughHeadUnit:!!loadedSource,radioStations:stations.size,synthTapePlaying:ctx?synthPlaying():false,error:playError,decodeError,pending:pendingMedia!==null,soundscape:soundscape?.diagnostics()||null,dmtSoundscape:dmtSoundscape?.diagnostics()||null,vibe:{...vibe,analysisStatus:vibeStatus,requested:vibeRequested,error:vibeError,beatCount:vibeAnalysis?.beatTimes.length||0,analysisDuration:vibeAnalysis?.duration||0}})};
}
