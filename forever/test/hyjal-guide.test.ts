import test from "node:test";
import assert from "node:assert/strict";
import {guideMaps,lessons,hyjalGuide,guideKey,guideSource,hyjalMap,readGuide} from "../src/hyjal-guide.ts";
import {showcase,highlights,featuredLayer,guidePull,selectedKills,selectedGuideURL} from "../src/guide-examples.ts";
import {editorLink} from "../src/library-launch.ts";
import {geometryOf,simpleArea,toolOf} from "../src/plan-ink.ts";
import {recordingOptions} from "../src/plan-recording.ts";
import {readStrategy} from "../src/plan-document.ts";
import {handout} from "../src/plan-handout.ts";
import {liveCalls} from "../src/live-plan.ts";
import {cueSpans,preferredWave} from "../src/plan-steps.ts";
import {planKey,resolveTiming} from "../src/plan-timing.ts";
import {combatIndex} from "../src/hud-combat.ts";
import {guideKits} from "../tools/guide-playback.ts";
import {matchGuidePull} from "../src/guide-replay.ts";
import type {Scene} from "../src/scene.ts";
import type {HudData} from "../src/hud-data.ts";
import type {Raid} from "../src/raid.ts";

test("each new guide spell has a reviewed visual or a tracked non-spell cue",()=>{
  for(const id of [3341,3342,3343,3347,3348,3349,3483,3484,3485,3486,3487,3489,3490,3491,251084]){
    const guide=hyjalGuide(id,()=>0,{});
    for(const layer of guide.layers){
      const t=layer.rule.trigger;
      if(!("spell" in t))continue;
      const kits=guideKits[t.spell];
      assert.ok(kits,id+" · "+layer.name+" needs visual review");
      if(!kits.length)assert.ok(layer.marks.some(m=>m.anchor||m.replay),layer.name+" has no tracked visual");
    }
  }
});

test("Hyjal sketches are editable and round without changing spell or range overlays",()=>{
  for(const [id,name] of lessons){
    const doc=hyjalGuide(id,()=>77,{});
    const marks=doc.layers.flatMap(layer=>layer.marks);
    assert.ok(marks.some(m=>m.roughness===2),name);
    for(const m of marks){
      if(m.spell||m.anchor?.kind==="density"||m.replay==="facing"){
        assert.equal(m.roughness,undefined,name);
        assert.equal(m.curved,undefined,name);
      }
      if(m.roughness&&toolOf(m)!=="ring")assert.equal(m.curved,true,name);
      if(m.shape?.kind==="area")assert.ok(simpleArea(geometryOf(m)),name+" / "+m.note);
    }
    assert.deepEqual(readGuide(JSON.stringify(doc),id),JSON.parse(JSON.stringify(doc)));
  }
});

test("older guide copies retain custom corners and explicit pen choices on reload",()=>{
  const doc=hyjalGuide(3346,()=>77,{});
  const [custom,sharp]=doc.layers.flatMap(l=>l.marks).filter(m=>m.shape?.kind==="area");
  const [a,b]=[custom.point,custom.shape!.points[0]];
  custom.shape!.points.unshift([(a[0]+b[0])/2,(a[1]+b[1])/2,a[2]]);
  delete custom.roughness;delete custom.curved;
  sharp.curved=false;sharp.roughness=0;
  const raw=JSON.stringify(doc);
  const loaded=readGuide(raw,3346);
  custom.roughness=2;custom.curved=true;
  assert.deepEqual(loaded,doc);
  assert.equal(readStrategy(raw,hyjalMap,3346).layers.flatMap(l=>l.marks).find(m=>m.shape?.kind==="area")!.curved,undefined);
});

