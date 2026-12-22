import {SETTINGS_SCHEMA} from './vibeSettings.js';
import './debugMenu.css';

// Settings / debug drawer (backtick). Traffic stays session-only: every fresh drive starts with
// traffic off unless ?traffic=1. Everything else comes from the vibeSettings schema and is saved
// in this browser. Control ids (#debug-<key>) are used by the browser tests; keep them stable.

// Short chip names and accent colours for the section nav.
const SECTION_STYLE={
  'Drive':['Drive','#e2b98c'],
  'Weather':['Weather','#7fb7ff'],
  'Music reactivity':['Music','#ff5fa8'],
  'Echo City':['Echo','#2be0c1'],
  'MilkDrop':['MilkDrop','#b18cff'],
  'Spectral ribbon':['Silk','#9b8cff'],
  'Equalizer skyline':['Skyline','#ffcf5a'],
  'Open sky':['Sky','#7ad7ff'],
  'Light and architecture':['Light','#f5a35c'],
  'DMT vision':['DMT','#e07bff'],
  'Mushrooms':['Mushrooms','#86e2bd'],
  'What reacts':['Reacts','#8ff0b4'],
  'Bloom and look':['Look','#ffd6a0'],
};
// Which switch a setting needs to have any effect. Dimmed (still editable) while off.
const DEPENDS={
  beatSource:['reactive'],intensity:['reactive'],beatFlash:['reactive'],beatWave:['reactive'],waveSpeed:['reactive'],
  bassGlow:['reactive'],flashDecay:['reactive'],downbeat:['reactive'],sensitivity:['reactive'],bloomPulse:['reactive'],
  signs:['reactive'],windows:['reactive'],billboards:['reactive'],cabinPulse:['reactive'],colourDrift:['reactive'],fogGlow:['reactive'],exposureKick:['reactive'],
  echoPreset:['echoCity'],echoBrightness:['echoCity'],echoIntensity:['echoCity'],echoLead:['echoCity'],echoSpeed:['echoCity'],
  echoDuration:['echoCity'],echoRadius:['echoCity'],echoHue:['echoCity'],echoAuto:['echoCity'],
  echoPulseIntensity:['echoCity','echoAuto'],echoThreshold:['echoCity','echoAuto'],echoSensitivity:['echoCity','echoAuto'],
  milkdropIntensity:['milkdrop'],milkdropPreset:['milkdrop'],
  spectralRibbonIntensity:['spectralRibbon'],spectralRibbonFold:['spectralRibbon'],
  buildingIntensity:['reactiveBuildings'],equalizerHeight:['reactiveBuildings'],
  skyRibbonIntensity:['skyRibbons'],lightMistIntensity:['lightMist'],unfoldingIntensity:['unfoldingCity'],
  dmtEvolution:['dmtMode'],dmtJourneyDuration:['dmtMode'],dmtSpatial:['dmtMode'],
  dmtAudioVolume:['dmtAudio'],dmtResonance:['dmtAudio'],motionBlurStrength:['motionBlur'],
};

