// Last Ferry, 90.1 FM. An original instrumental for a parked car.
// The 16-bar rhythm section and the 12-bar glass melody meet again every
// 48 bars. Schedule both once, so radio time continues while you're away.
const rate=22050,beat=.75,bar=beat*4;
const table=Float32Array.from({length:4096},(_,i)=>Math.sin(i*Math.PI/2048));
const sine=p=>table[(p*4096)&4095];
const pitch=n=>440*2**((n-69)/12);

function track(bars){
  const left=new Float32Array(rate*bar*bars),right=new Float32Array(left.length);
  function layer(at,duration,level,pan,read){
    let cursor=Math.round(at*rate)%left.length;
    const frames=Math.round(duration*rate),l=Math.sqrt(1-pan),r=Math.sqrt(1+pan);
    for(let i=0;i<frames;i++){
      const t=i/rate;
      const sample=read(t)*level*Math.min(1,i/50,(frames-i)/240);
      left[cursor]+=sample*l;right[cursor]+=sample*r;
      if(++cursor===left.length)cursor=0;
    }
  }
  return {channels:[left,right],layer};
}

export function renderFerryTracks(){
  const bed=track(16),glass=track(12);
  const chords=[
    [38,53,57,60,64], [34,53,57,60,62], [29,52,57,60,65], [36,52,55,62,64],
    [31,53,57,58,62], [33,52,55,60,64], [34,53,57,60,65], [33,52,55,58,62],
  ];
  let seed=9001;
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1);
  for(let i=0;i<16;i++){
    const [root,...notes]=chords[Math.floor(i/2)],at=i*bar;
    if(i%2===0){
      notes.forEach((note,k)=>{
        const f=pitch(note);
        // Slow beating electric keys. The low pair leans toward the driver.
        bed.layer(at+k*.026,6.8,.021,(k-1.5)*.34,t=>{
          const edge=Math.exp(-t*3);
          const env=Math.min(1,t*11)*Math.exp(-t*.36);
          return (sine(t*f+.076*edge*sine(t*f*2))+.63*sine(t*(f+.43)))*env;
        });
      });
    }
    const bass=i%2?[[0,0],[1.52,12],[2.83,7]]:[[0,0],[2.48,7]];
    for(const [b,offset] of bass){
      const f=pitch(root+offset);
      bed.layer(at+b*beat,b===0?1.17:.56,.087,-.02,t=>
        (sine(f*t)+.19*sine(f*2*t))*Math.exp(-t*2.2)*Math.min(1,t*45));
    }
    if(i===7||i===15)continue;
    for(const b of (i%4===3?[0,1.76,2.52]:[0,2.52])){
      bed.layer(at+b*beat,.48,.12,0,t=>sine(49*t+1.54*(1-Math.exp(-34*t)))*Math.exp(-9*t));
    }
    for(const b of [1,3]){
      const start=at+b*beat+.022;
      bed.layer(start,.36,.043,.12,t=>(noise()+.5*sine(184*t))*Math.exp(-t*17));
      bed.layer(start+beat*.75,.21,.008,-.58,t=>noise()*Math.exp(-t*19));
    }
    for(let step=0;step<8;step++){
      let previous=0;
      bed.layer(at+beat*step/2+(step%2?.038:0),.13,step%2?.012:.006,-.36,t=>{
        const n=noise(),h=n-previous;previous=n;return h*Math.exp(-38*t);
      });
    }
  }
  // A few high notes answer each other across the passenger seat.
  for(const [b,n] of [[.5,76],[1.56,72],[2.04,69],[4.54,67],[6,69],[10.5,65],[11,67],
    [12,69],[17.5,72],[18.56,74],[21.5,69],[24,67],[26.55,65],[27.5,62],[32,69],
    [33.51,72],[35,67],[36.52,65],[42.52,64],[43,62]]){
    const f=pitch(n);
    for(let echo=0;echo<3;echo++){
      glass.layer((b+echo*.75)*beat,2.3,.049*.42**echo,[.15,-.62,.61][echo],t=>{
        const key=f*t+.022*sine(t*4.68);
        return (sine(key)+.31*sine(key*2.007)*Math.exp(-t*6))*Math.exp(-2.1*t)*Math.min(1,t*70);
      });
    }
  }
  return [bed.channels,glass.channels];
}

export function createFerryBroadcast(ctx,tracks=renderFerryTracks()){
  return tracks.map(([left,right])=>{
    const buffer=ctx.createBuffer(2,left.length,rate);
    buffer.getChannelData(0).set(left);
    buffer.getChannelData(1).set(right);
    return buffer;
  });
}
