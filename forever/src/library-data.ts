import type {Chapter} from "./raid.ts";
import type {Fight,Listing} from "./library-wcl.mjs";


// All predicates must match the SAME pull. Class presence elsewhere in a
// report says nothing about whether that class was involved in this kill.
export function matchingPulls(report:Pick<Listing,"fights"|"masterData">,filter:{encounter:number;result:string;min:number;role:string}){
  const players=new Set(report.masterData?.actors.filter(a=>a.subType===filter.role).map(a=>a.id));
  return (report.fights??[]).filter(f=>!f.completeRaid&&f.encounterID>0&&
    (!filter.encounter||f.encounterID===filter.encounter)&&(!filter.result||(f.kill?"Kill":"Wipe")===filter.result)&&
    (f.endTime-f.startTime)>=filter.min*1000&&(!filter.role||f.friendlyPlayers?.some(id=>players.has(id))));
}

export type ReportOrder="recent"|"duration"|"kills"|"wipes"|"guild";
// Sort only the current WCL page. A report's duration is elapsed time, not
// summed encounter time. Keep every attempt but exclude synthetic full runs.
export function reportRows(reports:Listing[],filter:Parameters<typeof matchingPulls>[1],order:ReportOrder){
  const active=filter.encounter||filter.role||filter.result||filter.min;
  const rows=reports.flatMap(report=>{
    const pulls=matchingPulls(report,filter).filter(f=>f.endTime>f.startTime).map(asChapter);
    if(active&&!pulls.length)return [];
    const kills=pulls.filter(c=>c.kind==="Kill").length;
    return [{report,groups:encounters(pulls),kills,wipes:pulls.length-kills,
      guild:report.guild?.name??report.owner?.name??"",duration:report.endTime-report.startTime}];
  });
  return rows.sort((a,b)=>(order==="guild"?a.guild.localeCompare(b.guild):
    order==="recent"?0:b[order]-a[order])||b.report.startTime-a.report.startTime);
}

