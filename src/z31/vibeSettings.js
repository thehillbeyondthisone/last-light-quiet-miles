// Tunable drive and music-reactive look settings. One schema drives the debug menu,
// the defaults and per-browser persistence (localStorage, best effort).
import {MILKDROP_PRESETS} from './milkdropPresets.js';
const STORAGE_KEY='z31.vibeSettings.v1';

export const SETTINGS_SCHEMA=[
  {section:'Drive',open:true,items:[
    {key:'journeyRoute',label:'Midnight Coast route',type:'select',default:'highway',options:[['highway','Expressway and coast'],['city','Local harbor streets'],['mixed','Alternate each lap']],note:'Changes apply at the next junction. Manual steering chooses either road.'},
    {key:'endOfAlley',label:'End of alley',type:'select',default:'turn',options:[['turn','Turn around (endless)'],['loop','Loop to start (endless)'],['stop','Stop at the end']],
      note:'Cruise never runs out of city: a quick fade, then the car turns or restarts the alley.'},
    {key:'cutFade',label:'Cut fade',type:'range',min:.15,max:1.5,step:.05,default:.45,unit:'s'},
  ]},
  {section:'Weather',open:true,items:[
    {key:'rainAmount',label:'Rain amount',type:'range',min:0,max:100,step:5,default:100,unit:'%',note:'Drizzle through heavy rain. Controls falling drops, splashes, windshield buildup and rain sound. Zero stops new rain; existing water dries naturally. The Rain switch pauses the weather without changing this amount.'},
  ]},
  {section:'Music reactivity',open:true,items:[
    {key:'reactive',label:'Music-reactive lights',type:'checkbox',default:true,note:'Same switch as Music visuals in the vibe panel. Bass, melody and treble react independently on tape, synth and radio.'},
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
  {section:'Echo City',open:true,items:[
    {key:'echoCity',label:'Echo City',type:'checkbox',default:true,note:'A pulse expands from the car into the pavement, buildings and sky. E sends a pulse even with music paused.'},
    {key:'echoPreset',label:'Echo character',type:'select',default:'balanced',options:[['balanced','Balanced'],['dream','Slow dream'],['electric','Electric'],['custom','Custom']]},
    {key:'echoBrightness',label:'Echo brightness',type:'range',min:0,max:2,step:.05,default:1},
    {key:'echoIntensity',label:'Echo music brightness',type:'range',min:0,max:1.5,step:.05,default:.3},
    {key:'echoLead',label:'Reflection leads by',type:'range',min:.2,max:2.5,step:.05,default:1.2,unit:'s'},
    {key:'echoSpeed',label:'Wave speed',type:'range',min:24,max:180,step:1,default:72,unit:'m/s'},
    {key:'echoDuration',label:'Wave persistence',type:'range',min:.5,max:2,step:.05,default:1,unit:'×'},
    {key:'echoRadius',label:'Wave reach',type:'range',min:120,max:1400,step:10,default:900,unit:'m'},
    {key:'echoHue',label:'Echo color shift',type:'range',min:0,max:1,step:.01,default:0,unit:'turn'},
    {key:'echoAuto',label:'Music pulses',type:'checkbox',default:true,note:'Musical hits and changes send echoes automatically. Turn off for manual Send / E only.'},
    {key:'echoPulseIntensity',label:'Music pulse intensity',type:'range',min:0,max:2,step:.05,default:1,unit:'×',note:'Scales the traveling music pulses. Zero stops automatic pulses; Send / E keeps its own brightness.'},
    {key:'echoThreshold',label:'Music pulse threshold',type:'range',min:0,max:1,step:.01,default:.05,note:'Minimum music energy needed to send a pulse. Raise it to reserve echoes for louder passages.'},
    {key:'echoSensitivity',label:'Music cue sensitivity',type:'range',min:0,max:1,step:.05,default:.6,note:'Higher values catch smaller musical changes. Send / E always sends a wave. Settings save automatically; double-click a slider to reset it.'},
  ]},
  {section:'MilkDrop',open:true,items:[
    {key:'milkdrop',label:'MilkDrop display',type:'checkbox',default:true,note:'Real MilkDrop presets via Butterchurn on the passenger display and city screens. Plays the same tape or radio as your stereo.'},
    {key:'milkdropIntensity',label:'MilkDrop brightness',type:'range',min:0,max:2,step:.05,default:1},
    {key:'milkdropPreset',label:'MilkDrop preset',type:'select',default:'auto',options:[['auto','Auto · slow crossfades'],...MILKDROP_PRESETS.map(preset=>[preset.key,preset.name])]},
  ]},
  {section:'Spectral ribbon',open:true,items:[
    {key:'spectralRibbon',label:'Spectral silk',type:'checkbox',default:true,note:'Live waveforms braid above the road with luminous afterimages. DMT vision unfolds them into nested petals. Play a tape or radio to see the music.'},
    {key:'spectralRibbonIntensity',label:'Ribbon intensity',type:'range',min:0,max:2,step:.05,default:.85},
    {key:'spectralRibbonFold',label:'Psychedelic folding',type:'range',min:0,max:1,step:.05,default:.7},
  ]},
  {section:'Equalizer skyline',open:true,items:[
    {key:'reactiveBuildings',label:'Spectrum buildings',type:'checkbox',default:true,note:'Three building styles turn real music frequencies into window columns, bass lifts and traveling light.'},
    {key:'buildingIntensity',label:'Window light intensity',type:'range',min:0,max:3,step:.05,default:1.45},
    {key:'equalizerHeight',label:'Equalizer reach',type:'range',min:.3,max:1.6,step:.05,default:1},
  ]},
  {section:'Open sky',open:true,items:[
    {key:'skyRibbons',label:'Living sky',type:'checkbox',default:true,note:'Folded auroras, braided nebulae and stars carry music and Echo across the open road.'},
    {key:'skyRibbonIntensity',label:'Ribbon brightness',type:'range',min:0,max:2,step:.05,default:.7},
  ]},
  {section:'Light and architecture',open:true,items:[
    {key:'lightMist',label:'Light in the mist',type:'checkbox',default:true,note:'Local pools of illuminated mist and soft light shafts around lamps and neon.'},
    {key:'lightMistIntensity',label:'Mist and light strength',type:'range',min:0,max:2,step:.05,default:.85},
    {key:'unfoldingCity',label:'Unfolding architecture',type:'checkbox',default:true,note:'DMT unfolds filled fractal surfaces from the pavement and sky, surrounding the car and dissolving as you drive through.'},
    {key:'unfoldingIntensity',label:'Architectural movement',type:'range',min:0,max:1.5,step:.05,default:.75},
  ]},
  {section:'Mushrooms',open:true,items:[
    {key:'mushroomWarp',label:'Mushroom warp',type:'range',min:0,max:2,step:.05,default:1,unit:'×',note:'Rolls the cabin surfaces and bends the gauges and displays. Zero keeps their shapes steady.'},
    {key:'mushroomColor',label:'Mushroom colour',type:'range',min:0,max:2,step:.05,default:1,unit:'×',note:'Controls the tint and glow on the cabin trim. Zero keeps the original material colours.'},
    {key:'mushroomTiming',label:'Organic timing',type:'range',min:0,max:100,step:5,default:60,unit:'%',note:'Varies the pace of the cabin waves and introduces brief moments of clarity. Zero restores a steady rhythm.'},
    {key:'mushroomDrift',label:'Spatial audio drift',type:'range',min:0,max:100,step:5,default:35,unit:'%',note:'Moves music and outdoor ambience gently across the stereo field. Width and resonance follow the cabin rhythm. Zero restores the original mix.'},
  ]},
  {section:'DMT vision',open:true,items:[
    {key:'dmtMode',label:'DMT mode · G',type:'checkbox',default:false,note:'Evolving lattices unfold into angular corridors and nested chambers, with embossed and pearlescent surfaces. G eases back to the night sky.'},
    {key:'dmtEvolution',label:'Experience',type:'select',default:'journey',options:[['journey','Journey · onset, unfolding, chamber, return'],['hold','Hold · continuous morphing']],note:'Journey repeats a smooth visual arc. Hold keeps your selected intensity while the forms evolve.'},
    {key:'dmtJourneyDuration',label:'Journey length',type:'range',min:45,max:240,step:5,default:90,unit:'s'},
    {key:'dmtIntensity',label:'Vision intensity',type:'range',min:0,max:1.5,step:.05,default:.75,note:'Low: surface patterns. Medium: layered geometric sky. High: denser, more immersive detail. An artistic interpretation; reports vary.'},
    {key:'dmtSpatial',label:'Spatial geometric forms',type:'checkbox',default:true,note:'Road and sky become continuous fractal folds with sacred geometry and live MilkDrop. Passing through clears a dissolving wake around the car.'},
    {key:'dmtAudio',label:'Ambient sound · 6 Hz',type:'checkbox',default:true,note:'Drones, filtered air and soft resonances expand with the visual forms. The binaural layer stays separated between ears. Use stereo headphones.'},
    {key:'dmtAudioVolume',label:'Ambient volume',type:'range',min:0,max:100,step:1,default:40,unit:'%',note:'Independent of the stereo volume. Global Mute silences everything.'},
    {key:'dmtResonance',label:'Sensory sound texture',type:'range',min:0,max:1,step:.05,default:.6,note:'Soft electrical partials and air resonance follow the unfolding forms. Zero removes this layer while keeping the drone and binaural pair.'},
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
    {key:'motionBlur',label:'Speed motion blur',type:'checkbox',default:false,note:'A subtle outward streak at driving speed. Dashboard stays sharp. Disabled in VR.'},
    {key:'motionBlurStrength',label:'Motion blur strength',type:'range',min:0,max:1,step:.05,default:.35},
    {key:'bloomStrength',label:'Bloom strength',type:'range',min:0,max:3,step:.05,default:.85},
    {key:'bloomPulse',label:'Bloom beat pulse',type:'range',min:0,max:3,step:.05,default:.9},
    {key:'bloomRadius',label:'Bloom radius',type:'range',min:0,max:1,step:.01,default:.5},
    {key:'exposure',label:'Exposure',type:'range',min:.5,max:2.2,step:.01,default:1.25},
    {key:'vignette',label:'Vignette',type:'range',min:0,max:1,step:.01,default:.15},
  ]},
];

const ITEMS=SETTINGS_SCHEMA.flatMap(section=>section.items);
export const SETTING_DEFAULTS=Object.fromEntries(ITEMS.map(item=>[item.key,item.default]));
export const ECHO_PRESETS={
  balanced:{echoBrightness:1,echoIntensity:.3,echoLead:1.2,echoSpeed:72,echoDuration:1,echoRadius:900,echoHue:0,echoAuto:true,echoPulseIntensity:1,echoThreshold:.05,echoSensitivity:.6},
  dream:{echoBrightness:.7,echoIntensity:.2,echoLead:1.8,echoSpeed:48,echoDuration:1.6,echoRadius:1100,echoHue:.12,echoAuto:true,echoPulseIntensity:.65,echoThreshold:.18,echoSensitivity:.35},
  electric:{echoBrightness:1.25,echoIntensity:.5,echoLead:.7,echoSpeed:120,echoDuration:.7,echoRadius:760,echoHue:.65,echoAuto:true,echoPulseIntensity:1.35,echoThreshold:.03,echoSensitivity:.8},
};

function sanitize(item,value){
  if(item.type==='checkbox')return typeof value==='boolean'?value:item.default;
  if(item.type==='select')return item.options.some(([v])=>v===value)?value:item.default;
  const n=Number(value);return Number.isFinite(n)?Math.min(item.max,Math.max(item.min,n)):item.default;
}

export function createVibeSettings({persist=true}={}){
  const values={...SETTING_DEFAULTS},listeners=new Set();
  let applyingEchoPreset=false;
  if(persist){
    try{
      const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}');
      if(Number.isFinite(saved.mushroomIntensity)){
        saved.mushroomWarp??=saved.mushroomIntensity;
        saved.mushroomColor??=saved.mushroomIntensity;
      }
      // Preserve existing tuning when upgrading the former local facade effect.
      if(saved.echoModel!=='radial-v2'){
        if(Number.isFinite(saved.echoSpeed))saved.echoSpeed*=8;
        if(Number.isFinite(saved.echoRadius))saved.echoRadius*=24;
      }
      for(const item of ITEMS)if(item.key in saved)values[item.key]=sanitize(item,saved[item.key]);
    }catch{/* private window or blocked storage: defaults */}
  }
  function save(){if(!persist)return;try{localStorage.setItem(STORAGE_KEY,JSON.stringify({...values,echoModel:'radial-v2'}));}catch{/* ignore */}}
  function set(key,value){
    const item=ITEMS.find(i=>i.key===key);if(!item)return;
    const next=sanitize(item,value);if(values[key]===next)return;
    values[key]=next;save();listeners.forEach(fn=>fn(key,next));
    if(key==='echoPreset'&&ECHO_PRESETS[next]){
      applyingEchoPreset=true;
      for(const [setting,value] of Object.entries(ECHO_PRESETS[next]))set(setting,value);
      applyingEchoPreset=false;
    }else if(!applyingEchoPreset&&Object.hasOwn(ECHO_PRESETS.balanced,key)&&values.echoPreset!=='custom'){
      values.echoPreset='custom';save();listeners.forEach(fn=>fn('echoPreset','custom'));
    }
  }
  function reset(){for(const item of ITEMS)set(item.key,item.default);}
  return{values,set,reset,onChange:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
}
