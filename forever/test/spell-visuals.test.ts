import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { groundAudit } from "../tools/ground-audit.ts";
import { expectedSpells } from "../tools/expected-spells.ts";
import { attachmentScale, effectRange } from "../src/effect-scale.ts";
import type { Beam } from "../src/beam-events.ts";

const ref = { id: 21, difficulty: 0, conditions: [0, 0, 0, 0] };
const cast = { start: "Cast", end: "One-Shot", target: "Caster", kit: 31, delay: 0, maxDelay: 0 };
const aura = { ...cast, start: "Aura Start", end: "Aura End", target: "Target", kit: 32 };
const part = { attachment: 19, effect: 41, scale: 6, flags: 4, delay: 0, positioner: 0,
  offset: [0, 0, 0], rotation: [0, 0, 0], animation: { start: null, loop: null, end: null } };
const model = { type: 0, assetFormat: "m2", fileDataID: 166427, speed: 0, scale: 1, alpha: 1 };
const spells = {
  source: { product: "wowf", buildKey: "a".repeat(32) },
  spells: { 10: { visuals: [ref], durationMs: 1000 } },
  visuals: { 21: { events: [cast, aura] } },
  kits: {
    31: { effects: [part] },
    32: { effects: [{ ...part, attachment: 20, effect: 42, flags: 0, scale: 1 }] },
  },
  effects: { 41: model, 42: { ...model, fileDataID: 611771 } },
};
const event = (type: string, t: number, targetID = 2) =>
  ({ timestamp: 1000 + t, type, abilityGameID: 10, sourceID: 1, sourceInstance: 3, targetID });
const log = (...events: unknown[]) => ({
  gameVersion: "forever", fight: { id: 7, startTime: 1000, endTime: 6000 },
  actors: [{ id: 1, type: "NPC", gameID: 50 }, { id: 2, type: "Player" }, { id: 3, type: "Player" }],
  events,
});

test("Upheaval plays on primary hits, never on a miss, periodic tick or splash bystander",()=>{
  const hit={...event("damage",150),abilityGameID:1302989};
  const raw={...log(hit,{...hit,hitType:7},{...hit,tick:true},{...hit,abilityGameID:1305105,targetID:3}),
    fight:{...log().fight,gameZone:{id:3052}}};
  const catalog={...spells,spells:{1302989:{visuals:[ref]},1305105:{visuals:[ref]}},
    visuals:{21:{events:[{...cast,target:"Target"}]}}};
  const list=readVisuals(raw,readPull(raw),catalog,()=>500);
  assert.deepEqual(list.map(v=>[v.id,v.spell,v.start]),[[2,1302989,150]]);
});

test("Crystal Breaker holds past release and lands once on each confirmed frontal victim",()=>{
  const entry={...cast,start:"Precast Start",end:"Precast End",authored:{EndMaxOffsetMs:1000,EndMinOffsetMs:1000}};
  const catalog={...spells,spells:{1322304:{visuals:[ref],castMs:1000}},kits:{
    ...spells.kits,31:{effects:[{...part,delay:.5}]}},
    visuals:{21:{events:[entry,{...cast,kit:32,target:"Target"}]}}};
  const hit=(type:string,ms:number,target=-1)=>({...event(type,ms,target),abilityGameID:1322304});
  const raw=log(hit("begincast",200),hit("damage",1202,2),hit("cast",1202),hit("damage",1202,2),
    hit("damage",1202,3),hit("damage",1203,3),hit("begincast",4000),hit("cast",4900),
    {...hit("damage",4900,2),hitType:8});
  const list=readVisuals(raw,readPull(raw),catalog,(_,clip)=>clip?undefined:600);
  assert.deepEqual(list.map(v=>[v.id,v.kit,v.start,v.end]),[
    [1,31,700,2202],[2,32,1202,1802],[3,32,1202,1802],[1,31,4500,5000]]);
});

test("caster one-shots use clip time, no position requirement, one duration lookup per file", () => {
  const raw = log(event("cast", 4750, -1), event("begincast", 2), event("cast", 35, -1),
    { ...event("cast", 500), fight: 6 }, event("damage", 550));
  let calls = 0;
  const list = readVisuals(raw, readPull(raw), spells, file => {
    assert.equal(file, 166427);
    calls++;
    return 900;
  });
  assert.equal(calls, 1);
  assert.deepEqual(list[0], { id: 1, instance: 3, start: 35, end: 935,
    spell: 10, kit: 31, fileDataID: 166427, attachment: 19, scale: 6, loop: false });
  assert.deepEqual(list[1], { ...list[0], start: 4750, end: 5000 });
  assert.deepEqual(readVisuals(raw, readPull(raw), spells), []);
});

