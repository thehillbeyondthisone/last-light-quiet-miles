// Small, local memories of things that actually played in a parked car. Audio
// files and playback belong to the head unit; this store contains metadata only.
const VERSION=1,MAX_RECORDS=32,MAX_CASSETTES=32,MAX_PLACES=64,REST_SECONDS=3,CHECKPOINT_SECONDS=15;
const clean=(value,max=120)=>typeof value==='string'?value.slice(0,max):'';
const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const clone=value=>JSON.parse(JSON.stringify(value));
const rounded=value=>Math.round(value*10)/10;
const browserStorage=()=>{try{return globalThis.localStorage;}catch{return null;}};
const hash=value=>{let result=2166136261;for(const letter of value)result=Math.imul(result^letter.charCodeAt(0),16777619)>>>0;return result;};
const coords=value=>({x:finite(value?.x),y:finite(value?.y??value?.roadHeight),z:finite(value?.z)});
const iso=timestamp=>{try{return new Date(timestamp).toISOString();}catch{return new Date(0).toISOString();}};
const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const source=value=>value==='local'?'local':'builtin';
const empty=()=>({version:VERSION,sequence:0,cassettes:[],selectedCassetteId:null,records:[],places:[],seenTrips:[],seenStops:[],deletedRecords:[],active:null});
function cassette(value){
  if(!value||!clean(value.id,96)||!clean(value.title))return null;
  return {id:clean(value.id,96),title:clean(value.title),source:source(value.source),available:value.available!==false,
    favoritePreset:clean(value.favoritePreset)||null,favoriteStop:clean(value.favoriteStop)||null,lastPreset:clean(value.lastPreset)||null,
    listeningSeconds:clamp(finite(value.listeningSeconds),0,1e9),lastPlace:clean(value.lastPlace)||null,lastDate:validDate(value.lastDate)?value.lastDate:null};
}
function restore(storage,key){
  const memory=empty();
  try{
    const saved=JSON.parse(storage?.getItem(key)||'null');if(saved?.version!==VERSION)return memory;
    memory.sequence=clamp(Math.floor(finite(saved.sequence)),0,1e9);
    for(const value of Array.isArray(saved.cassettes)?saved.cassettes.slice(-MAX_CASSETTES):[]){const card=cassette(value);if(card&&!memory.cassettes.some(other=>other.id===card.id))memory.cassettes.push(card);}
    memory.selectedCassetteId=memory.cassettes.some(card=>card.id===saved.selectedCassetteId)?saved.selectedCassetteId:memory.cassettes[0]?.id??null;
    for(const value of Array.isArray(saved.records)?saved.records.slice(-MAX_RECORDS):[]){
      if(!value||!['listening','trip','postcard'].includes(value.kind)||!clean(value.id,240)||!validDate(value.date)||!clean(value.place)||!clean(value.title))continue;
      if(memory.records.some(record=>record.id===value.id))continue;
      const record={id:clean(value.id,240),kind:value.kind,title:clean(value.title),date:value.date,place:clean(value.place),song:clean(value.song),
        music:{id:clean(value.music?.id,96),title:clean(value.music?.title),source:clean(value.music?.source,16)},coords:value.coords===null?null:coords(value.coords),
        weather:{label:clean(value.weather?.label,60),rain:value.weather?.rain===null?null:value.weather?.rain===true,intensity:value.weather?.intensity===null?null:clamp(finite(value.weather?.intensity),0,1)},
        distanceMeters:clamp(finite(value.distanceMeters),0,1e7),durationSeconds:clamp(finite(value.durationSeconds),0,1e9),text:clean(value.text,600),
        cue:Number.isFinite(value.cue)?clamp(value.cue,0,86400):null,preset:clean(value.preset)||null};
      if(value.kind==='postcard')Object.assign(record,{placeKey:clean(value.placeKey),visitCount:clamp(Math.floor(finite(value.visitCount,1)),1,1e9),lastDate:validDate(value.lastDate)?value.lastDate:value.date,
        caption:clean(value.caption,240),backText:clean(value.backText,600),art:{type:'schematic',seed:hash(clean(value.placeKey)||record.place),coast:value.art?.coast===true}});
      memory.records.push(record);
    }
    memory.places=(Array.isArray(saved.places)?saved.places:[]).filter(place=>place&&clean(place.key)&&clean(place.name)).slice(-MAX_PLACES).map(place=>({key:clean(place.key),name:clean(place.name),visits:clamp(Math.floor(finite(place.visits)),0,1e9),lastVisit:clean(place.lastVisit),postcardId:clean(place.postcardId,240)}));
    memory.seenTrips=(Array.isArray(saved.seenTrips)?saved.seenTrips:[]).filter(id=>typeof id==='string').map(id=>clean(id)).slice(-64);
    memory.seenStops=(Array.isArray(saved.seenStops)?saved.seenStops:[]).filter(id=>typeof id==='string').map(id=>clean(id)).slice(-64);
    memory.deletedRecords=(Array.isArray(saved.deletedRecords)?saved.deletedRecords:[]).filter(id=>typeof id==='string').map(id=>clean(id,240)).slice(-64);
    const active=saved.active;
    if(active&&clean(active.id)&&clean(active.placeKey)&&clean(active.place)&&Number.isFinite(active.lastAt)&&Number.isFinite(active.startedAt)){
      memory.active={id:clean(active.id),scene:clean(active.scene,40),placeKey:clean(active.placeKey),place:clean(active.place),coords:coords(active.coords),startedAt:active.startedAt,lastAt:active.lastAt,
        dwellSeconds:clamp(finite(active.dwellSeconds),0,1e9),kept:active.kept===true,postcardMusic:clean(active.postcardMusic,96),tracks:(Array.isArray(active.tracks)?active.tracks:[]).slice(-32).filter(track=>track&&clean(track.key,96)&&clean(track.title)).map(track=>({key:clean(track.key,96),title:clean(track.title),source:clean(track.source,16),cassetteId:clean(track.cassetteId,96)||null,
          seconds:clamp(finite(track.seconds),0,1e9),recordId:clean(track.recordId,240),kept:track.kept===true}))};
    }
  }catch{/* Malformed or inaccessible saves do not prevent listening. */}
  return memory;
}

