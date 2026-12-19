import type { readPull } from "./log.ts";
import { compileTrack } from "./track.ts";
import { late, lateIDs, lateRelated } from "./hyjal-late.ts";
import { early, earlyIDs, earlyRelated } from "./hyjal-early.ts";
import { middle, middleIDs, middleRelated } from "./hyjal-middle.ts";
import { assimilation } from "./hyjal-king.ts";
import { distance, fit } from "./ground-fit.ts";

type Pull=ReturnType<typeof readPull>;
export type Row=Record<string,any>;
export type Point={x:number;y:number};
export type Landing=Point & {at:number;until?:number;method:string;estimated:boolean;splashRadius?:number};

// 1.60.1.71346 SpellRadius.db2 entries 13, 26 and 9 are 10, 4 and
// 20 yards. Starfall uses a 3 yard impact. These are hit constraints,
// never a substitute for the authored model scale or the pool radius.
const handled=new Set([1250320,1250396,1258753,1263733,1270830,1271357,1271567,1288847,1289129,1291143,1291145,1293989,1294728]);
for(const id of [1269525,...earlyIDs,...middleIDs,...lateIDs]) handled.add(id);
export type GroundContext=ReturnType<typeof context>;
function context(pull:Pull,events:Row[],catalog:Row,targets:Row,landings:Map<Row,Landing[]>,triggered:Row[]) {
  const ids=new Map<number,Row[]>();
  const related=new Set([...handled,1250350,1250387,1258971,1263726,1270650,1289130,1291144,1294928,
    1269048,1269933,1269532,...earlyRelated,...middleRelated,...lateRelated]);
  for (const e of events) {
    const id=e.abilityGameID ?? e.ability?.guid;
    if (!related.has(id)) continue;
    const group=ids.get(id) ?? [];
    group.push(e);
    ids.set(id,group);
  }
  const rows=(id:number,type:string)=>(ids.get(id) ?? []).filter(e=>e.type===type);
  const same=(a:Row,b:Row)=>a.sourceID===b.sourceID && (a.sourceInstance||1)===(b.sourceInstance||1);
  const time=(e:Row)=>e.timestamp-pull.startTime;
  const key=(id:number,n:number)=>id+":"+(pull.players.has(id)?1:n||1);
  const units=new Map(pull.units.map(u=>[key(u.id,u.instance),u]));
  const subject=(e:Row)=>units.get(key(e.targetID,e.targetInstance));
  const at=(e:Row,t=time(e)):Point|undefined=>{
    const u=subject(e);
    if (!u) return;
    const pose=compileTrack(u.track,u.type==="NPC")(t);
    if (pose.kind!=="unknown") return {x:pose.x,y:pose.y};
  };
  const source=(e:Row)=>at({targetID:e.sourceID,targetInstance:e.sourceInstance},time(e));
  function add(e:Row,p:Point|undefined,method:string,estimated=false,t=time(e),until?:number) {
    if (!p || !Number.isFinite(p.x+p.y) || t<0 || t>=pull.duration) return;
    const list=landings.get(e) ?? [];
    const landing:Landing={x:p.x,y:p.y,at:t,method,estimated,...(until!==undefined && {until})};
    list.push(landing);
    landings.set(e,list);
    return landing;
  }
  function bursts(id:number) {
    const groups:Row[][]=[];
    for (const hit of rows(id,"damage")) {
      const prev=groups.at(-1);
      if (prev && same(prev[0],hit) && time(hit)-time(prev[0])<=50) prev.push(hit);
      else groups.push([hit]);
    }
    return groups;
  }
  const points=(hits:Row[])=>hits.flatMap(h=>{
    const p=at(h);
    return p && h.amount>0 ? [p] : [];
  });
  // Only the visual scheduler receives these child events. Never add
  // inferred casts to the combat log or movement/actor state.
  function trigger(e:Row,spell:number,p:Point,method:string,estimated:boolean,t:number,until?:number,stages?:string[]) {
    const child={sourceID:e.sourceID,sourceInstance:e.sourceInstance,abilityGameID:spell,
      timestamp:pull.startTime+t,type:"ground",groundStages:stages};
    add(child,p,method,estimated,t,until);
    if (landings.has(child)) triggered.push(child);
  }
  return {pull,events,catalog,targets,ids,rows,same,time,key,units,subject,at,source,add,bursts,points,trigger};
}

