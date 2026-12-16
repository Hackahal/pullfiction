import type {Mark,Point,Layer} from "./plan-document.ts";
import {type Evidence,type Rule,ruleForUnit,resolveTiming} from "./plan-timing.ts";
import {defaultLink,linkDescription} from "./plan-link.ts";
import {geometryOf,distance,toolOf} from "./plan-ink.ts";
import {footprint,spellMarker,type Footprint,type Catalog} from "./plan-footprints.ts";

export const animations=["Appear","Fade","Pulse","Draw on","Move along path","Grow","Shrink"] as const;
export type Animation=typeof animations[number];
export type Prop={point:Point}&({entry:number;angle:number;opacity:number}|{groundSpell:number;elapsed:number;untimed:boolean});
type Visual=import("./spell-visuals.ts").Visual;
// Use one complete recorded kit per spell. Keep every simultaneous emitter,
// repeated file, start/loop/end transition and local offset within the kit.
export function groundKits(visuals:Visual[]){
  const kits=new Map<number,Visual[]>();
  for(const v of visuals){
    if(!v.ground?.point||v.plantedAt===undefined||v.missile)continue;
    const kit=kits.get(v.spell);
    if(!kit)kits.set(v.spell,[v]);
    else if(kit[0].plantedAt===v.plantedAt&&kit[0].id===v.id&&kit[0].instance===v.instance&&
      kit[0].ground!.point!.x===v.ground.point.x&&kit[0].ground!.point!.y===v.ground.point.y)kit.push(v);
  }
  return kits;
}
export function kitLifetime(kit:Visual[]){
  return Math.max(...kit.map(v=>v.end))-kit[0].plantedAt!;
}
export function previewElapsed(elapsed:number,lifetime:number,untimed:boolean){
  return untimed&&lifetime>0?elapsed%lifetime:elapsed;
}
export type Asset={name:string;detail:string;spell?:number;area?:Footprint;portrait?:string;rule?:Rule;preview?:string;mark:Partial<Mark>;rank?:number};

// Keep a suggestion separate from the decision to create a timed layer.
// Resolve this at drop time, including when a user changes the option
// after picking up an asset.
export function placementRule(suggestion?:Rule,autoLink=false){
  return autoLink&&suggestion?structuredClone(suggestion):undefined;
}

function suggestedTiming(rule:Rule|undefined,e:Evidence,at:number){
  if(!rule)return {};
  const {windows}=resolveTiming(rule,e);
  if(!windows.length)return {};
  const rank=windows.reduce((d,w)=>Math.min(d,Math.max(w.start-at,at-w.end,0)),Infinity);
  return {rule,rank,preview:linkDescription(rule,windows)};
}

export function encounterAssets(e:Evidence&{scene:{visuals?:Visual[];version?:string}},abilities:number[]=[],at=0,index?:Catalog){
  const {stats,scene,raid}=e;
  const mechanics:Asset[]=[],units:Asset[]=[],seen=new Set<string>();
  const add=(spell:number,detail:string,rule?:Rule)=>{
    const info=stats.combat.spells[spell];
    if(!info?.icon||spell===1)return;
    const key=spell+"/"+JSON.stringify(rule?.trigger);
    if(seen.has(key))return;
    seen.add(key);
    const area=footprint(spell,scene.version,index);
    mechanics.push({spell,name:info.name,detail,area,...suggestedTiming(rule&&defaultLink(rule),e,at),
      mark:spellMarker(spell,info.icon,info.name,area)});
  };
  for(const id of abilities)add(id,"Ability");
  const bosses=new Set(stats.bosses.map(b=>b.id));
  for(const b of stats.bosses){
    const u=stats.combat.units[b.id];if(!u)continue;
    const casts=new Set(u.casts.filter(c=>c.end>c.start&&c.outcome!=="unknown").map(c=>c.spell));
    const channels=new Set(u.channels?.map(c=>c.spell));
    for(const spell of casts)add(spell,b.name+" · Cast",ruleForUnit(e,b.id,spell,"cast"));
    for(const spell of channels)add(spell,b.name+" · Channel",ruleForUnit(e,b.id,spell,"channel"));
    // Only the release records the spell target. Keep it alongside
    // the cast when authors can use it to mark a recipient.
    for(const [,spell,target] of u.releases){
      if(target||!casts.has(spell)&&!channels.has(spell))
        add(spell,b.name+" · Release",ruleForUnit(e,b.id,spell,"release"));
    }
    for(const a of u.auras)if(bosses.has(a.source))add(a.spell,b.name+" · Aura",ruleForUnit(e,b.id,a.spell,a.harmful?"debuff":"buff"));
  }
  for(const p of stats.actors)for(const a of stats.combat.units[p.id]?.auras??[]){
    // WCL also attributes encounter debuffs to adds, the environment or
    // the carrier. Keep their precise spell IDs available for anchoring.
    if(!a.harmful&&!bosses.has(a.source))continue;
    const info=stats.combat.spells[a.spell];
    if(info)add(a.spell,a.harmful?"Raid debuff":"Raid buff",{title:info.name,
      trigger:{kind:a.harmful?"debuff":"buff",spell:a.spell,subject:{kind:"raid"}}});
  }
  for(const enemy of stats.enemies??[]){
    const id=enemy.actor;
    const unit=scene.units.find(u=>u.type==="NPC"&&u.id===id&&u.instance===enemy.instance);
    if(!unit?.entry||seen.has("npc"+unit.entry))continue;
    seen.add("npc"+unit.entry);
    units.push({name:enemy.name,detail:enemy.boss?"Boss":"Add",portrait:raid.portraits?.[id],
      mark:{creature:unit.entry,note:enemy.name},rank:enemy.boss?0:1});
  }
  const effects:Asset[]=[];
  for(const [spell,kit] of groundKits(scene.visuals??[])){
    const info=stats.combat.spells[spell];
    const label=info?.name??"Spell "+spell;
    const length=kitLifetime(kit);
    const release=ruleForUnit(e,kit[0].id,spell,"release");
    if(release&&"duration" in release.trigger)release.trigger.duration=length;
    const area=footprint(spell,scene.version,index);
    effects.push({name:label,spell:info?.icon?spell:undefined,area,detail:"Ground effect · "+(length/1000).toFixed(1)+"s",
      ...suggestedTiming(release,e,at),mark:{groundSpell:spell,...spellMarker(spell,info?.icon,label,area)}});
  }
  const byTime=(a:Asset,b:Asset)=>(a.rank??Infinity)-(b.rank??Infinity)||a.name.localeCompare(b.name);
  return {mechanics:mechanics.sort(byTime),units:units.sort(byTime),effects};
}

