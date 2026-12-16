// Independently account for the original report stream, including equal-time hits.
// Verify the graph's union with a sweep of signed endpoints, and the healing
// query by replaying the incoming stream once, without the meter credit function.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {affected,auraLedger,clipEffect,during} from "../src/aura-ledger.ts";
import type {RecordEvent,Evidence} from "../src/evidence.ts";
import type {Raid} from "../src/raid.ts";
import type {HudData} from "../src/hud-data.ts";

const [file,port]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Expected export path and replay port");
const raw=JSON.parse(readFileSync(file,"utf8")) as {actors:{type:string;id:number;petOwner?:number}[];events:RecordEvent[]};
async function get<T>(path:string):Promise<T>{
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" HTTP "+res.status);
  return res.json() as Promise<T>;
}
const raid=await get<Raid>("raid.json");
const players=new Set(raw.actors.filter(a=>a.type==="Player").map(a=>a.id));
const pets=new Map(raw.actors.filter(a=>a.type==="Pet").map(a=>[a.id,a.petOwner]));
type Run={effect:string;source:string;target:number;first:number;last:number;until:number;changes:number[];hits:number[];incoming:number[]};
let pulls=0,instances=0,unpaired=0,applications=0,overlaps=0,matched=0,ties=0,queries=0;
let enemyQueries=0,incomingHits=0,otherInstances=0,otherRuns=0;
for(const {id,start,duration,reason} of raid.chapters){
  if(reason||!duration)continue;
  const [data,stats]=await Promise.all([get<Evidence>("evidence/"+id),get<HudData>("hud/"+id)]);
  const rows=raw.events.filter(e=>!e.isFake&&!e.fake&&(e.fight==null||e.fight===id)&&e.timestamp>=start&&e.timestamp<=start+duration)
    .sort((a,b)=>a.timestamp-b.timestamp);
  const index=auraLedger(data,stats);
  const names=new Map((stats.enemies??[]).map(u=>[u.actor+"/"+u.instance,u.id]));
  const present=new Set(stats.actors.map(p=>p.id));
  // Discover extra recipients directly from raw applications and removals,
  // independently of the ledger. Verify the actor/instance pairs before use.
  const expectedOther=new Set<string>();
  for(const e of rows){
    if(!/^(apply|remove|refresh)(debuff|buff)(stack)?$/.test(e.type)||!(e.abilityGameID||e.ability?.guid))continue;
    const dst=e.targetID??0,k=dst+"/"+(e.targetInstance||1);
    if(dst>0&&!present.has(dst)&&!names.has(k))expectedOther.add(k);
  }
  const actualOther=new Map([...index.otherTargets].map(([key,u])=>[u.actor+"/"+u.instance,key]));
  assert.deepEqual(new Set(actualOther.keys()),expectedOther,"Additional recipients "+id);
  otherInstances+=expectedOther.size;
  for(const k of expectedOther)names.set(k,actualOther.get(k)!);
  const all:Run[]=[],orphan:number[]=[];
  const active=new Map<number,Map<string,Run>>();
  const span=(i:number)=>rows[i].timestamp-start;
  for(let i=0;i<rows.length;i++){
    const e=rows[i],dst=e.targetID??0,src=e.sourceID??0;
    const target=present.has(dst)?dst:names.get(dst+"/"+(e.targetInstance||1));
    if(!target)continue;
    let live=active.get(target);
    if(!live)active.set(target,live=new Map());
    const owner=pets.get(src)??src;
    if((e.type==="heal"||e.type==="absorbed")&&(e.amount??0)>0&&owner!==dst&&players.has(owner)&&players.has(dst)){
      for(const run of live.values())run.hits.push(i);
    }
    if(e.type==="damage"&&(e.amount??0)>0&&src!==dst&&players.has(owner)&&!players.has(dst)){
      for(const run of live.values())run.incoming.push(i);
    }
    if(!e.isFeign&&(e.type==="death"||e.type==="instakill")){
      for(const run of live.values()){run.last=i;run.until=i;}
      live.clear();continue;
    }
    const spell=e.abilityGameID||e.ability?.guid;
    if(!spell||!["applybuff","applydebuff","removebuff","removedebuff","refreshbuff","refreshdebuff",
      "applybuffstack","applydebuffstack","removebuffstack","removedebuffstack","refreshbuffstack","refreshdebuffstack"].includes(e.type))continue;
    const effect=spell+"/"+(e.type.includes("debuff")?1:0);
    const source=src+"/"+(e.sourceInstance||1);
    const key=effect+"/"+source;
    let run=live.get(key);
    const remove=e.type==="removebuff"||e.type==="removedebuff";
    if(remove||e.type==="applybuff"||e.type==="applydebuff"){
      if(run){run.last=i;run.until=i;live.delete(key);run=undefined;}
      else if(remove)orphan.push(i);
      if(remove)continue;
    }
    if(!run){
      run={effect,source,target,first:i,last:rows.length,until:i,changes:[],hits:[],incoming:[]};
      all.push(run);live.set(key,run);
    }
    run.until=i;run.changes.push(i);
  }
  const actual=[...index.effects].flatMap(([effect,e])=>e.runs.map(r=>({
    effect,source:r.source,target:r.target,first:r.first,last:r.last,until:r.until,changes:r.changes
  }))).sort((a,b)=>a.first-b.first);
  assert.deepEqual(actual,all.map(({hits,incoming,until,...r})=>({...r,until:span(until)})),"Sequence "+id);
  assert.deepEqual([...index.effects.values()].flatMap(e=>e.unpaired.map(r=>r.index)).sort((a,b)=>a-b),orphan,"Orphan removal "+id);
  const clock=[...Object.entries(stats.combat.units)].flatMap(([key,u])=>u.auras.map(a=>[+key,a]));
  // The frame clock is intentionally limited to scene units. The raw sequence
  // and incoming-hit checks cover both scene units and log-only recipients.
  otherRuns+=all.filter(r=>r.target<0).length;
  const recomputed=[...index.effects.values()].flatMap(e=>e.runs).filter(r=>r.target>0)
    .sort((a,b)=>a.first-b.first).map(r=>[r.target,r.aura]);
  assert.deepEqual(recomputed.sort(),clock.sort(),"HUD intervals "+id);
  for(const [key,e] of index.effects){
    const ref=all.filter(r=>r.effect===key);
    const sources=new Set(ref.map(r=>r.source));
    const filters=[""];
    if(sources.size>1)filters.push(ref[0].source);
    for(const source of filters)for(const range of [[0,duration],[Math.floor(duration/3),Math.floor(duration*2/3)]] as const){
      const [a,b]=range;
      const runs=ref.filter(r=>present.has(r.target)&&(!source||source===r.source));
      const part=clipEffect(index,e,range,n=>present.has(n),source);
      const measured=affected(part,range);
      const edges=new Map<number,[number,number][]>();
      for(const r of runs){
        const left=Math.max(a,span(r.first)),right=Math.min(b,span(r.until));
        if(left>=right)continue;
        const list=edges.get(r.target)??[];
        list.push([left,1],[right,-1]);edges.set(r.target,list);
      }
      for(const [target,points] of edges){
        let n=0,last=0,ms=0;
        for(const [t,change] of points.sort(([t,d],[u,f])=>t-u||d-f)){
          if(n>0)ms+=t-last;
          if(n>1&&t>last)overlaps++;
          n+=change;last=t;
        }
        assert.equal(measured.find(v=>v.target===target)?.ms,ms,"Coverage "+id+" "+key+" "+target);
        instances++;
      }
      assert.equal(measured.filter(r=>r.ms>0).length,edges.size);
      if(!source&&!a&&ref.some(r=>!present.has(r.target))){
        const npc=clipEffect(index,e,range,n=>!present.has(n));
        const hits=[...new Set(ref.flatMap(r=>r.incoming.filter(i=>i<=r.until)))].sort((a,b)=>a-b);
        const query=during(index,npc,range,"incoming");
        assert.deepEqual(query.rows.map(r=>index.order.get(r.event)),hits,"Incoming "+id+" "+key);
        assert.equal(query.rows.reduce((n,r)=>n+r.value,0),hits.reduce((n,i)=>n+rows[i].amount!,0));
        incomingHits+=hits.length;enemyQueries++;
      }
      if(!runs.length||source&&range[0])continue;
      const expected=[...new Set(runs.flatMap(r=>r.hits.filter(i=>i<=r.until&&span(i)>=a&&span(i)<=b)))].sort((a,b)=>a-b);
      const query=during(index,part,range,"external");
      assert.deepEqual(query.rows.map(r=>index.order.get(r.event)),expected,"Healing "+id+" "+key);
      const sum=expected.reduce((n,i)=>n+rows[i].amount!,0);
      assert.equal(query.rows.reduce((n,r)=>n+r.value,0),sum);
      if(!a&&!source&&id===33&&key==="1270427/1")console.log("Kathris Malady",{sum,records:expected.length,units:edges.size});
      matched+=expected.length;queries++;
    }
  }
  for(const run of all){
    if(run.last===rows.length)continue;
    for(const i of [run.first,run.last]){
      if(!rows[i-1]||span(i-1)!==span(i))continue;
      const before=index.before(run.target,data.events[i]);
      assert.equal(before.some(r=>r.run.first===run.first),i===run.last);
      ties++;
    }
  }
  applications+=all.length;unpaired+=orphan.length;pulls++;
}
assert.ok(pulls&&applications&&instances&&queries);
console.log({pulls,applications,unpaired,instances,overlaps,queries,matched,ties,enemyQueries,incomingHits,otherInstances,otherRuns});
