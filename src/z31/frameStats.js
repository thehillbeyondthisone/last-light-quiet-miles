// Sample the renderer's own frame intervals, including slow frames. A short
// display window reacts promptly; a bounded ring retains diagnostic percentiles.
export function createFrameStats({capacity=240,refreshMs=500}={}){
  const samples=new Float64Array(capacity);
  let count=0,next=0,windowMs=0,windowCount=0,fps=0,meanMs=0;
  function reset(){count=next=windowMs=windowCount=fps=meanMs=0;}
  function add(milliseconds){
    if(!Number.isFinite(milliseconds)||milliseconds<=0)return false;
    samples[next]=milliseconds;next=(next+1)%capacity;count=Math.min(count+1,capacity);
    windowMs+=milliseconds;windowCount++;
    if(windowMs<refreshMs)return false;
    meanMs=windowMs/windowCount;fps=1000/meanMs;
    windowMs=windowCount=0;return true;
  }
  function summary(){
    if(!count)return null;
    const sorted=Array.from(samples.subarray(0,count)).sort((a,b)=>a-b);
    return {median:sorted[Math.floor(count*.5)],p95:sorted[Math.floor(count*.95)],
      sampleCount:count,windowFrames:capacity};
  }
  return {add,reset,summary,get fps(){return Math.round(fps);},get meanMs(){return meanMs;}};
}
