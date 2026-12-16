import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readCues, animationAt } from "../src/cues.ts";
import { compileTrack } from "../src/track.ts";
import { stationarySummons } from "../src/stationary.ts";

const sequences = [{id:145, duration:4634, variation:0}, {id:153, duration:2934, variation:0}];
function prepare(options: {lifetime?:number;walk?:boolean; condition?:boolean; noPosition?:boolean; interrupted?:boolean} = {}) {
  const raw = {
    gameVersion:"forever", fight:{id:5,startTime:0,endTime:11000},
    actors:[{type:"NPC",id:2,gameID:33}],
    events:[
      {type:"summon", targetID:2, targetInstance:6, timestamp:1000, abilityGameID:71},
      {type:"begincast", sourceID:2, sourceInstance:6, timestamp:1020, abilityGameID:72},
      ...(options.interrupted ? [{type:"interrupt",targetID:2,targetInstance:6,timestamp:1200}] : []),
      {type:"cast", sourceID:2, sourceInstance:6, timestamp:6000, abilityGameID:72,
        resourceActor:1, x:options.noPosition ? undefined : -400, y:500},
    ],
  };
  const catalog = {
    source:{product:"wowf"},
    spells:{71:{durationMs:options.lifetime??10000,castMs:0,visuals:[]},72:{castMs:5000, visuals:[{id:12,difficulty:0,conditions:[]}]}},
    visuals:{12:{events:[
      {start:"Precast Start",target:"Caster",delay:0,kit:31},
      {start:"Cast",target:"Caster",delay:0,kit:32},
    ]}},
    kits:{31:{animations:[{AnimKitID:50}]},32:{animations:[{AnimKitID:0,LoopAnimID:153}]}},
    referenceDefinitions:{tables:{
      AnimKit:{rows:{50:{ID:50}}},
      AnimKitSegment:{rows:{80:{ParentAnimKitID:50,AnimKitConfigID:1,AnimID:145,
        StartCondition:options.condition ? 2 : 0,Speed:1,LoopToSegmentIndex:-1}}},
      AnimKitConfigBoneSet:{rows:{1:{ParentAnimKitConfigID:1,AnimKitBoneSetID:0}}},
    }},
  };
  const appearances = [{id:2,instance:6,entry:33,forms:[],base:{entry:33,displayID:1,modelID:2,
    fileDataID:3,textures:[],scale:1,alpha:255,source:"catalog" as const,extraDisplayID:0,bakeFileDataID:0}}];
  const pull = readPull(raw), cues = readCues(raw,pull,catalog);
  const count = stationarySummons(raw.events,pull,appearances,cues,catalog,
    (_,id) => options.walk && id===4 ? 500 : sequences.find(s=>s.id===id)?.duration);
  const track = pull.units[0].track;
  return {count,track,at:compileTrack(track,true),cues};
}

test("a single observed release anchors the summon past the burst until the client duration expires", () => {
  const {count,track,at,cues} = prepare();
  assert.equal(count,1);
  assert.equal(track.samples.length,1);
  assert.deepEqual(track.stationary,{start:1000,begin:1020,cast:6000,end:11000,spell:72,summon:71});
  assert.equal(at(999).kind,"unknown");
  assert.deepEqual(at(1000),{kind:"interpolated",stationary:true,x:5,y:4,facing:null,t:1000,vx:0,vy:0});
  assert.equal(at(6000).kind,"observed");
  assert.equal(at(8933).kind,"interpolated");
  assert.equal(at(8934).kind,"interpolated");
  assert.equal(animationAt(cues,8934,sequences),undefined);
  assert.equal(at(10999).kind,"interpolated");
  assert.equal(at(11000).kind,"unknown");
  assert.equal(prepare({lifetime:8000}).at(9000).kind,"unknown");
  assert.equal(prepare({lifetime:20000}).track.stationary?.end,11000);
  assert.deepEqual(animationAt(cues,6020,sequences),{id:153,elapsed:20});
  assert.deepEqual(animationAt(cues,1040,sequences),{id:145,elapsed:20});
  assert.equal(animationAt(cues,5950,sequences),undefined);
});

test("unknown positions, interrupts, mobile models and conditional kits are never extended", () => {
  for (const opts of [{lifetime:0},{lifetime:-1},{lifetime:5000},{walk:true},{noPosition:true},{condition:true},{interrupted:true}]) {
    const {count,at,track} = prepare(opts);
    assert.equal(count,0);
    assert.equal(track.stationary,undefined);
    assert.equal(at(2000).kind,"unknown");
  }
});
