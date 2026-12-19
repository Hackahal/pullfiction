import assert from "node:assert/strict";
import test from "node:test";
import { attachmentScale, scaleSpread } from "../src/effect-scale.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const impact={start:"Impact",end:"One-Shot",target:"Target (Not Caster)",kit:268727,delay:0,maxDelay:0};
const part={id:624006,attachment:34,effect:218,scale:1.25,flags:0,delay:0,positioner:0,
  offset:[0,0,0],rotation:[0,0,0],authored:{ScaleVariation:1036831949}};
const hit={timestamp:1100,type:"damage",sourceID:1,sourceInstance:3,targetID:2,abilityGameID:1298920};
type Row=Record<string,unknown>;
function replay(events:Row[], parts:Row[]=[part], event=impact, effect:Row={}, flags=0) {
  const raw={gameVersion:"forever",fight:{id:9,startTime:1000,endTime:6000},events,
    actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"},{id:3,type:"Player"},{id:4,type:"NPC",gameID:51}]};
  const info={visuals:[{id:21,difficulty:0,conditions:[]}],durationMs:3000};
  const catalog={source:{product:"wowf",buildKey:"a".repeat(32)},spells:{1298920:info,433251:info},
    visuals:{21:{events:[event,{...impact,start:"Cast",target:"Caster",kit:268726}]}},
    kits:{[event.kit]:{effects:parts,authored:{Flags:[flags,0]}},268726:{effects:[{...part,authored:{}}]}},
    effects:{218:{type:0,assetFormat:"m2",fileDataID:166117,speed:0,scale:1,alpha:1,...effect}}};
  return readVisuals(raw,readPull(raw),catalog,()=>500);
}

test("Flame Nova attaches only to successful victims, with stable independent sizes",()=>{
  const wave=[hit,{...hit,targetID:3},{...hit,targetID:4,targetInstance:1},{...hit,targetID:4,targetInstance:2}];
  const later={...hit,timestamp:4100};
  const events=[...wave,hit,{...hit,targetID:1,targetInstance:3},{...hit,hitType:0,timestamp:2100},
    {...hit,tick:true,timestamp:2200},later];
  const list=replay(events);
  assert.deepEqual(list.map(v=>[v.id,v.instance,v.start]),[[2,1,100],[3,1,100],[4,1,100],[4,2,100],[2,1,3100]]);
  for (const v of list) {
    assert.deepEqual([v.kit,v.fileDataID,v.attachment,v.end-v.start],[268727,166117,34,500]);
    assert.ok(Math.abs(v.scale-1.25)<=Math.fround(.1));
    assert.equal(v.scaleRange?.[1],1.5*v.scale);
  }
  assert.equal(new Set(list.map(v=>v.scale)).size,list.length);
  assert.deepEqual(replay(structuredClone(events)),list);
  assert.deepEqual(replay([later,hit]),[list[0],list.at(-1)]);
  assert.deepEqual(replay(wave.toReversed()).reverse(),list.slice(0,4));
});

test("variation is additive before effect scale and bounded after socket inheritance",()=>{
  assert.equal(scaleSpread(1073741824,5,1),2);
  assert.equal(scaleSpread(1065185444,.25,.25),Math.fround(.99)*.25);
  const arc={...part,id:520087,scale:1.5,authored:{ScaleVariation:1045220557}};
  const event={...impact,kit:193090};
  const hits=[{...hit,abilityGameID:433251}];
  const [a,b]=replay(hits,[arc,{...arc,id:520088}],event,
    {fileDataID:166496,authored:{MinAllowedScale:1056964608,MaxAllowedScale:1069547520}});
  assert.notEqual(a.scale,b.scale);
  assert.ok(Math.abs(a.scale-1.5)<=Math.fround(.2));
  assert.equal(attachmentScale(a,[.25,0,0]),2);
  assert.equal(attachmentScale(a,[1,0,0],4),.375);
  const [fixed]=replay(hits,[arc],event,{},0x20000);
  assert.deepEqual(fixed.scaleRange,[fixed.scale,fixed.scale]);
  assert.equal(attachmentScale(fixed,[2,0,0]),fixed.scale/2);
  const [small]=replay(hits,[{...arc,scale:.375}],event,{scale:.25},0x8000000);
  assert.equal(small.scale,a.scale*.25);
  assert.equal(small.scaleRange,undefined);
});

test("one roll survives overlapping state deduplication and Hold and Decay",()=>{
  const aura={...impact,start:"Aura Start",end:"Aura End",target:"Target"};
  const apply={...hit,type:"applybuff"};
  const list=replay([apply,{...apply,sourceInstance:4,timestamp:1400}],[part],aura);
  assert.deepEqual(list.map(v=>[v.start,v.end,v.animation]),[[100,600,undefined],[600,3400,158],[3400,3900,159]]);
  assert.equal(new Set(list.map(v=>v.scale)).size,1);
});

test("bad float words, nonpositive ranges, unknown options and non-socket rows remain unsupported",()=>{
  for (const word of [null,"1036831949",.1,1,-1,0x100000000,0x7f800000,0x7fc00000,0xbf800000,0x3fa00000,0x40000000])
    assert.deepEqual(replay([hit],[{...part,authored:{ScaleVariation:word}}]),[]);
  for (const key of ["YawVariation","RollVariation","OffsetVariation","Other"])
    assert.deepEqual(replay([hit],[{...part,authored:{...part.authored,[key]:1}}]),[]);
  for (const change of [{flags:8},{positioner:113},{attachment:-1}])
    assert.deepEqual(replay([hit],[{...part,...change}]),[]);
  assert.equal(replay([hit],[{...part,authored:{}}])[0].scale,1.25);
});
