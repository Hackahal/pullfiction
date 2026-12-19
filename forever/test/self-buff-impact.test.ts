import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals, type Trace } from "../src/spell-visuals.ts";
import { expectedSpells } from "../tools/expected-spells.ts";

const source={product:"wowf",buildKey:"a".repeat(32)};
const impact={start:"Impact",end:"One-Shot",target:"Caster",kit:250464,delay:0,maxDelay:0};
const model={assetFormat:"m2",type:0,alpha:1,speed:0,scale:1};
const part={attachment:19,effect:1,flags:0,positioner:0,delay:0,offset:[0,0,0],rotation:[0,0,0],scale:1};
const forms=[1268774,1268815,1268826,1269150];
const spell=(id:number)=>({speed:0,channel:false,visuals:[{id,difficulty:0,conditions:[0]}]});
const db={
  source,
  spells:{...Object.fromEntries(forms.map(id=>[id,spell(173205)])),408501:spell(189928)},
  visuals:{173205:{events:[impact]},189928:{events:[{...impact,kit:277973}]}},
  kits:{
    250464:{effects:[[2,0],[2.25,Math.PI/2],[1.6,19*Math.PI/18]].map(([scale,yaw],i)=>
      ({...part,id:100+i,scale,rotation:[yaw,0,0],authored:{AnimKitID:35601}}))},
    277973:{effects:[21,22].map(attachment=>({...part,id:attachment,effect:2,attachment,flags:4}))},
  },
  effects:{1:{...model,fileDataID:464339},2:{...model,fileDataID:166488}},
  referenceDefinitions:{tables:{
    AnimKit:{rows:{35601:{}}},
    AnimKitSegment:{rows:{1:{ParentAnimKitID:35601,AnimKitConfigID:2,OrderIndex:0,LoopToSegmentIndex:-1,
      SegmentFlags:0,AnimStartTime:0,Speed:.5,AnimID:0}}},
    AnimKitConfig:{rows:{2:{ConfigFlags:256}}},
    AnimKitConfigBoneSet:{rows:{3:{ParentAnimKitConfigID:2,AnimKitBoneSetID:0}}},
  }},
};
const log=(...events:object[])=>({gameVersion:"forever",fight:{id:3,startTime:1000,endTime:31000},
  actors:[{id:1,type:"NPC",gameID:250079},{id:2,type:"Player"}],events});
const event=(type:string,ms:number,abilityGameID=1268774,actor=1)=>
  ({type,timestamp:1000+ms,abilityGameID,sourceID:actor,targetID:actor});
const duration=(file:number)=>file===464339?1933:334;

test("each form's self application plays all three rotated rows on the transforming instance once",()=>{
  const raw=log(...forms.flatMap((id,i)=>{
    const t=1000+i*5000;
    const apply={...event("applybuff",t,id),sourceInstance:3,targetInstance:3};
    return [{...event("cast",t,id),sourceInstance:3,targetID:-1},apply,{...apply},
      {...apply,type:"refreshbuff",timestamp:apply.timestamp+100},
      {...apply,type:"removebuff",timestamp:apply.timestamp+200}];
  }));
  const pull=readPull(raw),traces:Trace[]=[];
  const motion={...source,targets:Object.fromEntries(forms.map(id=>[id,[{effect:6,a:1,b:0}]]))};
  const run=()=>readVisuals(raw,pull,db,duration,{motion,trace:(_,origin)=>traces.push(origin)});
  const before=structuredClone(raw),list=run();
  assert.equal(list.length,forms.length*3);
  for(const [i,id] of forms.entries()){
    const group=list.filter(v=>v.spell===id),start=1000+i*5000;
    assert.deepEqual(group.map(v=>[v.scale,v.rotation?.[0]??0]),[[2,0],[2.25,Math.PI/2],[1.6,19*Math.PI/18]]);
    assert.ok(group.every(v=>v.id===1 && v.instance===3 && v.attachment===19 && v.plantedAt===undefined &&
      v.fileDataID===464339 && v.clock?.speed===.5 && !v.loop && v.start===start && v.end===start+3866));
    assert.deepEqual(traces.slice(i*3,i*3+3),[0,1,2].map(part=>({stage:"Impact",kit:250464,part})));
  }
  assert.deepEqual(run(),list);
  assert.deepEqual(raw,before);
  const expected=expectedSpells(raw,pull,db,undefined,motion);
  assert.equal(expected.length,forms.length*3);
  assert.ok(expected.every(e=>e.stage==="Impact" && e.expected===1));
  const other={...motion,targets:{...motion.targets,1268774:[{effect:6,a:6,b:0}]}};
  assert.ok(!expectedSpells(raw,pull,db,undefined,other).some(e=>e.spell===1268774));
});

