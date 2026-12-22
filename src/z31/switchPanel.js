import './switchPanel.css';

const groups = {
  Drive: [
    ['ignition','Ignition'],['horn','Horn'],['hazards','Hazards'],
    ['lights','Lights'],['wipers','Wipers'],['dimmer','Dash light'],
    ['cruiseDown','− 5 km/h'],['cruise','Cruise'],['cruiseUp','+ 5 km/h'],
    ['cruiseSet','Set speed'],['clockMode','Clock / timer'],['clockReset','Clock reset'],
    ['park','P · Park'],['gearR','R · Reverse'],['gearN','N · Neutral'],
    ['gearD','D · Drive'],['gear2','2 · Second'],['gear1','1 · First']
  ],
  Climate: [
    ['tempDown','Cooler'],['climateAuto','Auto'],['tempUp','Warmer'],
    ['fanOff','Fan off'],['fanLo','Low'],['fanHi','High'],
    ['fan','Cycle fan'],['defrost','Demist'],['recirc','Recirculate'],
    ['ventL','Left vent'],['ventC','Center vent'],['ventR','Right vent']
  ],
  Stereo: [
    ['volDown','Volume −'],['muted','Mute'],['volUp','Volume +'],
    ['tapeRew','Rewind'],['tape','Play / pause'],['tapeFF','Fast forward'],
    ['swapTape','Swap tape'],['band','FM / AM'],['seek','Seek'],
    ['tuneDown','Tune −'],['deckSource','Source'],['tuneUp','Tune +'],
    ['bassDown','Bass −'],['balL','Balance L'],['trebleDown','Treble −'],
    ['bassUp','Bass +'],['balR','Balance R'],['trebleUp','Treble +'],
    ['bodyDown','Seat −'],['bodysonic','Bodysonic'],['bodyUp','Seat +']
  ],
  Cabin: [
    ['doorL','Left door'],['locked','Door lock'],['doorR','Right door'],
    ['windowDriver','Left window'],['mirrorDim','Dim mirror'],['window','Right window'],
    ['ttopL','Left T-top'],['mapLight','Map light'],['ttopR','Right T-top'],
    ['visorL','Left visor'],['visorR','Right visor'],['glovebox','Glovebox']
  ]
};

const readout = {
  Drive:s=>`${s.gear} · Cruise target ${s.targetSpeed} km/h · ${s.dimmer<.65?'Dim':'Bright'} dash`,
  Climate:s=>`${s.setTemp}°F · Fan ${['off','low','medium','high'][s.fan]} · ${s.recirc?'Recirculating':'Fresh air'}`,
  Stereo:s=>`${s.source==='radio'?s.band+' '+s[s.band]:s.tape?'Playing':'Paused'} · Volume ${Math.round(s.volume*100)}% · Bass ${s.bass} / Treble ${s.treble} / Balance ${s.balance} · Seat ${Math.round(s.bodyLevel*100)}%`,
  Cabin:s=>`${s.locked?'Locked':'Unlocked'} · ${s.windowDriver?'Left window open':'Left window shut'} · ${s.window?'Right open':'Right shut'}`
};

export function createSwitchPanel({state,activate,targets}){
  const panel=document.createElement('section');
  panel.id='switches';
  panel.popover='auto';
  panel.setAttribute('aria-label','Car switches');
  panel.innerHTML=`<div class="switch-head">Z31 / SWITCHES <button popovertarget="switches" popovertargetaction="hide">Close · K</button></div>
    <div class="switch-groups">${Object.keys(groups).map(name=>`<button data-group="${name}">${name}</button>`).join('')}</div>
    <output></output><div class="switch-grid"></div>`;
  document.body.append(panel);
  const grid=panel.querySelector('.switch-grid'),status=panel.querySelector('output');
  let group='Drive';
  function update(){
    if(!panel.matches(':popover-open'))return;
    const value=readout[group](state);
    if(status.textContent!==value)status.textContent=value;
    for(const button of grid.children){
      const id=button.dataset.switch;
      const pressed=id==='park'?state.gear==='P':id.startsWith('gear')?state.gear===id.slice(4):
        id==='tape'?state.source==='tape'&&state.tape:state[id];
      if(typeof pressed==='boolean'&&button.getAttribute('aria-pressed')!==String(pressed))button.setAttribute('aria-pressed',String(pressed));
      const label=id==='lights'?['Lights off','Low beam','High beam'][state.lights]:
        id==='wipers'?['Wipers off','Wipers slow','Wipers fast'][state.wipers]:null;
      if(label&&button.textContent!==label)button.textContent=label;
    }
  }
  function select(name){
    group=name;
    for(const button of panel.querySelectorAll('[data-group]'))button.setAttribute('aria-pressed',String(button.dataset.group===group));
    grid.replaceChildren(...groups[group].map(([id,label])=>{
      const button=document.createElement('button');
      button.textContent=label;
      button.dataset.switch=id;
      return button;
    }));
    update();
  }
  select(group);
  panel.addEventListener('toggle',update);
  panel.addEventListener('click',event=>{
    const {group:name,switch:id}=event.target.dataset;
    if(name)select(name);
    if(!id)return;
    targets.find(t=>t.userData.action===id)?.userData.onPress?.();
    activate(id);
    if(id==='glovebox')panel.hidePopover();
    update();
  });
  function handleKey(e,inXR){
    if(e.altKey||e.ctrlKey||e.metaKey||inXR||document.body.classList.contains('at-menu')||e.target.closest('input,textarea,select,[contenteditable="true"],#debug-menu'))return false;
    if(e.code==='KeyK'){
      if(!e.repeat){
        panel.togglePopover();
        if(panel.matches(':popover-open'))panel.querySelector('[data-group][aria-pressed=true]').focus();
      }
      return true;
    }
    return panel.matches(':popover-open')&&(e.code==='Tab'||e.code==='Escape'||(e.code==='Space'&&e.target.matches('button')));
  }
  return {update,handleKey};
}