test("a full-body attachment AnimKit drives the entire observed interval without an inferred Hold or Decay",()=>{
  const raw=log(event("applydebuff",200),event("refreshdebuff",800),event("removedebuff",4400));
  const pull=readPull(raw);
  const run=(change={},boneSet=0,alpha=.25)=>readVisuals(raw,pull,{...spells,
    effects:{41:{...model,alpha}},
    kits:{32:{effects:[{...part,authored:{AnimKitID:77}}]}},
    referenceDefinitions:{tables:{
      AnimKit:{rows:{77:{ID:77}}},
      AnimKitSegment:{rows:{10:{ParentAnimKitID:77,AnimKitConfigID:23,OrderIndex:0,LoopToSegmentIndex:-1,
        SegmentFlags:0,AnimStartTime:250,Speed:-.01,AnimID:0,...change}}},
      AnimKitConfig:{rows:{23:{ConfigFlags:256}}},
      AnimKitConfigBoneSet:{rows:{8:{ParentAnimKitConfigID:23,AnimKitBoneSetID:boneSet}}},
    }}
  },()=>1500);
  const list=run();
  assert.equal(list.length,1);
  assert.deepEqual(list[0].clock,{kit:77,startMs:250,speed:-.01,clip:0,flags:0});
  assert.equal(list[0].alpha,.25);
  assert.deepEqual([list[0].start,list[0].end],[200,4400]);
  assert.equal(run({AnimID:127})[0].animation,127);
  assert.deepEqual(run({StartCondition:2}),[]);
  assert.deepEqual(run({AnimStartTime:1501}),[]);
  assert.deepEqual(run({Speed:NaN}),[]);
  assert.deepEqual(run({},2),[]);
  assert.deepEqual(run({},0,1.1),[]);
});

test("aura intervals follow source instances, recorded removals and refreshes", () => {
  const raw = log(event("applydebuff", 200), event("refreshdebuff", 900), event("removedebuff", 2400),
    { ...event("applydebuff", 100), sourceInstance: 4, targetID: 3 },
    { ...event("removedebuff", 300), sourceInstance: 4 }, event("applybuff", 3000));
  const list = readVisuals(raw, readPull(raw), spells);
  assert.deepEqual(list.map(v => [v.id, v.start, v.end]), [[3, 100, 1100], [2, 200, 2400], [2, 3000, 4000]]);
  assert.deepEqual(list[1], { id: 2, instance: 1, start: 200, end: 2400,
    spell: 10, kit: 32, fileDataID: 611771, attachment: 20, scale: 1, loop: true });
});

test("attachment delays use seconds after each cast or impact and preserve the full clip",()=>{
  const raw=log(event("cast",100),event("damage",150),event("cast",4500));
  const catalog={...spells,visuals:{21:{events:[
    {...cast,delay:50,maxDelay:50},{...cast,start:"Impact",target:"Target (Not Caster)",kit:32},
  ]}},kits:{31:{effects:[{...part,delay:1}]},32:{effects:[{...part,delay:.25}]}}};
  const list=readVisuals(raw,readPull(raw),catalog,()=>500);
  assert.deepEqual(list.map(v=>[v.id,v.start,v.end]),[[2,400,900],[1,1150,1650]]);
  const auraOnly={...spells,kits:{32:{effects:[{...part,delay:1}]}}};
  const brief=log(event("applydebuff",100),event("removedebuff",300));
  assert.deepEqual(readVisuals(brief,readPull(brief),auraOnly),[]);
});

test("Benilla self aura kits combine target and caster only on witnessed self casts", () => {
  const raw = log(event("applydebuff", 20), event("applydebuff", 20, 3),
    event("removedebuff", 200), event("removedebuff", 300, 3));
  const catalog = { ...spells, visuals: { 21: { events: [aura, { ...aura, target: "Caster" }] } } };
  const list = readVisuals(raw, readPull(raw), catalog);
  assert.deepEqual(list.map(v => [v.id, v.end]), [[2, 200], [3, 300]]);
  const self = log({ ...event("applybuff", 20, 2), sourceID: 2 });
  assert.equal(readVisuals(self,readPull(self),catalog).length, 1);
  const other = { ...catalog, visuals:{21:{events:[{...aura, target:"Caster"}]}} };
  assert.equal(readVisuals(self,readPull(self),other).length, 1);
  assert.deepEqual(readVisuals(raw,readPull(raw),other), []);
});

