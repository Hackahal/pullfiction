// All samples are in wall time. The replay clock can pause, seek or run
// backwards without freezing the chart or generating a false long frame.
const span=6000,capacity=8192;

export class TimingSeries {
  private at=new Float64Array(capacity);
  private values=new Float32Array(capacity);
  private count=0;
  add(at:number,ms:number){
    if(!Number.isFinite(at)||!Number.isFinite(ms)||ms<0)return;
    const i=this.count++%capacity;
    this.at[i]=at;this.values[i]=ms;
  }
  clear(){this.count=0;}
  read(now:number,columns:Float32Array){
    columns.fill(0);
    const sorted:number[]=[];
    let sum=0,recent=0,frames=0;
    for(let i=this.count-1;i>=Math.max(0,this.count-capacity);i--){
      const k=i%capacity,age=now-this.at[k];
      if(age>=span)break;
      if(age<0)continue;
      const v=this.values[k],x=columns.length-1-Math.floor(age*columns.length/span);
      // Keep short spikes even when several frames fall into one column.
      columns[x]=Math.max(columns[x],v);
      sorted.push(v);sum+=v;
      if(age<1000){frames++;recent+=v;}
    }
    sorted.sort((a,b)=>a-b);
    const n=sorted.length;
    return {fps:recent?1000*frames/recent:0,average:n?sum/n:0,
      p99:sorted[Math.ceil(n*.99)-1]??0,peak:sorted[n-1]??0,count:n};
  }
}

