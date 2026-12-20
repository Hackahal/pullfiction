import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4 } from "three";
import { applyLocal } from "../src/effects.ts";
import { attachmentScale } from "../src/effect-scale.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const cast={start:"Cast",end:"One-Shot",target:"Caster",kit:31,delay:0,maxDelay:0};
const windup={...cast,start:"Precast Start",end:"Precast End"};
const event=(type:string,timestamp:number,targetID=-1,sourceInstance=3)=>
  ({type,timestamp,sourceID:1,sourceInstance,targetID,abilityGameID:10});

function catalog(stage=windup) {
  const part={id:100,attachment:-1,positioner:113,flags:0,effect:41,scale:1.25,delay:0,
    offset:[0,0,0],rotation:[0,0,0]};
  const entry={CurveID:0,ParamA:0,ParamB:0,DstType:-1,SrcType:-1};
  const tables={
    Positioner:{rows:{113:{FirstStateID:67,Flags:0}}},
    PositionerState:{rows:{67:{Flags:256,NextStateID:0,TransformMatrixID:0,PosEntryID:76,RotEntryID:77,ScaleEntryID:78}}},
    PositionerStateEntry:{rows:{
      76:{...entry,EntryType:0,Style:0,SrcType:0,SrcValType:1,SrcVal:19},
      77:{...entry,EntryType:1,Style:4},
      78:{...entry,EntryType:2,Style:1},
    }},
  };
  return {
    source:{product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},
    referenceDefinitions:{tables},
    spells:{10:{visuals:[{id:21,difficulty:0,conditions:[]}],castMs:3500}},
    visuals:{21:{events:[stage]}},kits:{31:{effects:[part]}},
    effects:{41:{type:0,assetFormat:"m2",fileDataID:166734,speed:0,scale:1,alpha:1}},
  };
}

function play(spells:ReturnType<typeof catalog>,...events:unknown[]) {
  const raw={gameVersion:"forever",fight:{id:7,startTime:0,endTime:6000},
    actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"}],events};
  return readVisuals(raw,readPull(raw),spells,(_,clip)=>clip===159?811:clip===0?5500:undefined);
}

test("a caster base follows the casting instance until release, then plays its own decay",()=>{
  const list=play(catalog(),event("begincast",200),event("cast",3708,2));
  assert.deepEqual(list.map(v=>[v.id,v.instance,v.attachment,v.start,v.end,v.loop,v.animation]),[
    [1,3,19,200,3708,true,undefined],[1,3,19,3708,4519,false,159],
  ]);
  assert.equal(list[0].positioned,true);
  assert.equal(list[0].plantedAt,undefined);
  assert.equal(attachmentScale(list[0],[2,0,0],2)*4,1.25);
});

test("below-floor caster bases keep their facing and offsets in live and historical space",()=>{
  const [base]=play(catalog(),event("begincast",200));
  const live=new Matrix4().makeRotationZ(Math.PI/2).setPosition(1,2,-0.01389);
  const world=new Matrix4().makeScale(2,2,2).setPosition(3,4,-10).multiply(live);
  const shifted={...base,offset:[2,0,7] as [number,number,number]};
  applyLocal(shifted,live,2);
  applyLocal(shifted,world,1,-10);
  assert.deepEqual(live.elements.slice(12,15),[1,3,3.5]);
  assert.deepEqual(world.elements.slice(12,15),[5,10,-3]);
  live.makeTranslation(0,0,.2);
  applyLocal(base,live);
  assert.equal(live.elements[14],.2);
  live.makeTranslation(0,0,-.2);
  applyLocal({...base,clampToFeet:undefined},live);
  assert.equal(live.elements[14],-.2);
});

test("targetless cast bursts keep world offsets, separate casters and pull clipping",()=>{
  const spells=catalog(cast);
  const part=spells.kits[31].effects[0];
  part.offset=[0,0,7];
  part.scale=1;
  const list=play(spells,event("cast",5400),event("cast",5400,-1,4),{...event("cast",5600),fake:true});
  assert.deepEqual(list.map(v=>[v.instance,v.attachment,v.offset,v.scaleRange,v.start,v.end,v.loop]),[
    [3,19,[0,0,7],[1,1],5400,6000,false],[4,19,[0,0,7],[1,1],5400,6000,false],
  ]);
});

test("existing target auras still use the recipient socket without the caster floor rule",()=>{
  const spells=catalog({...cast,start:"Aura Start",end:"Aura End",target:"Target"});
  const [aura]=play(spells,event("applydebuff",100,2),event("removedebuff",700,2));
  assert.deepEqual([aura.id,aura.attachment,aura.start,aura.end,aura.clampToFeet],[2,19,100,700,undefined]);
});

test("the caster gate rejects target and area interpretations and other timing pairs",()=>{
  for(const stage of [{...windup,target:"Target"},{...windup,end:"One-Shot"},{...cast,target:"Area"},
    {...cast,target:"Target"},{...cast,start:"Impact",target:"Target (Not Caster)"},
    {...cast,start:"Aura End",target:"Target"}]){
    assert.deepEqual(play(catalog(stage),event("begincast",100,2),event("cast",200,2),
      event("damage",350,2),event("removedebuff",450,2)),[],JSON.stringify(stage));
  }
});

test("caster placement requires this build's static base socket and default rotation and scale",()=>{
  const changes:((s:ReturnType<typeof catalog>)=>void)[]=[
    s=>s.source.buildKey="a".repeat(32),
    s=>{
      const {rows}=s.referenceDefinitions.tables.Positioner;
      Object.assign(rows,{4253:rows[113]});
      s.kits[31].effects[0].positioner=4253;
    },
    s=>s.kits[31].effects[0].attachment=19,
    s=>s.referenceDefinitions.tables.PositionerState.rows[67].NextStateID=8,
    s=>s.referenceDefinitions.tables.PositionerStateEntry.rows[76].SrcVal=34,
    s=>s.referenceDefinitions.tables.PositionerStateEntry.rows[76].DstType=0,
    s=>s.referenceDefinitions.tables.PositionerStateEntry.rows[77].CurveID=1,
    s=>s.referenceDefinitions.tables.PositionerStateEntry.rows[77].SrcType=0,
    s=>s.referenceDefinitions.tables.PositionerStateEntry.rows[78].SrcType=0,
  ];
  for(const modify of changes){
    const spells=catalog(cast);
    modify(spells);
    assert.deepEqual(play(spells,event("cast",300)),[],String(modify));
  }
});
