// Compare the UI's alignment, membership and plotted totals with raw records.
// Never derive expected timestamps from the HUD's cast index or chart.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {compare,comparisonBins,pairedGroups,sharedCasts,reportLinks,type Sample} from "../src/comparison.ts";
import {comparisonFile} from "../src/comparison-file.ts";
import type {RecordEvent} from "../src/evidence.ts";
import type {Chapter,Raid} from "../src/raid.ts";

const [file,port]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Expected export path and replay port");
const raw=JSON.parse(readFileSync(file,"utf8")) as {actors:{type:string;id:number;petOwner?:number}[];events:RecordEvent[];
  fight:{gameZone:{id:number};chapters?:{id:number;gameZone?:{id:number}}[]}};
const players=new Set(raw.actors.filter(a=>a.type==="Player").map(a=>a.id));
const pets=new Map(raw.actors.filter(a=>a.type==="Pet").map(a=>[a.id,a.petOwner]));
async function get(path:string){
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" HTTP "+res.status);
  return res.json();
}
const raid:Raid=await get("raid.json");
const bosses=raid.chapters.filter(c=>c.encounterID&&!c.reason&&c.duration>0);
async function read(ch:Chapter){
  const {start,duration,id}=ch;
  const [stats,data]=await Promise.all([get("hud/"+id),get("evidence/"+id)]);
  assert.deepEqual([data.fight,data.start,data.duration],[id,start,duration]);
  const events=raw.events.filter(e=>!e.isFake&&!e.fake&&(e.fight==null||e.fight===id)&&e.timestamp>=start&&e.timestamp<=start+duration)
    .sort((a,b)=>a.timestamp-b.timestamp);
  const lives=raid.engagements!.filter(e=>e.fight===id);
  const unique=new Set(lives.filter(e=>e.boss&&lives.filter(m=>m.id===e.id).length===1).map(e=>e.id+"/"+e.instance));
  const occurrences=new Map<string,number>(),times=new Map<string,number>();
  for(const e of events){
    const spell=e.abilityGameID||e.ability?.guid;
    if(!spell||spell<=1||!unique.has(e.sourceID+"/"+(e.sourceInstance||1)))continue;
    if(e.type!=="begincast"&&e.type!=="cast")continue;
    const k=e.sourceID+"/"+(e.type==="begincast"?"start":"release")+"/"+spell;
    const n=(occurrences.get(k)??0)+1;
    occurrences.set(k,n);times.set(k+"/"+n,e.timestamp-start);
  }
  return {sample:{stats,data} as Sample,events,times,ch};
}
let pairs=0,anchors=0,unaligned=0,records=0,binsChecked=0;
for(const boss of new Set(bosses.map(c=>c.encounterID))){
  const copies=bosses.filter(c=>c.encounterID===boss);
  if(copies.length<2)continue;
  const ref=copies.find(c=>c.kind==="Kill")??copies.at(-1)!;
  const a=await read(ref);
  const map=(raw.fight.chapters?.find(c=>c.id===ref.id)?.gameZone??raw.fight.gameZone).id;
  const external=comparisonFile(raw,{encounterID:boss,difficulty:ref.difficulty,map});
  for(const c of copies){
    if(c===ref)continue;
    const b=await read(c);
    const fromFile=external.read(c.id,a.sample.stats.combat.spells);
    const links=reportLinks(a.sample.stats,fromFile.stats);
    assert.ok([...links].every(([left,right])=>left===right));
    const matches=sharedCasts(a.sample.stats,b.sample.stats);
    const expected=[...a.times].filter(([key])=>b.times.has(key)).map(([key,t])=>[key,t,b.times.get(key)]);
    assert.deepEqual(matches.map(m=>[m.key,m.a,m.b]).sort(),expected.sort());
    assert.deepEqual(sharedCasts(a.sample.stats,fromFile.stats,links).map(m=>[m.key,m.a,m.b]).sort(),expected.sort());
    anchors+=matches.length;pairs++;
    const chosen=matches.find(m=>m.kind==="start"&&m.a>10000&&m.b>10000)??matches[0];
    if(!chosen)unaligned++;
    const times=chosen?[a.times.get(chosen.key)!,b.times.get(chosen.key)!]:[0,0];
    const before=Math.min(10000,...times),after=Math.min(10000,ref.duration-times[0],c.duration-times[1]);
    for(const petsOn of [true,false]){
      const pair=compare(a.sample,b.sample,"damage",[times[0]-10000,times[0]+10000],[0,0],
        chosen?chosen.b-chosen.a:0,{},petsOn)!;
      const {bins,step}=comparisonBins(pair,80);
      const imported=compare(a.sample,fromFile,"damage",[times[0]-10000,times[0]+10000],[0,0],
        chosen?chosen.b-chosen.a:0,{},petsOn)!;
      assert.deepEqual(imported.right.rows,pair.right.rows);
      assert.deepEqual(comparisonBins(imported,80).bins,bins);
      const groups=pairedGroups(pair,"spell");
      for(const side of ["left","right"] as const){
        const {ch,events}=side==="left"?a:b;
        const t=times[side==="left"?0:1];
        const from=t-before,to=t+after;
        assert.deepEqual(pair[side].range,[from,to]);
        const hits=events.filter(e=>{
          if(e.timestamp<ch.start+from||e.timestamp>ch.start+to||e.type!=="damage"||!(Number(e.amount)>0))return false;
          const src=e.sourceID??0,dst=e.targetID??0;
          return players.has(petsOn?pets.get(src)??src:src)&&dst>0&&dst!==src&&!players.has(dst);
        });
        assert.deepEqual(pair[side].rows.map(r=>r.event),hits,"Pull "+ch.id);
        const total=hits.reduce((n,e)=>n+e.amount!,0);
        assert.equal(pair[side].total,total);
        assert.equal(groups.reduce((n,g)=>n+g[side].value,0),total);
        const expectedBins=new Array(Math.max(1,Math.ceil((to-from)/step))).fill(0);
        for(const e of hits){
          const index=Math.min(expectedBins.length-1,Math.floor((e.timestamp-ch.start-from)/step));
          expectedBins[index]+=e.amount;
        }
        assert.deepEqual(bins.map(bin=>bin[side]),expectedBins);
        records+=hits.length;binsChecked+=bins.length;
      }
    }
    const soul=matches.find(m=>m.kind==="start"&&m.spell===1270498);
    if(ref.id===33&&c.id===29&&soul){
      const p=compare(a.sample,b.sample,"damage",[soul.a-10000,soul.a+10000],[0,0],soul.b-soul.a)!;
      console.log("Soul Tether",p.left.range,p.left.total,p.right.range,p.right.total);
    }
  }
}
assert.ok(pairs&&records&&anchors);
console.log({pairs,anchors,unaligned,records,binsChecked});
