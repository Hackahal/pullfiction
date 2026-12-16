// Compare exported rows directly to the live evidence endpoint. No meter
// indexes, combat reconstruction, generated spell catalog or owner lookup.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import type {Raid} from "../src/raid.ts";
import type {Evidence,RecordEvent} from "../src/evidence.ts";
import {groupIncoming,incoming,measured,type IncomingField} from "../src/incoming.ts";

const [path,port]=process.argv.slice(2);
if(!path||!/^\d+$/.test(port??""))throw Error("Supply export path and replay port");
const raw=JSON.parse(readFileSync(path,"utf8")) as {actors:{id:number;type:string;petOwner?:number}[];events:RecordEvent[];abilities:{gameID:number;type:string}[]};
const players=new Set(raw.actors.filter(a=>a.type==="Player").map(a=>a.id));
const pets=new Map(raw.actors.filter(a=>a.type==="Pet").map(a=>[a.id,a.petOwner]));
const mask=new Map(raw.abilities.map(a=>[a.gameID,Number(a.type)]));
const records=raw.events.filter(e=>!e.fake&&!e.isFake&&players.has(e.targetID!)&&["damage","heal","absorbed"].includes(e.type))
  .sort((a,b)=>a.timestamp-b.timestamp);
async function get(path:string){
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" · "+res.status);
  return res.json();
}
const raid:Raid=await get("raid.json");
let checked=0,pulls=0,attacks=0,zero=0,heals=0,shields=0,missingSchools=0;
const unknown=new Set<number>();
const sum=(events:RecordEvent[],k:IncomingField="amount")=>events.reduce((a,e)=>a+(e[k]??0),0);
for(const c of raid.chapters){
  if(c.reason||c.duration<=0)continue;
  const data:Evidence=await get("evidence/"+c.id);
  const local=records.filter(e=>(e.fight==null||e.fight===c.id)&&e.timestamp>=c.start&&e.timestamp<=c.start+c.duration);
  const recipients=[...new Set(local.map(e=>e.targetID!))];
  for(const [a,b] of [[0,c.duration],[Math.floor(c.duration*.2),Math.floor(c.duration*.65)]]){
    const window=local.filter(e=>e.timestamp>=c.start+a&&e.timestamp<=c.start+b);
    for(const id of [undefined,...recipients]){
      const rows=id?window.filter(e=>e.targetID===id):window;
      const dmg=rows.filter(e=>e.type==="damage"),hp=rows.filter(e=>e.type==="heal"),credit=rows.filter(e=>e.type==="absorbed");
      const self=hp.filter(e=>e.sourceID===e.targetID||pets.get(e.sourceID!)===e.targetID);
      const external=hp.filter(e=>players.has(pets.get(e.sourceID!)??e.sourceID!)&&!self.includes(e));
      const actual=incoming(data,[a,b],id);
      assert.deepEqual(actual.attacks,dmg);
      assert.deepEqual(actual.heals,hp);
      assert.deepEqual(actual.shields,credit);
      assert.deepEqual(actual.self,self);
      assert.deepEqual(actual.external,external);
      for(const field of ["amount","blocked","absorbed","mitigated","resisted","overkill","unmitigatedAmount"] as const){
        const measuredField=measured(actual.attacks,field);
        assert.equal(measuredField.total,sum(dmg,field));
        assert.deepEqual(measuredField.entries,dmg.filter(e=>typeof e[field]==="number"));
      }
      const rate=dmg.length&&b>a&&[...dmg,...self].every(e=>typeof e.amount==="number")?(sum(dmg)-sum(self))/((b-a)/1000):undefined;
      assert.equal(actual.rate,rate);
      const grouped=groupIncoming(data,actual.attacks,"attacker","amount");
      for(const g of grouped){
        const [src,n]=g.key.split("/").map(Number);
        const exact=dmg.filter(e=>(e.sourceID??0)===src&&(e.sourceInstance||1)===n);
        assert.deepEqual(g.rows,exact);assert.equal(g.total,sum(exact));
      }
      assert.equal(grouped.reduce((n,g)=>n+g.rows.length,0),dmg.length);
      if(!id&&!a){
        attacks+=dmg.length;zero+=dmg.filter(e=>e.amount===0).length;heals+=hp.length;shields+=credit.length;
        for(const e of dmg){
          const m=mask.get(e.abilityGameID!);
          if(!m)missingSchools++;
          assert.equal(data.schools?.[e.abilityGameID!],m||undefined);
          if(e.hitType!=null&&![0,1,2,3,4,5,7,8,10,14,16,17].includes(e.hitType))unknown.add(e.hitType);
        }
      }
      if(id===17&&[1,29].includes(c.id)&&!a)console.log({chapter:c.id,id,attacks:dmg.length,damage:sum(dmg),self:sum(self),external:sum(external),rate,
        absorbed:sum(dmg,"absorbed"),shields:sum(credit),blocked:sum(dmg,"blocked"),resisted:sum(dmg,"resisted"),
        outcomes:Object.fromEntries([...new Set(dmg.map(e=>e.hitType))].map(k=>[k,dmg.filter(e=>e.hitType===k).length]))});
      checked++;
    }
  }
  pulls++;
}
assert.ok(checked&&attacks&&zero);
console.log({pulls,checked,attacks,zero,heals,shields,missingSchools,unknown:[...unknown]});
