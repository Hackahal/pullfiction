import test from "node:test";
import assert from "node:assert/strict";
import {recordedDrawings,exampleOpening,recordingOptions} from "../src/plan-recording.ts";
import {newLayer,type Mark} from "../src/plan-document.ts";
import type {Evidence} from "../src/plan-timing.ts";
import type {Unit} from "../src/log.ts";

test("a crossing reorients the lane and escape arrows for each real cast",()=>{
  const u:Unit={id:1,instance:1,type:"NPC",entry:90,role:"Boss",track:{breaks:[],samples:[
    {x:0,y:0,t:1000,facing:null},{x:0,y:40,t:5000,facing:null},{x:0,y:0,t:9000,facing:null}
  ]}};
  const e={scene:{units:[u],duration:10000}} as unknown as Evidence;
  const draw=recordedDrawings(e,(_,t)=>({kind:"observed",x:0,y:t===1000?0:40,z:25,t,vx:0,vy:0,facing:null}),()=>3);
  const area:Mark={point:[0,-5,0],shape:{kind:"area",points:[[20,-5,0],[20,5,0],[0,5,0]]},
    replay:"crossing",start:0,end:0,note:"Lane"};
  const arrow:Mark={point:[10,0,0],to:[10,12,0],replay:"crossing",start:0,end:0,note:"Move"};
  const l=newLayer("Charge");
  l.rule.trigger={kind:"cast",spell:20,subject:{kind:"boss",entry:90}};
  l.marks=[area,arrow];
  const w={actor:1,start:0,end:5000,release:1000};
  assert.ok(recordingOptions(arrow,l).includes("crossing"));
  assert.deepEqual(draw(area,l,[w],1000)[0].point,[5,0,3]);
  assert.deepEqual(draw(arrow,l,[w],1000)[0].to,[-12,20,3]);
  assert.deepEqual(draw(arrow,l,[{...w,release:5000,end:9000}],5500)[0].to,[12,20,3]);
  assert.deepEqual(draw(arrow,l,[{...w,interrupted:true}],1000),[]);
});

const original:Mark={point:[20,20,0],start:0,end:0,note:""};
const window={start:500,end:6000,actor:1};
function fixture(){
  const units:Unit[]=Array.from({length:8},(_,i)=>({id:i+1,type:"Player",instance:1,entry:0,role:"",track:{samples:[],breaks:[]}}));
  units[0].track={samples:[0,500,1000,4500,5000,7000].map((t,i)=>({t,x:i*3,y:0,facing:null})),breaks:[]};
  for(const instance of [1,2])units.push({id:9,type:"NPC",entry:90,instance,role:"",track:{samples:[],breaks:[]}});
  const casts=[{start:500,end:2500,by:4,spell:15,outcome:"interrupt"}];
  const evidence={scene:{units,duration:9000},stats:{combat:{units:{9:{casts}}}}} as unknown as Evidence;
  return recordedDrawings(evidence,(u,t)=>({kind:"observed",x:u.id+(u.id>4?30:0),y:u.instance,z:0,t,vx:0,vy:0,
    facing:Math.PI/2,deadSince:u.id===1&&t>=3000?3000:undefined}),()=>0);
}

test("impact movement arrows need matching landings and observed uninterrupted movement",()=>{
  const player={type:"Player",id:2,instance:1,track:{samples:[{x:2,y:0,t:1100},{x:8,y:0,t:2100}],breaks:[] as number[]}};
  const hit={id:1,spell:1263733,ground:{stage:"Impact",point:{x:1,y:0},witness:1100}};
  const e={scene:{duration:9000,units:[player,{id:1,type:"NPC",instance:1}],
    visuals:[hit,hit,{...hit,id:3},{...hit,spell:15},{...hit,ground:{...hit.ground,witness:1150}}]}} as unknown as Evidence;
  const layer=newLayer("Spit"),arrow:Mark={...original,replay:"impactMove",to:[5,5,0]};
  layer.rule.trigger={kind:"cast",spell:1263726,subject:{kind:"boss",entry:90}};
  assert.ok(recordingOptions(arrow,layer).includes("impactMove"));
  const draw=()=>recordedDrawings(e,(_,t)=>({kind:"observed",x:t===1100?2:8,y:0,z:0,t,vx:0,vy:0,facing:null}),()=>0);
  const w={...window,release:1000},d=draw();
  assert.deepEqual([1099,1100,3600,1540].map(t=>d(arrow,layer,[w],t).length),[0,1,0,1]);
  assert.deepEqual(d(arrow,layer,[w],1100)[0].to,[8,0,0]);
  assert.deepEqual(d(arrow,layer,[{...w,release:1200}],1600),[]);
  player.track.breaks.push(1700);
  assert.deepEqual(draw()(arrow,layer,[w],1600),[]);
});

