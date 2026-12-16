// The task after the next frame is an estimate of input-to-paint latency.
// It includes main-thread stalls, but cannot measure physical display latency.
export function planInputStats(root:HTMLElement,signal:AbortSignal){
  const stats=document.getElementById("stats");
  if(!stats)return;
  const samples:number[]=[];
  let frame=0,timer=0,last=0;
  function sample(event:Event){
    if(!stats||stats.hidden||frame||!root.classList.contains("planning")||document.hidden)return;
    const start=event.timeStamp;
    frame=requestAnimationFrame(()=>{
      frame=0;
      timer=window.setTimeout(()=>{
        if(signal.aborted||document.hidden||stats.hidden)return;
        const now=performance.now();
        samples.push(now-start);
        if(samples.length>120)samples.shift();
        if(now-last<250&&samples.length>1)return;
        last=now;
        const sorted=samples.slice().sort((a,b)=>a-b);
        const percentile=(q:number)=>sorted[Math.ceil(q*sorted.length)-1].toFixed(1);
        stats.dataset.planInput="Plan input → paint (est.) · P50 "+percentile(.5)+" ms · P95 "+percentile(.95)+" ms · "+samples.length+" frames";
      },0);
    });
  }
  const opts={signal,capture:true,passive:true};
  for(const name of ["pointerdown","pointerup","wheel","keydown"])window.addEventListener(name,sample,opts);
  window.addEventListener("pointermove",e=>{if(e.buttons||root.classList.contains("drawing"))sample(e);},opts);
  signal.addEventListener("abort",()=>{
    cancelAnimationFrame(frame);clearTimeout(timer);delete stats.dataset.planInput;
  },{once:true});
}
