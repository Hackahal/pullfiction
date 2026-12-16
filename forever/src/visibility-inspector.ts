import * as T from "three";
import {flightStep,turn} from "./replay-camera.ts";
import type {ObserverView,VisibilityCounts} from "./game-bridge.ts";

type Send=(pose?:ObserverView,update?:(stats:VisibilityCounts)=>void)=>void;

// Project the capture camera's rays in the observer's view. Clip each
// segment against the near plane before dividing by w when flying through.
export function guides(source:T.PerspectiveCamera,view:T.PerspectiveCamera,focus:number){
  const origin=source.position;
  const lines:[T.Vector3,T.Vector3,boolean][]=[];
  const point=(p:T.Vector3)=>p.clone().applyMatrix4(view.matrixWorldInverse);
  const near=-view.near;
  function line(a:T.Vector3,b:T.Vector3,dim=false){
    const p=point(a),q=point(b);
    if(p.z>near&&q.z>near)return;
    if(p.z>near)p.lerp(q,(near-p.z)/(q.z-p.z));
    if(q.z>near)q.lerp(p,(near-q.z)/(p.z-q.z));
    lines.push([p.applyMatrix4(view.projectionMatrix),q.applyMatrix4(view.projectionMatrix),dim]);
  }
  const span=Math.tan(source.fov*Math.PI/360)/source.zoom;
  // Keep the guide corners on the same radial boundary as the renderer.
  const extent=Math.min(source.far,Math.max(focus*6,view.position.distanceTo(origin)*3));
  const end=extent/Math.hypot(1,span,span*source.aspect);
  for(const d of [Math.min(4,focus*.25),focus,focus*3,end]){
    if(d>end)continue;
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
      new T.Vector3(x*span*d*source.aspect,y*span*d,-d).applyMatrix4(source.matrixWorld));
    for(let i=0;i<4;i++){
      if(d===end)line(origin,corners[i]);
      else line(corners[i],corners[(i+1)%4],d!==focus);
    }
  }
  return lines;
}

