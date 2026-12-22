export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
// The key can feed the head unit and clock without waking the engine gauges.
export const accessoryPower = s => !!(s.ignition || s.source==='radio' || s.source==='tape' && s.tape);
// Route pose (x, z, heading) is in the city's starting frame; heading 0 faces -Z, positive turns left.
export const WHEELBASE = 2.32, MAX_STEER_ANGLE = .45, MAX_YAW_RATE = .6, MAX_REVERSE = 12;
// Steering-wheel rotation (rad) at full steer; the drawn wheel and VR hand grip share it.
export const WHEEL_LOCK = 2;
// Top speed per automatic selector position (km/h); 2 and 1 hold the lower gears.
export const GEAR_TOP = { D:95, 2:60, 1:30 }, GEARS = ['P','R','N','D','2','1'];
export const CRUISE_MIN = 30, CRUISE_STEP = 5;
// Shared by the auxiliary HUD and the in-car speedometer (physics uses km/h).
export const speedReading = speed => Math.round(Math.abs(speed));
export function cruiseReadout(s, guide=null) {
  const target=speedReading(s.targetSpeed);
  if(!s.cruise)return `Cruise off · target ${target} km/h`;
  const limit=guide ? (guide.active&&Number.isFinite(guide.speedLimit)?guide.speedLimit:Infinity) : (Number.isFinite(s.cruiseSpeedLimit)?s.cruiseSpeedLimit:Infinity);
  const pace=s.tempoCruise?'Tempo cruise':'Cruise';
  return `${pace} target ${target} km/h · ${limit<s.targetSpeed-.5?`route limit ${speedReading(limit)} km/h`:Math.abs(s.speed-s.targetSpeed)>.5?s.speed<s.targetSpeed?'accelerating':'slowing':'holding'}`;
}
export const TANK_LITERS = 72, ODOMETER_START_MILES = 23239;
// Procedural stations (see audio.js). Weak ones are only audible with DX (distant) reception.
export const STATIONS = {
  FM: [{f:88.3,name:'KNOX JAZZ',kind:'pad',power:1},{f:90.1,name:'LAST FERRY',kind:'ferry',power:.88},{f:94.7,name:'EAST PORT FM',kind:'synth',power:.9},{f:101.9,name:'CITY NEWS',kind:'voice',power:.7},{f:106.5,name:'NIGHT DX',kind:'arp',power:.32}],
  AM: [{f:760,name:'TALK 76',kind:'voice',power:.8},{f:1340,name:'DX OLDIES',kind:'pad',power:.3}],
};
const BAND = { FM:{min:87.9,max:107.9,step:.2,width:.16}, AM:{min:530,max:1710,step:10,width:14} };
export function createState() {
  return { ignition:false, lights:1, wipers:0, cruise:false, speed:0, targetSpeed:55, steer:0, lane:0, travel:0, rpm:0, hazards:false, rain:true, rainAmount:1, tape:false, volume:.45, fan:0, mapLight:false, window:false, windowDriver:false, muted:false, trip:0, tripB:0, tripMode:'A', odometer:ODOMETER_START_MILES*1609.344, dimmer:1, hornAt:-10, parked:true, gear:'P', x:0, z:0, heading:0, bumped:false,
    // Climate: Fahrenheit like the factory panel. fog is interior windshield condensation 0..1.
    climateAuto:false, recirc:false, defrost:false, setTemp:75, ambient:57, cabinTemp:60, fog:.15, ventL:true, ventC:true, ventR:true,
    // Engine and fuel. coolant is warm-up fraction; mpg is the instantaneous economy readout.
    coolant:0, fuel:.74*TANK_LITERS, tripFuel:0, mpg:0, avgMpg:22, oil:0, volts:12.4, lateralG:0, throttle:0,
    // gear is the physical selector. autoGear is the engaged ratio and shiftPulse is signed (+ up).
    autoGear:0, shiftPulse:0, engineLoad:0,
    // Audio head unit. tapeEvents counts transport presses so the audio module applies each once.
    source:'tape', band:'FM', FM:94.7, AM:760, dx:false, dolby:true, metal:false, defeat:false, bass:0, treble:0, balance:0, fader:0, repeat:true, tapeIndex:0, tapeEvents:0, tapeEvent:null, bodysonic:false, bodyLevel:.5,
    // Independently fitted factory, Alpine or Winamp head units. Alpine DISP selects
    // its clock; Winamp has a playlist and absolute transport/slider actions.
    deck:'stock', deckView:0, deckClock:false, deckAngle:false, deckPlaylist:false, preset:0, presets:{FM:[88.3,94.7,101.9,106.5,90.1,99.5],AM:[760,1340,530,900,1100,1600]},
    // Body: doors (L = driver), central locks, belts, visors, removable T-tops (true = fitted).
    doorL:false, doorR:false, locked:false, beltL:false, beltR:false, visorL:false, visorR:false, ttopL:true, ttopR:true, glovebox:false, mirrorDim:false,
    clockMode:0, clock24:false, driveTime:0,
    // Vibe controls are coordinated by vibeDrive; pedals can disarm tempo cruise.
    beatVisuals:false, tempoCruise:false, neonCabin:true };
}
const toggles = ['hazards','rain','mapLight','window','windowDriver','muted','recirc','dx','dolby','metal','defeat','repeat','bodysonic','locked','beltL','beltR','visorL','visorR','ttopL','ttopR','glovebox','mirrorDim','ventL','ventC','ventR'];
export function reception(s) {
  const band = BAND[s.band], f = s[s.band];
  let best = null, strength = 0;
  for (const st of STATIONS[s.band]) {
    const power = st.power * (s.dx ? 1.6 : 1) * (s.dx || st.power >= .5 ? 1 : .25);
    const water=st.kind==='ferry'?.14*(s.nightMix?.bay||0)-.47*(s.nightMix?.tunnel||0):0;
    const v = Math.min(1, power+water) * Math.exp(-(((f - st.f) / band.width) ** 2));
    if (v > strength) { strength = v; best = st; }
  }
  return { station: strength > .05 ? best : null, strength, frequency: f };
}
// Alpine preset keys. On the radio: recall memory n. On the disc (the loaded tape), the keys
// follow their printed functions: 1 folder down (back to start), 2 folder up (next disc),
// 3 file search (forward 15 s), 4 repeat, 5 M.I.X. (back 15 s), 6 scan (seek on radio).
function preset(s, n) {
  if (s.source === 'radio') { s[s.band] = s.presets[s.band][n - 1]; s.preset = n; return; }
  s.preset = 0;
  if (n === 1) { s.tapeEvents++; s.tapeEvent = 'tapeAps'; }
  else if (n === 2) { s.tapeIndex = 1 - s.tapeIndex; s.tapeEvents++; s.tapeEvent = 'tapeEject'; }
  else if (n === 3 || n === 5) { s.tapeEvents++; s.tapeEvent = n === 3 ? 'tapeFF' : 'tapeRew'; }
  else if (n === 4) s.repeat = !s.repeat;
  else { s.source = 'radio'; seek(s); }
}
function seek(s, direction = 1) {
  const band = BAND[s.band], list = STATIONS[s.band].filter(st => st.power * (s.dx ? 1.6 : 1) >= .45);
  if (!list.length) return;
  const f = s[s.band], sorted = [...list].sort((a,b) => (a.f - b.f) * direction);
  const next = sorted.find(st => (st.f - f) * direction > band.step / 2) || sorted[0];
  s[s.band] = next.f;
}
// Returns a message when an interlock refuses the action.
export function action(s, id) {
  const stopped = Math.abs(s.speed) < 2;
  const slider=id.match(/^winamp(Volume|Balance|Seek)(\d+)$/);
  if(slider){
    const value=Number(slider[2]);
    if(slider[1]==='Volume')s.volume=clamp(value/10,0,1);
    else if(slider[1]==='Balance')s.balance=clamp(value-5,-5,5);
    else{s.source='tape';s.tapeSeekPosition=clamp(value/20,0,1);s.tapeEvents++;s.tapeEvent='tapeSeek';}
    return;
  }
  switch(id) {
    case 'ignition': s.ignition=!s.ignition; if(!s.ignition){s.cruise=false;s.parked=true;s.gear='P';} break;
    case 'lights': s.lights=(s.lights+1)%3; break;
    case 'wipers': s.wipers=(s.wipers+1)%3; break;
    case 'cruise': if(!s.ignition)return 'Turn the ignition on first'; s.cruise=!s.cruise; if(s.cruise&&!['D','2','1'].includes(s.gear))s.gear='D'; s.parked=s.gear==='P'; break;
    case 'cruiseSet': if(!s.ignition)return 'Turn the ignition on first'; if(s.speed<30)return 'Cruise sets above 30 km/h'; s.targetSpeed=Math.round(s.speed); s.cruise=true; break;
    case 'cruiseUp': case 'cruiseDown':
      s.targetSpeed=clamp(Math.round(s.targetSpeed)+(id==='cruiseUp'?CRUISE_STEP:-CRUISE_STEP),CRUISE_MIN,GEAR_TOP.D);break;
    case 'cruiseCancel': s.cruise=false; break;
    case 'park': s.cruise=false;s.parked=true;s.gear='P';s.speed=0;break;
    case 'gearR': if(s.speed>2)return 'Stop before selecting R'; s.gear='R';s.parked=false;s.cruise=false;break;
    case 'gearN': s.gear='N';s.parked=false;s.cruise=false;break;
    case 'gearD': case 'gear2': case 'gear1': if(s.speed<-2)return 'Stop before selecting a forward gear'; s.gear=id.slice(4);s.parked=false;if(s.gear!=='D')s.cruise=false;break;
    case 'tape': if(s.source!=='tape'){s.source='tape';s.tape=true;}else s.tape=!s.tape; break;
    case 'winampPlay': s.source='tape';s.tape=true;if(s.tapeEvent==='tapeStop')s.tapeEvent=null;break;
    case 'winampPause': s.source='tape';s.tape=false;if(s.tapeEvent==='tapeStop')s.tapeEvent=null;break;
    case 'winampStop': s.source='tape';s.tape=false;s.tapeEvents++;s.tapeEvent='tapeStop';break;
    case 'winampPlaylist': s.deckPlaylist=!s.deckPlaylist;break;
    case 'winampTrack0': case 'winampTrack1': s.source='tape';s.tapeIndex=Number(id.slice(-1));s.tape=true;s.tapeEvents++;s.tapeEvent='tapeEject';break;
    case 'band': if(s.source==='radio')s.band=s.band==='FM'?'AM':'FM'; s.source='radio'; s.preset=0; break;
    case 'ferryRadio': s.source='radio';s.band='FM';s.tape=false;preset(s,5);break;
    case 'seek': s.source='radio'; seek(s); s.preset=0; break;
    case 'tuneUp': case 'tuneDown': {s.source='radio';s.preset=0;const b=BAND[s.band],d=id==='tuneUp'?1:-1;let f=Math.round((s[s.band]+d*b.step)*10)/10;if(f>b.max)f=b.min;if(f<b.min)f=b.max;s[s.band]=f;break;}
    case 'tapeFF': case 'tapeRew': case 'tapeAps': s.source='tape';s.tapeEvents++;s.tapeEvent=id;break;
    case 'tapeStop': s.source='tape';s.tapeEvents++;if(s.tape){s.tape=false;s.tapeEvent='tapeStop';}else{s.tapeIndex=1-s.tapeIndex;s.tapeEvent='tapeEject';}break;
    case 'swapTape': s.tapeIndex=1-s.tapeIndex;s.tapeEvents++;s.tapeEvent='tapeEject';break;
    // Alpine CDA-7894 keys.
    case 'deckSource': if(s.source==='radio'){s.source='tape';s.tape=true;}else s.source='radio'; s.preset=0; break;
    case 'trackUp': case 'trackDown': {const up=id==='trackUp';s.preset=0;if(s.source==='radio')seek(s,up?1:-1);else{s.tapeEvents++;s.tapeEvent=up?'tapeFF':'tapeRew';}break;}
    case 'preset1': case 'preset2': case 'preset3': case 'preset4': case 'preset5': case 'preset6': preset(s,Number(id.slice(6))); break;
    case 'deckView': s.deckClock=!s.deckClock;s.deckView=Number(s.deckClock);break;
    case 'deckClock': s.deckClock=!s.deckClock; break;
    case 'deckAngle': s.deckAngle=!s.deckAngle; break;
    case 'bassStep': s.bass=s.bass>=4?-2:s.bass<0?0:s.bass+2; break;
    case 'fadeStep': s.fader=s.fader<0?0:s.fader===0?3:-3; break;
    case 'volDown':s.volume=clamp(s.volume-.1,0,1);break;
    case 'volUp':s.volume=clamp(s.volume+.1,0,1);break;
    case 'bassUp':case 'bassDown':s.bass=clamp(s.bass+(id.endsWith('Up')?1:-1),-5,5);break;
    case 'trebleUp':case 'trebleDown':s.treble=clamp(s.treble+(id.endsWith('Up')?1:-1),-5,5);break;
    case 'balL':case 'balR':s.balance=clamp(s.balance+(id==='balR'?1:-1),-5,5);break;
    case 'fadeF':case 'fadeR':s.fader=clamp(s.fader+(id==='fadeR'?1:-1),-5,5);break;
    case 'bodyUp':case 'bodyDown':s.bodyLevel=clamp(Math.round((s.bodyLevel+(id==='bodyUp'?.25:-.25))*4)/4,0,1);break;
    case 'fan':s.fan=(s.fan+1)%4;s.climateAuto=false;break;
    case 'fanOff':s.fan=0;s.climateAuto=false;s.defrost=false;break;
    case 'fanLo':s.fan=1;s.climateAuto=false;break;
    case 'fanHi':s.fan=3;s.climateAuto=false;break;
    case 'climateAuto':s.climateAuto=!s.climateAuto;break;
    case 'defrost':s.defrost=!s.defrost;if(s.defrost){s.recirc=false;s.fan=Math.max(s.fan,2);}break;
    case 'tempUp':case 'tempDown':s.setTemp=clamp(s.setTemp+(id==='tempUp'?1:-1),65,85);break;
    case 'clockMode':s.clockMode=(s.clockMode+1)%2;break;
    case 'clockReset':if(s.clockMode===0)s.clock24=!s.clock24;else s.driveTime=0;break;
    case 'tripMode':s.tripMode=s.tripMode==='A'?'B':'A';break;
    case 'trip':if(s.tripMode==='A'){s.trip=0;s.tripFuel=0;}else s.tripB=0;break;
    case 'dimmer':s.dimmer=s.dimmer>.65?.4:1;break;
    case 'doorL':case 'doorR':
      if(!s[id]&&s.locked)return 'Doors are locked';
      if(!s[id]&&Math.abs(s.speed)>8)return 'Slow down before opening a door';
      s[id]=!s[id];break;
    default: if(toggles.includes(id))s[id]=!s[id];
  }
}
const decay=(v,amount)=>Math.sign(v)*Math.max(0,Math.abs(v)-amount);
// world (optional): {footprintFree(x,z,heading)} — the drivable-area map.
// input.steer is the target; input.directSteer (a hand on the wheel) sets it without smoothing.
export function tick(s, dt, input={}, world=null) {
  dt=clamp(dt,0,.05);
  // `parked` stays the public flag for P (tests and older callers set it directly).
  if(s.parked)s.gear='P';else if(s.gear==='P')s.gear='D';
  const previousSpeed=s.speed,throttle=input.throttle||0,stopped=Math.abs(s.speed)<.5;s.throttle=throttle;
  if(s.ignition&&throttle){
    // Arrow/stick semantics: forward from P (or a stopped R) selects D, holding back from a stop
    // selects R. A deliberately chosen N only revs the engine.
    if(throttle>0&&(s.gear==='P'||(s.gear==='R'&&stopped)))s.gear='D';
    else if(throttle<0&&stopped&&s.gear!=='R'&&s.gear!=='N')s.gear='R';
    s.cruise=false;
  }
  s.parked=s.gear==='P';
  s.cruiseSpeedLimit=s.cruise&&s.gear==='D'&&Number.isFinite(input.cruiseSpeedLimit)?Math.max(0,input.cruiseSpeedLimit):null;
  const top=GEAR_TOP[s.gear]||0;
  if(!s.ignition||s.gear==='P')s.speed=decay(s.speed,35*dt);
  else if(s.gear==='N')s.speed=decay(s.speed,1.5*dt);
  else if(throttle){
    if(s.gear==='R')s.speed=throttle<0?Math.max(-MAX_REVERSE,s.speed+throttle*22*dt):Math.min(0,s.speed+throttle*35*dt);
    else if(throttle<0)s.speed=Math.max(0,s.speed+throttle*35*dt);
    else s.speed=Math.min(Math.max(top,s.speed),s.speed+throttle*22*dt);
  }
  else if(s.cruise&&s.gear==='D'){
    // The alley guide may slow for a bend without replacing the driver's (or tape's) target.
    const limit=Number.isFinite(input.cruiseSpeedLimit)?Math.max(0,input.cruiseSpeedLimit):Infinity;
    const target=Math.min(s.targetSpeed,limit);
    s.speed=s.speed>limit?Math.max(target,s.speed-25*dt):s.speed+(target-s.speed)*(1-Math.exp(-dt*.8));
  }
  else s.speed=decay(s.speed,(s.gear==='1'?5:s.gear==='2'?3:1.5)*dt);
  if(top&&s.speed>top)s.speed=Math.max(top,s.speed-12*dt);
  const targetSteer=input.steer||0;
  if(input.directSteer)s.steer=clamp(targetSteer,-1,1);else s.steer+=(targetSteer-s.steer)*(1-Math.exp(-dt*6));
  s.lane=clamp(s.lane+s.steer*s.speed*.004*dt,-.8,.8);
  // Kinematic bicycle model, speed-sensitive steering, yaw rate capped for seated VR comfort.
  const v=s.speed/3.6,angle=s.steer*MAX_STEER_ANGLE/(1+Math.abs(v)/10);
  const yawRate=clamp(v/WHEELBASE*Math.tan(angle),-MAX_YAW_RATE,MAX_YAW_RATE);
  s.lateralG+=(clamp(v*yawRate/9.81,-.6,.6)-s.lateralG)*(1-Math.exp(-dt*4));
  const heading=s.heading-yawRate*dt,x=s.x-Math.sin(heading)*v*dt,z=s.z-Math.cos(heading)*v*dt;
  let moved=Math.abs(v*dt);
  if(!world||world.footprintFree(x,z,heading)){s.x=x;s.z=z;s.heading=heading;s.bumped=false;}
  else{
    // Contact: keep only the velocity component along the wall (slide on one axis); head-on stops.
    if(!s.bumped)s.contacts=(s.contacts||0)+1;s.bumped=true;s.cruise=false;
    const dx=Math.abs(x-s.x),dz=Math.abs(z-s.z),full=Math.max(1e-9,moved);
    if(dx>1e-5&&dx>=dz*.25&&world.footprintFree(x,s.z,s.heading)){s.x=x;moved=dx;s.speed*=dx/full;}
    else if(dz>1e-5&&dz>=dx*.25&&world.footprintFree(s.x,z,s.heading)){s.z=z;moved=dz;s.speed*=dz/full;}
    else{s.speed=0;moved=0;}
  }
  s.travel+=moved;s.trip+=moved;s.tripB+=moved;s.odometer+=moved;
  updateTransmission(s,dt,previousSpeed);
  engineTick(s,dt,moved);
  climateTick(s,dt);
  if(s.ignition)s.driveTime+=dt;
}
// Four-speed automatic tuned to the drive's 95 km/h range. Ratios in rpm per
// km/h. This follows the kinematic car, leaving speed and route guidance alone.
const RPM_PER_KMH=[0,94,56,36.5,26];
const upshift=(gear,load)=>gear===1?16+22*load:gear===2?33+37*load:54+38*load;
const downshift=(gear,load)=>gear===2?10+17*load:gear===3?23+34*load:43+34*load;
function updateTransmission(s,dt,previousSpeed){
  if(!s.ignition||s.fuel<=0){
    s.autoGear=s.shiftPulse=s.engineLoad=s.rpm=0;
    return;
  }
  const speed=Math.abs(s.speed),reverse=s.gear==='R',neutral=s.gear==='N'||s.gear==='P';
  // Pedals remain raw for the cruise interlocks. In cruise, estimate effort
  // from actual acceleration, steady road drag and the last sampled road slope.
  let demand=clamp(reverse?-s.throttle:s.throttle,0,1);
  if(s.cruise&&s.gear==='D'){
    const acceleration=dt>0?(s.speed-previousSpeed)/dt:0;
    const grade=Number.isFinite(s.roadPitch)?s.roadPitch:0;
    demand=clamp(acceleration/35+Math.min(1,speed/10)*(.1+speed*.0018+grade*2.8),0,.85);
  }

  const previous=s.autoGear;
  let gear=previous;
  s.shiftPulse=decay(s.shiftPulse,dt/.46);
  if(neutral||reverse){
    gear=reverse?-1:0;
    s.shiftPulse=0;
  }else{
    const limit=s.gear==='D'?4:Number(s.gear);
    if(previous<1||speed<4){
      // Re-engaging D at speed selects a suitable gear without a burst of shifts.
      gear=1;
      while(gear<limit&&speed>upshift(gear,demand))gear++;
      s.shiftPulse=0;
    }else if(!s.shiftPulse){
      // Different thresholds and a minimum dwell keep the box from hunting
      // near a bend's cruise limit. Hold a higher gear until a downshift is safe.
      if(gear<limit&&speed>=upshift(gear,demand))gear++;
      else if(gear>1&&(gear>limit||speed<downshift(gear,demand))&&speed*RPM_PER_KMH[gear-1]<6000)gear--;
      if(gear!==previous)s.shiftPulse=Math.sign(gear-previous);
    }
  }
  s.autoGear=gear;
  const load=demand*(1-.68*s.shiftPulse*s.shiftPulse);
  s.engineLoad+=(load-s.engineLoad)*(1-Math.exp(-dt/.065));
  // Converter slip lets the motor rev on launch. At speed the engaged ratio
  // dominates and the tach and audio follow the same eased rev drop or blip.
  const coupled=speed*(reverse?86:RPM_PER_KMH[gear]);
  const target=neutral?780+demand*2600:Math.hypot(coupled,780+demand*(gear<3?1050:440));
  s.rpm=Math.max(780,s.rpm);
  s.rpm+=(Math.min(target,6500)-s.rpm)*(1-Math.exp(-dt/.105));
}
function engineTick(s,dt,moved){
  const running=s.ignition&&s.fuel>0;
  s.coolant=running?Math.min(1,s.coolant+dt*(.011+s.rpm/7000*.02)*(1-s.coolant*.98)):Math.max(0,s.coolant-dt*.002);
  s.oil=running?clamp(.22+.6*(s.rpm-700)/3600,0,.9):0;
  const load=(s.lights?.2:0)+(s.lights===2?.1:0)+s.fan*.08+(s.defrost?.25:0)+(s.wipers?.15:0);
  s.volts=s.ignition?(s.rpm>1000?14.2:13.7)-load:12.4-(s.lights?.15:0);
  // Fuel flow in liters/hour includes the load carried by cruise and reverse.
  const lph=running?.9+s.rpm/1000*.55+s.engineLoad*7+Math.abs(s.speed)*.013:0,used=lph*dt/3600;
  s.fuel=Math.max(0,s.fuel-used);s.tripFuel+=used;
  const mph=Math.abs(s.speed)*.6214,gph=lph*.2642;
  s.mpg+=((gph>0&&mph>1?Math.min(99,mph/gph):0)-s.mpg)*(1-Math.exp(-dt*2));
  if(s.tripFuel>.05)s.avgMpg=clamp((s.trip/1609.344)/(s.tripFuel*.2642),5,60);
  if(moved>0&&s.fuel<=0){s.cruise=false;}
}
function climateTick(s,dt){
  const vents=(s.ventL+s.ventC+s.ventR)/3,air=s.ignition?s.fan/3:0,fresh=s.recirc?.3:1;
  const roofOpen=(s.ttopL?0:1)+(s.ttopR?0:1),windows=(s.window?1:0)+(s.windowDriver?1:0)+(s.doorL?1:0)+(s.doorR?1:0);
  if(s.climateAuto&&s.ignition){
    const want=Math.abs(s.setTemp-s.cabinTemp)>6?3:Math.abs(s.setTemp-s.cabinTemp)>2?2:1;
    s.fan=Math.max(want,s.fog>.3?2:0);if(s.fog>.35){s.defrost=true;s.recirc=false;}else if(s.fog<.08&&s.defrost)s.defrost=false;
  }
  // Cabin temperature follows the set point with airflow, otherwise drifts to outside air.
  const heat=s.ignition?air*Math.max(vents,s.defrost?1:0)*.06*(.4+.6*s.coolant):0;
  s.cabinTemp+=((s.setTemp-s.cabinTemp)*heat+(s.ambient-s.cabinTemp)*(.002+windows*.01+roofOpen*.01))*dt;
  // Interior condensation: rain and recirculation add humidity; fresh airflow, defrost,
  // open glass and warm cabin air remove it. Wipers clear the outside only.
  const rain=s.rain?clamp(Number.isFinite(s.rainAmount)?s.rainAmount:1,0,1):0;
  const humid=(.25+.75*rain)*(s.recirc?1.8:1)*(air<.01?1.5:1);
  const gain=.010*humid*(1+roofOpen*.3),
    clear=air*vents*.022*fresh+(s.defrost&&s.ignition?.08*(.35+.65*s.coolant)*Math.max(air,.34):0)+windows*.012+roofOpen*.008+Math.max(0,s.cabinTemp-s.ambient)*.0004*air;
  s.fog=clamp(s.fog+(gain*(1-s.fog)-clear*s.fog)*dt,0,1);
}