export type Room={map:number;encounter:number;name:string};
export type Score={spec?:string;id:number;name:string;role:string;damage:number;healing:number;taken:number;deaths:number;interrupts:number;dispels:number};
export type Catalog={specIcons?:import("./library-identity.ts").SpecArt;guildFaction?:string;code:string;title:string;initial:number;zone:string;guild?:string;startTime?:number;rooms:Room[];scores:Record<number,Score[]>;chapters:Chapter[];clientId:string};
export function aggregate(data:Pick<Catalog,"scores"|"chapters">,chapters=data.chapters){
  const rows=new Map<number,Score&{duration:number;pulls:number;specs?:string[]}>();
  for(const c of chapters){
    if(c.reason||c.duration<=0)continue;
    for(const entry of data.scores[c.id]??[]){
      const row=rows.get(entry.id);
      if(!row){rows.set(entry.id,{...entry,duration:c.duration,pulls:1});continue;}
      if(row.spec!==entry.spec){
        const specs=new Set(row.specs??(row.spec?[row.spec]:[]));
        if(entry.spec)specs.add(entry.spec);
        row.specs=[...specs];delete row.spec;
      }
      row.duration+=c.duration;row.pulls++;
      for(const field of ["damage","healing","taken","deaths","interrupts","dispels"] as const)row[field]+=entry[field];
    }
  }
  return [...rows.values()];
}
export function parseReport(text:string){
  const code=/^[a-zA-Z0-9]{16}$/;
  text=text.trim();
  if(code.test(text))return {code:text};
  try{
    const url=new URL(text);
    const id=/^\/reports\/([a-zA-Z0-9]{16})\/?$/.exec(url.pathname)?.[1];
    if(!/^https?:$/.test(url.protocol)||!/(^|\.)warcraftlogs\.com$/i.test(url.hostname)||!id)return;
    const value=url.searchParams.get("fight")??new URLSearchParams(url.hash.slice(1)).get("fight");
    return {code:id,fight:value==="last"?"last":value&&/^[1-9]\d*$/.test(value)?Number(value):undefined};
  }catch{return;}
}
export function asChapter(fight:Fight):Chapter{
  return {id:fight.id,title:fight.name,start:fight.startTime,duration:fight.endTime-fight.startTime,
    ...(fight.difficulty!=null?{difficulty:fight.difficulty}:{}),
    ...(!fight.kill&&fight.encounterID>0?remainingHealth(fight):{}),
    encounterID:fight.encounterID>0?fight.encounterID:undefined,
    kind:fight.encounterID>0?fight.kill?"Kill":"Wipe":"Trash"};
}
export function remainingHealth(fight:{fightPercentage?:number|null;bossPercentage?:number|null}){
  const n=fight.fightPercentage??fight.bossPercentage;
  return typeof n==="number"&&n>=0&&n<=100?{remaining:n}:{};
}
export function closestWipe(pulls:Chapter[]){
  return pulls.reduce<Chapter|undefined>((best,c)=>c.kind==="Wipe"&&!c.reason&&c.remaining!=null&&
    (!best||c.remaining<best.remaining!)?c:best,undefined);
}
export function percentLeft(c:Chapter){
  const n=c.remaining;
  return n==null?"":(n>0&&n<.1?"<0.1":String(Math.round(n*10)/10))+"%";
}
export function encounterRows(list:Chapter[],chronological=false){
  if(chronological)return list.map(c=>({id:c.encounterID??0,chosen:c,pulls:[c]}));
  return encounters(list).map(group=>({...group,chosen:group.chosen.kind==="Kill"?group.chosen:closestWipe(group.pulls)??group.chosen}));
}
export function encounters(chapters:Chapter[]){
  const groups=new Map<number,Chapter[]>();
  for(const c of chapters)if(c.encounterID){
    const group=groups.get(c.encounterID)??[];
    group.push(c);groups.set(c.encounterID,group);
  }
  return [...groups].map(([id,pulls])=>{
    const playable=pulls.filter(c=>!c.reason);
    const chosen=playable.findLast(c=>c.kind==="Kill")??playable.at(-1)??pulls.at(-1)!;
    return {id,pulls,chosen};
  });
}
// WCL times within a report are relative. Fight IDs can repeat across reports.
export function raidActivity(reports:Listing[]){
  const pulls=reports.flatMap(report=>(report.fights??[])
    .filter(f=>!f.completeRaid&&f.encounterID>0&&f.endTime>f.startTime)
    .map(f=>({report,c:asChapter(f),time:report.startTime+f.endTime})))
    .sort((a,b)=>b.time-a.time);
  const groups=new Map<number,typeof pulls>();
  for(const pull of pulls){
    const id=pull.c.encounterID!;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(pull);
  }
  const progress=[...groups].map(([id,attempts])=>{
    const kills=attempts.filter(p=>p.c.kind==="Kill");
    const closest=attempts.filter(p=>p.c.kind==="Wipe"&&!p.c.reason&&p.c.remaining!=null)
      .sort((a,b)=>a.c.remaining!-b.c.remaining!)[0];
    const best=kills.reduce<typeof kills[number]|undefined>((a,b)=>!a||a.c.duration>b.c.duration?b:a,undefined);
    return {id,latest:attempts[0],pulls:attempts.length,kills:kills.length,best,closest};
  });
  return {progress,kills:pulls.filter(p=>p.c.kind==="Kill")};
}
export type Profile={kind:"character"|"guild";name:string;realm:string;region:string};
// Actor IDs are report-local. Count only the players actually in each pull,
// including guests, and keep identically named players on other realms apart.
export function participants(reports:Listing[]){
  const rows=new Map<string,{name:string;realm:string;role:string;pulls:number;kills:number}>();
  for(const report of reports){
    const actors=new Map(report.masterData?.actors.map(a=>[a.id,a]));
    for(const f of report.fights??[]){
      if(f.completeRaid||!(f.encounterID>0)||f.endTime<=f.startTime)continue;
      for(const id of new Set(f.friendlyPlayers)){
        const a=actors.get(id);
        if(!a?.name)continue;
        const realm=a.server??report.guild?.server?.slug??"";
        const key=JSON.stringify([realm.toLowerCase(),a.name.toLowerCase()]);
        const row=rows.get(key)??{name:a.name,realm,role:a.subType,pulls:0,kills:0};
        row.pulls++;if(f.kill)row.kills++;
        rows.set(key,row);
      }
    }
  }
  return [...rows.values()].sort((a,b)=>b.pulls-a.pulls||a.name.localeCompare(b.name));
}
// A report is an upload, and several uploads may overlap the same raid night.
// Keep columns at report granularity and never infer absence from a missing actor.
export function guildAttendance(reports:Listing[]){
  const key=(p:{name:string;realm:string})=>JSON.stringify([p.realm,p.name]).toLowerCase();
  const columns=reports.flatMap(report=>{
    const players=participants([report]);
    if(!players.length)return [];
    return [{report,byName:new Map(players.map(p=>[key(p),p]))}];
  });
  const rows=participants(reports).map(player=>{
    const cells=columns.map(c=>c.byName.get(key(player)));
    return {player,cells,seen:cells.filter(Boolean).length};
  }).sort((a,b)=>b.seen-a.seen||b.player.pulls-a.player.pulls);
  return {columns,rows};
}
export function profilePath({kind,name,realm,region}:Profile){
  return "#profile/"+[kind,name,realm,region].map(encodeURIComponent).join("/");
}
export function readProfile(path:unknown):Profile|undefined{
  if(typeof path!=="string"||path.length>1500)return;
  try{
    const [root,kind,name,realm,region,...extra]=path.split("/").map(decodeURIComponent);
    if(root==="#profile"&&(kind==="character"||kind==="guild")&&name&&realm&&region&&
      /^(eu|us|kr|tw|cn)$/.test(region)&&extra.length===0)return {kind,name,realm,region};
  }catch{return;}
}

export function clock(ms:number){
  const sec=Math.floor(ms/1000),min=Math.floor(sec/60),h=Math.floor(min/60);
  return (h?h+":"+String(min%60).padStart(2,"0"):min)+":"+String(sec%60).padStart(2,"0");
}
