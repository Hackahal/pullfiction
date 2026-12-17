import {ability,type Evidence} from "./evidence.ts";
import type {Hostile} from "./hud-hostiles.ts";
import type {Obstacle} from "./plate-layout.ts";

export type Scope="all"|"raid"|"enemies"|"selected"|number;
export type NumberSettings={
  from:Scope;to:Scope;damage:boolean;taken:boolean;heals:boolean;misses:boolean;
  melee:boolean;direct:boolean;ticks:boolean;pets:boolean;crits:boolean;minimum:number;
  group:"burst"|"spell"|"single";compact:boolean;icons:boolean;size:number;spells:Set<number>;
};
export function numberDefaults():NumberSettings{
  return {from:"all",to:"all",damage:true,taken:true,heals:false,misses:false,
    melee:true,direct:true,ticks:true,pets:true,crits:false,minimum:0,
    group:"burst",compact:true,icons:false,size:100,spells:new Set()};
}

const misses:Record<number,string>={0:"Miss",3:"Absorb",4:"Block",7:"Dodge",8:"Parry",10:"Immune",14:"Resist"};
export type HitKind="hit"|"taken"|"heal"|"miss";
export type Hit={key:number;target:number;spell:number;at:number;amount:number;count:number;
  crit:boolean;kind:HitKind;miss?:string};
export const duration=1150;
const burst=400;
function matches(scope:Scope,id:number,friendly:boolean,selected:number){
  switch(scope){
    case "all":return true;
    case "raid":return friendly;
    case "enemies":return !friendly&&id>0;
    case "selected":return !!selected&&id===selected;
    default:return id===scope;
  }
}

// Reuse the sorted chapter evidence. Binary search keeps reverse scrubbing as
// cheap as playback. Buckets have a fixed origin and never include future hits.
export function numberStream(data:Evidence,enemies:readonly Hostile[]){
  const ids=new Map<number,Map<number,number>>();
  for(const e of enemies){
    let instances=ids.get(e.actor);
    if(!instances)ids.set(e.actor,instances=new Map());
    instances.set(e.instance,e.id);
  }
  const {events,owners,players,start}=data;
  const resolve=(id:number,instance=1)=>players[id]?id:ids.get(id)?.get(instance||1)??0;
  const groups=new Map<string,Hit>();
  return function sample(t:number,s:NumberSettings,selected:number){
    const hits:Hit[]=[];
    const width=s.group==="single"?0:burst;
    const floor=t-duration-width;
    let lo=0,hi=events.length;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(events[mid].timestamp<start+floor)lo=mid+1;else hi=mid;
    }
    groups.clear();
    for(let i=lo;i<events.length;i++){
      const e=events[i],at=e.timestamp-start;
      if(at>t)break;
      if(e.type!=="damage"&&e.type!=="heal")continue;
      const target=resolve(e.targetID??0,e.targetInstance);
      if(!target)continue;
      const friendly=!!players[target],raw=e.sourceID??0,owner=owners[raw];
      if(owner&&!s.pets)continue;
      const source=owner||resolve(raw,e.sourceInstance);
      if(!matches(s.to,target,friendly,selected)||!matches(s.from,source,!!players[source],selected))continue;
      const heal=e.type==="heal",amount=e.amount??0;
      const miss=!heal&&!amount&&e.hitType!=null?misses[e.hitType]:undefined;
      if(miss?!s.misses:amount<=0||(heal?!s.heals:friendly?!s.taken:!s.damage))continue;
      const crit=e.hitType===2||e.hitType===5||e.hitType===17;
      if((s.crits&&!crit)||amount<s.minimum)continue;
      const spell=ability(e);
      if(s.spells.size&&!s.spells.has(spell))continue;
      if(e.tick?!s.ticks:spell===1?!s.melee:!s.direct)continue;
      const kind=miss?"miss":heal?"heal":friendly?"taken":"hit";
      if(width){
        const key=target+"/"+(miss||kind)+"/"+Math.floor(at/width)+"/"+(s.group==="spell"?spell:0);
        const prior=groups.get(key);
        if(prior){
          prior.amount+=amount;prior.count++;prior.crit&&=crit;
          if(prior.spell!==spell)prior.spell=0;
        }else groups.set(key,{key:i,target,spell,at,kind,amount,count:1,crit,miss});
      }else if(at>t-duration)hits.push({key:i,target,spell,at,kind,amount,count:1,crit,miss});
    }
    for(const h of groups.values())if(h.at>t-duration)hits.push(h);
    return hits;
  };
}

