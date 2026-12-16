import type {Raid} from "./raid.ts";
const MiB=1024*1024,rejected="Cannot prepare replay. ";
export type ImportData={kind:"forever-pull"|"forever-run";body:Uint8Array};
export function readImport(job:ImportData,hasMap:(id:number)=>boolean,inflate:(data:string)=>Uint8Array){
  let raw;
  try {raw=JSON.parse(new TextDecoder().decode(job.body));}
  catch {throw Error(rejected+"Expected a JSON report.");}
  const f=raw?.fight;
  if(raw?.gameVersion!=="forever"||raw.replay!==undefined||typeof raw.report?.code!=="string"||
     !/^[a-zA-Z0-9]{16}$/.test(raw.report.code)||!Number.isSafeInteger(f?.startTime)||!Number.isSafeInteger(f.endTime)||
     f.endTime<=f.startTime||!Array.isArray(raw.actors))
    throw Error(rejected+"Choose a WoW Forever report.");
  if(![249,2981,3052].includes(f.gameZone?.id)||!hasMap(f.gameZone.id))
    throw Error(rejected+"The matching raid map is unavailable on this replay server.");
  if(job.kind==="forever-run"&&raw.eventPages!==undefined){
    if(raw.events!==undefined||!Array.isArray(raw.eventPages)||raw.eventPages.length>250)
      throw Error(rejected+"Invalid event pages.");
    raw.events=[];
    let remaining=1024*MiB;
    for(const encoded of raw.eventPages){
      try{
        if(typeof encoded!=="string")throw Error();
        const page=inflate(encoded);
        if(page.byteLength>Math.min(remaining,32*MiB))throw Error();
        remaining-=page.byteLength;
        const events=JSON.parse(new TextDecoder().decode(page));
        if(!Array.isArray(events)||events.length>10000)throw Error();
        raw.events.push(...events);
      }catch{throw Error(rejected+"Unreadable or oversized event page.");}
    }
    delete raw.eventPages;
  }
  if(!Array.isArray(raw.events)||(!raw.events.length&&!(job.kind==="forever-run"&&raw.section)))throw Error(rejected+"No recorded events.");
  if(job.kind==="forever-run"){
    if(f.id!=="run"||f.completeRaid!==true||!Array.isArray(f.chapters)||!f.chapters.length||
       f.chapters.length>1000||raw.events.length>2_500_000)
      throw Error(rejected+"Invalid or oversized raid run.");
    const seen=new Set<number>();
    for(const c of f.chapters){
      if(!Number.isSafeInteger(c?.id)||c.id<=0||seen.has(c.id)||c.completeRaid||c.chapters!==undefined||
         c.gameZone?.id!==f.gameZone.id||!Number.isSafeInteger(c.startTime)||!Number.isSafeInteger(c.endTime)||
         c.startTime<f.startTime||c.endTime>f.endTime||c.endTime<=c.startTime)
        throw Error(rejected+"Invalid chapter in raid run.");
      seen.add(c.id);
    }
    if(raw.section!==undefined&&(!Array.isArray(raw.section)||!raw.section.length||raw.section.length>seen.size||
      !raw.section.every((id:number)=>seen.has(id))||new Set(raw.section).size!==raw.section.length))
      throw Error(rejected+"Invalid raid section.");
  }else if(!Number.isSafeInteger(f.id)||f.id<=0||f.chapters!==undefined||f.completeRaid)
    throw Error(rejected+"Choose a single WoW Forever pull.");
  return raw;
}

// Append only disjoint pulls from the same recording and timeline. A route
// becomes visible with its HUD and evidence in one synchronous installation.
export function mergeSections(before:Raid,part:Raid):Raid{
  if(!before.recording||before.recording!==part.recording||before.chapters.length!==part.chapters.length)
    throw Error("The raid recording changed. Reopen the report.");
  const chapters=before.chapters.map((c,i)=>{
    const next=part.chapters[i];
    if(c.id!==next.id||c.start!==next.start||c.duration!==next.duration||c.encounterID!==next.encounterID||
      (!next.pending&&!c.pending))throw Error("Raid sections overlap or changed.");
    return next.pending?c:next;
  });
  return {...before,chapters,portraits:{...part.portraits,...before.portraits},
    arenas:[...new Set([...(before.arenas??[]),...(part.arenas??[])])],
    engagements:[...(before.engagements??[]),...(part.engagements??[])].sort((a,b)=>a.start-b.start)};
}
