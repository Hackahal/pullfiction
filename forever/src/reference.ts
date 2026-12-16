import type * as T from "three";
import type { DrawnActor } from "./actors.ts";
import type { Scene } from "./scene.ts";

export type Reference = {fight:number;id:number;stamp:number;at:number;expectedHP?:number;hp?:number;
  cast?:string;castSpell?:number;castAt?:number;template?:number;failures:string[];
  effect?:{spell:number;kit:number;name:string;alpha?:number};
  mechanic?:"Mushroom growth"|"Spore burst"|"Mushrooms after burst"|"Mushroom expiry"};
export type Evidence = {pixels:number;unstable:number;targets:number;entries:number[];castCue?:boolean;opacityPixels?:number;
  activeClip?:number; failures:string[]};

function differs(a:Uint8Array,b:Uint8Array,i:number) {
  return Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>3;
}
export function pixelChanges(a:Uint8Array,b:Uint8Array,control?:Uint8Array) {
  if (!a.length || a.length!==b.length || a.length%4 || control && control.length!==a.length)
    throw Error("Invalid framebuffer pair");
  let changed=0;
  for (let i=0;i<a.length;i+=4)
    if (differs(a,b,i) && (!control || !differs(a,control,i) && differs(control,b,i))) changed++;
  return changed;
}

export function evaluate(p:Reference,e:Omit<Evidence,"failures">) {
  const failures=[...p.failures];
  const expired=p.mechanic==="Mushroom expiry";
  if (expired && (e.targets || e.pixels)) failures.push("mushrooms outlived summon duration");
  if (!expired && !e.targets) failures.push("subject missing");
  if (p.template && !e.entries.includes(p.template)) failures.push("wrong displayed form");
  if (p.cast && !e.castCue) failures.push("cast absent from playback cues");
  if (e.unstable) failures.push("unstable control frame");
  if (p.effect?.alpha!==undefined && !e.opacityPixels) failures.push("no measurable opacity change");
  if (!expired && e.pixels<8) failures.push("no measurable pixel contribution");
  return {...e,failures};
}

// Render A/B/A with the same camera, world, particles, time and lighting.
// Removing only body materials leaves unrelated children, gear and effects in
// place. This detects a model that was scheduled but wholly transparent or
// occluded. It cannot certify the shape, colour or fidelity to the source.
export function measureReference(p:Reference,data:Scene,actors:DrawnActor[],combat:T.Scene,
    renderer:T.WebGLRenderer,render:()=>void,preview:HTMLCanvasElement) {
  const gl=renderer.getContext();
  function frame() {
    render();
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const rgba=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
    if (gl.getError()!==gl.NO_ERROR) throw Error("WebGL readback failed");
    return rgba;
  }
  const subjects=actors.filter(a=>p.mechanic ? a.unit.entry===274411 : a.unit.id===p.id);
  const items=new Set<T.Object3D|T.Material>();
  if (p.effect || p.mechanic==="Spore burst") {
    combat.traverseVisible(node=>{
      if (node.userData.spell===(p.effect?.spell ?? 1315458) && (!p.effect || node.userData.kit===p.effect.kit) &&
          node.parent && subjects.some(s=>s.mesh===node.parent)) items.add(node);
    });
  } else for (const a of subjects) for (const mat of a.mesh.material) if (mat.visible) items.add(mat);
  const a=frame();
  preview.width=480;
  preview.height=270;
  preview.getContext("2d")!.drawImage(renderer.domElement,0,0,480,270);
  let b:Uint8Array;
  try {
    for (const item of items) item.visible=false;
    b=frame();
  } finally {for (const item of items) item.visible=true;}
  // Perturb only the matching effect's actual GPU uniforms. A visibility
  // difference alone would pass even if the shader ignored the DB2 opacity.
  let opaque:Uint8Array|undefined;
  if (p.effect?.alpha!==undefined) {
    const expected=p.effect.alpha;
    const uniforms=new Map<{value:number},number>();
    for (const item of items) if ("traverseVisible" in item) item.traverseVisible(node=>{
      if (!("material" in node)) return;
      for (const material of Array.isArray(node.material)?node.material:[node.material]) {
        const u=material.uniforms?.effectAlpha;
        if (!u || !Number.isFinite(u.value) || Math.abs(u.value-expected)>1e-6)
          throw Error("Incorrect effect opacity on "+p.effect?.name);
        uniforms.set(u,u.value);
      }
    });
    try {
      for (const u of uniforms.keys()) u.value=1;
      opaque=frame();
    } finally {for (const [u,value] of uniforms) u.value=value;}
  }
  const control=frame();
  const castCue=p.cast ? !!p.castSpell && data.cues.some(c=>c.id===p.id && c.spell===p.castSpell &&
    c.kind==="cast" && Math.abs(c.t-(p.castAt ?? p.at))<=2000) : undefined;
  return evaluate(p,{targets:p.effect || p.mechanic==="Spore burst"?items.size:subjects.length,entries:subjects.map(a=>a.display.entry),
    pixels:pixelChanges(a,b,control),unstable:pixelChanges(a,control),castCue,activeClip:subjects[0]?.action,
    opacityPixels:opaque && pixelChanges(a,opaque,control)});
}

