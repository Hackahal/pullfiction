import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,validRule,type Layer,type Mark} from "../src/plan-document.ts";
import {timingOptions} from "../src/hud-timing.ts";
import {combatIndex} from "../src/hud-combat.ts";
import {handout} from "../src/plan-handout.ts";
import {copyMarks} from "../src/plan-selection.ts";
import {resolveTiming,windowContains,type Evidence,type Rule,type Window} from "../src/plan-timing.ts";
import {aimAtEvent,atPlayhead,byMechanic,destinationAt,eventOwners,fightEvents,groupEvents,nearestEvent,planMoments} from "../src/plan-events.ts";
import {eventTime,layerMoments,layerPresence,layerTransfer,suggestedLayerName} from "../src/plan-layers.ts";

const boss={kind:"boss",entry:901} as const;
const slam:Rule={title:"Slam",trigger:{kind:"cast",spell:77,subject:boss}};
const source={rule:slam,group:"Boss"};
function data(){
  return {
    scene:{fight:1,duration:60000,units:[{id:2,type:"NPC",entry:901,instance:1}]},
    raid:{chapters:[{id:1,start:0,duration:60000}]},
    stats:{bosses:[{id:2,name:"Boss"}],actors:[],combat:{names:{2:"Boss"},units:{2:{auras:[],releases:[],casts:[
      {start:1200,end:3200,spell:77,outcome:"cast"},
      {start:17000,end:20000,spell:77,outcome:"cast"},
      {start:30000,end:30000,spell:77,outcome:"unknown"},
      {start:42000,end:44000,spell:77,outcome:"interrupt"}
    ]}}}}
  } as unknown as Evidence;
}
const point=(start=0,end=0,note="Stack"):Mark=>({point:[1,2,3],start,end,note});
const make=(name:string,rule:Rule,marks=[point()]):Layer=>({...newLayer(name),marks,rule});
const clips:Rule={title:"Clips",trigger:{kind:"clips"}};

const fixate:Rule={title:"Fixate",trigger:{kind:"debuff",subject:{kind:"raid"},spell:80}};
const throughDispel:Rule={...fixate,until:{title:"Cleanse",trigger:{kind:"dispel",subject:{kind:"raid"},spell:80,duration:3000}}};
function applications(...rows:[at:number,actor:number,dispelled:boolean,source?:number][]){
  const e=data();
  e.stats.combat.spells={77:{name:"Slam"},80:{name:"Fixate"}};
  e.stats.actors=[{id:3,name:"Tank"},{id:4,name:"Healer"}] as Evidence["stats"]["actors"];
  for(const actor of e.stats.actors)actor.deaths=[];
  for(const id of [3,4])e.stats.combat.units[id]={auras:[],casts:[],releases:[]};
  for(const [at,actor,dispelled,source=2] of rows){
    e.stats.combat.units[actor].auras.push({spell:80,harmful:true,source,start:at,end:at+2500,changes:[],refresh:[],
      first:"apply",last:"remove",...(dispelled?{dispelled:"exact" as const}:{})});
  }
  return e;
}
const debuffs=(e:Evidence)=>fightEvents([{rule:fixate,group:"Raid"}],e);

