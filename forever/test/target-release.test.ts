import test from "node:test";
import assert from "node:assert/strict";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const buildKey="c92e92629e8cc3b3e5c28db0b6429cc4";
function fixture(spell=10) {
  const entry={CurveID:0,ParamA:0,ParamB:0,DstType:-1,DstValType:1,DstVal:-1,SrcValType:1,SrcType:-1,SrcVal:-1};
  const tables={
    Positioner:{rows:{113:{FirstStateID:67,Flags:0,StartLife:0,StartLifePercent:0}}},
    PositionerState:{rows:{67:{Flags:256,NextStateID:0,TransformMatrixID:0,EndLife:100,EndLifePercent:100,
      PosEntryID:76,RotEntryID:77,ScaleEntryID:78}}},
    PositionerStateEntry:{rows:{
      76:{...entry,EntryType:0,Style:0,SrcType:0,SrcVal:19},
      77:{...entry,EntryType:1,Style:4},
      78:{...entry,EntryType:2,Style:1},
    }},
  };
  const part={id:100,attachment:-1,positioner:113,flags:0,effect:41,scale:2,delay:0,offset:[0,0,0],rotation:[0,0,0]};
  const end={start:"Aura End",end:"One-Shot",target:"Target",kit:33,delay:0,maxDelay:0};
  const impact={...end,start:"Impact",target:"Target (Not Caster)",kit:32};
  const state={...end,start:"Aura Start",end:"Aura End",kit:31};
  const fx={type:0,assetFormat:"m2",fileDataID:55,speed:0,scale:1,alpha:1};
  const info={visuals:[{id:21,difficulty:0,conditions:[]}],speed:0,channel:false,durationMs:1200};
  const catalog={
    source:{product:"wowf",buildKey},referenceDefinitions:{tables},spells:{[spell]:info},
    visuals:{21:{events:[state,impact,end],authored:{StateKit:31},hasMissile:false}},
    kits:{31:{effects:[{...part,id:98,effect:40,scale:1,offset:[0,0,1.75]}]},
      32:{effects:[{...part,id:99,scale:1.5}]},33:{effects:[part],authored:{Flags:[0x20000,0]}}},
    effects:{40:{...fx,fileDataID:54},41:{...fx,authored:{MaxAllowedScale:0x3fc00000}}},
  };
  const selectors=[6,3,6].map((effect,index)=>({index,a:25,b:0,chain:0,trigger:0,effect}));
  const motion={product:"wowf",buildKey,targets:{[spell]:selectors}};
  function play(events:unknown[],clip=1434) {
    const raw={gameVersion:"forever",fight:{id:9,startTime:0,endTime:4000},events,actors:[
      {id:1,type:"NPC",gameID:50},{id:2,type:"Player"},{id:3,type:"Player"},{id:4,type:"NPC",gameID:51}]};
    return readVisuals(raw,readPull(raw),catalog,(f,a)=>f===55?clip:a===159?500:1000,{motion});
  }
  return {play,catalog,motion,tables,selectors,part,impact,end,info};
}
const event=(type:string,timestamp:number,targetID=2,sourceInstance=1,abilityGameID=10)=>
  ({type,timestamp,sourceID:1,sourceInstance,targetID,abilityGameID});
const pose=(t:number,id=2,x=100)=>({...event("heal",t,id,1,1),resourceActor:2,x,y:200});
const apply=event("applydebuff",100),remove=event("removedebuff",900);
const pair=[apply,pose(800),remove,pose(1000)];
const releases=(events:unknown[])=>fixture().play(events).filter(v=>v.kit===33);

test("a witnessed target release adds its bounded one-shot without replacing decay",()=>{
  const {play}=fixture();
  const original=structuredClone(pair);
  const list=play(pair);
  const [v]=list.filter(v=>v.kit===33);
  assert.deepEqual([v.id,v.instance,v.attachment,v.positioned,v.plantedAt,v.scale,v.scaleRange,v.start,v.end,v.loop],
    [2,1,19,true,undefined,2,[1.5,1.5],900,2334,false]);
  assert.ok(list.some(v=>v.kit===31 && v.animation===159 && v.start===900 && v.end===1400));
  assert.deepEqual(play(pair),list);
  assert.deepEqual(pair,original);
  assert.equal(play(pair,0).some(v=>v.kit===33),false);
});