test("a removal arrow follows the player only until a confirmed removal, including after seeks",()=>{
  const aura={spell:42,harmful:true,start:500,end:4000,last:"remove"};
  const e={scene:{units:[{type:"Player",id:1,instance:1}],duration:9000},
    stats:{combat:{units:{1:{auras:[aura]}}}}} as unknown as Evidence;
  const draw=recordedDrawings(e,()=>undefined,()=>0,(_,t)=>({
    kind:"observed",x:t/100,y:0,z:0,t,vx:0,vy:0,facing:null
  }));
  const layer=newLayer("Miasma"),arrow:Mark={...original,replay:"toRemoval",to:[5,5,0]};
  layer.rule.trigger={kind:"debuff",subject:{kind:"raid"},spell:42};
  assert.ok(recordingOptions(arrow,layer).includes("toRemoval"));
  const at=(t:number)=>draw(arrow,layer,[window],t).map(m=>[m.point,m.to]);
  assert.deepEqual(at(4000),[]);
  assert.deepEqual(at(1000),[[[10,0,0],[40,0,0]]]);
  assert.deepEqual(at(2000),[[[20,0,0],[40,0,0]]]);
  aura.last="unknown";
  assert.deepEqual(at(1000),[]);
  e.stats.combat.units[1].auras.unshift({...e.stats.combat.units[1].auras[0],last:"remove",end:3000});
  const indexed=()=>draw(arrow,layer,[{...window,recordIndex:1}],1000).map(m=>m.to);
  assert.deepEqual(indexed(),[]);
  aura.last="remove";
  assert.deepEqual(indexed(),[[40,0,0]]);
});

test("add arrows and aura markers track the visible instance, including on backwards seeks",()=>{
  const units=[{type:"NPC",id:2,instance:1,entry:22},{type:"NPC",id:9,instance:1,entry:90},
    {type:"NPC",id:9,instance:2,entry:90}] as Unit[];
  const e={scene:{units,duration:9000},stats:{bosses:[{id:2}],enemies:[
    {actor:9,id:33,instance:1},{actor:9,id:34,instance:2}],combat:{units:{
    33:{auras:[{spell:42,start:1000,end:1500}]},34:{auras:[]}}}}} as unknown as Evidence;
  const draw=recordedDrawings(e,()=>undefined,()=>0,(u,t)=>({
    kind:"observed",x:u.id+t/1000,y:u.instance,z:0,t,vx:0,vy:0,facing:null
  }));
  const layer=newLayer("Horror"),w={...window,actor:9,instance:1},second={...w,instance:2};
  layer.rule.trigger={kind:"add",entry:90};
  const arrow:Mark={...original,replay:"toAdd",to:[5,5,0]};
  assert.ok(recordingOptions(arrow,layer).includes("toAdd"));
  const [a]=draw(arrow,layer,[second],1000);
  assert.deepEqual([a.point,a.to],[[3,1,0],[10,2,0]]);
  const aura:Mark={...original,replay:"addAura",spell:42};
  assert.deepEqual([999,1000,1500,1200].map(t=>draw(aura,layer,[w,second],t).map(m=>m.point[1])),[[],[1],[],[1]]);
  assert.deepEqual(draw(arrow,layer,[w],6000),[]);
  layer.rule.trigger={kind:"release",spell:42,duration:3000,subject:{kind:"boss",entry:22}};
  const target:Mark={...original,replay:"recipient"};
  assert.deepEqual(draw(target,layer,[{...w,actor:2,target:34}],1000)[0].point,[10,2,0]);
  assert.deepEqual(draw(target,layer,[w],1000),[]);
});

test("aura paths trim samples to the occurrence, split sparse gaps and leave the drawing intact",()=>{
  const draw=fixture(),l=newLayer("Drop");
  l.rule.trigger={kind:"debuff",subject:{kind:"raid"},spell:15};
  const m:Mark={...original,replay:"paths",shape:{kind:"route",points:[[0,0,0]]}};
  const paths=draw(m,l,[window],1000);
  assert.deepEqual(paths.map(p=>[p.point,...p.shape!.points]),[[[3,0,0],[6,0,0]],[[9,0,0],[12,0,0]]]);
  assert.deepEqual(m.shape!.points,[[0,0,0]]);
  assert.deepEqual(draw(m,l,[window],6000),[]);
  assert.deepEqual(draw({...m,replay:"example"},l,[window],1000),[]);
});

