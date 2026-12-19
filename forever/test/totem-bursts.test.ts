import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { tacticalEffects } from "../src/tactical-effects.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const ref=(id:number)=>({id,difficulty:0,conditions:[0,0,0,0]});
const parent={name:"Fire Nova",schoolMask:4,iconFile:135824,visuals:[ref(0)]};
const child={...parent,visuals:[ref(131764)]};
const part={attachment:-1,flags:4,delay:0,positioner:0,offset:[0,0,0],rotation:[0,0,0],scale:1,effect:714};
const model={assetFormat:"m2",type:0,speed:0,scale:1,alpha:1,fileDataID:166144};
const impact={start:"Impact",end:"One-Shot",target:"Area",kit:2064,delay:0,maxDelay:0};
const catalog={source,spells:{408345:parent,408428:child,408341:parent,408423:child,
  10438:{durationMs:55000},10587:{durationMs:20000,visuals:[ref(369)]},437009:{visuals:[ref(140079)]}},
  visuals:{131764:{events:[impact,{...impact,start:"Cast",kit:984}]}},
  kits:{2064:{effects:[part]},984:{effects:[part,{...part,attachment:21}]}},effects:{714:model}};
const summon=[{effect:28,a:44,b:0}],dummy=[{effect:3,a:1,b:0}],damage=[{effect:2,a:87,b:16}];
const motion={...source,targets:{10438:summon,10587:summon,437009:[{effect:28,a:18,b:0}],
  408345:dummy,408428:damage,408341:dummy,408423:damage}};
const actor={type:"Player",subType:"Shaman",id:1};
const pet={type:"Pet",id:3,petOwner:1};
const drop={timestamp:100,type:"summon",sourceID:1,targetID:3,targetInstance:2,abilityGameID:10438};
const release={timestamp:3100,type:"cast",sourceID:1,targetID:-1,abilityGameID:408345,resourceActor:1,x:9900,y:9900};
const hit={timestamp:3109,type:"damage",sourceID:1,targetID:4,abilityGameID:408428,isAoE:true,amount:500,resourceActor:2,x:45,y:67};
const sample={type:"cast",timestamp:2100,sourceID:3,sourceInstance:2,targetID:4,abilityGameID:10436,resourceActor:1,x:530,y:600};
const placement={...release,abilityGameID:10587,timestamp:99,x:500,y:700,facing:0};
const magma={...drop,abilityGameID:10587};
const call={...release,abilityGameID:437009,timestamp:2700};
function run(events:unknown[],data=motion,spells=catalog) {
  const raw={gameVersion:"forever",fight:{id:5,startTime:0,endTime:60000},events,
    actors:[actor,{...actor,id:2},pet,{...pet,id:5,petOwner:2},{type:"NPC",id:4},{type:"NPC",id:6}]};
  return readVisuals(raw,readPull(raw),spells,()=>867,{motion:data});
}

test("one destination impact per release at a stationary pet, including out-of-order hits",()=>{
  const events=[drop,sample,hit,release,{...hit,targetID:6,timestamp:3114},
    {...sample,timestamp:4500},{...release,timestamp:9500},{...hit,timestamp:9500}];
  const saved=structuredClone(events);
  const list=run(events);
  assert.deepEqual(list.map(v=>[v.id,v.spell,v.kit,v.start,v.end,v.plantedAt,v.attachment]),[
    [1,408428,2064,3109,3976,3109,-1],[1,408428,2064,9500,10367,9500,-1]]);
  assert.deepEqual(list[0].ground?.point,{x:6,y:-5.3,at:3109,totem:"3:2",method:"stationary totem",estimated:false});
  assert.equal(tacticalEffects({units:[],cues:[],visuals:list}).show(list[0]),false);
  assert.deepEqual(run(events),list);
  assert.deepEqual(events,saved);
});

test("simultaneous owners and a second rank stay separate, even after the players move",()=>{
  const list=run([placement,magma,{...drop,sourceID:2,targetID:5},{...sample,sourceID:5},
    release,{...release,sourceID:2,abilityGameID:408341},hit,{...hit,sourceID:2,abilityGameID:408423}]);
  assert.deepEqual(list.map(v=>[v.id,v.spell,v.ground?.point?.estimated]),[[1,408428,true],[2,408423,false]]);
  const p=list[0].ground!.point!;
  assert.ok(Math.abs(p.x-7-3/Math.sqrt(2))<1e-8 && Math.abs(p.y+5+3/Math.sqrt(2))<1e-8);
  assert.equal(list[1].ground?.point?.x,6);
});

test("no fallback to owner or victim for absent, stale, ambiguous or relocated totems",()=>{
  for(const rows of [[],[placement],[drop],[drop,{...placement,abilityGameID:10438}],[magma,{...placement,facing:null}],
    [drop,{...sample,sourceInstance:1}],[{...drop,targetID:5},{...sample,sourceID:5}],
    [drop,sample,{...sample,timestamp:2400,x:1}],[drop,sample,{...drop,timestamp:2800,targetInstance:3}],
    [drop,sample,{type:"death",targetID:3,targetInstance:2,timestamp:2510}],
    [drop,sample,call],[placement,magma,call]]) assert.deepEqual(run([...rows,release,hit]),[]);
  const list=run([drop,sample,call,{...sample,timestamp:3000,y:1000},release,hit]);
  assert.equal(list[0].ground?.point?.x,10);
});

test("a later action by the same pet witnesses extended duration without extrapolating",()=>{
  const rows=[placement,magma,{...release,timestamp:21100},{...hit,timestamp:21108}];
  assert.deepEqual(run(rows),[]);
  assert.deepEqual(run([...rows,{...sample,timestamp:23100,sourceInstance:1}]),[]);
  assert.equal(run([...rows,{...sample,timestamp:23100}]).length,1);
});

test("reject unrelated destinations, standalone casts, unmatched damage, misses and ambiguous releases",()=>{
  for (const rows of [[release],[hit],[release,release,hit],[release,{...hit,sourceID:2}],
    [release,{...hit,timestamp:3900}],[release,{...hit,hitType:7}],[release,{...hit,tick:true}],
    [release,{...hit,fake:true}],[release,{...release,abilityGameID:408428}]])
    assert.deepEqual(run([drop,sample,...rows]),[]);
  const events=[drop,sample,release,hit];
  assert.deepEqual(run(events,{...motion,targets:{...motion.targets,10438:[{effect:28,a:41,b:0}]}}),[]);
  assert.deepEqual(run(events,{...motion,targets:{...motion.targets,408428:[{effect:2,a:86,b:16}]}}),[]);
  assert.deepEqual(run(events,motion,{...catalog,spells:{...catalog.spells,408345:{...parent,iconFile:123}}}),[]);
});
