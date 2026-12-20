import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { spells } from "../src/effects.ts";
import { readSkin } from "../src/skin.ts";
import type { Scene } from "../src/scene.ts";
import { worldModel } from "./world-model.ts";

const segment={ParentAnimKitID:31233,OrderIndex:0,AnimKitConfigID:341,AnimID:0,AnimStartTime:0,Speed:1,
  SegmentFlags:3840,StartCondition:0,EndCondition:3,EndConditionDelay:1000,BlendInTimeMs:300,BlendOutTimeMs:300,
  LoopToSegmentIndex:-1};
const cast={start:"Cast",end:"One-Shot",target:"Caster",kit:733,delay:0,maxDelay:0};
const spell=(id:number)=>({visuals:[{id,difficulty:0,conditions:[]}]});
const hand=(attachment:number)=>({id:367671+attachment,attachment,flags:4,delay:0,effect:590,scale:1,
  positioner:0,offset:[0,0,0],rotation:[0,0,0],authored:{AnimKitID:31233}});
const catalog={
  source:{product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},
  spells:{11300:spell(671),6760:spell(671),1719:spell(236)},
  visuals:{671:{events:[cast]},236:{events:[{...cast,kit:379}]}},
  kits:{733:{effects:[hand(21),hand(22)]},379:{effects:[21,22].map(a=>({...hand(a),id:100+a,authored:{}}))}},
  effects:{590:{type:0,assetFormat:"m2",fileDataID:166047,speed:0,scale:1,alpha:1}},
  referenceDefinitions:{tables:{
    AnimKit:{rows:{31233:{}}},
    AnimKitSegment:{rows:{60686:segment}},
    AnimKitConfig:{rows:{341:{ConfigFlags:256}}},
    AnimKitConfigBoneSet:{rows:{341:{ParentAnimKitConfigID:341,AnimKitBoneSetID:0}}},
  }},
};
const event=(abilityGameID:number,t:number)=>({type:"cast",timestamp:1000+t,abilityGameID,sourceID:1,targetID:2});
const log=(...events:unknown[])=>({gameVersion:"forever",fight:{id:5,startTime:1000,endTime:11000},
  actors:[{id:1,type:"Player"},{id:2,type:"NPC",gameID:50}],events});
const duration=(_:number,clip=0)=>clip===0?1600:undefined;

test("both caster hands follow the timed segment across ranks, preserving the unclocked control",()=>{
  const raw=log(event(11300,100),event(1719,500),event(6760,1156),event(11300,9500));
  const original=structuredClone(raw), decisions:string[]=[];
  const list=readVisuals(raw,readPull(raw),catalog,duration,{decision:(_,__,reason)=>decisions.push(reason)});
  assert.deepEqual(list.map(v=>[v.spell,v.id,v.attachment,v.start,v.end,v.clock?.kit]),[
    [11300,1,21,100,1156,31233],[11300,1,22,100,1156,31233],
    [1719,1,21,500,2100,undefined],[1719,1,22,500,2100,undefined],
    [6760,1,21,1156,2456,31233],[6760,1,22,1156,2456,31233],
    [11300,1,21,9500,10000,31233],[11300,1,22,9500,10000,31233],
  ]);
  assert.deepEqual(list[0].clock?.blend,{inMs:300,outMs:300,duration:1300});
  assert.deepEqual(decisions,Array(8).fill("scheduled"));
  assert.deepEqual(raw,original);
});

