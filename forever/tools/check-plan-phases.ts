// Verify the same portable phase against raw health records on each attempt.
// Run with the saved two-layer standalone example or the built-in equivalent.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {newLayer,readStrategy} from "../src/plan-document.ts";
import {activeWindow,resolveTiming,type Rule} from "../src/plan-timing.ts";
import {phaseChannels} from "../src/hud-phase-track.ts";
import {replacePhaseRows,type Channel} from "../src/hud-channels.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import type {HudData} from "../src/hud-data.ts";
import type {RecordEvent} from "../src/evidence.ts";

const [file,port,example]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Expected export path and replay port, optionally a Burn plan");
const raw=JSON.parse(readFileSync(file,"utf8")) as {actors:{type:string;id:number;gameID:number}[];events:RecordEvent[]};
async function get<T>(path:string):Promise<T>{
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" HTTP "+res.status);
  return res.json() as Promise<T>;
}
const raid=await get<Raid>("raid.json");
const boss=raw.actors.find(a=>a.gameID===250077&&a.type==="NPC");
assert.ok(boss);
const rule:Rule={title:"Boss health",trigger:{kind:"health",entry:250077,from:30,to:15}};
const saved=example?readFileSync(example,"utf8"):JSON.stringify({name:"Example",version:3,map:2981,encounter:3346,
  phases:[{name:"Burn",rule}],layers:[{...newLayer("Positions"),rule:{...rule,phase:"Burn"}},
    {...newLayer("Move in"),rule:{...rule,phase:"Burn",lead:3000}}]});
const plan=readStrategy(saved,2981,3346);
assert.equal(plan.layers.length,2);
assert.equal(plan.phases?.length,1);
const prior=JSON.stringify(plan);
let pinned:Channel[]|undefined,probes=0,attempts=0;
for(const {id,start,duration,reason,encounterID} of raid.chapters){
  if(reason||!duration||encounterID!==3346)continue;
  const [scene,stats]=await Promise.all([get<Scene>("chapter/"+id),get<HudData>("hud/"+id)]);
  const evidence={scene,raid,stats};
  const hp:[number,number][]=[];
  for(const e of raw.events){
    if(e.fake||e.isFake||e.fight!==id||e.timestamp<start||e.timestamp>start+duration)continue;
    const source=e.sourceID===boss.id,target=e.targetID===boss.id;
    for(const s of [source&&e.sourceResources,target&&e.targetResources,
      (source&&e.resourceActor===1||target&&e.resourceActor===2)&&e]){
      if(s&&Number(s.maxHitPoints)>0)hp.push([e.timestamp-start,Number(s.hitPoints)/Number(s.maxHitPoints)]);
    }
  }
  hp.sort((a,b)=>a[0]-b[0]);
  assert.ok(hp[0][1]>.3);
  const from=hp.find(r=>r[1]<=.3)![0],to=hp.find(r=>r[1]<=.15)?.[0];
  const next=phaseChannels(plan.phases!,evidence,encounterID);
  pinned=pinned?replacePhaseRows(pinned,next):next;
  assert.deepEqual(pinned[0].marks!.items.map(i=>[i.t,i.end,!!i.open]),[[from,to??duration,!to]]);
  for(const [i,l] of plan.layers.entries()){
    const windows=resolveTiming(l.rule,evidence).windows;
    const begin=from-(i?3000:0);
    assert.deepEqual(windows.map(w=>[w.start,w.end,!!w.open]),[[begin,to??duration,!to]]);
    for(const t of [duration,to??duration,(to??duration)-1,begin+1,begin,begin-1,0,from]){
      assert.equal(activeWindow(windows,t,duration),t>=begin&&(to===undefined||t<to));
      probes++;
    }
  }
  assert.equal(JSON.stringify(plan),prior);
  console.log({id,from,to,open:to===undefined});attempts++;
}
assert.ok(attempts>1);
console.log({attempts,probes});
