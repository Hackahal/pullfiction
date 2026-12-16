import type {Material,Object3D,ShaderMaterial,WebGLRenderer} from "three";

// All timestamps on CPU lanes share performance.timeOrigin. WebGL gives
// elapsed time only, so never draw the GPU as if its start time were known.
export const stages={
  wait:"Wait for simulation",setup:"Poses & camera",actors:"Character poses",equipment:"Equipment",attached:"Attached spell effects",
  effects:"Projectiles & effects",blockers:"Sight lines",props:"Scenery",grass:"Ground clutter",
  cull:"Terrain & room visibility",world:"Water & sky",pack:"Prepare draw data",
  project:"Three scene traversal",sort:"Sort & batch",submit:"Issue scene draws",
  ao:"Ambient occlusion",overlays:"Fades & selection",gap:"Between callbacks"
};
export type Stage=keyof typeof stages;
export type Span={start:number;ms:number};
export type ProfileFrame={
  seq:number;time:number;start:number;end:number;ms:number;
  parts:Partial<Record<Stage,number>>;draws:number;triangles:number;
  batches:Record<string,{calls:number;ms:number;triangles:number}>;opaque:number;transparent:number;programs:number;geometries:number;textures:number;
  simulation?:Span;hud?:Span;gpu?:number;gpuScene?:number;
};
export type Capture={title:string;fight:number;pass:string;mode:string;size:string;renderer:string;frames:ProfileFrame[]};

// Attribute CPU time inside Three's draw submission to the material it
// actually used, including compacted and multi-draw items.
function category(material:Material,object:Object3D){
  const m=material as ShaderMaterial,d=m.defines;
  if(d?.MATERIAL!==undefined)return "Buildings";
  if(m.uniforms?.disc)return "Unit shadows";
  if(d?.BAKED_MASK!==undefined||m.uniforms?.layers)return "Terrain";
  if(d?.DOODAD_INSTANCES)return object.parent?.name==="Ground clutter"?"Grass":"Scenery";
  if(d?.PATH!==undefined||d?.SKY_UV)return "Water & sky";
  if(object.userData.effectStream||m.uniforms?.commands)return "Particles & ribbons";
  if(m.uniforms?.draws||d?.M2_SURFACE)return "Models";
  if(d?.OP!==undefined)return "Spell meshes";
  return "Other";
}
export function frameRecorder(){
  const frames:ProfileFrame[]=[];
  let current:ProfileFrame|undefined,stamp=0;
  function mark(key:Stage,now=performance.now()){
    if(!current)return;
    current.parts[key]=(current.parts[key]??0)+now-stamp;
    stamp=now;
  }
  function begin(seq:number,time:number,entered:number,ready:number){
    const previous=frames.at(-1);
    const start=performance.timeOrigin+entered;
    if(previous){
      previous.ms=start-previous.start;
      previous.parts.gap=Math.max(0,start-previous.end);
    }
    stamp=ready;
    current={seq,time,start,end:start,ms:0,parts:{wait:ready-entered},draws:0,triangles:0,
      batches:{},opaque:0,transparent:0,programs:0,textures:0,geometries:0};
    frames.push(current);
  }
  return {
    begin,mark,frames,
    reset(){current=undefined;frames.length=0;},
    items(opaque:number,transparent:number){if(current){current.opaque=opaque;current.transparent=transparent;}},
    prepared(material:Material,mesh:Object3D,triangles:number,start:number){
      if(!current)return;
      const elapsed=performance.now()-start;
      const bucket=current.batches[category(material,mesh)]??={calls:0,triangles:0,ms:0};
      bucket.calls++;
      bucket.triangles+=triangles;
      bucket.ms+=elapsed;
    },
    observe(renderer:WebGLRenderer){
      const direct=renderer.renderBufferDirect;
      const counters=renderer.info.render;
      renderer.renderBufferDirect=function(camera,scene,geometry,material,object,group){
        if(!current)return direct.call(renderer,camera,scene,geometry,material,object,group);
        const key=category(material,object);
        const bucket=current.batches[key]??={calls:0,triangles:0,ms:0};
        const calls=counters.calls,tri=counters.triangles,start=performance.now();
        direct.call(renderer,camera,scene,geometry,material,object,group);
        bucket.ms+=performance.now()-start;
        bucket.calls+=counters.calls-calls;
        bucket.triangles+=counters.triangles-tri;
      };
      return ()=>{renderer.renderBufferDirect=direct;};
    },
    simulation(span?:Span){if(current)current.simulation=span;},
    end(info:{render:{calls:number;triangles:number};memory:{geometries:number;textures:number};programs?:unknown[]|null}){
      if(!current)return;
      mark("overlays");
      current.draws=info.render.calls;current.triangles=info.render.triangles;
      current.textures=info.memory.textures;current.geometries=info.memory.geometries;
      current.programs=info.programs?.length??0;
      current.end=performance.timeOrigin+stamp;
      current=undefined;
    },
    gpu(index:number,ms:number,scene?:number){
      const frame=frames[index];
      if(frame){frame.gpu=ms;frame.gpuScene=scene;}
    },
    // The last draw has no following callback. Keep it out of percentiles.
    complete(){return frames.slice(0,-1).filter(f=>f.ms>0);}
  };
}
export type Recorder=ReturnType<typeof frameRecorder>;

