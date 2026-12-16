import {test} from "node:test";
import assert from "node:assert/strict";
import {aggregate,encounters,matchingPulls,parseReport,raidActivity,participants,guildAttendance,profilePath,readProfile,reportRows} from "../src/library-data.ts";
import {seals,emblem} from "../src/library-art.ts";
import {boardPreview} from "../src/library-boards.ts";
import type {Fight,Listing} from "../src/library-wcl.mjs";
import type {Chapter} from "../src/raid.ts";

test("report import accepts WCL deep links and preserves their fight",()=>{
  const code="GxCpwQB94D8jnatZ";
  assert.deepEqual(parseReport(code),{code});
  for(const suffix of ["?fight=56&type=damage","#fight=56","?foo=2#fight=56"])
    assert.deepEqual(parseReport("https://forever.warcraftlogs.com/reports/"+code+suffix),{code,fight:56});
  assert.equal(parseReport("https://notwarcraftlogs.com/reports/"+code),undefined);
  assert.equal(parseReport("https://warcraftlogs.com.example.net/reports/"+code),undefined);
});
const chapters:Chapter[]=[
  {id:1,title:"A",start:0,duration:45000,kind:"Wipe",encounterID:1},
  {id:2,title:"A",start:50000,duration:60000,kind:"Kill",encounterID:1},
  {id:3,title:"B",start:115000,duration:1000,kind:"Trash",reason:"skipped"}
];
test("the full-raid preview batches six distinct metrics, isolates empty scores and shares requests",async()=>{
  const cache=new Map(),signal=new AbortController().signal;
  const category={encounter:30000,partition:1,difficulty:3,size:20};
  let count=0;
  const query=async(q:string,s:{encounter:number})=>{
    count++;
    assert.equal(s.encounter,30000);
    assert.match(q,/tanks:characterRankings\(metric:dps,className:"Tanks"/);
    assert.match(q,/progress:fightRankings\(metric:progress/);
    assert.match(q,/speed:fightRankings\(metric:speed/);
    assert.match(q,/wdps:characterRankings\(metric:wdps/);
    assert.match(q,/dps:characterRankings\(metric:dps,partition/);
    assert.match(q,/hps:characterRankings\(metric:hps/);
    return {worldData:{encounter:{progress:1,speed:2,dps:3,hps:4,tanks:5,wdps:null}}};
  };
  const request=()=>boardPreview(query,signal,cache,category,["progress","speed","dps","hps","tanks","wdps"],value=>{
    if(value===null)throw Error("Unavailable");
    return {entries:[]};
  });
  const [a,b]=await Promise.all([request(),request()]);
  assert.equal(count,1);
  assert.equal(a,b);
  assert.deepEqual(a.tanks,[]);
  assert.ok(a.wdps instanceof Error);
});
test("profile links preserve spaces, non-ASCII names and realm identity",()=>{
  const ref={name:"Hacka Hål",kind:"character" as const,realm:"PvP",region:"eu"};
  assert.deepEqual(readProfile(profilePath(ref)),ref);
  assert.equal(readProfile("#profile/guild/%/pvp/eu"),undefined);
  assert.equal(readProfile("#profile/other/Bad/pvp/eu"),undefined);
  assert.equal(readProfile("#profile/character/Bad/pvp/eu/other"),undefined);
});
test("raid and kill summaries respect individual upload timestamps and exclude complete-raid fights",()=>{
  const report=(startTime:number,code:string,duration:number,actor:number,server:string)=>({
    startTime,code,masterData:{actors:[{id:actor,name:"P",server,subType:"Mage"},{id:999,name:"Bench",server,subType:"Warrior"}]},
    fights:[{id:1,encounterID:3337,startTime:0,endTime:duration,kill:true,friendlyPlayers:[actor,actor]},
      {id:2,encounterID:3337,startTime:0,endTime:1,kill:true,completeRaid:true,friendlyPlayers:[999]}]
  } as Listing);
  const reports=[report(0,"old",40000,1,"PvP"),report(60000,"new",50000,2,"pvp"),report(120000,"last",60000,1,"Normal")];
  const {kills,progress}=raidActivity(reports);
  assert.deepEqual(kills.map(k=>k.report.code),["last","new","old"]);
  assert.equal(progress[0].best?.report.code,"old");
  assert.deepEqual(guildAttendance(reports).rows.map(r=>[r.seen,r.cells.map(c=>c?.pulls)]),
    [[2,[1,1,undefined]],[1,[undefined,undefined,1]]]);
  assert.deepEqual(participants(reports).map(p=>[p.name,p.realm,p.pulls,p.kills]),[["P","PvP",2,2],["P","Normal",1,1]]);
});
test("each Forever boss gets its own crest geometry",()=>{
  const ids=Object.keys(seals).map(Number);
  assert.equal(ids.length,22);
  assert.equal(new Set(ids.map(id=>seals[id][3])).size,ids.length);
  assert.equal(new Set(ids.map(emblem)).size,ids.length);
  for(const id of ids){
    const svg=emblem(id);
    assert.match(svg,/^<svg class="painting" viewBox="0 0 100 100"/,seals[id][0]);
    assert.doesNotMatch(svg,/undefined|NaN|<image|<script/);
  }
});
test("player rates use recorded fights, excluding other pulls and downtime",()=>{
  const a={id:5,name:"A",role:"Mage",damage:30,healing:0,taken:100,deaths:1,dispels:0,interrupts:1};
  const rows=aggregate({chapters,scores:{1:[a],2:[a,{...a,id:9}],3:[a]}});
  assert.equal(rows[0].duration,105000);assert.equal(rows[0].damage,60);
  assert.equal(rows[1].duration,60000);
  assert.equal(encounters(chapters)[0].chosen.id,2);
});
test("report feed filters require the same fight to match class, boss, length and outcome",()=>{
  const fights=chapters.map(c=>({id:c.id,encounterID:c.encounterID,startTime:c.start,endTime:c.start+c.duration,
    friendlyPlayers:c.id===1?[1]:[2],kill:c.kind==="Kill"} as Fight));
  const report={fights,masterData:{actors:[{id:1,subType:"Mage"},{id:2,subType:"Druid"}]}};
  const filter={role:"Mage",min:30,result:"Kill",encounter:1};
  assert.deepEqual(matchingPulls(report,filter),[]);
  assert.equal(matchingPulls(report,{...filter,role:"Druid"})[0].id,2);
  assert.deepEqual(matchingPulls(report,{...filter,result:"Wipe",min:60}),[]);
});
test("the report grid sorts a page without changing it and links each boss to its kill or last wipe",()=>{
  const fights=chapters.map(c=>({id:c.id,encounterID:c.encounterID??0,startTime:c.start,endTime:c.start+c.duration,
    name:c.title,kill:c.kind==="Kill"} as Fight));
  const first={code:"first",startTime:1000,endTime:130000,guild:{name:"Bravo"},fights:[
    ...fights,{...fights[1],completeRaid:true},{...fights[1],endTime:0}]} as Listing;
  const second={...first,code:"second",startTime:3000,endTime:60000,guild:{name:"Alpha"},fights:[fights[0]]};
  const page=[first,second],filter={role:"",min:0,result:"",encounter:0};
  const rows=reportRows(page,filter,"recent");
  assert.deepEqual(rows.map(r=>[r.report.code,r.duration,r.kills,r.wipes,r.groups[0].chosen.id]),
    [["second",57000,0,1,1],["first",129000,1,1,2]]);
  assert.equal(rows[1].groups[0].pulls.length,2);
  assert.equal(reportRows(page,filter,"duration")[0].report,first);
  assert.equal(reportRows(page,filter,"guild")[0].report,second);
  assert.equal(reportRows(page,filter,"kills")[0].report,first);
  assert.deepEqual(reportRows(page,{...filter,encounter:1,result:"Kill"},"recent").map(r=>r.report.code),["first"]);
  assert.deepEqual(reportRows(page,{...filter,encounter:2},"recent"),[]);
  assert.equal(page[0],first);
});
