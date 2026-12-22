import './afterHours.css';

// The four switches address independent, reversible layers. Starting here
// never changes a drive preset or the remembered position of a physical prop.
export function createAfterHours({score,cabin,vision,settings,notify,wake,refresh}){
  const panel=document.createElement('section');
  panel.id='after-hours';panel.popover='auto';
  panel.setAttribute('aria-label','After hours');
  panel.innerHTML=`
    <div class="ah-top"><span>Midnight / Z31</span><button type="button" data-close aria-label="Close After hours">×</button></div>
    <h2>After hours</h2>
    <p>Choose the way the night feels. Mix any of the four.</p>
    <div class="ah-sides">
      <button data-layer="cannabis"><b>Cannabis</b><small>Warm light, deeper listening</small><span></span></button>
      <button data-layer="mushrooms"><b>Mushrooms</b><small>Breathing leather and vinyl</small><span></span></button>
      <button data-layer="lsd"><b>LSD</b><small>Prismatic sky and neon trails</small><span></span></button>
      <button data-layer="dmt"><b>DMT</b><small>Folding architecture</small><span></span></button>
    </div>
    <label for="ah-depth">Cannabis &amp; LSD intensity <output for="ah-depth">80%</output></label>
    <input id="ah-depth" type="range" min="0" max="100" value="80" step="5">
    <p class="ah-note">Tap again to stop a layer. Tune DMT and mushrooms in Settings.</p>
    <button data-clear>Return to sober <kbd>Z</kbd></button>`;
  document.body.append(panel);
  const opener=document.querySelector('#after-hours-open');
  const buttons=[...panel.querySelectorAll('[data-layer]')];
  const slider=panel.querySelector('input');
  const durations={cannabis:'3 min',lsd:'5 min',mushrooms:'Hold',dmt:'90 sec'};
  const stamp=t=>Math.floor(t/60)+'∶'+String(Math.floor(t%60)).padStart(2,'0');
  function update(){
    if(!panel.matches(':popover-open'))return;
    const {remaining}=score.diagnostics(),shroom=cabin?.journey.snapshot(),trip=vision?.diagnostics();
    for(const button of buttons){
      const id=button.dataset.layer;
      const status=id==='mushrooms'?shroom?.source&&shroom.phase!=='settling'?'Live':null:
        id==='dmt'?trip?.session?stamp(Math.ceil(trip.remaining)):settings.values.dmtMode?'Live':null:
        remaining[id]?stamp(Math.ceil(remaining[id])):null;
      button.setAttribute('aria-pressed',String(!!status));
      button.querySelector('span').textContent=status||durations[id];
      button.disabled=id==='dmt'&&!vision||id==='mushrooms'&&!cabin;
    }
  }
  function clear(){
    settings.set('dmtMode',false);vision?.clear();cabin?.journey.clear();score.clear();
    refresh();update();notify('Sober · the music keeps playing');
  }
  function change(id){
    wake();
    if(id==='mushrooms'){
      const snapshot=cabin.journey.snapshot();
      if(snapshot.source&&snapshot.phase!=='settling')cabin.stop();
      else cabin.use('glowingMushroom');
    }else if(id==='dmt'){
      const active=vision.diagnostics().session||settings.values.dmtMode;
      settings.set('dmtMode',false);
      if(active)vision.cancelSession();else vision.startSession(90);
    }else score.toggle(id);
    refresh();update();
  }
  function toggle(){
    panel.togglePopover();update();
  }
  opener?.addEventListener('click',toggle);
  panel.querySelector('[data-close]').onclick=()=>panel.hidePopover();
  panel.querySelector('[data-clear]').onclick=clear;
  slider.oninput=()=>{score.setDepth(Number(slider.value)/100);panel.querySelector('output').value=slider.value+'%';};
  for(const button of buttons)button.onclick=()=>change(button.dataset.layer);
  return {toggle,clear,update,hide:()=>panel.hidePopover()};
}