test("unsupported, missing and ambiguous references never become guessed effects", () => {
  const raw = log({ ...event("cast", 10), sourceID: 3 });
  const pull = readPull(raw);
  const run = (changes: object) => readVisuals(raw, pull, { ...spells, ...changes }, () => 900);
  assert.equal(run({})[0].id, 3);
  assert.throws(() => run({ source: { ...spells.source, product: "wow_classic_era" } }), /Forever/);
  for (const visuals of [[ref, ref], [{ ...ref, conditions: [1] }], [{ ...ref, difficulty: 1 }]])
    assert.deepEqual(run({ spells: { 10: { visuals } } }), []);
  for (const change of [{ attachment: -2 }, { positioner: 12 }, { delay:-1 }, {delay:NaN}, { rotation: [0, NaN, 0] }, { offset: [0, 0, Infinity] },
    { animation: { start: -1 } }, { effect: 99 }, { scale: NaN }])
    assert.deepEqual(run({ kits: { 31: { effects: [{ ...part, ...change }] } } }), []);
  for (const change of [{ type: 3 }, { assetFormat: "blp" }, { speed: 12 }, { fileDataID: 0 }])
    assert.deepEqual(run({ effects: { 41: { ...model, ...change } } }), []);
});

test("authored placement survives scheduling and only verified caster areas are planted", () => {
  const raw=log(event("cast",10),event("cast",610));
  const effect={...part,offset:[1,2,-1],rotation:[0,2,0]};
  const area={...cast,start:"Area Trigger Start",end:"Area Trigger End",target:"Area"};
  const catalog={...spells,kits:{31:{effects:[effect]}},visuals:{21:{events:[area]}}};
  const run=(a:number)=>readVisuals(raw,readPull(raw),catalog,(_,clip)=>clip ? undefined : 500,
    {motion:{...spells.source,targets:{10:[{a}]}}});
  assert.deepEqual(run(87),[]);
  const list=run(18);
  assert.deepEqual(list.map(v=>[v.id,v.attachment,v.plantedAt,v.end]),[[1,-1,10,1010],[1,-1,610,1610]]);
  assert.deepEqual(list[0].offset,effect.offset);
  assert.deepEqual(list[0].rotation,effect.rotation);
});

test("ground audit catches a dropped second cast, missing layers and an early stop",()=>{
  const raw=log(event("cast",10,-1),event("cast",500,-1)),pull=readPull(raw);
  const area={...cast,start:"Area Trigger Start",end:"Area Trigger End",target:"Area"};
  const db={...spells,kits:{31:{effects:[part,{...part,delay:.1}]}},visuals:{21:{events:[area]}}};
  const motion={...spells.source,targets:{10:[{a:62,b:0}]}};
  const list=readVisuals(raw,pull,db,()=>undefined,{motion});
  const audit=(v:typeof list)=>groundAudit(raw,pull,db,motion,v);
  assert.deepEqual(list.map(v=>[v.plantedAt,v.start,v.end]),[[10,10,1010],[10,110,1010],[500,500,1500],[500,600,1500]]);
  assert.deepEqual(audit(list),{checked:4,issues:[]});
  assert.equal(audit(list.slice(0,2)).issues.length,2);
  assert.equal(audit(list.filter(v=>v.ground?.part!==1)).issues.length,2);
  assert.match(audit([{...list[0],end:999},...list.slice(1)]).issues[0].reason,/lifetime/);
});

