import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { expectedSpells } from "../tools/expected-spells.ts";

const event=(type:string,ms:number,spell=10)=>({timestamp:ms+1000,sourceID:1,targetID:2,type,abilityGameID:spell});
const ref=(id:number)=>({id,difficulty:0,conditions:[0]});
const stage=(start:string,target="Caster",kit=31)=>({start,target,kit});
const catalog={
  spells:{10:{visuals:[ref(21)],speed:12,channel:true},11:{visuals:[ref(0)]},
    12:{visuals:[ref(900)]},13:{visuals:[]},14:{visuals:[ref(22)]}},
  visuals:{
    21:{events:[stage("Cast"),stage("Precast Start"),stage("Aura Start","Target",32),
      stage("Impact","Target"),stage("Impact","Caster"),stage("Area Trigger Start","Area",33),
      stage("Channel Start","Caster",32),stage("Channel Start","Target",34)],
      hasMissile:true,missiles:[{id:220,effect:42}]},
    22:{events:[stage("Unknown Phase"),stage("Cast","Caster",99),stage("Cast","Caster",35)]},
  },
  kits:{
    31:{effects:[{effect:41},{effect:41}]},32:{effects:[{effect:42}]},
    33:{unsupported:[{type:"SoundKitID",id:77}]},
    34:{effects:[{effect:42}],proceduralEffects:[{type:0,values:[20,0,1,0]},{id:4,type:0,values:[22,1,1,0]}],
      unsupported:[{type:"SpellProceduralEffectID",id:4}]},
    35:{effects:[{effect:53}],unsupported:[{type:"CameraEffectID",id:78}]},
  },
  effects:{41:{fileDataID:401},42:{fileDataID:402}},
};
function audit(...events:unknown[]) {
  const raw={fight:{id:5,startTime:1000,endTime:6000},gameVersion:"forever",events,
    actors:[{id:1,type:"Player"},{id:2,type:"NPC"}]};
  return expectedSpells(raw,readPull(raw),catalog,undefined);
}

test("client recipes retain repeated file siblings, area events, missiles and independent procedures",()=>{
  const rows=audit(event("cast",600),event("begincast",20),event("cast",300),event("damage",350),
    event("applydebuff",350),event("refreshdebuff",390),event("removedebuff",450));
  assert.deepEqual(rows.filter(e=>e.stage==="Cast"),[0,1].map(part=>({
    spell:10,kit:31,stage:"Cast",kind:"model",part,expected:2,at:300,file:401,
  })));
  assert.equal(rows.filter(e=>e.stage==="Impact").length,2);
  assert.equal(rows.find(e=>e.stage==="Impact")?.expected,1);
  assert.equal(rows.find(e=>e.stage==="Aura Start")?.expected,1);
  assert.deepEqual(rows.filter(e=>e.kind==="missile"),[
    {spell:10,kit:220,stage:"Missile",kind:"missile",part:0,expected:2,at:300,file:402},
  ]);
  assert.deepEqual(rows.filter(e=>e.kind==="procedure"),[
    {spell:10,kit:34,stage:"Channel Start",kind:"procedure",part:1,expected:2,at:300},
  ]);
  assert.equal(rows.find(e=>e.stage==="Area Trigger Start")?.kind,"event");
  assert.equal(rows.some(e=>e.issue),false);
});

test("ticks, fake entries, foreign fights, summons and ordinary melee impose no demands",()=>{
  assert.deepEqual(audit({...event("cast",1),fake:true},{...event("damage",5),isFake:true},
    {...event("damage",90),tick:true},event("summon",100),event("damage",110,1),
    event("cast",120,6603),{...event("cast",100),fight:8},event("cast",5200)),[]);
  const miss=audit(event("cast",10),{...event("damage",50),hitType:8});
  assert.ok(miss.some(e=>e.kind==="missile"));
  assert.ok(!miss.some(e=>e.stage==="Impact"));
  const arrival=audit(event("cast",10),event("applydebuff",100));
  assert.equal(arrival.find(e=>e.stage==="Impact")?.at,100);
});

test("absent visuals remain distinct from missing tables, unknown stages and incomplete recipes",()=>{
  const rows=audit(...[11,12,13,14,15].map(spell=>event("cast",30,spell)));
  assert.deepEqual(rows.filter(e=>e.issue==="no visual").map(e=>e.spell),[11,13]);
  assert.equal(rows.find(e=>e.spell===12)?.issue,"missing visual");
  assert.equal(rows.find(e=>e.spell===15)?.issue,"missing spell");
  assert.deepEqual(new Set(rows.filter(e=>e.spell===14).map(e=>e.issue)),
    new Set(["unknown stage","missing kit","missing effect","unsupported CameraEffectID"]));
});
