// Compare the installed editor's plan timings against literal WCL event pairs.
// Run locally with a Forever report and the matching --hud server port.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {resolveTiming} from "../src/plan-timing.ts";
import {prepareFrame} from "../src/frame.ts";
import {reviewContext,layerReview,setPositionChecks,checkSummary} from "../src/plan-review.ts";
import {newLayer,type Mark} from "../src/plan-document.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import type {HudData} from "../src/hud-data.ts";

const [, ,input,port]=process.argv;
if(!input||!/^\d+$/.test(port??""))throw Error("Expected report path and local port");
const raw=JSON.parse(readFileSync(input,"utf8"));
async function get<T>(path:string):Promise<T>{
  const r=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!r.ok)throw Error(path+" "+r.status);
  return r.json() as Promise<T>;
}
const raid=await get<Raid>("raid.json");
const pulls=raid.chapters.filter(c=>c.encounterID===3349&&!c.reason);
assert.ok(pulls.length>1);
const boss=raw.actors.find((a:{gameID:number})=>a.gameID===250079);
assert.ok(boss,"Missing Wild King actor");
const rows=raw.events.filter((e:Record<string,unknown>)=>e.sourceID===boss.id && e.targetID===boss.id &&
  (e.type==="applybuff"||e.type==="removebuff") && [1268815,1268826,1268774,1269150].includes(Number(e.abilityGameID)));
