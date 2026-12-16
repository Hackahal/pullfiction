import {hostileIndex,type Hostile} from "./hud-hostiles.ts";
import {unitMarkers,type UnitMarkers} from "./plate-data.ts";
import {guildIndex} from "./guilds.ts";
import {markerEvents,type MarkerEvent} from "./world-markers.ts";
import type {Engagement} from "./engagements.ts";
import {pullEvidence,credit,ability,type Metric} from "./evidence.ts";
import {powerRecords,type PowerSample} from "./inspection.ts";
import {combatIndex,type Combat,type SpellInfo} from "./hud-combat.ts";
export const classes:Record<string,string>={Paladin:"#f58cba",Priest:"#efeff6",Warrior:"#c79c6e",Druid:"#ff7d0a",
  Hunter:"#abd473",Mage:"#69ccf0",Shaman:"#3885ef",Warlock:"#ad99e7",Rogue:"#fff569"};
type Health = [number, number, number];
type Total = [number, number];
type HudActor = Record<Metric,Total[]> & {
  id:number; name:string; role:string; hp:Health[]; guild?:string;spec?:import("./library-identity.ts").Spec;
  deaths:number[];
  // Remaining shield at a resource snapshot, distinct from damage absorbed.
  absorb?:[time:number,remaining:number][];
  hits:[number,number,number][];
};
export type HudData = {identities?:Record<number,string>;unitMarkers?:UnitMarkers;worldMarkers?:MarkerEvent[];enemies?:Hostile[];actors:HudActor[]; bossHP:Health[]; bossName?:string;power?:Record<number,PowerSample[]>;
  bosses:{id:number;name:string;hp:Health[]}[];combat:Combat};

// Older prepared imports can omit a named boss from the encounter list
// when only its partner carries WCL's Boss subtype. Keep the partner too.
export function restoreEncounterBoss(stats:HudData,chapter:Pick<import("./raid.ts").Chapter,"title"|"kind"|"encounterID">){
  if(chapter.kind==="Trash"||!chapter.encounterID||!chapter.title)return;
  const matches=stats.enemies?.filter(m=>m.name===chapter.title);
  if(matches?.length!==1)return;
  const enemy=matches[0];
  if(enemy.boss||enemy.actor!==enemy.id||!enemy.hp.length)return;
  enemy.boss=true;
  const {id,name,hp}=enemy;
  if(!stats.bosses.some(b=>b.id===id))stats.bosses.push({id,name,hp});
}

/** Last sample at or before the local replay clock. Never show a future value. */
export function atTime<T extends number[]>(series:readonly T[],ms:number):T|undefined {
  let low=0, high=series.length;
  while (low<high) {
    const mid=(low+high)>>>1;
    if (series[mid][0]<=ms) low=mid+1;
    else high=mid;
  }
  return series[low-1];
}

type Row=Record<string,unknown>;
const row=(value:unknown):value is Row=>!!value && typeof value==="object" && !Array.isArray(value);
const integer=(n:unknown):n is number=>Number.isSafeInteger(n);
function total(series:Total[],t:number,amount:number) {
  const last=series.at(-1);
  if (last && last[0]===t) last[1]+=amount;
  else series.push([t,(last?.[1] ?? 0)+amount]);
}
function health(series:Health[],t:number,hp:number,max:number) {
  const last=series.at(-1);
  if (last && last[0]===t) { last[1]=hp; last[2]=max; }
  else if (!last || hp!==last[1] || max!==last[2]) series.push([t,hp,max]);
}

/** Consume only this chapter's combat rows. The caller keeps report-wide
 * roster history separate, including gear and pet summons from other pulls. */
