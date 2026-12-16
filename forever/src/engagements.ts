import type { Chapter } from "./raid.ts";

export type Engagement={
  fight:number;id:number;instance:number;name:string;boss:boolean;start:number;end:number;
  first:"combat"|"summon"|"death";last:"death"|"lethal hit"|"kill"|"wipe"|"last seen";
};
type Row=Record<string,unknown>;
const row=(v:unknown):v is Row=>!!v && typeof v==="object";
const positive=(v:unknown):v is number=>Number.isSafeInteger(v) && Number(v)>0;
const attacks=new Set(["damage","cast","begincast","applydebuff","applydebuffstack","refreshdebuff","dispel",
  "interrupt","drain","instakill","absorbed","extraattacks","aurabroken"]);

// Report timestamps remain absolute until the viewer seeks into one chapter.
// WCL instance IDs are scoped to a pull, even for recurring NPC actor IDs.
export function engagements(raw:unknown,c:Chapter):Engagement[]{
  if(!row(raw)||!row(raw.fight)||!Array.isArray(raw.actors)||!Array.isArray(raw.events))throw Error("Missing combat data");
  const fight=Array.isArray(raw.fight.chapters)?raw.fight.chapters.find(ch=>ch.id===c.id):raw.fight;
  const ids=Array.isArray(fight?.enemyNPCs)?new Set(fight.enemyNPCs.map((e:Row)=>e.id)):undefined;
  const enemies=new Map<number,{name:string;boss:boolean}>();
  for(const a of raw.actors){
    if(!row(a)||a.type!=="NPC"||!positive(a.id))continue;
    // A boss can be friendly for an entire attempt and absent from enemyNPCs.
    // Require the encounter, boss classification, exact name and actual events.
    const encounterBoss=c.kind!=="Trash"&&!!c.encounterID&&a.subType==="Boss"&&a.name===c.title;
    if(ids&&!ids.has(a.id)&&!encounterBoss)continue;
    // A shared-health encounter can tag only the partner as Boss. The
    // named enemy still owns casts and health cues for this encounter.
    const named=c.kind!=="Trash"&&!!c.encounterID&&!!c.title&&a.name===c.title&&ids?.has(a.id);
    enemies.set(a.id,{name:String(a.name??"NPC "+a.id),boss:a.subType==="Boss"||!!named});
  }
  const lives:Engagement[]=[],active=new Map<string,Engagement>();
  const events=raw.events.filter((e:Row)=>!e.fake && !e.isFake && (e.fight==null||e.fight===c.id) &&
    typeof e.timestamp==="number" && e.timestamp>=c.start && e.timestamp<=c.start+c.duration);
  if(events.some((e,i)=>i && e.timestamp<events[i-1].timestamp))events.sort((a,b)=>a.timestamp-b.timestamp);
  function observe(e:Row,id:unknown,instance:unknown,target:boolean){
    if(!positive(id))return;
    const actor=enemies.get(id);
    if(!actor)return;
    const t=Number(e.timestamp),slot=positive(instance)?instance:1,key=id+":"+slot;
    const summon=target && e.type==="summon",death=target && (e.type==="death"||e.type==="instakill");
    const lethal=target && e.type==="damage" && (Number(e.overkill)>0 ||
      e.resourceActor===2 && e.hitPoints===0 && positive(e.maxHitPoints) ||
      row(e.targetResources) && e.targetResources.hitPoints===0 && positive(e.targetResources.maxHitPoints));
    const attack=attacks.has(String(e.type)) && !(target && e.sourceID===id);
    let life=active.get(key);
    if(life && (life.last==="death" || life.last==="lethal hit")){
      if(summon || target && e.type==="resurrect")life=undefined;
      else{
        if(death && life.last==="lethal hit"){life.last="death";life.end=t;}
        return;
      }
    }
    if(!life){
      if(!summon && !death && !attack && !(target && e.type==="resurrect"))return;
      life={fight:c.id,id,instance:slot,...actor,start:t,end:t,first:death?"death":summon?"summon":"combat",last:"last seen"};
      active.set(key,life);lives.push(life);
    }
    if(attack || death || summon || e.type==="heal" || e.type==="applybuff")life.end=t;
    if(death || lethal)life.last=death?"death":"lethal hit";
  }
  for(const e of events){
    observe(e,e.sourceID,e.sourceInstance,false);
    observe(e,e.targetID,e.targetInstance,true);
  }
  const bosses=lives.filter(m=>m.boss);
  for(const m of bosses){
    if(m.last!=="last seen")continue;
    if(c.kind==="Kill" && (m.name===c.title || bosses.length===1)){
      m.last="kill";m.end=c.start+c.duration;
    }else if(c.kind==="Wipe" && (m.name===c.title || bosses.length===1)){
      m.last="wipe";m.end=c.start+c.duration;
    }
  }
  return lives;
}

export function assignRows(list:Engagement[]){
  const lanes:number[]=[];
  return list.slice().sort((a,b)=>a.start-b.start||b.end-a.end).map(m=>{
    let lane=lanes.findIndex(end=>end<m.start);
    if(lane===-1)lane=lanes.length;
    lanes[lane]=m.end;
    return {...m,lane};
  });
}

// Count connected intervals of one named enemy. Keep the original lives
// for drawing and hit testing, including one-frame summons and unknown ends.
export function engagementWaves(sorted:Engagement[],labelSpacing=0){
  const waves:{fight:number;start:number;end:number;items:Engagement[]}[]=[];
  for(const m of sorted){
    const last=waves.at(-1);
    if(last&&last.fight===m.fight&&(m.start<=last.end||m.start-last.start<labelSpacing)){
      last.end=Math.max(last.end,m.end);last.items.push(m);
    }else waves.push({fight:m.fight,start:m.start,end:m.end,items:[m]});
  }
  return waves;
}


// Some kills are followed by a tiny WCL trash segment with the final batch.
// Join only an exact identity at the previous boundary, never two real pulls.
export function reportLives(chapters:Chapter[],input:Engagement[]){
  const result:Engagement[]=[];
  const ends=new Map(chapters.map(c=>[c.id,c]));
  for(const item of input){
    const c=ends.get(item.fight);
    if(c && c.kind==="Trash" && c.duration<=100 && c.reason){
      const previous=result.findLast(x=>x.id===item.id && x.instance===item.instance &&
        x.start<=item.start && x.end>=item.start-250 && x.end<=item.end+250);
      if(previous){
        if(item.last==="death"){previous.end=item.end;previous.last="death";}
        continue;
      }
    }
    result.push({...item});
  }
  return result;
}
