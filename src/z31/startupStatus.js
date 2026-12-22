// Shared by the small entry module and the scene so loading remains visible
// while downloads and shader preparation run.
const startedAt=performance.now(),stages=[];
let readyAt=null,failed=false;
const status=()=>document.querySelector('#startup-status');

export const startupStatus={
  stage(message,step,fraction=0){
    if(failed||readyAt!==null)return;
    stages.push({message,atMs:Math.round(performance.now()-startedAt)});
    const drive=document.querySelector('#drive');if(drive)drive.disabled=true;
    if(status())status().textContent=message;
    if(step){
      const meter=document.querySelector('#night-meter');
      const count=Number(meter.getAttribute('aria-valuemax'));
      const progress=step-1+Math.min(1,Math.max(0,fraction));
      meter.setAttribute('aria-valuenow',progress);
      meter.setAttribute('aria-valuetext','Step '+step+' of '+count);
      meter.firstElementChild.style.width=(progress/count)*100+'%';
      document.querySelector('#night-step').textContent='0'+step+' / 0'+count;
    }
    const perf=document.querySelector('#perf');if(perf)perf.textContent=message;
  },
  ready(){
    if(failed||readyAt!==null)return;
    readyAt=Math.round(performance.now()-startedAt);
    document.body.classList.remove('app-loading');
    document.querySelector('#app')?.setAttribute('aria-busy','false');
    const drive=document.querySelector('#drive');if(drive)drive.disabled=false;
    if(status())status().hidden=true;
    const meter=document.querySelector('#night-meter');
    meter.setAttribute('aria-valuenow',meter.getAttribute('aria-valuemax'));
    meter.setAttribute('aria-valuetext','Ready');
    meter.firstElementChild.style.width='100%';
    document.dispatchEvent(new Event('night-ready'));
  },
  fail(error){
    failed=true;
    const message=error?.message||'The scene could not start';
    if(status()){status().hidden=false;status().textContent=`Could not load the drive. ${message}`;}
    document.querySelector('#night-meter').hidden=true;
    document.querySelector('#night-step').hidden=true;
    document.querySelector('#night-recovery').hidden=false;
    const perf=document.querySelector('#perf');if(perf)perf.textContent='Loading failed';
    console.error('Night drive startup failed',error);
  },
  diagnostics:()=>({ready:readyAt!==null,readyMs:readyAt,failed,stages:[...stages]}),
};