for(const count of [2,3])test("a dispel exception stays on the second application out of "+count,()=>{
  const e=applications([5000,3,false],[15000,3,true]);
  if(count===3)e.stats.combat.units[3].auras.push({...e.stats.combat.units[3].auras[1],start:25000,end:27500});
  const events=debuffs(e),shared=make("Shared",{...throughDispel,lead:750,tail:250});
  const before=structuredClone(shared);
  const aim=aimAtEvent(events[1],false,shared.rule,e);
  assert.deepEqual(aim.windows.map(w=>[w.start,w.end,w.actor]),[[14250,17750,3]]);
  assert.equal(aim.layer.rule.occurrence,1);
  assert.ok(validRule(aim.layer.rule));
  const saved=JSON.parse(JSON.stringify(aim.layer.rule));
  assert.deepEqual(resolveTiming(saved,e).windows.map(w=>eventTime(saved,w)),[15000]);
  const owners=eventOwners(events,[shared,aim.layer],new Map([shared,aim.layer].map(l=>[l,resolveTiming(l.rule,e).windows])));
  assert.deepEqual(owners.get(events[1].key),[shared,aim.layer]);
  assert.equal(owners.has(events[0].key),false);
  assert.deepEqual(shared,before);
  const all=aimAtEvent(events[1],true,saved,e);
  assert.equal(all.layer.rule.occurrence,undefined);
  assert.deepEqual(all.windows.map(w=>eventTime(all.layer.rule,w)),count===3?[15000,25000]:[15000]);
});

test("simultaneous applications have distinct owners and an ineligible target cannot borrow another player's dispel",()=>{
  const e=applications([5000,3,false],[5000,4,true]);
  const events=debuffs(e);
  const first=make("Odd",{...fixate,everyOther:true}),second=make("Even",{...fixate,everyOther:"even"});
  const shared=make("Both",fixate),dispelled=make("Dispelled",throughDispel);
  const layers=[first,second,shared,dispelled];
  const owners=eventOwners(events,layers,new Map(layers.map(l=>[l,resolveTiming(l.rule,e).windows])));
  assert.deepEqual(owners.get(events[0].key),[first,shared]);
  assert.deepEqual(owners.get(events[1].key),[second,shared,dispelled]);
  const rejected=aimAtEvent(events[0],false,dispelled.rule,e);
  assert.ok(rejected.error);
  assert.deepEqual(rejected.windows,[]);
  assert.equal(rejected.layer.marks.length,0);
  const matched=aimAtEvent(events[1],false,dispelled.rule,e);
  assert.equal(matched.layer.rule.occurrence,1);
  assert.deepEqual(matched.windows.map(w=>w.actor),[4]);
});

test("automatic debuffs retain hostile sources through selection, a saved handout and replay",()=>{
  const e=applications([1000,3,false,3],[2000,3,false,2],[3000,4,false,6]);
  e.stats.enemies=[{id:6}] as Evidence["stats"]["enemies"];
  const catalog=timingOptions(e,[],true).filter(c=>c.rule.trigger.kind==="debuff");
  const events=fightEvents(catalog,e,[fixate]);
  assert.deepEqual(events.map(i=>i.at),[2000,3000]);
  const aim=aimAtEvent(events[1],true,events[1].rule,e);
  const doc=handout({version:3,name:"Test",map:1,encounter:1,layers:[aim.layer]},new Set(),true,[],true).doc;
  assert.deepEqual(resolveTiming(doc.layers[0].rule,e).windows.map(w=>w.start),[2000,3000]);
  const advanced=timingOptions(e,[]).find(c=>c.rule.trigger.kind==="debuff"&&c.rule.trigger.subject.kind==="raid")!;
  assert.deepEqual(resolveTiming(advanced.rule,e).windows.map(w=>w.start),[1000,2000,3000]);
  const legacy=make("Existing plan",advanced.rule);
  const owners=eventOwners(events,[legacy],new Map([[legacy,resolveTiming(legacy.rule,e).windows]]));
  assert.deepEqual(owners.get(events[0].key),[legacy]);
  assert.equal(aimAtEvent(events[0],false,legacy.rule,e).layer.rule.occurrence,2);
  assert.equal(validRule({...slam,trigger:{...slam.trigger,hostileOnly:true}} as Rule),false);
  assert.equal(validRule({...fixate,trigger:{...fixate.trigger,hostileOnly:"true"}} as unknown as Rule),false);
});

