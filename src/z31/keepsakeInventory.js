import {printNightKeepsakes} from './keepsakePrints.js';

const TYPES=['wallet','receipt','postcard'];
const message=error=>error?.message||'That page could not be changed';
export function createKeepsakeInventory({notify=()=>{}}={}){
  const callbacks={};let props=null,memory={wallet:[],receipts:[],postcards:[]},catalog={entries:[],selectedId:null,status:'loading'};
  let wallet=[],walletId=null,receiptId=null,postcardId=null,lastLoadedId=null,poll=1,printKeys={},printed=null,busy=false,error=null;
  const pose={wallet:{open:false},receipt:{back:false},postcard:{back:false}};
  const records=name=>name==='receipt'?memory.receipts||[]:memory.postcards||[];
  function selected(name){const list=name==='wallet'?wallet:records(name),id=name==='wallet'?walletId:name==='receipt'?receiptId:postcardId;return list.find(record=>record.id===id)||list[0]||null;}
  function rebuild(){
    const metadata=new Map((memory.wallet||[]).map(card=>[card.id,card]));
    wallet=(catalog.entries||[]).map(card=>({...metadata.get(card.id),...card}));
    if(catalog.selectedId&&catalog.selectedId!==lastLoadedId){walletId=catalog.selectedId;lastLoadedId=catalog.selectedId;}
    if(!wallet.some(card=>card.id===walletId))walletId=wallet[0]?.id||null;
    if(!records('receipt').some(record=>record.id===receiptId))receiptId=records('receipt')[0]?.id||null;
    if(!records('postcard').some(record=>record.id===postcardId))postcardId=records('postcard')[0]?.id||null;
    refreshPrints();
  }
  function refreshPrints(){
    if(!props)return;
    const receipt=selected('receipt'),postcard=selected('postcard'),walletIndex=Math.max(0,wallet.findIndex(card=>card.id===walletId));
    const keys={
      wallet:JSON.stringify([wallet.map(card=>[card.id,card.title,card.source,card.saved,card.available,card.lastPlace,card.lastDate?.slice(0,16),card.favoritePreset]),walletIndex,catalog.selectedId]),
      receipt:JSON.stringify([receipt?.id,receipt?.kind,receipt?.title,receipt?.place,receipt?.song,receipt?.date,receipt?.weather?.label,Math.floor((receipt?.durationSeconds||0)/5),Math.round((receipt?.distanceMeters||0)/10),receipt?.kind==='trip'?receipt?.text:null,receiptId,records('receipt').length]),
      postcard:JSON.stringify([postcard,postcardId,records('postcard').length]),
    },dirty=new Set();
    for(const [part,key] of Object.entries(keys))if(printKeys[part]!==key){printKeys[part]=key;dirty.add(part);}
    if(!dirty.size)return;
    printed=printNightKeepsakes(props.textures,{wallet,walletIndex,selectedId:catalog.selectedId,receipt,receiptIndex:Math.max(0,records('receipt').findIndex(record=>record.id===receiptId)),receiptCount:records('receipt').length,
      postcard,postcardIndex:Math.max(0,records('postcard').findIndex(record=>record.id===postcardId)),postcardCount:records('postcard').length},dirty);
  }
  function refreshCatalog(){
    if(callbacks.getCassetteWallet){try{catalog=callbacks.getCassetteWallet()||catalog;error=catalog.error||null;}catch(cause){error=message(cause);}}
    rebuild();
  }
  function step(name,direction){
    const list=name==='wallet'?wallet:records(name);if(!list.length)return name==='wallet'?'Add a cassette to the wallet first':'There is no record here yet';
    const current=selected(name),index=(list.findIndex(record=>record.id===current?.id)+direction+list.length)%list.length,id=list[index].id;
    if(name==='wallet')walletId=id;else if(name==='receipt'){receiptId=id;pose.receipt.back=false;}else{postcardId=id;pose.postcard.back=false;}
    refreshPrints();return list[index].title||list[index].place;
  }
  async function load(){
    const card=selected('wallet');if(busy||!card?.available||!callbacks.selectCassette)return false;
    busy=true;error=null;
    try{const loaded=await callbacks.selectCassette(card.id);refreshCatalog();if(loaded!==false)notify(`Playing ${card.title}`);return loaded!==false;}
    catch(cause){error=message(cause);notify(error);return false;}
    finally{busy=false;}
  }
  async function replay(record){
    if(busy||!record?.music?.id||!callbacks.replayMemory)return;
    busy=true;error=null;
    try{
      const restored=await callbacks.replayMemory(record);
      refreshCatalog();
      notify(restored?`${record.place} · ${record.song}`:'That recording is no longer in the wallet');
    }catch(cause){error=message(cause);notify(error);}
    finally{busy=false;}
  }
  return{
    connect(options={}){for(const key of ['getCassetteWallet','selectCassette','importCassettes','removeCassette','rememberCassette','forgetMemory','replayMemory','toggleMix','playMix','leaveMix'])if(typeof options[key]==='function')callbacks[key]=options[key];refreshCatalog();},
    bindProps(value){props=value;printKeys={};refreshPrints();},
    setMemory(value){if(!value)return;memory=value;rebuild();},
    update(dt){poll+=dt;if(poll>.4){poll=0;refreshCatalog();}},
    pose:name=>pose[name],
    stow(name){if(name==='wallet')pose.wallet.open=false;else if(pose[name])pose[name].back=false;},
    use(name){
      if(name==='wallet'){pose.wallet.open=!pose.wallet.open;return pose.wallet.open?'Cassette wallet open · choose a tape, then load it':'Wallet zipped shut';}
      if(name==='receipt'||name==='postcard'){pose[name].back=!pose[name].back;return selected(name)?`${pose[name].back?'Back':'Front'} of ${selected(name).title||selected(name).place}`:'No stops written here yet';}
      return null;
    },
    step,
    load,
    handleAction(key,held){
      const aliases={walletPrev:['wallet',-1],walletNext:['wallet',1],receiptPrev:['receipt',-1],receiptNext:['receipt',1],postcardPrev:['postcard',-1],postcardNext:['postcard',1]};
      if(aliases[key])return step(...aliases[key]);
      if((key==='previous'||key==='next')&&TYPES.includes(held))return step(held,key==='next'?1:-1);
      if(key==='walletLoad'){const card=selected('wallet');if(!card?.available)return'That tape is not in the wallet';void load();return`Loading ${card.title}…`;}
      if(held==='wallet'&&key==='mixToggle'){
        const card=selected('wallet');
        if(!card?.available||busy||!callbacks.toggleMix)return null;
        const added=callbacks.toggleMix(card.id);refreshCatalog();
        return added?'Added to your mixtape':'Removed from your mixtape';
      }
      if(held==='wallet'&&key==='mixPlay'){
        if(busy||!callbacks.playMix)return null;
        if(catalog.mixtape?.current){
          callbacks.leaveMix?.();refreshCatalog();return 'Mix off · this cassette keeps playing';
        }
        busy=true;
        Promise.resolve(callbacks.playMix()).catch(cause=>notify(message(cause))).finally(()=>{busy=false;refreshCatalog();});
        return null;
      }
      if(key==='replay'&&['receipt','postcard'].includes(held)){
        const record=selected(held);
        if(!record?.music?.id)return'No music recorded on this page';
        void replay(record);return null;
      }
      if(key==='walletRemember'){const card=selected('wallet');if(!card||!callbacks.rememberCassette)return null;callbacks.rememberCassette(card.id);return'Current preset kept on this cassette card';}
      if(key==='memoryRemove'&&['receipt','postcard'].includes(held)){const record=selected(held);if(record&&callbacks.forgetMemory?.(record.id))return'Removed from the road book';return null;}
      return undefined;
    },
    async importFiles(files){
      if(!callbacks.importCassettes||busy)return false;busy=true;
      try{const added=await callbacks.importCassettes(files);refreshCatalog();return!!added?.length;}
      catch(cause){error=message(cause);notify(error);return false;}
      finally{busy=false;}
    },
    async removeSelected(){
      const card=selected('wallet');if(!card||card.source!=='local'||busy||!callbacks.removeCassette)return false;busy=true;
      try{const removed=await callbacks.removeCassette(card.id);refreshCatalog();if(removed)notify('Tape removed; its listening records are kept');return removed;}
      catch(cause){error=message(cause);notify(error);return false;}
      finally{busy=false;}
    },
    diagnostics(){
      const section=name=>{const list=name==='wallet'?wallet:records(name),entry=selected(name);return{index:Math.max(0,list.findIndex(record=>record.id===entry?.id)),count:list.length,entry,...pose[name]};};
      const mix=catalog.mixtape;
      const mixtape=mix?{...mix,titles:mix.ids.map(id=>wallet.find(card=>card.id===id)?.title||'')}:null;
      return{busy,error,catalogStatus:catalog.status,mixtape,loadedId:catalog.selectedId,wallet:section('wallet'),receipt:section('receipt'),postcard:section('postcard'),printed,
        canImport:!!callbacks.importCassettes,canRemove:!!callbacks.removeCassette,canRemember:!!callbacks.rememberCassette,canForget:!!callbacks.forgetMemory};
    },
  };
}
