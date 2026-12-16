import {test} from "node:test";
import assert from "node:assert/strict";
import {eventGroups,eventChannel,responseChannel} from "../src/event-tracks.ts";
import {keyFor} from "../src/hud-channels.ts";
import {arrangeMoments,clusterCaption} from "../src/hud-moments.ts";
import type {Evidence,RecordEvent} from "../src/evidence.ts";

const hit={timestamp:1111,type:"damage",sourceID:7,targetID:42,abilityGameID:99,amount:10};
const other={...hit,targetInstance:2};
const start={timestamp:1100,type:"begincast",sourceID:7,targetID:-1,abilityGameID:99};
const copy={...hit};
const data:Evidence={fight:5,start:1000,duration:1000,players:{},owners:{},events:[start,hit,other,copy]};
const format={title:()=> "Tether",kind:(k:string)=>k,unit:(e:RecordEvent,side:"source"|"target")=>
  side==="source"?"Kathris":"Add #"+(e.targetInstance??1),value:(e:RecordEvent)=>String(e.amount??"")};
test("the reviewed spell heads the row while the response stays on its exact record",()=>{
  const events=[{...hit,type:"interrupt",extraAbilityGameID:100}];
  const source={...data,events};
  const ch=responseChannel(source,events[0],format,id=>id===100?"Tranquility":"Earth Shock");
  assert.equal(ch.spell,100);
  assert.equal(ch.marks!.title,"Tranquility");
  assert.equal(ch.marks!.subtitle,"interrupt · Add #1");
  assert.equal(ch.marks!.items[0].spell,99);
  assert.equal(ch.marks!.items[0].t,111);
  assert.equal(ch.marks!.items[0].record,0);
  assert.notEqual(keyFor(ch),keyFor(eventChannel(source,events,"",format)));
});
test("one response row covers distinct dispel abilities on the same aura and exact target",()=>{
  const a={...hit,type:"dispel",extraAbilityGameID:100};
  const b={...a,sourceID:8,abilityGameID:101};
  const source={...data,events:[a,{...b,extraAbilityGameID:102},{...b,type:"interrupt"},
    {...b,targetInstance:2},{...b,targetID:9},b]};
  const focus=(event:RecordEvent)=>responseChannel(source,event,format,String);
  assert.deepEqual(focus(a).marks!.items.map(m=>[m.record,m.spell,m.t]),[[0,99,111],[5,101,111]]);
  assert.equal(keyFor(focus(a)),keyFor(focus(b)));
  assert.deepEqual(eventChannel(source,[b],"",format).marks!.items.map(m=>m.record),[5]);
});
test("cluster labels sum only complete sets of recorded hits, including simultaneous ones",()=>{
  const marks=eventChannel(data,[hit,other,copy],"",format).marks!;
  assert.deepEqual(clusterCaption(marks.items),{caption:"−30 · total",hint:"3 events · −30 total · 00:00.111"});
  const events=[{...hit,type:"heal",amount:426},{...other,type:"heal",timestamp:2031,amount:733}];
  const track=eventChannel({...data,events},events,"",format,{spell:45,text:"×2+ Target"}).marks!;
  assert.equal(track.subtitle,"heal");
  assert.equal(track.condition?.spell,45);
  assert.deepEqual(clusterCaption(track.items),{caption:"+1,159 · 920 ms",hint:"2 events · +1,159 total · 00:00.111 – 00:01.031"});
  track.items[1].delta=undefined;
  assert.equal(clusterCaption(track.items).caption,"0:00 · 920 ms");
});
test("every search row is scoped to one action, ability and secondary spell",()=>{
  const interrupts=[20,21,21].map(extraAbilityGameID=>({...hit,type:"interrupt",extraAbilityGameID}));
  const groups=eventGroups([...data.events,...interrupts,{...hit,abilityGameID:12}]);
  assert.deepEqual(groups.map(g=>g.length),[3,2,1,1,1]);
  assert.deepEqual(groups[0],[hit,other,copy]);
  assert.throws(()=>eventChannel(data,[start,hit],"",format),/one event type/);
  assert.throws(()=>eventChannel(data,[copy,hit],"",format),/log order/);
});
test("event track keys distinguish identical hits, instances and pulls without retaining the export",()=>{
  const key=(e:RecordEvent[],d=data)=>keyFor(eventChannel(d,e,"",format));
  assert.equal(new Set([key([hit]),key([copy]),key([other]),key([hit],{...data,fight:6})]).size,4);
  const channel=eventChannel(data,[hit,other,copy],"",format);
  assert.equal(channel.pull,5);
  assert.equal(channel.marks!.subtitle,"damage · Kathris");
  const items=channel.marks!.items;
  assert.equal(items[1].name,"10 · Add #2");
  assert.deepEqual(arrangeMoments(items,t=>t,700,1)[0][0].items,items);
  assert.ok(items.every(m=>m.t===111&&m.end===m.t));
  const cast=eventChannel(data,[start],"",format).marks!;
  assert.equal(cast.items[0].name,"");
  assert.equal(cast.items[0].note,"Tether · begincast · Kathris");
});