test("two sources hitting one player at the same instant remain distinct after filtering",()=>{
  const e=applications([5000,3,false,3],[5000,3,true,2]);
  const events=debuffs(e);
  const shared=make("Dispelled",throughDispel);
  const owners=eventOwners(events,[shared],new Map([[shared,resolveTiming(shared.rule,e).windows]]));
  assert.equal(owners.has(events[0].key),false);
  assert.deepEqual(owners.get(events[1].key),[shared]);
  assert.ok(aimAtEvent(events[0],false,shared.rule,e).error);
  assert.equal(aimAtEvent(events[1],false,shared.rule,e).layer.rule.occurrence,1);
});

test("a release without a windup stays available alongside a confirmed cast of the same spell",()=>{
  const e=data();
  e.stats.combat=combatIndex([
    {type:"begincast",timestamp:1000,sourceID:2,abilityGameID:77},
    {type:"cast",timestamp:3200,sourceID:2,abilityGameID:77},
    {type:"cast",timestamp:8000,sourceID:2,abilityGameID:77},
  ],0,60000,{2:"Boss"},new Set([2]));
  const release:Rule={title:"Slam",trigger:{kind:"release",subject:boss,spell:77,duration:3000}};
  const events=fightEvents([{rule:release,group:"Boss"},source],e);
  assert.deepEqual(events.map(i=>[i.rule.trigger.kind,i.at,i.number]),[["cast",1000,1],["release",8000,2]]);
  assert.deepEqual(aimAtEvent(events[1],false,release,e).windows.map(w=>w.start),[8000]);
  e.stats.combat.units[2].casts[0].outcome="unknown";
  assert.deepEqual(fightEvents([source,{rule:release,group:"Boss"}],e).map(i=>i.at),[3200,8000]);
});

test("a cast accounts for just one release even when several share a timestamp and caster",()=>{
  const e=data();
  e.stats.combat.units[2].releases=[[3200,77],[3200,77],[3200,77]];
  const release:Rule={title:"Slam",trigger:{kind:"release",subject:boss,spell:77,duration:3000}};
  const events=fightEvents([source,{rule:release,group:"Boss"}],e).filter(i=>i.rule.trigger.kind==="release");
  assert.deepEqual(events.map(i=>i.number),[2,3]);
  const aim=aimAtEvent(events[1],false,release,e);
  assert.equal(aim.layer.rule.occurrence,3);
  const owners=eventOwners(events,[aim.layer],new Map([[aim.layer,aim.windows]]));
  assert.equal(owners.has(events[0].key),false);
  assert.deepEqual(owners.get(events[1].key),[aim.layer]);
});

test("pasting a selection that depends on an affected player rejects the whole batch before saving",()=>{
  const target=aimAtEvent(fightEvents([source],data())[0]).layer;
  const compatible=make("Raid aura",fixate,[]);
  for(const mark of [{...point(),anchor:{kind:"affected"}},{...point(),assignment:{who:{kind:"affected"}}}] as Mark[]){
    const clipboard=[point(),mark],before=structuredClone(clipboard);
    const paste=(layer:Layer)=>copyMarks([layer],clipboard.map(mark=>({mark,layer})),()=>3,[0,0],{layer,span:[0,1]});
    assert.equal(paste(target),undefined);
    assert.deepEqual(clipboard,before);
    assert.deepEqual(target.marks,[]);
    assert.equal(paste(compatible)?.length,2);
  }
});

