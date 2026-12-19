import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4, Vector3 } from "three";
import { applyLocal } from "../src/effects.ts";
import { attachmentScale } from "../src/effect-scale.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
const target={effect:2,a:6,b:0,chain:0,trigger:0};
const motion={...source,targets:{11:[target,{...target,effect:3}],12:[{...target,a:138,b:16}],13:[target]}};
const track=(EntryType:number,Style:number)=>({EntryType,Style,CurveID:0,ParamA:0,ParamB:0,
  SrcType:EntryType?-1:0,SrcValType:1,SrcVal:EntryType?-1:19,DstType:-1,DstValType:1,DstVal:-1});
function catalog(){
  const impact={start:"Impact",end:"One-Shot",target:"Target (Not Caster)",kit:266211,delay:0,maxDelay:0};
  const part={id:620344,attachment:-1,flags:0,positioner:113,offset:[0,0,.5],rotation:[0,0,0],
    effect:41,scale:2.5,delay:0};
  const fx={type:0,assetFormat:"m2",fileDataID:950910,speed:0,scale:1,alpha:1,authored:{MinAllowedScale:0x3f000000,MaxAllowedScale:0x3fc00000}};
  const spell=(id:number)=>({visuals:[{id,difficulty:0,conditions:[0]}],attributes:[0]});
  return {source:{...source},spells:{11:spell(21),12:spell(21),13:spell(22)},
    visuals:{21:{events:[impact]},22:{events:[{...impact,kit:274818}]}},
    kits:{266211:{authored:{Flags:[0,0]},effects:[part]},274818:{effects:[{...part,id:632355,offset:[0,0,0],scale:1,effect:42}]}},
    effects:{41:fx,42:{...fx,fileDataID:240847}},
    referenceDefinitions:{tables:{
      Positioner:{rows:{113:{Flags:0,FirstStateID:67,StartLife:0,StartLifePercent:0}}},
      PositionerState:{rows:{67:{Flags:256,NextStateID:0,TransformMatrixID:0,EndLife:100,EndLifePercent:100,
        PosEntryID:76,RotEntryID:77,ScaleEntryID:78}}},
      PositionerStateEntry:{rows:{76:track(0,0),77:track(1,4),78:track(2,1)}}
    }}};
}
const hit=(timestamp:number,abilityGameID=11,targetID=2)=>
  ({timestamp,type:"damage",sourceID:1,sourceInstance:3,targetID,abilityGameID,hitType:1});
