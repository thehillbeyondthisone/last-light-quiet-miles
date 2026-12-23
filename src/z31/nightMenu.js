// This module also runs in the tiny entry chunk. Keep it free of renderer imports.
import {PUBLIC_BUILD} from '../platform/publicBuild.js';
const routes=[
  {id:'nsane',scene:'journey',region:'Side A  /  Slopgott',name:'NSANE (REDUX)',distance:'3:58 cassette',tag:'Play side A'},
  {id:'journey',scene:'journey',region:'Coastal expressway',name:'Midnight Coast',distance:'4.51 / 2.58 km',tag:'Free drive'},
  {id:'yokohama',scene:'yokohama',region:'Yokohama  /  横浜',name:'Waterfront circuit',distance:'3.52 km loop',tag:'Harbor'},
  {id:'bridge',scene:'yokohama',region:'Yokohama  /  横浜',name:'International Bridge',distance:'3.52 km loop',start:'international-bridge',tag:'Crossing'},
  {id:'shops',scene:'yokohama',region:'Yokohama  /  横浜',name:'Kaigan-dori',distance:'3.52 km loop',start:'kaigan-dori',tag:'Shops'},
  {id:'east-port',scene:'east-port',region:'Harbor district',name:'East Port',distance:'170 m main street'},
  {id:'upstream',scene:'upstream',region:'Neon district',name:'Original Alley',distance:'339 m main street'},
  {id:'procedural',scene:'procedural',region:'Test track',name:'Prototype loop',distance:'Free drive'}
].filter(route=>!PUBLIC_BUILD||!['nsane','upstream'].includes(route.id));
const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const routeId=query.get('drive')==='nsane'?'nsane':
  routes.find(r=>r.scene===query.get('scene')&&r.start===query.get('start'))?.id||query.get('scene');
const current=routes.find(r=>r.id===routeId)||routes.find(r=>r.id===(PUBLIC_BUILD?'journey':'upstream'));
const cabin=query.get('car')==='master'?'master':'original';
if(PUBLIC_BUILD)document.querySelectorAll('a[href*="materials.html"]').forEach(link=>{link.hidden=true;link.style.display='none';});
const names={routes:'Select route',settings:'Settings',controls:'Controls',confirm:'Leave this drive?'};
const previews={
  bridge:'yokohama-bridge.jpg',shops:'yokohama-shops.jpg',yokohama:'yokohama-city.jpg',
  journey:'coast.png',nsane:'nsane.png','east-port':'east-port.png',upstream:'upstream.png'
};
const saved=key=>{try{return localStorage.getItem('z31.front.'+key);}catch{return null;}};
const save=(key,value)=>{try{localStorage.setItem('z31.front.'+key,String(value));}catch{/* Storage disabled. */}};

function routeURL(route,car){
  const url=new URL(location.href);
  for(const key of ['drive','scene','start','car'])url.searchParams.delete(key);
  if(route.id==='nsane')url.searchParams.set('drive','nsane');
  else url.searchParams.set('scene',route.scene);
  if(route.start)url.searchParams.set('start',route.start);
  if(car==='master')url.searchParams.set('car','master');
  return url;
}

export function showDestination(route=current,car=cabin){
  $('night-region').textContent=route.region;
  $('night-destination').textContent=route.name;
  $('night-detail').textContent=route.distance+'   ·   '+(car==='master'?'1984 Anniversary':'Original cabin');
  const file=$('night-shell').dataset.page==='routes'&&previews[route.id];
  const preview=$('night-preview');
  preview.hidden=!file;
  if(file)preview.src='/launcher/'+file;
  $('map-credit').hidden=route.scene!=='yokohama';
}