test("a logged periodic area burst uses its unique aura carrier, once across all splash rows",()=>{
  const db={...spells,spells:{...spells.spells,11:{visuals:[],durationMs:4500}},
    visuals:{21:{events:[{...cast,start:"Travel End",target:"Area"}]}}};
  const motion={...spells.source,targets:{10:[{a:63,b:16}],11:[{effect:6,trigger:10,periodMs:1000}]}};
  const parent=(type:string,t:number,target=2)=>({...event(type,t,target),abilityGameID:11});
  const run=(...parents:unknown[])=>{
    const raw=log(...parents,event("damage",1100,3),event("damage",1107,2),event("damage",3100,3));
    const pull=readPull(raw),vs=readVisuals(raw,pull,db,()=>800,{motion});
    return {vs,audit:groundAudit(raw,pull,db,motion,vs),expected:expectedSpells(raw,pull,db,undefined)};
  };
  const start=parent("applydebuff",100);
  const {vs,audit,expected}=run(start);
  assert.deepEqual(vs.map(v=>[v.id,v.plantedAt]),[[2,1100],[2,3100]]);
  assert.deepEqual(audit,{checked:2,issues:[]});
  assert.equal(expected.find(e=>e.spell===10)?.expected,2);
  assert.equal(run().audit.issues.length,2);
  assert.equal(run(start,parent("applydebuff",100,3)).vs.length,0);
  assert.equal(run(start,parent("removedebuff",1200)).vs.length,1);
  assert.equal(run(parent("applydebuff",300)).vs.length,0);
});

test("one shot areas require explicit targets and ignore splash victim coordinates",()=>{
  const raw=log(event("cast",100),event("damage",100,3),event("damage",100,2));
  const db={...spells,visuals:{21:{events:[{...cast,start:"Impact",target:"Area"}]}}};
  const run=(a:number,b=0)=>readVisuals(raw,readPull(raw),db,()=>800,
    {motion:{...spells.source,targets:{10:[{a,b}]}}});
  assert.deepEqual(run(63).map(v=>[v.id,v.start,v.end]),[[2,100,900]]);
  assert.deepEqual(run(18,87).map(v=>v.id),[1]);
  assert.deepEqual(run(87,138),[]);
  assert.deepEqual(run(63,62),[]);
});

test("precast holds until release or matching interrupt, channel respects observed removal", () => {
  const precast={...cast,start:"Precast Start",end:"Precast End"};
  const channel={...cast,start:"Channel Start",end:"Channel End",target:"Target",kit:32};
  const catalog={...spells, spells:{10:{visuals:[ref],castMs:1000,channel:true,durationMs:3000}},
    visuals:{21:{events:[precast,channel]}}};
  const raw=log(event("begincast",200),event("cast",970),event("removedebuff",2400),
    event("begincast",3000),{type:"interrupt",timestamp:4300,targetID:1,targetInstance:3,extraAbilityGameID:10});
  const list=readVisuals(raw,readPull(raw),catalog);
  assert.deepEqual(list.map(v=>[v.id,v.kit,v.start,v.end]),[[1,31,200,970],[1,32,970,2400],[1,31,3000,3300]]);
});

test("sustained visual uses its named birth, hold and decay clips, and the already combined scale", () => {
  const catalog={...spells, kits:{32:{effects:[{...part,animation:{start:10,loop:158,end:159}}]}},
    effects:{41:{...model,scale:2}},visuals:{21:{events:[aura]}}};
  const raw=log(event("applybuff",80),event("removebuff",2300));
  const list=readVisuals(raw,readPull(raw),catalog,(_,id)=>id===10?700:id===158?800:id===159?300:undefined);
  assert.deepEqual(list.map(v=>[v.animation,v.start,v.end,v.scale]),[[10,80,780,6],[158,780,2300,6],[159,2300,2600,6]]);
});

test("projectiles require measured endpoints, direct hits play one target impact and skip ticks", () => {
  const hit={...cast,start:"Impact",target:"Target",kit:32};
  const missiles=[{id:98,attachment:38,destination:34,motion:0,positioner:0,effect:41}];
  const catalog={...spells,spells:{10:{visuals:[ref],speed:20}},
    visuals:{21:{hasMissile:true,missiles,events:[hit,{...hit,target:"Caster",kit:31}]}}};
  const raw=log(event("cast",100),{...event("damage",110),tick:true},event("damage",900),
    event("cast",1200,3),{...event("damage",1400,3),sourceInstance:4,hitType:0});
  const list=readVisuals(raw,readPull(raw),catalog,()=>300);
  assert.deepEqual(list.map(v=>[v.id,v.start,v.end,v.attachment]),[[1,100,900,38],[2,900,1200,20]]);
  assert.deepEqual(list[0].missile,{id:2,instance:1,speed:20,attachment:34});
  assert.equal(list[0].animation,144);
  const stand=readVisuals(raw,readPull(raw),catalog,(_,clip)=>clip ? undefined : 300);
  assert.equal(stand[0].animation,undefined);
});

