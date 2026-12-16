// Match projected center XY against original WCL coordinates. The duplicated
// data here is deliberate. Reading scene track coordinates as the expected
// result would miss a wrong origin, wrong source or swapped actor instance.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {prepareFrame} from "../src/frame.ts";
import {anchorResolver} from "../src/plan-anchor.ts";
import {newLayer,readStrategy,type Anchor} from "../src/plan-document.ts";
import {resolveTiming} from "../src/plan-timing.ts";
import type {Raid} from "../src/raid.ts";
import type {Scene} from "../src/scene.ts";
import type {HudData} from "../src/hud-data.ts";
import type {RecordEvent} from "../src/evidence.ts";

const [file,port]=process.argv.slice(2);
if(!file||!/^\d+$/.test(port??""))throw Error("Expected export path and replay port");
const raw=JSON.parse(readFileSync(file,"utf8")) as {actors:{id:number;name:string;type:string;gameID:number}[];events:RecordEvent[]};
const roster=new Map(raw.actors.map(a=>[a.id,a]));
async function get<T>(path:string):Promise<T>{
  const res=await fetch("http://127.0.0.1:"+port+"/"+path);
  if(!res.ok)throw Error(path+" HTTP "+res.status);
  return res.json() as Promise<T>;
}
const raid=await get<Raid>("raid.json");
let pulls=0,players=0,bosses=0,observed=0,gaps=0,rewinds=0,ambiguous=0;
const kathris=newLayer("Spread");
kathris.rule={title:"Malady",trigger:{kind:"debuff",subject:{kind:"raid"},spell:1270427}};
kathris.marks.push({anchor:{kind:"affected"},radius:5,point:[0,0,0],note:"Spread",start:0,end:0});
const plan=JSON.stringify({version:3,name:"Example",map:2981,encounter:3346,layers:[kathris]});
let attempts=0,probes=0,maxActive=0;
for(const {id,start,duration,reason,encounterID} of raid.chapters){
  if(reason||!duration)continue;
  const [scene,stats]=await Promise.all([get<Scene>("chapter/"+id),get<HudData>("hud/"+id)]);
  const rows=raw.events.filter(e=>(e.fight==null||e.fight===id)&&e.timestamp>=start&&e.timestamp<=start+duration);
  const xy=new Set<string>();
  for(const row of rows){
    function add(actor:number|undefined,n:number|undefined,r?:{x?:number;y?:number}){
      if(r?.x!=null&&r?.y!=null)xy.add([actor,n||1,row.timestamp-start,r.y/100,-r.x/100].join("/"));
    }
    add(row.sourceID,row.sourceInstance,row.sourceResources);
    add(row.targetID,row.targetInstance,row.targetResources);
    if(row.resourceActor===1)add(row.sourceID,row.sourceInstance,row);
    if(row.resourceActor===2)add(row.targetID,row.targetInstance,row);
  }
  const at=prepareFrame(scene).positionAt;
  const e={raid,scene,stats},locate=anchorResolver(e,at);
  for(const u of scene.units){
    const who=roster.get(u.id)!;
    let a:Anchor;
    if(u.type==="Player"){
      if(!stats.actors.some(p=>p.id===u.id))continue;
      a={kind:"player",name:who.name};players++;
    }else{
      if(!stats.bosses.some(b=>b.id===u.id))continue;
      a={kind:"boss",entry:who.gameID};bosses++;
    }
    const stamps=u.track.samples.map(p=>p.t);
    const results=stamps.map(t=>{
      const c=locate.one(a,t);
      if(!c.point){
        if(c.reason==="Multiple matching creatures"||c.reason==="Ambiguous player name")ambiguous++;
        else {assert.ok(!at(u,t)||at(u,t)?.kind==="unknown",id+" "+who.name+" "+c.reason);gaps++;}
      }else if(c.kind==="observed"&&!u.deaths?.some(d=>t>=d.start&&t<d.end)){
        assert.equal(c.id,u.id);
        assert.ok(xy.has([u.id,u.instance,t,c.point[0],c.point[1]].join("/")),id+" "+who.name+" at "+t);
        observed++;
      }
      return c;
    });
    for(let i=stamps.length-1;i>=0;i-=11){
      assert.deepEqual(locate.one(a,stamps[i]),results[i]);rewinds++;
    }
  }
  if(encounterID===3346){
    const layer=readStrategy(plan,scene.map,encounterID).layers[0];
    const windows=resolveTiming(layer.rule,e).windows;
    const active=new Set<number>();
    const timeline=new Map<number,RecordEvent[]>();
    for(const r of rows){
      if(r.isFake||r.fake||!r.targetID||roster.get(r.targetID)?.type!=="Player")continue;
      if(r.abilityGameID!==1270427&&(r.isFeign||!["death","instakill"].includes(r.type)))continue;
      const t=r.timestamp-start;
      const group=timeline.get(t)??[];group.push(r);timeline.set(t,group);
    }
    for(const [t,records] of [...timeline].sort(([a],[b])=>a-b)){
      for(const r of records){
        if(["applydebuff","refreshdebuff","applydebuffstack"].includes(r.type))active.add(r.targetID!);
        if(["removedebuff","death","instakill"].includes(r.type))active.delete(r.targetID!);
      }
      const found=locate.current(layer.marks[0].anchor!,t,layer,windows);
      assert.deepEqual(new Set(found.flatMap(c=>c.id?[c.id]:[])),active,"Bearers "+id+" · "+t);
      if(id===33&&t===154001)console.log("Malady",active.size,found.filter(c=>c.point).length,found.filter(c=>c.reason));
      maxActive=Math.max(maxActive,active.size);probes++;
    }
    assert.deepEqual(layer,kathris);
    attempts++;
  }
  pulls++;
}
console.log({pulls,players,bosses,observed,gaps,ambiguous,rewinds,attempts,probes,maxActive});
