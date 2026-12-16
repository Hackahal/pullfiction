import test from "node:test";
import assert from "node:assert/strict";
import {prepareFrame} from "../src/frame.ts";
import {terrainMist} from "../src/gloom-mist.ts";
import type {Unit} from "../src/log.ts";
import {recordedDrawings} from "../src/plan-recording.ts";
import {newLayer,type Mark} from "../src/plan-document.ts";
import type {Evidence} from "../src/plan-timing.ts";

test("Gloomlurker shares living players' sight with the terrain, models and guide on rewind",()=>{
  function unit(id:number,entry:number,x:number,end=x):Unit{
    return {id,instance:1,entry,type:entry?"NPC":"Player",role:"",track:{
      samples:[x,end,end,end].map((x,i)=>({x,y:5,t:i*1000,facing:null})),breaks:[]}};
  }
  const boss=unit(1,250070,5),horror=unit(2,257495,40);
  const tank=unit(3,0,5),scout=unit(4,0,17,20);
  scout.deaths=[{start:1700,end:2500,anchor:scout.track.samples[1]}];
  const scene={units:[boss,horror,tank,scout],duration:3000,
    floor:{area:"terrain",indices:[0,1,2],vertices:[[0,0,10],[100,0,10],[0,100,10]] as [number,number,number][]}};
  const frame=prepareFrame(scene,{start:0}),mist=terrainMist();
  const e={scene,stats:{bosses:[{id:1}]}} as unknown as Evidence;
  const draw=recordedDrawings(e,frame.positionAt,()=>10,frame.displayAt);
  const layer=newLayer("Search");
  layer.rule.trigger={kind:"add",entry:257495};
  const arrow:Mark={point:[5,5,10],to:[40,5,10],replay:"toAdd",start:0,end:0,note:""};
  const windows=[{start:0,end:3000,actor:2,instance:1}];
  for(const [t,seen] of [[0,false],[1000,true],[2000,false],[3000,true],[0,false],[1000,true]] as const){
    const rows=frame(t);
    assert.equal(rows[1].pose.kind!=="unknown",seen);
    assert.notEqual(frame.positionAt(horror,t)?.kind,"unknown");
    assert.equal(draw(arrow,layer,windows,t).length,seen?1:0);
    mist.update(rows,t,[5,5,0]);
    assert.deepEqual([...mist.mistInfo.value],[t===2000?1:2,t/1000,23,0]);
    assert.deepEqual([...mist.mistPlayers.value.slice(0,3)],[0,0,10]);
  }
  const other=prepareFrame({...scene,units:[horror,tank]},{start:0});
  assert.notEqual(other.displayAt(horror,0)?.kind,"unknown");
});
