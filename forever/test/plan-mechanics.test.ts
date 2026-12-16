import test from "node:test";
import assert from "node:assert/strict";
import {combatIndex} from "../src/hud-combat.ts";
import {auraLedger} from "../src/aura-ledger.ts";
import {resolveTiming,trimRule,ruleForUnit,type Evidence,type Rule} from "../src/plan-timing.ts";
import {readStrategy,newLayer} from "../src/plan-document.ts";
import {canRelease,reviewContext} from "../src/plan-review.ts";
import {timingOptions} from "../src/hud-timing.ts";
import type {RecordEvent} from "../src/evidence.ts";
const row=(timestamp:number,type:string,sourceID=3,targetID=3,abilityGameID=20):RecordEvent=>
  ({timestamp,type,sourceID,targetID,abilityGameID});
const kick=(t:number)=>({...row(t,"interrupt",1,3,44),extraAbilityGameID:20});
const clear=(t:number,id=1)=>({...row(t,"dispel",2,id,55),extraAbilityGameID:20,isBuff:false});
const raid={kind:"raid"} as const,boss={kind:"boss",entry:901} as const;
const channel:Rule={title:"Stream",trigger:{kind:"channel",subject:boss,spell:20}};
const interrupt:Rule={title:"Stream",trigger:{kind:"interrupt",subject:boss,spell:20,duration:2000}};
const debuff:Rule={title:"Disease",trigger:{kind:"debuff",subject:raid,spell:20}};
const dispel:Rule={title:"Disease",trigger:{kind:"dispel",subject:raid,spell:20,duration:2000}};
function build(events:RecordEvent[]){
  const combat=combatIndex(events,0,20000,{1:"Lark",2:"Skye",3:"Boss"},new Set([1,2,3]),
    id=>id===20?{name:"Stream",channel:true,castMs:1000,durationMs:6000}:undefined);
  return {scene:{duration:20000,fight:1,units:[{id:3,type:"NPC",entry:901,instance:1}]},
    raid:{chapters:[{id:1,start:0,duration:20000}]},
    stats:{bosses:[{id:3,name:"Boss",hp:[]}],actors:[{id:1,name:"Lark",deaths:[]},{id:2,name:"Skye",deaths:[]}],combat}} as unknown as Evidence;
}
const spans=(r:Rule,e:Evidence)=>resolveTiming(r,e).windows.map(w=>[w.start,w.end]);
test("review hands off a portable unit identity, never an ambiguous report ID",()=>{
  const e=build([row(10,"cast"),kick(700),row(1000,"applydebuff",3,1)]);
  assert.deepEqual(ruleForUnit(e,3,20,"channel"),channel);
  assert.deepEqual(ruleForUnit(e,3,20,"interrupt")?.trigger,{kind:"interrupt",spell:20,subject:boss,duration:5000});
  assert.deepEqual(ruleForUnit(e,1,20,"debuff")?.trigger,{kind:"debuff",spell:20,subject:{kind:"player",name:"Lark"}});
  e.stats.actors[1].name="Lark";
  assert.equal(ruleForUnit(e,1,20,"debuff"),undefined);
  assert.equal(ruleForUnit(e,400,20,"debuff"),undefined);
});
test("channel links separate initiation, windup interrupts, channel interrupts and unobserved endings",()=>{
  const e=build([row(0,"begincast"),kick(500),row(1000,"begincast"),row(2000,"cast"),row(8000,"removebuff"),
    row(9000,"begincast"),row(10000,"cast"),kick(11500),row(13000,"cast")]);
  const cast:Rule={title:"Stream",trigger:{kind:"cast",subject:boss,spell:20}};
  assert.deepEqual(spans({...cast,until:interrupt},e),[[0,500]]);
  assert.deepEqual(spans({...cast,until:channel},e),[[1000,2000],[9000,10000]]);
  assert.deepEqual(spans(channel,e),[[2000,8000],[10000,11500]]);
  assert.equal(resolveTiming(channel,e).skipped,1);
  assert.deepEqual(spans({...channel,until:interrupt},e),[[10000,11500]]);
  assert.deepEqual(spans({...channel,until:interrupt,occurrence:1},e),[]);
  assert.deepEqual(spans(interrupt,e),[[500,2500],[11500,13500]]);
  const layer={...newLayer("Stack"),rule:{...channel,lead:500}};
  assert(canRelease(layer));
  assert.equal(resolveTiming(layer.rule,e).windows[0].release,2000);
  assert.deepEqual(timingOptions(e,[{actor:3,spell:20,mode:"channel"}]).filter(c=>c.group.startsWith("Pinned")).map(c=>c.rule.trigger.kind),["channel"]);
});
test("stack loss cannot close an until-dispelled layer and expiration cannot borrow another actor's dispel",()=>{
  const events=[row(0,"applydebuff",3,1),row(100,"applydebuff",3,2),{...row(200,"applydebuffstack",3,1),stack:2},
    {...row(250,"removedebuffstack",3,1),stack:1},clear(250),row(400,"removedebuff",3,2),row(600,"removedebuff",3,1),clear(601)];
  const e=build(events);
  assert.deepEqual(spans({...debuff,until:dispel},e),[[0,600]]);
  assert.deepEqual(spans({title:"Stack",trigger:{kind:"debuff",subject:raid,spell:20,stacks:2,untilDispel:true}},e),[[200,600]]);
  assert.deepEqual(spans(dispel,e),[[250,2250],[601,2601]]);
  const ledger=auraLedger({events,fight:1,start:0,duration:20000,players:{1:true,2:true},owners:{}},e.stats);
  assert.deepEqual(ledger.effects.get("20/1")?.runs.map(r=>r.aura.dispelled),["adjacent",undefined]);
});
test("portable two-event window pairs by player before offsets and fails an unobserved end check",()=>{
  const e=build([row(10,"applydebuff",3,1),row(50,"applydebuff",3,2),row(80,"cast",2,3,50),row(200,"cast",1,3,50),
    row(1000,"applydebuff",3,1)]);
  const rule:Rule={...debuff,lead:20,tail:100,until:{title:"Clean",trigger:{kind:"release",subject:raid,spell:50,duration:250}}};
  assert.deepEqual(spans(rule,e),[[0,300],[30,180],[980,20000]]);
  const layer={...newLayer("Stack"),rule};
  const observe=reviewContext(e,()=>{throw Error("unexpected pose lookup");},new Map());
  const checks=observe(layer,{start:0,end:0,note:"",point:[0,0,0],radius:5,assignment:{who:{kind:"affected"},check:"end"}});
  assert.equal(checks[2].reason,"End unobserved");
  assert.equal(checks[1].readings[0].name,"Skye");
});
test("boundary triggers survive a plan round trip and reject invalid or nested definitions",()=>{
  const layer={...newLayer("Kick"),rule:{...channel,until:interrupt}};
  const doc={map:2981,encounter:3347,name:"Example",version:3,layers:[layer]};
  const read=(until:unknown)=>readStrategy(JSON.stringify({...doc,layers:[{...layer,rule:{...channel,until}}]}),2981,3347);
  assert.deepEqual(read(interrupt),doc);
  for(const end of [null,{title:"bad",trigger:{kind:"always"}},{...interrupt,trigger:{...interrupt.trigger,duration:-1}},
    {...interrupt,trigger:{...interrupt.trigger,untilDispel:true}},{...interrupt,until:debuff}])assert.throws(()=>read(end));
});
test("linked trim uses seconds shared across occurrences and preserves the shortest event",()=>{
  const windows=[{start:1000,end:7000},{start:9000,end:9629}];
  const shorter=trimRule(channel,windows,"start",2000);
  assert.equal(shorter.lead,-500);
  assert.equal(trimRule(shorter,windows,"end",2974).tail,3000);
  assert.equal(trimRule(channel,windows,"start",-553).lead,600);
  assert.equal(trimRule(channel,windows,"end",17),channel);
  assert.equal(channel.lead,undefined);
});
