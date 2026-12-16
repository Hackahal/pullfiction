import test from "node:test";
import assert from "node:assert/strict";
import {reportCooldowns,playerTimers,visibleTimerRows} from "../src/report-cooldowns.ts";
import {recoveryAt,recoveryHistory,recoverySpans} from "../src/cooldowns.ts";
import type {Combat} from "../src/hud-combat.ts";
import type {Chapter} from "../src/raid.ts";

const pull:Chapter={id:2,start:10000,duration:5000,kind:"Wipe",title:"Boss"};
const spells:Combat["spells"]={
  1:{name:"Vanish",cooldown:{recoveryMs:300000,categoryMs:0}},
  2:{name:"Long",cooldown:{recoveryMs:0,category:1,categoryMs:9000}},
  3:{name:"Short",cooldown:{recoveryMs:0,category:1,categoryMs:1000}},
  4:{name:"Both",cooldown:{recoveryMs:8000,category:1,categoryMs:9000}},
  5:{name:"Charge",cooldown:{recoveryMs:6000,categoryMs:0,chargeCategory:1}},
  6:{name:"Swing"},
};

test("report index rejects synthetic casts and preserves unowned times and unplayable pulls",()=>{
  const actors=[{id:1,type:"Player"},{id:2,type:"NPC"}];
  const cast={type:"cast",timestamp:10020,sourceID:1,abilityGameID:1};
  const events=[{...cast,timestamp:14000},cast,{...cast,fight:2},{...cast,fight:9},
    {...cast,isFake:true},{...cast,fake:true},{...cast,sourceID:2},{...cast,type:"begincast"},
    {...cast,abilityGameID:6},{...cast,timestamp:9000,fight:2},
    {...cast,abilityGameID:undefined,ability:{guid:2},timestamp:8000,fight:1}];
  const data=reportCooldowns({actors,events},[{...pull,id:1,start:6000,reason:"missing map"},pull],id=>spells[id]);
  assert.deepEqual(data.players,{1:[[8000,2,1],[9000,1,0],[10020,1,0],[10020,1,2],[10020,1,0],[14000,1,2]]});
  assert.deepEqual(data.spells,{1:spells[1],2:spells[2]});
});

test("pull counts, exact clock boundaries and event links survive added context in both directions",()=>{
  const data=playerTimers([[0,6],[100,1],[5000,6]],spells,pull,
    [[5000,1,1],[10000,1,1],[10100,1,2],[15000,1,3],[16000,1,3],[17000,2,3]]);
  const track=data.book.get(1)!;
  assert.deepEqual(track.uses.map(u=>[u.at,u.fight]),[[-5000,1],[100,undefined],[6000,3]]);
  assert.equal(track.uses[1].index,1);
  assert.deepEqual([...data.localCounts],[[6,2],[1,1]]);
  assert.deepEqual(visibleTimerRows(data).map(t=>t.spell),[6,1]);
  assert.deepEqual(visibleTimerRows(data,true).map(t=>t.spell),[6,1,2]);
  assert.equal(recoveryAt(data.book.get(2)!,5000).remaining,undefined);
  assert.equal(recoveryAt(track,100).remaining,300000);
  assert.equal(recoveryAt(track,99).remaining,294901);
  const uses=recoveryHistory(data.book,track);
  assert.equal(uses[1].gap,5100);
  assert.equal(uses[1].earlier,294900);
});

test("only unexpired, supported sources carry and newer categories supersede older ones",()=>{
  const result=playerTimers([],spells,pull,[[4000,2,1],[6000,4,1],[8100,5,0],[9000,3,0]]);
  assert.deepEqual([...result.carried],[4]);
  assert.equal(recoveryAt(result.book.get(4)!,0).remaining,4000);
  assert.equal(recoveryAt(result.book.get(3)!,0).remaining,0);
  assert.equal(recoveryAt(result.book.get(5)!,0).uncertain,true);
  const same=playerTimers([],spells,pull,[[9001,3,1],[9001,2,1]]);
  assert.deepEqual(same.carried,new Set([2,3]));
  assert.equal(recoveryAt(same.book.get(2)!,0).ambiguous,true);
  const overlapping=playerTimers([],spells,pull,[[8000,4,1],[9000,2,1]]);
  assert.deepEqual(overlapping.carried,new Set([4,2]));
  assert.equal(recoveryAt(overlapping.book.get(4)!,0).source?.spell,2);
});

test("recovery rows stop at the next release and retain the uncropped estimate and provenance",()=>{
  const {book}=playerTimers([[500,1],[1800,1],[2000,3]],spells,pull,[[8000,1,1],[9000,4,0],[9500,5,0],[16000,1,3]]);
  const rows=recoverySpans(book.get(1)!,5000);
  assert.deepEqual(rows.map(r=>[r.t,r.end,r.estimate,r.cut,r.source.fight]),[
    [0,500,298000,true,1],[500,1800,300500,true,undefined],[1800,5000,301800,false,undefined]
  ]);
  assert.deepEqual(recoverySpans(book.get(5)!,5000),[]);
  // The short category timer supersedes part of the estimate. The individual
  // timer still belongs to the prior cast and lasts past the pull end.
  assert.deepEqual(recoverySpans(book.get(4)!,5000).map(r=>[r.t,r.end,r.estimate,r.source.spell]),[
    [0,2000,8000,4],[2000,5000,7000,4]
  ]);
  const single=playerTimers([[500,3],[2000,3]],spells,pull);
  assert.deepEqual(recoverySpans(single.book.get(3)!,5000).map(r=>[r.t,r.end,r.cut]),[
    [500,1500,false],[2000,3000,false]
  ]);
});
