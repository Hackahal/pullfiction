import {indexRaid,type Chapter} from "./raid.ts";
import {engagements} from "./engagements.ts";
import {buildHud} from "./hud-data.ts";
import {pullEvidence,credit} from "./evidence.ts";
import type {Sample} from "./comparison.ts";
import type {Combat} from "./hud-combat.ts";

type Row=Record<string,unknown>;
const row=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
export type Reference={title:string;code:string;chapters:Chapter[];incomplete:number};
export type Destination=Pick<Chapter,"encounterID"|"difficulty">&{map:number};

// Original buffered projects can contain just the state or history for a
// time range. Only full intervals cover the action ledger for a comparison.
function coverage(stream:unknown,fight:Row){
  if(stream==null)return ()=>true;
  const invalid=()=>Error("Invalid buffered combat coverage");
  if(!row(stream)||stream.version!==1||!Array.isArray(stream.full)||stream.full.length>10000||
    typeof fight.startTime!=="number"||typeof fight.endTime!=="number")throw invalid();
  const origin=fight.startTime,duration=fight.endTime-origin;
  const ranges:[number,number][]=[];
  for(const span of stream.full){
    if(!Array.isArray(span)||span.length!==2||!span.every(Number.isFinite)||span[0]<0||
      span[1]<=span[0]||span[1]>duration)throw invalid();
    ranges.push([origin+span[0],origin+span[1]]);
  }
  ranges.sort((a,b)=>a[0]-b[0]);
  return (ch:Chapter)=>{
    let through=ch.start;
    for(const [a,b] of ranges){
      if(a>through)break;
      through=Math.max(through,b);
      if(through>=ch.start+ch.duration)return true;
    }
    return false;
  };
}

// Keep only the matching encounter in the worker after indexing a whole
// night's export. Never pass the project, player profiles or plan to the UI.
export function comparisonFile(input:unknown,destination:Destination){
  if(!row(input))throw Error("Expected a Forever replay JSON");
  const raw=input.format==="pullfiction.project"?input.replay:input;
  if(!row(raw)||!row(raw.fight)||!row(raw.report)||!Array.isArray(raw.events)||!Array.isArray(raw.actors))
    throw Error("No replay in this file. Choose an export with combat records.");
  const {report,fight,actors}=raw;
  if((raw.gameVersion??report.gameVersion)!=="forever"||report.gameVersion!==undefined&&report.gameVersion!=="forever")
    throw Error("Choose a WoW Forever recording");
  if(typeof report.code!=="string"||!/^[a-z0-9]{16}$/i.test(report.code))throw Error("Missing or invalid report code");
  if(!destination.encounterID)throw Error("Choose a boss encounter");
  const catalog=new Set<number>();
  for(const a of actors){
    if(!row(a)||!Number.isSafeInteger(a.id)||catalog.has(a.id as number)||typeof a.type!=="string"||
      a.name!=null&&typeof a.name!=="string")throw Error("Invalid or duplicate actor in report");
    catalog.add(a.id as number);
  }
  const abilities=new Map<number,string>();
  if(Array.isArray(raw.abilities))for(const item of raw.abilities){
    if(row(item)&&positive(item.gameID)&&typeof item.name==="string"&&item.name)abilities.set(item.gameID,item.name);
  }
  const raid=indexRaid(raw);
  const chapters=raid.chapters.filter(c=>c.encounterID===destination.encounterID&&c.duration>0);
  if(!chapters.length)throw Error("This report has no pulls of the selected boss");
  const records=new Map<number,Row[]>(),complete=coverage(raw.stream,fight);
  let incomplete=0;
  const eligible=chapters.filter(c=>{
    const f=Array.isArray(fight.chapters)?fight.chapters.find(p=>p?.id===c.id):fight;
    const zone=f.gameZone??fight.gameZone;
    if(positive(zone?.id)&&zone.id!==destination.map)return false;
    if(c.difficulty!==undefined&&destination.difficulty!==undefined&&c.difficulty!==destination.difficulty)return false;
    if(!complete(c)){incomplete++;return false;}
    const rows=raid.source(c.id).events.filter(e=>!e.fake&&!e.isFake&&typeof e.type==="string"&&Number(e.timestamp)>=c.start&&Number(e.timestamp)<=c.start+c.duration);
    if(!rows.length){incomplete++;return false;}
    records.set(c.id,rows);
    return true;
  });
  if(!eligible.length)throw Error(incomplete?"No complete pull for this boss. Choose a file with full combat events.":"No recorded combat on this map and difficulty");
  const ref:Reference={title:typeof report.title==="string"?report.title:"",code:report.code,chapters:eligible,incomplete};
  return referenceIndex(ref,records,actors,fight,abilities);
}

function referenceIndex(ref:Reference,records:Map<number,Row[]>,actors:Row[],fight:Row,abilities:Map<number,string>){
  function read(id:number,spells:Combat["spells"]):Sample{
    const ch=ref.chapters.find(c=>c.id===id);
    if(!ch)throw Error("Pull is unavailable");
    const raw={fight,actors,events:records.get(id)!};
    const data=pullEvidence(raw,ch);
    const stats=buildHud(raw,ch,key=>spells[key]??(abilities.has(key)?{name:abilities.get(key)!}:undefined),
      data,engagements(raw,ch));
    // Keep unmodified contributing records and just the indices required by
    // Compare. The second side never replaces the active replay or its HUD.
    data.events=data.events.filter(e=>{
      let keep=false;
      credit(data,e,()=>{keep=true;});
      return keep;
    });
    const bosses=new Set(stats.enemies?.filter(e=>e.boss).map(e=>e.id));
    for(const id of Object.keys(stats.combat.units))if(!bosses.has(+id))delete stats.combat.units[+id];
    for(const u of Object.values(stats.combat.units)){u.auras=[];delete u.channels;delete u.responses;}
    delete stats.power;delete stats.worldMarkers;
    stats.bosses=[];stats.bossHP=[];
    for(const e of stats.enemies??[])e.hp=[];
    for(const p of stats.actors){
      p.hp=[];p.hits=[];delete p.absorb;
      p.damage=[];p.healing=[];p.shields=[];p.overheal=[];p.casts=[];p.taken=[];p.interrupts=[];p.dispels=[];
    }
    return {stats,data,external:{title:ref.title,code:ref.code}};
  }
  return {ref,read};
}
