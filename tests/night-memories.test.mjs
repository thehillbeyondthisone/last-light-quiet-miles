import test from 'node:test';
import assert from 'node:assert/strict';
import {createNightMemories} from '../src/z31/nightMemories.js';

const tape={playing:true,audible:true,title:'Night Demo',source:'tape',cassetteId:'night-demo',cassetteSource:'builtin'};
const parked={x:687.5,z:-6.65,roadHeight:0,roadZone:'Bay overlook',speed:0,gear:'P',parked:true,ignition:false,muted:false,volume:.5,rain:true,rainAmount:.6};
const journey={title:'Stay a while',stop:{atOverlook:true,available:true},lastTrip:null};
function disk(value=null){return{value,writes:0,getItem(){return this.value;},setItem(_key,next){this.value=next;this.writes++;}};}
function harness(storage=disk()){
  let now=Date.parse('2026-11-12T02:00:00Z');
  const memory=createNightMemories({storage,now:()=>now});
  function frames(seconds=3.25,options={}){
    const dt=options.dt??.25,events=[];
    for(let elapsed=0;elapsed<seconds-1e-8;elapsed+=dt){now+=dt*1000;events.push(...memory.update(options.state??parked,dt,{journey,audio:tape,scene:'journey',preset:'aurora',...options}));}
    return events;
  }
  return{memory,storage,frames,get now(){return now;},set now(value){now=value;}};
}

test('real parked playback makes factual receipt, place postcard and a cassette J-card',()=>{
  const a=harness(),events=a.frames(),snapshot=a.memory.snapshot();
  assert.equal(snapshot.receipts.length,1);assert.equal(snapshot.postcards.length,1);
  const receipt=snapshot.receipts[0],postcard=snapshot.postcards[0],card=a.memory.jcard('night-demo');
  assert.equal(receipt.place,'Bay Rest');assert.equal(receipt.song,tape.title);assert.equal(receipt.music.id,tape.cassetteId);
  assert.deepEqual(receipt.coords,{x:687.5,y:0,z:-6.65});assert.equal(receipt.weather.label,'Rain');assert.equal(receipt.preset,'aurora');
  assert.ok(receipt.durationSeconds>=3);assert.ok(Number.isFinite(Date.parse(receipt.date)));
  assert.equal(postcard.art.type,'schematic');assert.equal(postcard.art.coast,true);assert.equal(postcard.visitCount,1);
  assert.match(postcard.backText,/Night Demo/);assert.doesNotMatch(receipt.text,/paid|purchase|total|\$/i);
  assert.equal(card.source,'builtin');assert.equal(card.lastPlace,'Bay Rest');assert.equal(card.lastPreset,'aurora');
  assert.equal(card.favoriteStop,null);assert.equal(events.filter(event=>event.type==='receipt').length,1);
  const stored=JSON.parse(a.storage.value);assert.equal('blob' in stored,false);assert.equal(a.memory.diagnostics().audioBlobs,false);
});

test('traffic stops, muted/paused/inaudible music and unrecognized scenes do not manufacture keepsakes',()=>{
  for(const options of [
    {state:{...parked,gear:'D',parked:false}},
    {state:{...parked,speed:10}},
    {state:{...parked,muted:true}},
    {audio:{...tape,audible:false}},
    {audio:{...tape,playing:false}},
    {audio:{...tape,cassetteId:''}},
    {scene:'unknown'},
  ]){
    const a=harness();a.frames(8,options);assert.equal(a.memory.snapshot().totalRecords,0);
  }
  const a=harness();a.frames(2.5);assert.equal(a.memory.snapshot().totalRecords,0,'brief accidental parking is not a listening memory');
});

test('pause, seeks and reloads keep one receipt while different actual tapes share a genuine visit',()=>{
  const a=harness();a.frames();
  a.frames(1,{audio:{...tape,time:20000}});a.frames(1,{audio:{...tape,playing:false}});a.frames(1,{audio:{...tape,time:0}});
  a.memory.flush();
  const b=harness(a.storage);b.now=a.now;b.frames();
  assert.equal(b.memory.snapshot().receipts.length,1);assert.equal(b.memory.snapshot().postcards[0].visitCount,1);
  const other={...tape,cassetteId:'local-abc123',title:'My local tape',cassetteSource:'local'};
  b.frames(3.25,{audio:other,weather:{rain:false,label:'Clear',intensity:0},preset:'tunnel'});
  let snapshot=b.memory.snapshot();assert.equal(snapshot.receipts.length,2);assert.equal(snapshot.postcards.length,1);
  assert.equal(snapshot.postcards[0].song,'My local tape');assert.equal(snapshot.postcards[0].weather.label,'Clear');
  assert.equal(snapshot.wallet.find(card=>card.id==='local-abc123').source,'local');
  b.frames(3.25);snapshot=b.memory.snapshot();assert.equal(snapshot.receipts.length,2,'returning to the same tape does not duplicate its visit receipt');
  assert.equal(snapshot.postcards[0].visitCount,1);assert.equal(snapshot.postcards[0].song,'Night Demo');
  b.frames(1,{scene:'nsane'});assert.equal(b.memory.snapshot().receipts.length,2,'NSANE and Coast share the same physical place memory');
});

