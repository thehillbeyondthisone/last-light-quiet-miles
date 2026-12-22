import './comparison.css';

const $=id=>document.getElementById(id),state={motion:false,playing:false,before:false,relaxed:false,time:0};
let manifest={passes:[]},videos=[],animation=null;
const file=path=>typeof path==='string'&&path.startsWith('/breathing-passes/')?path:null;

function pause(){videos.forEach(video=>video.pause());state.playing=false;$('play').textContent='Play all';$('play').setAttribute('aria-label','Play all passes');cancelAnimationFrame(animation);}
function setTime(time){
  state.time=Math.max(0,Math.min(8,time));$('timeline').value=String(state.time);$('time').value=`${state.time.toFixed(1)}s`;
  for(const video of videos)if(video.readyState>=1&&Math.abs(video.currentTime-state.time)>.05)video.currentTime=state.time;
}
function tick(){
  if(!state.playing)return;
  const primary=videos[0];
  if(primary){
    state.time=primary.currentTime;$('timeline').value=String(state.time);$('time').value=`${state.time.toFixed(1)}s`;
    for(const video of videos.slice(1))if(video.readyState>=2&&Math.abs(video.currentTime-state.time)>.12)video.currentTime=state.time;
    if(primary.ended||state.time>=7.98){pause();setTime(0);return;}
  }
  animation=requestAnimationFrame(tick);
}
async function play(){
  if(!videos.length)return;
  if(state.time>=7.9)setTime(0);
  $('status').textContent='';
  try{await Promise.all(videos.map(video=>video.play()));state.playing=true;$('play').textContent='Pause all';$('play').setAttribute('aria-label','Pause all passes');animation=requestAnimationFrame(tick);}
  catch{pause();$('status').textContent='The motion clip is still loading. Try Play all again.';}
}
function note(){
  $('comparison-note').textContent=state.motion?'Same camera · synchronized 8-second breathing cycles':
    `Same camera · same moment · frame ${state.relaxed?'6.0':'3.2'}s`;
}
function render(){
  pause();videos=[];$('passes').replaceChildren();
  const before=manifest.passes.find(pass=>pass.before),current=manifest.passes.filter(pass=>!pass.before);
  let passes=current.slice(-3);
  if(before&&(state.before||passes.length<3))passes=[before,...passes];
  $('passes').dataset.count=String(passes.length);
  $('before').hidden=!before;$('before').setAttribute('aria-pressed',String(state.before));
  for(const [index,pass] of passes.entries()){
    const article=document.createElement('article');article.className='pass';
    const media=document.createElement('div');media.className='pass-media';
    const badge=document.createElement('span');badge.className='pass-number';badge.textContent=pass.before?'Before':`Pass ${pass.id.match(/(\d+)$/)?.[1]||index+1}`;
    media.append(badge);
    const still=file(state.relaxed?pass.relaxed:pass.still),movie=file(pass.video);
    if(state.motion&&movie){
      const video=document.createElement('video');video.src=movie;video.poster=file(pass.still)||'';
      video.muted=true;video.playsInline=true;video.preload='auto';video.setAttribute('aria-label',`${pass.label}: breathing motion`);
      video.addEventListener('loadedmetadata',()=>{if(state.time>0)video.currentTime=state.time;});
      video.addEventListener('loadeddata',()=>{if(!state.playing&&state.time===0)video.currentTime=.001;});
      media.append(video);videos.push(video);
    }else if(still){
      const image=document.createElement('img');image.src=still;image.alt=`${pass.label}: botanical breathing room`;
      image.width=1100;image.height=800;media.append(image);
    }
    const body=document.createElement('div');body.className='pass-body';
    const heading=document.createElement('h2');heading.textContent=pass.label;
    const notes=document.createElement('p');notes.textContent=pass.notes||'A saved visual pass of the breathing room.';
    const foot=document.createElement('div');foot.className='pass-foot';
    const caption=document.createElement('span');caption.textContent=state.motion&&movie?'8-second motion study':`Captured at ${state.relaxed?'6.0':'3.2'}s`;
    const open=document.createElement('a');open.href=state.motion&&movie?movie:still;open.target='_blank';open.rel='noopener';open.textContent='View full size ↗';
    foot.append(caption,open);body.append(heading,notes,foot);article.append(media,body);$('passes').append(article);
  }
  $('status').textContent=passes.length?'':'Saved visual passes will appear here after they are captured.';
  if(state.motion&&passes.length&&videos.length!==passes.length)$('status').textContent='Some passes have still frames only.';
  $('play').disabled=!videos.length;$('restart').disabled=!videos.length;$('timeline').disabled=!videos.length;
  $('playback').hidden=!state.motion;$('phase').hidden=state.motion;note();setTime(state.time);
}
function mode(motion){
  state.motion=motion;$('still-mode').setAttribute('aria-pressed',String(!motion));$('motion-mode').setAttribute('aria-pressed',String(motion));render();
}
$('still-mode').addEventListener('click',()=>mode(false));$('motion-mode').addEventListener('click',()=>mode(true));
$('before').addEventListener('click',()=>{state.before=!state.before;render();});
$('phase').addEventListener('click',()=>{state.relaxed=!state.relaxed;$('phase').setAttribute('aria-pressed',String(state.relaxed));render();});
$('play').addEventListener('click',()=>{if(state.playing)pause();else play();});
$('restart').addEventListener('click',()=>{pause();setTime(0);});
$('timeline').addEventListener('input',event=>{pause();setTime(Number(event.target.value));});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
try{
  const response=await fetch('/breathing-passes/manifest.json',{cache:'no-store'});
  if(response.ok){manifest=await response.json();if(!Array.isArray(manifest.passes))throw new Error('Invalid visual passes');}
  else if(response.status!==404)throw new Error('Unable to load visual passes');
  render();
}catch{$('status').textContent='Visual passes could not be loaded. Refresh after the captures finish.';}
