// Shared by the small entry module and the scene so loading remains visible
// while downloads and shader preparation run.
const startedAt=performance.now(),stages=[];
let readyAt=null,failed=false;
const status=()=>document.querySelector('#startup-status');

export const startupStatus={
  stage(message){
    if(failed||readyAt!==null)return;
    stages.push({message,atMs:Math.round(performance.now()-startedAt)});
    const drive=document.querySelector('#drive');if(drive)drive.disabled=true;
    if(status())status().textContent=message;
    const perf=document.querySelector('#perf');if(perf)perf.textContent=message;
  },
  ready(){
    if(failed||readyAt!==null)return;
    readyAt=Math.round(performance.now()-startedAt);
    document.body.classList.remove('app-loading');
    document.querySelector('#app')?.setAttribute('aria-busy','false');
    const drive=document.querySelector('#drive');if(drive)drive.disabled=false;
    if(status())status().hidden=true;
  },
  fail(error){
    failed=true;
    const message=error?.message||'The scene could not start';
    if(status()){status().hidden=false;status().textContent=`Could not load the drive: ${message}. Reload to try again.`;}
    const perf=document.querySelector('#perf');if(perf)perf.textContent='Loading failed';
    console.error('Night drive startup failed',error);
  },
  diagnostics:()=>({ready:readyAt!==null,readyMs:readyAt,failed,stages:[...stages]}),
};
