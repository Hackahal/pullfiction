import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {openPlanFile,storeImport} from "../src/hud-plan-import.ts";
import {legacyInput,previewPages} from "../src/plan-legacy.ts";
import {readStrategy} from "../src/plan-document.ts";
import {handout} from "../src/plan-handout.ts";
import {activeWindow,resolveTiming,type Evidence} from "../src/plan-timing.ts";

const code="ABCDE12345abcdef",gameVersion="forever",map=2981;
const dest={map,encounter:3349,floor:(x:number,y:number)=>x+y,pull:{id:72,start:120000,duration:90000,
  recording:createHash("sha256").update("wcl:"+code).digest("hex")}};
const base={version:2,gameVersion,mapId:map,client:"wowf-1.60",name:"Summit",extension:"private"};
const circle={id:"zone",type:"circle",name:"Avoid",points:[[5,6,0]],notes:"private message",size:5,width:5.5,icon:"3",
  actor:"18:1",actorReport:code,color:"#ed7971",label:"Spread",comments:[{id:"thread",text:"private comment",createdAt:"2026-01-01T10:00:00Z"}]};
const page={id:"first",kind:"boss",name:"Pull",start:110000,end:130000,annotations:[circle]};
const snapshot={report:code,time:120000,actors:[{key:"18:1",type:"Player",class:"Mage",name:"Tess",position:[20,40,0],facing:1}]};
const plan={...base,steps:[{...page,snapshot},{id:"two",kind:"phase",start:0,end:50000,name:"Old fight",annotations:[
  {...circle,type:"marker",id:"marker",comments:[],hidden:true,locked:true}]}]};
const project={schema:1,plan,source:{fight:"run",map,gameVersion,code}};
const replay={report:{code},fight:{id:"run",startTime:20000,chapters:[{id:72,startTime:120000,endTime:210000}]},
  actors:[{id:18,type:"Player",name:"Tess"}],events:[{privateEvent:true}]};
const backup={format:"pullfiction.project",version:1,project,replay};

test("raid pages match chapter timestamps, preserve snapshot links and exclude the old fight",async()=>{
  const result=await openPlanFile(new File([JSON.stringify(backup)],"project.json"),dest);
  assert.ok("input" in result);
  assert.deepEqual(result.pages.map(p=>[p.selected,p.count]),[[true,2],[false,1]]);
  const next=result.convert(new Set(["first"]));
  assert.equal(next.layers.length,2);
  assert.deepEqual(next.layers.map(l=>l.name),["Positions · Pull","Spread · Pull"]);
  assert.deepEqual(next.steps,[{title:"Pull",instruction:"",layers:[0,1],cue:0}]);
  const [position,area]=next.layers.map(l=>l.marks[0]);
  assert.deepEqual(position.point,[20,40,60]);
  assert.deepEqual(position.assignment?.who,{kind:"player",name:"Tess"});
  assert.deepEqual(area.point,position.point);
  assert.deepEqual(area.anchor,{kind:"player",name:"Tess"});
  assert.equal(area.radius,5);
  assert.equal(area.color,circle.color);
  assert.equal(area.stroke,circle.width);
  assert.equal(area.privateNotes?.comments[0].at,Date.parse(circle.comments[0].createdAt));
  assert.equal(area.privateNotes?.text,circle.notes);
  const rule=next.layers[0].rule;
  assert.deepEqual(rule.trigger,{kind:"fixed",start:10000,end:30000});
  const {windows}=resolveTiming(rule,{scene:{duration:90000}} as Evidence);
  assert.deepEqual([0,10000,30000,20000].map(t=>activeWindow(windows,t,90000)),[false,true,false,true]);
  const raw=JSON.stringify(next);
  assert.doesNotMatch(raw,/privateEvent/);
  assert.deepEqual(readStrategy(raw,map,3349).legacy?.plan,plan);
  const share=handout(next,new Set([0]),false);
  assert.doesNotMatch(share.raw,/private|legacy|Old fight|ABCDE12345/);
  assert.match(share.raw,/Spread/);
  assert.throws(()=>handout(next,new Set([0]),true),/named player/);
});

