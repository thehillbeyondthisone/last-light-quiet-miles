import './gloveboxControls.css';

const NAMES={map:'Road map',manual:"Owner’s manual",wallet:'Cassette wallet',receipt:'Listening slips',postcard:'Postcards',eightball:'Fortune ball',lighter:'Lighter',pipe:'Pipe',freshener:'Air freshener',glowingMushroom:'Glowing mushroom',flyAgaric:'Fly agaric mushroom'};
export function createGloveboxControls({state,kit,activate}){
  if(!kit)return{update(){},hover(){}};
  const button=document.createElement('button');button.id='glovebox-toggle';button.type='button';
  button.setAttribute('aria-controls','glovebox-controls');button.title='Open or close the glovebox · B';
  document.querySelector('header').insertBefore(button,document.querySelector('#weather-toggle'));
  const panel=document.createElement('section');panel.id='glovebox-controls';panel.hidden=true;
  panel.setAttribute('aria-label','Cabin night kit');
  panel.innerHTML=`<div class="glovebox-head"><strong>NIGHT KIT</strong><button type="button" data-gb-action="glovebox" aria-label="Close glovebox">Close · B</button></div>
    <button id="after-hours-open" type="button">After hours · Altered states <kbd>X</kbd></button>
    <p>Pick something up. Use it, or leave it somewhere within reach. The car remembers.</p>
    <div class="glovebox-items">${Object.entries(NAMES).map(([id,name])=>`<button type="button" data-gb-action="gb.${id}">${name}</button>`).join('')}</div>
    <p id="glovebox-held" role="status">Hands free</p>
    <div class="glovebox-actions"><button type="button" data-gb-action="gb.use">Use held · U</button><button type="button" data-gb-action="gb.stow">Return home · Q</button></div>
    <p id="mushroom-status" role="status">Use a mushroom to begin slow cabin breathing.</p><button type="button" data-gb-action="gb.settle" hidden>Let cabin settle</button>
    <section id="keepsake-controls" hidden aria-label="Pages and cassettes"><p id="keepsake-caption" role="status"></p>
      <div class="keepsake-pages"><button type="button" data-gb-action="gb.previous">‹ Previous</button><button type="button" data-gb-action="gb.next">Next ›</button><button type="button" data-gb-action="gb.walletLoad">Load cassette</button></div>
      <div id="wallet-management"><label class="file-button">Add cassettes<input id="wallet-files" type="file" accept="audio/*" multiple></label><button type="button" data-gb-action="gb.walletRemember">Keep current preset</button><button id="wallet-remove" type="button">Remove this tape</button></div>
      <section id="mixtape" aria-label="Mixtape">
        <div class="mix-heading">Mixtape <span></span></div>
        <ol></ol>
        <div class="keepsake-pages"><button type="button" data-gb-action="gb.mixToggle">Add to mix</button><button type="button" data-gb-action="gb.mixPlay">Play mix</button></div>
      </section>
      <button type="button" data-gb-action="gb.replay">Hear it again</button>
      <button type="button" data-gb-action="gb.memoryRemove">Remove this record</button>
    </section>
    <div class="glovebox-storage"><label for="glovebox-place">Leave held item</label><select id="glovebox-place">${Object.entries(kit.storageDestinations).filter(([id])=>id!=='mirror').map(([id,spot])=>`<option value="${id}">${spot.label}</option>`).join('')}</select><button id="glovebox-leave" type="button">Leave here</button></div>
    <div class="glovebox-cassette"><p id="glovebox-tapes"></p><button type="button" data-gb-action="swapTape">Load spare cassette</button></div>
    <label class="pipe-audition" for="pipe-model">Pipe collection</label>
    <select id="pipe-model">${kit.pipeModels.map(p=>`<option value="${p.id}">${p.label}</option>`).join('')}</select>
    <p id="pipe-model-status" role="status"></p>
    <p class="glovebox-hint">Q returns a held item to its last place. In VR, release it near a pocket or armrest to leave it there.</p>`;
  document.body.append(panel);
  button.addEventListener('click',()=>{activate('glovebox');update();});
  const pipeSelect=panel.querySelector('#pipe-model'),pipeStatus=panel.querySelector('#pipe-model-status');
  pipeSelect.addEventListener('change',async()=>{
    const ready=kit.setPipeModel(pipeSelect.value);update();
    if(await ready){const d=kit.diagnostics();if(d.hand!=='pipe'&&!d.vrHands.includes('pipe'))activate('gb.pipe');}
    update();
  });
  panel.addEventListener('click',event=>{const control=event.target.closest('[data-gb-action]');if(control){activate(control.dataset.gbAction);update();}});
  const held=panel.querySelector('#glovebox-held'),use=panel.querySelector('[data-gb-action="gb.use"]'),stow=panel.querySelector('[data-gb-action="gb.stow"]');
  const place=panel.querySelector('#glovebox-place'),leave=panel.querySelector('#glovebox-leave'),tapes=panel.querySelector('#glovebox-tapes');
  const pages=panel.querySelector('#keepsake-controls'),caption=panel.querySelector('#keepsake-caption'),walletManagement=panel.querySelector('#wallet-management'),walletFiles=panel.querySelector('#wallet-files'),walletRemove=panel.querySelector('#wallet-remove'),load=panel.querySelector('[data-gb-action="gb.walletLoad"]'),remember=panel.querySelector('[data-gb-action="gb.walletRemember"]'),removeRecord=panel.querySelector('[data-gb-action="gb.memoryRemove"]');
  walletFiles.addEventListener('change',async()=>{const loading=kit.importCassettes(walletFiles.files);update();await loading;walletFiles.value='';update();});
  walletRemove.addEventListener('click',async()=>{const removing=kit.removeCassette();update();await removing;update();});
  const sleeve=panel.querySelector('#mixtape'),list=sleeve.querySelector('ol');
  const mixToggle=sleeve.querySelector('[data-gb-action="gb.mixToggle"]'),mixPlay=sleeve.querySelector('[data-gb-action="gb.mixPlay"]');
  let lastMix='';
  function showMix(mix,card,busy){
    sleeve.hidden=!mix;
    if(!mix)return;
    mixToggle.disabled=busy||!card?.available;
    mixPlay.disabled=busy||!mix.ids.length;
    mixToggle.textContent=mix.ids.includes(card?.id)?'Take off mix':'Add to mix';
    mixPlay.textContent=mix.current?'Leave mix':'Play mix';
    const signature=JSON.stringify(mix);
    if(signature===lastMix)return;
    lastMix=signature;
    sleeve.querySelector('span').textContent=mix.ids.length?(mix.repeat?'Repeat on':'Play once'):'Choose tapes in order';
    list.replaceChildren(...mix.titles.map((title,index)=>{
      const item=document.createElement('li');item.textContent=title;
      if(mix.ids[index]===mix.current)item.setAttribute('aria-current','true');
      return item;
    }));
  }
  leave.addEventListener('click',()=>{activate('gb.store.'+place.value);update();});
  const tooltip=document.createElement('div');tooltip.id='cockpit-hover';tooltip.hidden=true;tooltip.setAttribute('aria-hidden','true');document.body.append(tooltip);
  function update(){
    const d=kit.diagnostics();panel.hidden=!state.glovebox;
    const mushrooms=kit.mushroomDiagnostics(),experience=mushrooms.experience;
    panel.querySelector('#mushroom-status').textContent=experience?.source?`${NAMES[experience.source]} · ${experience.phase} · ${Math.round(experience.amount*100)}%`:'Use a mushroom to begin slow cabin breathing.';
    panel.querySelector('[data-gb-action="gb.settle"]').hidden=!experience?.source;
    pipeSelect.value=d.pipeRequested;
    pipeStatus.textContent=d.pipeAsset==='loading'?'Taking out the pipe…':d.pipeAsset==='error'?'Could not find this pipe. Choose another.':`${kit.pipeModels.find(p=>p.id===d.pipeModel)?.label} · cold when changed.`;
    button.textContent=state.glovebox?'Glovebox open · B':'Glovebox · B';button.setAttribute('aria-expanded',String(state.glovebox));
    held.textContent=d.hand?`Holding ${NAMES[d.hand]}${d.left?` · ${NAMES[d.left]} in other hand`:''}${d.hand==='pipe'?d.pipeLit?' · lit':' · cold':''}`:'Hands free';
    use.disabled=!d.hand;stow.disabled=!(d.hand||d.left);
    const uses={map:d.mapOpen>.5?'Fold road map':'Unfold road map',manual:d.manualOpen>.5?'Turn manual page':'Read tonight’s drive',eightball:'Ask the ball',lighter:d.lighterLit?'Close lighter':'Open lighter',pipe:d.pipeLit?'Puff pipe':'Light pipe',freshener:'Hang on mirror',wallet:d.keepsakes.walletOpen>.5?'Close wallet':'Open wallet',receipt:'Turn slip over',postcard:'Turn postcard over'};
    use.textContent=(uses[d.hand]||'Use held')+' · U';
    if(mushrooms.assets[d.hand])use.textContent=(experience?.source===d.hand&&experience.phase!=='settling'?'Let cabin settle':'Begin cabin breathing')+' · U';
    for(const option of place.options){const spot=kit.storageDestinations[option.value],others=d.storage.spots[option.value].items.filter(id=>id!==d.hand);option.disabled=!d.hand||!spot.accepts.includes(d.hand)||others.length>=spot.capacity;}
    if(place.selectedOptions[0]?.disabled)place.value=[...place.options].find(option=>!option.disabled)?.value||'glovebox';
    place.disabled=!d.hand;leave.disabled=!d.hand||place.selectedOptions[0]?.disabled;
    const loaded=state.tapeNames?.[state.tapeIndex]||'Current cassette',spare=state.tapeNames?.[1-state.tapeIndex]||'Spare cassette';
    tapes.textContent=`In the deck: ${loaded}. Spare: ${spare}.`;
    const memory=d.keepsakes,type=['wallet','receipt','postcard'].includes(d.hand)?d.hand:null,current=type?memory[type]:null;
    pages.hidden=!type;walletManagement.hidden=type!=='wallet';load.hidden=type!=='wallet';remember.hidden=!memory.canRemember;removeRecord.hidden=type==='wallet'||!memory.canForget;
    if(type){caption.textContent=current.count?`${current.index+1} / ${current.count} · ${type==='wallet'?current.entry.title:[current.entry?.place,current.entry?.song||current.entry?.title].filter(Boolean).join(' · ')}${type!=='wallet'?current.back?' · back':' · front':''}`:type==='wallet'?'Add local music to keep real cassettes in this car.':'No stops written yet. Park somewhere and listen to a cassette.';}
    for(const control of pages.querySelectorAll('[data-gb-action="gb.previous"],[data-gb-action="gb.next"]'))control.disabled=!current||current.count<2;
    load.disabled=memory.busy||!current?.entry?.available;walletFiles.disabled=memory.busy||!memory.canImport;remember.disabled=!current?.entry;
    showMix(type==='wallet'?memory.mixtape:null,current?.entry,memory.busy);
    walletRemove.hidden=!memory.canRemove||current?.entry?.source!=='local'||current?.entry?.available===false;walletRemove.disabled=memory.busy;
    const replay=pages.querySelector('[data-gb-action="gb.replay"]');
    replay.hidden=type==='wallet'||!current?.entry?.music?.id;
    replay.disabled=memory.busy;
    const cue=current?.entry?.cue;
    replay.textContent=current?.entry?.music?.source==='radio'?'Tune back in':Number.isFinite(cue)?
      'Hear it again · '+Math.floor(cue/60)+':'+String(Math.floor(cue%60)).padStart(2,'0'):'Hear it again';
    removeRecord.disabled=!current?.entry;
    for(const control of panel.querySelectorAll('.glovebox-items button')){
      const id=control.dataset.gbAction.slice(3),selected=d.hand===id||d.left===id;
      control.classList.toggle('active',selected);control.setAttribute('aria-pressed',String(selected));
      control.disabled=['wallet','receipt','postcard'].includes(id)&&memory.status!=='ready';
      if(mushrooms.assets[id])control.disabled=mushrooms.assets[id].status!=='ready';
      control.replaceChildren();const name=document.createElement('span'),location=document.createElement('small');name.textContent=(selected?'Use ':'Take ')+NAMES[id];location.textContent=(selected?'In hand · home: ':'')+kit.storageDestinations[d.storage.homes[id]].label;control.append(name,location);
    }
  }
  function hover(hit,event){
    tooltip.hidden=!hit||document.body.classList.contains('xr-active');if(tooltip.hidden)return;
    const id=hit.object.userData.action;
    tooltip.textContent=hit.object.userData.label||(id==='glovebox'?'Glovebox · B':id==='gb.tray'?'Put held item away · Q':NAMES[id?.slice(3)]?`${hit.object.userData.heldGloveboxItem?'Use':'Take'} ${NAMES[id.slice(3)]}`:id?.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase())||'Control');
    tooltip.style.left=`${Math.max(8,Math.min(innerWidth-210,event.clientX+15))}px`;tooltip.style.top=`${Math.max(8,Math.min(innerHeight-35,event.clientY+18))}px`;
  }
  update();return{update,hover};
}
