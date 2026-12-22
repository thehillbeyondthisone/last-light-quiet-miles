// Rain controls share the saved rainAmount setting with Settings → Drive.
export function createWeatherControls({state,settings,activate}){
  const toggle=document.querySelector('#weather-toggle'),panel=document.querySelector('#weather-panel');
  const close=document.querySelector('#weather-close'),ranges=[...document.querySelectorAll('#rain-amount,#weather-rain-amount')];
  const rainButtons=[...document.querySelectorAll('[data-action="rain"],[data-weather-action="rain"]')];
  const wiperButtons=[...document.querySelectorAll('[data-action="wipers"],[data-weather-action="wipers"]')];
  const controller=new AbortController(),options={signal:controller.signal};
  let signature='';
  function setOpen(open){panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));}
  toggle.addEventListener('click',()=>setOpen(panel.hidden),options);
  close.addEventListener('click',()=>{setOpen(false);toggle.focus();},options);
  document.addEventListener('keydown',event=>{if(event.code==='Escape'&&!panel.hidden){setOpen(false);toggle.focus();}},options);
  document.addEventListener('pointerdown',event=>{if(!panel.hidden&&!panel.contains(event.target)&&!toggle.contains(event.target))setOpen(false);},options);
  for(const button of panel.querySelectorAll('[data-weather-action]'))button.addEventListener('click',()=>{
    const action=button.dataset.weatherAction;
    if(action==='rain'&&!state.rain&&settings.values.rainAmount===0)settings.set('rainAmount',100);
    activate(action);update();
  },options);
  for(const range of ranges)range.addEventListener('input',()=>{
    const value=Number(range.value);
    settings.set('rainAmount',value);
    // Moving the slider should immediately produce the selected weather.
    if(value>0&&!state.rain)activate('rain');
    update();
  },options);
  function update(){
    const amount=settings.values.rainAmount,next=`${state.rain}|${amount}|${state.wipers}`;
    if(signature===next)return;signature=next;
    for(const range of ranges){range.value=amount;document.querySelector(`output[for="${range.id}"]`).textContent=`${Math.round(amount)}%`;}
    for(const button of rainButtons){button.textContent=`Rain ${state.rain?'on':'off'}`;button.setAttribute('aria-pressed',String(state.rain));button.classList.toggle('active',state.rain);}
    for(const button of wiperButtons)button.textContent=`Wipers ${['off','slow','fast'][state.wipers]||'off'} · V`;
    toggle.title=`Rain ${state.rain?`${Math.round(amount)}%`:'off'} · wipers ${['off','slow','fast'][state.wipers]||'off'}`;
  }
  const unsubscribe=settings.onChange(key=>{if(key==='rainAmount')update();});
  update();
  return{update,dispose(){controller.abort();unsubscribe();}};
}