test("ranged weapon visual fills a missing projectile stage but never replaces the cast kit", () => {
  const src={product:"wowf",buildKey:spells.source.buildKey};
  const items={source:src,items:{300:{class:2,inventory:26,display:500}},displays:{500:{rangedVisual:91}}};
  const missiles=[{id:118,attachment:-1,destination:34,motion:0,positioner:0,effect:41}];
  const catalog={...spells,spells:{10:{visuals:[ref],attributes:[2],speed:30}},
    visuals:{21:{events:[cast]},91:{events:[{...cast,kit:32}],missiles,hasMissile:true}}};
  const raw=log({type:"combatantinfo",sourceID:3,timestamp:1000,gear:[...Array(17),{id:300}]},
    {...event("cast",100),sourceID:3},{...event("damage",400),sourceID:3});
  const list=readVisuals(raw,readPull(raw),catalog,()=>700,{items});
  assert.deepEqual(list.map(v=>[v.kit,v.start,v.end]),[[31,100,800],[118,100,400]]);
});

test("area events cannot use source resource positions as destinations, and report a reason", () => {
  const raw=log({...event("cast",300),resourceActor:1,x:50,y:70});
  const catalog={...spells,visuals:{21:{events:[{...cast,target:"Area"},{...cast,delay:250,maxDelay:250}]}}};
  const reasons:string[]=[];
  const list=readVisuals(raw,readPull(raw),catalog,()=>200,{decision:(_id,_stage,why)=>reasons.push(why)});
  assert.deepEqual(list.map(v=>[v.start,v.end]),[[550,750]]);
  assert.deepEqual(reasons,["no world destination","scheduled"]);
});

test("a shared impact is restarted across spells and attackers only on the same unit instance and kit attachment row", () => {
  const hit = { ...cast, start: "Impact", target: "Target" };
  const catalog = { ...spells, spells: { ...spells.spells, 11: { visuals: [ref] } },
    visuals: { 21: { events: [hit] } },
    kits: { 31: { effects: [{ ...part, id: 700 }, { ...part, id: 701 }] } } };
  const attack = { ...event("damage", 100, 1), sourceID: 2, targetInstance: 3 };
  const second = { ...attack, abilityGameID: 11, sourceID: 3, timestamp: 1400 };
  const raw = log(second, attack, { ...attack, targetInstance: 4 }, second);
  const list = readVisuals(raw, readPull(raw), catalog, () => 900);
  assert.deepEqual(list.map(v => [v.instance, v.spell, v.start, v.end]), [
    [3,10,100,400], [3,10,100,400], [4,10,100,1000], [4,10,100,1000],
    [3,11,400,1300], [3,11,400,1300],
  ]);
});

test("slot replacement suppresses decay, allows reapplication and never cancels a natural decay", () => {
  const catalog = { ...spells, spells: { ...spells.spells, 11: { visuals: [ref] } },
    kits: { 32: { effects: [{ ...part, id: 700 }] } }, visuals: { 21: { events: [aura] } } };
  const raw = log(event("applybuff",100), { ...event("applybuff",320), abilityGameID:11 },
    { ...event("applybuff",470), sourceID:3 }, event("applybuff",1500));
  const list = readVisuals(raw, readPull(raw), catalog, (_,a) => a===159 ? 200 : undefined);
  assert.deepEqual(list.map(v => [v.spell, v.start, v.end, v.animation]), [
    [10,100,320,undefined], [11,320,470,undefined], [10,470,1470,undefined],
    [10,1470,1670,159], [10,1500,2500,undefined], [10,2500,2700,159],
  ]);
});

test("impact scale and instance limits follow the kit's first flag word", () => {
  const raw = log(event("damage",100), { ...event("damage",300), sourceID:3 });
  const run = (flags:number) => readVisuals(raw, readPull(raw), { ...spells,
    kits:{31:{authored:{Flags:[flags,0]},effects:[{...part,id:100,scale:1}]}},
    visuals:{21:{events:[{...cast,start:"Impact",target:"Target"}]}} }, () => 600);
  const normal=run(0);
  assert.deepEqual(normal.map(v=>v.end),[300,900]);
  // Live host local space and already-composed world matrices agree.
  assert.equal(attachmentScale(normal[0],[1,0,0],2.5),0.6);
  assert.equal(attachmentScale(normal[0],[0,-2.5,0]),0.6);
  assert.equal(attachmentScale(normal[0],[0,0,1.2]),1);
  assert.equal(attachmentScale(run(0x8000000)[0],[0,0,2.5]),1);
  assert.equal(attachmentScale(run(0x20000)[0],[0,0,2.5]),0.4);
  assert.deepEqual(run(0x200000).map(v=>v.end),[700,900]);
});

