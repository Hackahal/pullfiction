import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

function fixture() {
  const track=(EntryType:number,Style:number,SrcType:number,SrcVal=0)=>({
    EntryType,Style,SrcType,SrcVal,SrcValType:SrcVal?1:0,DstType:-1,DstValType:0,DstVal:0,CurveID:0,ParamA:0,ParamB:0,
  });
  const root={Flags:0,StartLife:0,StartLifePercent:0};
  const state={NextStateID:0,TransformMatrixID:0,EndLife:100,EndLifePercent:0};
  const tables={
    Positioner:{rows:{1:{...root,FirstStateID:3},2:{...root,FirstStateID:4}}},
    PositionerState:{rows:{
      3:{...state,Flags:0,PosEntryID:5,RotEntryID:6,ScaleEntryID:7},
      4:{...state,Flags:256,PosEntryID:8,RotEntryID:9,ScaleEntryID:0},
    }},
    PositionerStateEntry:{rows:{
      5:track(0,11,0,19),6:track(1,12,0,19),7:track(2,1,-1),
      8:track(0,0,0,21),9:track(1,12,0),
    }},
  };
  const part=(positioner:number,effect:number)=>({positioner,effect,attachment:-1,flags:4,
    scale:1,delay:0,offset:[0,0,0],rotation:[0,0,0]});
  const effect=(fileDataID:number)=>({fileDataID,type:0,assetFormat:"m2",speed:0,alpha:1,scale:1});
  const spell=(id:number)=>({visuals:[{id,difficulty:0,conditions:[]}]});
  const cast=(kit:number)=>({events:[{start:"Cast",end:"One-Shot",target:"Caster",kit,delay:0,maxDelay:0}]});
  const authored={Flags:[0x100000,0]};
  return {
    source:{product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},referenceDefinitions:{tables},
    spells:{1239570:spell(11),1857:spell(12),456544:spell(0),100:spell(11)},
    visuals:{11:cast(5010),12:cast(404)},
    kits:{5010:{authored,effects:[part(1,222),part(2,125)]},404:{authored,effects:[part(1,389)]}},
    effects:{222:effect(166324),125:effect(166325),389:effect(167151)},
  };
}
const event=(type:string,timestamp:number,abilityGameID=1239570,targetID=1)=>
  ({type,timestamp,abilityGameID,sourceID:1,targetID});
function play(catalog:ReturnType<typeof fixture>,...events:unknown[]) {
  const raw={gameVersion:"forever",fight:{id:1,startTime:1000,endTime:9000},
    actors:[{id:1,type:"Player"},{id:2,type:"Player"}],events};
  return readVisuals(raw,readPull(raw),catalog,id=>new Map([[166324,1667],[166325,934],[167151,1000]]).get(id));
}

test("only cast success starts the base sparks, including another spell sharing the kit",()=>{
  const results=play(fixture(),event("applybuff",1100),event("cast",1100),
    event("removebuffstack",1350),event("damage",1350,1239570,2),event("damage",1350,456544,2),
    event("refreshbuff",1800),event("removebuff",1900),event("cast",4000,100,2));
  assert.deepEqual(results.map(v=>[v.id,v.fileDataID,v.attachment,v.start,v.end,v.loop]),[
    [1,166324,19,100,1767,false],
    [1,166324,19,3000,4667,false],
  ]);
  assert.ok(results.every(v=>v.positioned && v.plantedAt===undefined));
});

test("Vanish uses the same base transform without a target or a companion part",()=>{
  const result=play(fixture(),event("cast",1800,1857,-1));
  assert.deepEqual(result.map(v=>[v.id,v.fileDataID,v.attachment,v.start,v.end]),[[1,167151,19,800,1800]]);
});

test("reject other builds, stages, hand tracks and non-static or mixed transforms",()=>{
  const check=(edit:(c:ReturnType<typeof fixture>)=>void)=>{
    const c=fixture();
    edit(c);
    assert.deepEqual(play(c,event("cast",1100)),[]);
  };
  check(c=>c.source.buildKey="0".repeat(32));
  check(c=>c.visuals[11].events[0].target="Target");
  check(c=>c.visuals[11].events[0].end="Cast End");
  check(c=>c.kits[5010].authored.Flags[0]=0);
  check(c=>c.kits[5010].effects[0].delay=50);
  check(c=>c.kits[5010].effects[0].rotation[2]=1);
  check(c=>c.kits[5010].effects[0].offset[0]=1);
  check(c=>c.referenceDefinitions.tables.PositionerStateEntry.rows[6].Style=16);
  check(c=>c.referenceDefinitions.tables.PositionerStateEntry.rows[6].SrcVal=21);
  check(c=>c.referenceDefinitions.tables.PositionerStateEntry.rows[5].DstType=0);
  check(c=>c.referenceDefinitions.tables.PositionerStateEntry.rows[5].SrcVal=34);
  check(c=>c.referenceDefinitions.tables.PositionerStateEntry.rows[7].CurveID=1);
  check(c=>c.referenceDefinitions.tables.PositionerState.rows[3].NextStateID=4);
  check(c=>c.referenceDefinitions.tables.PositionerState.rows[3].Flags=256);
  check(c=>c.referenceDefinitions.tables.PositionerState.rows[3].TransformMatrixID=2);
});