export function groupSelection(layers:Layer[],marks:Mark[]){
  const owner=layers.find(l=>l.marks.includes(marks[0]));
  if(!owner||owner.locked||!marks.every(m=>owner.marks.includes(m)))return false;
  const ungroup=marks[0].group&&marks.every(m=>m.group===marks[0].group);
  if(!ungroup&&marks.length<2)return false;
  const id=crypto.randomUUID();
  for(const mark of marks)if(ungroup)delete mark.group;else mark.group=id;
  return true;
}
export function animationFrame(animation:Animation|undefined,ms:number,duration:number){
  const t=Math.min(1,Math.max(0,ms/Math.max(1,duration)));
  const ramp=Math.min(1,Math.max(0,ms/Math.min(450,Math.max(1,duration))));
  const transition=Math.min(450,Math.max(1,duration/2));
  const fade=animation==="Fade"?Math.max(0,Math.min(1,ms/transition,(duration-ms)/transition)):
    animation==="Pulse"?.72+.28*Math.cos(ms*Math.PI/650):1;
  const progress=animation==="Draw on"?Math.max(0,Math.min(1,ms/Math.min(1200,Math.max(1,duration)))):1;
  return {fade,progress,scale:animation==="Grow"?.1+.9*ramp:animation==="Shrink"?1-.9*t:1,t};
}
export function animatedMark(m:Mark,frame:ReturnType<typeof animationFrame>):Mark{
  const {scale,progress,t}=frame;
  const point=m.point;
  const lerp=(a:Point,b:Point,f:number):Point=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
  if(scale!==1){
    const scaled=(p:Point)=>lerp(point,p,scale);
    return {...m,radius:m.radius&&m.radius*scale,to:m.to&&scaled(m.to),shape:m.shape&&{...m.shape,points:m.shape.points.map(scaled)}};
  }
  if(m.motion!=="Move along path"&&progress===1)return m;
  const tool=toolOf(m);
  if(tool!=="arrow"&&tool!=="route"&&tool!=="freehand")return m;
  const pts=geometryOf(m);
  let length=0;
  for(let i=1;i<pts.length;i++)length+=distance(pts[i-1],pts[i]);
  let left=length*(m.motion==="Move along path"?t:progress);
  for(let i=1;i<pts.length;i++){
    const d=distance(pts[i-1],pts[i]);
    if(left>d&&i<pts.length-1){left-=d;continue;}
    const end=lerp(pts[i-1],pts[i],d?Math.min(1,left/d):1);
    if(m.motion==="Move along path")return {...m,point:end,to:undefined,shape:undefined,radius:m.radius??.75};
    if(m.to&&pts.length===2)return {...m,to:end};
    return {...m,to:undefined,curved:false,shape:{...(m.shape??{kind:"route"}),points:[...pts.slice(1,i),end]}};
  }
  return m;
}
