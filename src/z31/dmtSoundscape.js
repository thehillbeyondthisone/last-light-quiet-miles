// Headphone ambience, separate from the head unit's tone, balance and analysis.
// Only the ambient bed enters the spatial effects; the binaural pair stays dry.
const CARRIERS=[250,256];
const clamp=n=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));

export function createDmtSoundscape(ctx,destination){
  let graph=null,releaseTimer=null,active=false,volume=0,target=0;
  let sensory={linked:false,breath:.5,openness:0,pressure:0,resonance:0,texture:0};
  function release(){
    clearTimeout(releaseTimer);releaseTimer=null;
    if(!graph)return;
    for(const source of graph.sources)source.stop();
    for(const node of graph.nodes)node.disconnect();
    graph=null;
  }
  function build(){
    const nodes=[],sources=[];
    const keep=node=>{nodes.push(node);return node;};
    const gain=value=>{const node=keep(ctx.createGain());node.gain.value=value;return node;};
    const oscillator=(hz,dest,level=1)=>{
      const source=keep(ctx.createOscillator()),amp=gain(level);
      source.frequency.value=hz;source.connect(amp);amp.connect(dest);source.start();sources.push(source);return source;
    };
    const output=gain(0);output.connect(destination);
    // A ChannelMerger preserves true ear separation, even at center balance.
    const ears=keep(ctx.createChannelMerger(2));ears.connect(output);
    CARRIERS.forEach((hz,ear)=>{
      const source=keep(ctx.createOscillator()),amp=gain(.032);
      source.frequency.value=hz;source.connect(amp);amp.connect(ears,0,ear);source.start();sources.push(source);
    });

    const bed=gain(.72),tone=keep(ctx.createBiquadFilter()),pan=keep(ctx.createStereoPanner());
    tone.type='lowpass';tone.frequency.value=2400;tone.Q.value=.5;
    bed.connect(tone);tone.connect(pan);pan.connect(output);
    // Slow A / E / suspended-D voicing: no percussion or chord boundaries.
    [110,164.8138,220,293.6648].forEach((hz,i)=>{
      const voice=oscillator(hz,bed,.025);voice.detune.value=[-2,1,2,-1][i];
    });

    // A quiet upper halo opens with the shared visual expansion.
    const halo=gain(.5);halo.connect(bed);
    oscillator(659.255,halo,.007);oscillator(880,halo,.004);

    let seed=0xd617;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1;};
    // Pink noise, with the end crossfaded into the start for a seamless loop.
    const length=Math.floor(ctx.sampleRate*6),seam=Math.floor(ctx.sampleRate*.25);
    const raw=new Float32Array(length+seam);let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
    for(let i=0;i<raw.length;i++){
      const white=random();b0=.99886*b0+white*.0555179;b1=.99332*b1+white*.0750759;
      b2=.969*b2+white*.153852;b3=.8665*b3+white*.3104856;
      b4=.55*b4+white*.5329522;b5=-.7616*b5-white*.016898;
      raw[i]=(b0+b1+b2+b3+b4+b5+b6+white*.5362)*.11;b6=white*.115926;
    }
    const noise=ctx.createBuffer(1,length,ctx.sampleRate),samples=noise.getChannelData(0);
    for(let i=0;i<length;i++)samples[i]=i<seam?raw[length+i]*(1-i/seam)+raw[i]*(i/seam):raw[i];
    const rain=keep(ctx.createBufferSource()),rainGain=gain(.09);
    rain.buffer=noise;rain.loop=true;rain.connect(rainGain);rainGain.connect(bed);rain.start();sources.push(rain);

    // A soft, nonverbal resonant texture: filtered air and two quiet partials.
    // Its expansion follows the same visual breath, rather than an audio LFO.
    const texture=gain(0),air=keep(ctx.createBiquadFilter()),airGain=gain(.055);
    air.type='bandpass';air.frequency.value=900;air.Q.value=1.1;
    rain.connect(air);air.connect(airGain);airGain.connect(texture);texture.connect(bed);
    const partials=[oscillator(740,texture,.012),oscillator(1112,texture,.007)];

    // One bounded stereo reverb for the bed; the clean carrier pair bypasses it.
    const reverb=keep(ctx.createConvolver()),wet=gain(.34);
    const impulse=ctx.createBuffer(2,Math.floor(ctx.sampleRate*3.6),ctx.sampleRate);
    for(let channel=0;channel<2;channel++){
      const data=impulse.getChannelData(channel);
      for(let i=0;i<data.length;i++){
        const t=i/ctx.sampleRate;
        data[i]=random()*Math.exp(-t*1.9)*Math.min(1,t/.035);
      }
    }
    reverb.buffer=impulse;tone.connect(reverb);reverb.connect(wet);wet.connect(output);
    graph={nodes,sources,output,bed,tone,pan,halo,texture,air,partials};
  }
  function update({enabled=false,volume:level=0,muted=false,hidden=false,experience=null,texture:depth=.6}={}){
    volume=clamp(level);active=!!enabled&&volume>0&&!muted&&!hidden;
    const linked=!!experience;
    const breath=linked?clamp(experience.breath):.5,openness=linked?clamp(experience.openness):.4;
    const pressure=linked?clamp(experience.pressure):.4,resonance=linked?clamp(experience.resonance):.4;
    const texture=clamp(depth);
    sensory={linked,breath,openness,pressure,resonance,texture};
    const next=active?volume*(linked?clamp(experience.amount):1):0;
    // Background tabs may stop animation frames, so silence and free the graph
    // synchronously on visibility changes instead of relying on the next frame.
    if(hidden||muted){target=0;release();return;}
    if(active){clearTimeout(releaseTimer);releaseTimer=null;if(!graph)build();}
    if(graph&&active){
      const set=(param,value)=>param.setTargetAtTime(value,ctx.currentTime,.22);
      set(graph.bed.gain,.54+breath*.24);
      set(graph.tone.frequency,1100+openness*1500+breath*450);
      set(graph.halo.gain,.22+resonance*.50);
      const clock=Number.isFinite(experience?.clock)?experience.clock:0;
      set(graph.pan.pan,Math.sin(clock*.13)*pressure*.32);
      set(graph.texture.gain,texture*(.25+pressure*.75));
      set(graph.air.frequency,550+openness*1150+breath*220);
      const pitch=660+openness*170+breath*24;
      graph.partials.forEach((voice,i)=>set(voice.frequency,pitch*(i?1.502:1)));
    }
    if(next!==target){
      target=next;
      graph?.output.gain.setTargetAtTime(target,ctx.currentTime,.65);
    }
    // Keep tails inside the master fade, then stop every oscillator/noise loop.
    // Re-entering during the fade reuses the graph and cancels this cleanup.
    if(!active&&graph&&!releaseTimer)releaseTimer=setTimeout(release,5000);
  }
  function dispose(){active=false;target=0;release();}
  return{update,dispose,
    musicDuck:()=>active?1-target*.65:1,
    diagnostics:()=>({active:active&&ctx.state==='running',built:!!graph,volume,targetGain:target,
      carrierHz:[...CARRIERS],beatHz:6,earSeparated:true,musicBusIsolated:true,
      sensory:{...sensory},
      sources:graph?.sources.length||0,fadingOut:!!releaseTimer})};
}
