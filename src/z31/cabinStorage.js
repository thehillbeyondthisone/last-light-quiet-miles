// The night kit remembers places, not a player's hands. Reloading always puts
// loose items back in a real compartment; invalid/old saves fall back to the box.
export const CABIN_ITEMS=['map','manual','eightball','lighter','pipe','freshener','wallet','receipt','postcard','glowingMushroom','flyAgaric'];
export const STORAGE_SPOTS=Object.freeze({
  glovebox:{label:'Glovebox',capacity:CABIN_ITEMS.length,accepts:CABIN_ITEMS},
  'door-pocket':{label:'Passenger map pocket',capacity:2,accepts:['map','manual','freshener','receipt','postcard']},
  armrest:{label:'Console armrest',capacity:1,accepts:['lighter','pipe','eightball']},
  mirror:{label:'Rear-view mirror',capacity:1,accepts:['freshener']},
});
const SAVE_KEY='z31.cabin-storage.v1';
const browserStorage=()=>{try{return globalThis.localStorage;}catch{return null;}};
export function createCabinStorage({storage=browserStorage(),key=SAVE_KEY}={}){
  const homes=Object.fromEntries(CABIN_ITEMS.map(id=>[id,'glovebox'])),held=new Set();
  function occupants(spot,except){return CABIN_ITEMS.filter(id=>id!==except&&!held.has(id)&&homes[id]===spot);}
  function canStore(id,spot){
    if(!CABIN_ITEMS.includes(id)||!STORAGE_SPOTS[spot]?.accepts.includes(id))return{ok:false,reason:'fit'};
    if(occupants(spot,id).length>=STORAGE_SPOTS[spot].capacity)return{ok:false,reason:'full'};
    return{ok:true};
  }
  function save(){try{storage?.setItem(key,JSON.stringify({version:1,homes}));}catch{/* Private/limited storage keeps the current cabin working. */}}
  try{
    const saved=JSON.parse(storage?.getItem(key)||'null');
    if(saved?.version===1)for(const id of CABIN_ITEMS){const spot=saved.homes?.[id];if(canStore(id,spot).ok)homes[id]=spot;}
  }catch{/* Corrupt saves do not strand props outside the cabin. */}
  return{
    where:id=>homes[id]||'glovebox',
    slot:id=>occupants(homes[id]).indexOf(id),
    hold(id){if(CABIN_ITEMS.includes(id))held.add(id);},
    canStore,
    store(id,spot){
      const result=canStore(id,spot);if(!result.ok)return result;
      // An empty place can receive a different item. A held former occupant
      // then returns to the glovebox rather than later overlapping that item.
      const displaced=[];
      for(const other of held)if(other!==id&&homes[other]===spot&&spot!=='glovebox'){homes[other]='glovebox';displaced.push(other);}
      homes[id]=spot;held.delete(id);save();return{ok:true,spot,displaced};
    },
    returnHome(id){const desired=homes[id],spot=canStore(id,desired).ok?desired:'glovebox';this.store(id,spot);return spot;},
    snapshot:()=>({version:1,homes:{...homes},held:[...held],spots:Object.fromEntries(Object.entries(STORAGE_SPOTS).map(([id,spot])=>[id,{label:spot.label,capacity:spot.capacity,items:occupants(id)}]))}),
  };
}
