// Original synthesized demo, engine and rain. No external audio or uploads.
export function createTapeAudio(notify,{initialTape=null}={}){
  let ctx,master,tapeGain,engineGain,rainGain,engine,pad,loaded=null,objectURL=null,playError=false,decodeError=false,pendingMedia=null;
  const fileInput=document.querySelector('#audio-file'),name=document.querySelector('#tape-name');
  if(initialTape){loaded=new Audio(initialTape.url);loaded.loop=true;name.textContent=initialTape.name;const media=loaded;media.addEventListener('error',()=>{if(media!==loaded)return;decodeError=true;playError=true;notify('Local cassette unavailable — load a supported file');});}
  async function ensure(){if(!ctx){
    ctx=new AudioContext();master=ctx.createGain();master.gain.value=.6;master.connect(ctx.destination);
    tapeGain=ctx.createGain();tapeGain.gain.value=0;tapeGain.connect(master);
    engineGain=ctx.createGain();engineGain.gain.value=0;engineGain.connect(master);engine=ctx.createOscillator();engine.type='sawtooth';const ef=ctx.createBiquadFilter();ef.type='lowpass';ef.frequency.value=140;engine.connect(ef);ef.connect(engineGain);engine.start();
    rainGain=ctx.createGain();rainGain.gain.value=0;rainGain.connect(master);const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);const a=noise.getChannelData(0);let seed=31;for(let i=0;i<a.length;i++){seed=(seed*1664525+1013904223)>>>0;a[i]=(seed/4294967296*2-1)*.15;}const r=ctx.createBufferSource();r.buffer=noise;r.loop=true;const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=1800;r.connect(f);f.connect(rainGain);r.start();
    // Four quiet chords and a simple original arpeggio, generated locally.
    const seconds=16,buffer=ctx.createBuffer(2,ctx.sampleRate*seconds,ctx.sampleRate),chords=[[130.81,155.56,196],[103.83,130.81,155.56],[116.54,146.83,174.61],[98,123.47,146.83]];
    for(let channel=0;channel<2;channel++){const data=buffer.getChannelData(channel);for(let i=0;i<data.length;i++){const t=i/ctx.sampleRate,ci=Math.floor(t/4),ch=chords[ci],phase=t%4,env=Math.min(1,phase/.6,(4-phase)/.8);let v=0;for(const hz of ch)v+=Math.sin(t*hz*Math.PI*2+channel*.12)*.035*env+Math.sin(t*hz*2.001*Math.PI*2)*.005*env;const pluck=t%.5,note=ch[Math.floor(t*2)%3]*2;v+=Math.sin(note*t*2*Math.PI)*Math.exp(-pluck*9)*.034;data[i]=v;}}
    pad=ctx.createBufferSource();pad.buffer=buffer;pad.loop=true;pad.connect(tapeGain);pad.start();
  }if(ctx.state==='suspended')await ctx.resume();}
  fileInput.addEventListener('change',()=>{const file=fileInput.files?.[0];if(!file)return;if(file.size>150*1024*1024){notify('Choose an audio file under 150 MB');return;}if(loaded){loaded.pause();loaded.src='';}if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(file);loaded=new Audio(objectURL);loaded.loop=true;playError=false;decodeError=false;pendingMedia=null;name.textContent=file.name;const media=loaded;media.addEventListener('error',()=>{if(media!==loaded)return;decodeError=true;playError=true;notify('This browser could not decode the tape');});notify('Local tape loaded — press Play');});
  function updateMedia(s){
    if(!loaded)return;
    loaded.volume=s.muted?0:s.volume*.6;
    if(!s.tape){if(!loaded.paused||pendingMedia===loaded)loaded.pause();return;}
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
    // Start HTML audio inside the click/select gesture, before awaiting resume.
    updateMedia(s);
    return ensure().then(()=>update(s));
  }
  function update(s){if(!ctx)return;const now=ctx.currentTime;master.gain.setTargetAtTime(s.muted?0:.6,now,.035);tapeGain.gain.setTargetAtTime(s.tape&&!loaded?s.volume*.7:0,now,.06);engineGain.gain.setTargetAtTime(s.ignition?.038:0,now,.1);engine.frequency.setTargetAtTime(29+s.rpm/48,now,.1);rainGain.gain.setTargetAtTime(s.rain&&s.ignition?.26:0,now,.1);
    updateMedia(s);
  }
  function beep(){if(!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=610;g.gain.setValueAtTime(.025,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.035);o.connect(g);g.connect(master);o.start();o.stop(ctx.currentTime+.04);}
  function horn(){ensure().then(()=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.value=220;g.gain.setValueAtTime(.02,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.35);o.connect(g);g.connect(master);o.start();o.stop(ctx.currentTime+.36);}).catch(()=>{});}
  return{ensure,start,update,beep,horn,diagnostics:()=>({context:ctx?.state||'not started',source:loaded?'local file':'original synth',title:name.textContent,mediaPaused:loaded?.paused??null,mediaTime:loaded?.currentTime??null,mediaDuration:Number.isFinite(loaded?.duration)?loaded.duration:null,volume:loaded?.volume??null,error:playError,decodeError,pending:pendingMedia!==null})};
}
