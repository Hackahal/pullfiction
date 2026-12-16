// Compare the runtime data directly with the export and the client effect
// rows. The oracle scans raw records independently of the cast ledger.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import type {RecordEvent,Evidence} from "../src/evidence.ts";
import {castReview,interruptDelay} from "../src/cast-review.ts";
import {auraLedger} from "../src/aura-ledger.ts";
import type {Raid} from "../src/raid.ts";
import type {HudData} from "../src/hud-data.ts";

const [file,port,effectsFile]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Expected export and port, optionally a Forever motion catalog");
const raw=JSON.parse(readFileSync(file,"utf8")) as {events:RecordEvent[]};
const effects=effectsFile?JSON.parse(readFileSync(effectsFile,"utf8")) as {targets:Record<number,{effect:number;trigger:number;periodMs?:number}[]>}:undefined;
async function get<T>(path:string):Promise<T>{
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" HTTP "+res.status);
  return res.json() as Promise<T>;
}
const raid=await get<Raid>("raid.json");
let pulls=0,starts=0,releases=0,knownAtStart=0,knownOnRelease=0,channels=0,withHits=0,linked=0,hits=0,ambiguous=0;
const inferred=new Map<number,number>();
let inferredOnly=0;
const all={starts:0,releases:0,windupInterrupts:0,channelInterrupts:0,noStart:0,unknownEnds:0,dispels:0,stackLosses:0,adjacent:0,unknownApplication:0};
const who=(e:RecordEvent,side:"source"|"target")=>(e[side+"ID"]??0)+"/"+(e[side+"Instance"]||1);
const spell=(e:RecordEvent)=>e.abilityGameID||e.ability?.guid||0;
function verifyLedger(rows:RecordEvent[],data:Evidence,hud:HudData){
  const index=castReview(auraLedger(data,hud),hud);
  const order=new Map(data.events.map((e,i)=>[e,i]));
  const observed=(e?:RecordEvent)=>e?order.get(e):undefined;
  const check=(kind:string,entries:(RecordEvent|undefined)[])=>{
    const raw=rows.flatMap((e,i)=>e.type===kind?[i]:[]);
    assert.deepEqual(entries.filter(Boolean).map(observed).sort((a,b)=>a!-b!),raw,kind+" in "+data.fight);
    return raw.length;
  };
  all.starts+=check("begincast",index.attempts.map(a=>a.start));
  all.releases+=check("cast",index.attempts.map(a=>a.release));
  check("interrupt",index.interrupts.map(a=>a.interrupt));
  all.dispels+=check("dispel",index.dispels.map(a=>a.event));
  for(const a of index.attempts){
    if(a.start&&a.release){
      assert.equal(who(a.start,"source"),who(a.release,"source"));
      assert.equal(spell(a.start),spell(a.release));
      assert.ok(observed(a.start)!<observed(a.release)!);
    }
    if(!a.interrupt)continue;
    const i=observed(a.interrupt)!,raw=rows[i];
    const key=who(raw,"target");
    let matched:number|undefined;
    for(let n=i-1;n>=0;n--){
      const e=rows[n];
      if(who(e,"source")!==key||spell(e)!==raw.extraAbilityGameID)continue;
      if(e.type==="begincast"){matched=n;break;}
      if(e.type==="cast"){
        if(hud.combat.spells[spell(e)]?.channel)matched=n;
        break;
      }
    }
    const anchor=a.channel?a.release:a.start;
    assert.equal(observed(anchor),matched,"interrupt "+data.fight+" at "+i);
    assert.equal(interruptDelay(a),matched===undefined?undefined:raw.timestamp-rows[matched].timestamp);
    if(a.channel)all.channelInterrupts++;else if(a.start)all.windupInterrupts++;else all.noStart++;
  }
  const consumed=new Set<number>();
  for(const d of index.dispels){
    const i=observed(d.event)!,raw=rows[i],matches:number[]=[];
    for(let n=i-1;n>=0;n--){
      const e=rows[n],delay=raw.timestamp-e.timestamp;
      if(delay>1||delay===1&&n!==i-1)break;
      if(consumed.has(n)||who(raw,"target")!==who(e,"target")||spell(e)!==raw.extraAbilityGameID||
        !/^remove(de)?buff(stack)?$/.test(e.type))continue;
      if(typeof raw.isBuff==="boolean"&&raw.isBuff!==e.type.startsWith("removebuff"))continue;
      matches.push(n);
    }
    assert.equal(observed(d.removal),matches.length===1?matches[0]:undefined);
    if(!d.removal)continue;
    const n=matches[0],removal=rows[n];consumed.add(n);
    if(removal.type.endsWith("stack")){all.stackLosses++;assert.equal(d.stack,removal.stack);}
    if(removal.timestamp<raw.timestamp){all.adjacent++;assert.equal(d.match,"adjacent");}
    else assert.equal(d.match,"exact");
    let applied:number|undefined;
    const kind=removal.type.replace("remove","").replace("stack","");
    for(let j=n-1;j>=0;j--){
      const e=rows[j];
      if(who(e,"target")!==who(raw,"target"))continue;
      if(!e.isFeign&&(e.type==="death"||e.type==="instakill"))break;
      if(spell(e)!==raw.extraAbilityGameID||who(e,"source")!==who(removal,"source"))continue;
      if(e.type==="remove"+kind)break;
      if(e.type==="apply"+kind){applied=e.timestamp;break;}
    }
    assert.equal(d.delay,applied===undefined?undefined:removal.timestamp-applied,"dispel "+data.fight+" at "+i);
    if(applied===undefined)all.unknownApplication++;
  }
}
for(const {id,start,duration,reason} of raid.chapters){
  if(reason||!duration)continue;
  const hud=await get<HudData>("hud/"+id);
  const rows=raw.events.filter(e=>!e.isFake&&!e.fake&&(e.fight==null||e.fight===id)&&e.timestamp>=start&&e.timestamp<=start+duration)
    .sort((a,b)=>a.timestamp-b.timestamp);
  const enemies=hud.enemies??[],instances=new Map(enemies.map(u=>[u.actor+"/"+u.instance,u.id]));
  const indexed=new Set(enemies.map(u=>u.actor));
  const resolve=(actor=0,n=1)=>indexed.has(actor)?instances.get(actor+"/"+(n||1))??0:Math.max(actor,0);
  const grouped=new Map<number,RecordEvent[]>();
  for(const e of rows){
    const key=resolve(e.sourceID,e.sourceInstance);
    const list=grouped.get(key);
    if(list)list.push(e);else grouped.set(key,[e]);
  }
  const data=await get<Evidence>("evidence/"+id);
  assert.equal(rows.length,data.events.length);
  verifyLedger(rows,data,hud);
  for(const [actor,unit] of Object.entries(hud.combat.units)){
    const events=grouped.get(+actor)??[],label="pull "+id+" unit "+actor;
    const castRows=(type:string)=>events.filter(e=>e.type===type&&spell(e)).map(e=>[e.timestamp-start,spell(e),resolve(e.targetID,e.targetInstance)]);
    const begin=castRows("begincast"),end=castRows("cast");
    assert.deepEqual(unit.casts.map(c=>[c.start,c.spell,c.target??0]),begin,label+" windups");
    assert.deepEqual(unit.releases.map(([ms,s,to])=>[ms,s,to??0]),end,label+" releases");
    starts+=begin.length;releases+=end.length;
    knownAtStart+=begin.filter(r=>r[2]).length;knownOnRelease+=end.filter(r=>r[2]).length;
    const spans=unit.channels??[];
    assert.deepEqual(spans.map(c=>[c.start,c.spell,c.target??0]),end.filter(r=>hud.combat.spells[r[1]]?.channel),label+" channel releases");
    const bars=[...unit.casts,...spans].filter(c=>c.end>c.start).sort((a,b)=>a.start-b.start);
    for(let j=1;j<bars.length;j++)assert.ok(bars[j-1].end<=bars[j].start,label+" overlapping bars");
    all.unknownEnds+=spans.filter(c=>c.outcome==="unknown").length;
    if(!spans.length)continue;
    const child=(id:number,s:number)=>effects?effects.targets[id]?.some(a=>a.effect===6&&a.trigger===s&&(a.periodMs??0)>0):hud.combat.spells[id].periodicSpells?.includes(s);
    const results=new Map(spans.map(c=>[c,new Set<number>()]));
    const candidates=new Map(spans.map(c=>[c,new Set<number>()]));
    for(const e of events){
      if(e.type!=="damage"&&e.type!=="heal")continue;
      const t=e.timestamp-start,s=spell(e);
      // These explicit pairs were checked independently in the Forever
      // catalog. Unexpected associations should fail this report check.
      const areas:Record<number,number>={17402:1278759,14295:1279715,10187:1279949,11678:1282385};
      const possible=spans.filter(c=>c.start<=t&&t<=c.end&&c.end>c.start&&
        (s===c.spell||child(c.spell,s)||e.type==="damage"&&areas[c.spell]===s));
      if(possible.length>1){ambiguous++;continue;}
      if(!possible.length)continue;
      if(areas[possible[0].spell]===s){
        candidates.get(possible[0])!.add(t);
        inferred.set(s,(inferred.get(s)??0)+1);
        continue;
      }
      results.get(possible[0])!.add(t);
      if(s!==possible[0].spell)linked++;
      hits++;
    }
    for(const [c,expected] of results){
      assert.ok(end.some(([t,s,to])=>t===c.start&&s===c.spell&&to===(c.target??0)),label+" channel target");
      assert.deepEqual(c.hits??[],[...expected],label+" channel hits at "+c.start);
      assert.deepEqual(c.inferredHits??[],[...candidates.get(c)!],label+" possible area hits at "+c.start);
      channels++;
      if(expected.size)withHits++;
      else if(candidates.get(c)!.size)inferredOnly++;
    }
  }
  pulls++;
}
console.log({all,pulls,starts,knownAtStart,releases,knownOnRelease,channels,withHits,hits,linked,ambiguous,inferredOnly,inferred});