test("choosing a fight event is a preview and the first drawing can use the exact or repeated spell",()=>{
  const e=data(),unmodified=structuredClone(source);
  const events=fightEvents([source],e);
  assert.deepEqual(events.map(i=>[i.number,i.at]),[[1,1200],[2,17000],[4,42000]]);
  const first=aimAtEvent(events[0]),last=aimAtEvent(events[2]),all=aimAtEvent(events[2],true);
  assert.deepEqual(first.layer.marks,[]);
  assert.equal(first.layer.rule.lead,3000);
  assert.equal(first.layer.name,"Slam #1");
  assert.equal(last.layer.rule.occurrence,4);
  assert.ok(validRule(last.layer.rule));
  assert.equal(all.layer.rule.occurrence,undefined);
  assert.deepEqual(resolveTiming(last.layer.rule,e).windows.map(w=>[w.start,w.end]),[[39000,44000]]);
  const windows=resolveTiming(all.layer.rule,e).windows;
  assert.equal(windows.length,3);
  assert.equal(windows[0].start,0);
  assert.equal(eventTime(all.layer.rule,windows[0]),1200);
  assert.ok(windows.every(w=>w.occurrence===undefined));
  assert.deepEqual(unmodified,source);
});

test("reopening an occurrence can edit a layer with custom offsets or create a separate exception",()=>{
  const e=data(),events=fightEvents([source],e);
  const shared=make("Main",{...slam,lead:6000,tail:800});
  const special=aimAtEvent(events[1]).layer;
  const layers=[shared,special,newLayer("Whole fight")];
  const resolved=new Map(layers.map(l=>[l,resolveTiming(l.rule,e).windows]));
  const owners=eventOwners(events,layers,resolved);
  assert.deepEqual(events.map(event=>owners.get(event.key)?.map(l=>l.name)),[["Main"],["Main","Slam #2"],["Main"]]);
  assert.equal(events[0].window?.start,0);
  assert.equal(shared.rule.lead,6000);
  assert.equal(special.rule.lead,3000);
});

test("a single-cast exception preserves the duration and offsets of the layer being edited",()=>{
  const e=data(),event=fightEvents([source],e)[1];
  const shared=make("Shared",{...slam,tail:800});
  const special=aimAtEvent(event,false,shared.rule,e);
  assert.deepEqual(special.windows.map(w=>[w.start,w.end]),[[17000,20800]]);
  assert.equal(special.layer.rule.occurrence,2);
  assert.equal(shared.rule.occurrence,undefined);
  assert.notEqual(shared.rule.trigger,special.layer.rule.trigger);
  const all=aimAtEvent(event,true,special.layer.rule,e);
  assert.equal(all.layer.rule.occurrence,undefined);
  assert.deepEqual(all.windows.map(w=>w.end),[4000,20800,44800]);
});

test("the one observed cast can stay exact or repeat on a later pull",()=>{
  const e=data(),later=data();
  e.stats.combat.units[2].casts.length=1;
  const [event]=fightEvents([source],e);
  assert.equal(event.count,1);
  const first=aimAtEvent(event,false,event.rule,e),all=aimAtEvent(event,true,first.layer.rule,e);
  assert.equal(first.layer.rule.occurrence,1);
  assert.equal(all.layer.rule.occurrence,undefined);
  assert.equal(resolveTiming(first.layer.rule,later).windows.length,1);
  assert.equal(resolveTiming(all.layer.rule,later).windows.length,3);
});

test("the arena offers encounter mechanics without storing a pull time, player actions or duplicate releases",()=>{
  const events=fightEvents([source,source,
    {group:"Boss",rule:{title:"Slam",trigger:{kind:"release",subject:boss,spell:77,duration:3000}}},
    {group:"Raid",rule:{title:"A player spell",trigger:{kind:"cast",subject:{kind:"raid"},spell:999}}},
    {group:"Boss",rule:{title:"Transformation",trigger:{kind:"buff",subject:boss,spell:91}}}
  ]);
  assert.deepEqual(events.map(event=>event.rule.title),["Slam","Transformation"]);
  assert.ok(events.every(e=>e.at===undefined&&e.window===undefined));
  const pending=aimAtEvent(events[0]);
  assert.equal(pending.all,true);
  assert.equal(pending.layer.rule.occurrence,undefined);
  const owners=eventOwners(events,[pending.layer],new Map());
  assert.deepEqual(owners.get(events[0].key),[pending.layer]);
});

