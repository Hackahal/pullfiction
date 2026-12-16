// Reconcile timed builds, player resources and releases with a local export.
// node tools/check-inspection.ts <report.json> <port> <inspection.json>
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import type {Raid} from "../src/raid.ts";
import type {HudData} from "../src/hud-data.ts";
import type {RecordEvent,Evidence} from "../src/evidence.ts";
import {powerRecords,type Snapshot,type Cooldown} from "../src/inspection.ts";
import type {Release} from "../src/hud-combat.ts";
import {cooldownBook,recoveryAt,recoveryHistory} from "../src/cooldowns.ts";
import {playerTimers,type ReportCooldowns,type ReportUse} from "../src/report-cooldowns.ts";

const [file,port,catalog]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??"")||!catalog)throw Error("Supply export, port and inspection catalog");
const {events:raw,actors:roster}:{events:RecordEvent[];actors:{id:number;type:string}[]}=JSON.parse(readFileSync(file,"utf8"));
const client=JSON.parse(readFileSync(catalog,"utf8"));
const history=raw.filter(e=>e.type==="combatantinfo"&&!e.fake&&!e.isFake).sort((a,b)=>a.timestamp-b.timestamp);
async function read(path:string){
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);assert.ok(res.ok,path);return res;
}
const raid:Raid=await (await read("raid.json")).json();
const equipment=new Set<number>(),talents=new Set<number>(),icons=new Set<number>(),cooldowns=new Set<number>();
let pulls=0,builds=0,prior=0,samples=0,invalid=0,costs=0,changes=0,releases=0;
let checks=0,early=0,linked=0,ties=0;
const timers:Record<number,Cooldown>=client.cooldowns;
const reference=new Map<number,ReportUse[]>();
for(const a of roster)if(a.type==="Player"&&a.id>0)reference.set(a.id,[]);
let rawUses=0,carried=0,withCurrent=0,openingChecks=0;
for(const cast of raw.filter(e=>e.type==="cast"&&!e.fake&&!e.isFake).sort((a,b)=>a.timestamp-b.timestamp)){
  const rows=reference.get(cast.sourceID??0),spell=cast.abilityGameID||cast.ability?.guid;
  if(!rows||!spell||!timers[spell])continue;
  const matches=raid.chapters.filter(ch=>(cast.fight==null||ch.id===cast.fight)&&
    cast.timestamp>=ch.start&&cast.timestamp<=ch.start+ch.duration);
  rows.push([cast.timestamp,spell,matches.length===1?matches[0].id:0]);rawUses++;
}
let key:string|undefined,report:ReportCooldowns;
function verifyOpening(player:number,chapter:Raid["chapters"][number],uses:Release[],hud:HudData){
  const {start}=chapter;
  const book=playerTimers(uses,{...report.spells,...hud.combat.spells},chapter,report.players[player]);
  const expected=new Set<number>(),latest=new Map<number,number>(),groups=new Map<number,ReportUse[]>();
  for(const row of reference.get(player)!){
    const [ms,id]=row;
    if(ms>=start)break;
    latest.set(id,ms);
    const cd=timers[id];
    if(!cd.category||!cd.categoryMs)continue;
    const prev=groups.get(cd.category);
    if(prev?.[0][0]===ms)prev.push(row);else groups.set(cd.category,[row]);
  }
  for(const [id,ms] of latest){
    const cd=timers[id],shared=cd.category&&cd.categoryMs?groups.get(cd.category)!:[];
    const solo=ms+Math.max(cd.recoveryMs,shared.length?0:cd.categoryMs);
    const category=Math.max(...shared.map(([at,k])=>at+timers[k].categoryMs));
    const ambiguous=category>solo&&category>=start&&new Set(shared.map(r=>r[1])).size>1;
    const state=recoveryAt(book.book.get(id)!,-1);
    assert.equal(state.own?.at,ms-start);
    const unknown=cd.chargeCategory||cd.auraSpellID;
    assert.equal(state.remaining,unknown||ambiguous?undefined:Math.max(0,Math.max(solo,category)-start+1));
    if(!unknown&&(solo>start||shared.some(([at,k])=>k===id&&at+timers[k].categoryMs>start)))expected.add(id);
    openingChecks++;
  }
  assert.deepEqual(book.carried,expected,"Opening timers "+chapter.id+"/"+player);
  carried+=expected.size;
  for(const id of expected)if(uses.some(u=>u[1]===id))withCurrent++;
  for(const [id,track] of book.book){
    const local=track.uses.filter(u=>u.fight===undefined);
    assert.equal(local.length,book.localCounts.get(id)??0);
    for(const use of local)assert.equal(uses[use.index][1],id);
  }
}
function verifyTimers(uses:Release[],hud:HudData,player:number){
  const book=cooldownBook(hud.combat.units[player].releases,hud.combat.spells);
  const observed=uses.filter(([,id])=>timers[id]);
  for(const [id,track] of book){
    const timer=timers[id];
    if(!timer)continue;
    const related=observed.filter(([,k])=>k===id||timer.category&&timer.categoryMs>0&&
      timers[k].category===timer.category&&timers[k].categoryMs>0);
    const rows=recoveryHistory(book,track);
    assert.deepEqual(rows.map(r=>uses[r.use.index]),related);
    for(let i=related.length-1;i>=0;i--){
      const [at,k]=related[i];
      for(const t of [at,at-1]){
        const own=related.findLast(([ms,key])=>ms<=t&&key===id);
        const group=related.findLast(([ms])=>ms<=t);
        const state=recoveryAt(track,t);
        assert.equal(state.own?.at,own?.[0]);
        const same=group?related.filter(([ms])=>ms===group[0]):[];
        const individual=own&&timer.recoveryMs>0?own[0]+timer.recoveryMs:-Infinity;
        const end=Math.max(individual,...same.map(([ms,key])=>timers[key].categoryMs>0?ms+timers[key].categoryMs:-Infinity));
        const ambiguous=end>t&&end>individual&&new Set(same.map(r=>r[1])).size>1;
        const remaining=ambiguous||timer.chargeCategory||timer.auraSpellID||!Number.isFinite(end)?undefined:Math.max(0,end-t);
        assert.equal(state.remaining,remaining);
        if(remaining&&end>individual){
          assert.equal(state.source?.spell,group![1]);
          if(t===at&&k!==id)linked++;
        }
        if(t===at-1&&k===id){
          const before=Math.max(0,(remaining??0)-1);
          assert.equal(rows[i].earlier,before);
          if(before)early++;
        }
        if(t===at&&k===id&&ambiguous)ties++;
        checks++;
      }
    }
  }
}
for(const chapter of raid.chapters){
  if(chapter.reason||!chapter.duration)continue;
  const {id,start,duration}=chapter;
  const hud:HudData=await (await read("hud/"+id)).json();
  const actors=new Set(hud.enemies?.map(e=>e.actor));
  const targets=new Map(hud.enemies?.map(e=>[e.actor+"/"+e.instance,e.id]));
  const data:Evidence=await (await read("evidence/"+id)).json();
  const info=data.inspection;assert.ok(info);
  assert.ok(info.recoveryKey);
  if(!key){
    key=info.recoveryKey;
    report=await (await read("cooldowns/"+key)).json();
    assert.deepEqual(report.players,Object.fromEntries(reference),"Full-report release history");
    for(const [spell,s] of Object.entries(report.spells)){
      assert.deepEqual(s.cooldown,timers[+spell]);assert.ok(s.name&&s.icon);
    }
  }
  assert.equal(info.recoveryKey,key);
  const local=raw.filter(e=>e.timestamp>=start&&e.timestamp<=start+duration&&
    (e.fight==null||e.fight===id)&&!e.fake&&!e.isFake).sort((a,b)=>a.timestamp-b.timestamp);
  for(const p of hud.actors){
    const snapshots:Snapshot[]=info.history[p.id];
    const expected=history.filter(e=>e.sourceID===p.id&&(e.timestamp<start||
      (e.fight===id||e.fight==null)&&e.timestamp<=start+duration));
    for(const t of [start,start+duration])for(const field of ["gear","talentTree"] as const){
      const seen:Snapshot|undefined=snapshots.findLast(e=>e.timestamp<=t&&e[field]);
      const reference=expected.findLast(e=>e.timestamp<=t&&e[field]);
      assert.equal(seen?.timestamp,reference?.timestamp);
      assert.deepEqual(seen?.[field],reference?.[field]);
    }
    for(const s of snapshots){
      builds++;if(s.timestamp<start)prior++;
      for(const gear of s.gear??[])if(gear?.id){
        const g=info.gear[gear.id];assert.ok(g?.icon&&g.name,"Item "+gear.id);
        equipment.add(gear.id);icons.add(g.icon);
      }
      for(const pick of s.talentTree??[]){
        const t=info.talents[pick.id];
        assert.ok(t?.icon&&t.name&&pick.nodeID===t.node&&pick.rank<=t.max,"Talent "+pick.id);
        talents.add(pick.id);icons.add(t.icon);
      }
    }
    const power:number[][]=[],ledger:unknown[][]=[],uses:Release[]=[];
    for(const e of local){
      const t=e.timestamp-start;
      if(e.type==="cast"&&e.sourceID===p.id&&e.abilityGameID){
        const raw=e.targetID??0;
        const target=actors.has(raw)?targets.get(raw+"/"+(e.targetInstance||1))??0:raw;
        uses.push(target>0?[t,e.abilityGameID,target]:[t,e.abilityGameID]);releases++;
        const cd=client.cooldowns[e.abilityGameID];
        if(cd){
          assert.deepEqual(hud.combat.spells[e.abilityGameID].cooldown,cd);
          cooldowns.add(e.abilityGameID);
        }
      }
      if(e.resourceActor===1&&e.sourceID===p.id||e.resourceActor===2&&e.targetID===p.id){
        for(const r of e.classResources??[]){
          if(r.max>0&&r.amount>=0&&r.amount<=r.max){power.push([t,r.type,r.amount,r.max]);samples++;}
          else invalid++;
          if(r.cost){ledger.push([t,r.type,e.abilityGameID,r.cost,undefined,undefined]);costs++;}
        }
      }
      if(e.type==="resourcechange"&&e.targetID===p.id){
        ledger.push([t,e.resourceChangeType,e.abilityGameID,undefined,e.resourceChange,e.waste]);changes++;
      }
    }
    assert.deepEqual(hud.combat.units[p.id].releases,uses,"Releases "+id+"/"+p.id);
    verifyTimers(uses,hud,p.id);
    verifyOpening(p.id,chapter,uses,hud);
    assert.deepEqual(hud.power?.[p.id]??[],power,"Samples "+id+"/"+p.id);
    const {ledger:rows,conflicts}=powerRecords(data.events,start,new Set([p.id]),p.id);
    const wrong=local.filter(e=>(e.resourceActor===1?e.sourceID:e.resourceActor===2?e.targetID:undefined)===p.id&&
      e.classResources?.some(r=>r.amount<0||r.amount>r.max||r.max<=0));
    assert.deepEqual(conflicts.map(r=>r.event),wrong);
    assert.deepEqual(rows.map(r=>[r.time,r.type,r.event.abilityGameID,r.cost,r.change,r.waste]),ledger,"Changes "+id+"/"+p.id);
  }
  pulls++;
}
for(const id of icons){
  const png=Buffer.from(await (await read("icon/"+id+".png")).arrayBuffer());
  assert.equal(png.toString("hex",0,8),"89504e470d0a1a0a");
  assert.ok(png.readUInt32BE(16)>0&&png.readUInt32BE(20)>0);
}
console.log({pulls,builds,prior,equipment:equipment.size,talents:talents.size,icons:icons.size,
  releases,cooldowns:cooldowns.size,samples,invalid,costs,changes,checks,early,linked,ties,
  rawUses,openingChecks,carried,withCurrent});