function el<K extends keyof HTMLElementTagNameMap>(tag:K,parent:HTMLElement,text?:string) {
  const node=document.createElement(tag);
  if(text!==undefined) node.textContent=text;
  parent.append(node);
  return node;
}

// Fixed Vexillum expectations transcribed from the report and client tables.
// The probes must survive a missing visual, so never select from scheduled effects.
export function effectReferences(points:Reference[]):Reference[] {
  const checks:Reference[]=[];
  for (const [fight,id,at,spell,kit,name,alpha] of [
    [1,37,13755,412538,235,"Ignite",undefined],
    [72,335,5483,1325758,280023,"Death Mark",undefined],
    [72,335,9483,1325758,280023,"Death Mark · late",undefined],
    [72,13,12563,23894,277751,"Bloodthirst",.15],
  ] as const) {
    const anchor=points.find(p=>p.fight===fight);
    if (anchor) checks.push({fight,id,at,effect:{spell,kit,name,alpha},failures:[],
      stamp:Math.round(anchor.stamp+(at-anchor.at)/1000)});
  }
  return checks;
}

export async function referenceReview(points:Reference[],capture:(p:Reference,c:HTMLCanvasElement)=>Promise<Evidence>) {
  const main=el("main",document.body);
  main.className="review";
  el("h1",main,"Hyjal Summit  /  Replay evidence");
  const progress=el("p",main,"Preparing client assets…");
  el("p",main,"Video timestamps use one shared clock. HP and casts check timing. Changed pixels measure the subject’s contribution in this replay camera. Open the source to compare its appearance.");
  const grid=el("section",main);
  const checks=[...points,...effectReferences(points)];
  const ancient=points.find(p=>p.fight===5);
  if (ancient) for (const [at,mechanic] of [[28500,"Mushroom growth"],[31300,"Spore burst"],[43578,"Mushroom expiry"]] as const)
    checks.push({fight:5,id:78,at,mechanic,stamp:Math.round(ancient.stamp+(at-ancient.at)/1000),failures:[]});
  // An independent observation from Dyse's 13:11 frame. A cap is still
  // visible after even the last mushroom's release animation has ended.
  if (ancient) checks.push({fight:5,id:78,at:ancient.at-6000,stamp:791,mechanic:"Mushrooms after burst",failures:[]});
  checks.sort((a,b)=>a.stamp-b.stamp);
  let completed=0,problems=0;
  for (const p of checks) {
    const card=el("article",grid);
    const canvas=el("canvas",card);
    const label="Fight "+p.fight+" · +"+(p.at/1000).toFixed(2)+"s";
    el("h2",card,label+" · "+(p.effect?.name ?? p.mechanic ?? p.cast ?? (p.template?"Form "+p.template:"Boss")));
    try {
      const result=await capture(p,canvas);
      const note=result.failures.join(", ");
      if (note) {problems++;el("strong",card,note);}
      el("p",card,[p.expectedHP!==undefined && "HP "+(p.hp ?? "?")+"% / "+p.expectedHP+"%",
        result.targets+(result.targets===1?" subject":" subjects"),result.pixels.toLocaleString()+" changed pixels",
        result.opacityPixels!==undefined && result.opacityPixels.toLocaleString()+" pixels affected by opacity",
        result.unstable>0 && result.unstable.toLocaleString()+" control pixels changed",
        result.activeClip!==undefined && "Action "+result.activeClip,
        (p.effect || p.mechanic) && (p.mechanic==="Mushrooms after burst" ? "Video observation" : "Log and client timing")].filter(Boolean).join(" · "));
    } catch (error) {
      problems++;
      el("strong",card,String(error));
    }
    const source=el("a",card,"Recording");
    source.target="_blank";source.rel="noopener noreferrer";
    source.href="https://www.youtube.com/watch?v=x1_Rr0X6v10&t="+p.stamp+"s";
    const replay=el("a",card,"Replay");
    replay.href="/?fight="+p.fight+"&ms="+p.at;
    replay.target="_blank";replay.rel="noopener";
    progress.textContent=(++completed)+" / "+checks.length+" checks · "+problems+" flagged · "+
      (points.length+Number(!!ancient))+" video anchors · "+(checks.length-points.length-Number(!!ancient))+" mechanics probes";
  }
  if (problems) console.error("Reference checks flagged "+problems+" frames");
}
