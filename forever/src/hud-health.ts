import type {HudData} from "./hud-data.ts";
import type {Appearance} from "./appearance.ts";

// Use the last observed sample per screen column, retaining the source timestamps
// for hover and seeking. No fabricated zero at the end of a kill.
export function healthTrace(series:HudData["bossHP"],x:(ms:number)=>number,width:number){
  const out:[number,number][]=[];
  for(const [ms,hp,max] of series){
    if(!max)continue;
    const px=Math.max(0,Math.round(x(ms))),value=Math.min(1,Math.max(0,hp/max));
    if(out.length && px===out.at(-1)![0])out[out.length-1]=[px,value];
    else out.push([px,value]);
    if(px>width)break;
  }
  return out;
}

export function bossBands(stats:HudData,appearances:Appearance[],id:number,instance:number){
  const forms=appearances.find(a=>a.id===id && a.instance===instance)?.forms??[];
  return forms.map(a=>({start:a.start,end:a.end,spell:a.spell,
    name:stats.combat.spells[a.spell]?.name??"Spell "+a.spell,icon:stats.combat.spells[a.spell]?.icon}));
}

export function drawHealth(ctx:CanvasRenderingContext2D,series:HudData["bossHP"],x:(ms:number)=>number,width:number,h:number){
  const line=healthTrace(series,x,width);
  if(!line.length)return;
  ctx.save();
  ctx.fillStyle="#fdb49b27";
  for(const pct of [.25,.5,.75])ctx.fillRect(0,Math.round(h*pct),width,1);
  ctx.beginPath();
  const y=(hp:number)=>4+(1-hp)*(h-8);
  let prev=line[0][1];
  ctx.moveTo(line[0][0],y(prev));
  for(const [px,hp] of line){
    ctx.lineTo(px,y(prev));ctx.lineTo(px,y(hp));prev=hp;
  }
  ctx.strokeStyle="#ffb797";ctx.lineWidth=2;ctx.stroke();
  ctx.lineTo(line.at(-1)![0],h);ctx.lineTo(line[0][0],h);ctx.closePath();
  const gradient=ctx.createLinearGradient(0,0,0,h);
  gradient.addColorStop(0,"#ec89696e");gradient.addColorStop(1,"#e7785521");
  ctx.fillStyle=gradient;ctx.fill();
  ctx.restore();
}