test('a later physical visit keeps its own date/weather/music and increments one place postcard',()=>{
  const a=harness();a.frames();const first=a.memory.snapshot().receipts[0];
  a.frames(.25,{state:{...parked,parked:false,gear:'D',speed:15}});
  a.now+=86400*1000;
  a.frames(3.25,{audio:{...tape,cassetteId:'local-def',title:'Another night',cassetteSource:'local'},weather:{label:'Clear',rain:false}});
  const snapshot=a.memory.snapshot(),second=snapshot.receipts[0];
  assert.equal(snapshot.receipts.length,2);assert.notEqual(second.id,first.id);assert.notEqual(second.date.slice(0,10),first.date.slice(0,10));
  assert.equal(first.song,'Night Demo');assert.equal(second.song,'Another night');assert.equal(second.weather.rain,false);
  assert.equal(snapshot.postcards.length,1);assert.equal(snapshot.postcards[0].visitCount,2);
  assert.equal(snapshot.postcards[0].date,first.date);assert.equal(snapshot.postcards[0].lastDate,second.date);
});

test('parking elsewhere uses actual scene/road place and radio station identity',()=>{
  for(const [scene,state,place] of [
    ['upstream',{...parked,x:0,z:-25},'Original Alley'],
    ['east-port',{...parked,x:.5,z:-80},'East Port'],
    ['yokohama',{...parked,x:-415,z:36,roadZone:'Minatomirai-Odori Boulevard'},'Minatomirai-Odori Boulevard'],
    ['journey',{...parked,x:650,z:180,roadZone:'Coast road'},'Coast road'],
  ]){
    const a=harness();a.frames(3.25,{scene,state,journey:{...journey,stop:{atOverlook:false}},audio:{playing:true,audible:true,source:'radio',title:'FM 94.7'}});
    const snapshot=a.memory.snapshot();assert.equal(snapshot.receipts[0].place,place);assert.equal(snapshot.receipts[0].music.source,'radio');
    assert.equal(snapshot.wallet.length,0,'a station is not invented as a cassette');
  }
});

test('completed trip records dedupe by genuine token; old trips do not invent historical arrival details',()=>{
  const a=harness();
  const token={id:'actual-trip-one',routeId:'highway',completedAt:a.now-100000,distanceMeters:4510,durationSeconds:312};
  a.frames(.25,{journey:{...journey,lastTrip:token}});
  let record=a.memory.snapshot().receipts[0];assert.equal(record.kind,'trip');assert.equal(record.distanceMeters,4510);
  assert.equal(record.date,new Date(token.completedAt).toISOString());assert.equal(record.song,'');assert.equal(record.coords,null);assert.equal(record.weather.label,'Not recorded');
  a.frames(1,{journey:{...journey,lastTrip:token}});assert.equal(a.memory.snapshot().receipts.length,1);
  a.frames(.25,{journey:{...journey,lastTrip:{...token,id:'actual-trip-two',routeId:'city',completedAt:a.now}}});
  record=a.memory.snapshot().receipts[0];assert.equal(record.song,'Night Demo');assert.equal(record.weather.label,'Rain');assert.equal(record.title,'Local harbor drive');
  a.memory.flush();const b=harness(a.storage);b.now=a.now;
  b.frames(.25,{journey:{...journey,lastTrip:{...token,id:'actual-trip-two'}}});assert.equal(b.memory.snapshot().receipts.length,2);
});

test('earlier Coast listening facts migrate once without inventing weather, coordinates or a cassette identity',()=>{
  const a=harness(),lastAt=a.now-86400000,oldStop={id:'overlook',label:'Bay Rest',visits:2,lastAt,title:'A tape from yesterday',listeningSeconds:87.5};
  const oldJourney={...journey,visitedStops:[oldStop]};
  a.frames(.25,{journey:oldJourney,audio:{...tape,playing:false,audible:false}});
  let snapshot=a.memory.snapshot(),record=snapshot.receipts[0];
  assert.equal(snapshot.receipts.length,1);assert.equal(snapshot.postcards.length,0);
  assert.equal(record.title,'Remembered Bay Rest stop');assert.equal(record.date,new Date(lastAt).toISOString());
  assert.equal(record.song,oldStop.title);assert.equal(record.durationSeconds,87.5);assert.equal(record.coords,null);
  assert.equal(record.music.id,'');assert.equal(record.music.source,'not-recorded');
  assert.deepEqual(record.weather,{label:'Not recorded',rain:null,intensity:null});
  assert.equal(snapshot.wallet.some(card=>card.title===oldStop.title),false,'a title alone does not establish a cassette J-card');
  a.frames(1,{journey:oldJourney,audio:{...tape,playing:false,audible:false}});a.memory.flush();
  const b=harness(a.storage);b.now=a.now;b.frames(.25,{journey:oldJourney,audio:{...tape,playing:false,audible:false}});
  assert.equal(b.memory.snapshot().receipts.length,1);assert.equal(b.memory.snapshot().receipts[0].coords,null);
  assert.equal(b.memory.deleteRecord(record.id),true);b.memory.flush();
  const c=harness(a.storage);c.now=b.now;c.frames(.25,{journey:oldJourney,audio:{...tape,playing:false,audible:false}});
  assert.equal(c.memory.snapshot().receipts.length,0,'a removed historical slip stays removed');
});

