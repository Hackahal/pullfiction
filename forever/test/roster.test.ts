import assert from "node:assert/strict";
import test from "node:test";
import { readPull } from "../src/log.ts";
import { readRoster } from "../src/roster.ts";

const buildKey = "a".repeat(32);
const catalog = {
  product: "wowf", buildKey,
  races: { 5: { bit: 4 }, 96: { bit: 33 } },
  signals: {
    1259686: { race: 96, mask: [0, 2] },
    7744: { race: 5, mask: [16, 0] },
    20577: { race: 5, mask: [16, 0] },
    123: { race: 5, mask: [16, 2] },
    124: { race: 96, mask: [2, 0] },
  },
};
const cast = { type: "cast", sourceID: 1, abilityGameID: 1259686, timestamp: 150, fight: 1 };
const info = { type: "combatantinfo", sourceID: 1, timestamp: 300, fight: 2,
  gear: [{id: 55, icon: "ignored"}, {id: 0}, {id: 88, permanentEnchant: 7, temporaryEnchant: 9}] };
function roster(events: object[], source: unknown = catalog) {
  const raw = {
    gameVersion: "forever",
    actors: [1, 2, 3].map(id => ({ id, type: "Player", name: "private", server: "private" })),
    fight: { startTime: 100, endTime: 400, chapters: [
      { id: 1, startTime: 100, endTime: 200, friendlyPlayers: [1, 2, 3] },
      { id: 2, startTime: 300, endTime: 400, friendlyPlayers: [1, 2] },
    ] },
    events,
  };
  return readRoster(raw, readPull(raw, 2), source, buildKey);
}

test("report-wide evidence uses the high race mask word and pull-specific gear", () => {
  const result = roster([cast, cast, { ...cast, sourceID: 3 },
    { ...info, fight: 1, timestamp: 150, gear: [{id: 1}] },
    { ...info, fight: 1, gear: [{id: 2}] },
    { ...info, timestamp: 320, gear: [{id: 3}] }, info]);
  assert.equal(result.size, 2);
  assert.deepEqual(result.get(1), {
    race: 96, raceSource:"spell", sex: null, unknownRace: false, unknownSex: true, conflict: false, spells: [1259686],
    gear: [{slot: 0, id: 55}, {slot: 2, id: 88, permanentEnchant: 7, temporaryEnchant: 9}],
  });
  assert.equal(result.get(2)?.unknownRace, true);
  assert.equal(result.get(2)?.sex, null);
  assert.equal(result.has(3), false);
  assert.ok(!JSON.stringify(Object.fromEntries(result)).includes("private"));
});

test("only direct real casts of single-race spells count, and conflicting evidence stays unknown", () => {
  const ignored = [{ ...cast, type: "applybuff" }, { ...cast, sourceID: 3, targetID: 1 },
    { ...cast, fake: true }, { ...cast, abilityGameID: 123 }, { ...cast, abilityGameID: 124 }];
  assert.equal(roster(ignored).get(1)?.race, null);
  const first = { ...cast, abilityGameID: 7744 };
  const second = { ...cast, abilityGameID: 20577 };
  assert.equal(roster([...ignored, first, second]).get(1)?.race, 5);
  const player = roster([first, cast, second]).get(1)!;
  assert.equal(player.race, null);
  assert.ok(player.conflict && player.unknownRace);
});

test("direct numeric fields on WCL player rows outrank cast evidence without assuming a sex",()=>{
  const raw={gameVersion:"forever",fight:{id:2,startTime:300,endTime:400,friendlyPlayers:[1,2,3]},
    actors:[{id:1,type:"Player",raceID:5,gender:1},{id:2,type:"Player"},{id:3,type:"Player"}],
    playerDetails:{data:{playerDetails:{tanks:[{id:2,race:96,combatantInfo:{sex:0}}],
      healers:[{id:3,gender:2,combatantInfo:{raceID:5}}]}}},
    events:[cast,{...cast,sourceID:2,abilityGameID:7744},info]};
  const result=readRoster(raw,readPull(raw),catalog,buildKey);
  assert.deepEqual([...result.values()].map(p=>[p.race,p.sex,p.unknownSex,p.raceSource,p.conflict]),
    [[5,1,false,"report",false],[96,0,false,"report",false],[5,null,true,"report",false]]);
  assert.equal(result.get(1)?.gear.length,2);
  assert.deepEqual(result.get(1)?.spells,[1259686]);
});

test("the selected fight's body snapshot wins in any order even without equipment",()=>{
  const previous={...info,timestamp:150,fight:1,race:5,gender:1};
  const current={...info,gear:undefined,raceID:96,sex:0};
  for (const events of [[previous,current],[current,previous]]) {
    const player=roster([...events,{...current,raceID:5,sex:1,isFake:true}],null).get(1)!;
    assert.deepEqual([player.race,player.sex,player.priorGearTime],[96,0,150]);
    assert.ok(!player.unknownRace && !player.unknownSex && !player.conflict);
  }
});

