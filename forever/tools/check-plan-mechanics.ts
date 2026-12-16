// Compare portable rules from the standalone arena catalog with the original
// report. Only raw spell IDs, actor identities and record order supply expected times.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {resolveTiming,type Rule} from "../src/plan-timing.ts";
import {newLayer,readStrategy} from "../src/plan-document.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import type {HudData} from "../src/hud-data.ts";
import type {PlanArena} from "../src/plan-arena.ts";
import type {RecordEvent} from "../src/evidence.ts";

const [file,port]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Expected export path and replay port");
const raw=JSON.parse(readFileSync(file,"utf8")) as {actors:{type:string;id:number;gameID:number}[];events:RecordEvent[]};
async function get<T>(path:string):Promise<T>{
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" HTTP "+res.status);
  return res.json() as Promise<T>;
}
const raid=await get<Raid>("raid.json");
const council=await get<PlanArena>("arena/3347"),decay=await get<PlanArena>("arena/3344");
function find(room:PlanArena,spell:number,kind:string){
  const found=room.options.filter(o=>o.spell===spell&&o.rule.trigger.kind===kind);
  assert.equal(found.length,1,spell+" · "+kind);
  return found[0].rule;
}
const channel=find(council,1280634,"channel"),interrupt=find(council,1280634,"interrupt");
const windup=find(council,1280634,"cast"),sunfire=find(council,1280669,"cast");
const mycosis=find(decay,1258971,"debuff"),dispel=find(decay,1258971,"dispel");
const mave=raw.actors.find(a=>a.gameID===250085)!.id;
const saved=(room:PlanArena,rules:Rule[])=>{
  const layers=rules.map(rule=>({...newLayer(rule.title),rule}));
  const text=JSON.stringify({name:"Mechanics",map:room.map,encounter:room.encounter,version:3,layers});
  const restored=readStrategy(text,room.map,room.encounter);
  assert.deepEqual(restored.layers,layers);
  return restored.layers.map(l=>l.rule);
};
const plans=saved(council,[channel,interrupt,{...windup,until:interrupt},{...channel,until:interrupt},
  {...sunfire,until:windup,lead:500,tail:250}]);
const clears=saved(decay,[dispel,{...mycosis,until:dispel},{...mycosis,trigger:{...mycosis.trigger,untilDispel:true}},
  {...mycosis,trigger:{...mycosis.trigger,untilDispel:true,stacks:2}}] as Rule[]);
const totals={pulls:0,channels:0,interrupts:0,stoppedCasts:0,stoppedChannels:0,phases:0,open:0,dispels:0,removed:0,twoStacks:0};
for(const p of raid.chapters){
  if(p.reason||!p.duration||![3344,3347].includes(p.encounterID??0))continue;
  const [scene,stats]=await Promise.all([get<Scene>("chapter/"+p.id),get<HudData>("hud/"+p.id)]);
  const rows=raw.events.filter(e=>!e.isFake&&!e.fake&&e.fight===p.id&&e.timestamp>=p.start&&e.timestamp<=p.start+p.duration)
    .sort((a,b)=>a.timestamp-b.timestamp);
  const local=(e:RecordEvent)=>e.timestamp-p.start;
  const result=(rule:Rule)=>resolveTiming(rule,{raid,scene,stats}).windows;
  const pair=(rule:Rule)=>result(rule).map(w=>[w.start,w.end]);
  totals.pulls++;
  if(p.encounterID===3347){
    const events=rows.filter(e=>e.sourceID===mave&&e.abilityGameID===1280634&&
      (e.type==="begincast"||e.type==="cast"||e.type==="removebuff"&&e.targetID===mave)||
      e.targetID===mave&&e.type==="interrupt"&&e.extraAbilityGameID===1280634);
    const stops=events.filter(e=>e.type==="interrupt");
    assert.deepEqual(pair(plans[1]),stops.map(e=>[local(e),Math.min(p.duration,local(e)+5000)]));
    totals.interrupts+=stops.length;
    const windups:number[][]=[],kicks:number[][]=[],spans:number[][]=[];
    for(const [i,e] of events.entries()){
      if(e.type==="interrupt"){
        const prior=events.slice(0,i).findLast(r=>r.type==="begincast"||r.type==="cast");
        assert.ok(prior);
        if(local(e)>local(prior))(prior.type==="begincast"?windups:kicks).push([local(prior),local(e)]);
      }
      if(e.type==="cast"){
        const end=events[i+1];
        if(end&&(end.type==="removebuff"||end.type==="interrupt")&&local(end)>local(e))spans.push([local(e),local(end)]);
      }
    }
    assert.deepEqual(pair(plans[0]),spans,"channel spans · "+p.id);
    assert.deepEqual(pair(plans[2]),windups,"windup interrupt · "+p.id);
    assert.deepEqual(pair(plans[3]),kicks,"channel interrupt · "+p.id);
    totals.channels+=spans.length;totals.stoppedCasts+=windups.length;totals.stoppedChannels+=kicks.length;
    const phases=rows.filter(e=>e.type==="begincast"&&e.sourceID===mave&&e.abilityGameID===1280669).map(e=>{
      const end=events.find(r=>r.type==="begincast"&&r.timestamp>e.timestamp);
      return [Math.max(0,local(e)-500),end?Math.min(p.duration,local(end)+250):p.duration,!end];
    });
    assert.deepEqual(result(plans[4]).map(w=>[w.start,w.end,!!w.open]),phases);
    totals.phases+=phases.length;totals.open+=phases.filter(r=>r[2]).length;
  }else{
    const rowsForSpell=rows.filter(e=>e.abilityGameID===1258971||e.type==="dispel"&&e.extraAbilityGameID===1258971);
    const removed:number[][]=[],two:number[][]=[],all:number[][]=[];
    for(const [i,e] of rowsForSpell.entries()){
      if(e.type!=="dispel")continue;
      all.push([local(e),e.targetID!]);
      const earlier=rowsForSpell.slice(0,i).filter(r=>r.targetID===e.targetID);
      const loss=earlier.findLast(e=>e.type==="removedebuffstack"||e.type==="removedebuff")!;
      if(loss.type==="removedebuffstack")continue;
      assert.equal(loss.type,"removedebuff");assert.ok(local(e)-local(loss)<=1);
      const before=earlier.slice(0,earlier.indexOf(loss));
      const active=before.slice(before.findLastIndex(r=>r.type==="applydebuff"&&r.sourceID===loss.sourceID));
      assert.equal(active[0].type,"applydebuff");
      removed.push([local(active[0]),local(loss),e.targetID!]);
      const b=active.find(r=>(r.stack??1)>=2);
      if(b)two.push([local(b),local(loss),e.targetID!]);
    }
    const ordered=(rows:number[][])=>rows.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
    assert.deepEqual(ordered(result(clears[0]).map(w=>[w.start,w.actor!])),ordered(all));
    for(const [i,expected] of [[1,removed],[2,removed],[3,two]] as const)
      assert.deepEqual(ordered(result(clears[i]).map(w=>[w.start,w.end,w.actor!])),ordered(expected));
    totals.dispels+=all.length;totals.removed+=removed.length;totals.twoStacks+=two.length;
  }
}
assert.ok(totals.phases&&totals.channels&&totals.stoppedCasts&&totals.stoppedChannels&&totals.twoStacks);
console.log(totals);