function menuSounds(){
  const button=$('night-sound');
  let enabled=saved('sounds')!=='off',ctx;
  function cue(action='step'){
    if(!enabled||!window.AudioContext)return;
    try{
      ctx??=new AudioContext();
      if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
      const tones=action==='accept'?[554,831]:action==='back'?[370]:[659];
      const t=ctx.currentTime;
      tones.forEach((f,i)=>{
        const oscillator=ctx.createOscillator(),amp=ctx.createGain(),start=t+i*.064;
        oscillator.type='sine';oscillator.frequency.value=f;
        amp.gain.setValueAtTime(.0001,start);
        amp.gain.exponentialRampToValueAtTime(.034,start+.006);
        amp.gain.exponentialRampToValueAtTime(.0001,start+(action==='step'?.07:.24));
        oscillator.connect(amp);amp.connect(ctx.destination);
        oscillator.start(start);oscillator.stop(start+.26);
      });
    }catch{/* A missing audio device must never trap the player in a menu. */}
  }
  button.setAttribute('aria-pressed',String(enabled));
  button.onclick=()=>{
    enabled=!enabled;
    button.setAttribute('aria-pressed',String(enabled));save('sounds',enabled?'on':'off');cue('accept');
  };
  return cue;
}

// Move the existing action buttons into the title. Their gesture handlers
// (especially WebXR and tape playback) must run on the original click.
function borrow(button,container,label){
  const marker=document.createComment('cockpit control');
  const text=button.textContent,title=button.title;
  button.before(marker);
  container.append(button);
  if(label){button.textContent=label;button.title=label;}
  return ()=>{
    marker.replaceWith(button);
    if(label){button.textContent=text;button.title=title;}
  };
}

