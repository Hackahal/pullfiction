import test from "node:test";
import assert from "node:assert/strict";
import {slots,slotInfo,snapshotAt,talentPositions,talentSummary} from "../src/character-sheet.ts";
import {equipmentSlots,type Inspection,type Snapshot} from "../src/inspection.ts";
import {spellText} from "../tools/inspect-data.ts";

const profile:Inspection={
  history:{},identity:{},enchants:{7:"Intellect",8:"Oil"},
  gear:{1:{name:"Crown",icon:22,effects:["Equip benefit"],
    set:{name:"Wizard",items:[1,2,3],bonuses:[[2,"First bonus"],[3,"Final bonus"]]}}},
  talents:{10:{tree:"Fire",node:12,spell:100,max:5},20:{tree:"Frost",node:22,spell:200,max:5}},
  branches:{Mage:["Arcane","Fire","Frost"].map(name=>({name,entries:[]}))}
};

test("gear and talent pages follow independent snapshots, including rewinds and explicit empty gear",()=>{
  const rows:Snapshot[]=[{sourceID:4,timestamp:100,gear:[{id:1}]},
    {sourceID:4,timestamp:120,talentTree:[{id:10,nodeID:12,rank:5}]},
    {sourceID:4,timestamp:130,gear:[]}];
  assert.equal(snapshotAt(rows,99,"gear"),undefined);
  assert.equal(snapshotAt(rows,130,"gear"),rows[2]);
  assert.equal(snapshotAt(rows,130,"talentTree"),rows[1]);
  assert.equal(snapshotAt(rows,120,"gear"),rows[0]);
  assert.equal(snapshotAt(rows,119,"talentTree"),undefined);
});

test("Inspect covers every gear slot, distinguishes missing and empty, and counts unique set pieces",()=>{
  assert.deepEqual(slots.flat().sort((a,b)=>a-b),equipmentSlots.map((_,i)=>i));
  const gear=[{id:1,permanentEnchant:7,temporaryEnchant:8,itemLevel:64,quality:4},{id:2},{id:2},{id:0}];
  const info=slotInfo(0,gear,profile);
  assert.deepEqual(info.enchants,["Intellect","Oil (temporary)"]);
  assert.equal(info.icon,22);
  assert.match(info.tip,/Item level 64/);
  assert.match(info.tip,/Equip benefit/);
  assert.match(info.tip,/Wizard  ·  2 equipped\n✓ \(2\) First bonus\n\(3\) Final bonus/);
  assert.equal(slotInfo(3,gear,profile).name,"Empty");
  assert.equal(slotInfo(4,gear,profile).name,"Not recorded");
});

test("talent points retain class order and do not infer a spec from a tie or a mismatched node",()=>{
  const fire={id:10,nodeID:12,rank:4},frost={id:20,nodeID:22,rank:4};
  const known=talentSummary([fire],profile,"Mage");
  assert.deepEqual([...known.totals.values()],[0,4,0]);
  assert.equal(known.spec,"Fire");
  assert.equal(talentSummary([fire,frost],profile,"Mage").spec,undefined);
  const partial=talentSummary([fire,{...frost,nodeID:99}],profile,"Mage");
  assert.equal(partial.points,8);
  assert.equal(partial.ranks.has(20),false);
  assert.equal(partial.unknown.length,1);
  assert.equal(partial.spec,undefined);
});

test("tree offsets preserve skipped columns and tiers",()=>{
  const entries=[[1800,4100],[0,500],[600,1700]].map(([x,y],node)=>({
    ...profile.talents[10],x,y,node,id:node,links:[]
  }));
  const grid=talentPositions({name:"Fire",entries});
  assert.equal(grid.get(0)?.x,87.5);
  assert.equal(grid.get(1)?.x,12.5);
  assert.equal(grid.get(2)?.y,250/7);
});

test("base spell tooltips use literal client fields and leave unsupported calculations unknown",()=>{
  const tips={descriptions:{1:"$s1% over $d, $/10;s1 and $2m1, ${$m1/-1000}.1, ${$s1*5}"},
    points:{1:{1:1500},2:{1:6}},sets:{},actions:{}};
  assert.equal(spellText(1,{1:{durationMs:3500}},tips),"1500% over 3.5s, 150 and 6, 1.5, …");
  assert.equal(spellText(99,{},tips),undefined);
});
