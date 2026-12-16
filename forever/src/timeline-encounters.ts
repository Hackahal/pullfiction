import type {Chapter} from "./raid.ts";
import {seals} from "./library-art.ts";

// Only adjacent attempts share a label. A return to a boss after a different
// encounter is a new segment. The bars always retain the actual pull times.
export function groupAttempts(chapters:Chapter[]){
  const groups:{id:number|undefined;title:string;pulls:Chapter[]}[]=[];
  for(const c of chapters){
    if(c.kind==="Trash")continue;
    const previous=groups.at(-1);
    if(previous&&previous.id===c.encounterID&&previous.title===c.title)previous.pulls.push(c);
    else groups.push({id:c.encounterID,title:c.title,pulls:[c]});
  }
  return groups;
}

const glyphs=new Map<number,HTMLCanvasElement>();
function glyph(id:number){
  if(!seals[id])return;
  const cached=glyphs.get(id);
  if(cached)return cached;
  const [,,color,body,detail]=seals[id];
  const image=document.createElement("canvas");
  image.width=image.height=64;
  const g=image.getContext("2d")!;
  g.translate(32,0);g.scale(.64,.64);
  g.lineWidth=3;g.lineJoin="round";
  for(let i=0;i<2;i++){
    const shape=new Path2D(body);
    g.fillStyle="#0a1018";g.fill(shape);
    g.strokeStyle=g.fillStyle="#"+color;
    g.stroke(shape);g.fill(new Path2D(detail));g.scale(-1,1);
  }
  glyphs.set(id,image);
  return image;
}

export function paintAttempts(ctx:CanvasRenderingContext2D,groups:ReturnType<typeof groupAttempts>,
  pos:(t:number)=>number,width:number,height:number,current:number,portrait:(id:number)=>HTMLCanvasElement|undefined){
  for(const [index,group] of groups.entries()){
    const first=group.pulls[0],last=group.pulls.at(-1)!;
    const left=Math.max(0,pos(first.start)),right=Math.min(width,pos(last.start+last.duration));
    if(right<=left)continue;
    const span=right-left;
    ctx.fillStyle="#a5bec616";ctx.fillRect(left,1,Math.max(1,span-1),height-3);
    for(const c of group.pulls){
      const x=pos(c.start),w=Math.max(1,pos(c.start+c.duration)-x-1);
      const color=c.reason?"#607480":c.kind==="Wipe"?"#d78070":"#73d3ba";
      ctx.fillStyle=color+(c.pending?"69":"cd");
      ctx.fillRect(x,height-19,w,15);
      ctx.fillStyle=color;ctx.fillRect(x,height-19,w,2);
      if(c.id===current){ctx.fillStyle="#f1ffff";ctx.fillRect(x,height-4,w,3);}
    }
    // Let short encounters use empty time up to the next label, without
    // stretching the actual interval. At very small widths keep the emblem.
    const next=groups[index+1]?.pulls[0];
    const edge=next?Math.min(width,pos(next.start)-1):width;
    const space=edge-left;
    if(space<9)continue;
    const hero=group.pulls.map(c=>portrait(c.id)).find(Boolean)??(group.id?glyph(group.id):undefined);
    let x=left+1;
    if(hero){
      const size=Math.min(23,space-1);
      ctx.drawImage(hero,x,13-size/2,size,size);x+=size+2;
    }
    ctx.font="600 12px Segoe UI";ctx.fillStyle="#e1edf3";
    const count=group.pulls.length>1?" ×"+group.pulls.length:"";
    const short=group.id&&seals[group.id]?.[1]||group.title.split(/[, ]/)[0];
    const label=[group.title+count,short+count,short,count].find(s=>s&&ctx.measureText(s).width+2<=edge-x);
    if(label)ctx.fillText(label,x,17);
  }
}