test("each raid guide is a standalone, editable strategy without timestamps or roster dependencies",()=>{
  assert.equal(new Set(lessons.map(l=>l[0])).size,13);
  assert.equal(guideMaps.size,22);
  for(const [id,map] of guideMaps){
    const doc=hyjalGuide(id,()=>77,{});
    assert.ok(guideSource(id));
    assert.notEqual(guideKey(id),planKey(map,{encounterID:id}));
    const saved=readStrategy(JSON.stringify(doc),map,id);
    assert.ok(saved.steps!.length>=2);
    for(const step of saved.steps!){
      assert.ok(step.frame&&step.instruction&&step.cue!==undefined);
      const layer=saved.layers[step.cue],t=layer.rule.trigger;
      assert.ok(["health","cast","debuff","buff","channel","add","release"].includes(t.kind));
      assert.ok(!("subject" in t)||t.subject.kind!=="player");
      if(id>=3341&&id<=3343||id>=3347){
        const selected=selectedKills.get(id)!;
        assert.equal(step.example?.recording,selected.recording);
        assert.equal(step.example?.fight,"spell" in t&&t.spell===1293989?39:selected.fight);
        assert.ok(layer.marks.some(m=>m.anchor||m.replay||m.shape||m.to));
        assert.ok(layer.marks.every(m=>!m.start&&!m.end&&(!m.replay||recordingOptions(m,layer).includes(m.replay))));
        continue;
      }
      const opening=t.kind==="cast"&&layer.rule.occurrence===1&&
        (id===3345&&t.spell===1263726||id===3346&&t.spell===1269404);
      assert.equal(layer.rule.lead,opening?(id===3346?7000:9000):t.kind==="cast"&&(id===3340||id===3338||id===3345&&t.spell===1263086)?3000:
        (id===3338&&t.kind==="release"&&t.spell===1271848)||
        (id===3340&&t.kind==="release"&&t.spell===1272959)||(id===3337&&t.kind==="cast"&&t.spell===1250494)||(id===3344&&t.kind==="release")?2000:undefined);
      assert.equal(layer.rule.tail??0,id===3344&&t.kind==="buff"?7000:id===3345&&t.kind==="cast"&&t.spell===1263726&&!opening?5000:0);
      assert.ok(layer.marks.length>0);
      // A combined step can start with static arrows and follow players on its other layers.
      assert.ok(step.layers.some(i=>saved.layers[i].marks.some(m=>
        m.anchor||m.replay&&m.replay!=="example"||(id===3337||opening)&&m.shape?.kind==="area"||id===3344&&!!m.radius)),step.title);
      for(const m of layer.marks){
        if(m.replay)assert.ok(recordingOptions(m,layer).includes(m.replay),step.title);
        if(!m.replay&&!m.anchor)assert.ok(selectedKills.has(id)&&(m.to||m.radius||m.shape?.kind==="area"),step.title);
        assert.ok(!m.start&&!m.end&&!m.assignment);
        if(!selectedKills.has(id))assert.equal(m.point[2],77);
        assert.notEqual(m.anchor?.kind,"player");
        if(m.anchor?.kind==="affected")assert.equal(t.kind,"debuff");
      }
    }
  }
});

