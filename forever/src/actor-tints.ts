import type { readPull } from "./log.ts";
import type { ActorTint, Appearance } from "./appearance.ts";

type Row=Record<string,unknown>;
type Actor={id:number;instance:number};
export type TintAura=Actor & ActorTint & {spell:number;kit:number};

// CharProc 1 stores 0x00RRGGBB in the first float. Only handle the
// paired, model-free StateKit holds with no delay or secondary controls.
export function stateTint(visual:Row,events:Row[],kit:Row,kitId:number,proc:Row) {
  const values=proc.values;
  if (proc.type!==1 || !Array.isArray(values) || values.length!==4 ||
      !Number.isInteger(values[0]) || values[0]<0 || values[0]>0xffffff ||
      values[1]!==0 || (values[2]!==0 && values[2]!==2) || values[3]!==0 ||
      !Array.isArray(kit.proceduralEffects) || kit.proceduralEffects.length!==1 ||
      !Array.isArray(kit.effects) || kit.effects.length || visual.hasMissile ||
      (visual.authored as Row|undefined)?.StateKit!==kitId) return;
  const pair=events.filter(e=>e.start==="Aura Start");
  if (pair.length===2 && pair.some(e=>e.target==="Caster") &&
      pair.some(e=>e.target==="Target" || e.target==="Target (Not Caster)") &&
      pair.every(e=>e.kit===kitId && e.end==="Aura End" && e.delay===0 && e.maxDelay===0 &&
        e.authored && !Object.keys(e.authored).length)) return values[0] as number;
}

type TintState={rgb:number;kit:number;duration:number;other:boolean};
type Event=Row & {type:string;timestamp:number};

// A spell has one node per recipient, even across caster changes. Only
// a witnessed application can install it. A refresh extends a live node.
export function tintEvents(events:unknown[],pull:ReturnType<typeof readPull>,
                           resolve:(spell:number)=>TintState|undefined) {
  const relevant=events.filter((value):value is Event=>{
    if (!value || typeof value!=="object") return false;
    const e=value as Event;
    return typeof e.type==="string" && /^(applybuff|refreshbuff|removebuff|death|instakill|summon|despawn)$/.test(e.type) &&
      Number.isSafeInteger(e.timestamp) && e.timestamp>=pull.startTime && e.timestamp<=pull.startTime+pull.duration &&
      (e.fight==null || e.fight===pull.id) && !e.fake && !e.isFake && !e.tick;
  }).sort((a,b)=>a.timestamp-b.timestamp);
  const actors=new Map(pull.units.map(u=>[u.id+":"+u.instance,u]));
  const actor=(id:unknown,n:unknown)=>typeof id==="number" ?
    actors.get(id+":"+(!pull.players.has(id) && typeof n==="number" && n>0 ? n : 1)) : undefined;
  const active=new Map<Actor,Map<number,TintAura>>(), recipes=new Map<number,TintState|undefined>();
  const out:TintAura[]=[];
  for (const e of relevant) {
    const t=e.timestamp-pull.startTime, source=actor(e.sourceID,e.sourceInstance);
    const target=actor(e.targetID,e.targetInstance) ?? (e.type==="despawn" ? source : undefined);
    if (!target) continue;
    const group=active.get(target);
    if (!e.type.endsWith("buff")) {
      if (e.isFeign || e.feign) continue;
      for (const v of group?.values() ?? []) v.end=Math.min(v.end,t);
      active.delete(target);
      continue;
    }
    const spell=e.abilityGameID ?? (e.ability as Row|undefined)?.guid;
    if (typeof spell!=="number" || !Number.isSafeInteger(spell) || spell<=0) continue;
    const prior=group?.get(spell);
    if (e.type==="removebuff") {
      if (prior) prior.end=Math.min(prior.end,t);
      group?.delete(spell);
      continue;
    }
    if (!recipes.has(spell)) recipes.set(spell,resolve(spell));
    const state=recipes.get(spell);
    if (!state) continue;
    const end=state.duration>0 ? Math.min(t+state.duration,pull.duration) : pull.duration;
    if (e.type==="refreshbuff") {
      if (prior && t<=prior.end) prior.end=end;
      continue;
    }
    if (!source || (source!==target && !state.other) || prior?.start===t || t>=end) continue;
    if (prior) prior.end=Math.min(prior.end,t);
    const v={id:target.id,instance:target.instance,spell,kit:state.kit,rgb:state.rgb,start:t,end};
    const nodes=group ?? new Map<number,TintAura>();
    nodes.set(spell,v);
    active.set(target,nodes);
    out.push(v);
  }
  return out;
}

// Resolve the newest live node at every edge, in stable application order.
// An expired head reveals the previous color. Equal adjacent spans coalesce
// even if different spells or simultaneous applications supplied them.
export function bindActorTints(appearances:Appearance[],auras:TintAura[]) {
  if (!auras.length) return;
  const hosts=new Map(appearances.map(a=>[a.id+":"+a.instance,a]));
  const layers=new Map<Appearance,TintAura[]>();
  for (const aura of auras) {
    const host=hosts.get(aura.id+":"+aura.instance);
    if (!host || aura.start>=aura.end) continue;
    const list=layers.get(host) ?? [];
    list.push(aura);
    layers.set(host,list);
  }
  for (const [host,list] of layers) {
    list.sort((a,b)=>a.start-b.start);
    const edges=[...new Set(list.flatMap(v=>[v.start,v.end]))].sort((a,b)=>a-b);
    const stack:TintAura[]=[], track:ActorTint[]=[];
    let next=0;
    for (let i=0;i<edges.length-1;i++) {
      const start=edges[i], end=edges[i+1];
      while (list[next]?.start===start) stack.push(list[next++]);
      while (stack.length && stack[stack.length-1].end<=start) stack.pop();
      const head=stack.at(-1), last=track.at(-1);
      if (!head) continue;
      if (last && last.rgb===head.rgb && last.end===start) last.end=end;
      else track.push({start,end,rgb:head.rgb});
    }
    host.tints=track;
  }
}
