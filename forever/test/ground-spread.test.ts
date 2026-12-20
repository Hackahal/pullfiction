import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4,Vector3} from "three";
import {barrowEffects} from "../src/barrow-effects.ts";
import {applyLocal} from "../src/effects.ts";
import type {Visual} from "../src/spell-visuals.ts";

const shard={effect:56548,attachment:-1,flags:0,positioner:0,delay:0,scale:.3,offset:[0,0,0]};
const rows=[
  [633077,3244503859,1092616192],[633078,1094713344,1092616192],
  [633079,1092616192,3242511565],[633080,3229614080,3242616422],
  [644969,3246496154,1095761920],[644970,1097859072,1096810496],
  [644971,1095761920,3245657293],[644972,3235905536,3246601011]
].map(([id,x,y])=>({...shard,id,authored:{AnimKitID:37837,OffsetVariation:[x,y,0]}}));

function place(parts:object[],timestamp=1000,pool=false) {
  const boss={entry:pool?259911:259867,id:1,instance:1,type:"NPC",track:{breaks:[],samples:[
    {t:timestamp,x:30,y:20,facing:1}]}};
  const pull={map:3052,units:[boss],players:new Set(),duration:10000,startTime:0} as unknown as Parameters<typeof barrowEffects>[0];
  const catalog={source:{buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"},
    spells:{1309064:{visuals:[{id:188365}]},1297898:{durationMs:6000}},
    visuals:{188365:{events:[{start:"Cast",end:"One-Shot",target:"Area",kit:272951,delay:0,maxDelay:0}]}},
    kits:{[pool?268019:272951]:{effects:parts}},
    effects:{56548:{fileDataID:332869,assetFormat:"m2",alpha:1}}};
  const out:Visual[]=[];
  barrowEffects(pull,[{type:"cast",timestamp,sourceID:1,abilityGameID:pool?1297898:1304936}],catalog,out,()=>1000);
  return out;
}

test("Furious Smash spreads all eight signed XY rows once in ground yards",()=>{
  const fixed={...shard,id:632976,offset:[-7.2,10,0],authored:{AnimKitID:37837}};
  const parts=[...rows,fixed],snapshot=structuredClone(parts);
  const out=place(parts);
  assert.equal(out.length,9);
  assert.deepEqual(out[8].offset,fixed.offset);
  const offsets=out.slice(0,8).map(v=>v.offset);
  assert.equal(new Set(offsets.map(o=>JSON.stringify(o))).size,8);
  for(const [i,v] of out.slice(0,8).entries()){
    const [dx,dy]=new Float32Array(new Uint32Array(rows[i].authored.OffsetVariation).buffer);
    const [x,y,z]=v.offset!;
    assert.ok(x/dx>0 && x/dx<1 && y/dy>0 && y/dy<1 && x/dx!==y/dy);
    assert.equal(z,0);
    const m=new Matrix4().makeTranslation(30,20,3);
    applyLocal(v,m);
    m.scale(new Vector3().setScalar(v.scale));
    assert.deepEqual(m.elements.slice(12,15),[30+x,20+y,3]);
  }
  assert.notDeepEqual(place(rows,2000).map(v=>v.offset),offsets);
  assert.deepEqual(place(rows.toReversed()).reverse().map(v=>v.offset),offsets);
  assert.deepEqual(place(parts),out);
  assert.deepEqual(parts,snapshot);
});

test("another planted kit keeps one placement across birth, hold and decay",()=>{
  const part={...shard,id:42,authored:{OffsetVariation:[0x40000000,0x40000000,0]}};
  const out=place([part],1000,true);
  assert.deepEqual(out.map(v=>v.animation),[0,158,159]);
  assert.ok(out[0].offset);
  for(const v of out)assert.deepEqual(v.offset,out[0].offset);
});

test("skip unsupported placement, malformed words and vertical variation",()=>{
  const row=rows[0];
  for(const change of [{attachment:19},{flags:32},{positioner:1},{id:undefined}])
    assert.equal(place([{...row,...change}])[0].offset,undefined);
  for(const words of [null,1,[1,2],[0,0,0],[0x40000000,0,0],[0x40000000,0x40000000,1],
    ...[1,-1,.25,"1073741824",0x100000000,0x7f800000,0x7fc00000].map(x=>[x,0x40000000,0])])
    assert.equal(place([{...row,authored:{...row.authored,OffsetVariation:words}}])[0].offset,undefined);
  assert.deepEqual(place([{...row,offset:[0,0,5]}])[0].offset,[0,0,5]);
});
