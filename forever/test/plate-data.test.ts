import test from "node:test";
import assert from "node:assert/strict";
import {plateAuras,unitMarkers,auraSweep} from "../src/plate-data.ts";
import type {Aura} from "../src/hud-combat.ts";

test("raid marks change owners by spawn, with a single history for source and target observations",()=>{
  const marks=unitMarkers({start:400,events:[
    {timestamp:400,type:"damage",sourceID:4,sourceInstance:2,sourceMarker:8,targetID:2,targetMarker:3},
    {timestamp:450,type:"damage",targetID:4,targetInstance:2,targetMarker:8},
    {timestamp:500,type:"death",targetID:2},
    {timestamp:600,type:"damage",targetID:4,targetInstance:1,targetMarker:8},
    {timestamp:650,type:"cast",sourceID:2,sourceMarker:0},
    {timestamp:700,type:"damage",sourceID:4,sourceInstance:1},
    {timestamp:710,type:"damage",attackerID:5,attackerMarker:7},
    {timestamp:720,type:"damage",targetID:2,targetMarker:9}
  ]},(id,instance)=>id===4?40+Number(instance):id);
  assert.deepEqual(marks,{42:[[0,8],[200,0]],41:[[200,8],[300,0]],2:[[0,3],[250,0]],5:[[310,7]]});
});

function aura(spell:number,source:number,harmful=true):Aura{
  return {spell,source,harmful,start:0,end:5000,changes:[[0,1]],refresh:[],first:"apply",last:"remove"};
}
const enemy=(id:number)=>id===26;
test("enemy plates show their buffs and prioritize the selected player's copy of each debuff",()=>{
  const mine=aura(42,1),other=aura(42,2),unrelated=aura(25,2),buff=aura(11,26,false);
  const active=[mine,other,unrelated,buff];
  assert.deepEqual(plateAuras(active,false,1,false,enemy,3),[buff,mine]);
  assert.deepEqual(plateAuras(active,false,0,false,enemy,3),[buff]);
  assert.deepEqual(plateAuras(active,false,1,true,enemy,2),[buff,mine]);
  assert.deepEqual(plateAuras(active,false,1,true,enemy,3),[buff,mine,unrelated]);
});

test("friendly names isolate hostile mechanics and expand to include active defenses on selection",()=>{
  const mechanic=aura(1289133,26),other=aura(23,2),defense=aura(871,1,false),routine=aura(42,1,false);
  const active=[mechanic,other,defense,routine];
  assert.deepEqual(plateAuras(active,true,0,false,enemy,1),[mechanic]);
  assert.deepEqual(plateAuras(active,true,1,true,enemy,5),[mechanic,other,defense]);
});

test("aura sweeps follow recorded refreshes across seeks and ignore stacks and unknown expirations",()=>{
  const a=aura(1,2);
  a.changes.push([1000,2]);a.refresh.push(3000,4000);
  assert.equal(auraSweep(a,4500),50);
  assert.equal(auraSweep(a,3500),25);
  assert.equal(auraSweep(a,2000),40);
  assert.equal(auraSweep(a,3000),0);
  assert.equal(auraSweep({...a,last:"unknown"},4100),0);
});
