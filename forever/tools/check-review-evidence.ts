// Compare the served payload and drilldowns to the export, including event order.
// The oracle deliberately reads the unindexed file and never calls credit().
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {contributions,leadUp,participant,type Metric,type Evidence,type RecordEvent} from "../src/evidence.ts";
import type {HudData} from "../src/hud-data.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import {stageGround} from "../src/stage.ts";
import {markerSpans,markerVisible} from "../src/world-markers.ts";
import {auraBands,observedEnd} from "../src/hud-aura-track.ts";
import {auraLedger} from "../src/aura-ledger.ts";
import {subjects} from "../src/hud-track-focus.ts";
import {activeWindow,resolveTiming} from "../src/plan-timing.ts";
import {betweenSwings,meleeHistory,meleeSources,targetChannel,lastSwing} from "../src/melee-history.ts";
import {statistics,ownedUnits} from "../src/statistics.ts";

const [file,port]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Expected export path and replay port");
const raw=JSON.parse(readFileSync(file,"utf8")) as {actors:{type:string;id:number;petOwner?:number}[];events:RecordEvent[];
  abilities:Record<string,{gameID:number;name:string}>};
async function get<T>(path:string):Promise<T>{
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" HTTP "+res.status);
  return res.json() as Promise<T>;
}
const players=new Set(raw.actors.filter(a=>a.type==="Player").map(a=>a.id));
const pets=new Map(raw.actors.filter(a=>a.type==="Pet").map(a=>[a.id,a.petOwner]));
const raid=await get<Raid>("raid.json");
let checked=0,records=0,credits=0,deaths=0,returns=0,repeatedDeaths=0;
const world={placements:0,clears:0,unpaired:0,probes:0,ruleChecks:0};
const stacks={explicit:0,otherTargets:0,probes:0,open:0};
const kinds=new Set<string>();
const melee={instances:0,results:0,ambiguous:0,changes:0,tauntRows:0,applied:0,between:0};
const tables={checks:0,zeroes:0,petInstances:0,summons:0,petRecords:0};
// -1 is the Environment placeholder for untargeted casts such as Challenging Shout.
const npcs=new Set(raw.actors.filter(a=>a.type==="NPC"&&a.id>0).map(a=>a.id));
const taunts=new Set(Object.values(raw.abilities).filter(a=>/^(Taunt|Growl|Mocking Blow|Challenging Shout|Challenging Roar)$/.test(a.name)).map(a=>a.gameID));
for(const {id,start,duration,kind,reason} of raid.chapters){
  if(reason||!duration)continue;
  const [data,hud]=await Promise.all([get<Evidence>("evidence/"+id),get<HudData>("hud/"+id)]);
  const rows=raw.events.filter(e=>!e.isFake&&!e.fake&&(e.fight==null||e.fight===id)&&e.timestamp>=start&&e.timestamp<=start+duration)
    .sort((a,b)=>a.timestamp-b.timestamp);
  assert.equal(data.events.length,rows.length);
  // Match explicit stack records as a multiset. A refresh and a stack
  // update can occur at the same millisecond, even for the same caster.
  const instances=new Map(hud.enemies?.map(u=>[u.actor+"/"+u.instance,u.id]));
  const actorKey=(actor=0,n=1)=>instances.get(actor+"/"+(n||1))??actor;
  const observations=new Map<string,number>();
  const ledger=auraLedger(data,hud);
  const groups=Object.entries(hud.combat.units).map(([id,u])=>({target:id,auras:u.auras}));
  for(const effect of ledger.effects.values())for(const {target,aura} of effect.runs){
    const other=ledger.otherTargets.get(target);
    if(other)groups.push({target:other.actor+"#"+other.instance,auras:[aura]});
  }
  for(const {target,auras} of groups){
    for(const {aura:a,steps} of auraBands(auras).bands){
      const byTime=new Map(a.changes);
      if(a.last==="unknown"){
        assert.equal(observedEnd(a),Math.max(a.start,...byTime.keys()));
        stacks.open++;
      }
      for(const [t,n] of a.changes){
        const key=[target,a.source,a.spell,a.harmful,t,n].join("/");
        observations.set(key,(observations.get(key)??0)+1);
      }
      for(const [t,n] of byTime)if(t<a.end){
        assert.equal(steps.findLast(([ms])=>ms<=t)?.[1],n,"Stack step mismatch on pull "+id);
        stacks.probes++;
      }
    }
  }
  for(const e of rows)if(e.stack&&/^(apply|remove|refresh)(debuff|buff)stack$/.test(e.type)){
    const idInHud=actorKey(e.targetID,e.targetInstance);
    const target=hud.combat.units[idInHud]?idInHud:e.targetID+"#"+(e.targetInstance||1);
    if(typeof target==="string")stacks.otherTargets++;
    const key=[target,actorKey(e.sourceID,e.sourceInstance),e.abilityGameID||e.ability?.guid,
      e.type.includes("debuff"),e.timestamp-start,e.stack].join("/");
    const remaining=observations.get(key)??0;
    assert.ok(remaining,"Missing stack observation on pull "+id+" · "+key);
    observations.set(key,remaining-1);
    stacks.explicit++;
  }
  const markers=rows.flatMap((e,record)=>e.type==="worldmarkerplaced"||e.type==="worldmarkerremoved"?[record]:[]);
  assert.deepEqual((hud.worldMarkers??[]).map(m=>m.record),markers);
  if(markers.length){
    const scene=await get<Scene>("chapter/"+id);
    const spans=markerSpans(hud.worldMarkers!,duration,scene.map,stageGround(scene.floor));
    const rules=Array.from({length:8},(_,i)=>resolveTiming({title:String(i+1),trigger:{kind:"marker",icon:i+1}},
      {scene,raid,stats:hud}).windows);
    const times=new Set([0,duration]);
    for(const m of spans){
      const e=rows[m.record];
      assert.equal(m.icon,e.icon);
      assert.equal(m.placed,e.type==="worldmarkerplaced");
      assert.equal(m.t,e.timestamp-start);
      if(m.placed){
        world.placements++;
        assert.equal(e.mapID,scene.map);
        assert.ok(m.point,m.gap);
        assert.deepEqual(m.point.slice(0,2),[Number(e.y)/100,-Number(e.x)/100]);
      }else{
        world.clears++;
        if(m.gap)world.unpaired++;
        assert.equal(m.point,undefined);
      }
      for(const dt of [-1,0,1])times.add(m.t+dt);
    }
    for(const t of [...times].reverse()){
      if(t<0||t>duration)continue;
      const latest=new Map<unknown,number>();
      for(const i of markers){
        const e=rows[i];
        if(e.timestamp>start+t)break;
        if(e.type==="worldmarkerplaced")latest.set(e.icon,i);else latest.delete(e.icon);
      }
      assert.deepEqual(new Set(spans.filter(m=>markerVisible(m,t)).map(m=>m.record)),new Set(latest.values()));
      for(const [i,windows] of rules.entries()){
        assert.equal(activeWindow(windows,t,duration),latest.has(i+1),"Marker rule "+(i+1)+" at "+t);
        world.ruleChecks++;
      }
      world.probes++;
    }
  }
  for(let i=0;i<rows.length;i++)assert.deepEqual(data.events[i],rows[i],"Pull "+id+" event "+i);
  const index=new Map(data.events.map((e,i)=>[e,i]));
  const sources=meleeSources(data,hud.enemies??[],hud.combat.names);
  const actors=new Set<string>();
  for(const e of rows){
    if(e.type==="damage"&&e.abilityGameID===1&&npcs.has(e.sourceID??0))actors.add(e.sourceID+"/"+(e.sourceInstance||1));
    if(taunts.has(e.abilityGameID??0)&&npcs.has(e.targetID??0))actors.add(e.targetID+"/"+(e.targetInstance||1));
  }
  for(const key of actors){
    const enemy=sources.get(key);
    assert.ok(enemy,"Missing melee unit "+key+" in "+id);
    const h=meleeHistory(data,enemy);
    const inbound=(e:RecordEvent)=>e.targetID===enemy.actor&&(e.targetInstance||1)===enemy.instance;
    const expected=rows.filter(e=>inbound(e)&&taunts.has(e.abilityGameID??0));
    assert.deepEqual(h.taunts,expected);
    melee.tauntRows+=expected.length;
    melee.applied+=expected.filter(e=>e.type==="applydebuff").length;
    const hits=rows.map((e,i)=>e.sourceID===enemy.actor&&(e.sourceInstance||1)===enemy.instance&&
      e.type==="damage"&&e.abilityGameID===1?i:-1).filter(i=>i>=0);
    assert.deepEqual(h.swings.map(s=>s.index),hits);
    if(!hits.length)continue;
    melee.instances++;melee.results+=hits.length;
    const times=new Map<number,number[]>();
    for(const i of hits){
      const time=rows[i].timestamp;
      if(!times.has(time))times.set(time,[]);
      times.get(time)!.push(i);
    }
    const batches=[...times.values()];
    const identity=(i:number)=>[rows[i].targetID,rows[i].targetInstance||1].join("/");
    const ambiguous=(batch:number[])=>new Set(batch.map(identity)).size>1||batch.some(i=>(rows[i].targetID??0)<=0);
    const changes:number[][]=[];
    for(let i=0;i<batches.length;i++){
      const batch=batches[i],to=batch[0],t=rows[to].timestamp-start;
      assert.equal(lastSwing(h,t)?.index,batch.at(-1));
      assert.equal(lastSwing(h,t-1)?.index,batches[i-1]?.at(-1));
      if(ambiguous(batch)){melee.ambiguous++;continue;}
      if(!i||ambiguous(batches[i-1]))continue;
      const from=batches[i-1].at(-1)!;
      if(identity(from)===identity(to))continue;
      if(rows.slice(from+1,to).some(e=>inbound(e)&&!e.isFeign&&["death","instakill","summon"].includes(e.type)))continue;
      changes.push([from,to]);
    }
    assert.deepEqual(h.changes.map(c=>[c.from.index,c.to.index]),changes);
    for(const [i,[from,to]] of changes.entries()){
      const evidence=rows.slice(from+1,to).filter(e=>inbound(e)&&taunts.has(e.abilityGameID??0)||
        (e.type==="death"||e.type==="instakill")&&!e.isFeign&&e.targetID===rows[from].targetID&&
        (e.targetInstance||1)===(rows[from].targetInstance||1));
      assert.deepEqual(betweenSwings(h,h.changes[i]),evidence);
      melee.between+=evidence.length;
    }
    const marks=targetChannel(data,h,[0,duration],e=>String(e.targetID)).marks!;
    assert.deepEqual(marks.items.map(m=>[m.record,m.t,m.end]),changes.map(([,i])=>[i,rows[i].timestamp-start,rows[i].timestamp-start]));
    melee.changes+=changes.length;
  }
  for(const [a,b] of [[0,duration],[Math.floor(duration/3),Math.floor(duration/2)],[0,Math.min(31089,duration)]]){
    const ref:Record<Metric,number[][]>={damage:[],healing:[],taken:[],shields:[],overheal:[],casts:[],interrupts:[],dispels:[]};
    const zero:Partial<Record<Metric,number[][]>>={damage:[],taken:[],healing:[]};
    const petHits:number[][]=[];
    rows.forEach((e,i)=>{
      if(e.timestamp<start+a||e.timestamp>start+b)return;
      const src=e.sourceID??0,dst=e.targetID??0,owner=pets.get(src)??src,n=e.amount??0;
      if(e.type==="damage"&&e.amount===0&&players.has(dst))zero.taken!.push([i,dst,0]);
      const victim=pets.get(dst);
      if(e.type==="damage"&&victim&&players.has(victim)&&e.amount!=null&&e.amount>=0)petHits.push([i,victim,n]);
      if(e.type==="damage"&&n>0&&players.has(dst))ref.taken.push([i,dst,n]);
      if(!players.has(owner))return;
      if(e.type==="damage"&&e.amount===0&&dst>0&&dst!==src&&!players.has(dst))zero.damage!.push([i,owner,0]);
      if(e.type==="heal"&&e.amount===0)zero.healing!.push([i,owner,0]);
      if(e.type==="damage"&&n>0&&dst>0&&dst!==src&&!players.has(dst))ref.damage.push([i,owner,n]);
      if(e.type==="absorbed"&&n>0)ref.shields.push([i,owner,n]);
      if(["heal","absorbed"].includes(e.type)&&n>0)ref.healing.push([i,owner,n]);
      if(e.type==="heal"&&e.overheal&&e.overheal>0)ref.overheal.push([i,owner,e.overheal]);
      if(e.type==="cast")ref.casts.push([i,owner,1]);
      if(e.type==="dispel")ref.dispels.push([i,owner,1]);
      if(e.type==="interrupt")ref.interrupts.push([i,owner,1]);
    });
    const companions=ownedUnits(data,[a,b]);
    const fullPull=!a&&b===duration;
    if(fullPull){
      tables.petInstances+=companions.length;
      const expected:string[]=[];
      rows.forEach((e,i)=>{
        const killer=e.type==="death"&&e.killerID;
        const sides=new Set([(killer||e.sourceID)+"/"+((killer?e.killerInstance:e.sourceInstance)||1),e.targetID+"/"+(e.targetInstance||1)]);
        for(const side of sides)if(pets.get(Number(side.split("/")[0])))expected.push(side+"@"+i);
      });
      assert.deepEqual(companions.flatMap(u=>u.events.map(e=>u.id+"/"+u.instance+"@"+index.get(e))).sort(),expected.sort());
      const summoned=rows.flatMap((e,i)=>e.type==="summon"&&pets.get(e.targetID??0)?[i]:[]);
      assert.deepEqual(companions.flatMap(u=>u.summons.map(e=>index.get(e)!)).sort((x,y)=>x-y),summoned);
      tables.summons+=summoned.length;tables.petRecords+=expected.length;
    }
    for(const k of Object.keys(ref) as Metric[]){
      const attempts=[...ref[k],...zero[k]??[]].sort((x,y)=>x[0]-y[0]);
      if(fullPull)tables.zeroes+=zero[k]?.length??0;
      const petRows=k==="taken"?petHits:attempts.filter(([i])=>pets.get(rows[i].sourceID??0));
      for(const mode of ["included","excluded","only"] as const){
        const expected=mode==="only"?petRows:k==="taken"?
          mode==="included"?[...attempts,...petHits].sort((x,y)=>x[0]-y[0]):attempts:
          mode==="included"?attempts:attempts.filter(([i])=>!pets.get(rows[i].sourceID??0));
        const table=statistics(data,k,[a,b],k==="taken"?"target":"source",mode,[]);
        assert.deepEqual(table.rows.map(r=>[index.get(r.event),r.actor,r.value]),expected,"Statistics "+id+" "+k+" "+mode);
        assert.equal(table.total,expected.reduce((n,r)=>n+r[2],0));
        if(mode==="only"&&(k==="damage"||k==="healing"||k==="casts")){
          const totals=new Map(table.groups.map(g=>[g.key,g.total]));
          for(const u of companions){
            const key=u.id+"/"+u.instance;
            assert.equal(u[k],totals.get(key)??0);
            totals.delete(key);
          }
          assert.equal(totals.size,0);
        }
        tables.checks++;
      }
      const contributionsInView=contributions(data,k,[a,b]);
      assert.deepEqual(contributionsInView.map(r=>[index.get(r.event),r.actor,r.value]),ref[k],"Pull "+id+" "+k);
      const totals=new Map<number,number>();
      for(const [,actor,n] of ref[k])totals.set(actor,n+(totals.get(actor)??0));
      for(const unit of hud.actors){
        const at=(t:number)=>unit[k].findLast(s=>s[0]<=t)?.[1]??0;
        assert.equal(at(b)-at(a-1),totals.get(unit.id)??0,id+" "+k+" "+unit.name);
        totals.delete(unit.id);
      }
      assert.equal(totals.size,0);
      if(!a&&b===duration)credits+=ref[k].length;
    }
  }
  // Check in the opposite direction too. Compare every player's transitions
  // from the original records to both the row filter and the seek times.
  const transitions=new Map<number,number[]>();
  for(const [index,e] of rows.entries()){
    if(!e.targetID||!players.has(e.targetID))continue;
    if(e.isFeign||!["death","instakill"].includes(e.type))continue;
    let history=transitions.get(e.targetID);
    if(!history)transitions.set(e.targetID,history=[]);
    history.push(index);
  }
  const [all,...choices]=subjects({mode:"death"},hud,[]);
  let total=0;
  for(const [actor,history] of transitions){
    const times=history.flatMap((at,i)=>{
      // Some returns have no resurrect event. A later cast with positive
      // caster health counts as activity. Ignore simultaneous death procs
      // (e.g. Emerald Weakness at +1 ms) and passive HP snapshots.
      if(i&&!rows.slice(history[i-1]+1,at+1).some(e=>{
        if(e.targetID===actor&&(e.type==="resurrect"||e.type==="summon"))return true;
        return e.sourceID===actor&&e.type==="cast"&&e.resourceActor===1&&Number(e.hitPoints)>0&&
          e.timestamp>rows[history[i-1]].timestamp+100;
      })){repeatedDeaths++;return [];}
      return [rows[at].timestamp-start];
    });
    assert.deepEqual(hud.actors.find(p=>p.id===actor)?.deaths??[],times,"Death times "+id+"/"+actor);
    assert.equal(choices.find(c=>c.track.actor===actor)?.count??0,times.length,"Death row "+id+"/"+actor);
    total+=times.length;
  }
  assert.equal(all?.count??0,total,"Raid deaths "+id);
  for(const unit of hud.actors)for(const t of unit.deaths){
    const row=rows.find(e=>e.timestamp===start+t&&e.targetID===unit.id&&!e.isFeign&&["death","instakill"].includes(e.type));
    assert.ok(row,"Player death unaccounted for "+id+" "+unit.id+" "+t);
    const recap=leadUp(data,unit.id,t,5,0);
    assert.ok(recap.lethal);
    if(row.killerID)assert.deepEqual(participant(recap.lethal,"source"),[row.killerID,row.killerInstance||1]);
    if(rows.some(e=>e.targetID===unit.id&&e.type==="resurrect"&&e.timestamp>row.timestamp))returns++;
    deaths++;
  }
  kinds.add(kind);checked++;records+=rows.length;
}
console.log({checked,kinds:[...kinds],records,credits,deaths,repeatedDeaths,returns,melee,world,stacks,tables});
