// Independently account for the original export in record order. Hold hits
// pending until a later aura observation or death confirms their coverage.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import type {Raid} from "../src/raid.ts";
import type {Evidence,RecordEvent} from "../src/evidence.ts";
import {auraLedger} from "../src/aura-ledger.ts";
import {compileQuery,resultTotals,type AuraCondition,type Condition} from "../src/event-query.ts";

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
let checked=0,total=0;
for(const c of raid.chapters){
  if(c.reason||c.duration<=0)continue;
  const rawEvents=raw.events.filter(e=>!e.fake&&!e.isFake&&e.timestamp>=c.start&&e.timestamp<=c.start+c.duration&&(e.fight==null||e.fight===c.id))
    .sort((a,b)=>a.timestamp-b.timestamp);
  const tests=[{spell:1270427,harmful:true,minimum:1},{spell:1270427,harmful:true,minimum:2},
    {spell:871,harmful:false,minimum:1},{spell:2565,harmful:false,minimum:1},{spell:10901,harmful:false,minimum:1}];
  const present=tests.filter(test=>rawEvents.some(e=>e.abilityGameID===test.spell&&e.type.includes("buff")));
  if(!present.length)continue;
  const data:Evidence=await get("evidence/"+c.id);
  const ledger=auraLedger(data,await get("hud/"+c.id));
  for(const test of present){
    const waiting=new Map<number,Map<string,{stack:number;pending:RecordEvent[]}>>();
    const confirmed=new Set<RecordEvent>();
    const buff=test.harmful?"debuff":"buff";
    for(const e of rawEvents){
      if(!e.targetID||!players.has(e.targetID))continue;
      const unit=e.targetID,src=e.sourceID??0,owner=pets.get(src)??src;
      let active=waiting.get(unit);
      if(!active)waiting.set(unit,active=new Map());
      const amount=Number(e.amount);
      if(amount>0&&(test.harmful?((e.type==="heal"||e.type==="absorbed")&&players.has(owner)&&unit!==owner):e.type==="damage"))
        for(const row of active.values())if(row.stack>=test.minimum)row.pending.push(e);
      if((e.type==="death"||e.type==="instakill")&&!e.isFeign){
        for(const {pending} of active.values())for(const hit of pending)confirmed.add(hit);
        active.clear();continue;
      }
      if(e.abilityGameID!==test.spell||![...["apply","refresh","remove"].map(s=>s+buff),"apply"+buff+"stack","remove"+buff+"stack"].includes(e.type))continue;
      const key=src+"/"+(e.sourceInstance||1);
      const old=active.get(key);
      if(old)for(const hit of old.pending)confirmed.add(hit);
      if(e.type==="remove"+buff)active.delete(key);
      else active.set(key,{stack:e.stack??(e.type==="apply"+buff?1:old?.stack??1),pending:[]});
    }
    const aura:AuraCondition={kind:"aura",side:"target",status:"active",caster:"",...test};
    const rule:Condition={kind:"rule",test:test.harmful?"external":"player",minimum:1};
    const mask=compileQuery(ledger,{join:"all",conditions:[aura,rule]});
    const metric=test.harmful?"healing":"taken";
    const results=resultTotals(data,data.events.filter(mask)).get(metric);
    const expected=rawEvents.filter(e=>confirmed.has(e));
    const sum=expected.reduce((n,e)=>n+e.amount!,0);
    assert.deepEqual(results?.rows.map(r=>r.event)??[],expected,"Record mismatch on pull "+c.id+" · "+test.spell);
    assert.equal(results?.total??0,sum);
    if(c.id===29)console.log({spell:test.spell,metric,stacks:test.minimum,count:confirmed.size,sum});
    checked++;total+=expected.length;
  }
}
assert.ok(checked&&total);
console.log({checked,records:total});