export function createDebugMenu({traffic,settings=null,levels=()=>null,onTrafficChange=()=>{},onOpenChange=()=>{}}){
  const menu=document.querySelector('#debug-menu'),button=document.querySelector('#debug-toggle'),
    close=document.querySelector('#close-debug'),checkbox=document.querySelector('#debug-traffic'),status=document.querySelector('#debug-traffic-status');
  const scroller=menu.querySelector('.debug-scroll')||menu,search=menu.querySelector('#debug-search'),nav=menu.querySelector('#debug-nav'),
    empty=menu.querySelector('#debug-empty'),resetAll=menu.querySelector('#debug-reset');
  const controls=new Map(),sections=[],labelOf=new Map();
  let previousFocus=null,meterTimer=0,resetArmed=0;
  const decimals=item=>item.step<.1?2:item.step<1?1:0;
  const format=(item,value)=>(+value).toFixed(decimals(item));
  const pretty=(item,value)=>item.type==='range'?`${format(item,value)}${item.unit?` ${item.unit}`:''}`:item.type==='checkbox'?(value?'on':'off'):(item.options.find(([v])=>v===value)?.[1]??value);
  function element(tag,props={},children=[]){const el=Object.assign(document.createElement(tag),props);el.append(...children);return el;}
  const ICON_RESET='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3M3.5 2.5v2.6h2.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // Every section (the Drive one already exists in the markup) gets the same header and accent.
  function decorate(details,name){
    const [chip,accent]=SECTION_STYLE[name]||[name,'#9fc3c9'];
    details.style.setProperty('--acc',accent);details.classList.add('debug-section');
    const summary=details.querySelector('summary');
    summary.replaceChildren(element('span',{className:'dm-dot'}),element('span',{className:'dm-title',textContent:name}),
      element('span',{className:'dm-badge',hidden:true}),element('span',{className:'dm-chevron',ariaHidden:'true'}));
    const record={name,details,badge:summary.querySelector('.dm-badge'),body:details.querySelector('.debug-body'),rows:[],keys:[]};
    if(nav){
      const chipButton=element('button',{type:'button',className:'dm-chip'},[element('span',{className:'dm-dot'}),chip]);
      chipButton.style.setProperty('--acc',accent);chipButton.title=`Jump to ${name}`;
      chipButton.addEventListener('click',()=>{details.open=true;scroller.scrollTo({top:details.offsetTop-scroller.offsetTop-6,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});setActive(record);});
      record.chip=chipButton;nav.append(chipButton);
    }
    sections.push(record);return record;
  }
  function noteFor(id,text,extra=''){return element('p',{className:`dm-note ${extra}`.trim(),id:`${id}-note`,textContent:text});}

  function buildRow(item,section){
    const id=`debug-${item.key}`,value=settings.values[item.key];
    const reset=element('button',{type:'button',className:'dm-reset',innerHTML:ICON_RESET,title:`Reset to ${pretty(item,item.default)}`});
    reset.setAttribute('aria-label',`Reset ${item.label} to default`);
    reset.addEventListener('click',()=>settings.set(item.key,item.default));
    const label=element('label',{htmlFor:id,className:'dm-name',textContent:item.label});
    let input,row,number=null;
    if(item.type==='checkbox'){
      input=element('input',{type:'checkbox',id,checked:value,className:'dm-switch'});
      row=element('div',{className:'dm-row dm-toggle'},[element('div',{className:'dm-line'},[label,reset,input])]);
      input.addEventListener('change',()=>settings.set(item.key,input.checked));
    }else if(item.type==='select'){
      input=element('select',{id,className:'dm-select'},item.options.map(([v,text])=>element('option',{value:v,textContent:text})));input.value=value;
      row=element('div',{className:'dm-row dm-choice'},[element('div',{className:'dm-line'},[label,reset]),input]);
      input.addEventListener('change',()=>settings.set(item.key,input.value));
    }else{
      input=element('input',{type:'range',id,min:item.min,max:item.max,step:item.step,value,className:'dm-range'});
      number=element('input',{type:'number',className:'dm-value',min:item.min,max:item.max,step:item.step,value:format(item,value)});
      number.setAttribute('aria-label',`${item.label} value`);
      const commit=()=>{const n=Number(number.value);if(number.value===''||!Number.isFinite(n))number.value=format(item,settings.values[item.key]);else{settings.set(item.key,n);number.value=format(item,settings.values[item.key]);}};
      number.addEventListener('change',commit);
      number.addEventListener('keydown',e=>{if(e.key==='Enter'){commit();number.blur();}});
      const valueBox=element('span',{className:'dm-valuebox'},[number,...(item.unit?[element('span',{className:'dm-unit',textContent:item.unit})]:[])]);
      row=element('div',{className:'dm-row dm-slider'},[element('div',{className:'dm-line'},[label,reset,valueBox]),input]);
      input.addEventListener('input',()=>settings.set(item.key,Number(input.value)));
      input.addEventListener('dblclick',()=>settings.set(item.key,item.default));
      input.title=`Default ${pretty(item,item.default)} · double-click to reset`;
    }
    if(item.note){row.append(noteFor(id,item.note));input.setAttribute('aria-describedby',`${id}-note`);}
    row.dataset.key=item.key;row.dataset.search=`${item.label} ${item.note||''} ${section.name}`.toLowerCase();
    controls.set(item.key,{item,input,number,row,reset,section});labelOf.set(item.key,item.label);
    section.rows.push(row);section.keys.push(item.key);section.body.append(row);
  }

  function setFill(control,value){
    const {item,input}=control;
    if(item.type==='range')input.style.setProperty('--fill',`${((value-item.min)/(item.max-item.min)*100).toFixed(2)}%`);
  }
  function refreshRow(key){
    const control=controls.get(key);if(!control)return;
    const value=settings.values[key],modified=value!==control.item.default;
    control.row.classList.toggle('is-modified',modified);control.reset.hidden=!modified;
    setFill(control,value);
  }
  function refreshDependencies(){
    for(const [key,needs] of Object.entries(DEPENDS)){
      const control=controls.get(key);if(!control)continue;
      const off=needs.filter(k=>!settings.values[k]);
      control.row.classList.toggle('is-inactive',off.length>0);
      control.row.title=off.length?`No effect while ${off.map(k=>labelOf.get(k)).join(' and ')} is off`:'';
    }
  }
  function refreshCounts(){
    let total=0;
    for(const section of sections){
      const changed=section.keys.filter(k=>settings.values[k]!==controls.get(k).item.default).length;total+=changed;
      section.badge.hidden=!changed;section.badge.textContent=`${changed} changed`;
      section.chip?.classList.toggle('is-modified',changed>0);
      if(section.resetButton)section.resetButton.classList.toggle('is-idle',!changed);
    }
    if(resetAll&&!resetArmed){resetAll.textContent=total?`Reset all · ${total}`:'Reset all';resetAll.classList.toggle('is-idle',!total);}
    return total;
  }

  if(settings){
    const host=document.querySelector('#debug-settings');
    const existing=new Map([...menu.querySelectorAll('details[data-section]')].map(d=>[d.dataset.section,d]));
    for(const section of SETTINGS_SCHEMA){
      // A section may already exist in the markup (Drive holds the traffic switch).
      let details=existing.get(section.section);
      if(!details){
        details=element('details',{open:section.open},[element('summary'),element('div',{className:'debug-body'})]);
        details.dataset.section=section.section;host.append(details);
      }
      const record=decorate(details,section.section);
      for(const row of record.body.querySelectorAll('.dm-row'))record.rows.push(row);
      for(const item of section.items)buildRow(item,record);
      // Accessible name stays "Reset <section>" (tests click "Reset Echo City").
      const sectionReset=element('button',{type:'button',className:'dm-section-reset',innerHTML:`${ICON_RESET}<span>Reset section</span>`});
      sectionReset.setAttribute('aria-label',`Reset ${section.section}`);
      sectionReset.addEventListener('click',()=>{for(const item of section.items)settings.set(item.key,item.default);});
      record.resetButton=sectionReset;record.body.append(element('div',{className:'dm-section-foot'},[sectionReset]));
    }
    for(const key of controls.keys())refreshRow(key);
    refreshDependencies();refreshCounts();
    settings.onChange((key,value)=>{
      const control=controls.get(key);if(!control)return;
      if(control.item.type==='checkbox')control.input.checked=value;else control.input.value=value;
      if(control.number&&document.activeElement!==control.number)control.number.value=format(control.item,value);
      refreshRow(key);refreshDependencies();refreshCounts();
    });
    resetAll?.addEventListener('click',()=>{
      const total=refreshCounts();if(!total)return;
      if(!resetArmed){
        resetArmed=setTimeout(()=>{resetArmed=0;resetAll.classList.remove('is-armed');refreshCounts();},3200);
        resetAll.classList.add('is-armed');resetAll.textContent=`Confirm reset of ${total}`;return;
      }
      clearTimeout(resetArmed);resetArmed=0;resetAll.classList.remove('is-armed');settings.reset();refreshCounts();
    });
  }else{
    for(const details of menu.querySelectorAll('details[data-section]')){
      const record=decorate(details,details.dataset.section);
      for(const row of record.body.querySelectorAll('.dm-row'))record.rows.push(row);
    }
  }

  // Section nav follows the scroll position.
  function setActive(record){for(const s of sections)s.chip?.classList.toggle('is-active',s===record);record?.chip?.scrollIntoView?.({block:'nearest',inline:'nearest'});}
  let spyFrame=0;
  scroller.addEventListener('scroll',()=>{
    if(spyFrame)return;
    spyFrame=requestAnimationFrame(()=>{
      spyFrame=0;const top=scroller.getBoundingClientRect().top+40;
      let current=sections[0];
      for(const s of sections){if(s.details.hidden)continue;if(s.details.getBoundingClientRect().top<=top)current=s;}
      if(scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2)current=sections.filter(s=>!s.details.hidden).at(-1)||current;
      if(!current?.chip?.classList.contains('is-active'))setActive(current);
    });
  },{passive:true});
  setActive(sections[0]);

  // Search filters rows by label, note and section, opening matching sections.
  function applySearch(){
    const q=(search?.value||'').trim().toLowerCase(),terms=q.split(/\s+/).filter(Boolean);
    let any=false;
    for(const s of sections){
      if(!terms.length){
        for(const row of s.rows)row.hidden=false;
        s.details.hidden=false;s.chip&&(s.chip.hidden=false);
        if(s.details.dataset.wasOpen!==undefined){s.details.open=s.details.dataset.wasOpen==='1';delete s.details.dataset.wasOpen;}
        any=true;continue;
      }
      if(s.details.dataset.wasOpen===undefined)s.details.dataset.wasOpen=s.details.open?'1':'0';
      let hits=0;
      for(const row of s.rows){const text=row.dataset.search||row.textContent.toLowerCase();const hit=terms.every(t=>text.includes(t));row.hidden=!hit;hits+=hit;}
      s.details.hidden=!hits;s.details.open=hits>0;s.chip&&(s.chip.hidden=!hits);any||=hits>0;
    }
    menu.classList.toggle('is-searching',terms.length>0);
    if(empty)empty.hidden=any;
  }
  search?.addEventListener('input',applySearch);

  const meter=document.querySelector('#debug-meter');
  const bars=meter?Object.fromEntries(['bass','beat','ring'].map(k=>[k,meter.querySelector(`[data-level="${k}"] i`)])):{};
  const meterText=meter?.querySelector('.debug-meter-text');
  function drawMeter(){
    if(menu.hidden||!meter)return;
    const info=levels();
    if(info){
      for(const k of ['bass','beat','ring'])if(bars[k])bars[k].style.transform=`scaleX(${Math.min(1,info[k]||0).toFixed(3)})`;
      const state=info.source==='off'?'off':info.source==='none'?'waiting':'live';
      const text=state==='off'?'Reactive lights off':state==='waiting'?'Waiting for music · play the tape or radio':`${info.source==='song'?'Song beat grid':'Live audio'} · ${info.beats} beats${info.bpm?` · ${info.bpm} BPM`:''}`;
      if(meter.dataset.state!==state)meter.dataset.state=state;
      if(meterText.textContent!==text)meterText.textContent=text;
    }
    meterTimer=requestAnimationFrame(drawMeter);
  }

  function sync(){
    checkbox.disabled=!traffic;checkbox.checked=!!traffic?.enabled;
    checkbox.closest('.dm-row')?.classList.toggle('is-inactive',!traffic);
    status.textContent=traffic?(traffic.enabled?'Traffic is on, including car collisions.':'The road is clear of other cars.'):'Traffic is unavailable in this scene.';
    status.dataset.on=traffic?.enabled?'1':'0';
  }
  function setOpen(open){
    if(open===!menu.hidden)return;
    menu.hidden=!open;button.setAttribute('aria-expanded',String(open));onOpenChange(open);
    if(open){previousFocus=document.activeElement;sync();menu.focus({preventScroll:true});cancelAnimationFrame(meterTimer);drawMeter();}
    else{cancelAnimationFrame(meterTimer);if(previousFocus?.isConnected)previousFocus.focus();}
  }
  function setTrafficEnabled(value){
    if(!traffic)return;
    traffic.setEnabled(value);sync();onTrafficChange(traffic.enabled);
  }
  button.addEventListener('click',()=>setOpen(menu.hidden));close.addEventListener('click',()=>setOpen(false));
  checkbox.addEventListener('change',()=>setTrafficEnabled(checkbox.checked));sync();
  function handleKeydown(event){
    const inSearch=event.target===search;
    const editing=!inSearch&&event.target?.closest?.('textarea,select,input:not([type="checkbox"]):not([type="range"]),[contenteditable]:not([contenteditable="false"])');
    const plain=!event.ctrlKey&&!event.metaKey&&!event.altKey;
    if(event.code==='Backquote'&&!editing&&plain){
      event.preventDefault();if(!event.repeat)setOpen(menu.hidden);return true;
    }
    if(event.code==='Escape'&&!menu.hidden){
      event.preventDefault();
      if(inSearch&&search.value){search.value='';applySearch();}else setOpen(false);
      return true;
    }
    // "/" jumps to search while the drawer is open.
    if(event.key==='/'&&!menu.hidden&&!editing&&!inSearch&&plain&&search){event.preventDefault();search.focus();search.select();return true;}
    return false;
  }
  return{setOpen,setTrafficEnabled,handleKeydown};
}