let count=0,missing=0;
const positions={releases:0,observed:0,inside:0,gaps:0};
const simultaneous={times:0,players:0};
for(const pull of pulls){
  const scene=await get<Scene>("chapter/"+pull.id),stats=await get<HudData>("hud/"+pull.id);
  const chapter=raw.fight.chapters.find((f:{id:number})=>f.id===pull.id);
  assert.equal(pull.start,chapter.startTime);
  assert.equal(pull.duration,chapter.endTime-chapter.startTime);
  const at=prepareFrame(scene).positionAt;
  const check=reviewContext({raid,stats,scene},at,new Map());
  // Independent truth for player releases: source XY in the actual event.
  // Check 5 yd from camera home, using hundredths of a yard in the raw axes.
  const casts=new Map<string,Map<number,[number,number]>>();
  const players=new Set(stats.actors.map(p=>p.id));
  for(const ev of raw.events){
    if(ev.type!=="cast"||ev.fight!==pull.id||!players.has(ev.sourceID)||ev.resourceActor!==1||
       !ev.abilityGameID||ev.abilityGameID===1||!Number.isFinite(ev.x)||!Number.isFinite(ev.y)||(!ev.x&&!ev.y))continue;
    const key=ev.sourceID+"/"+ev.abilityGameID;
    if(!casts.has(key))casts.set(key,new Map());
    casts.get(key)!.set(ev.timestamp-chapter.startTime,[ev.x,ev.y]);
  }
  const simultaneousCasts=new Map<number,Map<number,[number,number]>>();
  for(const [key,expected] of casts){
    const [id,spell]=key.split("/").map(Number),name=stats.combat.names[id];
    const layer=newLayer("Check release");
    layer.rule={title:"After cast",lead:1000,trigger:{kind:"release",subject:{kind:"player",name},spell,duration:5000}};
    const mark:Mark={point:scene.origin,note:"Star",start:0,end:0,radius:5,
      assignment:{who:{kind:"player",name},check:"release"}};
    for(const result of check(layer,mark)){
      if(result.time===undefined||!expected.has(result.time))continue;
      const [x,y]=expected.get(result.time)!;
      expected.delete(result.time);
      positions.releases++;
      const reading=result.readings[0];
      assert.equal(reading.id,id);
      const p=reading.position;
      if(!p){
        console.log("Not measured",{pull:pull.id,id,spell,time:result.time,reason:reading.reason});
        const simultaneous=raw.events.filter((ev:Record<string,unknown>)=>
          ev.fight===pull.id&&ev.timestamp===chapter.startTime+result.time!);
        if(reading.reason==="Died at check"){
          assert.ok(simultaneous.some((ev:Record<string,unknown>)=>ev.targetID===id&&
            (ev.type==="death"||ev.type==="instakill")));
        }else{
          assert.equal(reading.reason,"Position gap · conflict");
          assert.ok(simultaneous.some((ev:Record<string,unknown>)=>ev.sourceID===id&&ev.resourceActor===1&&
            typeof ev.x==="number"&&typeof ev.y==="number"&&(ev.x!==x||ev.y!==y)));
        }
        positions.gaps++;continue;
      }
      const yards=Math.hypot(x+100*scene.origin[1],y-100*scene.origin[0])/100;
      assert.equal(p.kind,"observed");
      assert.ok(Math.abs(yards-p.distance)<1e-8);
      assert.equal(p.inside,yards<=5);
      if(!simultaneousCasts.has(result.time))simultaneousCasts.set(result.time,new Map());
      simultaneousCasts.get(result.time)!.set(id,[x,y]);
      positions.observed++;
      if(p.inside)positions.inside++;
    }
    assert.equal(expected.size,0,"Missing recorded release "+key);
  }
  // Build independent slot destinations from same-ms releases in the raw
  // file. Offset alternate slots by six yards to exercise both outcomes.
  for(const [time,events] of simultaneousCasts){
    if(events.size<2||time>=scene.duration)continue;
    const layer=newLayer("Same clock");
    layer.rule={title:"Clips",trigger:{kind:"clips"}};
    const bindings=new Map<string,string[]>();
    for(const [id,[x,y]] of events){
      const name="Slot "+bindings.size;
      const distance=bindings.size%2?6:0;
      bindings.set(name,[stats.combat.names[id]]);
      layer.marks.push({point:[y/100+distance,-x/100,0],note:"",start:time,end:time+1,
        assignment:{who:{kind:"slot",name}}});
    }
    setPositionChecks(layer,"start",5);
    const groups=layerReview(layer,{raid,stats,scene},at,bindings).occurrence(0);
    assert.equal(groups.length,1);
    assert.equal(groups[0].time,time);
    assert.deepEqual(checkSummary(groups[0].rows),{inside:Math.ceil(events.size/2),outside:Math.floor(events.size/2),estimates:0,gaps:0,dead:0,instructions:0});
    simultaneous.times++;simultaneous.players+=events.size;
  }
  for(const spell of [1268815,1268826,1268774,1269150]){
    const literal:number[][]=[];
    for(const ev of rows){
      if(ev.fight!==pull.id||ev.abilityGameID!==spell)continue;
      const ms=ev.timestamp-chapter.startTime;
      if(ev.type==="applybuff")literal.push([ms,chapter.endTime-chapter.startTime]);
      else if(literal.length)literal[literal.length-1][1]=ms;
    }
    const result=resolveTiming({title:"Form",trigger:{kind:"buff",subject:{kind:"boss",entry:250079},spell}},
      {scene,raid,stats});
    assert.deepEqual(result.windows.map(w=>[w.start,w.end]),literal,"Pull "+pull.id+" spell "+spell);
    if(!literal.length)missing++;
    count+=literal.length;
    if(pull.id>=71)console.log(pull.id,spell,literal);
  }
}
assert.ok(count>0,"No form intervals compared");
console.log({pulls:pulls.length,intervals:count,noMatch:missing});
assert.ok(positions.observed>0&&positions.inside>0&&positions.inside<positions.observed);
console.log(positions);
assert.ok(simultaneous.times>0,"No simultaneous formation samples compared");
console.log({simultaneous});

// Each individual start shown by the named enemy row must match a literal
// summon, even if several instances share a timestamp or a screen pixel.
const fungus=raw.actors.find((a:{gameID:number})=>a.gameID===274411);
if(fungus){
  const summons=raw.events.filter((e:Record<string,unknown>)=>e.targetID===fungus.id&&e.type==="summon");
  assert.ok(summons.length>0);
  const actual=raid.engagements?.filter(m=>m.id===fungus.id)
    .map(m=>[m.fight,m.instance,m.start].join("/")).sort();
  const expected=summons.map((e:Record<string,unknown>)=>[e.fight,e.targetInstance??1,e.timestamp].join("/")).sort();
  assert.deepEqual(actual,expected,"Fungus instance IDs and start times");
  console.log({summons:summons.length});
}
