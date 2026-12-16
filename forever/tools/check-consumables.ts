// Reconcile the panel with original exports and the separately extracted item links.
// node tools/check-consumables.ts <report.json> <port> <inspection.json>
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import type {Raid} from "../src/raid.ts";
import type {HudData} from "../src/hud-data.ts";
import type {Evidence,RecordEvent} from "../src/evidence.ts";
import {pullSupplies,supplyView,type ItemUses} from "../src/consumables.ts";
const [file,port,client]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??"")||!client)throw Error("Supply export, port and inspection catalog");
type Raw=RecordEvent&{auras?:{ability:number;name?:string}[]};
const report:{events:Raw[];actors:{id:number;type:string}[]}=JSON.parse(readFileSync(file,"utf8"));
const {itemUses}:{itemUses:ItemUses}=JSON.parse(readFileSync(client,"utf8"));
const players=new Set(report.actors.filter(a=>a.type==="Player").map(a=>a.id));
const raw=report.events.filter(e=>!e.fake&&!e.isFake&&players.has(e.sourceID!)&&(e.type==="cast"||e.type==="combatantinfo"));
const get=async(path:string)=>{
  const response=await fetch("http://127.0.0.1:"+port+"/"+path);assert.ok(response.ok,path);return response;
};
const raid:Raid=await (await get("raid.json")).json();
const images=new Set<number>(),unknown=new Set<number>();
let pulls=0,snapshots=0,allBuffs=0,effects=0,casts=0,windows=0,food=0;
for(const ch of raid.chapters){
  if(ch.reason||!ch.duration)continue;
  const hud:HudData=await (await get("hud/"+ch.id)).json();
  const data:Evidence=await (await get("evidence/"+ch.id)).json();
  const catalog=data.inspection?.consumables;assert.ok(catalog);
  const rows=pullSupplies(data,hud.actors.map(p=>p.id),catalog);
  const source=raw.filter(e=>(e.fight==null||e.fight===ch.id)&&e.timestamp>=ch.start&&e.timestamp<=ch.start+ch.duration)
    .sort((a,b)=>a.timestamp-b.timestamp);
  const relevant=source.filter(e=>e.type==="combatantinfo"&&Array.isArray(e.auras)||e.type==="cast"&&itemUses[e.abilityGameID!]);
  for(const e of relevant)assert.ok(rows.some(r=>r.id===e.sourceID),"Missing participant "+e.sourceID+" on "+ch.id);
  const art=(s:number)=>{
    const image=hud.combat.spells[s]?.icon;
    if(image)images.add(image);else unknown.add(s);
  };
  for(const r of rows){
    const same=relevant.filter(e=>e.sourceID===r.id);
    const original=same.filter(e=>e.type==="combatantinfo");
    assert.equal(r.snapshots.length,original.length);
    for(const [i,snap] of r.snapshots.entries()){
      assert.equal(snap.at,original[i].timestamp-ch.start);
      assert.deepEqual(snap.buffs.map(b=>b.spell),original[i].auras!.map(a=>a.ability));
      for(const b of snap.buffs)art(b.spell);
      allBuffs+=snap.buffs.length;snapshots++;
    }
    const releases=same.filter(e=>e.type==="cast");
    assert.deepEqual(r.casts.map(c=>[c.at,c.spell]),releases.map(e=>[e.timestamp-ch.start,e.abilityGameID]));
    for(const c of r.casts)art(c.spell);
    casts+=releases.length;
  }
  for(const range of [[0,ch.duration],[1,Math.floor(ch.duration*.6)],[0,0]] as const){
    const view:ReturnType<typeof supplyView>=supplyView(rows,catalog,range);
    for(const r of view){
      const mine:Raw[]=relevant.filter(e=>e.sourceID===r.id);
      // The English log names provide an independent check of the triggered
      // food buffs in this report. Runtime classification uses client IDs.
      const buffs=mine.find(e=>e.type==="combatantinfo")?.auras?.filter(a=>itemUses[a.ability]||a.name==="Well Fed");
      assert.deepEqual(r.buffs?.map(b=>b.spell),buffs?.map(a=>a.ability),"Snapshot on "+ch.id+" player "+r.id);
      if(range[1]===ch.duration){
        effects+=buffs?.length??0;
        for(const a of buffs??[])if(a.name==="Well Fed"){
          assert.equal(catalog[a.ability].category,"food");food++;
        }
      }
      const uses=mine.filter(e=>e.type==="cast"&&e.timestamp>=ch.start+range[0]&&e.timestamp<=ch.start+range[1]);
      assert.deepEqual(r.uses.map(u=>u.spell),uses.map(e=>e.abilityGameID));
      windows++;
    }
  }
  pulls++;
}
for(const id of images){
  const bytes=Buffer.from(await (await get("icon/"+id+".png")).arrayBuffer());
  assert.equal(bytes.subarray(1,4).toString(),"PNG");assert.ok(bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(20)>0);
}
console.log({pulls,snapshots,allBuffs,effects,food,casts,windows,images:images.size,missingArt:[...unknown]});
assert.ok(pulls&&effects&&casts&&images.size);assert.equal(unknown.size,0);
