import type {Layer,Mark,Point} from "./plan-document.ts";
import type {Evidence,Window} from "./plan-timing.ts";
import type {PositionAt} from "./plan-review.ts";
import {cueSpans} from "./plan-steps.ts";
import {clipContains} from "./plan-selection.ts";
import {distance,polar,reach,type Floor} from "./plan-ink.ts";
import {partition} from "./track.ts";
import type {Unit} from "./log.ts";

export const recordingLabels={
  example:"Walkthrough only",
  paths:"Trace affected players",
  toRemoval:"Point to aura removal",
  impactMove:"Show movement away from impact",
  groups:"Find raid stacks",
  crossing:"Align with caster’s crossing",
  facing:"Aim at cast release",
  caster:"Follow caster’s position and facing",
  adds:"Follow active adds",
  toAdd:"Point from boss to add",
  addAura:"Show while the add has this aura",
  recipient:"Follow spell target",
  kick:"Mark the interrupter",
} as const;
export type RecordingMode=keyof typeof recordingLabels;

export function recordingOptions(m:Mark,layer:Layer):RecordingMode[]{
  const t=layer.rule.trigger,options:RecordingMode[]=[];
  if(m.to&&(t.kind==="buff"||t.kind==="debuff")&&t.subject.kind!=="boss")options.push("toRemoval");
  if(m.shape?.kind==="route"&&(t.kind==="buff"||t.kind==="debuff")&&t.subject.kind!=="boss")options.push("paths");
  if((m.to||m.shape?.kind==="cone")&&(t.kind==="cast"||t.kind==="channel"||t.kind==="release"))options.push("facing","caster");
  if(t.kind==="cast"||t.kind==="release"){
    if(m.to)options.push("impactMove");
    if(m.shape?.kind==="area"||m.to&&layer.marks.some(a=>a.shape?.kind==="area"&&a.replay==="crossing"))
      options.push("crossing");
  }
  if(m.radius)options.push("groups");
  if(t.kind==="add"){
    if(m.to)options.push("toAdd");
    if(m.spell&&!m.to&&!m.shape)options.push("addAura");
    if(!m.to&&!m.shape)options.push("adds");
  }
  if(t.kind==="release"&&!m.to&&!m.shape)options.push("recipient");
  if(t.kind==="cast")options.push("kick");
  options.push("example");
  return options;
}

// Rank occurrences only when opening a showcase or selecting a teaching step.
// Favor the evidence the drawing actually needs. A trace should travel, a
// frontal needs a facing, and an add must have an observed position.
export function exampleOpening(layer:Layer,windows:Window[],duration:number,
    current:(time:number)=>Layer|undefined,draw:ReturnType<typeof recordedDrawings>,
    anchors:(mark:Mark,time:number)=>number,live:boolean,preferredWave?:number){
  if(!layer.visible)return;
  const marks=layer.marks.filter(m=>m.anchor||m.replay&&m.replay!=="example");
  let best:number|undefined,score=0;
  const spans=cueSpans(layer,windows,duration);
  for(const [index,{start,end}] of spans.entries()){
    if(live&&current(start)!==layer)continue;
    // An opening formation can consist entirely of authored role markers.
    // For tracked layers still require evidence, even with static arrows.
    let value=!marks.length&&layer.marks.some(m=>!m.replay)?1:0;
    for(const m of marks){
      if(m.anchor){
        // A pull can begin before the first boss position is sampled.
        // Confirm it inside the same window and retain the opening frame.
        const first=anchors(m,start);
        value+=Math.min(4,first||anchors(m,Math.floor((start+end)/2)));
        continue;
      }
      // Summons often precede the first position packet. Look for an
      // actual drawing in this wave before discarding the opening.
      let copies=draw(m,layer,windows,start);
      if(!copies.length&&layer.rule.trigger.kind==="add"){
        for(const at of [Math.min(start+1500,end-1),Math.floor((start+end)/2)]){
          copies=draw(m,layer,windows,at);
          if(copies.length)break;
        }
      }
      if(m.replay==="paths"){
        for(const c of copies){
          const tip=c.shape?.points.at(-1);
          if(tip)value+=Math.min(30,distance(c.point,tip));
        }
      }else value+=copies.length*(m.replay==="groups"?3:6);
    }
    if(!value)continue;
    if(index+1===preferredWave)return start;
    if(end-start>=1000&&current(start+500)===layer)value+=2;
    if(value>score){best=start;score=value;}
  }
  return best;
}