test("Exorsus's Kathris guide follows the tank, interrupter and three separate waves of souls",()=>{
  const kill=selectedKills.get(3346)!;
  assert.equal(kill.guild,"Exorsus");
  assert.equal(kill.fight,39);
  const doc=hyjalGuide(3346,()=>{throw Error("Expected an editor export");},{});
  assert.equal(doc.steps!.length,7);
  const [setup,...mechanics]=doc.steps!;
  const formation=doc.layers[setup.cue!];
  assert.deepEqual(setup.layers,[setup.cue]);
  assert.equal(formation.rule.occurrence,1);
  assert.deepEqual(formation.rule.trigger,{kind:"cast",spell:1269404,subject:{kind:"boss",entry:250077}});
  assert.equal(formation.marks.length,6);
  assert.ok(formation.marks.every(m=>m.shape?.kind==="area"));
  assert.deepEqual(formation.marks.slice(0,3).map(m=>m.note),["Tanks","Melee","Ranged + healers"]);
  assert.ok(mechanics.every(s=>!s.layers.includes(setup.cue!)));
  assert.deepEqual(mechanics.slice(0,3).map(s=>s.example),[1,6,1].map(wave=>({wave,fight:kill.fight,recording:kill.recording})));
  const cue=(i:number)=>doc.layers[mechanics[i].cue!];
  assert.equal(cue(0).marks[0].replay,"recipient");
  assert.equal(cue(1).marks[1].replay,"kick");
  for(const [i,spell] of [1269555,1286298,1286299].entries()){
    const step=mechanics[i+3],l=cue(i+3);
    assert.deepEqual(l.rule.trigger,{kind:"debuff",subject:{kind:"raid"},spell});
    assert.ok(l.marks.some(m=>m.anchor?.kind==="affected"&&m.anchor.timer));
    assert.ok(l.marks.some(m=>m.replay==="paths"));
    const drop=l.marks.find(m=>m.shape?.kind==="area")!;
    const preview=formation.marks.find(m=>m.note.startsWith((30-i*10)+"%"))!;
    assert.deepEqual(preview.point,drop.point);
    assert.deepEqual(preview.shape,drop.shape);
    assert.deepEqual(doc.layers[step.through!].rule.trigger,{kind:"buff",subject:{kind:"boss",entry:250077},spell:1270498});
    const adds=step.layers.map(n=>doc.layers[n]).find(a=>a.marks.some(m=>m.replay==="adds"));
    assert.deepEqual(adds?.rule.trigger,{kind:"add",entry:256819});
  }
});

test("Numen's Gharalis walkthrough follows Kathris and uses each player's own debuff window",()=>{
  const kill=selectedKills.get(3345)!;
  assert.equal(kill.guild,"Numen");
  assert.equal(kill.fight,13);
  const doc=hyjalGuide(3345,()=>{throw Error("Expected an editor export");},{});
  assert.deepEqual(doc.steps!.slice(1).map(s=>s.example),[5,1,2,4,1].map(wave=>({wave,recording:kill.recording,fight:kill.fight})));
  const cue=(i:number)=>doc.layers[doc.steps![i].cue!];
  const opening=cue(0);
  assert.deepEqual(opening.rule.trigger,cue(1).rule.trigger);
  assert.equal(opening.rule.occurrence,1);
  assert.equal(opening.rule.lead,9000);
  assert.equal(opening.rule.tail??0,0);
  assert.equal(opening.marks.filter(m=>m.shape?.kind==="area").length,3);
  assert.equal(opening.marks.filter(m=>m.to).length,2);
  assert.ok(opening.marks.some(m=>m.radius===10&&m.fill==="clear"));
  assert.deepEqual(cue(5).rule.trigger,{kind:"health",entry:250075,from:1,to:0});
  assert.deepEqual(cue(5).marks.find(m=>m.marker===8)?.anchor,{kind:"boss",entry:254472});
  assert.equal(cue(1).marks[0].spell,1263726);
  assert.equal(cue(1).marks[1].replay,"impactMove");
  assert.equal(cue(2).marks[1].replay,"toRemoval");
  for(const i of [2,3])assert.deepEqual(cue(i).marks[0].anchor,{kind:"affected",timer:true});
  assert.equal(cue(4).marks[0].radius,60);
});

test("Duality's Gloomlurker guide follows the live Horror, its Fog and the knockback target",()=>{
  const kill=selectedKills.get(3338)!;
  assert.equal(kill.guild,"Duality");
  assert.equal(kill.fight,11);
  const doc=hyjalGuide(3338,()=>{throw Error("Expected an editor export");},{});
  assert.equal(doc.steps!.length,6);
  assert.deepEqual(doc.steps!.map(s=>s.example?.wave),[3,2,1,1,7,undefined]);
  for(const s of doc.steps!)if(s.example){
    assert.equal(s.example.recording,kill.recording);
    assert.equal(s.example.fight,kill.fight);
  }
  const cue=(i:number)=>doc.layers[doc.steps![i].cue!];
  assert.equal(cue(4).marks[0].radius,30);
  assert.equal(cue(4).marks[0].anchor?.kind,"boss");
  assert.ok(doc.steps![0].layers.includes(doc.steps![1].cue!));
  assert.equal(doc.steps![0].through,doc.steps![1].cue);
  assert.equal(cue(1),cue(2));
  assert.deepEqual(cue(2).rule.trigger,{kind:"add",entry:257495});
  assert.deepEqual(cue(2).marks.map(m=>m.replay),["adds","toAdd","addAura"]);
  assert.equal(cue(2).marks[2].spell,1289927);
  assert.equal(cue(3).marks[0].replay,"recipient");
  assert.deepEqual(cue(5).rule.trigger,{kind:"health",entry:250070,from:3,to:0});
});