test("the fight picker includes hostile debuffs on the raid and skips player cooldowns",()=>{
  const e=data();
  e.stats.combat.spells={77:{name:"Slam"},80:{name:"Fixate"},81:{name:"Personal cooldown"}};
  e.stats.actors=[{id:3,name:"Tank"}] as Evidence["stats"]["actors"];
  const aura={start:3120,end:6740,source:2,spell:80,harmful:true,changes:[],refresh:[],first:"apply" as const,last:"remove" as const};
  e.stats.combat.units[3]={casts:[],releases:[],auras:[aura,{...aura,source:3,spell:81}]};
  const catalog=timingOptions(e,[],true).filter(c=>c.rule.trigger.kind==="debuff");
  const events=fightEvents(catalog,e);
  assert.deepEqual(events.map(i=>[i.rule.title,i.at]),[["Fixate",3120]]);
  const plan=make("Move away",events[0].rule);
  assert.deepEqual(eventOwners(events,[plan],new Map([[plan,resolveTiming(plan.rule,e).windows]])).get(events[0].key),[plan]);
});

test("an explicitly planned release stays reachable beside the cast without copying its timing",()=>{
  const e=data();
  e.stats.combat.units[2].releases=[[3200,77],[20000,77]];
  const release:Rule={title:"Slam",trigger:{kind:"release",subject:boss,spell:77,duration:1900},occurrence:2,lead:400};
  const layer=make("After slam",release);
  const events=fightEvents([source],e,[release,release]);
  const cues=events.filter(i=>i.rule.trigger.kind==="release");
  assert.deepEqual(cues.map(i=>i.at),[3200,20000]);
  const owners=eventOwners(cues,[layer],new Map([[layer,resolveTiming(release,e).windows]]));
  assert.equal(owners.size,1);
  assert.deepEqual(owners.get(cues[1].key),[layer]);
  assert.equal(release.occurrence,2);
  assert.equal(release.lead,400);
});

test("the grouped picker and timeline keep every occurrence reachable across zoom levels",()=>{
  const events=fightEvents([source],data());
  const [group]=byMechanic(events);
  assert.deepEqual(group,events);
  assert.equal(nearestEvent(group,2000),events[1]);
  assert.equal(nearestEvent(group,50000),events[2]);
  const clusters=groupEvents(events,t=>t/1000,60);
  assert.deepEqual(clusters.map(c=>c.events.length),[2,1]);
  assert.deepEqual(clusters.flatMap(c=>c.events),events);
  assert.deepEqual(groupEvents(events,t=>t/100-20,200).flatMap(c=>c.events),[events[1]]);
  assert.ok(clusters.every(c=>c.x>=12&&c.x<=48));
});

test("the overlap navigator counts layers, coalesces equal edges and includes hidden drawings for recovery",()=>{
  const a=make("First",slam),b=make("Second",clips,[point(8,17),point(17,21)]),c=make("Third",clips,[point(16,28)]);
  const empty=newLayer("Nothing");
  b.visible=false;
  const windows=[{start:5,end:12},{start:10,end:15}];
  const resolved=new Map([[a,windows],[empty,[{start:3,end:29}]]]);
  assert.deepEqual(planMoments([a,b,c,empty],resolved,30),{
    boundaries:[5,8,10,12,15,16,17,21,28],changes:[5,8,15,16,21,28],starts:[5,8,16],overlaps:[8,16]
  });
  const active=(at:number)=>[a,b,c,empty].filter(l=>atPlayhead(l,resolved.get(l)??[],at,30)).map(l=>l.name);
  assert.deepEqual(active(6),["First"]);
  assert.deepEqual(active(8),["First","Second"]);
  assert.deepEqual(active(15),["Second"]);
  assert.deepEqual(active(17),["Second","Third"]);
  assert.deepEqual(active(28),[]);
  assert.deepEqual(active(10),["First","Second"]);
  assert.equal(layerPresence(b,[],9,30,false,false,false).kind,"hidden");
  assert.equal(layerPresence(a,windows,9,30,false,false,true).kind,"excluded");
});

