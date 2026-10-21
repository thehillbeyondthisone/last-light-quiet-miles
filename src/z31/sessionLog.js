// Headset session recorder, opt-in with ?log=1 (see QUEST3_SESSION.md). While presenting, each XR
// frame's interval and loop CPU time are stored with the driving context; controls, wheel grabs,
// haptics and markers are timestamped events. New data is POSTed to the loopback server every
// 20 s and at session end (serve.mjs appends it to evidence/quest3-sessions/<id>.ndjson), so a
// crash loses at most one chunk. tests/quest-session-report.mjs turns the file into a report.
// Without the endpoint (vite dev), chunks stay in memory and download as one file at session end.
export const FRAME_COLUMNS=['t','interval','cpu','speed','steer','hands','nearCar','bass','haptic','calls','headX','headY','headZ','flags'];
export const FLAGS={moving:1,bodysonic:2,audio:4,rain:8,low:16,compiling:32,hidden:64,ttopOff:128};
const CAPACITY=1<<17,SAVE_EVERY=20000;// 131k frames (~24 min at 90 Hz) per chunk window
export function createSessionLog({renderer,camera,state,traffic,audio,asyncCompile,diagnostics,endpoint='/session-log'}){
  const id=new Date().toISOString().replace(/[:.]/g,'-').slice(0,19),cols=FRAME_COLUMNS.length;
  let data=new Float32Array(CAPACITY*cols),count=0,events=[],t0=0,lastSave=0,session=0,low=false,haptic=0,uploadFailed=false,saving=null;
  const offline=[];
  const now=()=>performance.now()-t0;
  function event(type,detail={}){if(!t0)return;events.push({t:+now().toFixed(1),type,...detail});}
  function header(){
    const d=diagnostics();
    return{type:'header',id,format:1,columns:FRAME_COLUMNS,flags:FLAGS,startedAt:new Date().toISOString(),userAgent:navigator.userAgent,url:location.href,seat:d.seat,glRenderer:d.glRenderer,revision:d.revision};
  }
  function sessionInfo(){
    const s=renderer.xr.getSession();if(!s)return{};const layer=s.renderState?.baseLayer;
    return{frameRate:s.frameRate??null,supportedFrameRates:s.supportedFrameRates?[...s.supportedFrameRates]:null,enabledFeatures:s.enabledFeatures?[...s.enabledFeatures]:null,
      environmentBlendMode:s.environmentBlendMode??null,framebuffer:layer?[layer.framebufferWidth,layer.framebufferHeight]:null,
      inputs:[...s.inputSources].map(i=>({handedness:i.handedness,profiles:[...i.profiles],buttons:i.gamepad?.buttons.length??0,axes:i.gamepad?.axes.length??0,hapticActuators:i.gamepad?.hapticActuators?.length??0,vibrationActuator:!!i.gamepad?.vibrationActuator}))};
  }
  async function post(line){const body=JSON.stringify(line)+'\n';if(uploadFailed){offline.push(body);return;}
    // keepalive lets a small final chunk survive the page closing (browsers cap it near 64 KB).
    try{const r=await fetch(`${endpoint}?id=${id}`,{method:'POST',headers:{'Content-Type':'application/x-ndjson'},body,keepalive:body.length<60000});if(!r.ok)throw new Error(r.status);}
    catch{if(!uploadFailed)console.warn('Session log: no upload endpoint, keeping the log in memory');uploadFailed=true;offline.push(body);}}
  // Sends everything since the last save as one chunk; chunks are queued so file order matches.
  function save(reason){
    const frames={};for(let c=0;c<cols;c++){const out=new Array(count);for(let i=0;i<count;i++)out[i]=+data[i*cols+c].toFixed(c===0?1:2);frames[FRAME_COLUMNS[c]]=out;}
    const chunk={type:'chunk',reason,session,at:+now().toFixed(1),frames,events,snapshot:{xr:diagnostics().xr,audio:diagnostics().audio,asyncCompile:diagnostics().asyncCompile,traffic:traffic?{enabled:traffic.enabled,cars:traffic.enabled?traffic.cars.length:0}:null,calls:renderer.info.render.drawCalls,triangles:renderer.info.render.triangles}};
    count=0;events=[];lastSave=now();return queue(chunk);
  }
  const queue=line=>saving=(saving||Promise.resolve()).then(()=>post(line));
  function download(){const blob=new Blob(offline,{type:'application/x-ndjson'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`quest3-session-${id}.ndjson`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}
  renderer.xr.addEventListener('sessionstart',()=>{
    if(!t0){t0=performance.now();queue(header());}
    // Settings chosen on the desktop before entry, since controls are only logged while presenting.
    const s=state,settings={ignition:s.ignition,lights:s.lights,wipers:s.wipers,source:s.source,tape:s.tape,muted:s.muted,volume:s.volume,bodysonic:s.bodysonic,bodyLevel:s.bodyLevel,rain:s.rain,ttopL:s.ttopL,ttopR:s.ttopR,fan:s.fan,low,trafficEnabled:!!traffic?.enabled};
    session++;event('sessionStart',{session,settings,...sessionInfo()});
    // Input sources can arrive after the session starts; record them again once settled.
    setTimeout(()=>event('inputs',sessionInfo()),3000);
  });
  renderer.xr.addEventListener('sessionend',async()=>{event('sessionEnd',{session});await save('sessionEnd');if(uploadFailed)download();});
  addEventListener('pagehide',()=>{if(t0&&(count||events.length))save('pagehide');});
  document.querySelector('#quality')?.addEventListener('change',e=>{low=e.target.value==='low';event('quality',{low});});
  // Called at the end of every animation-loop callback.
  function frame(interval,cpu,hands){
    if(!renderer.xr.isPresenting||!t0)return;
    if(count===CAPACITY)save('full');
    let near=999;if(traffic?.enabled)for(const c of traffic.cars)near=Math.min(near,Math.hypot(c.x-state.x,c.z-state.z));
    const s=state,flags=(Math.abs(s.speed)>1?FLAGS.moving:0)|(s.bodysonic?FLAGS.bodysonic:0)|(s.ignition&&!s.muted&&(s.tape||s.source==='radio')?FLAGS.audio:0)|(s.rain?FLAGS.rain:0)|(low?FLAGS.low:0)|(asyncCompile?.pending>0?FLAGS.compiling:0)|(document.hidden?FLAGS.hidden:0)|(!s.ttopL||!s.ttopR?FLAGS.ttopOff:0);
    // Head in cabin space (the seated eye point is `seat`): midpoint of the two eye cameras. The
    // combined XR camera sits a few cm behind the eyes (three widens its frustum), so not that one.
    const o=count*cols,eyes=renderer.xr.getCamera().cameras,a=(eyes[0]||camera).matrixWorld.elements,b=(eyes[1]||eyes[0]||camera).matrixWorld.elements;
    data.set([now(),interval,cpu,s.speed,s.steer,hands||0,near,s.bodysonic?audio.lowEnergy():0,haptic,renderer.info.render.drawCalls,(a[12]+b[12])/2,(a[13]+b[13])/2,(a[14]+b[14])/2,flags],o);
    count++;haptic=0;
    if(now()-lastSave>SAVE_EVERY)save('periodic');
  }
  // Strongest haptic pulse sent this frame (any source).
  function pulse(intensity){haptic=Math.max(haptic,intensity);}
  return{id,frame,event,pulse,save,download,diagnostics:()=>({id,session,buffered:count,uploadFailed,offlineChunks:offline.length})};
}
