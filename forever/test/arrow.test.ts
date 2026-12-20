import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";
import { expectedSpells } from "../tools/expected-spells.ts";

function fixture(...weapons:number[]) {
  const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
  const bow={class:2,inventory:15,subclass:2,display:25606};
  const items={source,items:{
    2512:{class:6,subclass:2,inventory:24,display:737993},
    13023:bow,211445:bow,264671:bow,
    19107:{class:2,inventory:26,subclass:18,display:25607},
    2099:{class:2,inventory:26,subclass:3,display:20},
    300:{...bow,subclass:16},301:{...bow,inventory:26},
  },displays:{25606:{rangedVisual:5},25607:{rangedVisual:743},20:{rangedVisual:224},
    737993:{models:[[],[{file:137240}]]}}};
  const shot={attributes:[327698,0,32],speed:40,visuals:[] as {id:number;difficulty:number;conditions:number[]}[]};
  const missile=(id:number,effect=0)=>({id,effect,attachment:-1,destination:34,motion:0,positioner:0,authored:{Flags:2}});
  const visual=(id:number,effect=0)=>({hasMissile:true,missiles:[missile(id,effect)],events:[]});
  const fx={type:0,assetFormat:"m2",fileDataID:137240,scale:1,alpha:1};
  const catalog={source,spells:{75:shot,413446:shot},visuals:{5:visual(12572),743:visual(12582),224:visual(12577,55662)},
    effects:{46909:fx,55662:{...fx,fileDataID:137245}}};
  const raw={gameVersion:"forever",fight:{id:1,startTime:1000,endTime:5000},
    actors:[...weapons.map((_,i)=>({id:i+1,type:"Player"})),{id:40,type:"NPC",gameID:50}],
    events:weapons.flatMap((id,i)=>{
      const action={sourceID:i+1,targetID:40,abilityGameID:i===1?413446:75};
      return [{type:"combatantinfo",timestamp:1000,sourceID:i+1,gear:[...Array(17),{id}]},
        {...action,type:"cast",timestamp:1100},{...action,type:"damage",timestamp:1782}];
    })};
  const pull=readPull(raw);
  return {items,catalog,shot,source,raw,
    visuals:()=>readVisuals(raw,pull,catalog,(file,clip)=>file===137240 && clip===144 ? 166 : undefined,{items}),
    expected:()=>expectedSpells(raw,pull,catalog,items).filter(e=>e.kind==="missile")};
}

test("ranged auto-repeat inherits the plain arrow for bows and crossbows and keeps an authored bullet",()=>{
  const f=fixture(13023,19107,2099);
  const list=f.visuals();
  assert.deepEqual(list.map(v=>[v.id,v.spell,v.kit,v.fileDataID,v.animation]),[
    [1,75,12572,137240,144],[2,413446,12582,137240,144],[3,75,12577,137245,undefined]]);
  for (const v of list) {
    assert.deepEqual([v.start,v.end,v.attachment,v.scale],[100,782,-1,1]);
    assert.deepEqual(v.missile,{id:40,instance:1,speed:40,attachment:34,ranged:true});
  }
  assert.deepEqual(f.visuals(),list);
  assert.deepEqual(f.expected().map(e=>e.file).sort(),[137240,137240,137245]);
  assert.equal(f.catalog.visuals[5].missiles[0].effect,0);
});

test("a measured release with repeated result rows still produces just one missile",()=>{
  const f=fixture(13023);
  const hit=f.raw.events[2];
  f.raw.events.push({...hit},{...hit,type:"applydebuff"});
  const flights=()=>f.visuals().map(v=>[v.fileDataID,v.start,v.end]);
  assert.deepEqual(flights(),[[137240,100,782]]);
  f.catalog.visuals[5].missiles[0].effect=55662;
  assert.deepEqual(flights(),[[137245,100,782]]);
});

test("sharing a plan never lends arrows to another ammunition type, thrown weapon or unknown item",()=>{
  const f=fixture(211445,19107,13023,264671,300,301,999);
  assert.deepEqual(f.visuals().map(v=>v.id),[2,3]);
  const rows=f.expected().filter(e=>e.kit===12572);
  assert.equal(rows.find(e=>e.file===137240)?.expected,1);
  assert.equal(rows.find(e=>e.issue==="ammo display unavailable")?.expected,4);
});

test("the selector fails closed on other builds, spell stages, missile records and special ammo",()=>{
  const changes:((f:ReturnType<typeof fixture>)=>void)[]=[
    f=>f.source.buildKey="a".repeat(32),
    f=>f.shot.attributes[2]=0,
    f=>f.shot.attributes[0]=0,
    f=>f.shot.speed=20,
    f=>f.shot.visuals.push({id:5,difficulty:0,conditions:[]}),
    f=>f.catalog.visuals[5].missiles[0].authored.Flags=6,
    f=>f.catalog.visuals[5].missiles[0].id=12582,
    f=>f.catalog.visuals[5].missiles[0].destination=19,
    f=>f.items.items[2512].subclass=3,
    f=>f.items.displays[737993].models[1][0].file=137239,
    f=>f.catalog.effects[46909].fileDataID=137241,
  ];
  for (const change of changes) {
    const f=fixture(13023);
    change(f);
    assert.deepEqual(f.visuals(),[]);
  }
  const f=fixture(13023);
  f.shot.visuals.push({id:224,difficulty:0,conditions:[]});
  assert.deepEqual(f.visuals().map(v=>v.fileDataID),[137245]);
});
