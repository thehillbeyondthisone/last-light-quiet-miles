import './coastRituals.css';

// These are invitations available while stopped, rather than a second driving HUD.
export function createCoastRituals({state,activate,kit,selectRoute,getRoute=()=>state.journeyRoute,enterParked,isReady=()=>true,canLeaveBay=()=>false}){
  const entry=document.createElement('button');
  entry.id='settle-in';entry.type='button';entry.textContent='Settle into the car';
  entry.title='Take the seat without starting the engine or cruise';
  document.querySelector('#drive').before(entry);
  entry.addEventListener('click',()=>{
    if(!isReady())return;
    document.body.classList.remove('song-arrival');document.body.classList.add('ui-hidden');
    document.querySelector('#hide-ui').textContent='Show controls';
    document.activeElement?.blur();
    enterParked();
  });

  const card=document.createElement('section');card.id='bay-rest';card.hidden=true;
  card.setAttribute('aria-label','Bay Rest listening stop');
  card.innerHTML=`<div class="bay-rest-heading"><span>BAY REST / AFTER HOURS</span><button type="button" data-rest="dismiss" aria-label="Put away Bay Rest invitation">×</button></div>
    <h2>Stay for the next song.</h2>
    <p>The engine can rest. Open a window and watch the water.
      <button type="button" data-rest="horn" hidden>Honk at the ferry · F</button></p>
    <div class="bay-rest-actions">
      <button type="button" data-rest="ignition"></button><button type="button" data-rest="tape"></button>
      <button type="button" data-rest="window"></button><button type="button" data-rest="map">Open road book</button>
      <button type="button" data-rest="wallet">Pick a cassette</button><button type="button" data-rest="mix">After hours · X</button>
      <button type="button" data-rest="ferryRadio">Last Ferry · 90.1 FM</button>
      <button type="button" data-rest="depart" hidden>Pull out &amp; cruise</button>
    </div>
    <p class="bay-rest-note" id="bay-rest-note"></p>
    <fieldset><legend>At the next fork</legend><button type="button" data-rest="highway">Expressway</button><button type="button" data-rest="city">Local harbor</button></fieldset>`;
  document.body.append(card);
  let dismissed=false,wasAvailable=false;
  const controls=Object.fromEntries([...card.querySelectorAll('[data-rest]')].map(b=>[b.dataset.rest,b]));
  card.addEventListener('click',event=>{
    const action=event.target.closest('[data-rest]')?.dataset.rest;
    if(!action)return;
    if(action==='dismiss'){dismissed=true;card.hidden=true;return;}
    if(action==='depart'){
      if(!canLeaveBay())return;
      if(!state.ignition)activate('ignition');
      if(!state.cruise)activate('cruise');
      card.hidden=true;return;
    }
    if(action==='highway'||action==='city'){selectRoute(action);return;}
    if(action==='mix'){document.querySelector('#after-hours-open')?.click();return;}
    if(action==='wallet'){
      if(!state.glovebox)activate('glovebox');
      if(kit?.diagnostics().hand!=='wallet')activate('gb.wallet');
      if(!kit?.diagnostics().keepsakes.wallet.open)activate('gb.use');
      return;
    }
    if(action==='map'){
      if(!state.glovebox)activate('glovebox');
      if(kit?.diagnostics().hand!=='map')activate('gb.map');
      if((kit?.diagnostics().mapOpen??0)<.1)activate('gb.use');
      return;
    }
    activate(action);
  });
  function update(book={}){
    entry.disabled=!isReady();
    const available=!!book.stop?.available;
    if(!available&&wasAvailable)dismissed=false;
    wasAvailable=available;
    card.hidden=!available||dismissed||state.glovebox;
    controls.ignition.textContent=state.ignition?'Quiet the engine':'Start the engine';
    controls.tape.textContent=state.source==='tape'&&state.tape?'Pause cassette':'Play cassette';
    controls.ferryRadio.setAttribute('aria-pressed',String(state.source==='radio'&&state.band==='FM'&&state.FM===90.1));
    controls.depart.hidden=!available||!canLeaveBay();
    controls.horn.hidden=!state.ferryInRange;
    controls.window.textContent=state.window?'Close passenger window':'Lower passenger window';
    for(const route of ['highway','city'])controls[route].setAttribute('aria-pressed',String(getRoute()===route));
    const note=book.stop?.listeningSeconds>=3?'Your listening slip is in the glovebox. Use it to hear this passage again.':
      book.stop?.remembered?'This stop is marked in your road book.':'Your road book keeps the places you stop and the music you bring.';
    card.querySelector('#bay-rest-note').textContent=note;
  }
  update();return{update,entry,card};
}
