import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,type Mark,type Strategy} from "../src/plan-document.ts";
import {handout} from "../src/plan-handout.ts";
import {commonStyle,styleMarks} from "../src/plan-style.ts";
import {inks,paintColor} from "../src/plan-ink.ts";

function point():Mark{return {note:"Stack",point:[1,2,3],start:0,end:0};}
function documentWith(mark:Mark):Strategy{
  const layer=newLayer("Positions");
  layer.marks.push(mark);
  return {version:3,name:"Raid",encounter:3349,map:2981,layers:[layer],
    steps:[{title:"Stack",instruction:"",layers:[0]}]};
}

test("changing one mixed property preserves geometry, colors, assignments and unrelated styles",()=>{
  const ring:Mark={...point(),radius:8,color:"#FF5CAE",stroke:6,fill:"hatch"};
  const cone:Mark={...point(),shape:{kind:"cone",points:[[5,6,3]],angle:90}};
  const arrow:Mark={...point(),to:[3,2,3],ink:"violet"};
  const label:Mark={...point(),assignment:{who:{kind:"slot",name:"Tank"}}};
  const items=[ring,cone,arrow,label],before=structuredClone(items);
  assert.deepEqual(commonStyle(items),{paths:3,closed:2,color:undefined,stroke:undefined,fill:"hatch"});
  styleMarks(items,{stroke:4});
  assert.deepEqual(items,before.map((m,i)=>i===3?m:{...m,stroke:4}));
  styleMarks(items,{fill:"clear"});
  assert.deepEqual(items.map(m=>m.fill),["clear","clear",undefined,undefined]);
  assert.equal(commonStyle(items).stroke,4);
  styleMarks(items,{color:"#F21B85"});
  assert.ok(items.every(m=>!m.ink&&paintColor(m)==="#F21B85"));
  assert.equal(commonStyle(items).color,"#f21b85");
  styleMarks(items,{ink:"gold"});
  assert.ok(items.every(m=>!m.color&&paintColor(m)===inks.gold));
});

test("older plans use the original defaults and handouts keep authored styles without private text",()=>{
  const ring:Mark={...point(),radius:5,privateNotes:{text:"confidential",comments:[]}};
  const doc=documentWith(ring);
  const old=readStrategy(JSON.stringify(doc),2981,3349);
  assert.deepEqual(commonStyle(old.layers[0].marks),{paths:1,closed:1,color:inks.mint.toLowerCase(),stroke:3,fill:"solid"});
  const style={color:"#f22C6b",stroke:5.5,fill:"hatch"} as const;
  styleMarks([ring],style);
  const saved=readStrategy(JSON.stringify(doc),2981,3349);
  const raw=JSON.stringify(handout(saved,new Set([0]),true).doc);
  assert.ok(!raw.includes("confidential"));
  const [copy]=readStrategy(raw,2981,3349).layers[0].marks;
  assert.deepEqual(copy,{...point(),radius:5,...style});
});

test("import rejects malformed drawing properties",()=>{
  for(const bad of [{color:"fff"},{color:"#aabbcc00"},{color:"var(--x)"},{stroke:0},{stroke:8.1},{stroke:"4"},{fill:"unknown"}]){
    const raw=JSON.stringify(documentWith(Object.assign(point(),bad)));
    assert.throws(()=>readStrategy(raw,2981,3349),/drawing/);
  }
});