test("invalid and contradictory report fields stay separate from compatible previews",()=>{
  for (const bad of [{race:0,gender:null},{raceID:999,sex:2},{race:"5",gender:"1"}]) {
    const player=roster([{...info,...bad}]).get(1)!;
    assert.ok(player.unknownRace && player.unknownSex && !player.conflict);
  }
  const player=roster([{...info,race:5,sex:0},{...info,race:96,gender:1},cast]).get(1)!;
  assert.ok(player.unknownRace && player.unknownSex && player.conflict);
});

test("rejects foreign race data and keeps equipment when no catalog is available", () => {
  assert.throws(() => roster([cast], { ...catalog, product: "wow_classic_era" }), /matching/);
  assert.throws(() => roster([cast], { ...catalog, buildKey: "b".repeat(32) }), /matching/);
  const player = roster([cast, info], null).get(1)!;
  assert.ok(player.unknownRace && player.unknownSex);
  assert.equal(player.gear.length, 2);
});

test("compatible defaults use the player's faction and the client's allowed classes", () => {
  const raw = { gameVersion:"forever", fight:{id:2,startTime:300,endTime:400,friendlyPlayers:[1,2,3,4,5]},
    actors:[1,2,3,4,5].map(id=>({id,type:"Player",subType:id===2 ? "Shaman":"Druid"})),
    events:[{...info,faction:0},{...info,sourceID:2,faction:0},{...info,sourceID:3,faction:1},
      {...info,sourceID:4},{...info,sourceID:5,faction:0}, {...cast,sourceID:5}] };
  const source = {...catalog, races:{
    96:{bit:33,faction:0,classes:["SHAMAN","DRUID"]},
    2:{bit:1,faction:0,classes:["SHAMAN"]},
    4:{bit:3,faction:1,classes:["DRUID"]},
    6:{bit:5,faction:0,classes:["SHAMAN","DRUID"]},
  }};
  const result = readRoster(raw,readPull(raw),source,buildKey);
  assert.deepEqual(result.get(1)?.compatibleRaces,[6,96]);
  assert.equal(result.get(1)?.race,null);
  assert.deepEqual(result.get(2)?.compatibleRaces,[2,6,96]);
  assert.deepEqual(result.get(3)?.compatibleRaces,[4]);
  assert.equal(result.get(4)?.compatibleRaces,undefined);
  assert.equal(result.get(5)?.race,96);
  assert.equal(result.get(5)?.compatibleRaces,undefined);
});

const profileCatalog={...catalog,races:{
  5:{bit:4,faction:0,classes:["MAGE"]},
  96:{bit:33,faction:0,classes:["MAGE"]},
  4:{bit:3,faction:1,classes:["MAGE"]},
  6:{bit:5,faction:0,classes:["DRUID"]},
}};
const cached={source:"wcl",raceID:96,sex:0};
function withProfile(profile:unknown, events:object[]=[], factionID:unknown=0) {
  const raw={gameVersion:"forever",fight:{id:2,startTime:300,endTime:400,friendlyPlayers:[1]},
    actors:[{id:1,type:"Player",subType:"Mage",profile}],
    playerDetails:{data:{playerDetails:{dps:[{id:1,combatantInfo:{factionID}}]}}},events};
  return readRoster(raw,readPull(raw),profileCatalog,buildKey).get(1)!;
}

test("cached profile identity fills gaps after report and racial ability evidence",()=>{
  const profile=withProfile(cached);
  assert.deepEqual([profile.race,profile.sex,profile.raceSource,profile.sexSource],[96,0,"wcl","wcl"]);
  assert.ok(!profile.unknownRace && !profile.unknownSex && !profile.compatibleRaces);
  const spell={...cast,abilityGameID:7744};
  const inferred=withProfile(cached,[spell]);
  assert.deepEqual([inferred.race,inferred.sex,inferred.raceSource,inferred.sexSource],[5,0,"spell","wcl"]);
  const direct=withProfile(cached,[cast,{...info,raceID:5,sex:1}]);
  assert.deepEqual([direct.race,direct.sex,direct.raceSource,direct.sexSource],[5,1,"report","report"]);
  const conflict=withProfile(cached,[cast,spell]);
  assert.ok(conflict.conflict && conflict.unknownRace && !conflict.raceSource);
  const sexOnly=withProfile({source:"wcl",sex:1});
  assert.deepEqual([sexOnly.sex,sexOnly.sexSource,sexOnly.compatibleRaces],[1,"wcl",[5,96]]);
});

test("unsupported profile identities cannot override compatible previews",()=>{
  for (const invalid of [{...cached,source:"other"},{...cached,raceID:4},{...cached,raceID:6},
      {...cached,raceID:99},{...cached,raceID:"96"},{source:"wcl",sex:"1"}]) {
    const player=withProfile(invalid);
    assert.ok(player.unknownRace && player.unknownSex);
    assert.deepEqual(player.compatibleRaces,[5,96]);
  }
  assert.ok(withProfile(cached,[],null).unknownRace);
  assert.ok(withProfile(cached,[{...info,faction:1}]).unknownRace);
  assert.equal(withProfile(cached,[{...info,faction:0}],null).race,96);
});