test("Eternal's Sylvestris walkthrough tracks both bosses, the bleed and the leap landing",()=>{
  const kill=selectedKills.get(3340)!;
  assert.equal(kill.guild,"Eternal");
  assert.equal(kill.fight,16);
  const doc=hyjalGuide(3340,()=>{throw Error("Expected an editor export");},{});
  assert.equal(doc.steps!.length,8);
  for(const s of doc.steps!)if(s.example){
    assert.equal(s.example.recording,kill.recording);
    assert.equal(s.example.fight,kill.fight);
  }
  const cue=(i:number)=>doc.layers[doc.steps![i].cue!];
  assert.equal(cue(1).marks.find(m=>m.anchor?.kind==="density")?.radius,11);
  assert.equal(cue(1).rule.trigger.kind,"cast");
  assert.deepEqual(cue(3).marks.map(m=>m.anchor),[257638,250071].map(entry=>({kind:"boss",entry})));
  assert.deepEqual(cue(4).marks[0].anchor,{kind:"affected",timer:true});
  assert.equal(doc.steps![4].example?.wave,2);
  assert.equal(doc.steps![5].example?.wave,2);
  assert.equal(cue(5).marks.find(m=>m.anchor?.kind==="density")?.radius,10);
  const hit=doc.layers[doc.steps![5].through!];
  assert.deepEqual(cue(5).rule.until?.trigger,hit.rule.trigger);
  assert.equal(hit.marks[0].radius,0);
  assert.deepEqual(cue(6).marks[0].anchor,{kind:"affected",timer:"duration"});
  assert.equal(cue(7).marks[0].radius,10);
});

test("Eternal pairs the decurse with Boulder Toss, tracks Bloom and plays through both pickups",()=>{
  const kill=selectedKills.get(3339)!;
  assert.equal(kill.guild,"Eternal");
  assert.equal(kill.fight,12);
  assert.equal(selectedGuideURL(3339,"walkthrough"),"/#showcases/3339/walkthrough");
  const doc=hyjalGuide(3339,()=>{throw Error("Expected an editor export");},{});
  const [,kindling,meta,throwLayer,curse,bloom]=doc.layers;
  assert.equal(doc.layers[doc.steps![2].cue!],meta);
  assert.deepEqual(meta.rule.trigger,{kind:"buff",subject:{kind:"boss",entry:250081},spell:1291019});
  assert.ok(meta.marks.some(m=>m.anchor?.kind==="density"&&m.radius===10));
  assert.doesNotMatch(doc.steps![2].instruction,/keep 10 yards apart/i);
  const [,,,toss,handoff,run,,finish]=doc.steps!;
  assert.ok(kindling.marks.some(m=>m.anchor?.kind==="affected"&&m.anchor.range&&m.radius===5));
  assert.deepEqual(toss.layers.map(i=>doc.layers[i]),[throwLayer,curse]);
  assert.equal(toss.example?.wave,2);
  assert.ok(throwLayer.marks.some(m=>m.to&&m.replay==="facing"));
  assert.equal(featuredLayer(3339,doc.layers),bloom);
  assert.equal(preferredWave(run,kill.recording,kill.fight),2);
  assert.equal(preferredWave(run,"other",kill.fight),undefined);
  assert.ok(bloom.marks.some(m=>m.anchor?.kind==="affected"&&m.anchor.range&&m.radius===10));
  assert.ok(bloom.marks.some(m=>m.replay==="paths"));
  for(const step of [handoff,finish]){
    assert.equal(doc.layers[step.cue!].rule.trigger.kind,"health");
    assert.equal(step.through,step.layers[1]);
    assert.ok(doc.layers[step.through!].marks.some(m=>m.anchor));
  }
});