export function visibilityInspector(source:T.PerspectiveCamera,pivot:T.Vector3,send:Send,signal:AbortSignal,
  start:()=>boolean,end:()=>void){
  const view=new T.PerspectiveCamera(),fixed=new T.PerspectiveCamera();
  const direction=new T.Vector3(),delta=new T.Vector3(),target=new T.Vector3();
  const keys=new Set<string>();
  const root=document.createElement("section");
  root.id="visibilityInspector";
  root.innerHTML=`<style>
    body:has(#visibilityInspector) :is(#hud,#stats:not(.liveFrames),#hint){visibility:hidden!important}
    body:has(#visibilityInspector)>#stats.liveFrames{z-index:2147483641}
    #visibilityInspector{position:fixed;inset:0;z-index:2147483640;color:#e3edf3;font:13px/1.45 system-ui;user-select:none;touch-action:none}
    #visibilityInspector canvas{position:absolute;inset:0;width:100%;height:100%;background:transparent;pointer-events:none}
    #visibilityInspector nav,#visibilityInspector aside,#visibilityInspector footer{position:absolute;display:flex;align-items:center;gap:12px;padding:10px 14px;background:#0b111be8;box-shadow:0 6px 26px #0005;backdrop-filter:blur(16px);border-radius:4px;visibility:visible;pointer-events:auto}
    #visibilityInspector nav{left:16px;right:16px;top:16px;flex-wrap:wrap}
    #visibilityInspector aside{top:auto;bottom:68px;left:16px;align-items:start;gap:3px;flex-direction:column;font-variant-numeric:tabular-nums}
    #visibilityInspector footer{bottom:16px;left:16px;right:auto;top:auto;width:auto;height:auto;color:#c3ced8;max-width:calc(100% - 32px)}
    #visibilityInspector button{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font:inherit;color:#edf4fc;background:#ffffff0c;padding:6px 11px;border:0;border-radius:3px}
    #visibilityInspector button:hover,#visibilityInspector button[aria-pressed=true]{background:#295253}
    #visibilityInspector b{font-size:11px;letter-spacing:1.2px;color:#7ce6dd}
    #visibilityInspector em{margin-right:auto;font-style:normal;color:#a6bbc9}
    #visibilityInspector kbd{font:11px system-ui;color:#b9c9d3}
    #visibilityInspector output{font:inherit;white-space:pre;color:#eef6ff}
    @media(max-width:850px){#visibilityInspector nav{gap:4px}#visibilityInspector footer{font-size:11px}}
  </style>
  <canvas></canvas><nav><b>VISIBILITY</b><em></em><button data-wide>Overview</button><button data-side>Side view</button><button data-align>Align</button>
  <button data-guides aria-pressed="true">Frustum <kbd>G</kbd></button>
  <button data-reference aria-pressed="false">Compare <kbd>R</kbd></button>
  <button data-exit>Return <kbd>Esc</kbd></button></nav>
  <aside><b>FROZEN CAMERA</b><output>Capturing draw list…</output></aside>
  <footer>Right-drag to look · WASD to fly · Space / C to rise or descend · Shift to boost · Hold R for the observer’s view</footer>`;
  const get=(q:string)=>root.querySelector<HTMLElement>(q)!;
  const overlay=root.querySelector("canvas")!,ctx=overlay.getContext("2d")!;
  let focus=40,request=0,last=0,looking=false,rays=true,compare=false;
  const active=()=>root.isConnected;
  function update({calls,excluded,stats:v}:VisibilityCounts){
    const n=(x:number)=>x.toLocaleString("en-US");
    if(!v.length){get("output").textContent=`WebGL · ${n(calls)} unbatched scene draws`;return;}
    get("output").textContent=`${n(calls)} scene draws queued · ${excluded} meshes skipped early\n${n(v[8]-v[9])} / ${n(v[8])} terrain cells kept\n${n(v[12]-v[13])} / ${n(v[12])} building / water sections kept\n${n((v[11]+v[15])/3)} world triangles skipped\n${n(v[0]-v[1])} / ${n(v[0])} small model draws kept\n${n(v[2]-v[3])} / ${n(v[2])} placement instances kept\n${n(v[4]-v[5])} / ${n(v[4])} particles kept`;
  }
  function paint(){
    const w=innerWidth,h=innerHeight,ratio=Math.min(2,devicePixelRatio);
    if(overlay.width!==Math.round(w*ratio)||overlay.height!==Math.round(h*ratio)){
      overlay.width=Math.round(w*ratio);overlay.height=Math.round(h*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    if(!rays)return;
    for(const [a,b,dim] of guides(fixed,view,focus)){
      ctx.beginPath();ctx.moveTo((a.x+1)*w/2,(1-a.y)*h/2);ctx.lineTo((b.x+1)*w/2,(1-b.y)*h/2);
      ctx.setLineDash(dim?[5,6]:[]);
      ctx.strokeStyle="#05171b9c";ctx.lineWidth=3;ctx.stroke();
      ctx.strokeStyle=dim?"#90dfdd9c":"#72ede4df";ctx.lineWidth=1.3;ctx.stroke();
    }
    const p=fixed.position.clone().applyMatrix4(view.matrixWorldInverse);
    if(p.z>=-view.near)return;
    p.applyMatrix4(view.projectionMatrix);
    const x=(p.x+1)*w/2,y=(1-p.y)*h/2;
    ctx.fillStyle="#78ede2";ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#07131ae6";ctx.fillRect(x-53,y-32,106,22);
    ctx.font="600 11px system-ui";ctx.textAlign="center";ctx.fillStyle="#92fff1";ctx.fillText("RAID CAMERA",x,y-17);
  }
  function advance(now:number){
    view.getWorldDirection(direction);
    flightStep(direction,keys,Math.max(0,Math.min(.06,(now-last)/1000))*.32,delta);
    last=Math.max(last,now);view.position.add(delta);
  }
  function frame(now:number){
    request=0;
    if(!active())return;
    advance(now);view.updateMatrixWorld();
    const reference=compare||keys.has("KeyR");
    get("[data-reference]").setAttribute("aria-pressed",String(reference));
    const limit=!reference&&fixed.far<65536?" · "+Math.round(fixed.far)+" yd draw limit":"";
    get("em").textContent=(reference?"Observer visibility":"Frozen draw list")+" · "+Math.round(view.position.distanceTo(fixed.position))+" yd from camera"+limit;
    send({eye:view.position.toArray(),rotation:view.quaternion.toArray(),reference,cameraAt:performance.timeOrigin+performance.now()},update);
    paint();
    if(["KeyW","KeyS","KeyA","KeyD","KeyC","Space"].some(k=>keys.has(k)))queue();
  }
  function queue(){if(active()&&!request)request=requestAnimationFrame(frame);}
  function side(){
    view.position.copy(fixed.position).add(new T.Vector3(focus*1.5,focus*1.1,-focus*.4).applyQuaternion(fixed.quaternion));
    view.lookAt(target);queue();
  }
  function open(){
    if(active()||!start())return;
    document.querySelector<HTMLElement>("#hud .settings")!.hidden=true;
    fixed.copy(source);fixed.updateMatrixWorld();
    view.copy(fixed);view.near=.12;view.updateProjectionMatrix();
    focus=T.MathUtils.clamp(fixed.position.distanceTo(pivot),12,140);
    target.copy(fixed.position).addScaledVector(fixed.getWorldDirection(direction),focus*.54);
    compare=false;last=performance.now();get("output").textContent="Capturing draw list…";
    document.body.append(root);side();
  }
  function close(){
    if(!active())return;
    cancelAnimationFrame(request);request=0;looking=false;keys.clear();root.remove();
    if(!signal.aborted){send();end();}
  }
  function toggle(){if(active())close();else open();}
  get("[data-exit]").onclick=close;get("[data-side]").onclick=side;
  get("[data-wide]").onclick=()=>{
    view.copy(fixed);
    view.translateZ(Math.max(800,focus*12));
    queue();
  };
  get("[data-align]").onclick=()=>{view.copy(fixed);queue();};
  get("[data-reference]").onclick=()=>{compare=!compare;queue();};
  get("[data-guides]").onclick=e=>{rays=!rays;(e.currentTarget as HTMLElement).setAttribute("aria-pressed",String(rays));queue();};
  root.oncontextmenu=e=>e.preventDefault();
  root.onpointerdown=e=>{
    if(e.button!==2)return;
    root.setPointerCapture(e.pointerId);looking=true;e.preventDefault();
  };
  root.onpointermove=e=>{
    if(!looking||!(e.buttons&2))return;
    view.getWorldDirection(direction);turn(direction,e.movementX,e.movementY);
    view.lookAt(direction.add(view.position));queue();
  };
  root.onlostpointercapture=()=>{looking=false;};
  root.onwheel=e=>{view.translateZ(Math.sign(e.deltaY)*3);queue();e.preventDefault();};
  const key=(e:KeyboardEvent)=>{
    if(!active()&&(e.code!=="F8"||e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement))return;
    if(e.metaKey||e.altKey||e.code==="Tab")return;
    e.stopImmediatePropagation();
    if(e.code==="Enter"&&e.target instanceof HTMLButtonElement)return;
    e.preventDefault();
    if(e.type==="keyup"){
      if(keys.has(e.code)){advance(performance.now());keys.delete(e.code);queue();}
      return;
    }
    if(e.repeat)return;
    if(e.code==="F8")return toggle();
    if(e.code==="Escape"||e.key==="Escape")return close();
    if(e.code==="KeyG")return get("[data-guides]").click();
    advance(performance.now());
    keys.add(e.code);queue();
  };
  window.addEventListener("keydown",key,{signal,capture:true});
  window.addEventListener("keyup",key,{signal,capture:true});
  window.addEventListener("blur",()=>{keys.clear();looking=false;queue();},{signal});
  window.addEventListener("resize",close,{signal});
  signal.addEventListener("abort",close,{once:true});
  return {open,active};
}
