import assert from "node:assert/strict";
import test from "node:test";
import { attachmentScale, effectRange } from "../src/effect-scale.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const bounds={MinAllowedScale:0x3f000000,MaxAllowedScale:0x3fc00000}; // 0.5 to 1.5
const mark=Math.fround(.1);

function models(scales:number[],impact=false,attachment=19,flags=0,effectScale=1) {
  const raw={gameVersion:"forever",fight:{id:1,startTime:0,endTime:2000},
    actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"}],
    events:[{type:impact?"damage":"applydebuff",timestamp:100,abilityGameID:10,sourceID:1,targetID:2}]};
  const event={kit:30,target:"Target",delay:0,maxDelay:0,
    start:impact?"Impact":"Aura Start",end:impact?"One-Shot":"Aura End"};
  const effects=scales.map((scale,i)=>({id:100+i,effect:40,attachment,scale,
    positioner:0,offset:[0,0,0],rotation:[0,0,0],flags:0,delay:0}));
  const catalog={source:{product:"wowf",buildKey:"a".repeat(32)},
    spells:{10:{visuals:[{id:20,difficulty:0,conditions:[]}]}},
    visuals:{20:{events:[event]}},kits:{30:{authored:{Flags:[flags,0]},effects}},
    effects:{40:{type:0,assetFormat:"m2",fileDataID:500,alpha:1,speed:0,scale:effectScale,authored:bounds}}};
  return readVisuals(raw,readPull(raw),catalog,(_,clip)=>clip===0?500:undefined);
}

test("a reduced socket row keeps its size and still limits inherited shrinkage",()=>{
  const parts=models([mark,.25,1]);
  assert.deepEqual(parts.map(v=>v.scaleRange),[[mark,1.5],[.25,1.5],[.5,1.5]]);
  assert.deepEqual(parts.map(v=>attachmentScale(v,[1,0,0])),[mark,.25,1]);
  const [v]=parts;
  // Live host times local socket and historical world basis agree.
  assert.equal(attachmentScale(v,[0,-.5,0],.5),mark*4);
  assert.equal(attachmentScale(v,[0,0,.25]),mark*4);
  assert.equal(attachmentScale(v,[0,0,0]),mark);
  assert.equal(attachmentScale(v,[1,0,0],20),1.5/20);
});

test("the socket floor stays continuous across the effect minimum",()=>{
  const scales=[.499,.5,.501];
  const parts=models(scales);
  assert.deepEqual(parts.map(v=>v.scaleRange?.[0]),[.499,.5,.5]);
  assert.deepEqual(parts.map(v=>attachmentScale(v,[.5,0,0])*.5),[.499,.5,.5]);
  for(const host of [1,2])
    assert.deepEqual(parts.map(v=>attachmentScale(v,[1,0,0],host)),scales);
});

test("the catalog already includes the underlying effect size",()=>{
  const [reduced,identity]=models([.25,.5],false,17,0,.5);
  assert.deepEqual(reduced.scaleRange,[.25,1.5]);
  assert.deepEqual(identity.scaleRange,[.5,1.5]);
  assert.equal(attachmentScale(reduced,[1,0,0]),.25);
});

test("a reduced impact uses the kit cap once, unless the first flag word lifts it",()=>{
  const [normal]=models([.25],true,34);
  assert.deepEqual(normal.scaleRange,[.25,.375]);
  assert.equal(attachmentScale(normal,[1,0,0],3),.125);
  assert.deepEqual(models([.25],true,34,0x8000000)[0].scaleRange,[.25,1.5]);
});

test("explicit sizes, world anchors and larger kit rows retain their controls",()=>{
  assert.deepEqual(models([.25],false,19,0x20000)[0].scaleRange,[.5,.5]);
  assert.deepEqual(models([.25],false,-1)[0].scaleRange,[.5,1.5]);
  assert.deepEqual(effectRange(0,false,.25,{...bounds,MaxAllowedScale:bounds.MinAllowedScale},1),[.5,.5]);
  assert.equal(effectRange(0,false,.25,{...bounds,MinAllowedScale:0x40000000},1),undefined);
  assert.deepEqual(effectRange(0,false,.25,bounds,2),[.5,1.5]);
  assert.deepEqual(effectRange(0,false,.25,{},1),undefined);
  const large=models([2,2.25,Math.fround(1.6)],true);
  assert.deepEqual(large.map(v=>attachmentScale(v,[1,0,0])),[1.5,1.5,1.5]);
});