function placeAt(state,scene,journey){
  if(!Number.isFinite(state?.x)||!Number.isFinite(state?.z))return null;
  const supplied=clean(scene,40),id=['coast','nsane'].includes(supplied)?'journey':supplied==='original-alley'?'upstream':supplied;let name;
  if(id==='journey')name=journey?.stop?.atOverlook?'Bay Rest':clean(state.roadZone)||'East Port';
  else if(id==='upstream')name='Original Alley';
  else if(id==='east-port')name='East Port';
  else if(id==='yokohama')name=clean(state.roadZone)||'Yokohama Waterfront';
  else return null;
  return {key:`${id}:${name}`.slice(0,120),name,scene:id,coords:coords(state)};
}
function weatherAt(state,value){
  const supplied=typeof value==='object'&&value?value:{},rain=supplied.rain??state.rain??false;
  const intensity=rain?clamp(finite(supplied.intensity??supplied.rainAmount??state.weatherIntensity??state.rainAmount,1),0,1):0;
  return {rain:!!rain,intensity,label:clean(typeof value==='string'?value:supplied.label,60)||(intensity>.75?'Heavy rain':intensity>0?'Rain':'Clear')};
}
function musicAt(audio){
  if(!audio?.playing||!audio.audible)return null;
  if(audio.source==='radio')return {id:`radio-${hash(clean(audio.title))}`,title:clean(audio.title)||'Radio',source:'radio',cassetteId:null};
  if(!clean(audio.cassetteId,96)||!clean(audio.title))return null;
  return {id:clean(audio.cassetteId,96),title:clean(audio.title),source:source(audio.cassetteSource),cassetteId:clean(audio.cassetteId,96)};
}