export function buildHud(raw:unknown,chapter:{start:number;duration:number;id:number},
  lookup?:(spell:number)=>SpellInfo|undefined,evidence=pullEvidence(raw,chapter),lives:Engagement[]=[],guilds=guildIndex(raw)):HudData {
  if (!row(raw) || !Array.isArray(raw.actors) || !Array.isArray(raw.events))
    throw Error("Expected actors and chapter events");
  const fight=row(raw.fight) ? raw.fight : undefined;
  const encounter=Array.isArray(fight?.chapters) ?
    fight.chapters.find(c=>row(c) && c.id===chapter.id) : fight;
  const friendly=new Set<number>(Array.isArray(encounter?.friendlyPlayers) ? encounter.friendlyPlayers : []);
  const players=new Map<number,HudActor>();
  const bosses=new Map<number,{name:string; hp:Health[]; exact:boolean}>();
  const names:Record<number,string>={};
  const identities:Record<number,string>={};
  for (const a of raw.actors) {
    if (!row(a) || !integer(a.id) || a.id<1) continue;
    const name=typeof a.name==="string" ? a.name : "";
    names[a.id]=name;
    if(integer(a.gameID)&&a.gameID>0){
      if(a.type==="Player"&&name.trim()&&typeof a.server==="string"&&a.server.trim()&&typeof a.subType==="string"&&a.subType.trim())
        identities[a.id]=JSON.stringify(["Player",a.gameID,a.server,name,a.subType]);
      if(a.type==="NPC"&&a.subType==="Boss")identities[a.id]=JSON.stringify(["Boss",a.gameID]);
    }
    if (a.type==="Player") players.set(a.id,{id:a.id,name,role:typeof a.subType==="string"?a.subType:"",
      ...(guilds.has(a.id)?{guild:guilds.get(a.id)}:{}),
      hp:[],damage:[],healing:[],taken:[],shields:[],overheal:[],casts:[],interrupts:[],dispels:[],deaths:[],hits:[]});
    else if (a.type==="NPC"&&!lives.length) {
      const exact=encounter?.encounterID!==0 && !!name && name===encounter?.name;
      if (exact || a.subType==="Boss") bosses.set(a.id,{name,hp:[],exact});
    }
  }
  const {enemies,resolve}=hostileIndex(lives,names);
  const hostile=new Map(enemies.map(e=>[e.id,e]));
  for(const e of enemies)if(e.boss)bosses.set(e.id,{name:e.name,hp:e.hp,exact:e.name===encounter?.name});
  const present=new Set<number>(), dead=new Set<number>();
  function shield(actor:HudActor|undefined,t:number,value:unknown){
    if(!actor)return;
    const remaining=integer(value)&&value>0?value:0;
    const last=actor.absorb?.at(-1);
    // Keep repeated positive observations for their timestamps. A missing
    // reading clears the strip without asserting a measured zero in the UI.
    if(!remaining&&!last?.[1])return;
    if(last?.[0]===t)last[1]=remaining;
    else (actor.absorb??=[]).push([t,remaining]);
  }
  function observe(id:number,t:number,resources:unknown) {
    if (!row(resources)) return;
    const {hitPoints:hp,maxHitPoints:max}=resources;
    if (!integer(hp) || !integer(max) || hp<0 || max<1 || hp>max) return;
    shield(players.get(id),t,hp>0?resources.absorb:0);
    const series=players.get(id)?.hp ?? hostile.get(id)?.hp ?? bosses.get(id)?.hp;
    if (series) health(series,t,hp,max);
    if (hp>0) dead.delete(id);
  }

  const {events,owners}=evidence;
  for (const e of events) {
    const t=e.timestamp-chapter.start;
    const src=integer(e.sourceID)?e.sourceID:0, dst=integer(e.targetID)?e.targetID:0;
    const owner=players.get(owners[src] ?? src), target=players.get(dst);
    // A prior visitor's raid buff can expire during this pull without
    // its original caster ever participating.
    if (owner && (friendly.has(owner.id) || e.type!=="removebuff" && e.type!=="removedebuff"))
      present.add(owner.id);
    if (target) present.add(target.id);
    const source=resolve(src,e.sourceInstance),recipient=resolve(dst,e.targetInstance);
    observe(source,t,e.sourceResources);
    observe(recipient,t,e.targetResources);
    if (e.resourceActor===1) observe(source,t,e);
    if (e.resourceActor===2) observe(recipient,t,e);
    if (e.type==="resurrect") dead.delete(dst);
    if (!e.isFeign && (e.type==="death" || e.type==="instakill")) {
      if (target && !dead.has(dst)) target.deaths.push(t);
      dead.add(dst);
      shield(target,t,0);
      const series=target?.hp ?? hostile.get(recipient)?.hp ?? bosses.get(recipient)?.hp;
      const max=series?.at(-1)?.[2];
      if (series && max) health(series,t,0,max);
    }
    credit(evidence,e,(metric,id,n)=>{
      const actor=players.get(id)!;
      total(actor[metric],t,n);
      if(metric==="taken")actor.hits.push([t,ability(e),n]);
    });
  }
  // Distinct bosses can overlap. Select a single observed health track.
  const boss=[...bosses.values()].filter(b=>b.hp.length)
    .sort((a,b)=>Number(b.exact)-Number(a.exact) || b.hp.length-a.hp.length)[0];
  const actors=[...players.values()].filter(p=>present.has(p.id));
  const encounters=[...bosses].filter(([,b])=>b.hp.length).map(([id,{name,hp}])=>({id,name,hp}));
  const combat=combatIndex(events,chapter.start,chapter.duration,names,
    new Set([...actors,...encounters,...enemies].map(a=>a.id)),lookup,resolve);
  const power=powerRecords(events,chapter.start,new Set(actors.map(a=>a.id))).samples;
  return {actors,combat,power,enemies,identities,unitMarkers:unitMarkers(evidence,resolve),worldMarkers:markerEvents(evidence),bosses:encounters,bossHP:boss?.hp ?? [],
    ...(boss?.name && {bossName:boss.name})};
}
