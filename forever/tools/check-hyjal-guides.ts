// Run against a full local Hyjal report. A wipe may legitimately miss a cue.
// Require each illustrated mechanic to have at least one actual example.
import {breathPatch,eruptionWaves,fissureVents,lavaHits} from "../src/onyxia.ts";
import {readWorld} from "../src/world.ts";
import {windFields} from "../src/stillwind.ts";
import {battalionAudit} from "./battalion-audit.ts";
import assert from "node:assert/strict";
import {lessons,bossGuide,guideMaps} from "../src/hyjal-guide.ts";
import {resolveTiming} from "../src/plan-timing.ts";
import {readStrategy} from "../src/plan-document.ts";
import {preferredWave,cueSpans,recordedSpans,mechanicClip,throughSpans} from "../src/plan-steps.ts";
import {timingOptions} from "../src/hud-timing.ts";
import {encounterAssets} from "../src/plan-studio.ts";
import {liveCalls} from "../src/live-plan.ts";
import {guidePull,showcase,featuredLayer,selectedKill} from "../src/guide-examples.ts";
import {breathDirections} from "./probe-spells.ts";
import {verifyGuideClip} from "./guide-playback.ts";
import {withSupplement} from "./spell-supplement.ts";
import {openPack} from "./pack.ts";
import {anchorResolver} from "../src/plan-anchor.ts";
import {recordedDrawings,exampleOpening} from "../src/plan-recording.ts";
import {prepareFrame} from "../src/frame.ts";
import {outline,tracksUnit,toolOf} from "../src/plan-ink.ts";
import {sketchCache} from "../src/plan-sketch.ts";
import {stageGround} from "../src/stage.ts";
import type {Raid} from "../src/raid.ts";
import type {PlanArena} from "../src/plan-arena.ts";
import type {Scene} from "../src/scene.ts";
import {restoreEncounterBoss,type HudData} from "../src/hud-data.ts";

