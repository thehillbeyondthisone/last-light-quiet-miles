// Rendering-independent music envelopes. The sixteen columns come from actual
// logarithmic FFT ranges; all arrays are reused by the render loop.
export const SPECTRUM_BANDS=16;
export const SPECTRUM_EDGES=Float32Array.from({length:SPECTRUM_BANDS+1},(_,i)=>45*Math.pow(12000/45,i/SPECTRUM_BANDS));
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
const follow=(value,target,dt,attack,release)=>value+(target-value)*(1-Math.exp(-dt/(target>value?attack:release)));
const shaped=value=>Math.pow(clamp((value-.10)/.82),1.5);

export function readLogSpectrum(bytes,sampleRate,fftSize,out=new Float32Array(SPECTRUM_BANDS)){
  const binHz=sampleRate/fftSize;
  if(!bytes?.length||!Number.isFinite(binHz)||binHz<=0){out.fill(0);return out;}
  for(let band=0;band<SPECTRUM_BANDS;band++){
    const first=Math.max(1,Math.min(bytes.length-1,Math.floor(SPECTRUM_EDGES[band]/binHz)));
    const last=Math.max(first,Math.min(bytes.length-1,Math.ceil(SPECTRUM_EDGES[band+1]/binHz)-1));
    let sum=0;for(let bin=first;bin<=last;bin++){const v=clamp(bytes[bin]/255);sum+=v*v;}
    out[band]=Math.sqrt(sum/(last-first+1));
  }
  return out;
}

