// The sleeve keeps an order, never a second copy of anyone's music.
// Playback is deliberately transient. Returning to the car is always quiet.
export function createMixtape(storage){
  const key='z31.mixtape.v1';
  let ids=[],current=null;
  try{
    storage??=globalThis.localStorage;
    const saved=JSON.parse(storage?.getItem(key)||'[]');
    if(Array.isArray(saved))ids=[...new Set(saved.filter(id=>typeof id==='string'&&id))];
  }catch{}
  const save=()=>{try{storage?.setItem(key,JSON.stringify(ids));}catch{}};
  function remove(id){
    if(!ids.includes(id))return;
    ids=ids.filter(item=>item!==id);
    if(current===id)current=null;
    save();
  }
  function toggle(id){
    if(!id||ids.includes(id)){remove(id);return false;}
    ids.push(id);save();return true;
  }
  function reconcile(available){
    const keep=new Set(available);
    for(const id of ids)if(!keep.has(id))remove(id);
  }
  function next(repeat=false){
    if(!current)return null;
    current=ids[ids.indexOf(current)+1]??(repeat?ids[0]:null);
    return current;
  }
  return {toggle,remove,reconcile,next,
    first(){current=ids[0]??null;return current;},
    stop(){current=null;},
    get current(){return current;},
    snapshot:()=>({ids:[...ids],current})};
}
