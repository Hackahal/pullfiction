import test from "node:test";
import assert from "node:assert/strict";
import {animatedMark,animationFrame,encounterAssets,groundKits,groupSelection,placementRule,previewElapsed,kitLifetime} from "../src/plan-studio.ts";
import {newLayer,readStrategy,validMark,type Mark} from "../src/plan-document.ts";
import {copyMarks} from "../src/plan-selection.ts";
import {resolveTiming} from "../src/plan-timing.ts";

function fight(id=26){
  const plant={id,instance:1,spell:42,plantedAt:7000,start:7000,end:8000,ground:{point:{x:1,y:2}}};
  const visuals=[plant,{...plant,start:8000,end:12000},{...plant,instance:2,end:20000},
    {...plant,ground:{point:{x:2,y:2}}},{...plant,plantedAt:15000,end:20000},{...plant,missile:{}},
    {...plant,spell:84}];
  const unit={id,instance:1,type:"NPC",entry:77};
  const enemy={actor:id,instance:1,name:"Boss",boss:true};
  return {scene:{duration:22000,fight:1,units:[unit,{...unit,instance:2}],visuals},
    raid:{chapters:[{id:1,start:0,duration:22000,encounterID:3}]},
    stats:{bosses:[{id,name:"Boss"}],enemies:[enemy,{...enemy,instance:2}],actors:[{id:2,name:"Player"}],
      combat:{spells:{42:{name:"Storm",icon:123},43:{name:"Burn",icon:456}},units:{
        [id]:{casts:[{start:5000,end:7000,spell:42,outcome:"cast"},{start:13000,end:15000,spell:42,outcome:"cast"}],
          releases:[[7000,42],[15000,42]],auras:[]},
        2:{auras:[{source:id,spell:43,harmful:true,start:6000,end:8000,changes:[[6000,1]]}]}
      }}}} as unknown as Parameters<typeof encounterAssets>[0];
}

test("mechanic links are opt-in and each placement owns its editable rule",()=>{
  const {mechanics,effects}=encounterAssets(fight());
  const cast=mechanics.find(m=>m.spell===42)!;
  assert.match(cast.preview!,/2 matches/);
  assert.equal(placementRule(cast.rule),undefined);
  assert.equal(placementRule(cast.rule,false),undefined);
  assert.equal(placementRule(effects.find(a=>!a.rule)?.rule,true),undefined);
  const first=placementRule(cast.rule,true)!;
  first.lead=0;
  assert.equal(placementRule(cast.rule,true)?.lead,3000);
});

test("a targeted cast also offers its release so a marker can follow the recipient",()=>{
  const e=fight();
  e.stats.combat.units[26].releases=[[7000,42,2],[15000,42,3]];
  const assets=encounterAssets(e).mechanics.filter(m=>m.spell===42);
  assert.deepEqual(assets.map(m=>m.rule!.trigger.kind).sort(),["cast","release"]);
  const rule=assets.find(a=>a.rule!.trigger.kind==="release")!.rule!;
  assert.deepEqual(resolveTiming(rule,e).windows.map(w=>w.target),[2,3]);
});

test("an encounter debuff remains placeable when attributed to a player or add",()=>{
  for(const source of [2,99]){
    const e=fight();
    e.stats.combat.units[2].auras[0].source=source;
    const asset=encounterAssets(e).mechanics.find(m=>m.spell===43);
    assert.equal(asset?.mark.stamp,456);
    assert.deepEqual(asset?.rule?.trigger,{kind:"debuff",subject:{kind:"raid"},spell:43});
  }
});

test("only untimed plan previews repeat beyond the kit lifetime",()=>{
  const lifetime=kitLifetime(groundKits(fight().scene.visuals!).get(42)!);
  assert.equal(lifetime,5000);
  assert.equal(previewElapsed(15350,lifetime,true),350);
  assert.equal(previewElapsed(15350,lifetime,false),15350);
});

test("the library suggests each cast with lead time and rebinds by creature entry across pulls",()=>{
  const {units,mechanics}=encounterAssets(fight());
  assert.deepEqual(units.map(u=>u.mark.creature),[77]);
  assert.equal(mechanics.length,2);
  const cast=mechanics.find(m=>m.spell===42)!;
  assert.equal(cast.mark.stamp,123);
  assert.deepEqual(resolveTiming(cast.rule!,fight(55)).windows.map(w=>[w.start,w.end]),[[2000,7000],[10000,15000]]);
  assert.deepEqual(mechanics.find(m=>m.spell===43)?.rule?.trigger,{kind:"debuff",subject:{kind:"raid"},spell:43});
});

test("one multipart ground kit retains its native lifetime without merging other locations, actors, missiles or repeats",()=>{
  const e=fight(),kits=groundKits(e.scene.visuals!);
  assert.deepEqual(kits.get(42)?.map(v=>v.end),[8000,12000]);
  const {effects}=encounterAssets(e);
  assert.equal(effects.length,2);
  assert.deepEqual(resolveTiming(effects.find(a=>a.mark.groundSpell===42)!.rule!,fight(99)).windows.map(w=>[w.start,w.end]),[[7000,12000],[15000,20000]]);
  assert.equal(effects.find(a=>a.mark.groundSpell===84)?.rule,undefined);
});

test("seekable animations travel at constant distance along a route and preserve the original drawing",()=>{
  const mark:Mark={note:"Move",point:[0,0,0],start:0,end:0,motion:"Move along path",shape:{kind:"route",points:[[2,0,0],[2,8,0]]}};
  const before=structuredClone(mark);
  const at=(ms:number)=>animatedMark(mark,animationFrame(mark.motion,ms,1000)).point;
  assert.deepEqual(at(500),[2,3,0]);
  assert.deepEqual(at(100),[1,0,0]);
  assert.deepEqual(at(1000),[2,8,0]);
  assert.deepEqual(mark,before);
  assert.equal(animationFrame("Fade",100,200).fade,1);
  assert.equal(animationFrame("Fade",200,200).fade,0);
});

test("groups are layer-local, independent after duplication and retained with props on plan export",()=>{
  const layer=newLayer("Position"),other=newLayer("Other");
  const a:Mark={start:0,end:0,note:"Boss",point:[0,0,0],creature:77,facing:90,motion:"Fade"};
  const b:Mark={start:0,end:0,note:"Storm",point:[2,0,0],groundSpell:42};
  layer.marks.push(a);other.marks.push(b);
  assert.equal(groupSelection([layer,other],[a,b]),false);
  other.marks.pop();layer.marks.push(b);
  assert.ok(groupSelection([layer],[a,b]));
  const copies=copyMarks([layer],[a,b].map(mark=>({layer,mark})),()=>0,[4,5])!;
  assert.ok(copies[0].group);
  assert.equal(copies[0].group,copies[1].group);
  assert.notEqual(copies[0].group,a.group);
  assert.ok(groupSelection([layer],copies));
  assert.equal(copies[0].group,undefined);
  assert.equal(a.group,b.group);
  const raw=JSON.stringify({name:"Strategy",map:1,encounter:3,version:3,layers:[layer]});
  assert.deepEqual(readStrategy(raw,1,3).layers,JSON.parse(raw).layers);
  assert.equal(validMark({...b,groundSpell:-1}),false);
  assert.equal(validMark({...a,motion:"invalid"} as unknown as Mark),false);
});