test('newly observed stops are not duplicated by migration on polling or reload',()=>{
  const a=harness();a.frames();const lastAt=a.now-250;
  const remembered={...journey,visitedStops:[{id:'overlook',label:'Bay Rest',visits:1,lastAt,title:tape.title,listeningSeconds:3}]};
  a.frames(.5,{journey:remembered});a.memory.flush();
  assert.equal(a.memory.snapshot().receipts.length,1);
  const b=harness(a.storage);b.now=a.now;b.frames(.5,{journey:remembered});
  assert.equal(b.memory.snapshot().receipts.length,1);
  const id=b.memory.snapshot().receipts[0].id;b.memory.deleteRecord(id);b.memory.flush();
  const c=harness(a.storage);c.now=b.now;c.frames(.25,{journey:remembered,audio:{...tape,playing:false,audible:false}});
  assert.equal(c.memory.snapshot().receipts.length,0);
  const invalid=harness();invalid.frames(.25,{journey:{...journey,visitedStops:[{id:'overlook',visits:1,lastAt:0,title:'Unknown date',listeningSeconds:20},{id:'overlook',visits:1,lastAt:a.now,title:'',listeningSeconds:20}]},audio:{...tape,playing:false,audible:false}});
  assert.equal(invalid.memory.snapshot().receipts.length,0);
});

test('deletions and metadata selection persist without resurrections or mutable returned references',()=>{
  const a=harness();a.frames();let snapshot=a.memory.snapshot();
  const receipt=snapshot.receipts[0].id,postcard=snapshot.postcards[0].id;
  assert.equal(a.memory.deleteRecord(receipt),true);assert.equal(a.memory.deleteRecord(postcard),true);
  a.frames(4);assert.equal(a.memory.snapshot().totalRecords,0);
  const b=harness(a.storage);b.now=a.now;b.frames(4);assert.equal(b.memory.snapshot().totalRecords,0);
  b.memory.registerCassette({id:'local-one',title:'Local one',source:'local'});assert.equal(b.memory.selectCassette('local-one'),true);
  assert.equal(b.memory.setCassettePreference('local-one',{favoritePreset:'aurora',favoriteStop:'Bay Rest'}),true);
  let restored=createNightMemories({storage:a.storage});assert.equal(restored.snapshot().selectedCassetteId,'local-one');assert.equal(restored.jcard('local-one').favoriteStop,'Bay Rest');
  const card=restored.jcard('local-one');card.title='Changed outside';assert.equal(restored.jcard('local-one').title,'Local one');
  assert.equal(restored.removeCassette('local-one'),true);assert.equal(restored.snapshot().selectedCassetteId,'night-demo');
  assert.equal(restored.selectCassette('missing'),false);assert.equal(restored.deleteRecord('missing'),false);
});

test('fractional playback time accumulates at 60 Hz and bounded history never stores audio payloads',()=>{
  const a=harness();a.frames(4,{dt:1/60});assert.ok(a.memory.jcard('night-demo').listeningSeconds>3.9);
  for(let i=0;i<40;i++){
    a.frames(.25,{state:{...parked,gear:'D',parked:false,speed:15}});
    a.frames(3.25,{scene:'yokohama',state:{...parked,roadZone:`Street ${i}`,x:i*20,z:0},journey:null,audio:{...tape,cassetteId:`local-${i}`,title:`Tape ${i}`,cassetteSource:'local'}});
  }
  a.memory.flush();const snapshot=a.memory.snapshot({limit:32}),saved=JSON.parse(a.storage.value);
  assert.equal(snapshot.totalRecords,32);assert.equal(snapshot.wallet.length,32);assert.ok(snapshot.receipts.length+snapshot.postcards.length<=32);
  assert.ok(saved.records.length<=32&&saved.cassettes.length<=32&&saved.places.length<=64);
  assert.equal(JSON.stringify(saved).includes('blob:'),false);
  snapshot.wallet[0].title='Mutated';snapshot.receipts[0].coords.x=999999;
  assert.notEqual(a.memory.snapshot().wallet[0].title,'Mutated');assert.notEqual(a.memory.snapshot({limit:32}).receipts[0].coords.x,999999);
});

test('malformed saves, unknown versions and storage quota failures leave the current night usable',()=>{
  for(const value of ['{','null','[]','{"version":9}','{"version":1,"cassettes":[null,{}],"records":[null,{}],"active":false}']){
    const a=harness(disk(value));assert.equal(a.memory.snapshot().totalRecords,0);a.frames();assert.equal(a.memory.snapshot().receipts.length,1);
  }
  const a=harness({getItem(){throw new Error('denied');},setItem(){throw new Error('quota');}});a.frames();
  assert.equal(a.memory.snapshot().receipts.length,1);assert.equal(a.memory.snapshot().storageAvailable,false);
});