function replay(events:unknown[],c=catalog(),options:{motion?:unknown;items?:unknown}={motion}){
  const raw={gameVersion:"forever",fight:{id:7,startTime:0,endTime:6000},
    actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"},{id:3,type:"Player"},{id:4,type:"NPC",gameID:80}],events};
  return readVisuals(raw,readPull(raw),c,f=>f===950910?2000:1033,options);
}

test("base impacts retain the victim, vertical offset, absolute scale and one-shot clip",()=>{
  const events=[hit(100),hit(300,13,3)],original=structuredClone(events);
  const a=replay(events);
  assert.deepEqual(a,[
    {id:2,instance:1,spell:11,kit:266211,fileDataID:950910,attachment:19,positioned:true,offset:[0,0,.5],
      scale:2.5,scaleRange:[1.5,1.5],loop:false,start:100,end:2100},
    {id:3,instance:1,spell:13,kit:274818,fileDataID:240847,attachment:19,positioned:true,
      scale:1,scaleRange:[1,1],loop:false,start:300,end:1333}
  ]);
  assert.deepEqual(replay(events),a);
  assert.deepEqual(events,original);
});

test("the base follows the hit instance with the same offset and facing at particle birth and draw",()=>{
  const [v]=replay([{...hit(100,11,4),targetInstance:5}]);
  assert.deepEqual([v.id,v.instance,v.plantedAt],[4,5,undefined]);
  const actor=new Matrix4().makeRotationZ(Math.PI/2).scale(new Vector3(2,2,2)).setPosition(10,20,5);
  const local=new Matrix4().makeScale(.75,.75,.75);
  const world=actor.clone().multiply(local);
  applyLocal(v,local,2);
  applyLocal(v,world);
  assert.deepEqual(actor.multiply(local).elements,world.elements);
  assert.deepEqual(world.elements.slice(12,15),[10,20,5.5]);
  assert.equal(world.elements[1],1.5);
  assert.equal(attachmentScale(v,local.elements,2),1);
  assert.equal(attachmentScale(v,local.elements,2),attachmentScale(v,world.elements));
});

test("one contact per shared direct and area attachment, including the split log millisecond",()=>{
  for(const delta of [0,1]){
    for(const [a,b] of [[11,12],[12,11]]){
      const list=replay([hit(120,a),hit(120+delta,b),hit(120,12,3),hit(2700,12)]);
      assert.deepEqual(list.map(v=>[v.id,v.start,v.end]),[[2,120,2120],[3,120,2120],[2,2700,4700]]);
    }
  }
  assert.equal(replay([hit(100),hit(101,11)]).length,2);
  assert.equal(replay([hit(100),{...hit(101,12),sourceInstance:4}]).length,2);
  assert.equal(replay([hit(100),hit(102,12)]).length,2);
  assert.equal(replay([hit(100,11,4),{...hit(100,12,4),targetInstance:2}]).length,2);
});

test("only witnessed successful damage from the spell itself can activate the impact",()=>{
  const e=hit(100);
  assert.deepEqual(replay([{...e,type:"cast"},{...e,type:"applydebuff"},{...e,type:"heal"},
    {...e,targetID:1,targetInstance:3},{...e,targetID:-1},{...e,sourceID:-1},{...e,tick:true},
    {...e,hitType:14},{...e,hitType:7}]),[]);
  for(const selector of [{effect:6},{trigger:100},{chain:2},{a:25},{a:138},{b:16}]){
    assert.deepEqual(replay([e],catalog(),{motion:{...source,targets:{11:[{...target,...selector}]}}}),[]);
  }
  for(const other of [target,{...target,effect:3,a:1},{...target,effect:6,trigger:55}])
    assert.deepEqual(replay([e],catalog(),{motion:{...source,targets:{11:[target,other]}}}),[]);
  assert.deepEqual(replay([e],catalog(),{}),[]);
  const c=catalog();
  c.spells[11]={visuals:[],attributes:[2]};
  const items={source,items:{300:{class:2,inventory:26,display:500}},displays:{500:{rangedVisual:21}}};
  assert.deepEqual(replay([{timestamp:0,type:"combatantinfo",sourceID:3,gear:[...Array(17),{id:300}]},
    {...e,sourceID:3}],c,{motion,items}),[]);
});

test("reject other builds, targets, transform tracks, sockets and attachment options",()=>{
  const changes:Array<(c:ReturnType<typeof catalog>)=>void>=[
    c=>{c.source.buildKey="a".repeat(32)},
    c=>{c.visuals[21].events[0].target="Target"},
    c=>{c.visuals[21].events[0].target="Caster"},
    c=>{c.referenceDefinitions.tables.PositionerState.rows[67].NextStateID=8},
    c=>{c.referenceDefinitions.tables.PositionerStateEntry.rows[76].SrcVal=34},
    c=>{c.referenceDefinitions.tables.PositionerStateEntry.rows[77].SrcType=0},
    c=>{c.referenceDefinitions.tables.PositionerStateEntry.rows[78].CurveID=1},
    c=>{c.kits[266211].authored.Flags=[0,1]},
    c=>{c.kits[266211].effects[0].offset[0]=1},
    c=>{c.kits[266211].effects[0].flags=4},
    c=>{c.kits[266211].effects[0].attachment=1},
    c=>{c.kits[266211].effects[0].rotation[0]=1}
  ];
  for(const change of changes){
    const c=catalog();
    change(c);
    assert.deepEqual(replay([hit(100)],c,{motion:{...motion,...c.source}}),[]);
  }
});
