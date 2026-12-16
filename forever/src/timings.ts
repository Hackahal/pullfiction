import type { WebGLRenderer } from "three";

// Poll completed timer queries only. Never force a GPU sync during playback.
export function timings(renderer:WebGLRenderer,trace=false,parallelHud=false,record?:(index:number,total:number,scene?:number)=>void,external=false) {
  const gl=renderer.getContext() as WebGL2RenderingContext;
  const ext=external?null:gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const pending:{query:WebGLQuery;scene?:WebGLQuery;index:number}[]=[];
  const traceFrames:{cpu:number;draws:number;gpu?:number}[]=[];
  let slowIndex=-1;
  let active:WebGLQuery|null=null,scene:WebGLQuery|undefined;
  function discard(){
    for(const q of pending){gl.deleteQuery(q.query);if(q.scene)gl.deleteQuery(q.scene);}
    pending.length=0;
  }
  function split(){
    if(!record||!active)return;
    const tail=gl.createQuery();
    if(!tail)return;
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    scene=active;active=tail;
    gl.beginQuery(ext.TIME_ELAPSED_EXT,active);
  }
  let frames=0, gpuFrames=0, gpu=0, actors=0, collision=0, world=0, editor=0, submit=0;
  const stages:number[][]=[[],[],[],[]];
  let worst=0, worstAt=0, worstFrame:number[]=[];
  let generation=0;
  function sample(){
    if(!trace&&frames%8)return;
    const pass=generation,at=frames;
    return (ms:number)=>{
      if(pass!==generation)return;
      if(traceFrames[at])traceFrames[at].gpu=ms;
      gpu+=ms;gpuFrames++;
      record?.(at,ms);
    };
  }
  function clear() {
    generation++;
    frames=gpuFrames=gpu=actors=collision=world=editor=submit=0;
    for (const samples of stages) samples.length=0;
    worst=worstAt=0;
    worstFrame=[];
    discard();
    traceFrames.length=0;
    slowIndex=-1;
  }
  function begin() {
    if (!ext || !trace&&frames%8) return;
    if (pending.length && gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      discard();
    }
    while (pending.length && gl.getQueryParameter(pending[0].query,gl.QUERY_RESULT_AVAILABLE)) {
      const first=pending[0].scene;
      if(first&&!gl.getQueryParameter(first,gl.QUERY_RESULT_AVAILABLE))break;
      const {query:q,index}=pending.shift()!;
      const sceneMs=first?gl.getQueryParameter(first,gl.QUERY_RESULT)/1e6:undefined;
      if(first)gl.deleteQuery(first);
      const elapsed=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6+(sceneMs??0);
      record?.(index,elapsed,sceneMs);
      gpu+=elapsed;
      if(trace)traceFrames[index].gpu=elapsed;
      gpuFrames++;
      gl.deleteQuery(q);
    }
    if (pending.length>4) return;
    active=gl.createQuery();
    if (active) gl.beginQuery(ext.TIME_ELAPSED_EXT,active);
  }
  function end(start:number,prepared:number,clipped:number,ready:number,at:number,hudMs:number) {
    if (active) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push({query:active,index:frames,scene});
      scene=undefined;
      active=null;
    }
    frames++;
    actors+=prepared-start;
    collision+=clipped-prepared;
    world+=ready-clipped-hudMs;
    editor+=hudMs;
    const now=performance.now();
    if(trace)traceFrames.push({cpu:now-start,draws:renderer.info.render.calls});
    submit+=now-ready;
    stages[0].push(prepared-start);
    stages[1].push(ready-clipped-hudMs);
    stages[2].push(hudMs);
    stages[3].push(now-ready);
    if (now-start>worst) {
      worst=now-start;
      worstAt=at;
      worstFrame=[prepared-start,ready-clipped-hudMs,hudMs,now-ready];
    }
  }
  function report() {
    if (!frames) return "";
    const avg=(total:number)=>(total/frames).toFixed(1);
    const triangles=(renderer.info.render.triangles/1000).toFixed(0);
    return "\n"+triangles+(external?"k candidate triangles":"k triangles")+" · Actors "+avg(actors)+" ms · Camera "+avg(collision)+
      " ms · Map "+avg(world)+" ms"+(parallelHud?"":" · HUD "+avg(editor)+" ms")+" · Submit "+avg(submit)+" ms"+
      (gpuFrames ? " · GPU "+(gpu/gpuFrames).toFixed(1)+" ms" : "");
  }
  // The measured interval starts with the previous RAF. Match queries to
  // that submission even if the driver returns the result several frames later.
  function markSlow(){slowIndex=frames-1;}
  const renderStages=parallelHud?[0,1,3]:[0,1,2,3];
  function traceReport(){
    const frame=traceFrames[slowIndex];
    if(!frame)return "";
    const numbers=renderStages.map(i=>stages[i][slowIndex].toFixed(1)).join(" / ");
    const gpuTimes=traceFrames.flatMap(f=>f.gpu===undefined?[]:[f.gpu]).sort((a,b)=>a-b);
    const p99=gpuTimes[Math.ceil(gpuTimes.length*.99)-1];
    return "\nInterval start CPU "+frame.cpu.toFixed(1)+" ms ("+numbers+") · "+frame.draws+" draws · GPU "+
      (frame.gpu===undefined?"unavailable":frame.gpu.toFixed(1)+" ms")+
      (p99===undefined?"":" · GPU P99 "+p99.toFixed(1)+" ms ("+gpuTimes.length+" samples)");
  }
  function detail() {
    const p99=renderStages.map(i=>stages[i].slice().sort((a,b)=>a-b)[Math.ceil(stages[i].length*.99)-1]?.toFixed(1));
    const size=gl.drawingBufferWidth+"×"+gl.drawingBufferHeight;
    return size+" · "+frames+" frames · CPU P99 actors / map / "+(parallelHud?"":"HUD / ")+"submit "+p99.join(" / ")+" ms"+
      "\nPeak CPU "+worst.toFixed(1)+" ms at "+Math.round(worstAt)+" ms · "+renderStages.map(i=>worstFrame[i]?.toFixed(1)).join(" / ")+traceReport();
  }
  return {clear,sample,begin,split,end,report,detail,markSlow};
}
