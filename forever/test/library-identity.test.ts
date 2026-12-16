import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {aggregate} from "../src/library-data.ts";
import {reportSpecs,factionColor,specArt,talentArt} from "../src/library-identity.ts";
import {returnToLibrary} from "../src/editor-return.ts";

test("guild faction supports both ranking IDs and named API factions",()=>{
  assert.equal(factionColor(0),factionColor({name:"Alliance"}));
  assert.equal(factionColor(1),factionColor({name:"Horde"}));
  assert.notEqual(factionColor("Horde"),factionColor("Alliance"));
  assert.equal(factionColor({id:0}),undefined);
  assert.equal(factionColor(null),undefined);
});

test("specializations use class-specific client art, with no guesses for unknown names",()=>{
  const icons=talentArt({Paladin:[{name:"Holy",icon:135920,entries:[]}],Priest:[{name:"Holy",icon:237542,entries:[]}],
    Druid:[{name:"Feral Combat",icon:132276,entries:[]}],Hunter:[{name:"Beast Mastery",icon:132164,entries:[]}]});
  assert.equal(specArt(icons,"Priest","Holy")?.icon,237542);
  assert.equal(specArt(icons,"Paladin","Holy")?.icon,135920);
  assert.equal(specArt(icons,"Druid","Feral")?.icon,132276);
  assert.equal(specArt(icons,"Hunter","BeastMastery")?.icon,132164);
  assert.equal(specArt(icons,"Druid","Holy"),undefined);
  assert.equal(specArt(icons,"Mage",undefined),undefined);
});

test("different roles for one player are never collapsed to a single reported spec",()=>{
  const specs=reportSpecs({data:{playerDetails:{tanks:[{id:1,specs:[{spec:"Protection"}]}],
    dps:[{id:1,specs:[{spec:"Retribution"}]},{id:2,specs:[{spec:"Frost"}]}]}}});
  assert.equal(specs.has(1),false);
  assert.equal(specs.get(2),"Frost");
  const score={id:1,name:"One",role:"Paladin",damage:1,healing:2,taken:3,deaths:0,interrupts:0,dispels:0};
  const chapters=[1,2,3].map(id=>({id,start:id*1000,title:"Pull",duration:1000,kind:"Kill" as const}));
  const scores={1:[{...score,spec:"Protection"}],2:[{...score,spec:"Retribution"}],3:[{...score,spec:"Protection"}]};
  const [player]=aggregate({chapters,scores});
  assert.equal(player.spec,undefined);
  assert.deepEqual(player.specs,["Protection","Retribution"]);
  assert.equal(aggregate({chapters,scores},[chapters[0]])[0].spec,"Protection");
});

test("editor exit focuses the source library without navigating or exposing tokens",()=>{
  const calls:string[]=[];
  const location={origin:"https://pullfiction.com"} as Location;
  const opener={location,closed:false,focus(){calls.push("focus")},document:{querySelector:()=>true}};
  const editor={opener,location,close(){calls.push("close")}};
  assert.equal(returnToLibrary(editor),true);
  assert.deepEqual(calls,["focus","close"]);
  for(const other of [null,{...opener,closed:true},{...opener,location:{origin:"https://elsewhere.test"}},
    {...opener,document:{querySelector:()=>null}},{get location(){throw new Error("Access denied")}}]){
    assert.equal(returnToLibrary({...editor,opener:other}),false);
  }
  assert.equal(calls.length,2);
});

test("library navigation has no external WCL destinations",()=>{
  const text=readFileSync("src/library.ts","utf8");
  assert.doesNotMatch(text,/warcraftlogs\.com|wclLink\(/i);
});
