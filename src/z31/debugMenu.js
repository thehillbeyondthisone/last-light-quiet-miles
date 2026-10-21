// Session-only debug controls: every fresh drive starts with traffic off unless ?traffic=1.
export function createDebugMenu({traffic,onTrafficChange=()=>{},onOpenChange=()=>{}}){
  const menu=document.querySelector('#debug-menu'),button=document.querySelector('#debug-toggle'),
    close=document.querySelector('#close-debug'),checkbox=document.querySelector('#debug-traffic'),status=document.querySelector('#debug-traffic-status');
  let previousFocus=null;
  function sync(){
    checkbox.disabled=!traffic;checkbox.checked=!!traffic?.enabled;
    status.textContent=traffic?(traffic.enabled?'Traffic is on, including car collisions.':'Traffic is off. The road is clear of other cars.'):'Traffic is unavailable in this scene.';
  }
  function setOpen(open){
    if(open===!menu.hidden)return;
    menu.hidden=!open;button.setAttribute('aria-expanded',String(open));onOpenChange(open);
    if(open){previousFocus=document.activeElement;sync();(checkbox.disabled?close:checkbox).focus();}
    else if(previousFocus?.isConnected)previousFocus.focus();
  }
  function setTrafficEnabled(value){
    if(!traffic)return;
    traffic.setEnabled(value);sync();onTrafficChange(traffic.enabled);
  }
  button.addEventListener('click',()=>setOpen(menu.hidden));close.addEventListener('click',()=>setOpen(false));
  checkbox.addEventListener('change',()=>setTrafficEnabled(checkbox.checked));sync();
  function handleKeydown(event){
    const editing=event.target?.closest?.('textarea,select,input:not([type="checkbox"]),[contenteditable]:not([contenteditable="false"])');
    if(event.code==='Backquote'&&!editing&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
      event.preventDefault();if(!event.repeat)setOpen(menu.hidden);return true;
    }
    if(event.code==='Escape'&&!menu.hidden){event.preventDefault();setOpen(false);return true;}
    return false;
  }
  return{setOpen,setTrafficEnabled,handleKeydown};
}