export function createMusicDynamics(){
  const raw=new Float32Array(SPECTRUM_BANDS),envelopes=new Float32Array(SPECTRUM_BANDS),holds=new Float32Array(SPECTRUM_BANDS);
  const out={spectrum:new Float32Array(SPECTRUM_BANDS),peaks:new Float32Array(SPECTRUM_BANDS),bass:0,mid:0,high:0,energy:0,
    beat:0,ring:0,drop:0,gate:0,hue:0,beatAge:10,accent:0,source:'off',spectrumSource:'none',beats:0,liveBpm:0,bpm:0};
  let time=0,gate=0,bass=0,mid=0,high=0,energy=0,slowEnergy=0,slowBass=0,lastBass=0;
  let age=10,accent=0,drop=0,lastDrop=-10,lastBeat=-10,lastIndex=-1,lastClock=null,lastIdentity=null;
  let hueTarget=0,hueValue=0,bpm=0;
  function resetTransient(){age=10;accent=0;drop=0;lastIndex=-1;lastBeat=-10;slowBass=0;lastBass=0;envelopes.fill(0);holds.fill(0);bass=mid=high=energy=slowEnergy=0;}
  function update(delta,{frame={},bands={},active=false,settings={},sourceKey=null}={}){
    const dt=clamp(delta,0,.1);time+=dt;
    const on=!!(active&&settings.reactive);
    // Imported-tape analysis and live radio/synth use different clocks. Moving
    // between them must not carry the last tape's peak markers into the radio.
    const identity=`${frame.trackId??''}:${frame.title??''}:${sourceKey??(frame.status==='unavailable'?'live':'tape')}`;
    const clock=Number.isFinite(frame.time)?frame.time:null;
    const discontinuity=lastIdentity!==null&&(identity!==lastIdentity||clock!==null&&lastClock!==null&&Math.abs(clock-lastClock-dt)>.55);
    if(discontinuity)resetTransient();
    lastIdentity=identity;lastClock=clock;
    gate=follow(gate,on?1:0,dt,.11,.16);if(!on&&gate<.002)gate=0;else if(on&&gate>.998)gate=1;
    if(bands.live&&bands.spectrum?.length){
      readLogSpectrum(bands.spectrum,bands.sampleRate,bands.fftSize,raw);out.spectrumSource='fft';
    }else if(bands.live){
      // Compatibility with older head units: these are interpolated real band
      // averages, explicitly identified in diagnostics, never invented motion.
      for(let i=0;i<SPECTRUM_BANDS;i++){
        const f=i/(SPECTRUM_BANDS-1)*2,a=f<1?clamp(bands.bass):clamp(bands.mid),b=f<1?clamp(bands.mid):clamp(bands.high);
        raw[i]=a+(b-a)*(f%1);
      }
      raw[SPECTRUM_BANDS-1]=clamp(bands.high);out.spectrumSource='three-band';
    }else{raw.fill(0);out.spectrumSource='none';}
    // The audio graph may still contain one frame of the previous source after
    // a transport switch. Don't immediately relatch that source's old peaks.
    if(discontinuity)raw.fill(0);
    for(let i=0;i<SPECTRUM_BANDS;i++){
      const target=on?shaped(raw[i]):0;
      envelopes[i]=follow(envelopes[i],target,dt,.025,.15+i*.006);
      holds[i]=Math.max(envelopes[i],holds[i]-dt*.45);
      out.spectrum[i]=envelopes[i]*gate;out.peaks[i]=holds[i]*gate;
    }
    const live=!!bands.live&&!discontinuity;
    const rawBass=on&&live?shaped(clamp(bands.bass)):0,rawMid=on&&live?shaped(clamp(bands.mid)):0,rawHigh=on&&live?shaped(clamp(bands.high)):0;
    bass=follow(bass,rawBass,dt,.022,.14);mid=follow(mid,rawMid,dt,.035,.19);high=follow(high,rawHigh,dt,.012,.09);
    const rawEnergy=bass*.45+mid*.35+high*.2;
    energy=follow(energy,rawEnergy,dt,.06,.24);slowEnergy=follow(slowEnergy,energy,dt,2.5,1.2);
    const grid=on&&settings.beatSource!=='live'&&frame.playing&&frame.status==='ready'&&frame.beatIndex>=0;
    let fired=false;
    if(grid){
      out.source='song';
      if(frame.beatIndex!==lastIndex){fired=!discontinuity&&frame.beatElapsed<.15;lastIndex=frame.beatIndex;}
    }else if(on&&settings.beatSource!=='analysis'&&live){
      out.source='live';lastIndex=-1;
      const threshold=.23-.16*clamp(settings.sensitivity??.6);
      fired=!discontinuity&&bass-slowBass>threshold&&bass>lastBass+.008&&bass>.10&&time-lastBeat>.22;
    }else{out.source=on?'none':'off';lastIndex=-1;}
    slowBass=follow(slowBass,bass,dt,.32,.32);lastBass=bass;
    if(fired){
      if(time-lastBeat>.22&&time-lastBeat<1.5){const measured=60/(time-lastBeat);bpm=bpm?bpm+(measured-bpm)*.2:measured;}
      lastBeat=time;out.beats++;age=0;
      const downbeat=(grid?frame.beatIndex:out.beats)%4===0;
      // The beat grid supplies timing; actual energy supplies the size of the
      // response, so a breakdown doesn't keep hammering like the chorus.
      const impact=live?clamp(.12+bass*.78+high*.18):clamp(.2+clamp(frame.energy)*.8);
      accent=impact*(downbeat?1:1-clamp(settings.downbeat??.45)*.55);
      hueTarget+=clamp(settings.colourDrift??.1)*Math.PI*2/16;
    }
    if(on&&!discontinuity&&time-lastDrop>2.2&&energy-slowEnergy>.19&&bass>.35){drop=Math.min(1,(energy-slowEnergy)*2.6);lastDrop=time;}
    age+=dt;drop*=Math.exp(-dt/.7);
    const env=accent*Math.exp(-age/Math.max(.025,clamp(settings.flashDecay??.22,.025,.8)));
    if(!on)hueTarget=0;
    hueValue=follow(hueValue,hueTarget,dt,.3,.3);
    if(hueValue>Math.PI*2&&hueTarget>Math.PI*2){hueValue-=Math.PI*2;hueTarget-=Math.PI*2;}
    out.gate=gate;out.bass=bass*gate;out.mid=mid*gate;out.high=high*gate;out.energy=energy*gate;
    out.beat=env*gate;out.ring=Math.exp(-age*1.1)*accent*gate;out.drop=drop*gate;out.hue=hueValue*gate;
    out.beatAge=age;out.accent=accent*gate;out.liveBpm=bpm;
    out.bpm=on?(grid&&frame.bpm>0?frame.bpm:bpm):0;
    return out;
  }
  return {update,levels:out};
}
