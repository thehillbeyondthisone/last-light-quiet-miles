// Stereo input is the music and exterior mix, downstream of the analysis taps.
// No new sound sources, delays or pitch changes. Flat settings pass unity stereo.
export function createMushroomDrift(ctx,destination){
  const input=ctx.createGain(),direct=ctx.createGain(),center=ctx.createGain();
  input.channelCountMode='explicit';input.channelCount=2;
  // Speaker downmix supplies M=(L+R)/2. W*stereo + (1-W)*M scales only
  // the difference between ears, keeping centred vocals in the mix.
  center.channelCountMode='explicit';center.channelCount=1;center.gain.value=0;
  const tone=ctx.createBiquadFilter(),position=ctx.createStereoPanner();
  tone.type='peaking';tone.frequency.value=1200;tone.Q.value=.85;tone.gain.value=0;
  input.connect(direct);input.connect(center);
  direct.connect(tone);center.connect(tone);tone.connect(position);position.connect(destination);

  const mix={depth:0,pan:0,width:1,frequency:1200,resonance:0};
  function update(rhythm,percent){
    const valid=Number.isFinite(rhythm?.clock)&&Number.isFinite(rhythm?.amount)&&Number.isFinite(percent);
    const depth=valid
      ?Math.min(1,Math.max(0,percent/100*rhythm.amount)):0;
    if(!depth&&!mix.depth)return;
    const t=depth?rhythm.clock:0;
    mix.depth=depth;
    mix.pan=.24*depth*(.72*Math.sin(.43*t)+.28*Math.sin(.81*t+.7));
    mix.width=1+depth*(.26*Math.cos(.55*t)-.08*Math.sin(.21*t)-.06);
    mix.frequency=1200*2**(.83*depth*Math.sin(.32*t+.4));
    mix.resonance=depth*(1.65*Math.sin(.55*t)+.55*Math.cos(.28*t));
    // Smooth across irregular render frames and fade back when muted or settled.
    const now=ctx.currentTime;
    const set=(param,value)=>param.setTargetAtTime(value,now,.12);
    set(direct.gain,mix.width);set(center.gain,1-mix.width);
    set(position.pan,mix.pan);set(tone.frequency,mix.frequency);set(tone.gain,mix.resonance);
  }
  return {input,update,diagnostics:()=>({...mix})};
}
