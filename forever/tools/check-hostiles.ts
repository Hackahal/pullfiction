// node tools/check-hostiles.ts <report.json> <port>
// Compare by the raw (pull, actor, instance) tuple without the editor's key mapping.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import type {Raid} from "../src/raid.ts";
import type {HudData} from "../src/hud-data.ts";
import type {RecordEvent} from "../src/evidence.ts";

const [file,port]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Supply export and port");
const raw:RecordEvent[]=JSON.parse(readFileSync(file,"utf8")).events;
async function read<T>(path:string):Promise<T>{
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);assert.ok(res.ok,path);return res.json();
}
const raid=await read<Raid>("raid.json");
let pulls=0,enemies=0,repeated=0,starts=0,releases=0,samples=0;
const key=(id?:number,n?:number)=>id+"/"+(n||1);
for(const {id,start,duration,reason} of raid.chapters){
  if(reason||!duration)continue;
  const h=await read<HudData>("hud/"+id);
  assert.ok(h.enemies);
  const lives=raid.engagements!.filter(e=>e.fight===id);
  const expected=new Map(lives.map(e=>[key(e.id,e.instance),{
    begins:[] as number[][],ends:[] as number[][],hp:new Map<number,number[]>(),max:0
  }]));
  assert.equal(new Set(h.enemies.map(e=>e.id)).size,h.enemies.length);
  assert.deepEqual(new Set(h.enemies.map(e=>key(e.actor,e.instance))),new Set(expected.keys()));
  const local=raw.filter(e=>e.timestamp>=start&&e.timestamp<=start+duration&&
    (e.fight==null||e.fight===id)&&!e.fake&&!e.isFake).sort((a,b)=>a.timestamp-b.timestamp);
  for(const e of local){
    const t=e.timestamp-start,spell=e.abilityGameID||e.ability?.guid;
    const source=expected.get(key(e.sourceID,e.sourceInstance)),target=expected.get(key(e.targetID,e.targetInstance));
    if(source&&spell){
      if(e.type==="begincast")source.begins.push([t,spell]);
      if(e.type==="cast")source.ends.push([t,spell]);
    }
    for(const [unit,data] of [[source,e.sourceResources],[target,e.targetResources],
      [e.resourceActor===1?source:e.resourceActor===2?target:undefined,e]] as const){
      const hp=data?.hitPoints,max=data?.maxHitPoints;
      if(unit&&hp!=null&&max&&Number.isSafeInteger(hp)&&Number.isSafeInteger(max)&&max>0&&hp>=0&&hp<=max){
        unit.hp.set(t,[hp,max]);unit.max=max;samples++;
      }
    }
    if(target?.max&&!e.isFeign&&["death","instakill"].includes(e.type))target.hp.set(t,[0,target.max]);
  }
  for(const enemy of h.enemies){
    const ref=expected.get(key(enemy.actor,enemy.instance))!;
    const label="Pull "+id+" · "+enemy.name;
    const actual=h.combat.units[enemy.id];
    assert.deepEqual(actual.casts.map(c=>[c.start,c.spell]),ref.begins,label);
    assert.deepEqual(actual.releases,ref.ends,label);
    let i=-1;
    for(const [time,hp] of ref.hp){
      if(enemy.hp[i+1]?.[0]===time)i++;
      assert.deepEqual(enemy.hp[i]?.slice(1),hp,label+" at "+time);
    }
    assert.equal(i+1,enemy.hp.length,label);
    if(lives.some(e=>e.id===enemy.actor&&e.instance!==enemy.instance))repeated++;
    enemies++;starts+=ref.begins.length;releases+=ref.ends.length;
  }
  pulls++;
}
assert.ok(pulls&&enemies&&samples);
console.log({pulls,enemies,repeated,starts,releases,samples});