// Only join recorded samples inside this occurrence. The shape an author
// drew remains available in the walkthrough even where the log is sparse.
export function recordedDrawings(e:Evidence,at:PositionAt,floor:Floor,displayAt:PositionAt=at){
  const players=e.scene.units.filter(u=>u.type==="Player");
  const actor=new Map<number,Unit|undefined>();
  for(const u of e.scene.units)if(u.type!=="Pet")actor.set(u.id,actor.has(u.id)?undefined:u);
  function source(w:Pick<Window,"actor"|"instance">){
    if(w.actor===undefined)return;
    if(w.instance===undefined)return actor.get(w.actor);
    return e.scene.units.find(u=>u.type!=="Pet"&&u.id===w.actor&&u.instance===w.instance);
  }
  // Combat uses synthetic IDs for repeated NPCs. Join them to the
  // corresponding scene instance once, before any playback or scrubbing.
  const combatID=new Map<Unit,number>();
  const targets=new Map(actor);
  for(const enemy of e.stats?.enemies??[]){
    const u=source({actor:enemy.actor,instance:enemy.instance});
    if(u){combatID.set(u,enemy.id);targets.set(enemy.id,u);}
  }
  const boss=e.stats?.bosses?.length===1?targets.get(e.stats.bosses[0].id):undefined;
  const gaps=new Map<Unit,ReturnType<typeof partition>["gaps"]>();
  const cache=new WeakMap<Window,WeakMap<Mark,Mark[]>>();
  function routes(u:Unit,w:Window,m:Mark){
    const samples=u.track.samples;
    if(!gaps.has(u))gaps.set(u,partition(u.track).gaps);
    const breaks=gaps.get(u)!;
    const out:Mark[]=[];
    let points:Point[]=[];
    function flush(){
      if(points.length>=2&&points.some(p=>distance(points[0],p)>=2))
        out.push({...m,point:points[0],shape:{kind:"route",points:points.slice(1)}});
      points=[];
    }
    for(let i=0;i<samples.length;i++){
      const s=samples[i];
      if(s.t<w.start)continue;
      if(s.t>w.end)break;
      if(i&&(breaks[i-1]||u.track.blocked?.[samples[i-1].t]))flush();
      const z=floor(s.x,s.y);
      if(z===undefined){flush();continue;}
      const p:Point=[s.x,s.y,z];
      if(points.length>1&&distance(points.at(-2)!,points.at(-1)!)<.6)points.pop();
      points.push(p);
      if(points.length===256){flush();points.push(p);}
    }
    flush();
    return out;
  }
  function position(u:Unit|undefined,t:number,sample=at):Point|undefined{
    const p=u&&sample(u,t);
    if(p&&p.kind!=="unknown"&&p.deadSince===undefined)return [p.x,p.y,p.z];
  }
  function stacks(t:number,m:Mark){
    const found:Mark[]=[];
    let pool=players.map(u=>position(u,t)).filter((p):p is Point=>!!p);
    const r=m.radius!;
    while(pool.length>=4&&found.length<2){
      let best:Point[]=[];
      for(const p of pool){
        const group=pool.filter(q=>distance(p,q)<=r&&Math.abs(q[2]-p[2])<5);
        if(group.length>best.length)best=group;
      }
      if(best.length<4)break;
      const x=best.reduce((n,p)=>n+p[0],0)/best.length,y=best.reduce((n,p)=>n+p[1],0)/best.length;
      const z=floor(x,y);
      if(z!==undefined&&best.filter(p=>distance(p,[x,y,z])<=r).length>=4)
        found.push({...m,point:[x,y,z]});
      pool=pool.filter(p=>distance(p,[x,y,0])>r*1.6&&!best.includes(p));
    }
    return found;
  }
  function aim(m:Mark,point:Point,angle:number):Mark|undefined{
    const tip=polar(point,angle,reach(m),floor);
    if(!tip)return;
    if(m.to)return {...m,point,to:tip};
    if(m.shape?.kind==="cone")return {...m,point,shape:{...m.shape,points:[tip]}};
  }
  // Show one observed sidestep per impact. The splash center may be
  // reconstructed, so use it only to rank movements. Both ends of the
  // arrow must come from the same uninterrupted player track.
  function impactMoves(m:Mark,w:Window,spell:number){
    const arrows:Mark[]=[];
    if(w.release===undefined||!m.to)return arrows;
    // Rotting Spit uses a separate spell for the splash.
    const impact=spell===1263726?1263733:spell;
    const seen=new Set<string>();
    for(const v of e.scene.visuals??[]){
      const g=v.ground;
      if(v.id!==w.actor||v.spell!==impact||!g?.point||g.stage!=="Impact"||
          w.instance!==undefined&&v.instance!==w.instance||g.witness<w.release||g.witness>=w.end)continue;
      const start=g.witness,end=Math.min(w.end,start+2500);
      const key=[start,g.point.x,g.point.y].join("/");
      if(seen.has(key))continue;
      seen.add(key);
      const center:Point=[g.point.x,g.point.y,0];
      let best:Mark|undefined,nearest=10;
      for(const player of players){
        const {samples,blocked}=player.track;
        const i=samples.findIndex(s=>s.t===start);
        if(i<0)continue;
        const point=position(player,start);
        if(!point||distance(point,center)>nearest)continue;
        if(!gaps.has(player))gaps.set(player,partition(player.track).gaps);
        const breaks=gaps.get(player)!;
        for(let j=i+1;j<samples.length&&samples[j].t<=end;j++){
          if(breaks[j-1]||blocked?.[samples[j-1].t])break;
          const to=position(player,samples[j].t);
          if(!to||distance(point,to)>15)break;
          if(distance(to,center)<distance(point,center)+4)continue;
          nearest=distance(point,center);
          best={...m,point,to,start,end};
          break;
        }
      }
      if(best)arrows.push(best);
    }
    return arrows;
  }
  // The first edge gives a drawn lane its forward direction. Map it
  // onto the cast's observed displacement. Stretch along the lane only,
  // preserving its width and the arrows' perpendicular safety margins.
  function crossing(u:Unit,w:Window,l:Layer,m:Mark):Mark[]{
    const lane=m.shape?.kind==="area"?m:l.marks.find(a=>a.shape?.kind==="area"&&a.replay==="crossing");
    if(!lane?.shape||w.release===undefined||w.interrupted)return [];
    const start=position(u,w.release);
    if(!start)return [];
    const end=u.track.samples.findLast(s=>s.t>w.release!&&s.t<=w.end);
    if(!end||u.track.breaks.some(t=>t>w.release!&&t<=end.t))return [];
    const x=end.x-start[0],y=end.y-start[1],length=Math.hypot(x,y);
    const [a,b]=[lane.point,lane.shape.points[0]],width=distance(a,b);
    if(width<1||length<Math.max(3,width*.25))return [];
    const dx=(b[0]-a[0])/width,dy=(b[1]-a[1])/width;
    const across=(p:Point)=>(p[1]-a[1])*dx-(p[0]-a[0])*dy;
    const sides=[0,...lane.shape.points.map(across)],mid=(Math.min(...sides)+Math.max(...sides))/2;
    function project(p:Point):Point|undefined{
      const k=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/width;
      const j=(across(p)-mid)/length;
      const px=start![0]+x*k-y*j,py=start![1]+y*k+x*j;
      const z=floor(px,py);
      if(z!==undefined)return [px,py,z];
    }
    const point=project(m.point);
    if(!point)return [];
    if(m.to){
      const to=project(m.to);
      return to?[{...m,point,to}]:[];
    }
    if(!m.shape)return [];
    const points=m.shape.points.map(project);
    return points.every((p):p is Point=>!!p)?[{...m,point,shape:{...m.shape,points}}]:[];
  }
  function fixed(m:Mark,w:Window,l:Layer){
    const t=l.rule.trigger;
    const u=source(w);
    if(!u)return [];
    if(m.replay==="crossing")return crossing(u,w,l,m);
    if(m.replay==="impactMove"&&(t.kind==="cast"||t.kind==="release"))return impactMoves(m,w,t.spell);
    if(m.replay==="paths"&&u.type==="Player"&&(t.kind==="buff"||t.kind==="debuff"))return routes(u,w,m);
    if(m.replay==="kick"&&t.kind==="cast"&&w.interrupted){
      const cast=e.stats.combat.units[u.id]?.casts.find(c=>c.spell===t.spell&&c.start===(w.castStart??w.start)&&c.outcome==="interrupt");
      const point=cast?.by&&position(actor.get(cast.by),cast.end,displayAt);
      return point?[{...m,point}]:[];
    }
    if(m.replay==="facing"&&(t.kind==="cast"||t.kind==="channel"||t.kind==="release")){
      if(w.release===undefined)return [];
      const pose=at(u,w.release);
      if(!pose||pose.kind==="unknown"||pose.facing===null)return [];
      const point:Point=[pose.x,pose.y,pose.z];
      const mark=aim(m,point,pose.facing);
      return mark?[mark]:[];
    }
    return [];
  }
  return (m:Mark,l:Layer,windows:Window[],t:number):Mark[]=>{
    if(!m.replay||m.replay==="example")return [];
    if(m.replay==="groups")return m.radius?stacks(t,m):[];
    const result:Mark[]=[];
    for(const w of windows){
      if(!clipContains(w,t,e.scene.duration))continue;
      // Match the visible model throughout the lead, cast and tail. A
      // caster can turn in place, so never cache this by cast or position.
      if(m.replay==="toRemoval"){
        const trigger=l.rule.trigger;
        if(!m.to||!w.actor||(trigger.kind!=="buff"&&trigger.kind!=="debuff"))continue;
        const u=source(w);
        if(u?.type!=="Player")continue;
        const aura=e.stats.combat.units[w.actor]?.auras.find(a=>a.spell===trigger.spell&&a.harmful===(trigger.kind==="debuff")&&a.last==="remove"&&a.start<=t&&t<a.end);
        if(!aura)continue;
        const point=position(u,t,displayAt),to=position(u,aura.end,displayAt);
        if(point&&to&&distance(point,to)>2)result.push({...m,point,to});
        continue;
      }
      if(m.replay==="caster"){
        const trigger=l.rule.trigger;
        if(trigger.kind!=="cast"&&trigger.kind!=="channel"&&trigger.kind!=="release")continue;
        const u=source(w),pose=u&&displayAt(u,t);
        if(!pose||pose.kind==="unknown"||pose.deadSince!==undefined)continue;
        const point:Point=[pose.x,pose.y,pose.z];
        const angle=pose.facing??Math.atan2(pose.vy,pose.vx);
        const mark=aim(m,point,angle);
        if(mark)result.push(mark);
        continue;
      }
      if(m.replay==="recipient"){
        if(l.rule.trigger.kind!=="release"||!w.target)continue;
        const point=position(targets.get(w.target),t,displayAt);
        if(point)result.push({...m,point});
        continue;
      }
      if(m.replay==="adds"||m.replay==="toAdd"||m.replay==="addAura"){
        const trigger=l.rule.trigger;
        if(trigger.kind!=="add")continue;
        const u=source(w);
        if(u?.type!=="NPC"||u.entry!==trigger.entry)continue;
        // During sparse observations, follow the same pose as the rendered
        // instance. The event window still controls spawn and despawn.
        const point=position(u,t,displayAt);
        if(!point)continue;
        if(m.replay==="toAdd"){
          const origin=position(boss,t,displayAt);
          if(origin&&m.to&&distance(origin,point)>2)result.push({...m,point:origin,to:point});
          continue;
        }
        if(m.replay==="addAura"){
          const id=combatID.get(u)??(actor.get(u.id)===u?u.id:undefined);
          if(!id||!m.spell||!e.stats.combat.units[id]?.auras.some(a=>a.spell===m.spell&&a.start<=t&&t<a.end))continue;
        }
        result.push({...m,point});
        continue;
      }
      let marks=cache.get(w);
      if(!marks)cache.set(w,marks=new WeakMap());
      let list=marks.get(m);
      if(!list)marks.set(m,list=fixed(m,w,l));
      if(m.replay==="impactMove"){
        for(const arrow of list)if(t>=arrow.start&&t<arrow.end)result.push(arrow);
      }else result.push(...list);
    }
    return result;
  };
}
