export type Chapter = {
  id: number; title: string; start: number; duration: number;
  remaining?:number; observed?:boolean;
  kind: "Kill" | "Wipe" | "Trash"; reason?: string; pending?:boolean; encounterID?:number; difficulty?:number;
};
export type Raid = { chapters: Chapter[]; initial: number; strict?:boolean; hud?:boolean; raidMarks?:boolean;
  recording?:string;roleHints?:Record<number,string[]>;
  arenas?:number[]; portraits?:Record<string,string>; engagements?:import("./engagements.ts").Engagement[] };

type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => typeof v === "object" && !!v && !Array.isArray(v);
const integer = (v:unknown): v is number => Number.isSafeInteger(v);

// These roles are report-wide. The same player can be in several buckets.
export function reportRoles(details:unknown){
  const hints:Record<number,string[]>={};
  if(!row(details)||!row(details.data)||!row(details.data.playerDetails))return hints;
  for(const [key,label] of [["tanks","Tank"],["healers","Healer"],["dps","DPS"]]){
    const list=details.data.playerDetails[key];
    if(Array.isArray(list))for(const actor of list){
      if(!row(actor)||!integer(actor.id)||actor.id<=0)continue;
      const roles=hints[actor.id]??=[];
      if(!roles.includes(label))roles.push(label);
    }
  }
  return hints;
}

// Preserve report timestamps. Only collapse downtime when building the
// playback clock, never when matching events or resolving gear snapshots.
export function indexRaid(raw:unknown) {
  if (!row(raw) || !row(raw.fight) || !Array.isArray(raw.events)) throw Error("Invalid raid export");
  const parts: unknown[] = Array.isArray(raw.fight.chapters) && raw.fight.chapters.length ?
    raw.fight.chapters : [raw.fight];
  const grouped = new Map<number,Row[]>();
  const chapters: Chapter[] = parts.map(c=>{
    if (!row(c) || !integer(c.id) || c.id<1 || grouped.has(c.id) ||
        !integer(c.startTime) || !integer(c.endTime) || c.startTime>c.endTime)
      throw Error("Invalid chapter in report");
    grouped.set(c.id,[]);
    return { id:c.id, title:typeof c.name==="string" ? c.name : "Fight "+c.id,
      start:c.startTime, duration:c.endTime-c.startTime,
      encounterID:integer(c.encounterID)&&c.encounterID>0?c.encounterID:undefined,
      ...(integer(c.difficulty)?{difficulty:c.difficulty}:{}),
      kind:!c.encounterID ? "Trash" : c.kill ? "Kill" : "Wipe" };
  });
  chapters.sort((a,b)=>a.start-b.start || a.id-b.id);
  const rosterEvents:Row[] = [];
  let unassigned=0,ambiguous=0;
  for (const recorded of raw.events) {
    // Older WCL exports use "feign". Every downstream reader must see the same death flag.
    const e = row(recorded) && recorded.feign===true ? {...recorded,isFeign:true} : recorded;
    if (!row(e) || !integer(e.timestamp)) {unassigned++;continue;}
    if (e.type==="cast" || e.type==="combatantinfo" || e.type==="summon") rosterEvents.push(e);
    let assignments=0;
    if (integer(e.fight) && grouped.has(e.fight)) {grouped.get(e.fight)!.push(e);assignments++;}
    else if (e.fight==null) for (const chapter of chapters)
      if (chapter.start<=e.timestamp && chapter.start+chapter.duration>=e.timestamp) {
        grouped.get(chapter.id)!.push(e);
        assignments++;
      }
    if (!assignments) unassigned++;
    if (assignments>1) ambiguous++;
  }
  return {chapters,accounting:{records:raw.events.length,unassigned,ambiguous}, source:(id:number)=>({...raw,events:grouped.get(id) ?? [],rosterEvents})};
}

export function playlist(chapters: Chapter[]) {
  const available = chapters.filter(c=>!c.reason && c.duration>0);
  let length = 0;
  const items = available.map(c=>{
    const at = length;
    length += c.duration;
    return {...c,at};
  });
  if (!items.length) throw Error("No playable combat in report");
  function locate(ms:number) {
    const time = Math.max(0,Math.min(length,ms));
    const item = items.findLast(c=>c.at<=time)!;
    return {item, local:time-item.at};
  }
  return {items,length,locate};
}