test("unknown segments, competing clips, mismatched spans and unrelated stages remain unresolved",()=>{
  const raw=log(event(11300,100)),pull=readPull(raw);
  function skip(change:object,alter?:(data:typeof catalog)=>void,reason="unsupported attachment animation kit"){
    const data=structuredClone(catalog),decisions:string[]=[];
    Object.assign(data.referenceDefinitions.tables.AnimKitSegment.rows[60686],change);
    alter?.(data);
    assert.deepEqual(readVisuals(raw,pull,data,duration,{decision:(_,__,why)=>decisions.push(why)}),[]);
    assert.deepEqual(decisions,[reason,reason]);
  }
  for(const change of [{StartCondition:1},{StartConditionDelay:30},{EndConditionParam:1},{EndCondition:2},
    {Speed:.5},{AnimStartTime:1},{LoopToSegmentIndex:0},{SegmentFlags:0},{SegmentFlags:3841},{ForcedVariation:1},
    {BlendInTimeMs:0},{BlendOutTimeMs:-1},{EndConditionDelay:0},{EndConditionDelay:300.5}])skip(change);
  skip({},d=>Object.assign(d.referenceDefinitions.tables.AnimKitSegment.rows,{2:{...segment,OrderIndex:1,StartCondition:2}}));
  skip({},d=>{d.referenceDefinitions.tables.AnimKitConfigBoneSet.rows[341].AnimKitBoneSetID=2;});
  skip({},d=>{d.referenceDefinitions.tables.AnimKit.rows[31233]={OneShotDuration:500};});
  skip({},d=>{d.visuals[671].events[0].target="Target";});
  skip({},d=>{d.source.buildKey="b".repeat(32);});
  skip({},d=>d.kits[733].effects.forEach(p=>Object.assign(p,{animation:{start:0}})));
  skip({EndConditionDelay:999},undefined,"attachment blend span mismatch");
  skip({AnimID:158},undefined,"missing clip");
  skip({},d=>d.kits[733].effects.forEach(p=>p.attachment=34));
  const fallback={...catalog,modelDurations:{166047:1600}};
  assert.deepEqual(readVisuals(raw,pull,fallback,()=>undefined),[]);
});

test("use the explicit clip and asymmetric blend times, including after a backward seek",()=>{
  const raw=log(event(6760,100)),data=structuredClone(catalog);
  Object.assign(data.referenceDefinitions.tables.AnimKitSegment.rows[60686],
    {AnimID:158,BlendInTimeMs:100,EndConditionDelay:700,BlendOutTimeMs:200});
  const visuals=readVisuals(raw,readPull(raw),data,(_,clip)=>clip===158?1000:1600);
  assert.deepEqual(visuals.map(v=>[v.animation,v.start,v.end]),[[158,100,1000],[158,100,1000]]);
  // One local sprite burst alongside the triangle. It lives for a second,
  // beyond the 900 ms segment, unless the blended attachment stops it.
  const base=worldModel(),p=base.length,rate=p+220,keys=p+504,extra=keys+16,footer=extra+248;
  const b=Buffer.concat([base,Buffer.alloc(footer+12-p)]);
  function table(at:number,offset:number){
    b.writeUInt32LE(1,at);
    b.writeUInt32LE(offset,at+4);
  }
  table(0x13c,p);
  b.writeUInt32LE(0x8010,p+4);
  b.writeFloatLE(1,p+388);
  b.writeUInt16LE(4,p+40);
  b.writeUInt16LE(1,p+42);
  b.writeInt16LE(-1,rate+2);
  table(rate+4,keys);
  table(rate+12,keys+8);
  table(rate+20,keys+12);
  b.writeFloatLE(1,keys+12);
  for(const offset of [92,96,132,136])b.writeFloatLE(1,extra+offset);
  b.write("PFP6",footer);
  b.writeUInt32LE(extra,footer+4);
  b.writeUInt32LE(1,footer+8);
  b.writeUInt16LE(158,b.readUInt32LE(0x20));
  const skin=readSkin(b),camera=new T.Camera(),mesh=new T.Group();
  const scene={visuals,ribbonModels:[],particleModels:[166047],effectMeshes:[166047]} as unknown as Scene;
  const fx=spells(new T.Scene(),scene,()=>b,()=>new T.Texture(),()=>skin,()=>false);
  const host={mesh,attachment:()=>true} as unknown as Parameters<typeof fx.show>[1];
  for(const [t,value] of [[150,.5],[200,1],[800,1],[950,.25],[1000,0],[900,.5],[150,.5]]){
    fx.begin();
    fx.show("1:1",host,t,camera.quaternion,false);
    fx.finish(t,camera);
    const weights:number[]=[];
    mesh.traverseVisible(o=>{
      if(o instanceof T.Mesh){
        const material=Array.isArray(o.material)?o.material[0]:o.material;
        weights.push(material.uniforms.effectAlpha.value);
      }
    });
    assert.deepEqual(weights,value?Array(4).fill(value):[]);
  }
});
