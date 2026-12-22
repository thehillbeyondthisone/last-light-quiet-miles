import {createJourneyLayout,createJourneyMap} from './journeyLayout.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const round=value=>Math.round(value*10)/10;
const routeId=value=>value==='city'||value==='local'?'city':'highway';
const text=(value,length=80)=>typeof value==='string'?value.slice(0,length):'';
const MAX_TRIPS=8;

function safeStorage(){try{return globalThis.localStorage;}catch{return null;}}
function freshMemory(){return {version:1,lapCount:0,trips:[],stops:{}};}
function restore(storage,key){
  const memory=freshMemory();
  try{
    const saved=JSON.parse(storage?.getItem(key)||'null');
    if(!saved||saved.version!==1)return memory;
    memory.lapCount=clamp(Math.floor(finite(saved.lapCount)),0,1e6);
    for(const trip of Array.isArray(saved.trips)?saved.trips.slice(-MAX_TRIPS):[]){
      if(!trip||typeof trip.id!=='string'||!['city','highway'].includes(trip.routeId)||!Number.isFinite(trip.completedAt))continue;
      memory.trips.push({id:text(trip.id),routeId:trip.routeId,startedAt:finite(trip.startedAt),completedAt:trip.completedAt,
        distanceMeters:clamp(finite(trip.distanceMeters),0,1e7),circuitMeters:clamp(finite(trip.circuitMeters),0,1e7),
        durationSeconds:clamp(finite(trip.durationSeconds),0,1e7),stops:Array.isArray(trip.stops)?trip.stops.filter(id=>id==='overlook').slice(0,1):[]});
    }
    const stop=saved.stops?.overlook;
    if(stop&&typeof stop==='object')memory.stops.overlook={visits:clamp(Math.floor(finite(stop.visits)),0,1e6),
      lastAt:finite(stop.lastAt),engineOff:stop.engineOff===true,windowsOpen:stop.windowsOpen===true,
      listeningSeconds:clamp(finite(stop.listeningSeconds),0,1e7),title:text(stop.title)};
  }catch{/* An unavailable or old save must never prevent a drive. */}
  return memory;
}

function nearestSample(samples,position){
  let best=null,cost=Infinity;
  for(const sample of samples){
    const next=(sample.x-position.x)**2+(sample.z-position.z)**2;
    if(next<cost){best=sample;cost=next;}
  }
  return best;
}

/** A roadbook and a small memory of actual drives. It observes the car; it never
 * changes ignition, transport, cruise, position or the player's chosen route.
 * Active laps are deliberately session-local. Only completed trips and rest
 * stops persist, so a reload cannot resume a half-driven lap at another place.
 */
