import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera, Texture} from "three";
import {arena} from "../src/arena.ts";
import {atmosphere,gridBase} from "../src/atmosphere.ts";
import {defaults,setGraphics} from "../src/graphics.ts";
import {lighting} from "../src/lighting.ts";
import type {Placement} from "../src/placements.ts";
import {mapInterior} from "../src/tactical-layout.ts";

function chunk(tag:string,data:Buffer){
  const header=Buffer.alloc(8);
  header.write([...tag].reverse().join(""));
  header.writeUInt32LE(data.length,4);
  return Buffer.concat([header,data]);
}

// Two rooms under one clear profile. No sky model or terrain texture is required.
function rooms(flags=[0x80002a05,0x83003a05],linked=true,missingGroups:string[]=[]){
  const placement:Placement={instance:7,root:"world:__classic/1.wmo",origin:[0,0,0],rotation:[0,0,0],
    matrix:[1,0,0,0,1,0,0,0,1],scale:1,bounds:[[0,0,0],[1,1,1]]};
  const groups=flags.map((_,group)=>({group,placement}));
  const header=Buffer.alloc(64),lamp=Buffer.alloc(184);
  header.writeUInt32LE(groups.length,4);
  lamp.writeFloatLE(8,48);
  lamp.writeFloatLE(1,52);
  const colors=Array(18).fill(0xffffff);
  colors[0]=0xd5993a;
  colors[1]=0x617990;
  const catalog=Buffer.from(JSON.stringify({
    lights:[{map:7,position:[0,0,0],params:[1],falloffStart:0,falloffEnd:1}],
    params:[{id:1,skybox:0}],skyboxes:[],samples:[{param:1,time:1440,colors,fogEnd:0}]
  }));
  function read(key:string){
    if(key==="catalog:lighting")return catalog;
    if(key===placement.root)return Buffer.concat([
      chunk("PFW1",Buffer.from([1,0,0,0])),chunk("MOHD",header),chunk("MNLD",lamp),
      chunk("MOMT",Buffer.alloc(0)),chunk("MOTX",Buffer.alloc(0))
    ]);
    const group=Number(key.match(/_(\d+)\.wmo$/)![1]);
    const body=Buffer.alloc(68);
    body.writeUInt32LE(flags[group],8);
    return chunk("MOGP",Buffer.concat([
      body,chunk("MOVT",Buffer.alloc(36)),chunk("MONR",Buffer.alloc(36)),chunk("MOTV",Buffer.alloc(24)),
      chunk("MOVI",Buffer.from([0,0,1,0,2,0])),chunk("MOCV",Buffer.alloc(12)),
      ...(linked?[chunk("MNLR",Buffer.alloc(2))]:[])
    ]));
  }
  return arena({blocks:[],emitters:[],world:{map:7,groups,terrain:[],doodads:[],diagnostics:{
    missingGroups,missingRoots:[],missingTiles:[],terrainChunks:0,holes:0,wetChunks:0,wetGroups:0,
    buildings:1,roots:1
  }}},read,()=>new Texture());
}

test("only known, wholly local indoor rooms qualify for indoor exposure",()=>{
  const world=rooms(),first=new Set(["7:0"]);
  assert.ok(world.enclosed(first));
  assert.ok(world.enclosed(new Set(["7:1"])));
  assert.ok(world.enclosed(new Set(["7:0","7:1"])));
  assert.ok(!world.enclosed(new Set(["7:0","8:1"])));
  assert.ok(!world.enclosed(new Set()));
  assert.ok(!world.enclosed(mapInterior({groups:[],terrain:["tile.adt"],floor:{area:"7:0",vertices:[],indices:[]}})));
  for(const other of [0x8300020d,0x2040,0x2008,0x205,0])
    assert.ok(!rooms([0x80002a05,other]).enclosed(first));
  assert.ok(!rooms([0x2000],false).enclosed(first));
  assert.ok(!rooms([0x2000],true,["unknown.wmo"]).enclosed(first));
});

test("enclosed stages preserve ambient and direct tints, graphics controls and outdoor re-entry",()=>{
  const world=rooms(),camera=new PerspectiveCamera(42,1,.1,240);
  camera.updateMatrixWorld();
  const inside=world.enclosed(new Set(["7:1"]));
  function frame(enclosed:boolean,enabled=true){
    atmosphere.begin(enabled,[0,0,0]);
    world.update(1234,camera,undefined,enclosed);
    atmosphere.pack(camera,[]);
    const rgb=(v:typeof lighting.ambient.value)=>v.toArray().map(x=>Math.round(x*255));
    return [rgb(lighting.ambient.value),rgb(lighting.diffuse.value),atmosphere.value[gridBase*4+10]];
  }
  try{
    const outdoor=frame(false);
    assert.deepEqual(outdoor[0],[50,63,75]);
    assert.equal(outdoor[2],1);
    assert.deepEqual(frame(inside),[[97,121,144],[213,153,58],0]);
    assert.deepEqual(frame(false),outdoor);
    setGraphics({...defaults,ambient:200,sunlight:0});
    assert.deepEqual(frame(inside),[[194,242,288],[0,0,0],0]);
    const classic=frame(inside,false);
    assert.deepEqual(classic.slice(0,2),[[97,121,144],[213,153,58]]);
    assert.deepEqual(classic,frame(false,false));
  }finally{
    setGraphics(defaults);
    atmosphere.begin(false,[0,0,0]);
  }
});