test("raid stacks dissolve once fewer than four living players remain",()=>{
  const draw=fixture(),l=newLayer("Split"),m:Mark={...original,replay:"groups",radius:8};
  assert.deepEqual(draw(m,l,[window],1000).map(p=>p.point),[[2.5,1,0],[36.5,1,0]]);
  assert.deepEqual(draw(m,l,[window],4000).map(p=>p.point),[[36.5,1,0]]);
});

test("a highlight prefers a visible formation and never jumps to a competing live cue",()=>{
  const draw=fixture(),l=newLayer("Split");
  l.rule.trigger={kind:"buff",subject:{kind:"boss",entry:90},spell:15};
  l.marks.push({...original,replay:"groups",radius:8});
  const spans=[{start:500,end:2200},{start:3000,end:5000}];
  const choose=(from:number,live=true)=>exampleOpening(l,spans,9000,t=>t>=from?l:undefined,draw,()=>0,live);
  assert.equal(choose(0),500);
  assert.equal(exampleOpening(l,spans,9000,()=>l,draw,()=>0,true,2),3000);
  assert.equal(exampleOpening(l,spans,9000,t=>t<2500?l:undefined,draw,()=>0,true,2),500);
  assert.equal(choose(2500),3000);
  assert.equal(choose(6000),undefined);
  assert.equal(choose(6000,false),500);
});

test("a live cone tracks a turning caster in place and after moving, even before cast release",()=>{
  const boss={id:9,type:"NPC",instance:1,entry:90} as Unit;
  const e={scene:{units:[boss],duration:9000}} as unknown as Evidence;
  const layer=newLayer("Slash");
  layer.rule.trigger={kind:"cast",spell:15,subject:{kind:"boss",entry:90}};
  const cone:Mark={...original,replay:"caster",shape:{kind:"cone",angle:60,points:[[50,20,0]]}};
  const w={...window,actor:9,instance:1,release:3000};
  const draw=recordedDrawings(e,()=>undefined,()=>0,(_,t)=>({
    kind:"observed",x:t===3000?4:0,y:0,z:0,t,vx:0,vy:0,facing:t<2000?0:Math.PI/2
  }));
  for(const time of [1000,2000,3000,1000]){
    const [mark]=draw(cone,layer,[w],time);
    const [x,y]=mark.shape!.points[0];
    const [arrow]=draw({...original,replay:"caster",to:[50,20,0]},layer,[w],time);
    assert.deepEqual(arrow.to,[x,y,0]);
    assert.equal(arrow.shape,undefined);
    assert.deepEqual(mark.point,[time===3000?4:0,0,0]);
    assert.ok(Math.abs(x-mark.point[0]-(time<2000?30:0))<1e-8);
    assert.ok(Math.abs(y-(time<2000?0:30))<1e-8);
  }
  assert.deepEqual(draw(cone,layer,[w],7000),[]);
});

test("only the engaged add instance, logged interrupt and caster facing at release can place marks",()=>{
  const draw=fixture(),l=newLayer("Adds"),w={...window,actor:9,instance:1};
  l.rule.trigger={kind:"add",entry:90};
  assert.deepEqual(draw({...original,replay:"adds"},l,[w],1000)[0].point,[39,1,0]);
  assert.deepEqual(draw({...original,replay:"adds"},l,[{...w,instance:3}],1000),[]);
  l.rule.trigger={kind:"cast",spell:15,subject:{kind:"boss",entry:90}};
  const kick:Mark={...original,replay:"kick"};
  assert.deepEqual(draw(kick,l,[w],1000),[]);
  assert.deepEqual(draw(kick,l,[{...w,interrupted:true}],1000)[0].point,[4,1,0]);
  assert.deepEqual(draw(kick,l,[{...w,interrupted:true,start:0,castStart:500}],1000)[0].point,[4,1,0]);
  assert.deepEqual(draw(kick,l,[{...w,interrupted:true,start:0,castStart:600}],1000),[]);
  const cone:Mark={...original,replay:"facing",shape:{kind:"cone",points:[[25,20,0]]}};
  assert.deepEqual(draw(cone,l,[w],1000),[]);
  const projected=draw(cone,l,[{...w,release:3000}],1000)[0];
  assert.equal(projected.shape!.points[0][1]-projected.point[1],5);
  const arrow:Mark={...original,replay:"facing",to:[25,20,0]};
  assert.ok(recordingOptions(arrow,l).includes("facing"));
  assert.deepEqual(draw(arrow,l,[w],1000),[]);
  assert.deepEqual(draw(arrow,l,[{...w,release:3000}],1000)[0].to,projected.shape!.points[0]);
});
