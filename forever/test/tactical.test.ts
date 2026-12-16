import test from "node:test";
import assert from "node:assert/strict";
import {fitMap,gridStep,mapCeiling,mapInterior,mapLayers,mapPlate,mapRank,portraitCrop} from "../src/tactical-layout.ts";
import {encounterSpells,tacticalEffects} from "../src/tactical-effects.ts";
import {miniFloor,miniRenderer,type MiniView} from "../src/minimap.ts";
import {Vector3,type OrthographicCamera} from "three";

test("the minimap reuses the rendered floor across camera motion and vertical bobbing",()=>{
  const view:MiniView={pixels:248,x:-5050,y:5000,z:1042,span:80};
  const {floor}=miniFloor(view);
  assert.equal(floor.pixels,496);
  assert.equal(floor.span,160);
  const moved=miniFloor({...view,x:view.x+20,y:view.y-10,z:view.z+3},floor);
  assert.equal(moved.floor,floor);
  assert.equal(moved.dx,-.125);
  assert.equal(moved.dy,.25);
  assert.notEqual(miniFloor({...view,x:view.x+41},floor).floor,floor);
  assert.notEqual(miniFloor({...view,span:90},floor).floor,floor);
});

test("the minimap keeps north up and avoids a second combat pass during playback",()=>{
  const view:MiniView={pixels:248,x:-5050,y:5000,z:1042,span:80};
  let draws=0;
  const game={mapFloor(camera:OrthographicCamera,paint:()=>void){
    const north=new Vector3(view.x+view.span/2,view.y,view.z).project(camera);
    const east=new Vector3(view.x,view.y-view.span/2,view.z).project(camera);
    assert.ok(Math.abs(north.x)<1e-6&&Math.abs(north.y-1)<1e-6);
    assert.ok(Math.abs(east.x-1)<1e-6&&Math.abs(east.y)<1e-6);
    paint();
  }};
  const canvas={width:0,height:0};
  const gpu={mapTarget:()=>({draw:()=>draws++})};
  const mini=miniRenderer(...[canvas,game,{},gpu] as unknown as Parameters<typeof miniRenderer>);
  const draw=()=>mini.draw({...view},"classic");
  for(let i=0;i<120;i++)draw();
  assert.equal(draws,1);
  assert.equal(canvas.width,248);
  view.span=60;draw();
  view.pixels=300;draw();
  assert.equal(canvas.height,300);
  assert.equal(draws,3);
  mini.draw(undefined,"classic");
  draw();assert.equal(draws,3);
  mini.draw({...view},"fullbright");assert.equal(draws,4);
});

test("room-only replays and empty plan maps use the same floor identities, including adjoining ramps",()=>{
  const floor={area:"42:3",vertices:[],indices:[],fallback:[{area:"42:4",vertices:[],indices:[]}]};
  const plan={terrain:[],groups:[],floor};
  assert.deepEqual(mapInterior(plan),new Set(["42:3","42:4"]));
  assert.equal(mapInterior({...plan,terrain:["tile.adt"]}),undefined);
  assert.equal(mapInterior({...plan,floor:{...floor,fallback:[{...floor,area:"terrain"}]}}),undefined);
  assert.deepEqual(mapInterior({...plan,groups:[{placement:{instance:42},group:5}]} as unknown as Parameters<typeof mapInterior>[0]),
    new Set(["42:3","42:4","42:5"]));
});

test("map cuts through overhead structures above the highest selected landing",()=>{
  const floor={area:"42:0",vertices:[],indices:[]};
  assert.equal(mapCeiling(floor),undefined);
  assert.equal(mapCeiling({...floor,level:1042,fallback:[{...floor,level:1047}]}),1059);
});

