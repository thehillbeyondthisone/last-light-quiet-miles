// A deliberate, session-only onset. Returning a prop never cancels the journey.
export function createMushroomJourney(){
  let source=null,elapsed=0,amount=0,settling=false;
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  return{
    start(id){if(source===id&&!settling){this.stop();return false;}source=id;elapsed=0;settling=false;return true;},
    stop(){settling=true;},
    clear(){source=null;elapsed=amount=0;settling=false;},
    update(dt){
      dt=Math.max(0,Number.isFinite(dt)?dt:0);elapsed+=dt;
      if(settling){amount=Math.max(0,amount-dt/20);if(amount===0){source=null;settling=false;elapsed=0;}}
      else if(source)amount=Math.max(amount,smooth((elapsed-1)/16));
      return amount;
    },
    snapshot:()=>({source,elapsed,amount,phase:!source?'quiet':settling?'settling':elapsed<1?'waiting':amount<1?'blooming':'breathing'}),
  };
}

// Integrate speed instead of multiplying elapsed time by a changing rate.
// This keeps the cabin, readouts and stereo in phase during live adjustments.
export function createMushroomRhythm(){
  const rhythm={clock:0,rate:1,amount:0,clarity:0};
  let time=0,mix=0;
  function update(dt,bloom,timing){
    const step=Number.isFinite(dt)?Math.max(0,Math.min(dt,.25)):0;
    if(bloom<=0){
      time=mix=rhythm.amount=rhythm.clarity=0;
      rhythm.rate=1;
      return;
    }
    time+=step;
    const target=Number.isFinite(timing)?Math.min(1,Math.max(0,timing/100)):0;
    mix+=(target-mix)*(1-Math.exp(-step/.45));
    if(Math.abs(mix-target)<.0001)mix=target;
    // A slow, wandering tide creates short rests between uneven swells.
    const tide=Math.sin(time*.231+Math.sin(time*.119)*.92+2.7);
    const rest=Math.max(0,(tide-.66)/.34);
    const pulse=Math.sin(time*.73+.65*Math.sin(time*.29));
    const sway=Math.sin(time*.373+.44*Math.cos(time*.17));
    const clarity=mix*rest*rest*(3-2*rest);
    rhythm.rate=(1+mix*(.32*pulse+.22*sway))*(1-.54*clarity);
    rhythm.clock+=step*rhythm.rate;
    rhythm.clarity=clarity;
    rhythm.amount=bloom*(1-.62*clarity)*(1-mix*.10*(1-sway));
  }
  return {rhythm,update};
}
