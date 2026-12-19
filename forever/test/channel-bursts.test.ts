import {strict as assert} from "node:assert";
import test from "node:test";
import {readPull} from "../src/log.ts";
import {readVisuals} from "../src/spell-visuals.ts";

function fixture(parent=1269872, child=1269554, periodMs=1000) {
  const source={product:"wowf",buildKey:"a".repeat(32)};
  const trigger={effect:6,a:1,b:0,periodMs,trigger:child};
  const damage={effect:2,a:22,b:15};
  const motion={...source,targets:{[parent]:[trigger],[child]:[damage]}};
  const part=(id:number,attachment:number,scale=1)=>({id,effect:id,attachment,scale,
    positioner:0,flags:0,delay:0,offset:[0,0,0],rotation:[0,0,0]});
  const effect=(fileDataID:number)=>({fileDataID,assetFormat:"m2",type:0,scale:1,alpha:1,speed:0});
  const caster={start:"Cast",end:"One-Shot",target:"Caster",kit:250836,delay:0,maxDelay:0};
  const info={castMs:0,channel:false,speed:0,durationMs:0,visuals:[{id:2,difficulty:0,conditions:[]}]};
  const catalog={source,spells:{
    [parent]:{channel:true,durationMs:5*periodMs,castMs:1500,visuals:[]},[child]:info},
    visuals:{2:{events:[caster,{...caster,start:"Impact",target:"Target",kit:250904}]}},
    kits:{250836:{effects:[part(1,19),part(2,19,3)]},250904:{effects:[part(3,34)]}},
    effects:{1:effect(3061917),2:effect(3061925),3:effect(3061922)}};
  const cast={type:"cast",timestamp:2000,abilityGameID:parent,sourceID:1,sourceInstance:3,targetID:-1};
  const apply={...cast,type:"applybuff",targetID:1,targetInstance:3};
  const hit=(age:number)=>({...cast,type:"damage",timestamp:2000+age,abilityGameID:child,targetID:2,
    hitType:16,resourceActor:1,x:300,y:400});
  const remove={...apply,type:"removebuff",timestamp:2000+5*periodMs};
  const missing:number[]=[];
  const run=(events:unknown[],full=true)=>{
    const raw={gameVersion:"forever",fight:{id:5,startTime:1000,endTime:20000},
      actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"},{id:3,type:"Player"}],events};
    return readVisuals(raw,readPull(raw),catalog,(file,clip)=>clip ? undefined :
      file===3061925 ? full ? 800 : undefined : 1000,{motion,decision:(_,stage,why,file)=>{
        if (stage==="Cast" && why==="missing clip") missing.push(file!);
      }});
  };
  return {cast,apply,hit,remove,trigger,damage,caster,info,run,missing,child};
}
const bursts=(list:ReturnType<typeof readVisuals>)=>list.filter(v=>v.kit===250836);

test("Haunt plays one caster kit per witnessed success including split and final batches",()=>{
  const {cast,apply,hit,remove,run}=fixture();
  const events=[apply,cast,{...hit(997),hitType:0},hit(1004),{...hit(1010),targetID:3},
    hit(1999),{...hit(3002),hitType:7},hit(4003),remove,hit(5000),hit(6000)];
  const saved=structuredClone(events),list=run(events);
  assert.deepEqual(bursts(list).map(v=>[v.id,v.instance,v.attachment,v.fileDataID,v.scale,v.start,v.end]),
    [[2004,2999],[2999,3999],[5003,6000],[6000,7000]].flatMap(([t,end])=>[[1,3,19,3061917,1,t,end],
      [1,3,19,3061925,3,t,t+800]]));
  assert.deepEqual(list.filter(v=>v.kit===250904).map(v=>[v.id,v.start]),
    [[2,2004],[3,2010],[2,2999],[2,5003],[2,6000],[2,7000]]);
  assert.deepEqual(run(events),list);
  assert.deepEqual(events,saved);
});

test("a second channel uses its own period and reports absent parts to the supplement audit",()=>{
  const {cast,apply,hit,remove,run,missing}=fixture(501,502,2000);
  const list=run([cast,apply,hit(1000),hit(2012),hit(3000),{...remove,timestamp:11998},hit(10005)],false);
  assert.deepEqual(bursts(list).map(v=>[v.spell,v.start,v.fileDataID]),[[502,3012,3061917],[502,11005,3061917]]);
  assert.deepEqual(missing,[3061925,3061925]);
});

test("damage cannot stand in for a channel, an unknown position or a missed tick",()=>{
  const {cast,apply,hit,remove,run}=fixture();
  for (const events of [[apply,hit(1000)],[cast,hit(1000)],[cast,apply,{...hit(1000),resourceActor:2}],
    [{...cast,targetID:2},apply,hit(1000)],[{...cast,timestamp:1920},apply,hit(1000)],
    [cast,{...apply,targetID:2},hit(1000)],[cast,apply,{...hit(1000),sourceInstance:2}],
    [cast,apply,hit(0),hit(500),hit(1060),hit(5051)],[cast,apply,{...hit(1000),tick:true}],
    [cast,apply,{...hit(1000),fake:true}],[cast,apply,{...apply,type:"applydebuff",targetID:3},hit(1000)],
    [cast,apply,...[0,7,8,10,13,14].map(hitType=>({...hit(1000),hitType}))],
    [cast,apply,{...remove,timestamp:2900},hit(1000)]])
    assert.deepEqual(bursts(run(events)),[]);
});

test("interrupts and death stop later bursts, explicit child casts already own release",()=>{
  const {cast,apply,hit,run,child}=fixture();
  const stop={type:"interrupt",targetID:1,targetInstance:3,extraAbilityGameID:cast.abilityGameID,timestamp:3600};
  for (const end of [stop,{...stop,type:"death"},{...stop,type:"despawn"},{...cast,type:"begincast",timestamp:3600}])
    assert.deepEqual(bursts(run([apply,cast,hit(1000),end,hit(2000)])).map(v=>v.start),[2000,2000]);
  assert.equal(bursts(run([cast,apply,{...stop,extraAbilityGameID:8},hit(2000)])).length,2);
  assert.deepEqual(bursts(run([apply,cast,hit(1000),{...cast,timestamp:3006,abilityGameID:child}]))
    .map(v=>v.start),[2006,2006]);
});

test("only self triggers with an instant source-area damage child and caster one-shots qualify",()=>{
  for (const patch of [{trigger:{a:6}},{trigger:{effect:32}},{damage:{effect:6}},{damage:{b:16}},
    {info:{channel:true}},{info:{speed:10}},{info:{castMs:500}},{caster:{target:"Target"}},{caster:{end:"Cast"}}]) {
    const f=fixture();
    for (const [k,v] of Object.entries(patch)) Object.assign(f[k as keyof typeof patch],v);
    assert.deepEqual(bursts(f.run([f.cast,f.apply,f.hit(1000)])),[]);
  }
});
