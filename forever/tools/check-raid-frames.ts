// Validate seek and reverse seek against reconstructed raw snapshots.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import type {RecordEvent} from "../src/evidence.ts";
import type {Raid} from "../src/raid.ts";
import {atTime,type HudData} from "../src/hud-data.ts";
import {powerAt} from "../src/inspection.ts";
const [file,port]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Expected export and port");
const {events}=JSON.parse(readFileSync(file,"utf8")) as {events:RecordEvent[]};
async function get<T>(path:string):Promise<T>{
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" HTTP "+res.status);
  return res.json() as Promise<T>;
}
const raid=await get<Raid>("raid.json");
let pulls=0,players=0,positive=0,readings=0,powers=0,probes=0;
type Frame={hp?:number;max?:number;shield?:number;observed?:number;resource?:number[]};
for(const {id,start,duration,reason} of raid.chapters){
  if(reason||!duration)continue;
  const hud=await get<HudData>("hud/"+id);
  const rows=events.filter(e=>!e.isFake&&!e.fake&&(e.fight==null||e.fight===id)&&e.timestamp>=start&&e.timestamp<=start+duration)
    .sort((a,b)=>a.timestamp-b.timestamp);
  const frames=new Map(hud.actors.map(p=>[p.id,new Map<number,Frame>()]));
  function sample(actor:number|undefined,t:number){
    const history=frames.get(actor??0);
    if(!history)return;
    if(!history.has(t))history.set(t,{...history.get(-1)});
    const state=history.get(t)!;
    history.set(-1,state);
    return state;
  }
  for(const e of rows){
    const t=e.timestamp-start;
    function observe(actor:number|undefined,data?:RecordEvent["sourceResources"]&{absorb?:number}){
      if(!data)return;
      const state=sample(actor,t);
      if(!state)return;
      const {hitPoints:hp,maxHitPoints:max,absorb}=data;
      if(hp!==undefined&&max&&hp>=0&&hp<=max){
        readings++;
        state.hp=hp;state.max=max;
        state.shield=hp&&absorb&&absorb>0?absorb:0;
        if(state.shield){positive++;state.observed=t;}
      }
      for(const r of data.classResources??[]){
        if(r.max<=0||r.amount<0||r.amount>r.max)continue;
        if(state.resource?.[0]!==t)state.resource=[t];
        if(r.type>=0&&r.type!==4){state.resource=[t,r.type,r.amount,r.max];powers++;}
      }
    }
    observe(e.sourceID,e.sourceResources??(e.resourceActor===1?e:undefined));
    observe(e.targetID,e.targetResources??(e.resourceActor===2?e:undefined));
    if(!e.isFeign&&["death","instakill"].includes(e.type)){
      const state=sample(e.targetID,t);
      if(state){if(state.max)state.hp=0;state.shield=0;}
    }
  }
  for(const a of hud.actors){
    const track=frames.get(a.id)!;
    track.delete(-1);
    const entries=[...track];
    function check(t:number,s:Frame){
      const label=id+" / "+a.name+" at "+t;
      const hp=atTime(a.hp,t),shield=atTime(a.absorb??[],t),power=powerAt(hud.power?.[a.id]??[],t);
      assert.equal(hp?.[1],s.hp,label);
      assert.equal(hp?.[2],s.max,label);
      assert.equal(shield?.[1]??0,s.shield??0,label);
      if(s.shield)assert.equal(shield?.[0],s.observed,label);
      assert.deepEqual(power,s.resource?.length===4?s.resource:undefined,label);
      probes++;
    }
    check(duration,entries.at(-1)?.[1]??{});
    for(let i=entries.length-1;i>=0;i--){
      const [t,s]=entries[i];
      check(t,s);check(t-1,entries[i-1]?.[1]??{});
    }
    players++;
  }
  pulls++;
}
console.log({pulls,players,readings,positive,powers,probes});
