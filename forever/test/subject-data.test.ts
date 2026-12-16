import test from "node:test";
import assert from "node:assert/strict";
import {orderEffects,recentHealth,targetRecipient} from "../src/subject-data.ts";
import type {Aura,Cast,Release} from "../src/hud-combat.ts";
import type {Evidence} from "../src/evidence.ts";

test("target of target uses the active cast or channel, never a future recipient",()=>{
  const casts:Release[]=[[100,1,7],[2000,56,8]];
  const windup:Cast={spell:56,start:500,end:2000,outcome:"cast"};
  assert.equal(targetRecipient(2,casts,99),undefined);
  assert.deepEqual(targetRecipient(2,casts,600,windup),{id:7,spell:1,at:100,kind:"last"});
  assert.deepEqual(targetRecipient(2,casts,600,{...windup,target:9}),{id:9,spell:56,at:500,kind:"cast"});
  assert.equal(targetRecipient(2,casts,600,{...windup,target:9,channel:true})?.kind,"channel");
  assert.equal(targetRecipient(2,casts,2000,{...windup,target:9})?.id,8);
  assert.equal(targetRecipient(2,casts,7999)?.id,8);
  assert.equal(targetRecipient(2,casts,8000),undefined);
});

test("self casts, ground spells and simultaneous hits cannot establish a second unit",()=>{
  const casts:Release[]=[[50,1,4],[100,30,2],[200,31],[300,32,8],[300,32,9]];
  assert.equal(targetRecipient(2,casts,250)?.id,4);
  assert.equal(targetRecipient(2,casts,300),undefined);
  assert.equal(targetRecipient(2,[[100,1,2]],150),undefined);
  assert.equal(targetRecipient(2,casts,250,{spell:1,target:2,start:200,end:260,outcome:"cast"}),undefined);
});

test("health history uses pull time and the exact unit instance, newest first",()=>{
  const data:Evidence={events:[0,1,2,3,4,5,6].map((i)=>({
    timestamp:10000+[5,20,30,40,50,5020,5021][i],targetID:i===3?4:3,targetInstance:i===2?1:2,
    type:["damage","heal","damage","heal","cast","absorbed","damage"][i],amount:70
  })),start:10000,fight:56,duration:60000,players:{},owners:{}};
  assert.deepEqual(recentHealth(data,3,2,5020).map(e=>e.timestamp),[15020,10020]);
});

test("frame prioritizes boss effects, protection and known expiry over passive buffs",()=>{
  const aura=(spell:number,source:number,last:Aura["last"]="unknown"):Aura=>({
    spell,source,harmful:false,first:"apply",last,start:50,end:1200,changes:[],refresh:[]
  });
  const auras=[aura(3,10),aura(4,10,"remove"),aura(5,11),aura(871,10)];
  assert.deepEqual(orderEffects(auras,new Set([11])).map(a=>a.spell),[5,871,4,3]);
});
