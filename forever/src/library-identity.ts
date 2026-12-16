import type {Inspection} from "./inspection.ts";
import {talentSummary} from "./character-sheet.ts";

export type SpecArt=Record<string,Record<string,number>>;
export type Spec={name:string;icon:number};
export function talentArt(branches:Inspection["branches"],bear?:number):SpecArt{
  const icons:SpecArt={};
  for(const [role,trees] of Object.entries(branches??{})){
    icons[role]=Object.fromEntries(trees.filter(t=>t.icon).map(t=>[t.name,t.icon!]));
  }
  if(bear&&icons.Druid)icons.Druid.Guardian=bear;
  return icons;
}
const normalize=(key:string)=>key.replace(/[^a-z]/gi,"").toLowerCase();
export function specArt(art:SpecArt|undefined,role?:string|null,spec?:string):Spec|undefined{
  if(!art||!role||typeof spec!=="string"||!spec)return;
  const trees=art[role];
  if(!trees)return;
  const key=normalize(spec);
  const match=Object.entries(trees).find(([name])=>normalize(name)===key||
    (role==="Druid"&&key==="feral"&&name==="Feral Combat"));
  if(!match||!Number.isSafeInteger(match[1])||match[1]<=0)return;
  return {name:match[0],icon:match[1]};
}

// The same character can appear under multiple roles or change spec mid-raid.
export function reportSpecs(details:unknown){
  type Player={id:number;specs?:{spec:string}[]};
  const groups=(details as {data?:{playerDetails?:Record<string,Player[]>}})?.data?.playerDetails;
  const seen=new Map<number,Set<string>>();
  for(const group of Object.values(groups??{})){
    if(!Array.isArray(group))continue;
    for(const player of group){
      if(!Number.isSafeInteger(player?.id)||!Array.isArray(player.specs))continue;
      const names=seen.get(player.id)??new Set<string>();
      for(const row of player.specs)if(typeof row?.spec==="string"&&row.spec)names.add(row.spec);
      seen.set(player.id,names);
    }
  }
  const specs=new Map<number,string>();
  for(const [id,names] of seen)if(names.size===1)specs.set(id,[...names][0]);
  return specs;
}
export function talentSpec(profile:Inspection|undefined,id:number,role:string,start:number){
  const rows=profile?.history[id];
  if(!profile||!rows)return;
  const picks=(rows.find(row=>row.timestamp>=start&&row.talentTree)??rows.findLast(row=>row.talentTree))?.talentTree;
  if(picks)return talentSummary(picks,profile,role).spec;
}

export function faction(value:unknown){
  const name=typeof value==="object"&&value!==null&&"name" in value?value.name:value;
  if(name==="Alliance"||name===0)return "Alliance";
  if(name==="Horde"||name===1)return "Horde";
}
export function factionColor(value:unknown){
  switch(faction(value)){
    case "Alliance":return "#69b2ff";
    case "Horde":return "#ff756c";
    default:return undefined;
  }
}
