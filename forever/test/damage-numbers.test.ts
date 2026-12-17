import test from "node:test";
import assert from "node:assert/strict";
import {hitText,numberDefaults,numberStream,placeNumbers,type Hit} from "../src/damage-numbers.ts";
import type {Evidence,RecordEvent} from "../src/evidence.ts";
import type {Obstacle} from "../src/plate-layout.ts";

const enemies=[1,2].map(instance=>({id:40+instance,actor:8,instance,name:"Treant",boss:false,hp:[]}));
const hit=(ms:number,amount:number,other:Partial<RecordEvent>={}):RecordEvent=>({
  type:"damage",timestamp:10000+ms,sourceID:2,targetID:8,amount,hitType:1,abilityGameID:1,...other
});
function stream(...events:RecordEvent[]){
  const data:Evidence={events,players:{2:true,3:true},owners:{4:2},start:10000,duration:60000,fight:1};
  return numberStream(data,enemies);
}
test("a burst advances with the clock, never reveals future damage and rewinds exactly",()=>{
  const read=stream(hit(0,100),hit(143,240),hit(399,83),hit(400,50));
  const s=numberDefaults();
  const first=read(0,s,0);
  assert.equal(first[0].amount,100);
  assert.equal(read(142,s,0)[0].amount,100);
  assert.equal(read(143,s,0)[0].count,2);
  assert.deepEqual(read(400,s,0).map(h=>h.amount),[423,50]);
  assert.deepEqual(read(1150,s,0).map(h=>h.amount),[50]);
  assert.deepEqual(read(1600,s,0),[]);
  assert.deepEqual(read(0,s,0),first);
});
test("attacker and recipient selection resolve duplicate enemies, pet ownership and current target",()=>{
  const read=stream(hit(0,111),hit(1,151,{targetInstance:2,sourceID:4}),
    hit(2,159,{sourceID:8,sourceInstance:2,targetID:3}),hit(3,14,{targetInstance:9}));
  const s=numberDefaults();
  assert.deepEqual(read(10,s,0).map(h=>h.target),[41,42,3]);
  assert.deepEqual(read(10,{...s,from:2,to:"selected"},42).map(h=>h.amount),[151]);
  assert.deepEqual(read(10,{...s,from:2,to:"selected"},0),[]);
  assert.deepEqual(read(10,{...s,from:"raid",pets:false},0).map(h=>h.amount),[111]);
  assert.deepEqual(read(10,{...s,from:"selected",to:"raid"},42).map(h=>h.amount),[159]);
  assert.equal(read(10,{...s,to:"enemies"},0).length,2);
});
test("only effective amounts are displayed, with distinct miss, crit and periodic controls",()=>{
  const read=stream(hit(20,0,{hitType:8}),hit(21,0,{hitType:2}),hit(22,1200,{hitType:2}),
    hit(30,850,{abilityGameID:32,tick:true}),hit(31,200,{type:"heal",abilityGameID:33,targetID:2,overheal:300}),
    hit(32,0,{type:"heal",targetID:2,overheal:200}),hit(33,50,{type:"absorbed"}));
  const s=numberDefaults();
  const h=read(35,s,0)[0];
  assert.equal(h.amount,2050);assert.equal(h.crit,false);assert.equal(h.spell,0);
  assert.equal(read(35,{...s,minimum:1000},0)[0].amount,1200);
  assert.equal(read(35,{...s,crits:true},0)[0].crit,true);
  assert.equal(read(35,{...s,ticks:false},0)[0].amount,1200);
  assert.equal(read(35,{...s,melee:false},0)[0].amount,850);
  assert.deepEqual(read(35,{...s,group:"spell"},0).map(h=>h.spell),[1,32]);
  assert.deepEqual(read(35,{...s,spells:new Set([32])},0).map(h=>h.amount),[850]);
  assert.deepEqual(read(35,{...s,group:"single",heals:true,misses:true},0).map(h=>hitText(h,true)),["Parry","1.2k","850","+200"]);
});
const clash=(a:Obstacle,b:Obstacle)=>a.left<b.left+b.width&&a.left+a.width>b.left&&a.top<b.top+b.height&&a.top+a.height>b.top;
test("a tall boss under its unit frame keeps readable damage without drawing over the HUD",()=>{
  const obstacles=[{left:483,top:56,width:314,height:154},{left:714,top:52,width:336,height:526}];
  const plates=[{left:447,top:289,width:181,height:49}];
  const points=new Map([[41,{x:640,y:211,footX:640,footY:434}]]);
  const read=stream(...Array.from({length:120},(_,i)=>hit(i*10,240)));
  const boxes=placeNumbers(read(1100,numberDefaults(),0),1100,numberDefaults(),0,points,plates,obstacles,1280,720,new Map(),()=>false);
  assert.ok(boxes.length>=2);
  for(const a of boxes)for(const b of [...plates,...obstacles,...boxes])if(a!==b)assert.ok(!clash(a,b));
});
test("crowd pressure prioritizes the selected target and limits the number of labels",()=>{
  const s=numberDefaults(),points=new Map<number,{x:number;y:number;footX:number;footY:number;boss:boolean}>();
  const hits:Hit[]=Array.from({length:100},(_,key)=>{
    const x=75+key%10*110,y=155+Math.floor(key/10)*50;points.set(key,{x,y,footX:x,footY:y,boss:key===95});
    return {key,target:key,at:0,spell:1,count:1,crit:key!==99&&key!==95,kind:"hit",amount:600};
  });
  const result=placeNumbers(hits,100,s,99,points,[],[],1280,720,new Map(),()=>false);
  assert.equal(result[0].hit.target,99);
  assert.equal(result[1].hit.target,95);
  assert.ok(result.length<=19&&result.length>5);
});
test("numbers stay beside the same actor when a plate blocks a previous lane",()=>{
  const s=numberDefaults(),points=new Map([[41,{x:540,y:360,footX:540,footY:400}]]);
  const hits=stream(hit(0,200))(300,s,0);
  const place=(blocked:Obstacle[])=>placeNumbers(hits,300,s,0,points,[],blocked,1280,720,new Map([[0,6]]),()=>false)[0];
  const before=place([]),after=place([before]);
  assert.equal(before.lane,6);
  assert.ok(!clash(before,after));
  assert.equal(after.left,before.left);
});