test("another unit aura and clip use their own scale and duration",()=>{
  const f=fixture(123);
  f.selectors.splice(1);
  f.part.scale=1.25;
  const [v]=f.play(pair.map(e=>({...e,abilityGameID:e.abilityGameID===10?123:1})),640).filter(v=>v.kit===33);
  assert.deepEqual([v.spell,v.start,v.end,v.scaleRange],[123,900,1540,[1.25,1.25]]);
});

test("refresh extends a real hold, while dispel, miss, snapshot and orphan rows cannot create a burst",()=>{
  const refresh=event("refreshdebuff",600);
  for (const rows of [[remove],[apply],[refresh,remove],[apply,refresh],[apply,event("dispel",900)],
    [apply,event("removedebuffstack",900)],[apply,event("removebuff",900)],
    [apply,event("removedebuff",900,2,2)],[{...apply,timestamp:0},remove],[{...apply,stack:2},remove],
    [{...apply,fake:true},remove],[apply,{...remove,isFake:true}],[apply,{...remove,fight:8}],
    [apply,{...remove,timestamp:100}],...[0,7,8,10,13,14].map(hitType=>[{...apply,hitType},remove])])
    assert.equal(releases([...rows,pose(900)]).length,0);
  const later=event("removedebuff",1600);
  assert.equal(releases([apply,later,pose(1600)]).length,0);
  assert.deepEqual(releases([apply,refresh,later,later,pose(1600)]).map(v=>v.start),[1600]);
});

test("overlapping holders require the last matching source, recipients are independent",()=>{
  const extra=event("applydebuff",400,2,2);
  assert.equal(releases([...pair,extra]).length,0);
  for (const next of [1,2]) {
    const handoff=event("applydebuff",900,2,next);
    const end=event("removedebuff",1000,2,next);
    for (const rows of [[remove,handoff],[handoff,remove]])
      assert.deepEqual(releases([apply,...rows,end,pose(900),pose(1000)]).map(v=>v.start),[1000]);
  }
  const list=releases([...pair,extra,event("removedebuff",1000,2,2),event("applydebuff",700,3),
    event("removedebuff",950,3),pose(950,3)]);
  assert.deepEqual(list.map(v=>[v.id,v.start]),[[3,950],[2,1000]]);
});

test("only a surviving player with an unambiguous release pose qualifies",()=>{
  for (const rows of [[apply,remove],[apply,remove,pose(800)],[...pair,pose(900),pose(900,2,300)],
    [...pair,event("death",50,1)],[...pair,event("death",900)],[...pair,event("death",300),event("resurrect",700)],
    pair.map(e=>({...e,sourceID:2})),pair.map(e=>({...e,sourceID:3})),pair.map(e=>({...e,targetID:4}))])
    assert.equal(releases(rows).length,0);
  assert.equal(releases([...pair,event("death",750,1)]).length,1);
});

test("reject unrelated placements, competing targets and mismatched client metadata",()=>{
  const mutations:((f:ReturnType<typeof fixture>)=>void)[]=[
    f=>f.motion.buildKey=f.catalog.source.buildKey="1".repeat(32),f=>f.tables.PositionerStateEntry.rows[76].SrcVal=34,
    f=>f.tables.PositionerStateEntry.rows[77].CurveID=1,f=>f.tables.PositionerState.rows[67].NextStateID=4,
    f=>f.part.rotation[1]=1,f=>f.part.offset[0]=1,f=>f.part.delay=1,f=>f.end.target="Caster",
    f=>f.impact.target="Caster",f=>f.catalog.kits[32].effects[0].effect=40,
    f=>f.catalog.kits[33].authored.Flags[0]=0,f=>f.catalog.visuals[21].authored.StateKit=77,
    f=>f.selectors[0].a=1,f=>f.selectors[2].trigger=3,f=>f.selectors[1].effect=2,
    f=>f.selectors.splice(0),f=>f.info.channel=true,f=>f.info.durationMs=Infinity,
  ];
  for (const mutate of mutations) {
    const f=fixture();
    mutate(f);
    assert.equal(f.play(pair).some(v=>v.kit===33),false,mutate.toString());
  }
});
