import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,validRule,type Layer,type Mark} from "../src/plan-document.ts";
import {timingOptions} from "../src/hud-timing.ts";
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
