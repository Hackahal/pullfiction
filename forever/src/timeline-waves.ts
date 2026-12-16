import {assignRows,engagementWaves,type Engagement} from "./engagements.ts";

// Allocate rows from the complete wave once. Cropping to the viewport must
// never stretch the surviving clips or move an actor into another lane.
export function layoutWaves(entries:Engagement[],height:number){
  return engagementWaves(entries).map(wave=>{
    const rows=assignRows(wave.items);
    const lanes=rows.reduce((n,m)=>Math.max(n,m.lane+1),1);
    const header=lanes===1?0:Math.min(24,Math.max(16,height-lanes*3-2));
    const pitch=(height-header-2)/lanes;
    const clips=rows.map((entry,i)=>{
      const y=header+Math.floor(pitch*entry.lane)+1;
      const bottom=header+Math.floor(pitch*(entry.lane+1))+1;
      return {entry:wave.items[i],lane:entry.lane,y,h:Math.max(1,bottom-y-(pitch>=3?1:0))};
    });
    const types=[...new Map(wave.items.map(m=>[m.id,m])).values()];
    const deltas=new Map<number,number>();
    for(const entry of wave.items){
      deltas.set(entry.start,(deltas.get(entry.start)??0)+1);
      deltas.set(entry.end,(deltas.get(entry.end)??0)-1);
    }
    let active=0,peak=0;
    const counts=[...deltas].sort(([a],[b])=>a-b).map(([time,change])=>{
      active+=change;
      peak=Math.max(peak,active);
      return {time,active};
    });
    return {...wave,header,clips,types,height,counts,peak};
  });
}
export type Waves=ReturnType<typeof layoutWaves>;

// An expanded group summarizes the concurrent enemies. The children below
// keep the exact lifetimes, including gaps and overlapping instances.
export function paintPopulation(ctx:CanvasRenderingContext2D,waves:Waves,pos:(t:number)=>number,peak:number){
  for(const wave of waves){
    const base=wave.height-2;
    const boss=wave.items[0].boss;
    for(let i=0;i<wave.counts.length-1;i++){
      const {time,active}=wave.counts[i];
      if(!active)continue;
      const left=pos(time),span=Math.max(1,pos(wave.counts[i+1].time)-left);
      const h=Math.max(3,Math.round((base-5)*active/Math.max(1,peak)));
      ctx.fillStyle=boss?"#a058466e":"#40859361";
      ctx.fillRect(left,base-h,span,h);
      ctx.fillStyle=boss?"#f5a086":"#8ecfdd";
      ctx.fillRect(left,base-h,span,1.5);
      if(span>=32){
        ctx.font="600 11px Segoe UI";
        ctx.fillStyle="#deedf3";
        ctx.fillText(String(active),left+6,base-h+(h<16?-4:13));
      }
    }
  }
}

export function waveHit(waves:Waves,at:number,y:number,msPerPixel:number){
  const wave=waves.find(w=>at>=w.start&&at<=Math.max(w.start+msPerPixel,w.end));
  if(!wave)return {};
  if(y<wave.header)return {group:wave.items};
  const clip=wave.clips.find(c=>y>=c.y&&y<c.y+c.h+1&&at>=c.entry.start&&at<=Math.max(c.entry.start+msPerPixel,c.entry.end));
  return clip?{m:clip.entry}:{};
}

export function paintWaves(ctx:CanvasRenderingContext2D,waves:Waves,pos:(t:number)=>number,width:number,
  portrait:(id:number)=>HTMLCanvasElement|undefined,title:(fight:number)=>string|undefined,selected?:Engagement){
  for(const wave of waves){
    const boss=wave.items[0].boss;
    const x=pos(wave.start),end=pos(wave.end),left=Math.max(0,x),w=Math.min(width,end)-left;
    if(end-x<12){
      // At report scale, dozens of subpixel starts and deaths would
      // flicker over each other. Keep the occupied interval legible.
      ctx.fillStyle=boss?"#b8735f":"#6096a6";
      ctx.fillRect(x,3,Math.max(1,end-x),wave.height-6);
      continue;
    }
    if(wave.header&&w>0){
      const h=wave.header;
      ctx.fillStyle=boss?"#9c584459":"#49849645";
      ctx.fillRect(x,1,Math.max(1,end-x-1),h-2);
      if(w>12){
        ctx.save();ctx.beginPath();ctx.rect(left,0,w,h);ctx.clip();
        let tx=left+2;
        const size=h-2;
        for(const m of wave.types.slice(0,boss?5:3)){
          const image=portrait(m.id);
          if(!image||tx>left+w)continue;
          ctx.drawImage(image,tx,1,size,size);
          tx+=size+2;
        }
        ctx.font=boss?"600 12px Segoe UI":"600 11px Segoe UI";
        ctx.fillStyle=boss?"#ffe2d6":"#cce8f1";
        const label=wave.types.length===1?wave.items[0].name+"  ×"+wave.items.length:
          boss?title(wave.fight)??"Bosses":wave.items.length+" enemies";
        ctx.fillText(label,tx+4,h/2+4);
        ctx.restore();
      }
    }
    for(const {entry:m,lane,y,h} of wave.clips){
      const a=pos(m.start),b=pos(m.end);
      if(a>width||b<0)continue;
      const span=Math.max(1.25,b-a);
      ctx.fillStyle=wave.header?(boss?(lane%2?"#b8735f":"#d18b70"):(lane%2?"#538898":"#69a6b5")):
        (boss?"#a058466e":"#40859361");
      ctx.fillRect(a,y,span,h);
      ctx.fillStyle=boss?"#ffc3a0":"#b9eff7";ctx.fillRect(a,y,Math.min(span,1.5),h);
      if(!wave.header){
        ctx.fillStyle=boss?"#f5a086a6":"#8ecfdda6";ctx.fillRect(a,y+h-2,span,2);
        if(w>12){
          ctx.save();ctx.beginPath();ctx.rect(left,y,w,h-2);ctx.clip();
          const art=portrait(m.id),size=Math.min(36,h-4,w-2);
          if(art)ctx.drawImage(art,left+1,y+(h-size)/2,size,size);
          ctx.fillStyle="#f3f6f7";ctx.font="600 12px Segoe UI";
          let tx=left+(art?size+6:7);
          const name=m.name+(m.instance>1?"  #"+m.instance:"");
          ctx.fillText(name,tx,y+h/2+4);
          tx+=ctx.measureText(name).width+14;
          const seconds=(m.end-m.start)/1000;
          const duration=seconds<60?seconds.toFixed(1)+"s":Math.floor(seconds/60)+":"+String(Math.floor(seconds%60)).padStart(2,"0");
          ctx.font="11px Segoe UI";ctx.fillStyle="#d6dbe2";
          ctx.fillText(duration+"   ·   "+m.first+" → "+m.last,tx,y+h/2+4);
          ctx.restore();
        }
      }
      if(m.last==="last seen"||m.last==="wipe"){
        ctx.fillStyle="#0a10197a";ctx.fillRect(b-Math.min(span,4),y,Math.min(span,4),h);
        ctx.fillStyle="#fff9";
        for(let j=1;j<h;j+=5)ctx.fillRect(b-1,y+j,1,2);
      }
      if(selected===m){
        ctx.strokeStyle="#9cffef";ctx.lineWidth=1.5;
        ctx.strokeRect(a+1,y+.5,Math.max(1,span-2),Math.max(1,h-1));
      }
    }
  }
}