test("Exorsus uses drawn areas, bearer ranges and opposite arrow layers on alternating mushroom waves",()=>{
  const kill=selectedKills.get(3344)!;
  assert.equal(kill.guild,"Exorsus");
  assert.equal(kill.fight,7);
  assert.equal(selectedGuideURL(3344,"walkthrough"),"/#showcases/3344/walkthrough");
  const doc=hyjalGuide(3344,()=>{throw Error("Expected an editor export");},{});
  const [setup,swap,drops,out,back,breath]=doc.layers;
  assert.deepEqual(setup.rule.until?.trigger,drops.rule.trigger);
  assert.deepEqual(swap.marks,setup.marks);
  for(const n of [1,2])for(const role of ["Tank","Boss","Melee","Ranged + heals"])
    assert.ok(setup.marks.some(m=>m.note===n+" · "+role&&m.radius));
  const zones=drops.marks.filter(m=>m.shape?.kind==="area");
  assert.equal(zones.length,2);
  assert.ok(zones.every(m=>m.shape!.points.length>=4&&!m.radius));
  assert.ok(drops.marks.some(m=>m.spell===1258971&&m.radius===5&&m.anchor?.kind==="affected"&&m.anchor.range));
  assert.equal(breath.rule.trigger.kind,"release");
  assert.ok(breath.marks.some(m=>m.replay==="caster"&&m.shape?.kind==="cone"&&m.shape.angle===120));
  assert.deepEqual(swap.rule.trigger,{kind:"buff",subject:{kind:"boss",entry:250076},spell:1258974});
  assert.equal(out.marks.length,3);
  assert.equal(back.marks.length,3);
  for(const [i,m] of out.marks.entries()){
    assert.deepEqual(m.point,back.marks[i].to);
    assert.deepEqual(m.to,back.marks[i].point);
  }
  const step=doc.steps!.find(s=>doc.layers[s.cue!]===swap)!;
  assert.ok([out,back].every(l=>step.layers.includes(doc.layers.indexOf(l))));
  assert.equal(preferredWave(step,kill.recording,kill.fight),1);
  const auras=[4100,35120,68640,109010].map(start=>({start,end:start+8000,spell:1258974,harmful:false,changes:[],last:"remove"}));
  const evidence={scene:{units:[{type:"NPC",id:62,entry:250076}],duration:150000,fight:1},
    stats:{bosses:[{id:62}],combat:{units:{62:{auras}}}},raid:{}} as unknown as Parameters<typeof resolveTiming>[1];
  assert.deepEqual(resolveTiming(out.rule,evidence).windows.map(w=>w.start),[4100,68640]);
  assert.deepEqual(resolveTiming(back.rule,evidence).windows.map(w=>w.start),[35120,109010]);
});

