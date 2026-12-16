// Validate local standings independently against raw damage and pet ownership.
// node tools/check-rankings.ts <export.json> <port>
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import type {Raid} from "../src/raid.ts";
import type {HudData} from "../src/hud-data.ts";
import type {RecordEvent} from "../src/evidence.ts";
import {standing} from "../src/rankings.ts";

const [file,port]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Supply export and preview port");
const report:{events:RecordEvent[];actors:{id:number;type:string;petOwner?:number}[]}=JSON.parse(readFileSync(file,"utf8"));
const players=new Set(report.actors.filter(a=>a.type==="Player").map(a=>a.id));
const owners=new Map(report.actors.filter(a=>a.type==="Pet").map(a=>[a.id,a.petOwner]));
const damage=report.events.filter(e=>e.type==="damage"&&!e.fake&&!e.isFake&&e.targetID!>0&&e.amount!>0&&
  e.targetID!==e.sourceID&&!players.has(e.targetID!));
const read=async(path:string)=>{
  const response=await fetch("http://127.0.0.1:"+port+"/"+path);assert.ok(response.ok,path);return response.json();
};
const raid:Raid=await read("raid.json");
let checks=0,pulls=0,kills=0;
for(const c of raid.chapters){
  if(c.reason||!c.duration)continue;
  const hud:HudData=await read("hud/"+c.id);
  const hits=damage.filter(e=>(e.fight==null||e.fight===c.id)&&e.timestamp>=c.start&&e.timestamp<=c.start+c.duration);
  for(const ms of [c.duration,Math.floor(c.duration*.5),0,1,Math.min(55000,c.duration),Math.floor(c.duration*.1)]){
    const totals=new Map<number,number>();
    for(const e of hits){
      if(e.timestamp>c.start+ms)continue;
      const owner=owners.get(e.sourceID!)??e.sourceID!;
      if(players.has(owner))totals.set(owner,(totals.get(owner)??0)+e.amount!);
    }
    const rows=standing(hud.actors,ms);
    for(const id of totals.keys())assert.ok(rows.some(r=>r.player.id===id));
    for(const r of rows){
      const amount=totals.get(r.player.id)??0;
      assert.equal(r.total,amount);
      assert.equal(r.position,amount?1+[...totals.values()].filter(v=>v>amount).length:undefined);
      if(ms)assert.ok(Math.abs(r.dps!-amount/(ms/1000))<1e-6);else assert.equal(r.dps,undefined);
      checks++;
    }
  }
  pulls++;if(c.kind==="Kill")kills++;
}
assert.ok(checks>0&&kills>0);console.log({pulls,kills,checks});
