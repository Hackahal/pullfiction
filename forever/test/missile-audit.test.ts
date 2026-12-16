import test from "node:test";
import assert from "node:assert/strict";
import type { Scene } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";
import { missileAudit } from "../tools/missile-audit.ts";

// Independently authored fixture. One central shot and four spiralling
// parts travel between two different instances of the same creature.
const spells = {
  spells:{91:{speed:24,visuals:[{id:17,difficulty:0,conditions:[]}]}},
  visuals:{17:{hasMissile:true,missiles:[
    {id:101,effect:51,attachment:38,destination:34,motion:5218},
    {id:102,effect:52,attachment:38,destination:34,motion:5217},
  ]}},
  effects:{51:{fileDataID:801,scale:1},52:{fileDataID:802,scale:1.5}},
};
const row = {sourceID:7,sourceInstance:2,targetID:7,targetInstance:3,abilityGameID:91,fight:4};
const cast = {...row,type:"cast",timestamp:1250};
const hit = {...row,type:"damage",timestamp:1710};
const raw = {fight:{startTime:0,chapters:[{id:4,startTime:1000,endTime:4000}]},events:[hit,cast]};
function scene(): Scene {
  const center:Visual = {id:7,instance:2,spell:91,kit:101,fileDataID:801,attachment:38,
    start:250,end:710,scale:1,loop:true,missile:{id:7,instance:3,attachment:34,motion:5218,speed:24}};
  const parts:Visual[] = [0,1,2,3].map(index=>({...center,kit:102,fileDataID:802,scale:1.5,
    missile:{...center.missile!,motion:5217,index}}));
  return {fight:4,duration:3000,units:[],visuals:[center,...parts]} as unknown as Scene;
}

test("direct missile audit matches exact actors, report clock, all client rows and indexed parts",()=>{
  const input={...raw,events:[...raw.events,hit,{...hit,timestamp:1510,tick:true},
    {...cast,timestamp:1400,fake:true},{...hit,targetInstance:4},{...hit,fight:3,timestamp:1750}]};
  assert.deepEqual(missileAudit(input,scene(),spells),{checked:1,issues:[]});
  const data = scene();
  data.visuals.length=0;
  assert.deepEqual(missileAudit(raw,data,spells).issues,
    [{spell:91,actor:"7:2>7:3",at:250,reason:"missing missile row"}]);
});

test("independently detects corrupted timings, motion, speed, sockets, model, scale and multiplicity",()=>{
  const mutations: [string,(v:Visual[])=>void][] = [
    ["missile launch time",v=>v[0].start++],["missile arrival time",v=>v[0].end--],
    ["estimated measured flight",v=>v[0].missile!.estimated="arrival"],
    ["missile speed",v=>v[0].missile!.speed=21],["missile motion",v=>delete v[0].missile!.motion],
    ["missile part index",v=>v[1].missile!.index=1],["missile part count",v=>v.pop()],
    ["missile part count",v=>v.push(v[1])],["missing missile row",v=>v[0].missile!.instance=2],
    ["unexpected missile row",v=>v[0].kit=111],["missile model",v=>v[3].fileDataID++],
    ["missile socket",v=>v[3].attachment=19],["missile socket",v=>v[3].missile!.attachment=15],
    ["missile scale",v=>v[1].scale=1],
  ];
  for (const [reason,mutate] of mutations) {
    const data=scene();
    mutate(data.visuals);
    const result=missileAudit(raw,data,spells);
    assert.equal(result.checked,1);
    assert.ok(result.issues.some(i=>i.reason===reason),reason);
  }
});

test("no fabricated flight clocks for absent, simultaneous, periodic or ambiguous results",()=>{
  for (const events of [[cast],[hit],[cast,{...hit,timestamp:1250}],[cast,{...hit,type:"applybuff"}],
    [cast,{...hit,tick:true}],[cast,{...cast,timestamp:1500},hit],[cast,hit,{...hit,timestamp:1800}]])
    assert.deepEqual(missileAudit({...raw,events},scene(),spells),{checked:0,issues:[]});
});
