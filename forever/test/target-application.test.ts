import test from "node:test";
import assert from "node:assert/strict";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { expectedSpells } from "../tools/expected-spells.ts";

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
      32:{effects:[{...part,id:99,scale:1.5}],authored:{Flags:[0x20000,0]}},33:{effects:[part],authored:{Flags:[0x20000,0]}}},
    effects:{40:{...fx,fileDataID:54},41:{...fx,authored:{MaxAllowedScale:0x3fc00000}}},
  };
  const selectors=[6,3,6].map((effect,index)=>({index,a:25,b:0,chain:0,trigger:0,effect}));
  const motion={product:"wowf",buildKey,targets:{[spell]:selectors}};
  function replay(events:unknown[]) {
    const raw={gameVersion:"forever",fight:{id:9,startTime:0,endTime:4000},events,actors:[
      {id:1,type:"NPC",gameID:50},{id:2,type:"Player"},{id:3,type:"Player"},{id:4,type:"NPC",gameID:51}]};
    return {raw,pull:readPull(raw)};
  }
  function play(events:unknown[],clip=1434) {
    const {raw,pull}=replay(events);
    return readVisuals(raw,pull,catalog,(f,a)=>f===55?clip:a===159?500:1000,{motion});
  }
  return {play,replay,motion,catalog,tables,selectors,part,impact,end,info};
}
const event=(type:string,timestamp:number,targetID=2,sourceInstance=1,abilityGameID=10)=>
  ({type,timestamp,sourceID:1,sourceInstance,targetID,abilityGameID});
const pose=(t:number,id=2,x=100)=>({...event("heal",t,id,1,1),resourceActor:2,x,y:200});
const apply=event("applydebuff",100),remove=event("removedebuff",900);
const hits=(rows:unknown[])=>fixture().play(rows).filter(v=>v.kit===32);

test("paired unit aura plays one bounded impact at application, independent of the hold",()=>{
  const {play,catalog,replay,motion}=fixture();
  const rows=[apply,pose(100),remove];
  const original=structuredClone({rows,catalog});
  const list=play(rows);
  const [v]=list.filter(v=>v.kit===32);
  assert.deepEqual([v.id,v.attachment,v.positioned,v.scaleRange,v.loop,v.start,v.end,v.plantedAt],
    [2,19,true,[1.5,1.5],false,100,1534,undefined]);
  assert.ok(list.some(v=>v.kit===31 && v.start===100 && v.end===900));
  assert.ok(list.some(v=>v.kit===31 && v.animation===159 && v.start===900));
  assert.deepEqual(play(rows),list);
  assert.deepEqual({rows,catalog},original);
  assert.equal(play(rows,0).some(v=>v.kit===32),false);
  const {raw,pull}=replay(rows);
  assert.deepEqual(expectedSpells(raw,pull,catalog,undefined,motion).filter(e=>e.kit===32)
    .map(e=>[e.stage,e.at,e.expected]),[["Impact",100,1]]);
});

test("a second spell with only Apply Aura uses its own clip and capped attachment scale",()=>{
  const {play,selectors,catalog}=fixture(123);
  selectors.splice(1);
  catalog.kits[32].effects[0].scale=2;
  const [hit]=play([{...apply,abilityGameID:123},pose(100)],640).filter(v=>v.kit===32);
  assert.deepEqual([hit.spell,hit.start,hit.end,hit.scale,hit.scaleRange],[123,100,740,2,[1.5,1.5]]);
});

test("repeats and overlapping sources share a hold, removal or expiry permits a fresh impact",()=>{
  const rows=[apply,{...apply},pose(100),event("applydebuff",200),event("refreshdebuff",600),
    event("applydebuff",750,2,2),remove,event("applydebuff",950),pose(950),
    event("removedebuff",1100,2,2),event("removedebuff",1200),event("applydebuff",1800),pose(1800),
    event("applydebuff",3001),pose(3001),event("applydebuff",300,3),pose(300,3)];
  assert.deepEqual(hits(rows).map(v=>[v.id,v.start]),[[2,100],[3,300],[2,1800],[2,3001]]);
  assert.deepEqual(hits([apply,pose(100),event("refreshdebuff",720),event("applydebuff",1450),pose(1450)])
    .map(v=>v.start),[100]);
});

test("same-batch handoffs are continuous and a new life can start a new hold",()=>{
  const next=event("applydebuff",900,2,2);
  for (const batch of [[remove,next],[next,remove]])
    assert.deepEqual(hits([apply,pose(100),...batch,pose(900)]).map(v=>v.start),[100]);
  assert.deepEqual(hits([apply,pose(100),event("death",300),event("resurrect",700),next,pose(900)])
    .map(v=>v.start),[100,900]);
});

test("no snapshot, update, inactive actor, miss or unrelated result can witness an impact",()=>{
  for (const e of [remove,event("refreshdebuff",100),event("applybuff",100),event("applydebuffstack",100),
    event("damage",100),event("heal",100),event("cast",100),{...apply,timestamp:0},{...apply,stack:2},
    {...apply,sourceID:2},{...apply,sourceID:3},{...apply,sourceID:-1},{...apply,targetID:4},
    {...apply,tick:true},{...apply,fake:true},{...apply,fight:8},
    ...[0,7,8,10,13,14].map(hitType=>({...apply,hitType}))])
    assert.equal(hits([pose(0),pose(100),e]).length,0);
  for (const rows of [[apply],[apply,pose(100),pose(100,2,300)],[apply,pose(100),event("death",90)],
    [apply,pose(100),event("death",90,1)],[apply,pose(100),event("damage",105)],
    [{...event("damage",90),hitType:14},pose(100),apply]])
    assert.equal(hits(rows).length,0);
  assert.equal(hits([apply,pose(100),event("damage",101,2,2),{...event("damage",105),tick:true}]).length,1);
});

test("unrelated selectors, visuals and socket variations remain excluded",()=>{
  const changes:((f:ReturnType<typeof fixture>)=>void)[]=[
    f=>f.motion.buildKey=f.catalog.source.buildKey="1".repeat(32),f=>f.tables.PositionerStateEntry.rows[76].SrcVal=34,
    f=>f.catalog.kits[32].effects[0].offset[0]=1,f=>f.catalog.kits[32].authored.Flags[0]=0,
    f=>f.catalog.kits[32].effects[0].delay=1,f=>f.catalog.kits[32].effects[0].flags=4,
    f=>f.catalog.visuals[21].authored.StateKit=77,f=>f.part.effect=40,f=>f.end.target="Caster",
    f=>f.impact.delay=50,f=>f.impact.target="Target",f=>f.info.speed=10,f=>f.info.channel=true,
    f=>f.selectors[0].a=6,f=>f.selectors[1].b=16,f=>f.selectors[1].effect=2,
    f=>f.selectors[1].trigger=55,f=>f.selectors[0].chain=1,f=>f.selectors[1].index=0,
    f=>f.catalog.visuals[21].hasMissile=true,f=>f.info.durationMs=0,
  ];
  for (const change of changes) {
    const f=fixture();
    change(f);
    assert.equal(f.play([apply,pose(100)]).some(v=>v.kit===32),false,String(change));
  }
});