test("ONSLAUGHT’s Bandalar guide checks spacing on the actual lightning targets and keeps the clean wave local to this kill",()=>{
  const kill=selectedKills.get(3337)!;
  assert.equal(kill.guild,"ONSLAUGHT");
  assert.equal(kill.fight,4);
  assert.equal(selectedGuideURL(3337,"highlight"),"/#showcases/3337/highlight");
  assert.equal(selectedGuideURL(3341,0),"/#showcases/3341/0");
  const raid={recording:kill.recording,initial:4,chapters:[{id:4,encounterID:3337,kind:"Kill" as const,title:"",start:0,duration:kill.duration}]};
  const doc=hyjalGuide(3337,()=>0,{}),[setup,slash,adds,roots,wrath]=doc.layers;
  assert.deepEqual(setup.marks.map(m=>m.note),["Tank","Melee","Ranged & healers"]);
  assert.ok(setup.marks[0].radius);
  assert.ok(setup.marks.slice(1).every(m=>m.shape?.kind==="area"));
  assert.ok(setup.marks.every(m=>!m.token&&m.fill==="solid"));
  const stack=adds.marks.find(m=>m.anchor?.kind==="boss"&&m.radius)!;
  assert.ok(adds.marks.some(m=>m.replay==="adds"));
  assert.equal(adds.marks.filter(m=>m.to).length,3);
  for(const m of adds.marks.filter(m=>m.to)){
    assert.equal(m.anchor?.kind,"boss");
    assert.deepEqual(m.to,stack.point);
  }
  assert.deepEqual(roots.rule.trigger,{kind:"cast",subject:{kind:"boss",entry:249790},spell:1250381});
  const frontal=slash.marks.find(m=>m.shape?.kind==="cone"&&m.spell===1250494)!;
  assert.equal(frontal.replay,"caster");
  assert.equal(frontal.shape!.angle,60);
  const [x,y]=frontal.shape!.points[0];
  assert.equal(Math.hypot(x-frontal.point[0],y-frontal.point[1]),30);
  assert.ok(!roots.marks.some(m=>m.shape?.kind==="cone"||m.spell===1250494));
  assert.equal(roots.marks.filter(m=>m.to).length,2);
  assert.deepEqual(setup.rule.until?.trigger,adds.rule.trigger);
  assert.equal(doc.steps!.length,4);
  assert.ok(doc.steps![3].layers.some(i=>doc.layers[i].marks.some(m=>m.anchor?.kind==="affected")));
  const combo=doc.steps![3];
  assert.ok(combo.layers.includes(doc.layers.indexOf(slash)));
  assert.equal(doc.layers[combo.cue!],roots);
  assert.equal(doc.layers[combo.through!],wrath);
  assert.ok(combo.layers.includes(combo.through!));
  assert.match(combo.instruction,/rooted players with Wrath first/);
  assert.match(combo.instruction,/10 yards/);
  assert.doesNotMatch(combo.instruction,/ring|red|green/i);
  assert.deepEqual(doc.layers[5].marks[0].anchor,{kind:"affected",dispelFirstWith:1250387});
  assert.equal(wrath.marks.length,1);
  assert.deepEqual(wrath.marks[0].anchor,{kind:"affected",range:true});
  assert.equal(wrath.marks[0].radius,10);
  assert.equal(wrath.marks[0].spell,1250387);
  assert.equal(selectedGuideURL(3337,"walkthrough"),"/#showcases/3337/walkthrough");
  assert.equal(preferredWave(combo,raid.recording,4),2);
  assert.equal(preferredWave(doc.steps![1],raid.recording,4),undefined);
  assert.equal(preferredWave(combo,raid.recording,8),undefined);
  assert.equal(preferredWave(combo,"another",4),undefined);
  const fresh=hyjalGuide(3337,()=>{throw Error("Expected an editor export");},{});
  assert.deepEqual(fresh,doc);
  assert.notEqual(fresh.layers[0],doc.layers[0]);
  const shared=handout(doc,new Set([3]),true).doc;
  const step=shared.steps![0];
  assert.equal(shared.layers[step.through!].name,wrath.name);
  assert.equal(preferredWave(step,raid.recording,4),2);
  assert.deepEqual(shared.layers[2].marks[0].anchor,wrath.marks[0].anchor);
  assert.deepEqual(shared.layers[3].marks[0].anchor,doc.layers[5].marks[0].anchor);
  const live=liveCalls(shared.steps!,shared.layers,new Map([
    [shared.layers[0],[{start:49359,end:52348}]],
    [shared.layers[1],[{start:45270,end:48278}]],
    [shared.layers[2],[{start:50904,end:56927},{start:50904,end:56928}]]
  ]),60000);
  for(const t of [45270,48278,49360,50904,52348,56927])assert.equal(live.at(t)?.step,step);
  assert.equal(live.at(56928),undefined);
  const all=handout(doc,new Set([0,1,2,3]),false).doc;
  assert.deepEqual(all.layers,JSON.parse(JSON.stringify(doc.layers)));
  assert.deepEqual(all.steps,doc.steps);
});

