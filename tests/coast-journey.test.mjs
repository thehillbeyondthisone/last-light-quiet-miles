import test from 'node:test';
import assert from 'node:assert/strict';
import {createCoastJourney} from '../src/z31/coastJourney.js';
import {createJourneyLayout,createJourneyMap} from '../src/z31/journeyLayout.js';

const layout=createJourneyLayout();
const stateAt=(point,extra={})=>({x:point.x,z:point.z,roadHeight:point.y??0,roadSegment:point.segmentId,
  ignition:true,speed:54,parked:false,gear:'D',volume:.4,tape:true,...extra});
function memoryStorage(initial=null){
  let value=initial,writes=0;
  return {getItem:()=>value,setItem(_key,next){value=next;writes++;},get value(){return value;},get writes(){return writes;}};
}
function drive(controller,id='highway',events=[]){
  const route=layout.routes[id];
  controller.update(stateAt(route.samples[0]),.2,{guide:{route:id}});
  for(const point of route.samples.slice(1))events.push(...controller.update(stateAt(point),.2,{guide:{route:id},audio:{playing:true,audible:true,title:'Tape'}}));
  return events;
}

for(const id of ['highway','city'])test(`physical ${id} lap records one trip and keeps the driver controls unchanged`,()=>{
  const storage=memoryStorage(),controller=createCoastJourney({layout,storage,now:()=>1000});
  const events=drive(controller,id),book=controller.roadbook();
  assert.equal(book.lapCount,1);assert.equal(book.lastTrip.routeId,id);
  assert.equal(book.chapter,'home');assert.equal(book.progress.fraction,1);
  assert.ok(Math.abs(book.lastTrip.distanceMeters-layout.routes[id].length)<5);
  assert.equal(events.filter(event=>event.type==='lap').length,1);
  assert.equal(events.some(event=>event.type==='chapter'&&event.id==='tunnel'),id==='highway');
  const state=stateAt(layout.routes[id].samples[1]);const before=structuredClone(state);
  controller.update(state,.2);assert.deepEqual(state,before,'the journey observes controls and never writes them');
  const restored=createCoastJourney({layout,storage});
  assert.equal(restored.roadbook().lapCount,1);assert.equal(restored.diagnostics().trackingLap,false);
  assert.equal(restored.roadbook().lastTrip.id,book.lastTrip.id);
});

test('a media seek, guide lap count, mid-route entry or position jump cannot complete a trip',()=>{
  const controller=createCoastJourney({layout,storage:null});
  const first=layout.routes.highway.samples[0],far=layout.routes.highway.samples.at(-15);
  controller.update(stateAt(first),.1,{guide:{route:'highway',laps:99},audio:{playing:true,audible:true,time:237}});
  for(let i=0;i<100;i++)controller.update(stateAt(first,{speed:0}),.1,{guide:{route:'highway',laps:100},audio:{playing:true,audible:true,time:i*1000}});
  assert.equal(controller.roadbook().lapCount,0);assert.equal(controller.roadbook().progress.meters,0);
  controller.update(stateAt(far),.1);controller.update(stateAt(first),.1);
  assert.equal(controller.roadbook().lapCount,0);
  const middle=layout.routes.city.samples.slice(200);
  controller.update(stateAt(middle[0]),.2);
  for(const point of middle.slice(1))controller.update(stateAt(point),.2);
  assert.equal(controller.roadbook().lapCount,0,'only departing near the physical start can begin a lap');
});

test('a fresh settled spawn favors departure over the adjacent return seam without changing its surface hint',()=>{
  const map=createJourneyMap(layout),controller=createCoastJourney({layout,storage:null});
  const state=stateAt({x:0,z:0,y:0},{roadSegment:'return',ignition:false,speed:0,parked:true,gear:'P'});
  const surface=map.sample(state.x,state.z,{y:0,segmentId:'return'});
  assert.equal(surface.segmentId,'return','exercise the real nearest-road ambiguity at the runtime spawn');
  const before=structuredClone(surface);
  for(let i=0;i<30;i++)controller.update(state,.1,{surface});
  const book=controller.roadbook();
  assert.equal(book.chapter,'departure');assert.equal(book.title,'Leaving East Port');
  assert.equal(book.progress.meters,0);assert.equal(book.lapCount,0);
  assert.equal(book.nextLandmark.id,'fork');assert.deepEqual(surface,before);assert.equal(state.roadSegment,'return');
  for(const z of [-.1,-.4,-.8,-1.2])controller.update({...state,z,speed:4,parked:false,gear:'D',ignition:true},.1);
  assert.equal(controller.roadbook().chapter,'departure');
  assert.ok(controller.roadbook().progress.meters>0);assert.equal(controller.diagnostics().trackingLap,true);
});

test('a shared-merge surface tie keeps the local drive in its harbor chapter',()=>{
  const controller=createCoastJourney({layout,storage:null}),route=layout.routes.city;
  controller.update(stateAt(route.samples[0]),.2,{guide:{route:'city'}});
  for(const point of route.samples.slice(1).filter(point=>point.distance<route.mergeDistance))controller.update(stateAt(point),.2,{guide:{route:'city'}});
  const merge=layout.segments.find(segment=>segment.id==='local').samples.at(-1);
  const highway=layout.segments.find(segment=>segment.id==='highway');
  controller.update(stateAt(merge),.2,{guide:{route:'city'},surface:{...highway.samples.at(-1),lateralDistance:0}});
  assert.equal(controller.roadbook().routeId,'city');assert.equal(controller.roadbook().chapter,'harbor');
});

