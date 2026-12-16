import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,validRule} from "../src/plan-document.ts";
import {defaultLink,linkEnd,canFollow,setFollowing} from "../src/plan-link.ts";
import {resolveTiming,ruleForUnit,trimRule,type Evidence,type Rule} from "../src/plan-timing.ts";

function pull(id:number,starts:number[]):Evidence{
  return {
    scene:{fight:56,duration:135000,units:[{type:"NPC",id,entry:77}]},
    raid:{chapters:[]},stats:{actors:[],bosses:[{id,name:"Elder",hp:[[0,100,100],[12000,69,100]]}],
      combat:{names:{[id]:"Elder"},spells:{1289129:{name:"Hurricane"}},units:{[id]:{
        casts:starts.map(start=>({spell:1289129,start,end:start+3000,outcome:"cast"})),auras:[],releases:[]}}}}
  } as unknown as Evidence;
}
const a=pull(26,[30347,63732,97085]);
const cast=ruleForUnit(a,26,1289129,"cast")!;
const link=defaultLink(cast);

test("one cast link recalculates both edges after a roster and timing change",()=>{
  assert.equal(cast.lead,undefined);
  assert.deepEqual(resolveTiming(link,a).windows.map(w=>[w.start,w.end]),[[27347,33347],[60732,66732],[94085,100085]]);
  const b=pull(61,[1000,43000,83000,123000]);
  const {windows}=resolveTiming(link,b);
  assert.deepEqual(windows.map(w=>[w.start,w.end]),[[0,4000],[40000,46000],[80000,86000],[120000,126000]]);
  const moved=trimRule(link,windows,"start",-1200);
  assert.equal(moved.lead,4200);
  assert.deepEqual(resolveTiming(moved,b).windows.map(w=>w.start),[0,38800,78800,118800]);
  assert.match(resolveTiming(link,pull(62,[])).reason!,/No matching event/);
});
test("alternate casts persist in a portable plan and do not silently combine with a single occurrence",()=>{
  const layer=newLayer("Spread");
  layer.rule={...link,everyOther:true};
  const source={version:3,map:123,encounter:44,name:"Council",layers:[layer]};
  const roundTrip=readStrategy(JSON.stringify(source),123,44).layers[0].rule;
  assert.deepEqual(resolveTiming(roundTrip,a).windows.map(w=>w.start),[27347,94085]);
  layer.rule.everyOther="even";
  const back=readStrategy(JSON.stringify(source),123,44).layers[0].rule;
  assert.deepEqual(resolveTiming(back,pull(61,[1000,43000,83000,123000])).windows.map(w=>w.start),[40000,120000]);
  assert.equal(validRule({...back,occurrence:1}),false);
  assert.equal(validRule({...roundTrip,occurrence:2}),false);
  assert.equal(validRule({...roundTrip,everyOther:2} as unknown as Rule),false);
});
test("dropping the end on a cast uses its start, without mutating the source phase",()=>{
  const health:Rule={title:"Health",phase:"Burn",tail:1000,trigger:{kind:"health",entry:77,from:70,to:0}};
  const pair=linkEnd(health,link);
  assert.equal(pair.phase,undefined);assert.equal(pair.tail,undefined);
  assert.equal(health.phase,"Burn");assert.equal(health.tail,1000);
  assert.equal(validRule(pair),true);
  assert.deepEqual(resolveTiming(pair,a).windows.map(w=>[w.start,w.end]),[[12000,30347]]);
  assert.equal(resolveTiming(pair,pull(99,[2000])).windows[0].open,true);
});
test("player aura placement leaves explicitly assigned anchors intact",()=>{
  const layer=newLayer("Spread");
  layer.rule={title:"Debuff",trigger:{kind:"debuff",subject:{kind:"raid"},spell:17}};
  assert.equal(canFollow(layer.rule),true);assert.equal(canFollow(link),false);
  layer.marks=[{start:0,end:0,note:"Spread",point:[1,2,3]},{start:0,end:0,note:"Tank",point:[3,2,1],anchor:{kind:"player",name:"Tank"}}];
  setFollowing(layer,true);
  assert.deepEqual(layer.marks[0].anchor,{kind:"affected"});
  setFollowing(layer,false);
  assert.equal(layer.marks[0].anchor,undefined);
  assert.deepEqual(layer.marks[1].anchor,{kind:"player",name:"Tank"});
});
test("mechanic defaults keep the natural end and distinguish instants from casts",()=>{
  const subject={kind:"boss",entry:77} as const;
  const kick=defaultLink({title:"Kick",trigger:{kind:"interrupt",subject,spell:4,duration:5000}});
  assert.equal(kick.trigger.kind==="interrupt"&&kick.trigger.duration,3000);
  assert.equal(defaultLink({title:"Add",trigger:{kind:"add",entry:12}}).lead,3000);
  assert.equal(defaultLink({title:"Marker",trigger:{kind:"marker",icon:1}}).lead,undefined);
  assert.equal(defaultLink({...cast,phase:"Burn"}).lead,undefined);
});
