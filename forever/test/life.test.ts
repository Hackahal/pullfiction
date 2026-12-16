import test from "node:test";
import assert from "node:assert/strict";
import { readPull } from "../src/log.ts";
import { prepareFrame } from "../src/frame.ts";
import { deathClip } from "../src/life.ts";
import { clipTile } from "../src/visibility.ts";
import * as T from "three";

const sample=(targetID:number,timestamp:number,x:number,targetInstance=1)=>
  ({type:"damage",targetID,targetInstance,timestamp,resourceActor:2,x:-100,y:x*100,facing:0});
const event=(type:string,targetID:number,timestamp:number,targetInstance=1)=>({type,targetID,timestamp,targetInstance});
const pull=(...events:unknown[])=>readPull({gameVersion:"forever",fight:{id:5,startTime:0,endTime:12000},
  actors:[{id:1,type:"Player"},{id:2,type:"NPC",gameID:33}],events});
const frame=(units:ReturnType<typeof readPull>["units"])=>prepareFrame({units,
  floor:{area:"arena",vertices:[[0,0,2],[20,0,2],[0,20,2]],indices:[0,1,2]}});

test("death locks position through rewind and duplicate death, resurrect opens a new life",()=>{
  const {units}=pull(sample(1,100,2),event("death",1,110),event("death",1,300),
    sample(1,500,9),event("resurrect",1,3000),sample(1,3000,6),event("death",1,3500));
  const at=frame(units), u=units[0];
  assert.deepEqual(u.deaths?.map(d=>[d.start,d.end,d.returnBy]),[[110,3000,"resurrect"],[3500,12001,undefined]]);
  for (const [t,x,dead] of [[12000,6,3500],[100,2,undefined],[2999,2,110],[3000,6,undefined],[110,2,110],[500,2,110]]) {
    const p=at.positionAt(u,t!);
    assert.ok(p && p.kind!=="unknown");
    assert.deepEqual([p.x,p.z,p.deadSince],[x,2,dead]);
    assert.deepEqual(at(t!)[0].pose,p);
  }
});

test("NPC lives are instance-specific and require evidence of a return",()=>{
  const {units}=pull(sample(2,100,2),sample(2,100,4,2),event("instakill",2,150),
    {...event("death",2,160,2),isFeign:true},{...event("death",2,170,2),fake:true},
    {...event("cast",1,300),sourceID:2,resourceActor:2,hitPoints:90},
    {...event("cast",1,600),sourceID:2,resourceActor:1,hitPoints:90,x:-100,y:500},
    event("death",2,800),event("summon",2,900),event("death",2,1000));
  const [a,b]=units;
  assert.equal(b.deaths,undefined);
  assert.deepEqual(a.deaths?.map(d=>[d.start,d.returnBy,d.anchor?.x]),
    [[150,"alive",2],[800,"summon",5],[1000,undefined,undefined]]);
  assert.equal(frame(units).positionAt(a,1100)?.kind,"unknown");
});

test("Death plays once, then holds the corpse or selects the client Dead sequence",()=>{
  const fall={id:1,duration:2000,variation:0},dead={...fall,id:6};
  assert.deepEqual(deathClip([fall],700),{id:1,elapsed:700});
  assert.deepEqual(deathClip([fall],24000),{id:1,elapsed:1999.999});
  assert.deepEqual(deathClip([fall,dead],2000),{id:6,elapsed:0});
  assert.equal(deathClip([{...fall,id:0}],8000),undefined);
});

test("rebased liquid batches keep world-space tile and child visibility bounds",()=>{
  const group=new T.Group(),mesh=new T.Mesh(new T.PlaneGeometry(1,1));
  mesh.position.set(-5300,5000,0);
  mesh.updateMatrix();
  group.add(mesh);
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().makeTranslation(5300,-5000,0));
  assert.equal(clipTile(group)(frustum),true);
  assert.equal(mesh.visible,true);
});