export function hitText(h:Hit,compact:boolean){
  if(h.miss)return h.miss;
  const a=h.amount;
  const text=compact&&a>=1000?(a>=999950?Math.round(a/100000)/10+"m":Math.round(a/100)/10+"k")
    :String(a).replace(/\B(?=(\d{3})+(?!\d))/g,",");
  return (h.kind==="heal"?"+":h.kind==="taken"?"−":"")+text;
}

type Anchor={x:number;y:number;footX:number;footY:number;opacity?:number;boss?:boolean};
export type Popup=Obstacle&{hit:Hit;text:string;size:number;alpha:number;scale:number;lane:number;icon:number};
// Allow a hit to travel beside a large model when the boss frame covers its head.
// The lane is anchored to the model, independent of digit count and crit scaling.
const lanes=[[0,0],[-1,0],[1,0],[0,1],[-1,1],[1,1],[-2,0],[2,0],
  [0,2],[-1,2],[1,2],[-2,1],[2,1],[-1,-1],[1,-1],[0,-1],[-2,-1],[2,-1]];
// When a plate moves across an existing number, try the nearest free slot
// first so a hit doesn't jump back through the model to its starting point.
const order=lanes.map((_,i)=>i);
const nearest=lanes.map(([x,y])=>{
  const cost=(i:number)=>((lanes[i][0]-x)*2.32)**2+(lanes[i][1]-y)**2;
  return [...order].sort((a,b)=>cost(a)-cost(b));
});
export function placeNumbers(hits:Hit[],t:number,s:NumberSettings,selected:number,
  points:ReadonlyMap<number,Anchor>,plates:readonly Obstacle[],obstacles:readonly Obstacle[],
  w:number,h:number,prior:ReadonlyMap<number,number>,hasIcon:(id:number)=>boolean){
  const boxes:Popup[]=[];
  const max=Math.min(48,Math.max(12,Math.floor(w*h/48000)));
  const rank=(a:Hit)=>(a.target===selected?32:0)+(points.get(a.target)?.boss?16:0)+
    (a.crit?8:0)+(a.kind==="miss"?0:4)+(prior.has(a.key)?2:0)-(t-a.at>duration*.85?3:0);
  hits.sort((a,b)=>rank(b)-rank(a)||b.at-a.at||b.amount-a.amount||a.key-b.key);
  for(const hit of hits){
    const p=points.get(hit.target);
    if(!p||p.footX<0||p.footX>w||p.footY<0||p.footY>h||p.opacity===0)continue;
    const age=(t-hit.at)/duration;
    const text=hitText(hit,s.compact);
    const icon=s.icons&&hit.spell&&hasIcon(hit.spell)?hit.spell:0;
    const size=Math.round((hit.crit?30:hit.kind==="miss"?17:22)*s.size/100);
    const scale=1+(hit.crit?.36:.17)*Math.max(0,1-age*5)**2;
    const alpha=Math.min(1,(1-age)*3.6)*(p.opacity??1);
    const width=Math.ceil((text.length*.63+(hit.count>1?1.55:0)+(icon?1.09:0))*size*scale)+6;
    const height=Math.ceil(size*scale)+4;
    const step=33*s.size/100;
    const sign=hit.key%2?1:-1;
    const baseY=Math.max(p.y,p.footY-Math.min(104,h*.13))-8-Math.min(h*.11,86)*age;
    const baseX=(p.x+p.footX)*.5+sign*Math.sin(age*2.35)*10;
    const last=prior.get(hit.key);
    for(const lane of last==null?order:nearest[last]){
      const [dx,dy]=lanes[lane];
      const left=Math.round(baseX+sign*dx*step*2.32-width/2);
      const top=Math.round(baseY-dy*step-height);
      if(top<43||left<2||left+width>w-2||top+height>h)continue;
      const overlap=(b:Obstacle)=>left<b.left+b.width+2&&left+width+2>b.left&&top<b.top+b.height+2&&top+height+2>b.top;
      if(boxes.some(overlap)||plates.some(overlap)||obstacles.some(overlap))continue;
      boxes.push({left,top,width,height,hit,text,icon,alpha,scale,size,lane});
      break;
    }
    if(boxes.length>=max)break;
  }
  return boxes;
}
