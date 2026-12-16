import test from "node:test";
import assert from "node:assert/strict";
import {itemCatalog,pullSupplies,snapshotBuffs,supplyView} from "../src/consumables.ts";
import {pullEvidence,type RecordEvent} from "../src/evidence.ts";

const catalog=itemCatalog({
  10:[[50,0,1],[51,0,1]],11:[[52,0,8],[53,0,3]],12:[[54,7,11]],
  15:[[55,0,5],[56,0,5]],16:[[56,0,5],[57,0,5]],18:[[58,0,2]]
},{15:[{trigger:19},{trigger:11}],16:[{trigger:19}],10:[{trigger:99}]});
test("item links preserve ambiguous candidates and distinguish triggered food buffs from direct uses",()=>{
  assert.deepEqual(catalog[10],{items:[50,51],category:"potion"});
  assert.deepEqual(catalog[19],{items:[55,56,57],category:"food",indirect:true});
  assert.deepEqual(catalog[11],{items:[52,53],category:"flask"});
  assert.equal(catalog[12].category,"other");
  assert.equal(catalog[18].category,"elixir");
  assert.equal(catalog[99],undefined);
});

const snap:RecordEvent={timestamp:1001,type:"combatantinfo",sourceID:2,auras:[
  {ability:19,source:8,stacks:2},{ability:98},{ability:11,source:2}]};
const cast:RecordEvent={timestamp:1050,type:"cast",sourceID:2,abilityGameID:10};
function index(){
  const raw={actors:[{type:"Player",id:2},{type:"Player",id:8}],events:[
    {...snap,timestamp:990},{...snap,fake:true},snap,{...snap,timestamp:1009,auras:[]},
    {...cast,isFake:true},{...cast,sourceID:7},{...cast,type:"begincast"},{...cast,type:"applybuff"},
    {...cast,abilityGameID:19},cast,{...cast,timestamp:1060,abilityGameID:12},
    {...cast,fight:4},{...cast,abilityGameID:98},{...cast,timestamp:1050,abilityGameID:18},
  ]};
  const data=pullEvidence(raw,{id:5,start:1000,duration:100});
  return pullSupplies(data,[2,8],catalog);
}
test("a snapshot belongs to its recipient, distinguishes absent lists, and never merges gear or later buffs",()=>{
  const rows=index();
  assert.equal(rows[0].snapshots.length,2);
  assert.deepEqual(rows[0].snapshots[0].buffs.map(b=>b.spell),[19,98,11]);
  assert.deepEqual(rows[0].snapshots[1].buffs,[]);
  const [a,b]=supplyView(rows,catalog,[50,100]);
  assert.equal(a.snapshots[0].at,1);
  assert.deepEqual(a.buffs?.map(b=>b.spell),[19,11]);
  assert.deepEqual(a.buffs?.[0],{spell:19,source:8,stacks:2});
  assert.equal(b.buffs,undefined);
  assert.equal(snapshotBuffs({...snap,auras:null}),undefined);
  assert.deepEqual(snapshotBuffs({...snap,auras:[null,{}, {ability:0}]}),[]);
});
test("only player releases contribute uses and the inclusive period preserves simultaneous casts and their exact records",()=>{
  const rows=index();
  assert.deepEqual(rows[0].casts.map(c=>c.spell),[10,18,12]);
  assert.equal(rows[0].casts[0].event,cast);
  assert.deepEqual(supplyView(rows,catalog,[50,50])[0].uses.map(u=>u.spell),[10,18]);
  assert.deepEqual(supplyView(rows,catalog,[49,60],"potion")[0].uses.map(u=>u.spell),[10]);
  assert.deepEqual(supplyView(rows,catalog,[0,100],undefined,12)[0].uses.map(u=>u.at),[60]);
  assert.equal(supplyView(rows,catalog,[0,49])[0].uses.length,0);
  assert.deepEqual(supplyView(rows,catalog,[0,100],"food")[0].buffs?.map(b=>b.spell),[19]);
});
