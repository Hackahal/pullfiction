import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,type Strategy} from "../src/plan-document.ts";
import {mechanicClip,cueSpans,throughSpans,remapSteps,type TeachingStep} from "../src/plan-steps.ts";
import {positionConflicts} from "../src/plan-conflicts.ts";

function sample():Strategy{
  return {version:3,map:2981,encounter:3347,name:"Council",layers:[newLayer("Base"),newLayer("Stack"),newLayer("Spread")],
    steps:[
      {title:"Stack",instruction:"Move in",layers:[0,1],cue:1,frame:{x:50,y:-40,span:36}},
      {title:"Spread",instruction:"Get clear",layers:[0,2],frame:{eye:[40,50,80],aim:[40,50,40]}}
    ]};
}
const read=(s:Strategy)=>readStrategy(JSON.stringify(s),2981,3347);
test("standalone steps keep order, frames, linked layer and cue through export, import and layer edits",()=>{
  const doc=sample(),{layers,steps}=read(doc);
  assert.deepEqual(steps,doc.steps);
  const [a,b,c]=layers;
  const reordered=[b,c,structuredClone(c),a];
  remapSteps(steps!,layers,reordered);
  assert.deepEqual(steps![0].layers,[3,0]);
  assert.equal(steps![0].cue,0);
  assert.deepEqual(steps![1].layers,[3,1]);
  remapSteps(steps!,reordered,[c]);
  assert.deepEqual(steps![0].layers,[]);
  assert.equal(steps![0].cue,undefined);
  assert.deepEqual(steps![1].layers,[0]);
  delete doc.steps;
  assert.deepEqual(read(doc),doc);
});
test("a late Silken Tomb extends the Spider Form example only when the add was recorded",()=>{
  const {layers,steps}=sample(),step={...steps![0],through:0};
  layers[0].rule={title:"Silken Tomb",trigger:{kind:"add",entry:256746}};
  const spans=[{start:23000,end:53000,application:true}];
  const clip=(waves:{start:number;end:number}[])=>mechanicClip(throughSpans(spans,step,layers,
    new Map([[layers[0],waves]]),80000)[0],80000);
  assert.deepEqual(clip([]),[21500,38000]);
  assert.deepEqual(clip([{start:43000,end:55000}]),[21500,58500]);
});

test("a step can play through a second mechanic without extending the drawings or borrowing the next cycle",()=>{
  const doc=sample(),s=doc.steps![0];
  s.through=0;
  const {steps,layers}=read(doc);
  const [wrath,roots]=layers;
  wrath.rule={title:"Wrath",trigger:{kind:"debuff",spell:10,subject:{kind:"raid"}}};
  const spans=[{start:500,end:800},{start:3000,end:3400},{start:6000,end:6300}];
  const resolved=new Map([[wrath,[{start:1180,end:1800},{start:1181,end:2300},{start:6500,end:7100}]]]);
  assert.deepEqual(throughSpans(spans,s,layers,resolved,8000).map(v=>v.end),[2300,3400,7100]);
  assert.equal(spans[0].end,800);
  remapSteps(steps!,layers,[roots,wrath]);
  assert.equal(steps![0].through,1);
  remapSteps(steps!,[roots,wrath],[roots]);
  assert.equal(steps![0].through,undefined);
  s.through=1;
  assert.throws(()=>read(doc),/teaching step/);
});

test("a boss aura logged one millisecond before a player debuff belongs to that wave",()=>{
  const doc=sample(),s=doc.steps![0];
  s.through=0;
  const [buff,rip]=doc.layers;
  buff.rule={title:"Tether",trigger:{kind:"buff",spell:1270498,subject:{kind:"boss",entry:250077}}};
  rip.rule={title:"Rip",trigger:{kind:"debuff",spell:1286299,subject:{kind:"raid"}}};
  const spans=[{start:139276,end:144295}];
  const resolved=new Map([[buff,[{start:139275,end:166747},{start:179000,end:180000}]]]);
  assert.deepEqual(throughSpans(spans,s,doc.layers,resolved,190000),[{start:139276,end:166747}]);
  assert.equal(spans[0].end,144295);
});

test("reject malformed camera, title, instruction, missing and ambiguous layer references",()=>{
  const doc=sample();
  const invalid:Partial<TeachingStep>[]=[{layers:[0,0,1]},{layers:[3,1]},{cue:2},{cue:-1},{title:" "},
    {frame:{x:0,y:0,span:5}},{frame:{eye:[0,0,0],aim:[0,0,0]}},{instruction:"a".repeat(257)}];
  for(const partial of invalid)assert.throws(()=>read({...doc,steps:[{...doc.steps![0],...partial}]}),/teaching step/);
});
test("resolve repeated mechanics once per unique interval and limit clips to this recording",()=>{
  const layer=newLayer("Channel");
  layer.rule={title:"Tranquility",trigger:{kind:"channel",spell:740,subject:{kind:"raid"}}};
  const first={start:43988,end:51067},second={start:73146,end:73775};
  assert.deepEqual(cueSpans(layer,[second,first,{...first,actor:12}],80000),[first,second]);
  assert.deepEqual(cueSpans(layer,[],80000),[]);
  layer.rule={title:"Fixed",trigger:{kind:"clips"}};
  layer.marks=[{...first,note:"move",point:[0,0,0]},{...second,note:"stop",point:[1,1,1]}];
  assert.deepEqual(cueSpans(layer,[],45000),[{start:43988,end:45000}]);
});
test("a static teaching step resolves slot precedence across just its chosen layers even if hidden in the editor",()=>{
  const layers=sample().layers;
  layers.forEach((l,i)=>{
    l.visible=i!==1;
    l.marks.push({start:0,end:0,note:"",point:[i,0,0],assignment:{who:{kind:"slot",name:"Tank"}}});
  });
  const result=positionConflicts({layers,players:[],bindings:new Map(),resolved:new Map(),time:0,duration:0,
    standalone:layers[2],teaching:new Set(layers.slice(0,2))});
  assert.equal(result.conflicts[0].winner.layer,layers[1]);
  assert.deepEqual([...result.overridden],[layers[0].marks[0]]);
});