test("Maelstrom Ready! plays both hand effects on application, without a cast or a clock",()=>{
  const row=(type:string,at:number)=>event(type,at,408501,2);
  const raw=log(row("refreshbuff",10),row("removebuff",20),row("applybuff",100),
    row("damage",110),row("heal",120),row("refreshbuff",500),row("removebuff",900),
    row("applybuff",29900));
  const pull=readPull(raw),list=readVisuals(raw,pull,db,duration);
  assert.deepEqual(list.map(v=>[v.id,v.attachment,v.start,v.end]),
    [[2,21,100,434],[2,22,100,434],[2,21,29900,30000],[2,22,29900,30000]]);
  const expected=expectedSpells(raw,pull,db,undefined);
  assert.deepEqual(expected.map(v=>[v.stage,v.part,v.at,v.expected]),[["Impact",0,100,2],["Impact",1,100,2]]);
});

test("the one-shot and its persistent aura keep independent lifetimes",()=>{
  const raw=log(event("applybuff",100),event("refreshbuff",200),event("removebuff",300));
  const aura={...impact,start:"Aura Start",end:"Aura End",target:"Target",kit:777};
  const catalog={...db,visuals:{173205:{events:[impact,aura]}},
    kits:{...db.kits,777:{effects:[{...part,id:777,effect:2}]}}};
  const list=readVisuals(raw,readPull(raw),catalog,(file,clip)=>clip ? undefined : duration(file));
  assert.deepEqual(list.filter(v=>v.loop).map(v=>[v.kit,v.start,v.end]),[[777,100,300]]);
  const burst=list.filter(v=>!v.loop);
  assert.equal(burst.length,3);
  assert.ok(burst.every(v=>v.kit===250464 && v.start===100 && v.end===3966));
});

test("a caster kit needs a real self applybuff, never a cast, hit, refresh or other instance",()=>{
  const apply=event("applybuff",200);
  const raw=log(...["begincast","cast","damage","heal","applydebuff","refreshbuff","removebuff"]
    .map((type,i)=>event(type,i*10)),{...apply,sourceInstance:2,targetInstance:3},{...apply,targetID:2},
    {...apply,sourceID:-1},{...apply,tick:true},{...apply,isFake:true},{...apply,fight:4});
  const pull=readPull(raw);
  assert.deepEqual(readVisuals(raw,pull,db,duration),[]);
  assert.deepEqual(expectedSpells(raw,pull,db,undefined),[]);
});

test("mirrored impacts still belong to hits and ambiguous or traveling spells stay out",()=>{
  const apply=event("applybuff",100),hit={...event("damage",150),targetID:2};
  const raw=log(apply,hit),pull=readPull(raw);
  const run=(events:object[],info={},visual={},selectors:object[]=[])=>readVisuals(raw,pull,{
    ...db,spells:{1268774:{...spell(173205),...info}},visuals:{173205:{events,...visual}},
  },duration,{motion:{...source,targets:{1268774:selectors}}});
  for(const target of ["Target","Target (Not Caster)"]){
    const list=run([impact,{...impact,target,kit:277973}]);
    assert.deepEqual(list.map(v=>[v.id,v.kit,v.start]),[[2,277973,150],[2,277973,150]]);
  }
  assert.deepEqual(run([impact],{channel:true}),[]);
  assert.deepEqual(run([impact],{visuals:[...spell(173205).visuals,...spell(189928).visuals]}),[]);
  assert.deepEqual(run([impact],{speed:15}),[]);
  assert.deepEqual(run([impact],{},{hasMissile:true}),[]);
  assert.deepEqual(run([impact],{},{},[{a:1,b:0},{a:6,b:0}]),[]);
  assert.deepEqual(run([impact,{...impact,target:"Area"}]),[]);
  assert.deepEqual(run([{...impact,end:"Aura End"}]),[]);
});

test("a ranged weapon fallback cannot supply a self-buff impact",()=>{
  const items={source,items:{300:{class:2,inventory:26,display:500}},displays:{500:{rangedVisual:189928}}};
  const raw=log({type:"combatantinfo",sourceID:2,timestamp:1000,gear:[...Array(17),{id:300}]},
    event("applybuff",100,900,2));
  const catalog={...db,spells:{900:{attributes:[2],visuals:[],speed:0}}};
  const pull=readPull(raw);
  assert.deepEqual(readVisuals(raw,pull,catalog,duration,{items}),[]);
  assert.deepEqual(expectedSpells(raw,pull,catalog,items),[]);
});
