import {timelineTrace,analyze,stageKeys,stages,type Stage,type Capture,type ProfileFrame} from "./frame-profile.ts";

const palette:Record<Stage,string>={
  wait:"#e88752",setup:"#76a4ed",actors:"#9d90ed",equipment:"#c4b8ff",attached:"#de71a3",effects:"#db88c9",blockers:"#d1b075",props:"#b4ce70",
  grass:"#72bf82",cull:"#61d0b6",world:"#5fbfc9",pack:"#599ae4",project:"#79bcf4",sort:"#6e83ee",
  submit:"#eec16a",ao:"#b290d4",overlays:"#e392a2",gap:"#56657a"
};
const ms=(n?:number)=>n===undefined?"—":n.toFixed(2);
function stamp(time:number){
  const n=Math.round(time);
  return Math.floor(n/60000)+":"+((n%60000)/1000).toFixed(3).padStart(6,"0");
}
const css=`
  :host{all:initial;color-scheme:dark;display:block;position:fixed;inset:0;z-index:2147483647;
    background:#080d14f7;color:#e4ecf7;font:14px/1.4 "Segoe UI",sans-serif;font-variant-numeric:tabular-nums;overflow:auto}
  *{box-sizing:border-box}
  main{width:min(1450px,96%);margin:clamp(12px,3vh,42px) auto}
  header,.row,nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  header{margin-bottom:20px;gap:14px}
  .grow{flex:1}
  h1,h2,p{margin:0}h1{font-size:21px;font-weight:600;letter-spacing:-.4px}h2{font-size:15px;font-weight:600}
  small,.note{color:#96a7bf;font-size:12px}
  .mark{color:#85e6d5;font:600 11px/1.6 "Segoe UI",sans-serif;letter-spacing:1.55px}
  a,button,select{font:600 12px "Segoe UI",sans-serif;cursor:pointer;background:#202c3c;border:0;color:#d9e3f0;padding:8px 11px;border-radius:4px;text-decoration:none}
  button:hover,a:hover,select:hover{background:#324259;color:#fff}
  button:disabled{opacity:.42;cursor:default}
  button[aria-pressed=true],a.primary{color:#87ecda;background:#17443f}
  .card{background:#101923;box-shadow:inset 0 0 0 1px #253446;border-radius:7px;min-width:0;padding:16px}
  .stats{display:grid;grid-template-columns:repeat(6,1fr);margin:12px 0;gap:10px}
  .stats strong{font:600 23px/1.6 "Segoe UI",sans-serif;font-variant-numeric:tabular-nums;display:block;white-space:nowrap}
  .stats .card{padding:10px 15px}
  .stats em{color:#9eafc6;font-size:13px;font-style:normal}
  .good{color:#8ce4cf}.warn{color:#ffa985}
  canvas{display:block;width:100%;height:175px;cursor:crosshair;touch-action:none;margin:6px 0;outline:none}
  canvas:focus-visible{box-shadow:0 1px #567e83}
  .body{display:grid;grid-template-columns:1.3fr 1fr;gap:12px;margin:12px 0}
  table{width:100%;border-spacing:0;font:12px/1.45 Consolas,monospace;text-align:right}
  th,td{padding:5px 6px;border-bottom:1px solid #233040}
  th{color:#8e9eb6;font-family:"Segoe UI",sans-serif;font-weight:500;white-space:nowrap}
  th:first-child,td:first-child{text-align:left;font-family:"Segoe UI",sans-serif}
  td:first-child{color:#cad7e7}
  i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:7px}
  td.bar{background:linear-gradient(to right,#294154 var(--w),transparent var(--w))}
  tbody tr{cursor:pointer}tbody tr:hover,tbody tr.pick{background:#1b2b3c}
  th button,td button{font:inherit;background:none;padding:1px;color:inherit;text-align:left}
  th button[aria-pressed=true]{color:#87ecda;background:none}
  .split{display:flex;gap:18px;flex-wrap:wrap}
  .strip{display:flex;height:14px;border-radius:3px;overflow:hidden;margin:12px 0}
  .line{display:flex;align-items:center;justify-content:space-between;margin:6px 0}
  hr{border:0;border-top:1px solid #29384a;margin:13px 0}
  .number{font:13px Consolas,monospace}
  .space{margin:10px 0}
  @media(max-width:980px){.body{grid-template-columns:1fr}.stats{grid-template-columns:repeat(3,1fr)}}
  @media(max-width:560px){.stats{grid-template-columns:repeat(2,1fr)}.card{padding:10px;overflow:auto}}
`;