test("layer visibility, preview, jump points and the final tick match the canvas",()=>{
  const a=make("Clock",slam);
  const spans:Window[]=[{start:10,end:20},{start:30,end:40}];
  const presence=(at:number)=>layerPresence(a,spans,at,40,false,true,false);
  assert.deepEqual(presence(5),{kind:"next",at:10});
  assert.deepEqual(presence(10),{kind:"now"});
  assert.deepEqual(presence(20),{kind:"next",at:30});
  assert.deepEqual(presence(40),{kind:"now"});
  assert.equal(layerPresence(a,spans,40,50,false,true,false).kind,"past");
  assert.equal(layerPresence(a,[],5,40,false,true,false).kind,"missing");
  assert.equal(layerPresence(a,[],0,0,true,true,false).kind,"preview");
  assert.equal(layerPresence(a,[],0,0,true,false,false).kind,"inactive");
  assert.equal(atPlayhead(a,[{start:0,end:40,exclusiveEnd:true}],40,40),false);
  assert.equal(atPlayhead(a,[{start:0,end:40,exclusiveEnd:true,clippedEnd:true}],40,40),true);
  assert.equal(atPlayhead(make("Clips",clips,[point(1,40)]),[],40,40),true);
});

test("jumping past a solo layer selects an editable layer in the new overlap",()=>{
  const first=make("First",clips,[point(1,10)]),a=make("Nearby",clips,[point(3,10)]);
  const second=make("Second",clips,[point(12,21)]),b=make("Stack",clips,[point(15,24)]);
  const other=make("Last",clips,[point(16,19)]);
  const layers=[first,a,second,b,other],resolved=new Map<Layer,Window[]>();
  const moments=planMoments(layers,resolved,30);
  assert.deepEqual(moments.overlaps,[3,15,16,19]);
  assert.equal(destinationAt(layers,resolved,0,3,30),0);
  assert.equal(destinationAt(layers,resolved,0,15,30),2);
  second.visible=false;
  assert.equal(destinationAt(layers,resolved,0,15,30),3);
  b.locked=true;
  assert.equal(destinationAt(layers,resolved,0,16,30),4);
  assert.equal(destinationAt(layers,resolved,4,19,30),3);
  assert.equal(destinationAt(layers,resolved,4,25,30),-1);
});

test("a marker removed at the end of the pull stops contributing to the overlap there",()=>{
  const layer=make("Diamond",{title:"Diamond",trigger:{kind:"marker",icon:3}});
  const resolved=new Map<Layer,Window[]>([[layer,[{start:2,end:10,exclusiveEnd:true}]]]);
  assert.deepEqual(planMoments([layer],resolved,10).changes,[2,10]);
});

test("the schedule and the canvas agree at a shared final endpoint, in either merge order",()=>{
  const layer=make("Diamond",{title:"Diamond",trigger:{kind:"marker",icon:3}});
  const removed:Window={start:2,end:10,exclusiveEnd:true};
  for(const other of [{start:2,end:8},removed,{...removed,clippedEnd:true as const},{start:2,end:10},{start:2,end:15}]){
    for(const spans of [[other,removed],[removed,other]]){
      const moments=layerMoments(layer,spans,10);
      assert.equal(moments.length,1);
      for(const t of [9,10])assert.equal(windowContains(moments[0],t,10),atPlayhead(layer,spans,t,10));
    }
  }
});