test("2D excludes hills and upstairs water, keeps cave water and restores prior visibility for 3D",()=>{
  const layers=mapLayers();
  const objects=[true,true,true,true,true,false].map(visible=>({visible}));
  const state=()=>objects.map(o=>o.visible);
  layers.add(objects[0]); // terrain
  layers.add(objects[1]); // outdoor lake
  layers.add(objects[2],"42:1"); // pool above the raid
  layers.add(objects[3],"42:3"); // chamber
  layers.add(objects[4],"42:3"); // pool in the chamber
  layers.add(objects[5],"42:3"); // already culled
  const before=state();
  layers.draw(new Set(["42:3"]),()=>assert.deepEqual(state(),[false,false,false,true,true,false]));
  assert.deepEqual(state(),before);
  assert.throws(()=>layers.draw(new Set(["42:1"]),()=>{throw Error("interrupted");}),/interrupted/);
  layers.draw(undefined,()=>assert.deepEqual(state(),before));
});

test("overlapping bosses and enemies stay above even a selected player",()=>{
  const player={enemy:false,boss:false,player:true,selected:true,finding:false,marked:false,dead:false};
  const add={...player,enemy:true,player:false,selected:false};
  assert.ok(mapRank(add)>mapRank(player));
  assert.ok(mapRank({...add,boss:true})>mapRank({...add,selected:true}));
});

test("adds and bosses share thin portrait-width bars even during a cast",()=>{
  for(const r of [11,14.4,17,29]){
    const p=mapPlate(r,true,true,false);
    assert.equal(p.width,Math.round(r*2)+8);
    assert.equal(p.hpHeight,3);
    assert.equal(p.castHeight,5);
    assert.equal(mapPlate(r,true,true,true).height,10);
    assert.equal(mapPlate(r,false,true,true).height,5);
    assert.equal(mapPlate(r,false,false,true).height,0);
  }
});

test("low creature portraits are centered without disturbing existing busts",()=>{
  const rgba=new Uint8ClampedArray(80*80*4);
  assert.equal(portraitCrop(rgba,80),undefined);
  rgba.fill(255,58*80*4);
  const crop=portraitCrop(rgba,80)!;
  assert.equal(69+crop.y,crop.size/2);
  rgba.fill(255);
  assert.equal(portraitCrop(rgba,80),undefined);
});

test("fit raid uses the horizontal extent on a wide map and leaves room around the raid",()=>{
  const raid=[{x:1,y:-100},{x:21,y:100}];
  assert.equal(fitMap([],900,400),undefined);
  const fit=fitMap(raid,800,400)!;
  assert.equal(fit.x,11);
  assert.equal(fit.y,0);
  assert.ok(fit.span>100&&fit.span<150);
  assert.equal(fitMap([raid[0]],800,400)?.span,48);
});

test("grid labels follow zoom in world yards",()=>{
  assert.equal(gridStep(4),10);
  assert.equal(gridStep(8),5);
  assert.equal(gridStep(50),1);
});

test("encounter effects include enemy releases and debuffs applied to players",()=>{
  const hud={enemies:[{id:2}],bosses:[{id:3}],combat:{units:{
    1:{casts:[{spell:90}],auras:[{source:2,spell:11},{source:1,spell:99}]},
    2:{casts:[],releases:[[100,12]],auras:[]},
    3:{casts:[{spell:13}],channels:[{spell:14}],releases:[[90,1]],auras:[]}
  }}} as unknown as Parameters<typeof encounterSpells>[0];
  assert.deepEqual(encounterSpells(hud),[11,12,13,14]);
});

test("hiding player spells keeps enemy impacts, beams and inferred ground mechanics",()=>{
  const scene={units:[{id:2,type:"NPC"},{id:1,type:"Player"}],cues:[{id:2,spell:32}],
    visuals:[{spell:33,ground:{source:"1:1",point:{x:1,y:2}}},{spell:34,ground:{source:"1:1"}}]
  } as unknown as Parameters<typeof tacticalEffects>[0];
  const filter=tacticalEffects(scene,[31]);
  const visible=(spell:number)=>filter.show({id:1,spell} as Parameters<typeof filter.show>[0]);
  assert.deepEqual([31,32,33,34,35].filter(visible),[31,32,33]);
  assert.equal(filter.beam("2:3"),true);
  assert.equal(filter.beam("1:1"),false);
});