test("every showcase highlight uses its own boss and a real guide layer",()=>{
  assert.equal(highlights.size,guideMaps.size);
  for(const [id] of guideMaps){
    const layers=hyjalGuide(id,()=>77,{}).layers;
    assert.ok(featuredLayer(id,layers));
    const report={code:showcase.code,chapters:[{id:7,encounterID:id,kind:"Kill" as const,title:"",start:0,duration:90000}]};
    const c=guidePull(report,id)!;
    assert.equal(c.id,7);
    assert.equal(guidePull(report,id+100),undefined);
    const link=(step?:number,ms?:number)=>new URLSearchParams(editorLink("/?fight=7&ms=0",
      {code:report.code,fight:c.id,guide:id,step,ms,opening:"highlight"},c.duration).slice(1));
    assert.deepEqual(Object.fromEntries(link()),{fight:"7",reviewFight:"7",guide:String(id),workspace:"review",live:"1",opening:"highlight"});
    assert.equal(link(0).get("workspace"),"plan");
    assert.equal(link(0).has("live"),false);
    assert.equal(link(0,0).has("opening"),false);
  }
});

test("Singularity links to its recorded wipe only within the showcase report",()=>{
  const chapters=[{id:39,encounterID:3341,kind:"Wipe" as const,title:"",start:0,duration:188589},
    {id:41,encounterID:3341,kind:"Kill" as const,title:"",start:0,duration:131308}];
  const layer=hyjalGuide(3341,()=>0,{}).layers.at(-1)!;
  assert.equal(guidePull({code:showcase.code,chapters},3341,layer)?.id,39);
  assert.equal(guidePull({code:"other",chapters},3341,layer)?.id,41);
  assert.equal(guidePull({code:showcase.code,chapters:chapters.slice(1)},3341,layer),undefined);
});

test("replay offers overlapping raid mechanics once while retaining the individual applications",()=>{
  const layer=hyjalGuide(3344,()=>0,{}).layers.find(l=>{
    const t=l.rule.trigger;
    return t.kind==="debuff"&&t.spell===1258971;
  })!;
  const windows=[{start:800,end:1100,actor:1},{start:820,end:1550,actor:2},{start:1900,end:2222,actor:1}];
  assert.deepEqual(cueSpans(layer,windows,5000),[{start:800,end:1550},{start:1900,end:2222}]);
  assert.equal(windows[0].end,1100);
  assert.deepEqual(cueSpans(layer,[],5000),[]);
});

test("the same form step follows log-specific boss IDs and applications, including a skipped form",async()=>{
  const doc=hyjalGuide(3349,()=>0,{}),rule=doc.layers.find(l=>l.rule.trigger.kind==="buff"&&l.rule.trigger.spell===1268815)!.rule;
  const raid={chapters:[{id:2,kind:"Wipe",encounterID:3349,duration:90000},{id:1,kind:"Kill",encounterID:3349,duration:70000}]} as Raid;
  function pull(fight:number,start?:number){
    const id=101+fight;
    const combat=combatIndex(start===undefined?[]:[
      {timestamp:start,type:"applybuff"},{timestamp:start+8250,type:"removebuff"}
    ].map(e=>({...e,sourceID:id,targetID:id,abilityGameID:1268815})),0,90000,{[id]:"Boss"},new Set([id]));
    return {scene:{fight,duration:90000,units:[{type:"NPC",entry:250079,id,instance:1}]} as Scene,
      stats:{actors:[],bossHP:[],bosses:[{id,name:"Boss",hp:[]}],combat} as HudData};
  }
  for(const [id,t] of [[4,2391],[8,51437]]){
    const {windows}=resolveTiming(rule,{raid,...pull(id,t)});
    assert.deepEqual(windows.map(w=>[w.start,w.end]),[[t,t+8250]]);
  }
  assert.deepEqual(resolveTiming(rule,{raid,...pull(1)}).windows,[]);
  const tried:number[]=[];
  assert.equal(await matchGuidePull(3349,rule,raid,async id=>{
    tried.push(id);return pull(id,id===1?undefined:4223);
  }),2);
  assert.deepEqual(tried,[1,2]);
  assert.equal(await matchGuidePull(3349,rule,raid,async id=>pull(id)),undefined);
});
