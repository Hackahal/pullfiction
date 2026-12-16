import test from "node:test";
import assert from "node:assert/strict";
import {footprint,markerArea,dimension,orientCone,spellMarker} from "../src/plan-footprints.ts";
import {validMark,newLayer,readStrategy,type Mark} from "../src/plan-document.ts";
import {outline} from "../src/plan-ink.ts";
import {encounterAssets} from "../src/plan-studio.ts";

const cone={angle:120,radii:[15,10]},ring={angle:0,radii:[3]};
const catalog={version:"test",areas:{11:cone,12:ring}};
const marker=(id:number):Mark=>({start:0,end:0,note:"",point:[40,30,1],...spellMarker(id,1234,"Breath",footprint(id,"test",catalog))});

test("only matched builds and exact spell IDs can supply a radius, even with identical names and icons",()=>{
  assert.equal(footprint(11,"other",catalog),undefined);
  const scene={version:"test",duration:100,units:[],visuals:[]};
  const info={icon:1234,name:"Storm"};
  const e={scene,raid:{},stats:{bosses:[],actors:[],combat:{spells:{12:info,13:info}}}} as unknown as Parameters<typeof encounterAssets>[0];
  const a=encounterAssets(e,[12,13],0,catalog);
  assert.equal(a.mechanics.find(a=>a.spell===12)?.mark.radius,3);
  assert.equal(a.mechanics.find(a=>a.spell===13)?.mark.radius,undefined);
  assert.equal(markerArea(marker(13)),undefined);
});

test("a dual range cone keeps its angle, dimensions and icon after editing and export",()=>{
  const m=marker(11);
  assert.equal(orientCone(m,cone,()=>undefined),false);
  assert.ok(orientCone(m,cone,(x,y)=>x>40?undefined:y/30));
  assert.ok(validMark(m));
  assert.equal(dimension(markerArea(m)!),"15 / 10 yd · 120°");
  assert.equal(outline(m,()=>1).closed,true);
  m.shape!.points=[[40,60,1]];
  assert.deepEqual(markerArea(m),{radii:[30,20],angle:120});
  const l=newLayer("Breath");l.marks.push(m);
  const raw=JSON.stringify({name:"Raid",version:3,encounter:2,map:1,layers:[l]});
  assert.deepEqual(readStrategy(raw,1,2).layers[0].marks[0],m);
  assert.equal(validMark({...m,bands:[1.1]}),false);
  assert.equal(validMark({...m,spell:undefined}),false);
});

test("circle markers are terrain-sampled in world yards",()=>{
  const m=marker(12);
  assert.ok(validMark(m));
  const result=outline(m,(x,y)=>x+y);
  for(const p of result.points){
    assert.ok(p);
    assert.ok(Math.abs(Math.hypot(p[0]-40,p[1]-30)-3)<1e-6);
    assert.equal(p[2],p[0]+p[1]);
  }
});