// Preserve actual overlap in a trace viewer. Per-actor spans are accumulated
// throughout a draw, so include them as arguments, never synthetic slices.
export function timelineTrace(frames:ProfileFrame[]){
  const traceEvents:Record<string,unknown>[]=[];
  const origin=Math.min(frames[0]?.start??0,frames[0]?.simulation?.start??Infinity);
  for(const [tid,name] of ["Renderer","Combat simulation","HUD"].entries())
    traceEvents.push({ph:"M",name:"thread_name",pid:1,tid,args:{name}});
  for(const f of frames){
    const args={frame:f.seq,replayMs:f.time};
    function span(tid:number,name:string,time:Span,extra={}){
      if(time.ms<=0)return;
      traceEvents.push({name,ph:"X",pid:1,tid,ts:Math.round((time.start-origin)*1000),
        dur:Math.round(time.ms*1000),args:{...args,...extra}});
    }
    const wait=f.parts.wait??0;
    span(0,"Wait for simulation",{start:f.start,ms:wait});
    span(0,"Render",{start:f.start+wait,ms:f.end-f.start-wait},
      {gpuMs:f.gpu,draws:f.draws,triangles:f.triangles,stagesMs:f.parts});
    if(f.simulation)span(1,"Prepare pose",f.simulation);
    if(f.hud)span(2,"Update HUD",f.hud);
  }
  return {traceEvents};
}

export function summary(values:number[]){
  const sorted=values.slice().sort((a,b)=>a-b);
  const sum=values.reduce((a,b)=>a+b,0);
  const q=(p:number)=>sorted[Math.ceil(p*sorted.length)-1]??0;
  return {count:values.length,sum,mean:sum/Math.max(1,values.length),p50:q(.5),p95:q(.95),p99:q(.99),peak:q(1)};
}
export const stageKeys=Object.keys(stages) as Stage[];
export function analyze(frames:ProfileFrame[],hz:number){
  const budget=1000/hz;
  const late=frames.filter(f=>f.ms>budget);
  const interval=summary(frames.map(f=>f.ms));
  const stats=stageKeys.map(key=>{
    const values=frames.map(f=>f.parts[key]??0);
    const hot=summary(late.map(f=>f.parts[key]??0));
    const all=summary(values);
    return {key,...all,late:hot.mean,peakIndex:values.indexOf(all.peak)};
  }).filter(r=>r.sum>0).sort((a,b)=>b.mean-a.mean);
  const categories=new Map<string,{name:string;calls:number;ms:number;triangles:number;peak:number;peakIndex:number}>();
  frames.forEach((f,i)=>{
    for(const [name,b] of Object.entries(f.batches??{})){
      const row=categories.get(name)??{name,calls:0,ms:0,triangles:0,peak:0,peakIndex:0};
      row.ms+=b.ms;row.calls+=b.calls;row.triangles+=b.triangles;
      if(row.peak<b.ms){row.peak=b.ms;row.peakIndex=i;}
      categories.set(name,row);
    }
  });
  const batches=[...categories.values()].sort((a,b)=>b.ms-a.ms);
  const gpu=summary(frames.flatMap(f=>f.gpu===undefined?[]:[f.gpu]));
  const hud=summary(frames.flatMap(f=>f.hud?[f.hud.ms]:[]));
  const sim=summary(frames.flatMap(f=>f.simulation?[f.simulation.ms]:[]));
  const render=summary(frames.map(f=>Math.max(0,f.end-f.start-(f.parts.wait??0))));
  return {frames:frames.length,batches,interval,render,gpu,hud,sim,budget,stats,late:late.length,
    fps:interval.mean?1000/interval.mean:0,worst:frames.findIndex(f=>f.ms===interval.peak)};
}
