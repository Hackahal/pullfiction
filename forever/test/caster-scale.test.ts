import assert from "node:assert/strict";
import test from "node:test";
import { attachmentScale } from "../src/effect-scale.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

const bounds={MinAllowedScale:0x3f000000,MaxAllowedScale:0x3fc00000};
function replay(scales:number[],{start="Cast",target="Caster",attachment=19,flags=0,base=1,
    authored=bounds,variation=0}={}) {
  const self=start==="Impact" && target==="Caster";
  const type=self?"applybuff":start==="Impact"?"damage":start==="Precast Start"?"begincast":"cast";
  const raw={gameVersion:"forever",fight:{id:1,startTime:0,endTime:5000},
    actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"}],
    events:[{type,timestamp:100,abilityGameID:10,sourceID:1,targetID:self?1:2}]};
  const event={kit:30,target,delay:0,maxDelay:0,start,end:type==="begincast"?"Precast End":"One-Shot"};
  const effects=scales.map((scale,i)=>({id:100+i,effect:40,attachment,scale,
    positioner:0,offset:[0,0,0],rotation:[i,0,0],flags:0,delay:0,
    authored:variation?{ScaleVariation:variation}:{}}));
  const catalog={source:{product:"wowf",buildKey:"a".repeat(32)},
    spells:{10:{castMs:1000,speed:0,visuals:[{id:20,difficulty:0,conditions:[]}]}},
    visuals:{20:{events:[event]}},kits:{30:{authored:{Flags:[flags,0]},effects}},
    effects:{40:{type:0,assetFormat:"m2",fileDataID:500,alpha:1,speed:0,scale:base,authored}}};
  return readVisuals(raw,readPull(raw),catalog,(_,clip)=>clip===0?500:undefined);
}

test("a caster base burst keeps the kit's distinct sizes across form changes",()=>{
  const sizes=[2,2.25,Math.fround(1.6)];
  const rows=replay(sizes,{start:"Impact"});
  assert.deepEqual(rows.map(v=>v.scaleRange),sizes.map(s=>[.5,s]));
  for(const [host,bone] of [[1,1],[3,1],[2,2.3],[.999,7]]) {
    for(const v of rows) {
      const live=attachmentScale(v,[0,-bone,0],host)*host*bone;
      const historical=attachmentScale(v,[0,0,host*bone])*host*bone;
      assert.ok(Math.abs(live-v.scale)<1e-6 && Math.abs(historical-live)<1e-6);
    }
  }
  assert.deepEqual(replay(sizes,{start:"Impact"}),rows);
});

test("cast bursts preserve the combined scale once and retain the original floor",()=>{
  const rows=replay([.25,1,1.5,1.501,3,5]);
  assert.deepEqual(rows.map(v=>v.scaleRange),[[.25,1.5],[.5,1.5],[.5,1.5],[.5,1.501],[.5,3],[.5,5]]);
  const [v]=replay([4],{base:2,authored:{MinAllowedScale:0x3f800000,MaxAllowedScale:0x40400000}});
  assert.deepEqual(v.scaleRange,[1,4]);
  assert.equal(attachmentScale(v,[.5,0,0]),4);
  assert.equal(attachmentScale(v,[.125,0,0]),8);
  assert.equal(attachmentScale(v,[4,0,0]),1);
});

test("victim hits, windups, other joints and explicit effect sizes keep their limits",()=>{
  for(const options of [{start:"Impact",target:"Target"},{target:"Target"},{start:"Precast Start"},
      {attachment:21},{attachment:-1},{base:2},{variation:0x3e000000}]) {
    const [v]=replay([3],options);
    assert.deepEqual(v.scaleRange,[.5,1.5],JSON.stringify(options));
  }
  assert.deepEqual(replay([3],{flags:0x20000})[0].scaleRange,[1.5,1.5]);
  assert.deepEqual(replay([3],{authored:{...bounds,MinAllowedScale:bounds.MaxAllowedScale}})[0].scaleRange,[1.5,1.5]);
  assert.deepEqual(replay([.25],{start:"Impact"})[0].scaleRange,[.25,.375]);
});