export function frameMonitor(panel:HTMLElement,signal:AbortSignal){
  const scene=new TimingSeries(),ui=new TimingSeries(),cpu=new TimingSeries(),input=new TimingSeries();
  const columns=new Float32Array(320);
  const chart=document.createElement("canvas"),details=document.createElement("details");
  const report=document.createElement("div"),title=document.createElement("summary");
  title.textContent="Playback details";
  const delays=new TimingSeries(),diagnostics=document.createElement("div");
  details.append(title,diagnostics,report);
  chart.setAttribute("role","img");
  chart.title="Last 6 seconds · Scene measures time between render submissions. UI measures browser animation frames. Camera measures input to submission, including browser event delay for threaded camera controls. GPU completion and display are excluded.";
  const style=document.createElement("style");
  style.textContent=`
  #stats.liveFrames{width:min(390px,94vw);max-width:94vw;background:#0b111bed;color:#dbe4ed;padding:0;box-shadow:0 6px 22px #0005;border-radius:4px;overflow:hidden;font:12px/1.5 system-ui;white-space:normal}
  #stats.liveFrames canvas{position:static;display:block;width:100%;height:auto;pointer-events:auto;background:transparent}
  #stats.liveFrames details{pointer-events:auto;padding:5px 13px 7px;background:#ffffff06;white-space:pre-line;font-variant-numeric:tabular-nums}
  #stats.liveFrames summary{color:#aab8c7;cursor:pointer;user-select:none;font-size:11px}
  #stats.liveFrames details[open] summary{margin-bottom:5px}
  @media(max-width:740px){body.replay-ui>#stats.liveFrames:not(.undocked){right:3vw}}
  `;
  panel.classList.add("liveFrames");panel.replaceChildren(style,chart,details);
  report.textContent="No playback samples yet.";
  details.addEventListener("pointerdown",e=>e.stopPropagation());
  const ctx=chart.getContext("2d")!;
  const mint="#72e8d2",blue="#89b8ff",amber="#ffbf70",muted="#9aaabc",light="#eef6ff";
  let lastUI=0,lastScene=0,lastPaint=0,lastPlaying=false,raf=0,enabled=false;
  function paint(now:number){
    const scale=Math.min(2,window.devicePixelRatio||1);
    if(chart.width!==Math.round(390*scale)){
      chart.width=Math.round(390*scale);chart.height=Math.round(176*scale);
    }
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.clearRect(0,0,390,176);
    function label(value:string,x:number,y:number,color=muted,size=11,bold=false){
      ctx.fillStyle=color;ctx.font=`${bold?600:400} ${size}px system-ui`;
      ctx.fillText(value,x,y);
    }
    const y=(ms:number)=>125-Math.min(ms,40)*2;
    ctx.lineWidth=1;
    for(let i=0;i<6;i++){
      ctx.fillStyle="#ffffff0c";ctx.fillRect(14+i*320/6,45,1,80);
    }
    for(const ms of [1000/30,1000/60,1000/120,0]){
      ctx.fillStyle=ms===1000/60?"#ffffff43":"#ffffff18";
      ctx.fillRect(14,Math.round(y(ms)),320,1);
      if(ms)label(ms.toFixed(1),343,y(ms)+4,muted,10);
    }
    label("ms",343,41);
    function plot(line:TimingSeries,color:string,dots=false){
      const metric=line.read(now,columns);
      let prev=-10;
      ctx.strokeStyle=color;ctx.lineWidth=1.3;ctx.beginPath();
      for(let x=0;x<columns.length;x++){
        const ms=columns[x];if(!ms)continue;
        const top=y(ms);
        if(!dots&&x-prev<=4)ctx.lineTo(14+x,top);
        else ctx.moveTo(14+x,top);
        ctx.fillStyle=ms>40?"#ff787f":color;
        ctx.fillRect(14+x,top-1,dots||ms>40?2:1,ms>40?5:2);
        prev=x;
      }
      ctx.stroke();
      return metric;
    }
    const browser=plot(ui,blue),game=plot(scene,mint),camera=plot(input,amber,true);
    const work=cpu.read(now,columns);
    const live=lastScene>0&&now-lastScene<350&&game.fps>0;
    const ms=(n:number)=>n?n.toFixed(1)+" ms":"—";
    const caption=live?Math.round(game.fps)+" fps":"idle";
    label("Scene  "+caption,14,22,mint,13,true);
    label("UI  "+(browser.fps?Math.round(browser.fps)+" fps":"—"),151,22,blue,13,true);
    label("Camera  "+ms(camera.average),263,22,amber,12,true);
    label("−6 s",14,139,muted,10);label("Now",312,139,muted,10);
    const metric=game.count?game:browser,which=game.count?"Scene":"UI";
    label(which+" p99",14,163);label(ms(metric.p99),79,163,light,12,true);
    label("Peak",153,163);label(ms(metric.peak),187,163,metric.peak>33.34?"#ff979b":light,12,true);
    label("CPU",267,163);label(ms(work.average),299,163,light,12,true);
    const queue=delays.read(now,columns);
    const queueMs=(n:number)=>queue.count?n.toFixed(1)+" ms":"—";
    const text=queue.count?`Camera input · last 6 s\nBrowser delay p99 ${queueMs(queue.p99)} · peak ${queueMs(queue.peak)}\nInput to submission p99 ${ms(camera.p99)}`:"";
    if(diagnostics.textContent!==text)diagnostics.textContent=text;
    chart.setAttribute("aria-label",`Scene ${caption}, UI ${Math.round(browser.fps)} fps, ${which} p99 ${ms(metric.p99)}, peak ${ms(metric.peak)}, CPU ${ms(work.average)}, camera ${ms(camera.average)}, camera p99 ${ms(camera.p99)}, browser input delay p99 ${queueMs(queue.p99)}`);
  }
  function tick(){
    const now=performance.now();
    if(lastUI)ui.add(now,now-lastUI);
    lastUI=now;
    if(now-lastPaint>=50){paint(now);lastPaint=now;}
    raf=requestAnimationFrame(tick);
  }
  function reset(){
    lastUI=lastScene=lastPaint=0;
    for(const line of [ui,scene,cpu,input,delays])line.clear();
  }
  function toggle(){
    cancelAnimationFrame(raf);reset();
    enabled=!panel.hidden&&!signal.aborted&&!document.hidden;
    if(enabled)tick();
  }
  function record(end:number,work:number,camera:number,playing:boolean){
    if(!enabled)return;
    const gap=end-lastScene;
    // A stationary paused view has no scheduled scene frames. Its next
    // input starts a new burst, while a stall in playback always counts.
    if(lastScene&&gap>0&&playing===lastPlaying&&(playing||gap<=160))scene.add(end,gap);
    lastScene=end;lastPlaying=playing;
    cpu.add(end,work);
    if(camera>0)input.add(end,camera);
  }
  function receive(samples:number[]){
    for(let i=0;i<samples.length;i+=4)record(samples[i]-performance.timeOrigin,samples[i+1],samples[i+2],!!samples[i+3]);
  }
  document.addEventListener("visibilitychange",toggle,{signal});
  signal.addEventListener("abort",()=>{cancelAnimationFrame(raf);panel.classList.remove("liveFrames");panel.replaceChildren();},{once:true});
  toggle();
  function dispatched(timeStamp:number){
    if(!enabled)return;
    const now=performance.now();
    delays.add(now,Math.max(0,now-timeStamp));
  }
  return {toggle,report,record,receive,dispatched};
}