test("only verified clocks restore intervals and only matching IDs can become moving attachments",async()=>{
  for(const other of [{...dest,pull:undefined},{...dest,pull:{...dest.pull,recording:"different"}},
    {...dest,pull:{...dest.pull,start:120005}}]){
    const input=await legacyInput(backup,other);
    assert.equal(input.clock,undefined);
    const {pages,convert}=previewPages(input,other);
    assert.ok(pages[0].warnings.includes("Needs timing"));
    const doc=convert(new Set(["two"]));
    assert.deepEqual(doc.layers[0].rule.trigger,{kind:"always"});
    assert.equal(doc.layers[0].visible,false);
    assert.equal(doc.layers[0].locked,true);
    assert.deepEqual(doc.layers[0].marks[0].anchor,{kind:"player",name:"Tess"});
    assert.equal(doc.layers[0].marks[0].marker,3);
    assert.deepEqual(doc.steps?.[0].layers,[]);
  }
  const input=await legacyInput({...backup,replay:null,project:{...project,source:{...project.source,fight:72}}},dest);
  assert.equal(input.clock?.offset,0);
  const page=previewPages(input,dest).pages[1];
  assert.equal(page.layers[0].marks[0].anchor,undefined);
  assert.match(page.warnings.join(" "),/Unresolved attachment/);
});

test("original route files, shape directions and lock changes survive conversion",async()=>{
  const original={...base,version:1,markers:[[3,5,0]],route:[[1,2,0],[1,8,0]]};
  const v1=previewPages(await legacyInput(original,dest),dest).convert(new Set(["legacy-step"]));
  assert.deepEqual(v1.layers[0].marks[1].shape,{kind:"route",points:[[1,8,9]]});
  const annotations=["arrow","route","drawing","polygon","cone","label","marker"].map((type,i)=>({
    ...circle,type,id:"mark"+i,comments:[],actor:undefined,locked:i>3,icon:"spell_fire_fireball",
    points:i===3?[[1,2,0],[3,2,0],[3,3,0]]:[[1,2,0],[1,8,0]]
  }));
  const {pages,convert}=previewPages(await legacyInput({...base,steps:[{...page,annotations}]},dest),dest);
  const doc=convert(new Set(["first"]));
  assert.deepEqual(doc.layers.map(l=>l.marks.length),[4,3]);
  const [arrow,route,draw,area,cone,label,marker]=doc.layers.flatMap(l=>l.marks);
  assert.deepEqual(arrow.to,[1,8,9]);
  assert.deepEqual([route,draw,area,cone].map(m=>m.shape?.kind),["route","freehand","area","cone"]);
  assert.equal(cone.shape?.angle,60);
  assert.equal(cone.shape?.points[0][1],7);
  assert.equal(label.note,"Spread");
  assert.equal(marker.stamp,undefined);
  assert.match(pages[0].warnings.join(" "),/Icon lacks/);
});

test("incompatible projects cannot change a different raid",async()=>{
  await assert.rejects(legacyInput(plan,{...dest,map:3052}),/2981/);
  await assert.rejects(legacyInput({...backup,replay:{...replay,report:{code:"different"}}},dest),/disagree/);
  await assert.rejects(legacyInput({...backup,version:2},dest),/version/);
  await assert.rejects(legacyInput({...base,gameVersion:"vanilla",client:"vanilla-1.12.1",mapId:409,steps:[page]},dest),/Forever/);
  await assert.rejects(openPlanFile(new File(["{"],"broken.json"),dest),/current plan kept/);
});

test("a failed import protects both previous on-disk generations",()=>{
  const data=new Map([["plan","old"],["plan.backup","older"]]);
  const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{
    if(v==="too big")throw Error("quota");
    data.set(k,v);
  },removeItem:(k:string)=>data.delete(k)};
  assert.throws(()=>storeImport(storage,"plan","old","too big"),/quota/);
  assert.deepEqual([...data.values()],["old","older"]);
  data.delete("plan.backup");
  assert.throws(()=>storeImport(storage,"plan","old","too big"),/quota/);
  assert.deepEqual([...data.values()],["old"]);
  storeImport(storage,"plan","old","new");
  assert.deepEqual([...data.values()],["new","old"]);
});