export function createNightMenu({state,audio,renderer,settings,keys,resetInput,enterParked,parkAtBay}){
  const shell=$('night-shell'),main=$('night-main'),sub=$('night-sub');
  const drive=$('drive'),hide=$('hide-ui'),vr=$('enter-vr'),car=$('night-car');
  const cue=menuSounds(),restore=[],outside=[];
  let paused=false,ready=false,selected=current,focusItem,confirmAction,returnPage;
  const isOpen=()=>!shell.hidden;
  const view=()=>shell.dataset.page;
  const visibleButtons=()=>[...main.querySelectorAll('button')].filter(b=>b.getClientRects().length&&!b.disabled);
  function setCurrent(item,focus=false){
    if(!item)return;
    main.querySelector('.night-current')?.classList.remove('night-current');
    item.classList.add('night-current');
    if(focus&&document.activeElement!==item)item.focus({preventScroll:true});
    if(focus)item.scrollIntoView({block:'nearest'});
  }
  function setModal(open){
    if(open){
      for(const node of document.body.children){
        if(node===shell||node.id==='map-credit'||node.inert||node.tagName==='SCRIPT')continue;
        node.inert=true;outside.push(node);
      }
    }else for(const node of outside.splice(0))node.inert=false;
    if(open){$('switches')?.hidePopover();$('after-hours')?.hidePopover();}
    document.body.classList.toggle('at-menu',open);
    shell.hidden=!open;
    keys.clear();
  }
  const archive=document.createElement('details');
  archive.innerHTML='<summary>Early experiments</summary>';
  function selectRoute(choice){
    if(archive.querySelector('[data-route="'+choice.id+'"]'))archive.open=true;
    selected=choice;
    for(const button of $('night-choices').querySelectorAll('[data-route]'))button.setAttribute('aria-pressed',String(button.dataset.route===selected.id));
    const same=selected===current&&car.value===cabin;
    $('night-apply').textContent=same?(paused?'Resume drive':'Start night drive'):'Load route';
    showDestination(selected,car.value);
  }
  const coast=$('night-coast'),city=$('night-city');
  for(const route of routes){
    const button=document.createElement('button');
    button.textContent=route.name;button.dataset.route=route.id;
    if(route.tag){
      const tag=document.createElement('small');tag.textContent=route.tag;
      tag.setAttribute('aria-hidden','true');button.append(tag);
    }
    button.onclick=()=>{selectRoute(route);cue();};
    (route.scene==='journey'?coast:route.scene==='yokohama'?city:archive).append(button);
  }
  $('night-choices').append(archive);
  car.onchange=()=>selectRoute(selected);
  function page(name,focus=true){
    shell.dataset.page=name;
    main.hidden=name!=='main';sub.hidden=!main.hidden;
    for(const key in names)$('night-'+key).hidden=key!==name;
    $('night-bridge').hidden=paused||name!=='main'||current.id!=='yokohama';
    $('night-bay').hidden=paused||name!=='main'||!parkAtBay;
    $('night-bridge').href=routeURL(routes.find(route=>route.id==='bridge'),cabin).href;
    $('night-heading').textContent=names[name]||'';
    document.querySelector('.night-keys b').textContent=name==='main'?(paused?'Resume':'Cockpit'):'Back';
    showDestination();
    if(name==='main'){
      setCurrent(focusItem||visibleButtons()[0],focus);
      return;
    }
    if(name==='routes'){car.value=cabin;selectRoute(current);}
    if(name==='settings')readSettings();
    sub.scrollTop=0;
    const first=name==='routes'?$('night-choices').querySelector('[aria-pressed="true"]'):
      name==='settings'?$('night-quality'):name==='confirm'?$('night-no'):$('night-back');
    first.focus({preventScroll:true});
    first.scrollIntoView({block:'nearest'});
  }
  function confirm(text,label,action){
    returnPage=view();confirmAction=action;
    $('night-warning').textContent=text;
    $('night-yes').textContent=label;
    page('confirm');
  }
  function back(){
    cue('back');
    if(view()==='confirm'){page(returnPage);return;}
    if(view()!=='main'){page('main');return;}
    if(paused)resume();else park.click();
  }
  function exitTitle(){
    if(!isOpen()||paused)return;
    for(const fn of restore.splice(0))fn();
    showDestination();
    document.dispatchEvent(new Event('night-depart'));
    setModal(false);
    focusItem=null;
    document.activeElement?.blur();
  }
  function pause(){
    if(!ready||isOpen()||renderer.xr.isPresenting)return;
    document.activeElement?.blur();
    paused=true;resetInput();audio.pauseForMenu(true);
    shell.classList.add('is-paused');
    $('night-restart').hidden=$('night-resume').hidden=false;
    setModal(true);
    focusItem=$('night-resume');
    page('main',false);
    $('night-detail').textContent=(state.travel/1000).toFixed(2)+' km driven   ·   '+Math.round(Math.abs(state.speed))+' km/h';
  }
  function resume(){
    if(!paused)return;
    setModal(false);resetInput();paused=false;
    document.activeElement?.blur();
    audio.pauseForMenu(false);
  }
  const park=$('settle-in')||hide;
  $('night-bay').onclick=()=>{
    if(!ready||paused||!isOpen()||!parkAtBay)return;
    parkAtBay();park.click();
  };
  const mushroomPreset=button=>({
    mushroomWarp:Number(button.value)/100,mushroomColor:Number(button.value)/100,
    mushroomTiming:Number(button.dataset.timing),mushroomDrift:Number(button.dataset.drift)
  });
  function readSettings(){
    $('night-quality').value=$('quality').value;
    $('night-rain').value=state.rain?settings.values.rainAmount:0;
    $('night-audio').value=state.muted?'0':'1';
    $('night-volume').value=Math.round(state.volume*100);
    $('night-wiper').value=String(state.wipers);
    $('night-eye').value=Math.round($('eye-height').value*100);
    $('night-dmt').value=Math.round(settings.values.dmtIntensity*100);
    $('night-mushroom-warp').value=Math.round(settings.values.mushroomWarp*100);
    $('night-mushroom-color').value=Math.round(settings.values.mushroomColor*100);
    $('night-mushroom-timing').value=settings.values.mushroomTiming;
    $('night-mushroom-drift').value=settings.values.mushroomDrift;
    for(const button of $('mushroom-presets').children){
      const selected=Object.entries(mushroomPreset(button)).every(([key,value])=>settings.values[key]===value);
      button.setAttribute('aria-pressed',String(selected));
    }
    for(const key of ['rain','eye','volume','dmt','mushroom-warp','mushroom-color','mushroom-timing','mushroom-drift']){
      const id='night-'+key;
      document.querySelector('output[for="'+id+'"]').textContent=$(id).value+(key==='eye'?' cm':'%');
    }
  }
  function relay(id,value,type='input'){
    $(id).value=value;
    $(id).dispatchEvent(new Event(type,{bubbles:true}));
  }
  $('mushroom-presets').addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button)return;
    for(const [key,value] of Object.entries(mushroomPreset(button)))settings.set(key,value);
    readSettings();
  });
  $('night-settings').addEventListener('input',e=>{
    const {id,value}=e.target;
    switch(id){
      case 'night-quality':relay('quality',value,'change');save('effects',value);break;
      case 'night-volume':state.volume=Number(value)/100;save('volume',state.volume);break;
      case 'night-audio':state.muted=value==='0';save('muted',state.muted);break;
      case 'night-wiper':state.wipers=Number(value);save('wipers',value);break;
      case 'night-eye':relay('eye-height',Number(value)/100);save('eye-'+cabin,value);break;
      case 'night-dmt':settings.set('dmtIntensity',Number(value)/100);break;
      case 'night-mushroom-warp':settings.set('mushroomWarp',Number(value)/100);break;
      case 'night-mushroom-color':settings.set('mushroomColor',Number(value)/100);break;
      case 'night-mushroom-timing':settings.set('mushroomTiming',Number(value));break;
      case 'night-mushroom-drift':settings.set('mushroomDrift',Number(value));break;
      case 'night-rain':
        // Don't initialize the engine audio graph from a weather slider.
        state.rain=Number(value)>0;
        settings.set('rainAmount',Number(value));break;
    }
    readSettings();
  });
  function applyPreferences(){
    if(saved('effects')==='low')relay('quality','low','change');
    const volume=saved('volume'),wipers=saved('wipers'),eye=saved('eye-'+cabin);
    if(volume!==null&&Number(volume)>=0&&Number(volume)<=1)state.volume=Number(volume);
    if(['0','1','2'].includes(wipers))state.wipers=Number(wipers);
    if(Number(eye)>=96&&Number(eye)<=132)relay('eye-height',Number(eye)/100);
    if(saved('muted')==='true')state.muted=true;
    $('night-quality').options[0].textContent=$('quality').options[0].textContent;
  }
  $('quality').addEventListener('change',e=>save('effects',e.target.value));
  $('eye-height').addEventListener('input',e=>save('eye-'+cabin,Math.round(Number(e.target.value)*100)));
  $('mute').addEventListener('click',()=>save('muted',state.muted));
  $('night-apply').onclick=()=>{
    if(selected===current&&car.value===cabin){if(paused)resume();else drive.click();return;}
    const dest=routeURL(selected,car.value);
    const go=()=>location.assign(dest.href);
    if(paused)confirm('Loading another route will end this drive.','Load route',go);
    else go();
  };
  $('night-yes').onclick=()=>confirmAction?.();
  $('night-no').onclick=$('night-back').onclick=back;
  $('night-pause').onclick=pause;
  $('night-resume').onclick=resume;
  $('night-restart').onclick=()=>confirm('Return to the start of this route and reset the car.','Restart',()=>location.reload());
  shell.querySelector('.night-garage').addEventListener('click',e=>{
    if(!paused||e.ctrlKey||e.metaKey||e.shiftKey)return;
    e.preventDefault();
    confirm('Returning to the garage will end this drive.','Leave drive',()=>location.assign('/launcher.html'));
  });
  main.addEventListener('pointerover',e=>{
    const item=e.target.closest('button');if(item)setCurrent(item);
  });
  main.addEventListener('focusin',e=>setCurrent(e.target.closest('button')));
  main.addEventListener('click',e=>{
    const item=e.target.closest('button');
    if(!item)return;
    if(item.dataset.nightPage){focusItem=item;page(item.dataset.nightPage);}
    cue('accept');
  });
  function onReady(){
    ready=true;
    $('night-loading').hidden=true;
    applyPreferences();
    if(query.get('view')==='cockpit'||query.get('pipeline')==='1'){
      document.dispatchEvent(new Event('night-depart'));setModal(false);return;
    }
    restore.push(borrow(drive,$('night-play')),borrow(park,$('night-park'),'Sit in cockpit'));
    restore.push(borrow(vr,$('night-vr')));
    // If no headset is connected, the runtime checker remains in the cockpit.
    const refreshVR=()=>{$('night-vr').hidden=vr.textContent!=='Enter VR';};
    refreshVR();
    const observer=new MutationObserver(refreshVR);
    observer.observe(vr,{childList:true});restore.push(()=>observer.disconnect());
    setModal(true);
    page('main',false);
  }
  document.addEventListener('night-ready',onReady,{once:true});
  drive.addEventListener('click',()=>{
    if(!isOpen())return;
    cue('accept');exitTitle();
  },{capture:true});
  park.addEventListener('click',()=>{
    if(!isOpen())return;
    cue('accept');exitTitle();
    if(park===hide)enterParked();
  },{capture:true});
  renderer.xr.addEventListener('sessionstart',()=>{if(paused)resume();else exitTitle();});
  // Pause owns the input stream while the drive is covered. Other dialogs
  // retain their own Escape handling, including the weather and tuning panels.
  window.addEventListener('keydown',e=>{
    if(renderer.xr.isPresenting||e.altKey||e.metaKey||e.ctrlKey)return;
    if(!isOpen()){
      if(e.code==='Escape'&&document.querySelector('#switches:popover-open,#after-hours:popover-open'))return;
      if(e.code==='Escape'&&!e.repeat&&$('debug-menu').hidden&&$('weather-panel').hidden&&$('help').hidden){
        e.preventDefault();e.stopImmediatePropagation();pause();
      }
      return;
    }
    e.stopImmediatePropagation();
    if(!ready)return;
    if(e.code==='Escape'){
      e.preventDefault();
      if(!e.repeat)back();
      return;
    }
    if(e.code==='Tab'){
      const tabbable=[...shell.querySelectorAll('button,a[href],input,select,summary')].filter(el=>!el.disabled&&el.getClientRects().length);
      const i=tabbable.indexOf(document.activeElement);
      const next=i<0?(e.shiftKey?tabbable.length-1:0):(i+tabbable.length+(e.shiftKey?-1:1))%tabbable.length;
      e.preventDefault();tabbable[next]?.focus();
      return;
    }
    if(e.target.matches('select,input'))return;
    if(view()==='main'){
      const items=visibleButtons(),item=main.querySelector('.night-current');
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        setCurrent(items[(items.indexOf(item)+items.length+(e.key==='ArrowDown'?1:-1))%items.length],true);
        cue();
      }else if(e.key==='Enter'&&!e.target.closest('a,.night-top')){
        e.preventDefault();if(!e.repeat)item?.click();
      }
    }else if(['ArrowUp','ArrowDown'].includes(e.key)){
      const items=[...sub.querySelectorAll('button,select,input,summary')].filter(el=>el.getClientRects().length);
      const i=items.indexOf(document.activeElement);
      e.preventDefault();
      items[(i+items.length+(e.key==='ArrowDown'?1:-1))%items.length].focus();
      cue();
    }
  },true);
  // Once the first frame is complete the title image covers the renderer.
  // Leave the parked world idle and keep the last frame visible on pause.
  return {get holdsFrame(){return ready&&isOpen();}};
}
