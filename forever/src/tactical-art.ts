import {emblem,seals} from "./library-art.ts";
import {talentArt,talentSpec,specArt,type Spec} from "./library-identity.ts";
import type {HudData} from "./hud-data.ts";
import type {Raid} from "./raid.ts";
import type {Evidence} from "./evidence.ts";
import {portraitCrop} from "./tactical-layout.ts";

// Rasterize the library's inline SVG once. The editor only loads images
// from its own origin, so no external URL or broader CSP is needed.
function paint(id:number){
  const holder=document.createElement("template");
  holder.innerHTML=emblem(id);
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext("2d")!;
  ctx.scale(1.28,1.28);
  function layer(node:Element,fill:string,stroke:string|null){
    ctx.save();
    fill=node.getAttribute("fill")??fill;
    stroke=node.getAttribute("stroke")??stroke;
    ctx.globalAlpha*=Number(node.getAttribute("opacity")??1);
    if(node.hasAttribute("transform")){
      const m=(node as SVGGraphicsElement).transform.baseVal.consolidate()?.matrix;
      if(m)ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
    }
    if(node.localName==="g"||node.localName==="svg"){
      for(const child of node.children)layer(child,fill,stroke);
    }else{
      const path=new Path2D(node.getAttribute("d")??"");
      const n=(key:string)=>Number(node.getAttribute(key)??node.getAttribute("r"));
      if(node.localName==="ellipse"||node.localName==="circle")
        path.ellipse(n("cx"),n("cy"),n("rx"),n("ry"),0,0,Math.PI*2);
      if(fill!=="none"){ctx.fillStyle=fill;ctx.fill(path);}
      if(stroke){ctx.lineWidth=n("stroke-width")||1;ctx.strokeStyle=stroke;ctx.stroke(path);}
    }
    ctx.restore();
  }
  layer(holder.content.firstElementChild!,"#000",null);
  return canvas;
}

// Load only once the map opens. Older prepared runs have talent snapshots
// in the inspection record but no precomputed specializations on the HUD.
export function tacticalArt(stats:HudData,raid:Raid|undefined,fight:number,redraw:()=>void,records?:()=>Promise<Evidence>){
  const chapter=raid?.chapters.find(c=>c.id===fight);
  const icons=new Map<string,HTMLImageElement>(),specs=new Map<number,Spec>();
  const portraits=new Map<number,HTMLCanvasElement>();
  let opened=false,disposed=false;
  function image(src:string){
    let img=icons.get(src);
    if(!img){
      img=new Image();icons.set(src,img);
      img.onload=()=>{if(!disposed)redraw();};
      img.src=src;
    }
    return img.naturalWidth?img:undefined;
  }
  function register(id:number,spec?:Spec){
    if(!spec||disposed)return;
    specs.set(id,spec);image("/icon/"+spec.icon+".png");
  }
  function open(){
    if(opened)return;
    opened=true;
    for(const a of stats.actors)register(a.id,a.spec);
    if(records&&stats.actors.length&&!specs.size)void records().then(({inspection,start})=>{
      if(disposed||!inspection?.branches)return;
      const art=talentArt(inspection.branches);
      for(const a of stats.actors)
        register(a.id,specArt(art,a.role,talentSpec(inspection,a.id,a.role,start)));
    }).catch(error=>{if(!disposed)console.warn("Map talent records unavailable",error);});
  }
  const encounter=chapter?.encounterID;
  let painted:HTMLCanvasElement|undefined;
  function enemy(actor:number,key:number,boss:boolean){
    if(boss&&encounter&&seals[encounter]){
      const primary=stats.bosses.length<=1||stats.bosses[0]?.id===key||
        stats.combat.names[key]===chapter?.title;
      if(primary)return painted??=paint(encounter);
    }
    const saved=portraits.get(actor);
    if(saved)return saved;
    const pixels=raid?.portraits?.[actor];
    if(!pixels)return;
    const canvas=document.createElement("canvas");
    const bytes=Uint8ClampedArray.from(atob(pixels),c=>c.charCodeAt(0));
    if(bytes.length!==80*80*4)return;
    const crop=portraitCrop(bytes,80);
    canvas.width=canvas.height=crop?.size??80;
    canvas.getContext("2d")!.putImageData(new ImageData(bytes,80,80),crop?.x??0,crop?.y??0);
    portraits.set(actor,canvas);return canvas;
  }
  const file=(id?:number)=>id?image("/icon/"+id+".png"):undefined;
  return {open,enemy,file,specs,dispose(){disposed=true;for(const img of icons.values())img.onload=null;}};
}
