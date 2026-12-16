// Recompute raid debuff membership directly from the original player
// records. No plan resolution, HUD or combat helpers on the reference side.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import type {Raid} from "../src/raid.ts";
import type {RecordEvent,Evidence} from "../src/evidence.ts";
import {auraLedger} from "../src/aura-ledger.ts";
import {castReview} from "../src/cast-review.ts";
import {topics,recordedSlices,sharedIntervals,occurrences} from "../src/mechanic-review.ts";

const [path,port]=process.argv.slice(2);
if(!path||!/^\d+$/.test(port??""))throw Error("Supply export path and replay port");
const raw=JSON.parse(readFileSync(path,"utf8")) as {actors:{id:number;type:string;petOwner?:number}[];events:RecordEvent[]};
const players=new Set(raw.actors.filter(a=>a.type==="Player").map(a=>a.id));
const pets=new Map(raw.actors.filter(a=>a.type==="Pet").map(a=>[a.id,a.petOwner]));
const get=async(path:string)=>{
  const response=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!response.ok)throw Error(path+" · "+response.status);
  return response.json();
};
const raid:Raid=await get("raid.json");
let pulls=0,queries=0,hits=0,heals=0,mid=0,phases=0;
for(const c of raid.chapters){
  if(c.reason||c.duration<=0)continue;
  const rawEvents=raw.events.filter(e=>!e.fake&&!e.isFake&&e.timestamp>=c.start&&e.timestamp<=c.start+c.duration&&(e.fight==null||e.fight===c.id))
    .sort((a,b)=>a.timestamp-b.timestamp);
  const data:Evidence=await get("evidence/"+c.id);
  const stats=await get("hud/"+c.id),scene=await get("chapter/"+c.id);
  const timing={stats,scene,raid},ledger=auraLedger(data,stats),casts=castReview(ledger,stats);
  const catalog=topics(timing,[]);
  for(const entry of catalog){
    const t=entry.rule.trigger;
    if(t.kind==="cast"&&c.id===29&&t.spell===1269546){
      const windows=recordedSlices(ledger,entry,timing,[0,c.duration],()=>casts);
      const kicks=occurrences(ledger,data.events,windows.slices,"all","interrupts");
      const interrupted=rawEvents.filter(e=>e.type==="interrupt"&&e.extraAbilityGameID===t.spell);
      assert.deepEqual(kicks.events,interrupted);
      console.log({pull:c.id,casts:windows.slices.length,kicks:kicks.total});
    }
    if(t.kind!=="debuff")continue;
    const active=new Map<number,Map<string,RecordEvent[]>>();
    const confirmed=new Set<RecordEvent>();
    const confirm=(pending:RecordEvent[])=>{for(const r of pending)confirmed.add(r);pending.length=0;};
    for(const e of rawEvents){
      if(!e.targetID||!players.has(e.targetID))continue;
      const actor=e.targetID;
      let sources=active.get(actor);
      if(!sources)active.set(actor,sources=new Map());
      const owner=pets.get(e.sourceID!)??e.sourceID!;
      if((e.amount??0)>0&&(e.type==="damage"||((e.type==="heal"||e.type==="absorbed")&&players.has(owner)&&owner!==actor)))
        for(const pending of sources.values())pending.push(e);
      if((e.type==="death"||e.type==="instakill")&&!e.isFeign){
        for(const pending of sources.values())confirm(pending);
        sources.clear();
      }
      if(e.abilityGameID!==t.spell||!["applydebuff","removedebuff","refreshdebuff","applydebuffstack","removedebuffstack"].includes(e.type))continue;
      const key=(e.sourceID??0)+"/"+(e.sourceInstance||1);
      const pending=sources.get(key);
      if(pending)confirm(pending);
      if(e.type==="removedebuff")sources.delete(key);
      else sources.set(key,[]);
    }
    const verified=rawEvents.filter(e=>confirmed.has(e));
    const external=data.events.filter(e=>(data.owners[e.sourceID!]??e.sourceID)!==e.targetID);
    for(const range of [[0,c.duration],[Math.round(c.duration*.25),Math.round(c.duration*.75)]] as const){
      const {slices}=recordedSlices(ledger,entry,timing,range,()=>casts);
      const bands=occurrences(ledger,data.events,sharedIntervals(slices),"all","events");
      const matches=occurrences(ledger,data.events,slices,"all","events");
      assert.deepEqual(bands.events,matches.events);
      assert.equal(bands.duration,matches.duration);
      assert.equal(bands.rows.reduce((s,r)=>s+r.count,0),matches.events.length);
      for(const metric of ["healing","taken"] as const){
        const result=occurrences(ledger,metric==="healing"?external:data.events,slices,"target",metric);
        const expected=verified.filter(e=>(e.type==="damage")===(metric==="taken")&&e.timestamp>=c.start+range[0]&&e.timestamp<=c.start+range[1]);
        const label:string="pull "+c.id+" · "+t.spell+" · "+metric+" · "+range.join("-");
        assert.deepEqual(result.events,expected,label);
        assert.equal(result.total,expected.reduce((n,e)=>n+e.amount!,0),label);
        queries++;
        if(range[0])mid+=expected.length;
        else if(metric==="taken")hits+=expected.length;
        else heals+=expected.length;
        if(!range[0]&&c.id===29&&t.spell===1270427)console.log({metric,total:result.total,events:result.events.length,duration:result.duration});
      }
    }
    // A named phase has the same clock as its overlay. Verify event union
    // using direct window membership instead of an ordered range index.
    const windows=recordedSlices(ledger,{...entry,track:{mode:"event"}},timing,[0,c.duration],()=>casts);
    const closed=windows.slices.filter(s=>!s.window.open);
    const union=occurrences(ledger,data.events,sharedIntervals(closed),"all","events");
    const reference=rawEvents.filter(e=>closed.some(r=>e.timestamp-c.start>=r.window.start&&
      (e.timestamp-c.start<r.window.end||e.timestamp-c.start===c.duration&&r.window.end===c.duration)));
    assert.deepEqual(union.events,reference,"phase union "+c.id+" "+entry.name);
    phases++;
  }
  pulls++;
}
assert.ok(queries&&phases&&heals&&hits);
console.log({pulls,queries,hits,heals,mid,phases});