export function createCoastJourney({layout=createJourneyLayout(),storage=safeStorage(),storageKey='z31.coast.journeys.v1',now=()=>Date.now(),onChange=null}={}){
  const map=createJourneyMap(layout),segments=Object.fromEntries(layout.segments.map(segment=>[segment.id,segment]));
  const bay=layout.parkingBays.find(bay=>bay.id==='overlook')??layout.parkingBays[0];
  const approach=segments.approach,back=segments.return;
  const tunnel=segments.highway.samples.find(sample=>sample.covered);
  const water=back.samples.find(sample=>sample.zone==='Coast road')??back.samples[Math.floor(back.samples.length/3)];
  const home=back.samples.find(sample=>sample.zone==='East Port')??back.samples.at(-1);
  const overlook=bay?nearestSample(back.samples,bay):null;
  const memory=restore(storage,storageKey),listeners=new Set(onChange?[onChange]:[]);
  let trip=null,last=null,visit=null,selected='highway',chapter='departure',progress=0,completedHold=false;
  let currentSurface=null,atOverlook=false,parked=false,engineOff=false,listening=false,windowsOpen=false;
  let revision=0,saveAvailable=true,spawnDeparture=null,spawnMovement=0;
  const stamp=()=>{try{return finite(now());}catch{return 0;}};
  const labels={city:'Local harbor circuit',highway:'Expressway + coast'};
  const titles={departure:'Leaving East Port',junction:'Choose the long way',harbor:'Working harbor',tunnel:'Amber passage',
    expressway:'Above the city',bay:'The water opens',overlook:'Stay a while',return:'The road home',home:'Back in East Port'};

  function save(){try{storage?.setItem(storageKey,JSON.stringify(memory));}catch{saveAvailable=false;}}
  function landmarks(id=selected){
    const route=layout.routes[id],offset=route.mergeDistance;
    return [{id:'fork',label:'Harbor junction',meters:approach.length},
      ...(id==='highway'&&tunnel?[{id:'tunnel',label:'Bay tunnel',meters:approach.length+tunnel.distance}]:[]),
      {id:'water',label:'Open water',meters:offset+water.distance},
      ...(overlook?[{id:'overlook',label:'Bay Rest',meters:offset+overlook.distance}]:[]),
      {id:'home',label:'East Port',meters:offset+home.distance},
      {id:'arrival',label:'Departure point',meters:route.length}];
  }
  function routeDistance(surface,id=selected){
    if(!surface)return progress;
    if(surface.segmentId==='approach')return surface.distance;
    if(surface.segmentId==='local'||surface.segmentId==='highway')return approach.length+surface.distance;
    if(surface.segmentId==='return')return layout.routes[id].mergeDistance+surface.distance;
    if(surface.segmentId===bay?.id&&overlook)return layout.routes[id].mergeDistance+overlook.distance;
    return progress;
  }
  function begin(){
    trip={routeId:selected,startedAt:stamp(),seconds:0,distance:0,branchEntered:false,branchFinished:false,returnEntered:false,
      returnFinished:false,passed:new Set(),stops:new Set()};
  }
  function rememberVisit(){
    if(!visit||visit.dwellSeconds<3)return false;
    if(!visit.remembered){
      const previous=memory.stops.overlook;
      memory.stops.overlook={visits:(previous?.visits||0)+1,lastAt:stamp(),engineOff:false,windowsOpen:false,listeningSeconds:0,title:''};
      visit.remembered=true;trip?.stops.add('overlook');
    }
    const saved=memory.stops.overlook;
    saved.engineOff=visit.engineOff;saved.windowsOpen=visit.windowsOpen;saved.listeningSeconds=round(visit.listeningSeconds);saved.title=visit.title;
    visit.savedAt=visit.dwellSeconds;save();return true;
  }
  function complete(events){
    memory.lapCount++;
    const completedAt=stamp(),token={id:`coast-${completedAt.toString(36)}-${memory.lapCount.toString(36)}`,routeId:trip.routeId,
      startedAt:trip.startedAt,completedAt,distanceMeters:Math.round(trip.distance),circuitMeters:Math.round(layout.routes[trip.routeId].length),
      durationSeconds:Math.round(trip.seconds),stops:[...trip.stops]};
    memory.trips.push(token);memory.trips.splice(0,Math.max(0,memory.trips.length-MAX_TRIPS));save();
    events.push({type:'lap',token:{...token,stops:[...token.stops]},message:'Back in East Port. This drive is in the roadbook.'});
    completedHold=true;begin();
  }
  function update(state,delta=0,context={}){
    const events=[],dt=clamp(finite(delta),0,.25);
    if(!Number.isFinite(state?.x)||!Number.isFinite(state?.z))return events;
    const guide=typeof context.guide?.diagnostics==='function'?context.guide.diagnostics():context.guide;
    const preferred=routeId(guide?.route??context.routeId??selected);
    const moved=last?Math.hypot(state.x-last.x,state.z-last.z):0;
    currentSurface=context.surface??map.sample(state.x,state.z,{y:finite(state.roadHeight),segmentId:state.roadSegment});
    const start=approach.samples[0],fromStart=Math.hypot(state.x-start.x,state.z-start.z),spawnRadius=Math.max(3,approach.width/2);
    if(spawnDeparture===null)spawnDeparture=fromStart<=spawnRadius&&Math.abs(finite(state.speed))<1;
    if(spawnDeparture){
      spawnMovement+=moved;
      if(spawnMovement>.5||fromStart>spawnRadius)spawnDeparture=false;
    }
    // The actual spawn is half a metre beside the route seam. The curved return
    // can be infinitesimally closer than the straight departure there. Keep a
    // freshly settled car at the beginning of its roadbook until it moves; this
    // is an observer-only choice and never changes the world's surface hint.
    const surface=spawnDeparture&&!completedHold?{...start,lateralDistance:fromStart}:currentSurface;
    if(!surface){
      atOverlook=false;parked=false;listening=false;trip=null;completedHold=false;
      if(visit){rememberVisit();visit=null;}
      last={x:state.x,z:state.z};return events;
    }
    const insideBay=!!bay&&Math.abs(state.x-bay.x)<=bay.width/2&&Math.abs(state.z-bay.z)<=bay.length/2&&Math.abs(finite(state.roadHeight)-bay.y)<2.5;
    const onRoad=insideBay||surface.lateralDistance<=surface.width/2+1;
    // A debug relocation, restored position or tab reset cannot manufacture a lap.
    const continuous=!last||moved<=Math.max(3,Math.abs(finite(state.speed))/3.6*dt*2+1);
    if(!continuous||!onRoad){trip=null;completedHold=false;}
    if(surface.segmentId==='local'||surface.segmentId==='highway'){
      const physicalRoute=routeId(surface.segmentId),physicalBranch=segments[surface.segmentId];
      // Both branches share their merge point. A nearest-road tie there is not
      // evidence that a car leaving the expressway took the harbor branch.
      const inBranch=surface.distance<physicalBranch.length-12;
      if(!trip?.branchEntered||trip.routeId===physicalRoute||inBranch){
        if(trip?.branchEntered&&trip.routeId!==physicalRoute&&inBranch)trip=null;
        selected=physicalRoute;
      }
    }
    else if(!trip?.branchEntered)selected=preferred;
    if(trip&&!trip.branchEntered)trip.routeId=selected;
    progress=routeDistance(surface,selected);
    if(completedHold&&surface.segmentId==='approach'&&surface.distance>20)completedHold=false;
    if(!trip&&surface.segmentId==='approach'&&surface.distance<30&&continuous&&onRoad&&moved>.01)begin();
    if(trip&&continuous&&onRoad){
      trip.seconds+=dt;trip.distance+=moved;
      const branch=segments[trip.routeId==='city'?'local':'highway'];
      if(surface.segmentId===branch.id){
        if(surface.distance<branch.length*.2)trip.branchEntered=true;
        if(trip.branchEntered&&surface.distance>branch.length*.8)trip.branchFinished=true;
      }
      if(surface.segmentId==='return'){
        if(trip.branchFinished&&surface.distance<back.length*.2)trip.returnEntered=true;
        if(trip.returnEntered&&surface.distance>back.length-30)trip.returnFinished=true;
      }
      for(const landmark of landmarks(trip.routeId))if(progress>=landmark.meters&&progress-landmark.meters<Math.max(5,moved*2))trip.passed.add(landmark.id);
      if(trip.returnFinished&&surface.segmentId==='approach'&&surface.distance<30&&trip.distance>layout.routes[trip.routeId].length*.85)complete(events);
    }
    atOverlook=insideBay;parked=insideBay&&Math.abs(finite(state.speed))<1&&(state.parked===true||state.gear==='P');
    engineOff=!state.ignition;windowsOpen=!!(state.window||state.windowDriver);
    // Actual playback comes from the audio bus, not the ignition-gated beat clock.
    const audio=context.audio??{};
    listening=parked&&audio.playing===true&&audio.audible===true&&!state.muted&&finite(state.volume,1)>0;
    if(parked){
      if(!visit)visit={dwellSeconds:0,listeningSeconds:0,engineOff:false,windowsOpen:false,title:'',remembered:false,listeningRemembered:false,savedAt:0};
      const wasRemembered=visit.remembered,wasOff=visit.engineOff,wasOpen=visit.windowsOpen;
      visit.dwellSeconds+=dt;visit.engineOff||=engineOff;visit.windowsOpen||=windowsOpen;
      if(listening){visit.listeningSeconds+=dt;visit.title=text(audio.title)||visit.title;}
      if(!wasRemembered&&visit.dwellSeconds>=3){rememberVisit();events.push({type:'stop',id:'overlook',message:'Bay Rest is marked in your roadbook.'});}
      if(!visit.listeningRemembered&&visit.listeningSeconds>=3){visit.listeningRemembered=true;rememberVisit();events.push({type:'listening',id:'overlook',message:'A little time by the water.'});}
      if(visit.remembered&&(wasOff!==visit.engineOff||wasOpen!==visit.windowsOpen))rememberVisit();
      // A long listening stop should survive an ordinary refresh. Checkpoint
      // changed music memory at most once per 15 s, rather than every frame.
      if(visit.remembered&&visit.dwellSeconds-visit.savedAt>=15){
        visit.savedAt=visit.dwellSeconds;
        const saved=memory.stops.overlook;
        if(saved.listeningSeconds!==round(visit.listeningSeconds)||saved.title!==visit.title)rememberVisit();
      }
    }else if(visit){rememberVisit();visit=null;}
    let nextChapter=completedHold?'home':surface.segmentId==='approach'?(surface.distance>approach.length*.7?'junction':'departure'):
      surface.segmentId==='local'||surface.segmentId==='highway'?(selected==='city'?'harbor':surface.covered?'tunnel':'expressway'):
      surface.segmentId==='return'?(surface.distance>=home.distance?'return':surface.distance>=water.distance?'bay':'harbor'):'departure';
    if(parked)nextChapter='overlook';
    if(chapter!==nextChapter){chapter=nextChapter;events.push({type:'chapter',id:chapter,title:titles[chapter]});}
    last={x:state.x,z:state.z};
    if(events.length){revision++;for(const listener of listeners)listener(events,roadbook());}
    return events;
  }
  function roadbook(){
    const points=landmarks(),total=layout.routes[selected].length,meters=completedHold?total:clamp(progress,0,total);
    const next=points.find(point=>point.meters>meters+5)??points.at(-1);
    return {version:1,revision,title:titles[chapter],chapter,routeId:selected,routeLabel:labels[selected],
      progress:{meters:Math.round(meters),totalMeters:Math.round(total),fraction:clamp(meters/total,0,1)},
      nextLandmark:{id:next.id,label:next.label,meters:Math.max(0,Math.round(next.meters-meters))},
      landmarks:points.map(point=>({id:point.id,label:point.label,meters:Math.round(point.meters),visited:trip?.passed.has(point.id)??false})),
      visitedStops:Object.entries(memory.stops).filter(([,stop])=>stop.visits>0).map(([id,stop])=>({id,label:'Bay Rest',...stop})),
      lapCount:memory.lapCount,lastTrip:memory.trips.length?{...memory.trips.at(-1),stops:[...memory.trips.at(-1).stops]}:null,
      stop:{id:'overlook',label:'Bay Rest',bayLabel:'Bay 03',atOverlook,available:parked,parked,engineOff,listening,windowsOpen,
        dwellSeconds:round(visit?.dwellSeconds||0),listeningSeconds:round(visit?.listeningSeconds||0),remembered:visit?.remembered??false}};
  }
  return {update,roadbook,subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    diagnostics:()=>({...roadbook(),trackingLap:!!trip,persistedTrips:memory.trips.length,storageAvailable:!!storage&&saveAvailable,physicalProgress:true,musicClockProgress:false})};
}
