// Tunable drive and music-reactive look settings. One schema drives the debug menu,
// the defaults and per-browser persistence (localStorage, best effort).
const STORAGE_KEY='z31.vibeSettings.v1';

export const SETTINGS_SCHEMA=[
  {section:'Drive',open:true,items:[
    {key:'endOfAlley',label:'End of alley',type:'select',default:'turn',options:[['turn','Turn around (endless)'],['loop','Loop to start (endless)'],['stop','Stop at the end']],
      note:'Cruise never runs out of city: a quick fade, then the car turns or restarts the alley.'},
    {key:'cutFade',label:'Cut fade',type:'range',min:.15,max:1.5,step:.05,default:.45,unit:'s'},
  ]},
  {section:'Music reactivity',open:true,items:[
    {key:'reactive',label:'Music-reactive lights',type:'checkbox',default:true,note:'Same switch as Beat visuals in the vibe panel. Works with the tape, the synth demo and the radio.'},
    {key:'beatSource',label:'Beat source',type:'select',default:'auto',options:[['auto','Auto (song grid, else live)'],['analysis','Song analysis only'],['live','Live audio only']]},
    {key:'intensity',label:'Master intensity',type:'range',min:0,max:3,step:.05,default:1.5},
    {key:'beatFlash',label:'Beat flash · city neon',type:'range',min:0,max:6,step:.1,default:2.2},
    {key:'beatWave',label:'Beat wave · street ring',type:'range',min:0,max:8,step:.1,default:3},
    {key:'waveSpeed',label:'Wave speed',type:'range',min:10,max:160,step:1,default:55,unit:'m/s'},
    {key:'bassGlow',label:'Bass glow',type:'range',min:0,max:4,step:.05,default:1.4},
    {key:'flashDecay',label:'Flash decay',type:'range',min:.05,max:.8,step:.01,default:.22,unit:'s'},
    {key:'downbeat',label:'Downbeat accent',type:'range',min:0,max:1,step:.05,default:.45},
    {key:'sensitivity',label:'Live beat sensitivity',type:'range',min:0,max:1,step:.05,default:.6},
  ]},
  {section:'Equalizer skyline',open:true,items:[
    {key:'reactiveBuildings',label:'Spectrum buildings',type:'checkbox',default:true,note:'Three building styles turn real music frequencies into window columns, bass lifts and traveling light.'},
    {key:'buildingIntensity',label:'Window light intensity',type:'range',min:0,max:3,step:.05,default:1.45},
    {key:'equalizerHeight',label:'Equalizer reach',type:'range',min:.3,max:1.6,step:.05,default:1},
  ]},
  {section:'What reacts',open:false,items:[
    {key:'signs',label:'Signs and neon',type:'range',min:0,max:2,step:.05,default:1},
    {key:'windows',label:'Lit windows',type:'range',min:0,max:2,step:.05,default:1},
    {key:'billboards',label:'Video billboards',type:'range',min:0,max:2,step:.05,default:.7},
    {key:'cabinPulse',label:'Cabin neon',type:'range',min:0,max:4,step:.05,default:1},
    {key:'colourDrift',label:'Colour drift per 16 beats',type:'range',min:0,max:1,step:.01,default:.22,unit:'turn'},
    {key:'fogGlow',label:'Fog glow',type:'range',min:0,max:1.5,step:.05,default:.35},
    {key:'exposureKick',label:'Exposure kick',type:'range',min:0,max:.6,step:.01,default:.1},
  ]},
  {section:'Bloom and look',open:false,items:[
    {key:'bloomStrength',label:'Bloom strength',type:'range',min:0,max:3,step:.05,default:.85},
    {key:'bloomPulse',label:'Bloom beat pulse',type:'range',min:0,max:3,step:.05,default:.9},
    {key:'bloomRadius',label:'Bloom radius',type:'range',min:0,max:1,step:.01,default:.5},
    {key:'exposure',label:'Exposure',type:'range',min:.5,max:2.2,step:.01,default:1.25},
    {key:'vignette',label:'Vignette',type:'range',min:0,max:1,step:.01,default:.15},
  ]},
];

const ITEMS=SETTINGS_SCHEMA.flatMap(section=>section.items);
export const SETTING_DEFAULTS=Object.fromEntries(ITEMS.map(item=>[item.key,item.default]));

function sanitize(item,value){
  if(item.type==='checkbox')return typeof value==='boolean'?value:item.default;
  if(item.type==='select')return item.options.some(([v])=>v===value)?value:item.default;
  const n=Number(value);return Number.isFinite(n)?Math.min(item.max,Math.max(item.min,n)):item.default;
}

export function createVibeSettings({persist=true}={}){
  const values={...SETTING_DEFAULTS},listeners=new Set();
  if(persist){
    try{
      const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}');
      for(const item of ITEMS)if(item.key in saved)values[item.key]=sanitize(item,saved[item.key]);
    }catch{/* private window or blocked storage: defaults */}
  }
  function save(){if(!persist)return;try{localStorage.setItem(STORAGE_KEY,JSON.stringify(values));}catch{/* ignore */}}
  function set(key,value){
    const item=ITEMS.find(i=>i.key===key);if(!item)return;
    const next=sanitize(item,value);if(values[key]===next)return;
    values[key]=next;save();listeners.forEach(fn=>fn(key,next));
  }
  function reset(){for(const item of ITEMS)set(item.key,item.default);}
  return{values,set,reset,onChange:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
}