export function createNightMemories({storage=browserStorage(),storageKey='z31.night-memories.v1',now=()=>Date.now(),onChange=null}={}){
  const memory=restore(storage,storageKey),listeners=new Set(onChange?[onChange]:[]);
  let revision=0,storageAvailable=!!storage,dirty=false,saveClock=0,currentRoute='',current={place:null,song:null,parked:false,listeningSeconds:0},observedTrip=null,observedUpdate=false,stopBaselineRead=false;
  const timestamp=()=>{try{return finite(now());}catch{return 0;}};
  function save(){if(dirty)revision++;try{storage?.setItem(storageKey,JSON.stringify(memory));}catch{storageAvailable=false;}dirty=false;saveClock=0;}
  function publish(events){if(!events.length)return;revision++;for(const listener of listeners)listener(events,snapshot());}
  function nextId(prefix){memory.sequence++;return `${prefix}-${timestamp().toString(36)}-${memory.sequence.toString(36)}`;}
  function append(record){
    if(memory.deletedRecords.includes(record.id)||memory.records.some(other=>other.id===record.id))return false;
    memory.records.push(record);memory.records.splice(0,Math.max(0,memory.records.length-MAX_RECORDS));dirty=true;return true;
  }
  function findCassette(id){return memory.cassettes.find(card=>card.id===id);}
  function registerCassette(value,{persist=true}={}){
    const input=cassette(value);if(!input)return null;let card=findCassette(input.id),changed=false;
    if(card){for(const key of ['title','source','available'])if(card[key]!==input[key]){card[key]=input[key];changed=true;}}
    else{card=input;memory.cassettes.push(card);memory.cassettes.splice(0,Math.max(0,memory.cassettes.length-MAX_CASSETTES));changed=true;}
    if(!findCassette(memory.selectedCassetteId))memory.selectedCassetteId=card.id;
    if(changed){dirty=true;if(persist)save();}return clone(card);
  }
  function baseRecord(kind,place,music,weather,date){
    return {id:'',kind,title:kind==='trip'?'A drive remembered':'Listening stop',date,place:place.name,song:music.title,music:{id:music.id,title:music.title,source:music.source},coords:{...place.coords},weather:{...weather},distanceMeters:0,durationSeconds:0,text:'',preset:null};
  }
  function updatePostcard(visit,place,music,weather,date,events){
    let known=memory.places.find(saved=>saved.key===place.key);
    if(!known){known={key:place.key,name:place.name,visits:0,lastVisit:'',postcardId:`postcard-${hash(place.key)}`};memory.places.push(known);memory.places.splice(0,Math.max(0,memory.places.length-MAX_PLACES));}
    if(known.lastVisit!==visit.id){known.visits++;known.lastVisit=visit.id;dirty=true;}
    let card=memory.records.find(record=>record.id===known.postcardId);
    if(!card){
      card={...baseRecord('postcard',place,music,weather,date),id:known.postcardId,title:place.name,placeKey:place.key,visitCount:known.visits,lastDate:date,
        caption:`${place.name} · ${weather.label}`,backText:'',art:{type:'schematic',seed:hash(place.key),coast:/bay|coast|harbor|waterfront|port/i.test(place.name)}};
      if(append(card))events.push({type:'postcard',id:card.id,place:place.name});
      else return;
    }
    Object.assign(card,{visitCount:known.visits,lastDate:date,song:music.title,music:{id:music.id,title:music.title,source:music.source},weather:{...weather},
      backText:`${place.name}\n${date}\n${weather.label}\nListening to ${music.title}.`});dirty=true;
  }
  function completedTrip(journey,state,scene,audio,weather,preset,events){
    const token=journey?.lastTrip,id=clean(token?.id);if(!id||!Number.isFinite(token.completedAt)||memory.seenTrips.includes(id))return;
    const place=placeAt(state,scene,journey);if(!place)return;
    memory.seenTrips.push(id);memory.seenTrips.splice(0,Math.max(0,memory.seenTrips.length-64));
    // Old Coast trip tokens contain distance/date, not historical weather or
    // audio. Import only those facts; capture arrival details only when this
    // observer actually sees a new token while running.
    const live=observedUpdate&&observedTrip!==id,music=live?musicAt(audio):null,condition=live?weatherAt(state,weather):{label:'Not recorded',rain:null,intensity:null};
    const record={...baseRecord('trip',place,music??{id:'',title:'',source:''},condition,iso(token.completedAt)),id:`trip-${id}`,
      title:token.routeId==='city'?'Local harbor drive':'Expressway + coast drive',distanceMeters:Math.round(clamp(finite(token.distanceMeters),0,1e7)),durationSeconds:Math.round(clamp(finite(token.durationSeconds),0,1e7)),
      text:`${Math.round(clamp(finite(token.distanceMeters),0,1e7))} m driven. ${Math.round(clamp(finite(token.durationSeconds),0,1e7))} seconds on the road.`};
    if(!live){record.place='Midnight Coast';record.coords=null;}
    else record.preset=clean(preset)||null;
    if(append(record))events.push({type:'trip',id:record.id});dirty=true;
  }
  function rememberedStops(journey,events){
    if(!Array.isArray(journey?.visitedStops))return;
    for(const stop of journey.visitedStops){
      const title=clean(stop?.title),lastAt=finite(stop?.lastAt),seconds=clamp(finite(stop?.listeningSeconds),0,1e9);
      // The earlier Coast roadbook retained only its last Bay Rest listening
      // stop. Other places, quiet stops and missing dates cannot be inferred.
      if(stop?.id!=='overlook'||finite(stop.visits)<=0||!title||seconds<REST_SECONDS||lastAt<=0||!Number.isFinite(new Date(lastAt).getTime()))continue;
      const id=`remembered-stop-overlook-${Math.round(lastAt).toString(36)}`;
      if(memory.seenStops.includes(id))continue;
      memory.seenStops.push(id);memory.seenStops=memory.seenStops.slice(-64);dirty=true;
      // Current visits are observed directly below. Mark their source token as
      // consumed so a later refresh cannot resurrect a deleted listening slip.
      if(stopBaselineRead)continue;
      const place='Bay Rest';
      const covered=memory.records.some(record=>record.kind==='listening'&&record.place===place&&record.song===title&&Date.parse(record.date)>=lastAt-15000)
        ||memory.active?.place===place&&memory.active.tracks.some(track=>track.kept&&track.title===title);
      if(covered)continue;
      const record={id,kind:'listening',title:'Remembered Bay Rest stop',date:iso(lastAt),place,song:title,
        music:{id:'',title,source:'not-recorded'},coords:null,weather:{label:'Not recorded',rain:null,intensity:null},
        distanceMeters:0,durationSeconds:seconds,preset:null,
        text:`The earlier roadbook remembers ${title} playing at Bay Rest for ${Math.floor(seconds)} seconds. Weather and cassette identity were not recorded.`};
      if(append(record))events.push({type:'receipt',id,place,song:title,remembered:true});
    }
    stopBaselineRead=true;
  }
  function update(state,delta=0,{journey=null,audio={},scene='',weather=null,preset=null}={}){
    const events=[],dt=clamp(finite(delta),0,.25),at=timestamp();saveClock+=dt;
    currentRoute=clean(journey?.title)||clean(state?.roadZone)||clean(scene);
    if(audio.source!=='radio'&&clean(audio.cassetteId,96)&&clean(audio.title)){
      registerCassette({id:audio.cassetteId,title:audio.title,source:audio.cassetteSource,available:audio.available!==false},{persist:false});
      if(memory.selectedCassetteId!==audio.cassetteId){memory.selectedCassetteId=clean(audio.cassetteId,96);dirty=true;}
    }
    rememberedStops(journey,events);completedTrip(journey,state,scene,audio,weather,preset,events);
    observedTrip=clean(journey?.lastTrip?.id)||null;observedUpdate=true;
    const place=placeAt(state,scene,journey),parked=!!place&&Math.abs(finite(state?.speed))<1&&(state?.parked===true||state?.gear==='P');
    const music=!state?.muted&&finite(state?.volume,1)>0?musicAt(audio):null;
    current={place:place?.name??null,song:music?.title??null,parked,listeningSeconds:0};
    if(!parked){if(memory.active){memory.active=null;dirty=true;save();}}
    else{
      let visit=memory.active;
      const same=visit&&visit.placeKey===place.key&&Math.hypot(visit.coords.x-place.coords.x,visit.coords.z-place.coords.z)<8&&at>=visit.lastAt&&at-visit.lastAt<30*60*1000;
      if(!same){visit={id:nextId('visit'),scene:place.scene,placeKey:place.key,place:place.name,coords:{...place.coords},startedAt:at,lastAt:at,dwellSeconds:0,kept:false,postcardMusic:'',tracks:[]};memory.active=visit;dirty=true;}
      visit.lastAt=at;visit.dwellSeconds+=dt;
      if(music){
        let track=visit.tracks.find(track=>track.key===music.id);
        if(!track){track={key:music.id,title:music.title,source:music.source,cassetteId:music.cassetteId,seconds:0,recordId:`receipt-${visit.id}-${music.id}`,kept:false};visit.tracks.push(track);visit.tracks.splice(0,Math.max(0,visit.tracks.length-32));}
        track.seconds+=dt;current.listeningSeconds=rounded(track.seconds);dirty=true;
        const card=findCassette(music.cassetteId);if(card){card.listeningSeconds+=dt;card.lastPlace=place.name;card.lastDate=iso(at);if(preset)card.lastPreset=clean(preset);}
        if(track.seconds>=REST_SECONDS){
          const condition=weatherAt(state,weather),date=iso(at);let receipt=memory.records.find(record=>record.id===track.recordId);
          if(!track.kept){
            track.kept=true;visit.kept=true;
            receipt={...baseRecord('listening',place,music,condition,date),id:track.recordId,
              cue:Number.isFinite(audio.position)?clamp(audio.position-track.seconds,0,86400):null};
            if(append(receipt))events.push({type:'receipt',id:receipt.id,place:place.name,song:music.title});
          }
          if(visit.postcardMusic!==music.id){updatePostcard(visit,place,music,condition,date,events);visit.postcardMusic=music.id;}
          if(receipt){receipt.durationSeconds=rounded(track.seconds);receipt.preset=clean(preset)||receipt.preset;receipt.text=`Parked at ${place.name}. ${music.title} played for ${Math.floor(track.seconds)} seconds. ${receipt.weather.label}.`;}
        }
      }
    }
    if(events.length||dirty&&saveClock>=CHECKPOINT_SECONDS)save();
    publish(events);return events;
  }
  function snapshot({limit=8}={}){
    const count=clamp(Math.floor(finite(limit,8)),1,MAX_RECORDS),records=[...memory.records].reverse();
    return clone({version:VERSION,revision,wallet:memory.cassettes,selectedCassetteId:memory.selectedCassetteId,
      receipts:records.filter(record=>record.kind!=='postcard').slice(0,count),postcards:records.filter(record=>record.kind==='postcard').slice(0,count),
      currentRoute,current,totalRecords:memory.records.length,storageAvailable});
  }
  function selectCassette(id){if(!findCassette(id))return false;memory.selectedCassetteId=id;save();publish([{type:'cassette-selection',id}]);return true;}
  return {update,snapshot,registerCassette,selectCassette,jcard:id=>{const card=findCassette(id);return card?clone(card):null;},
    setCassettePreference(id,preference={}){const card=findCassette(id);if(!card)return false;for(const key of ['favoritePreset','favoriteStop'])if(key in preference)card[key]=clean(preference[key])||null;save();publish([{type:'cassette-preference',id}]);return true;},
    removeCassette(id){const index=memory.cassettes.findIndex(card=>card.id===id);if(index<0)return false;memory.cassettes.splice(index,1);if(memory.selectedCassetteId===id)memory.selectedCassetteId=memory.cassettes[0]?.id??null;save();publish([{type:'cassette-removed',id}]);return true;},
    deleteRecord(id){const index=memory.records.findIndex(record=>record.id===id);if(index<0)return false;memory.records.splice(index,1);memory.deletedRecords.push(id);memory.deletedRecords=memory.deletedRecords.slice(-64);save();publish([{type:'record-deleted',id}]);return true;},
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},flush(){save();},
    diagnostics:()=>({records:memory.records.length,cassettes:memory.cassettes.length,places:memory.places.length,storageAvailable,activeVisit:memory.active?.id??null,audioBlobs:false})};
}
