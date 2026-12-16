// Usage: node tools/check-watch.ts <original export> <replay port>
// The reference side reads original events, not the HUD or its derived counters.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {auraLedger} from "../src/aura-ledger.ts";
import {castReview} from "../src/cast-review.ts";
import {pastIndex,watchedCasts,responses,timerAt} from "../src/spell-watch.ts";
import {playerTimers,type ReportCooldowns} from "../src/report-cooldowns.ts";
import type {Raid} from "../src/raid.ts";
import type {HudData} from "../src/hud-data.ts";
import type {Evidence,RecordEvent} from "../src/evidence.ts";

const [path,port]=process.argv.slice(2);
if(!path||!/^\d+$/.test(port??""))throw Error("Supply export path and replay port");
const original=JSON.parse(readFileSync(path,"utf8")) as {events:RecordEvent[];actors:{id:number;type:string}[]};
const players=new Set(original.actors.filter(a=>a.type==="Player").map(a=>a.id));
const valid=original.events.filter(e=>!e.fake&&!e.isFake).sort((a,b)=>a.timestamp-b.timestamp);
const spell=(e:RecordEvent)=>e.abilityGameID||e.ability?.guid||0;
const use=(id:number,k:number)=>id+"/"+k;
const releases=new Map<string,RecordEvent[]>();
for(const e of valid)if(e.type==="cast"&&e.sourceID&&players.has(e.sourceID)){
  const key=use(e.sourceID,spell(e)),group=releases.get(key);
  if(group)group.push(e);else releases.set(key,[e]);
}
async function get<T>(name:string):Promise<T>{
  const r=await fetch("http://127.0.0.1:"+port+"/"+name);
  if(!r.ok)throw Error(name+" · "+r.status);
  return r.json() as Promise<T>;
}
const raid=await get<Raid>("raid.json");
let report:ReportCooldowns|undefined;
let pulls=0,starts=0,successes=0,interrupts=0,dispels=0,checks=0,prior=0;
for(const c of raid.chapters){
  if(c.reason||c.duration<=0)continue;
  const raw=valid.filter(e=>(e.fight==null||e.fight===c.id)&&e.timestamp>=c.start&&e.timestamp<=c.start+c.duration);
  const data=await get<Evidence>("evidence/"+c.id),stats=await get<HudData>("hud/"+c.id);
  const ledger=auraLedger(data,stats),casts=castReview(ledger,stats),lanes=watchedCasts(ledger,casts);
  const replies=responses(ledger,casts);
  const originalResponses=raw.filter(e=>e.type==="interrupt"||e.type==="dispel");
  assert.deepEqual(replies.map(r=>r.event),originalResponses,"Responses on "+c.id);
  interrupts+=replies.filter(r=>r.kind==="interrupt").length;dispels+=replies.filter(r=>r.kind==="dispel").length;
  const tracked=new Set(stats.actors.map(p=>p.id+"/"+1));
  for(const enemy of stats.enemies??[])tracked.add(enemy.actor+"/"+enemy.instance);
  const observed=raw.filter(e=>(e.type==="cast"||e.type==="begincast")&&spell(e)>1&&tracked.has(e.sourceID+"/"+(e.sourceInstance||1)));
  const items=[...lanes.values()].flat();
  const actual=items.flatMap(r=>[r.item.start,r.item.release].filter((e):e is RecordEvent=>!!e)).sort((a,b)=>ledger.order.get(a)!-ledger.order.get(b)!);
  assert.deepEqual(actual,observed,"Caster events on "+c.id);
  starts+=observed.filter(e=>e.type==="begincast").length;successes+=observed.filter(e=>e.type==="cast").length;
  for(const lane of lanes.values())for(const t of [c.duration,Math.floor(c.duration*.2),0,Math.floor(c.duration*.9)]){
    assert.equal(pastIndex(lane,t),lane.filter(r=>(r.item.start??r.item.release)!.timestamp<=c.start+t).length-1);
  }
  if(data.inspection?.recoveryKey)report??=await get<ReportCooldowns>("cooldowns/"+data.inspection.recoveryKey);
  if(report){
    const spells={...report.spells,...stats.combat.spells};
    for(const p of stats.actors){
      const timers=playerTimers(stats.combat.units[p.id].releases,spells,data,report.players[p.id]);
      for(const row of timers.book.values()){
        if(!row.base)continue;
        const known=releases.get(use(p.id,row.spell))??[];
        for(const t of [c.duration,0,Math.floor(c.duration*.6)]){
          const expected=known.findLast(e=>e.timestamp<=c.start+t&&(e.timestamp<c.start||e.fight==null||e.fight===c.id));
          const state=timerAt(row,[],t).state;
          assert.equal(state.own?.at,expected?expected.timestamp-c.start:undefined,"Last use "+c.id+"/"+p.id+"/"+row.spell);
          checks++;
          if(expected&&expected.timestamp<c.start)prior++;
        }
      }
    }
  }
  pulls++;
}
console.log({pulls,starts,successes,interrupts,dispels,checks,prior});