test("a clip starting on the final sample refreshes Now, its overlap and the appearance selector",()=>{
  const layer=make("Last frame",clips,[point(60000,65000),point(60001,61000),point()]);
  const base=make("Always",newLayer("").rule);
  const moments=planMoments([base,layer],new Map(),60000);
  assert.deepEqual(moments,{boundaries:[0,60000],starts:[0,60000],changes:[0,60000],overlaps:[60000]});
  assert.deepEqual(layerPresence(layer,[],59999,60000,false,true,false),{kind:"next",at:60000});
  assert.equal(atPlayhead(layer,[],59999,60000),false);
  assert.equal(atPlayhead(layer,[],60000,60000),true);
  const rows=layerMoments(layer,[],60000);
  assert.equal(rows.length,1);
  assert.equal(windowContains(rows[0],60000,60000),true);
});

test("the final frame only counts applications that continue through the end of the recording",()=>{
  const removed:Window={start:2,end:10,exclusiveEnd:true};
  const continuing:Window={...removed,start:4,clippedEnd:true};
  const layer=make("Diamond",{title:"Diamond",trigger:{kind:"marker",icon:3}});
  const slots=[removed,continuing];
  assert.deepEqual(slots.filter(w=>windowContains(w,9,10)),slots);
  assert.deepEqual(slots.filter(w=>windowContains(w,10,10)),[continuing]);
  assert.equal(atPlayhead(layer,slots,10,10),true);
  assert.equal(atPlayhead(layer,[removed],10,10),false);
  assert.deepEqual(planMoments([layer],new Map([[layer,slots]]),10).changes,[2]);
});

test("the appearance selector merges matching starts and keeps distinct pre-pull cast pins",()=>{
  const a=make("Stack",{...slam,lead:3000});
  const moments=layerMoments(a,[
    {start:0,end:3000,triggerAt:1000},
    {start:0,end:3500,triggerAt:1000},
    {start:0,end:3900,triggerAt:1800},
    {start:5000,end:12000}
  ],10000);
  assert.deepEqual(moments.map(m=>[m.start,m.at,m.end]),[[0,1000,3500],[0,1800,3900],[5000,8000,10000]]);
});

test("recorded drawings move between identical imported rules regardless of nested key order",()=>{
  const mark:Mark={...point(),replay:"facing"};
  const a=make("Windup",slam,[mark]),b=make("Reordered",{
    trigger:{subject:{entry:901,kind:"boss"},spell:77,kind:"cast"},title:"Slam"
  },[]);
  const selection=new Set([mark]);
  b.rule.occurrence=2;
  assert.equal(layerTransfer([a,b],selection,b).error,"Needs its recorded mechanic");
  assert.deepEqual(b.marks,[]);
  delete b.rule.occurrence;
  layerTransfer([a,b],selection,b).move!();
  assert.deepEqual(a.marks,[]);
  assert.equal(b.marks[0],mark);
});

test("moving objects preserves identity and properties, and invalid transfers leave every layer intact",()=>{
  const a=newLayer("First"),b=make("Layer 3",clips,[]),layers=[a,b];
  assert.equal(suggestedLayerName(layers),"Layer 4");
  const x={...point(),group:"team"},y={...point(5,25),group:"team"};a.marks.push(x,y);
  const picked=new Set([x,y]);
  assert.equal(layerTransfer(layers,picked,b).error,"Needs replay time");
  b.locked=true;
  assert.equal(layerTransfer(layers,picked,b,[5,10]).error,"Locked");
  delete b.locked;
  const change=layerTransfer(layers,picked,b,[5,10]);
  assert.equal(b.marks.length,0);
  assert.deepEqual(a.marks,[x,y]);
  change.move!();
  assert.equal(b.marks[0],x);
  assert.equal(b.marks[1],y);
  assert.deepEqual(b.marks.map(m=>[m.start,m.end,m.group]),[[5,10,"team"],[5,25,"team"]]);
  assert.equal(a.marks.length,0);
  y.anchor={kind:"affected"};
  assert.equal(layerTransfer(layers,picked,a).error,"Needs a player aura");
  assert.deepEqual(b.marks,[x,y]);
  assert.deepEqual(a.marks,[]);
});