test('parked time in any clear part of the overlook remembers optional listening with the engine off',()=>{
  const storage=memoryStorage(),controller=createCoastJourney({layout,storage,now:()=>5000});
  // Bay 03 is one welcoming parking spot, not a mandatory trigger pixel.
  const state=stateAt({x:680,z:-15,y:0},{speed:0,parked:true,gear:'P',ignition:false,window:true});
  let events=[];
  for(let i=0;i<36;i++)events.push(...controller.update(state,.1,{audio:{playing:true,audible:true,title:'After hours'}}));
  const book=controller.roadbook();
  assert.equal(book.chapter,'overlook');assert.equal(book.stop.available,true);
  assert.equal(book.stop.engineOff,true);assert.equal(book.stop.windowsOpen,true);assert.equal(book.stop.listening,true);
  assert.ok(book.stop.listeningSeconds>=3);assert.equal(book.visitedStops[0].visits,1);
  assert.equal(events.filter(event=>event.type==='stop').length,1);assert.equal(events.filter(event=>event.type==='listening').length,1);
  assert.ok(storage.writes<8,'save milestones, rather than writing storage every frame');
  controller.update({...state,x:600},.1,{audio:{playing:true,audible:true}});
  assert.equal(controller.roadbook().stop.available,false);
  const restored=createCoastJourney({layout,storage});
  assert.equal(restored.roadbook().visitedStops[0].title,'After hours');
  assert.ok(restored.roadbook().visitedStops[0].listeningSeconds>=3);
  assert.equal(restored.roadbook().lapCount,0,'a rest stop is meaningful without completing a circuit');
});

test('passing through the apron, muted audio and a parked car outside the bay do not invent a listening stop',()=>{
  const controller=createCoastJourney({layout,storage:null}),point={x:680,z:10,y:0};
  const audible={audio:{playing:true,audible:true,title:'Tape'}};
  for(let i=0;i<40;i++)controller.update(stateAt(point),.1,audible);
  assert.equal(controller.roadbook().stop.available,false);assert.deepEqual(controller.roadbook().visitedStops,[]);
  for(let i=0;i<40;i++)controller.update(stateAt(point,{parked:true,gear:'P',speed:0,muted:true}),.1,audible);
  assert.equal(controller.roadbook().stop.listening,false);assert.equal(controller.roadbook().stop.listeningSeconds,0);
  for(let i=0;i<40;i++)controller.update(stateAt({x:bayOutside(),z:10},{parked:true,gear:'P',speed:0}),.1,audible);
  assert.equal(controller.roadbook().stop.available,false);assert.equal(controller.roadbook().visitedStops[0].visits,1);
  function bayOutside(){const bay=layout.parkingBays[0];return bay.x+bay.width/2+10;}
});

test('a long parked listening session checkpoints useful memory without writing every frame',()=>{
  const storage=memoryStorage(),controller=createCoastJourney({layout,storage});
  const state=stateAt({x:680,z:-15,y:0},{speed:0,parked:true,gear:'P',ignition:false});
  for(let i=0;i<2400;i++)controller.update(state,.25,{audio:{playing:true,audible:true,title:i<1200?'Side A':'Side B'}});
  const restored=createCoastJourney({layout,storage}).roadbook(),stop=restored.visitedStops[0];
  assert.equal(stop.visits,1);assert.equal(stop.title,'Side B');
  assert.ok(stop.listeningSeconds>=585&&stop.listeningSeconds<=600,'refresh loses at most one checkpoint interval');
  assert.ok(storage.writes>30&&storage.writes<=43,'ten minutes of playback needs about four small writes per minute');
  const writes=storage.writes;
  for(let i=0;i<300;i++)controller.update({...state,muted:true},.25,{audio:{playing:true,audible:false,title:'Side B'}});
  const settledWrites=storage.writes;
  for(let i=0;i<300;i++)controller.update({...state,muted:true},.25,{audio:{playing:true,audible:false,title:'Side B'}});
  assert.ok(settledWrites<=writes+1);assert.equal(storage.writes,settledWrites,'unchanged silent memory is not repeatedly saved');
});

test('wayfinding distances and chapters follow changed layout samples rather than fixed world coordinates',()=>{
  const altered=structuredClone(layout);
  for(const segment of altered.segments)for(const point of segment.samples){point.x+=100;point.z-=50;}
  for(const route of Object.values(altered.routes))for(const point of route.samples){point.x+=100;point.z-=50;}
  altered.parkingBays.forEach(bay=>{bay.x+=100;bay.z-=50;});
  const controller=createCoastJourney({layout:altered,storage:null}),point=altered.segments.find(segment=>segment.id==='highway').samples.find(point=>point.covered);
  controller.update(stateAt(point),.1);
  const book=controller.roadbook();assert.equal(book.chapter,'tunnel');
  assert.equal(book.progress.meters,Math.round(altered.segments.find(segment=>segment.id==='approach').length+point.distance));
  assert.equal(book.nextLandmark.id,'water');
});

test('malformed/unavailable saves are harmless and returned memories cannot mutate persistence',()=>{
  for(const raw of ['{broken','null','[]','{"version":77}','{"version":1,"trips":[null,4,{}],"stops":{"overlook":false}}']){
    const controller=createCoastJourney({layout,storage:memoryStorage(raw)});
    assert.equal(controller.roadbook().lapCount,0);assert.equal(controller.roadbook().lastTrip,null);
  }
  const storage={getItem(){throw new Error('denied');},setItem(){throw new Error('full');}};
  const controller=createCoastJourney({layout,storage});drive(controller,'city');
  assert.equal(controller.roadbook().lapCount,1);assert.equal(controller.diagnostics().storageAvailable,false);
  const snapshot=controller.roadbook();snapshot.lastTrip.stops.push('overlook');
  assert.deepEqual(controller.roadbook().lastTrip.stops,[]);
});