export function showProfile(captures:Capture[],base:string,initial=captures.length-1){
  const host=document.createElement("div");
  document.body.append(host);
  const root=host.attachShadow({mode:"open"});
  root.innerHTML=`<style>${css}</style><main>
    <header>
      <div class="grow"><div class="mark">PULL FICTION &nbsp; / &nbsp; FRAME PROFILER</div>
      <h1></h1><small id="meta"></small></div>
      <select id="pass" aria-label="Recording"></select>
      <nav><button id="fps60">60 FPS</button><button id="fps120">120 FPS</button></nav>
      <button id="trace" title="Download the selected range for a trace viewer">Export trace</button>
      <button id="save">Export JSON</button><a id="exit">Back to replay</a>
    </header>
    <div id="stats" class="stats"></div>
    <section class="card">
      <div class="row"><h2>Frame time</h2><small class="grow" id="range"></small>
      <button id="reset">Full range</button><button id="worst">Worst frame</button></div>
      <canvas tabindex="0" aria-label="Frame time chart. Use arrow keys to step between frames."></canvas>
      <div class="row"><small class="grow">Click to inspect · Drag to zoom · Arrow keys to step</small>
      <small id="hover"></small></div>
    </section>
    <div class="body">
      <section class="card"><div class="row"><h2 class="grow">Render thread</h2><small>Click a stage to inspect its peak</small></div>
      <p class="note space" id="hint"></p>
      <table><thead><tr><th>Stage</th></tr></thead><tbody></tbody></table>
      <p class="note space">All timings in ms. Late avg covers frames over budget. Gaps include scheduling, notification work and possible GPU backpressure.</p></section>
      <section class="card"><div class="row"><h2 class="grow" id="frame"></h2>
      <button id="prev" aria-label="Previous frame">←</button><button id="next" aria-label="Next frame">→</button>
      <a class="primary" id="jump">Open moment ↗</a></div>
      <div id="detail"></div></section>
    </div>
    <section class="card space"><div class="row"><h2 class="grow">Concurrent work</h2><small>Click a lane to inspect its peak</small></div>
      <p class="note space">Timings in ms. Simulation can start before rendering. HUD samples cover JavaScript only. The HUD skips snapshots when busy. Missing GPU queries are excluded.</p>
      <table><thead><tr><th>Lane</th><th>Samples</th><th>Avg</th><th>P95</th><th>P99</th><th>Peak</th></tr></thead><tbody id="lanes"></tbody></table>
    </section>
    <section class="card space"><div class="row"><h2 class="grow">Inside draw submission</h2><small>Average per frame · Click to inspect peak CPU time</small></div>
      <p class="note space" id="batchNote"></p>
      <table><thead><tr><th>Material group</th><th>Calls</th><th id="triangleTitle">Triangles</th><th>CPU ms</th><th>Peak ms</th></tr></thead><tbody id="batches"></tbody></table>
    </section>
    <section class="card space" id="compare"><h2>All recordings</h2>
      <p class="note space">Slowest average first · Full recordings · Click to compare</p>
      <table><thead><tr><th>Encounter</th><th>Pass</th><th>FPS</th><th>P99 ms</th><th>Late</th><th>Render ms</th><th>GPU ms</th><th>HUD ms</th><th>Simulation ms</th></tr></thead><tbody id="recordings"></tbody></table>
    </section>
    <small id="foot"></small>
  </main>`;
  const get=<T extends HTMLElement=HTMLElement>(selector:string)=>root.querySelector<T>(selector)!;
  const pass=get<HTMLSelectElement>("#pass"),canvas=get<HTMLCanvasElement>("canvas");
  const ctx=canvas.getContext("2d")!;
  const keys={mean:"Avg",late:"Late avg",p95:"P95",p99:"P99",peak:"Peak"};
  let sort:keyof typeof keys="mean",hz=60,lo=0,hi=0,index=0,selected:Stage|undefined,drag:number|undefined;
  let capture:Capture,frames:ProfileFrame[],report:ReturnType<typeof analyze>;
  const escape=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const target=(time:number)=>{
    const url=new URL(base);
    for(const k of [...url.searchParams.keys()])if(!["run","gpu","shading","threaded","timeline"].includes(k))url.searchParams.delete(k);
    if(capture.renderer.startsWith("WebGPU "))url.searchParams.set("webgpu","1");
    url.searchParams.set("fight",String(capture.fight));url.searchParams.set("ms",String(Math.round(time)));
    return url.href;
  };
  function choose(){
    capture=captures[pass.selectedIndex];
    frames=capture.frames;
    if(!frames.length){get("h1").textContent="No complete frame intervals";return;}
    get("h1").textContent=capture.title+" · Pull "+capture.fight;
    get("#meta").textContent=capture.mode+"  ·  "+capture.size;
    const webgpu=capture.renderer.startsWith("WebGPU ");
    get("#triangleTitle").textContent=webgpu?"Candidate triangles":"Triangles";
    get("#batchNote").textContent=webgpu
      ?"CPU preparation for the main pass is included in Prepare draw data. Triangle counts precede GPU culling and shadow projection."
      :"Timings inside Three’s draw calls are already included in the stages above. Short calls can round to zero. GPU time is measured separately.";
    get("#foot").textContent=capture.renderer+"  ·  Callback intervals measure renderer cadence. GPU queries are asynchronous. CPU times include driver calls and thread stalls.";
    get<HTMLAnchorElement>("#exit").href=target(frames[0].time);
    range(0,frames.length);
  }
  function range(a:number,b:number){
    lo=a;hi=b;selected=undefined;
    report=analyze(frames.slice(lo,hi),hz);
    index=lo+report.worst;
    render();
  }
  function render(){
    compare();
    const {interval,render:cpu,gpu,late,budget,fps,stats}=report;
    const metric=(label:string,value:string,suffix:string,note:string,tint="")=>`<div class="card"><small>${label}</small><strong class="${tint}">${value} <em>${suffix}</em></strong><small>${note}</small></div>`;
    get("#stats").innerHTML=metric("Throughput",fps.toFixed(1),"FPS",ms(interval.p50)+" ms median",fps>=hz?"good":"warn")+
      metric("Over budget",String(late),"/ "+report.frames,ms(budget)+" ms target",late?"warn":"good")+
      metric("P99 frame",ms(interval.p99),"ms",ms(interval.peak)+" ms peak")+
      metric("Renderer",ms(cpu.mean),"ms",Math.round(cpu.sum/interval.sum*100)+"% of wall time")+
      metric("GPU",gpu.count?ms(gpu.mean):"—","ms",gpu.count+" timed frames")+
      metric("Simulation",report.sim.count?ms(report.sim.mean):"—","ms",ms(stats.find(s=>s.key==="wait")?.mean??0)+" ms wait");
    for(const n of [60,120])get("#fps"+n).setAttribute("aria-pressed",String(n===hz));
    get("#range").textContent=stamp(frames[lo].time)+" – "+stamp(frames[hi-1].time)+"  ·  "+report.frames+" intervals";
    get<HTMLButtonElement>("#reset").disabled=lo===0&&hi===frames.length;
    const top=stats.find(s=>s.key!=="gap"&&s.key!=="wait");
    get("#hint").textContent=top?stages[top.key]+" takes "+ms(top.mean)+" ms on average, "+Math.round(top.sum/cpu.sum*100)+"% of measured renderer time.":"";
    const head=get("thead tr");
    head.innerHTML="<th>Stage</th>";
    for(const k of Object.keys(keys) as (keyof typeof keys)[]){
      const button=document.createElement("button");
      button.textContent=keys[k]+(k===sort?" ↓":"");
      button.setAttribute("aria-pressed",String(k===sort));
      button.onclick=()=>{sort=k;render();};
      head.appendChild(document.createElement("th")).append(button);
    }
    const rows=[...stats].sort((a,b)=>b[sort]-a[sort]);
    const body=get("tbody");
    body.replaceChildren();
    for(const row of rows){
      const tr=document.createElement("tr");
      tr.dataset.stage=row.key;
      tr.innerHTML=`<td><button><i style="background:${palette[row.key]}"></i>${stages[row.key]}</button></td>`+
        (Object.keys(keys) as (keyof typeof keys)[]).map(k=>`<td class="${sort===k?"bar":""}" style="--w:${100*row[k]/(rows[0][sort]||1)}%">${k==="late"&&!late?"—":ms(row[k])}</td>`).join("");
      tr.onclick=()=>{selected=row.key;pick(lo+row.peakIndex);};
      body.append(tr);
    }
    const lanes=get("#lanes");lanes.replaceChildren();
    function lane(name:string,s:typeof cpu,value:(f:ProfileFrame)=>number|undefined){
      if(!s.count)return;
      const tr=document.createElement("tr");
      tr.innerHTML=`<td><button>${name}</button></td><td>${s.count}</td>`+
        [s.mean,s.p95,s.p99,s.peak].map(v=>"<td>"+ms(v)+"</td>").join("");
      tr.onclick=()=>{
        selected=undefined;
        pick(lo+frames.slice(lo,hi).findIndex(f=>value(f)===s.peak));
        canvas.scrollIntoView({block:"nearest"});
      };
      lanes.append(tr);
    }
    lane("Render worker",cpu,f=>Math.max(0,f.end-f.start-(f.parts.wait??0)));
    lane("GPU",gpu,f=>f.gpu);
    lane("Combat simulation",report.sim,f=>f.simulation?.ms);
    lane("HUD",report.hud,f=>f.hud?.ms);
    const groups=get("#batches");groups.replaceChildren();
    for(const row of report.batches){
      const tr=document.createElement("tr"),n=report.frames;
      const btn=document.createElement("button");
      btn.textContent=row.name;
      tr.innerHTML=`<td></td><td>${(row.calls/n).toFixed(1)}</td><td>${Math.round(row.triangles/n).toLocaleString()}</td>
        <td class="bar" style="--w:${100*row.ms/(report.batches[0].ms||1)}%">${ms(row.ms/n)}</td><td>${ms(row.peak)}</td>`;
      tr.firstElementChild!.append(btn);
      tr.onclick=()=>{selected=undefined;pick(lo+row.peakIndex);canvas.scrollIntoView({block:"nearest"});};
      groups.append(tr);
    }
    pick(index);
  }
  function pick(i:number){
    index=Math.max(lo,Math.min(hi-1,i));
    const f=frames[index],gpu=f.gpu;
    get("#frame").textContent="#"+f.seq+"  ·  "+stamp(f.time);
    get<HTMLButtonElement>("#prev").disabled=index===lo;
    get<HTMLButtonElement>("#next").disabled=index===hi-1;
    const jump=get<HTMLAnchorElement>("#jump");jump.title="Open at this replay time with the default camera";jump.href=target(f.time);jump.target="_blank";jump.rel="noopener";
    const line=(name:string,value:string)=>`<div class="line"><span>${name}</span><span class="number">${value}</span></div>`;
    const sections=stageKeys.filter(k=>f.parts[k]);
    const lanes=sections.slice().sort((a,b)=>f.parts[b]!-f.parts[a]!).slice(0,5);
    if(selected&&!lanes.includes(selected))lanes.push(selected);
    const dominant=lanes[0];
    const main=report.stats.find(s=>s.key===dominant);
    const prev=frames[index-1];
    const change=(x:number,y?:number)=>x.toLocaleString()+(y!==undefined&&x>y?" (+"+(x-y)+")":"");
    const buckets=Object.entries(f.batches??{}).sort((a,b)=>b[1].calls-a[1].calls);
    get("#detail").innerHTML=`<div class="strip">${sections.map(k=>`<span title="${stages[k]} · ${ms(f.parts[k])} ms" style="background:${palette[k]};width:${100*f.parts[k]!/f.ms}%"></span>`).join("")}</div>`+
      line("Callback interval",ms(f.ms)+" ms")+
      (main?`<p class="note space">${stages[main.key]} took ${ms(f.parts[main.key])} ms here. The median for this range is ${ms(main.p50)} ms.</p>`:"")+
      lanes.map(k=>line(`<i style="background:${palette[k]}"></i>${stages[k]}`,ms(f.parts[k])+" ms")).join("")+
      "<hr><h2>Parallel work</h2>"+
      line("GPU total",ms(gpu))+(f.gpuScene!==undefined?line("Scene / post-processing",ms(f.gpuScene)+" / "+ms(gpu!-f.gpuScene)):"")+
      line("Simulation for this pose",ms(f.simulation?.ms))+line("HUD for this snapshot",ms(f.hud?.ms))+
      "<small>These can overlap. A dash means no sample.</small><hr>"+
      line(capture.renderer.startsWith("WebGPU ")?"Draw calls / candidate triangles":"Draw calls / triangles",f.draws+" / "+f.triangles.toLocaleString())+
      line("Opaque / transparent items",f.opaque+" / "+f.transparent)+
      (capture.renderer.startsWith("WebGPU ")?"":line("Programs / textures / geometries",[change(f.programs,prev?.programs),change(f.textures,prev?.textures),change(f.geometries,prev?.geometries)].join(" / "))+
      "<small>Parentheses show increases since the previous frame.</small>")+
      (buckets.length?"<hr><h2>Draw calls by material</h2><p class='note space'>"+buckets.map(([name,b])=>escape(name)+" "+Number(b.calls)).join(" · ")+"</p>":"");
    root.querySelectorAll<HTMLTableRowElement>("tbody tr[data-stage]").forEach(tr=>tr.classList.toggle("pick",tr.dataset.stage===selected));
    plot();
  }
  function plot(to?:number){
    if(!report)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,r=devicePixelRatio;
    canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);ctx.scale(r,r);
    const left=45,dx=(w-left)/(hi-lo),y=h-4,scale=(h-18)/Math.max(report.interval.peak,report.budget*1.35);
    ctx.font="11px Consolas, monospace";
    let prior=h+10;
    for(const n of [report.budget,report.budget*2,report.budget*4,report.budget*8]){
      const pos=y-n*scale;if(pos<6||prior-pos<12)continue;
      prior=pos;
      ctx.fillStyle=n===report.budget?"#eec16a":"#7f92ab";
      ctx.fillText(n.toFixed(1),0,pos+4);ctx.globalAlpha=.35;ctx.fillRect(left,pos,w-left,1);ctx.globalAlpha=1;
    }
    for(let i=lo;i<hi;i++){
      const f=frames[i],x=left+(i-lo)*dx;
      let top=y;
      for(const k of stageKeys){
        if(!f.parts[k])continue;
        const size=f.parts[k]!*scale;
        ctx.fillStyle=palette[k];ctx.globalAlpha=selected&&selected!==k?.24:1;
        ctx.fillRect(x,top-size,Math.max(1,dx-.35),size);top-=size;
      }
    }
    ctx.globalAlpha=1;ctx.fillStyle="#fff";ctx.fillRect(left+(index-lo+.5)*dx,0,1.4,h);
    if(to!==undefined&&drag!==undefined){
      ctx.fillStyle="#bdeaff40";ctx.fillRect(left+(Math.min(drag,to)-lo)*dx,0,(1+Math.abs(to-drag))*dx,h);
    }
  }
  function hit(e:PointerEvent){
    const bounds=canvas.getBoundingClientRect();
    return Math.min(hi-1,Math.max(lo,lo+Math.floor((e.clientX-bounds.left-45)/(bounds.width-45)*(hi-lo))));
  }
  canvas.onpointermove=e=>{
    const i=hit(e),f=frames[i];
    get("#hover").textContent="#"+f.seq+" · "+stamp(f.time)+" · "+ms(f.ms)+" ms · "+f.draws+" draws";
    if(drag!==undefined)plot(i);
  };
  canvas.onpointerdown=e=>{if(e.button===0){drag=hit(e);canvas.setPointerCapture(e.pointerId);}};
  canvas.onpointerup=e=>{
    if(drag===undefined)return;
    const a=drag,b=hit(e);drag=undefined;selected=undefined;
    if(Math.abs(a-b)<3)pick(b);else range(Math.min(a,b),Math.max(a,b)+1);
  };
  canvas.onpointercancel=()=>{drag=undefined;plot();};
  host.addEventListener("keydown",e=>{
    e.stopPropagation();
    if(e.composedPath()[0]===pass)return;
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();pick(index+(e.key==="ArrowLeft"?-1:1));
    }
  });
  get("#prev").onclick=()=>pick(index-1);get("#next").onclick=()=>pick(index+1);
  get("#worst").onclick=()=>{selected=undefined;pick(lo+report.worst);};
  get("#reset").onclick=()=>range(0,frames.length);
  for(const n of [60,120])get("#fps"+n).onclick=()=>{hz=n;range(lo,hi);};
  function download(name:string,data:unknown){
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
    link.download=name+"-"+capture.fight+".json";link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  get("#save").onclick=()=>download("replay-frames",captures);
  get("#trace").onclick=()=>download("replay-trace",timelineTrace(frames.slice(lo,hi)));
  const recordings=captures.map((c,id)=>({c,id,a:analyze(c.frames,60)})).sort((a,b)=>a.a.fps-b.a.fps);
  function compare(){
    const body=get("#recordings");body.replaceChildren();
    for(const {a,c,id} of recordings){
      const tr=document.createElement("tr");
      const label=document.createElement("button");
      label.textContent=c.title+" · "+c.fight;
      tr.appendChild(document.createElement("td")).append(label);
      for(const value of [c.pass,a.fps.toFixed(1),ms(a.interval.p99),
        c.frames.filter(f=>f.ms>1000/hz).length+" / "+a.frames,ms(a.render.mean),
        ...[a.gpu,a.hud,a.sim].map(s=>s.count?ms(s.mean):"—")]){
        tr.appendChild(document.createElement("td")).textContent=value;
      }
      tr.classList.toggle("pick",id===pass.selectedIndex);
      tr.onclick=()=>{pass.selectedIndex=id;choose();get("header").scrollIntoView();};
      body.appendChild(tr);
    }
    get("#compare").hidden=captures.length===1;
  }
  for(const c of captures)pass.add(new Option(c.title+" · "+c.fight+" · "+c.pass));
  pass.selectedIndex=initial;pass.onchange=choose;
  choose();canvas.focus({preventScroll:true});
  new ResizeObserver(()=>plot()).observe(canvas);
}