test("ground models retain kit scale across both bounds even in older serialized scenes",()=>{
  const scaleRange:[number,number]=[.5,1.5];
  for (const scale of [Math.fround(.07),.2,1.4,2,3])
    assert.equal(attachmentScale({ground:{},scale,scaleRange},[1,0,0]),scale);
  assert.equal(attachmentScale({scale:1,scaleRange},[4,0,0]),.375);
});

test("effect-specific bounds apply to auras and can be stricter than the impact limit", () => {
  const fixed={MinAllowedScale:0x3f800000, MaxAllowedScale:0x3f800000};
  assert.deepEqual(effectRange(0,true,1,fixed),[1,1]);
  assert.deepEqual(effectRange(0x8000000,true,1,fixed),[1,1]);
  const raw=log(event("applydebuff",80));
  const [v]=readVisuals(raw,readPull(raw),{...spells,effects:{42:{...model,
    authored:{MinAllowedScale:0x3f000000,MaxAllowedScale:0x3fc00000}}}});
  assert.deepEqual(v.scaleRange,[0.5,1.5]);
  assert.equal(attachmentScale(v,[0.25,0,0]),2);
  assert.equal(attachmentScale(v,[0,0,0]),1);
  assert.equal(attachmentScale(v,[2.5,0,0]),0.6);
  assert.equal(effectRange(0,false,1),undefined);
  assert.equal(effectRange(0,false,1,{MaxAllowedScale:0x7f800000}),undefined);
});

test("one-shot bolts have their own lifetime independent of caster interrupts",()=>{
  const raw=log(event("cast",50),{type:"interrupt",timestamp:1200,targetID:1,targetInstance:3,extraAbilityGameID:10});
  const catalog={...spells,visuals:{21:{events:[cast]}},
    kits:{31:{proceduralEffects:[{type:12,values:[4,1,0,0]}]}},
    chainEffects:{4:{rendererCompatible:true,textureFileDataIDs:[186202,0,0],
      boltLifeMs:1000,halfWidth:0.25,avgSegLen:2.78,noiseScale:0.01,scrollPeriod:-0.5}}};
  const beams:Beam[]=[];
  readVisuals(raw,readPull(raw),catalog,undefined,{beams});
  assert.deepEqual(beams.map(b=>[b.start,b.end,b.lifeMs]),[[50,1050,1000]]);
});

test("channels follow each caster and target through removal, interruption, death and recasts", () => {
  const raw=log(event("cast",50),{...event("cast",80),sourceID:3},event("removedebuff",320),
    {type:"interrupt",timestamp:1380,targetID:3,extraAbilityGameID:99},
    {type:"interrupt",timestamp:1430,targetID:3,extraAbilityGameID:10},
    event("cast",500),event("cast",680,3),event("removedebuff",700),
    {type:"death",targetID:3,timestamp:2040},event("cast",1300));
  const run=(params:number[],compatible=true)=>{
    const beams:Beam[]=[];
    const catalog={...spells, spells:{10:{visuals:[ref],channel:true,durationMs:3000}},
      visuals:{21:{events:[{...cast,start:"Channel Start",end:"Channel End",target:"Target"}]}},
      kits:{31:{proceduralEffects:[{type:0,values:params}]}},
      chainEffects:{4:{rendererCompatible:compatible,textureFileDataIDs:[186202,0,0],
        halfWidth:0.25,avgSegLen:2.78,noiseScale:0.01,scrollPeriod:-0.5}}};
    assert.deepEqual(readVisuals(raw,readPull(raw),catalog,undefined,{beams}),[]);
    return beams;
  };
  const beams=run([4,1,1,0]);
  assert.deepEqual(beams.map(b=>[b.from,b.to,b.start,b.end]), [
    ["1:3","2:1",50,320], ["3:1","2:1",80,430], ["1:3","2:1",500,680],
    ["1:3","3:1",680,1040], ["1:3","2:1",1300,4300],
  ]);
  assert.equal(beams[0].texture,"read:id:186202");
  assert.equal(beams[0].attachment,34);
  for (const bad of [[4,1,0,0],[4,0,1,0],[4,1.5,1,0],[4,1,1],[9,1,1,0]]) assert.deepEqual(run(bad),[]);
  assert.deepEqual(run([4,1,1,0],false),[]);
});