export function hyjalGround(pull:Pull,events:Row[],catalog:Row,targets:Row={},height?:(x:number,y:number)=>number|undefined) {
  const landings=new Map<Row,Landing[]>(), triggered:Row[]=[];
  const enabled=pull.map===2981 && catalog.source?.buildKey==="c92e92629e8cc3b3e5c28db0b6429cc4";
  const handles=(id:number)=>enabled && handled.has(id);
  if (!enabled) return {handles,landings,triggered};
  const ctx=context(pull,events,catalog,targets,landings,triggered);
  early(ctx);
  middle(ctx);
  late(ctx);
  assimilation(ctx,height);
  const {ids,rows,same,time,key,subject,units,at,source,add,bursts,points}=ctx;
  // Spore-Scarred creates area 39965 at the former Mycosis carrier.
  // A partial dispel can leave other stacks active. Count the new stack
  // once and ignore the accompanying refresh. Never follow the player.
  const removed=(ids.get(1258971) ?? []).filter(e=>e.type==="removedebuff" || e.type==="removedebuffstack");
  for (const e of ids.get(1258753) ?? []) {
    if (e.type!=="applydebuff" && e.type!=="applydebuffstack") continue;
    if (!removed.some(r=>r.targetID===e.targetID && Math.abs(time(r)-time(e))<=50)) continue;
    const u=subject(e);
    if (!u || u.type!=="Player") continue;
    const pose=compileTrack(u.track)(time(e));
    if (pose.kind!=="unknown") add(e,pose,"mycosis removal",pose.kind!=="observed");
  }
  // Anara's invisible trigger casts at the recorded location. The client
  // positioner and subsequent attraction/consumption remain unverified.
  for (const [id,entry] of [[1271357,265464],[1271567,265462]]) {
    for (const e of rows(id,"cast")) {
      if (units.get(key(e.sourceID,e.sourceInstance))?.entry!==entry) continue;
      add(e,source(e),id===1271357?"lunar mark trigger":"umbral mark trigger",true);
    }
  }
  // Heaven's Wrath: several marks can detonate in one server batch.
  // Lunar Expulsion: the dispelled Lunar Fire carrier is the single centre.
  for (const [spell,mark] of [[1250396,1250387],[1270830,1270650]]) {
    for (const hits of bursts(spell)) {
      const e=hits[0], expired=rows(mark,"removedebuff").filter(r=>same(r,e) && Math.abs(time(e)-time(r))<=50);
      if (spell===1270830 && expired.length!==1) continue;
      for (const r of expired) {
        const hit=hits.find(h=>h.targetID===r.targetID);
        const p=hit && at(hit) || at(r,time(e));
        add(e,p,spell===1250396?"wrath mark expiry":"lunar fire removal");
      }
    }
  }
  // Arcane Bloom: use the actual summoned trigger's stationary cast. Its
  // removal bounds the persistent kit independently of the impact clip.
  for (const summon of rows(1291144,"summon")) {
    const seed=rows(1291145,"cast").find(q=>subject(summon)?.entry===264006 &&
      key(q.sourceID,q.sourceInstance)===key(summon.targetID,summon.targetInstance) &&
      Math.abs(time(q)-time(summon))<=50);
    if (!seed) continue;
    const p=source(seed), hit=rows(1291143,"damage").find(q=>same(q,summon) && Math.abs(time(q)-time(summon))<=50);
    if (hit) add(hit,p,"bloom summon");
    const removed=rows(1291145,"removebuff").find(r=>same(r,seed) && time(r)>time(seed));
    add(seed,p,"bloom trigger",!removed,time(seed),removed?time(removed):pull.duration);
  }
  // Hurricane starts at release. The related slow records occupants over
  // time. Use their initial footprint, never chase the group as it exits.
  for (const e of rows(1289129,"cast")) {
    const hits=rows(1289130,"damage").filter(h=>same(e,h) && time(h)>=time(e) && time(h)-time(e)<2000);
    const ps=points(hits);
    if (ps.length) add(e,fit(ps).point,"hurricane opening footprint",true);
  }
  // Method's Anara guide places the channel at room centre. Only use the
  // caster observation when nearby Gravity Well contacts corroborate it.
  for (const e of rows(1293989,"cast")) {
    const ps=points(rows(1294928,"damage").filter(h=>same(e,h) && time(h)>=time(e) && time(h)-time(e)<1000));
    const p=source(e);
    if (p && ps.some(q=>distance(q,p)<=5)) add(e,p,"singularity channel and gravity well",true);
  }
  // Rotting Spit: 1263726 triggers three 1263244 random destination
  // missiles, each of which can create a 1263733 impact and 40 second pool.
  const speed=catalog.spells?.[1263244]?.speed;
  for (const hits of bursts(1263733)) {
    const e=hits[0], cast=rows(1263726,"cast").findLast(c=>same(c,e) && time(c)<time(e));
    const ps=points(hits), origin=cast && source(cast);
    if (!cast || !origin || !ps.length || !(speed>0)) continue;
    const range=(time(e)-time(cast))*speed/1000;
    if (range<10 || range>30) continue;
    const result=fit(ps,origin,range);
    if (result.error<=10) add(e,result.point,"spit travel time and splash",true);
  }
  // Freezing Arrow arrives in distinct volleys.
  for (const hits of bursts(1288847)) {
    const radius=4;
    const clusters:Point[][]=[];
    for (const p of points(hits).sort((a,b)=>a.x-b.x || a.y-b.y)) {
      const group=clusters.find(g=>fit([...g,p]).error<=radius);
      if (group) group.push(p);
      else clusters.push([p]);
    }
    for (const cluster of clusters) {
      const point=add(hits[0],fit(cluster).point,"freezing arrow splash",true);
      // Only a damaging footprint can also corroborate a flight distance.
      if (point && !hits.some(h=>h.amount>0 && [0,7,8,10,13,14].includes(Number(h.hitType))))
        point.splashRadius=radius;
    }
  }
  // Force of Nature: pair the summon with a feasible release, favouring
  // the flight distance that best matches the first observed treant position.
  // A treant can already have moved by then. Never certify the inferred point.
  const launches=rows(1250320,"cast"),velocity=catalog.spells?.[1250320]?.speed;
  type Match={e:Row;p:Point;r:number;error:number;sample:Point & {t:number};t:number};
  const choices=new Map<Row,Match[]>(), assigned=new Map<Row,{summon:Row;match:Match}>();
  // Later launches can arrive first. Allow reassignment along a path of
  // overlapping flight windows so an early match cannot strand a summon.
  function pair(summon:Row,seen:Set<Row>):boolean {
    const options=choices.get(summon)!;
    for (const match of [...options.filter(m=>!assigned.has(m.e)),...options.filter(m=>assigned.has(m.e))]) {
      if (seen.has(match.e)) continue;
      seen.add(match.e);
      const previous=assigned.get(match.e);
      if (!previous || pair(previous.summon,seen)) {
        assigned.set(match.e,{summon,match});
        return true;
      }
    }
    return false;
  }
  for (const summon of rows(1250350,"summon")) {
    const unit=subject(summon), t=time(summon);
    if (unit?.entry!==249823 || !(velocity>0)) continue;
    const sample=unit.track.samples.find(s=>s.t>=t);
    if (!sample || sample.t-t>7000) continue;
    const options=launches.flatMap(e=>{
      const p=source(e),r=velocity*(t-time(e))/1000;
      if (!same(e,summon) || !p || r<5 || r>51) return [];
      return [{e,p,r,sample,t,error:Math.abs(distance(p,sample)-r)}];
    }).sort((a,b)=>a.error-b.error);
    choices.set(summon,options);
    pair(summon,new Set());
  }
  for (const {match:{e,p,r,sample,t}} of assigned.values()) {
    const d=distance(p,sample);
    if (!d) continue;
    const q=sample.t-t<=100 ? sample : {x:p.x+(sample.x-p.x)*r/d,y:p.y+(sample.y-p.y)*r/d};
    add(e,q,"treant summon and flight time",true,t);
  }
  return {handles,landings,triggered};
}
