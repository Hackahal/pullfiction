import test from "node:test";
import assert from "node:assert/strict";
import {auraTracker,type Aura} from "../src/hud-combat.ts";
import type {HudData} from "../src/hud-data.ts";
import {auraIndex,auraUptime,stackSections,uptimeText} from "../src/aura-lanes.ts";
import {clipLayout} from "../src/cast-lanes.ts";
import {positionStrips} from "../src/hud-workspace.ts";

function fixture(){
  const tracker=auraTracker(10000),first:Aura[]=[],second:Aura[]=[];
  const log=(target:number,spell:number,source:number,t:number,kind:string,stack?:number)=>
    tracker.observe(target,source,spell,t,kind,{timestamp:t,stack},target===1?first:second);
  log(1,21,5,500,"applybuff");
  log(2,21,5,700,"applybuff");
  log(1,22,6,800,"applydebuff");
  log(1,21,5,1300,"applybuffstack",2);
  log(1,21,5,1900,"refreshbuff");
  log(1,21,5,2100,"removebuffstack",1);
  log(1,21,6,2500,"applybuff");
  log(2,21,5,2600,"removebuff");
  log(1,21,5,3000,"removebuff");
  log(1,22,6,3200,"removedebuff");
  log(1,23,1,4000,"applybuff");
  tracker.death(1,5100,{timestamp:5100});
  log(1,21,6,6000,"refreshbuff");
  return {actors:[{id:1,name:"Kyn"},{id:2,name:"Bas"},{id:3,name:"Nef"}],
    combat:{units:{1:{auras:first},2:{auras:second}},spells:{21:{name:"Shield"},22:{name:"Curse"},23:{name:"Light"}}}
  } as unknown as HudData;
}

test("raid comparison includes missing recipients, with separate harmful and beneficial spells",()=>{
  const hud=fixture(),index=auraIndex(hud,false,10000,1000);
  assert.equal(index.initial,21);
  assert.deepEqual(index.choices.map(c=>[c.spell,c.players,c.active]),[[21,2,2],[23,1,0]]);
  assert.deepEqual(index.rows(0,21,"").map(r=>[r.id,r.uptime]),[[1,8600],[2,1900],[3,0]]);
  assert.deepEqual(index.rows(0,21," baS ").map(r=>r.id),[2]);
  assert.deepEqual(auraIndex(hud,true,10000,1000).rows(1,22,"").map(r=>[r.spell,r.uptime]),[[22,2400]]);
  assert.deepEqual(auraIndex(hud,true,10000,1000).rows(2,22,""),[]);
});
test("focus groups by spell, leads with the compared spell, and supports partial names and IDs",()=>{
  const index=auraIndex(fixture(),false,10000,1000);
  assert.deepEqual(index.rows(1,23,"").map(r=>r.spell),[23,21]);
  for(const q of ["ShIe","21"]){
    const row=index.rows(1,23,q)[0];
    assert.deepEqual(row.clips.map(a=>[a.source,a.end,a.last]),[[5,3000,"remove"],[6,5100,"death"],[6,10000,"unknown"]]);
    assert.equal(row.clips[2].first,"refresh");
    assert.equal(row.uptime,8600);
    assert.deepEqual(clipLayout(row.clips,.01,2).map(b=>b.count),[2,2,1]);
  }
});
test("refresh ticks do not split stack sections or add duplicate applications",()=>{
  const a=auraIndex(fixture(),false,10000,0).rows(1,21,"")[0].clips[0];
  assert.deepEqual(a.refresh,[1900]);
  assert.deepEqual(stackSections(a).map(s=>[s.start,s.end,s.count]),[[500,1300,1],[1300,2100,2],[2100,3000,1]]);
  assert.equal(auraUptime([a,a],1000),500);
});
test("short applications stay visible and small gaps cannot round up to full uptime",()=>{
  assert.equal(clipLayout([{spell:1,start:1,end:3}],.01,2)[0].width,2);
  assert.deepEqual([0,1,5000,9999,10000].map(t=>uptimeText(t,10000)),["0%","<0.1%","50%",">99.9%","100%"]);
});

test("untouched timelines line up above the transport without moving manual windows",()=>{
  const box={x:185,y:410,w:1051,h:276};
  const occupied=[{x:8,y:751,w:1404,h:162,weight:6},{x:16,y:58,w:260,h:294,weight:4}];
  const [buff,debuff]=positionStrips([box,box],[true,true],occupied,1420,920);
  assert.equal(buff.x,debuff.x);
  assert.equal(debuff.y-buff.y,box.h+8);
  assert.ok(debuff.y+box.h<=751-8);
  assert.ok(buff.x>=276);
});
