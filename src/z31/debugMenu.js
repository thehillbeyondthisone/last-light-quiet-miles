import {SETTINGS_SCHEMA} from './vibeSettings.js';

// Settings / debug panel (backtick). Traffic stays session-only: every fresh drive starts with
// traffic off unless ?traffic=1. Everything else comes from the vibeSettings schema and is saved
// in this browser.
export function createDebugMenu({traffic,settings=null,levels=()=>null,onTrafficChange=()=>{},onOpenChange=()=>{}}){
  const menu=document.querySelector('#debug-menu'),button=document.querySelector('#debug-toggle'),
    close=document.querySelector('#close-debug'),checkbox=document.querySelector('#debug-traffic'),status=document.querySelector('#debug-traffic-status');
  const controls=new Map();
  let previousFocus=null,meterTimer=0;
  const format=(item,value)=>item.type==='range'?`${(+value).toFixed(item.step<.1?2:item.step<1?1:0)}${item.unit?` ${item.unit}`:''}`:'';
  function element(tag,props={},children=[]){const el=Object.assign(document.createElement(tag),props);el.append(...children);return el;}

  if(settings){
    const host=document.querySelector('#debug-settings');
    for(const section of SETTINGS_SCHEMA){
      // A section may already exist in the markup (Drive holds the traffic switch).
      let body=menu.querySelector(`[data-section="${section.section}"] .debug-body`);
      if(!body){
        body=element('div',{className:'debug-body'});
        const details=element('details',{className:'debug-section',open:section.open},[element('summary',{textContent:section.section}),body]);
        details.dataset.section=section.section;host.append(details);
      }
      for(const item of section.items){
        const id=`debug-${item.key}`,value=settings.values[item.key];
        let input,row;
        if(item.type==='checkbox'){
          input=element('input',{type:'checkbox',id,checked:value});
          row=element('label',{className:'debug-option'},[input,item.label]);
          input.addEventListener('change',()=>settings.set(item.key,input.checked));
        }else if(item.type==='select'){
          input=element('select',{id},item.options.map(([v,text])=>element('option',{value:v,textContent:text})));input.value=value;
          row=element('label',{className:'debug-row debug-select',htmlFor:id},[element('span',{textContent:item.label}),input]);
          input.addEventListener('change',()=>settings.set(item.key,input.value));
        }else{
          input=element('input',{type:'range',id,min:item.min,max:item.max,step:item.step,value});
          const output=element('output',{htmlFor:id,textContent:format(item,value)});
          row=element('div',{className:'debug-row debug-range'},[element('label',{htmlFor:id,textContent:item.label}),output,input]);
          input.addEventListener('input',()=>settings.set(item.key,Number(input.value)));
          input.addEventListener('dblclick',()=>settings.set(item.key,item.default));
          controls.set(`${item.key}:output`,output);
        }
        input.title=item.type==='range'?`Default ${format(item,item.default)} · double-click to reset`:'';
        controls.set(item.key,{item,input});body.append(row);
        if(item.note)body.append(element('p',{className:'debug-note',textContent:item.note}));
      }
      if(section.section==='Echo City'){
        const reset=element('button',{textContent:'Reset Echo City',type:'button'});
        reset.addEventListener('click',()=>{for(const item of section.items)settings.set(item.key,item.default);});body.append(reset);
      }
    }
    settings.onChange((key,value)=>{
      const control=controls.get(key);if(!control)return;
      if(control.item.type==='checkbox')control.input.checked=value;else control.input.value=value;
      const output=controls.get(`${key}:output`);if(output)output.textContent=format(control.item,value);
    });
    document.querySelector('#debug-reset')?.addEventListener('click',()=>settings.reset());
  }

  const meter=document.querySelector('#debug-meter');
  const bars=meter?Object.fromEntries(['bass','beat','ring'].map(k=>[k,meter.querySelector(`[data-level="${k}"] i`)])):{};
  const meterText=meter?.querySelector('.debug-meter-text');
  function drawMeter(){
    if(menu.hidden||!meter)return;
    const info=levels();
    if(info){
      for(const k of ['bass','beat','ring'])if(bars[k])bars[k].style.transform=`scaleX(${Math.min(1,info[k]||0).toFixed(3)})`;
      const text=info.source==='off'?'Reactive lights off':info.source==='none'?'Waiting for music · play the tape or radio':`${info.source==='song'?'Song beat grid':'Live audio'} · ${info.beats} beats${info.bpm?` · ${info.bpm} BPM`:''}`;
      if(meterText.textContent!==text)meterText.textContent=text;
    }
    meterTimer=requestAnimationFrame(drawMeter);
  }

  function sync(){
    checkbox.disabled=!traffic;checkbox.checked=!!traffic?.enabled;
    status.textContent=traffic?(traffic.enabled?'Traffic is on, including car collisions.':'Traffic is off. The road is clear of other cars.'):'Traffic is unavailable in this scene.';
  }
  function setOpen(open){
    if(open===!menu.hidden)return;
    menu.hidden=!open;button.setAttribute('aria-expanded',String(open));onOpenChange(open);
    if(open){previousFocus=document.activeElement;sync();(checkbox.disabled?close:checkbox).focus();cancelAnimationFrame(meterTimer);drawMeter();}
    else{cancelAnimationFrame(meterTimer);if(previousFocus?.isConnected)previousFocus.focus();}
  }
  function setTrafficEnabled(value){
    if(!traffic)return;
    traffic.setEnabled(value);sync();onTrafficChange(traffic.enabled);
  }
  button.addEventListener('click',()=>setOpen(menu.hidden));close.addEventListener('click',()=>setOpen(false));
  checkbox.addEventListener('change',()=>setTrafficEnabled(checkbox.checked));sync();
  function handleKeydown(event){
    const editing=event.target?.closest?.('textarea,select,input:not([type="checkbox"]):not([type="range"]),[contenteditable]:not([contenteditable="false"])');
    if(event.code==='Backquote'&&!editing&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
      event.preventDefault();if(!event.repeat)setOpen(menu.hidden);return true;
    }
    if(event.code==='Escape'&&!menu.hidden){event.preventDefault();setOpen(false);return true;}
    return false;
  }
  return{setOpen,setTrafficEnabled,handleKeydown};
}