const base=new URL(process.argv[2]??"http://127.0.0.1:18167/");
async function get<T>(path:string):Promise<T>{
  // A full renderer probe can outlast the server's idle connection.
  const url=new URL(path,base);
  const r=await fetch(url).catch((err)=>{
    if(err.cause?.code!=="ECONNRESET")throw err;
    return fetch(url);
  });
  assert.ok(r.ok,path+" · "+r.status);
  return r.json();
}
const pack=process.argv[3]?withSupplement(openPack(process.argv[3]),process.argv[4]):undefined;
const raid=await get<Raid>("raid.json");
// Passing a /run/<id>/ URL validates a selected imported kill, including
// the spell picker, editor drawings and opening times, on its own map.
const single=/^\/run\/[a-f0-9]{32}\/$/.test(base.pathname);
const ids=single?[...guideMaps.keys()].filter(id=>selectedKill(id,raid)):lessons.map(([id])=>id);
assert.ok(ids.length,"Expected a selected recording");
const report={code:single?"":(await get<{code:string}>("library.json")).code,chapters:raid.chapters};
let steps=0,killSteps=0,attempts=0,matched=0,pairs=0,highlights=0,linked=0;
const gaps:string[]=[];
for(const id of ids){
  const room=await get<PlanArena>("arena/"+id);
  assert.equal(room.map,guideMaps.get(id));
  const floor=stageGround(room.floor),paint=sketchCache(floor);
  const plan=readStrategy(JSON.stringify(bossGuide(id,floor,room.spells)),room.map,id);
  const seen=new Set<number>(),kills=new Set<number>();
  for(const layer of plan.layers)for(const m of layer.marks){
    if(m.spell)assert.ok(m.stamp,room.name+" · missing spell art "+m.spell);
    if(tracksUnit(m)&&toolOf(m)){
      const shape=outline(m,floor),ink=paint(shape,m);
      assert.ok(!shape.gap&&!ink.hatch&&!ink.tip,room.name+" · invalid unit indicator "+m.note);
      if(!m.dash||m.dash==="solid")assert.ok(!ink.stroke,room.name+" · sketched unit indicator "+m.note);
    }else if(m.roughness){
      const shape=outline(m,floor),ink=paint(shape,m);
      assert.ok(!shape.gap&&ink.stroke?.some(Boolean),room.name+" · missing sketch "+m.note);
      if(shape.head)assert.ok(ink.tip?.some(Boolean),room.name+" · missing arrowhead "+m.note);
    }
  }
  const pulls=raid.chapters.filter(c=>c.encounterID===id&&!c.pending&&!c.reason);
  for(const c of pulls){
    const scene=await get<Scene>("chapter/"+c.id),stats=await get<HudData>("hud/"+c.id);
    restoreEncounterBoss(stats,c);
    attempts++;
    assert.equal(scene.fight,c.id);
    assert.equal(scene.map,room.map);
    if(single){
      // These assertions belong to the chosen recordings, not every
      // pull. A different kill can legitimately avoid every projectile.
      const parts=(kit:number)=>scene.visuals.filter(v=>v.kit===kit);
      const placements=(kit:number)=>new Set(parts(kit).map(v=>{
        const point=v.ground?.point;
        assert.ok(point&&floor(point.x,point.y)!==undefined,"Missing floor for kit "+kit);
        assert.ok([scene.effectMeshes,scene.particleModels,scene.ribbonModels].some(files=>files.includes(v.fileDataID)));
        return [v.plantedAt,point.x,point.y].join();
      })).size;
      if(id===3348){
        const casts=scene.cues.filter(c=>c.kind==="cast"&&c.spell===1315237);
        assert.equal(casts.length,12);
        assert.deepEqual(parts(279241).map(v=>v.start),casts.map(c=>c.t+1000));
        if(pack)for(const jet of breathDirections(scene,pack.read,{start:c.start,engagements:raid.engagements})){
          assert.ok(jet.count&&jet.forward>Math.abs(jet.side),
            "Breath of Decay outside the forward cone at "+jet.start+" ms · "+JSON.stringify(jet));
        }
      }
      if(id===3343){
        assert.ok(windFields(scene).length);
        assert.ok(parts(264748).length);
        assert.equal(placements(264774),parts(264748).length);
      }
      if(id===3484)assert.equal(placements(272735),4);
      if(id===3485)assert.equal(placements(263433),14);
      if(id===3487){
        assert.equal(placements(268019),40);
        assert.equal(placements(266164),5);
        assert.ok(parts(266164).every(v=>v.travel&&!v.travel.arc));
      }
      if(id===3490){
        assert.equal(placements(276368),9);
        assert.equal(new Set(parts(276368).map(v=>v.fileDataID)).size,2);
      }
      if(id===3491){
        for(const file of [201048,166210])
          assert.equal(parts(275605).filter(v=>v.fileDataID===file).length,16,"Upheaval primary hits");
        assert.equal(parts(152475).length,2);
        assert.equal(parts(272951).length,17);
        assert.ok(parts(271763).some(v=>v.travel?.arc));
      }
      if(id===251084){
        const evidence=await get<{start:number;events:unknown[]}>("evidence/"+c.id);
        const hits=lavaHits(evidence.events,evidence.start);
        assert.equal(hits.length,21);
        assert.deepEqual(scene.lavaHits,hits,"Missing Lava Eruption evidence");
        if(pack){
          const vents=scene.groups.flatMap(({placement,group})=>fissureVents(readWorld(pack.read,placement.root,group),placement));
          const waves=eruptionWaves(scene,vents);
          assert.equal(waves.length,5,"Expected all Bellowing Roar waves");
          for(const h of hits)assert.ok(waves.some(w=>vents.some((v,i)=>
            Math.hypot(v.x-h.x,v.y-h.y)<3&&Math.abs(w.start+w.delays[i]*1000-h.t)<1)),
            "Missing fissure at Lava Eruption hit "+h.t);
        }
        const dragon=scene.units.find(u=>u.entry===10184)!;
        const frame=prepareFrame(scene);
        const fire=parts(267634).flatMap(v=>breathPatch(v,scene.cues,dragon)??[]);
        assert.equal(fire.length,18);
        for(const p of fire)assert.notEqual(floor(p.x,p.y),undefined);
        for(const cue of scene.cues.filter(c=>c.kind==="cast"&&c.spell===1297517)){
          const pose=frame.positionAt(dragon,cue.t);
          assert.ok(pose&&pose.kind!=="unknown"&&pose.altitude===25);
        }
      }
    }
    if(id===3339){
      const witness=await get<{start:number;events:unknown[]}>("evidence/"+c.id);
      const rock=await fetch(new URL("asset/"+encodeURIComponent("model:id:165756"),base));
      assert.ok(rock.ok,"Boulder model unavailable");
      const bytes=new Uint8Array(await rock.arrayBuffer());
      const audit=battalionAudit(witness.events,witness.start,scene,()=>bytes);
      assert.deepEqual(audit.issues,[],"Missing replay visuals: "+JSON.stringify(audit.issues));
      if(c.kind==="Kill")assert.ok(audit.checked>0,"No Battalion witnesses");
    }
    if(id===3348){
      const boss=scene.units.find(u=>u.entry===250078);
      assert.ok(boss);
      const frame=prepareFrame(scene);
      const platform=stageGround(scene.floor)(-5047,5036)!;
      for(const sample of [boss.track.samples[0],boss.track.samples.at(-1)!]){
        const position=frame.positionAt(boss,sample.t);
        assert.ok(position&&position.kind!=="unknown"&&Math.abs(position.z-platform)<1,"Nythus below the arena on pull "+c.id);
      }
    }
    const editor=timingOptions({scene,stats,raid},[]);
    const palette=encounterAssets({scene,stats,raid});
    const resolved=new Map(plan.layers.map(l=>[l,resolveTiming(l.rule,{scene,stats,raid}).windows]));
    const live=liveCalls(plan.steps!,plan.layers,resolved,scene.duration);
    if(single||report.code===showcase.code){
      const chosen=plan.steps!.map(s=>plan.layers[s.cue!]).filter(l=>guidePull(report,id,l)?.id===c.id);
      if(chosen.length){
        const {positionAt:at,displayAt}=prepareFrame(scene,{start:c.start,engagements:raid.engagements}),e={scene,raid,stats};
        const draw=recordedDrawings(e,at,stageGround(scene.floor),displayAt),locate=anchorResolver(e,displayAt);
        const feature=featuredLayer(id,chosen);
        for(const layer of chosen){
          const windows=resolved.get(layer)!;
          const step=plan.steps!.find(s=>plan.layers[s.cue!]===layer)!;
          const time=exampleOpening(layer,windows,scene.duration,t=>live.at(t)?.layer,draw,
            (m,t)=>locate.current(m.anchor!,t,layer,windows).filter(c=>c.point).length,layer===feature,preferredWave(step,raid.recording,c.id));
          for(const mark of layer.marks.filter(m=>m.replay==="crossing")){
            for(const w of windows)assert.equal(draw(mark,layer,[w],w.start).length,1,"Missing crossing on "+layer.name);
          }
          const title=room.name+" · "+layer.name+" on "+c.id;
          if(single||[3341,3342,3347].includes(id)){
            const spans=throughSpans(recordedSpans(layer,windows,scene.duration,stats),step,plan.layers,resolved,scene.duration);
            const clip=spans.find(s=>s.start===time)??spans[0];
            if(clip)gaps.push(...verifyGuideClip(id,scene,raid,plan.layers,step,resolved,draw,locate,mechanicClip(clip,scene.duration),pack?.read));
          }
          if(!windows.length)gaps.push("Missing linked cue · "+title);
          if(time===undefined)gaps.push("Missing projected example · "+title);
          if(layer===feature&&time!==undefined){
            assert.equal(live.at(time)?.layer,layer,title);
            highlights++;
          }
          linked++;
        }
      }
    }
    // Supporting layers can drive the most important parts of a guide
    // without ever appearing as a card's starting cue.
    for(const layer of plan.layers){
      const t=layer.rule.trigger;
      if(t.kind==="debuff"&&t.subject.kind==="raid"&&resolved.get(layer)?.length){
        assert.ok(editor.some(o=>{
          const option=o.rule.trigger;
          return option.kind==="debuff"&&option.subject.kind==="raid"&&option.spell===t.spell;
        }),layer.name+" · missing player debuff in timing picker");
        for(const m of layer.marks){
          if(m.anchor?.kind!=="affected"||!m.anchor.dispelFirstWith)continue;
          const other=m.anchor.dispelFirstWith;
          assert.ok(stats.actors.some(p=>stats.combat.units[p.id]?.auras.some(a=>a.harmful&&a.spell===other)),
            layer.name+" · missing secondary debuff in anchor picker");
        }
      }
    }
    for(const [i,step] of plan.steps!.entries()){
      pairs++;
      const layer=plan.layers[step.cue!];
      const spans=throughSpans(recordedSpans(layer,resolved.get(layer)!,scene.duration,stats),step,plan.layers,resolved,scene.duration);
      if(step.through!==undefined&&c.kind==="Kill"){
        const last=plan.layers[step.through],waves=cueSpans(last,resolved.get(last)!,scene.duration);
        // A different raid can skip an add wave entirely. Require the
        // actual follow-up on the curated pull, and check every observed
        // wave even on alternative recordings.
        if(last.rule.trigger.kind!=="add"||single||!step.example)
          assert.ok(waves.length,step.title+" · missing follow-up");
        // A shared phase aura can close several different cards. Pair each
        // occurrence with its own cue and still require coverage in both directions.
        const shared=plan.steps!.filter(other=>other.through===step.through);
        if(shared.length>1){
          const starts=shared.flatMap(other=>{
            const cue=plan.layers[other.cue!];
            return cueSpans(cue,resolved.get(cue)!,scene.duration).map(s=>({...s,other}));
          });
          for(const wave of waves)assert.equal(starts.filter(s=>Math.abs(s.start-wave.start)<=100).length,1,
            step.title+" · missing or ambiguous phase cue");
          for(const span of spans)assert.ok(waves.some(w=>Math.abs(span.start-w.start)<=100&&span.end>=w.end),
            step.title+" · did not play through its phase");
        }
        for(const wave of waves){
          const span=shared.length>1?spans.find(s=>Math.abs(s.start-wave.start)<=100):spans.findLast(s=>s.start<=wave.start);
          if(shared.length>1&&!span)continue;
          assert.ok(span&&span.end>=wave.end,step.title+" · incomplete follow-up");
          // A newer call (e.g. Ruination during a slow) may own the caption.
          // Its arrival must not truncate the loop or hide the follow-up.
          for(const time of [Math.max(span.start,wave.start),wave.end-1]){
            const call=live.at(time);
            assert.ok(call&&live.include(call,last),step.title+" · hidden follow-up");
            assert.ok(call.step===step||call.start>span.start&&call.end>time,step.title+" · unexpected call");
          }
        }
      }
      if(!spans.length)continue;
      assert.ok(spans.every(s=>s.start>=0&&s.end>s.start&&s.end<=scene.duration));
      // Health thresholds and stacks are edited after choosing the event.
      const trigger=layer.rule.trigger;
      function event(t:typeof trigger){
        return [t.kind,"entry" in t?t.entry:0,"spell" in t?t.spell:0,
          "subject" in t?t.subject.kind:"","subject" in t&&t.subject.kind==="boss"?t.subject.entry:0].join("/");
      }
      const key=event(trigger);
      assert.ok(editor.some(o=>event(o.rule.trigger)===key),step.title+" · missing from timing picker");
      if("spell" in trigger)assert.ok(palette.mechanics.some(a=>a.rule&&event(a.rule.trigger)===key),
        step.title+" · missing from encounter assets on "+c.id);
      for(const span of spans){
        const [start,end]=mechanicClip(span,scene.duration);
        assert.ok(start<=span.start&&span.start<end&&end<=scene.duration);
        if(!span.application)assert.ok(end>=span.end,step.title+" · incomplete replay");
        assert.ok(live.at(span.start),step.title+" · no live cue");
      }
      if(spans.some(s=>live.at(s.start)?.layer===layer))seen.add(i);
      matched++;
      if(c.kind==="Kill")kills.add(i);
    }
  }
  steps+=plan.steps!.length;killSteps+=kills.size;
  console.log(room.name,seen.size+"/"+plan.steps!.length,"steps matched across",pulls.length,"pulls");
  for(const [i,step] of plan.steps!.entries()){
    if(!seen.has(i))gaps.push(room.name+" · "+step.title);
    else if(!kills.has(i))console.log("  Only seen on wipes · "+step.title);
  }
}
console.log({steps,killSteps,attempts,matched,pairs,linked,highlights});
if(single||report.code===showcase.code){
  assert.equal(linked,steps);
  assert.equal(highlights,ids.length);
}
assert.deepEqual(gaps,[],"No recorded example for "+gaps.join(", "));
