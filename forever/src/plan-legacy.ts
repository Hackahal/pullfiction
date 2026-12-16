import {validatePlan} from "./plan-v2.mjs";
import {newLayer,readStrategy,validShape,type Layer,type Mark,type Point,type Strategy} from "./plan-document.ts";
import type {Floor} from "./plan-ink.ts";
import {validNotes} from "./plan-notes.ts";
import type {TeachingStep} from "./plan-steps.ts";

type Actor={key:string;name:string;type:string;class:string;gameID?:number;position:Point};
type Annotation={id:string;name:string;actor?:string;actorReport?:string;points:Point[];hidden:boolean;locked:boolean;
  type:string;size:number;icon:string;color:string;width:number;label:string;notes:string;comments:{text:string;createdAt:string}[]};
type Page={id:string;name:string;layerId:string;start:number|null;end:number|null;notes:string;
  snapshot?:{actors:Actor[];report:string};annotations:Annotation[]};
export type LegacyPlan={mapId:number;gameVersion:string;name:string;layers:{id:string;name:string;hidden:boolean}[];steps:Page[]};
type Source={code:string;fight:number|"run";map:number;gameVersion:string};
type Pull={id:number;start:number;duration:number;recording:string};
export type Destination={map:number;encounter:number;floor:Floor;pull?:Pull};
type Clock={offset:number;duration:number};
type Archive={plan:unknown;source?:{code:string;fight:number|"run"}};
type Input={plan:LegacyPlan;archive:Archive;clock?:Clock;message:string;players?:Map<string,string>};

export async function legacyInput(value:unknown,dest:Destination):Promise<Input>{
  const data=value as {format?:string;version:number;project?:{schema:number;plan:unknown;source?:Source};
    replay?:{report?:{code:string};actors?:{id:number;type:string;name:string}[];
      fight?:{id:number|"run";startTime:number;chapters?:{id:number;startTime:number;endTime:number}[]}}};
  const wrapped=data?.format==="pullfiction.project";
  if(wrapped&&(data.version!==1||data.project?.schema!==1))throw Error("Unsupported project version");
  const raw=wrapped?data.project!.plan:value;
  const plan=validatePlan(raw);
  if(plan.gameVersion!=="forever")throw Error("This editor opens WoW Forever plans only");
  if(plan.mapId!==dest.map)throw Error("Open a Forever encounter on map "+plan.mapId+" for this plan");
  const source=wrapped?data.project!.source:undefined;
  const archive:Archive={plan:raw};
  if(!source){
    if(wrapped&&data.replay)throw Error("Missing project source");
    return {plan,archive,message:"No recording linked. Timed pages need a new cue."};
  }
  if(source.map!==plan.mapId||source.gameVersion!==plan.gameVersion||typeof source.code!=="string"||
    !/^[a-zA-Z0-9]{16}$/.test(source.code)||source.fight!=="run"&&(!Number.isSafeInteger(source.fight)||source.fight<1))
    throw Error("Invalid project source");
  archive.source={code:source.code,fight:source.fight};
  const replay=data.replay,fight=replay?.fight;
  if(replay&&(replay.report?.code!==source.code||fight?.id!==source.fight))throw Error("Project and replay disagree");
  const pull=dest.pull;
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("wcl:"+source.code));
  const match=pull&&Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("")===pull.recording;
  const ref=source.code+(source.fight==="run"?" · full raid":" · pull "+source.fight);
  let clock:Clock|undefined;
  if(match){
    if(source.fight===pull.id&&(!fight||fight.startTime===pull.start))clock={offset:0,duration:pull.duration};
    if(source.fight==="run"&&fight&&Array.isArray(fight.chapters)&&Number.isSafeInteger(fight.startTime)&&fight.startTime<=pull.start&&
      fight.chapters.some(c=>c.id===pull.id&&c.startTime===pull.start&&c.endTime===pull.start+pull.duration))
      clock={offset:pull.start-fight.startTime,duration:pull.duration};
  }
  const message=clock?"Matched pull "+pull!.id+". Times are relative to its start.":
    "Timing unlinked. Open "+ref+(source.fight==="run"&&!fight?" with the original replay.":".");
  // An old range could follow a player without a snapshot. Restrict key
  // lookup to the embedded recording. IDs are local to that report.
  const players=new Map<string,string>();
  if(Array.isArray(replay?.actors)){
    const seen=new Set<string>(),duplicate=new Set<string>();
    for(const a of replay.actors)if(a?.type==="Player"&&typeof a.name==="string"&&a.name.trim()&&a.name.length<=120&&Number.isSafeInteger(a.id)){
      const key=a.id+":1";
      if(seen.has(a.name))duplicate.add(a.name);
      seen.add(a.name);
      players.set(key,players.has(key)?"":a.name);
    }
    for(const [key,name] of players)if(!name||duplicate.has(name))players.delete(key);
  }
  return {plan,archive,clock,message,players};
}

export function previewPages(input:Input,dest:Destination){
  const {clock,plan}=input;
  const pages=plan.steps.map(page=>{
    const warnings=new Map<string,number>();
    function warn(s:string){warnings.set(s,(warnings.get(s)??0)+1);}
    const parent=plan.layers.find(l=>l.id===page.layerId)!;
    const start=Math.max(0,(page.start??0)-(clock?.offset??0));
    const end=page.end===null?clock?.duration:Math.min(page.end-(clock?.offset??0),clock?.duration??Infinity);
    const timed=page.start!==null||page.end!==null;
    const linked=timed&&clock&&end!==undefined&&end>start;
    if(timed&&!linked)warn(clock?"Outside this pull · imported without timing":"Needs timing");
    const layers:Layer[]=[];
    const title=page.name.trim()||parent.name.trim()||"Page";
    // Keep names independent of mutable lock/visibility flags. A row should
    // lead with its own subject, even when the rail is narrow.
    const heading=parent.name&&parent.name!==title&&parent.name!=="Plan"?title+" / "+parent.name:title;
    function add(name:string,hidden=false,locked=false){
      const layer=newLayer(name);
      layer.visible=!hidden&&!parent.hidden;
      if(locked)layer.locked=true;
      if(linked)layer.rule={title:"Imported interval",trigger:{kind:"fixed",start,end:end!}};
      layers.push(layer);return layer;
    }
    const actors=page.snapshot?.actors??[];
    const byKey=new Map(actors.map(a=>[a.key,a]));
    function ground([x,y,z]:Point):Point{
      const height=dest.floor(x,y);
      if(height===undefined){warn("Outside loaded terrain");return [x,y,z];}
      return [x,y,height];
    }
    if(actors.length){
      const formation=add("Positions · "+heading);
      for(const actor of actors){
        if(!actor.name.trim()||formation.marks.length===2000){warn("Actor in original only");continue;}
        const token:Mark={point:ground(actor.position),start:0,end:0,note:"",token:actor.class||actor.type||"Unit"};
        if(actor.type==="Player")token.assignment={who:{kind:"player",name:actor.name}};
        else token.note=actor.name;
        formation.marks.push(token);
      }
    }
    let previous="",layer:Layer|undefined;
    const drawings:Layer[]=[];
    for(const a of page.annotations){
      const actor=a.actor&&(!a.actorReport||a.actorReport===page.snapshot?.report)?byKey.get(a.actor):undefined;
      const origin=actor?.position??a.points[0];
      const points=actor?a.points.map(([x,y,z])=>ground([x-a.points[0][0]+origin[0],y-a.points[0][1]+origin[1],z-a.points[0][2]+origin[2]])):a.points.map(ground);
      const first=points[0],last=points.at(-1)!;
      const mark:Mark={start:0,end:0,point:first,note:a.label,color:a.color,stroke:a.width};
      if(a.actor){
        const player=!actor&&a.actorReport&&a.actorReport===input.archive.source?.code&&input.players?.get(a.actor);
        if(actor?.type==="Player"&&actor.name.trim()&&actors.filter(p=>p.name===actor.name).length===1)
          mark.anchor={kind:"player",name:actor.name};
        else if(actor?.type==="NPC"&&actor.gameID&&actor.gameID<1e9&&actors.filter(p=>p.gameID===actor.gameID).length===1)
          mark.anchor={kind:"boss",entry:actor.gameID};
        else if(player)mark.anchor={kind:"player",name:player};
        else warn("Unresolved attachment · fixed position");
      }
      switch(a.type){
        case "circle":mark.radius=a.size;break;
        case "cone":{
          const dir=Math.atan2(last[1]-first[1],last[0]-first[0]);
          mark.shape={kind:"cone",angle:60,points:[ground([first[0]+a.size*Math.cos(dir),first[1]+a.size*Math.sin(dir),first[2]])]};
          break;
        }
        case "marker":
          if(/^[1-8]$/.test(a.icon))mark.marker=Number(a.icon);
          else{mark.note||=a.name;warn("Icon lacks a spell ID · label only");}
          break;
        case "label":mark.note||=a.name;break;
        case "arrow":case "route":case "drawing":case "polygon":
          if(a.type==="arrow"&&points.length===2)mark.to=last;
          else mark.shape={kind:a.type==="polygon"?"area":a.type==="drawing"?"freehand":"route",points:points.slice(1)};
          if(!validShape(mark)){warn("Unsupported path in original only");continue;}
          break;
      }
      const notes={text:a.notes,comments:a.comments.map(c=>({at:Date.parse(c.createdAt),text:c.text,author:"Original editor"}))};
      if(validNotes(notes)){
        if(a.notes||notes.comments.length)mark.privateNotes=notes;
      }else warn("Long or invalid discussion in original only");
      const key=a.hidden+"/"+a.locked;
      if(!layer||key!==previous){
        layer=add(heading,a.hidden,a.locked);
        drawings.push(layer);
        previous=key;
      }
      layer.marks.push(mark);
    }
    drawings.forEach((row,i)=>{
      const subject=row.marks.length===1&&row.marks[0].note.trim();
      if(subject&&subject!==title)row.name=(subject+" · "+heading).slice(0,256);
      else if(drawings.length>1)row.name=heading+" · "+(i+1);
    });
    if(!layers.length)add(heading);
    if(page.notes)warn("Page notes in original only");
    const timing=linked?(start/1000).toFixed(1)+"–"+(end!/1000).toFixed(1)+" s":"Always";
    const count=layers.reduce((n,l)=>n+l.marks.length,0);
    return {page,title,layers,timing,count,selected:!!count&&(!timed||!clock||!!linked),linked,
      warnings:Array.from(warnings,([s,n])=>n===1?s:n+" × "+s)};
  });
  function convert(chosen:Set<string>){
    const layers:Layer[]=[],steps:TeachingStep[]=[];
    const indices=new Map<Layer,number>();
    const selected=pages.filter(p=>chosen.has(p.page.id));
    if(!selected.length)throw Error("Select a page");
    for(const parent of plan.layers)for(const p of selected)if(p.page.layerId===parent.id){
      for(const l of p.layers){indices.set(l,layers.length);layers.push(l);}
    }
    if(layers.length>256)throw Error("Select fewer pages · 256 layer limit");
    for(const p of selected){
      const refs=p.layers.filter(l=>l.visible).map(l=>indices.get(l)!);
      steps.push({title:p.title.slice(0,80),instruction:"",layers:refs,cue:p.linked?refs[0]:undefined});
    }
    const doc:Strategy={version:3,name:plan.name,map:dest.map,encounter:dest.encounter,layers,steps,legacy:input.archive};
    const raw=JSON.stringify(doc);
    if(new TextEncoder().encode(raw).length>8000000)throw Error("Copy exceeds 8 MB. Export fewer pages in the original editor.");
    return readStrategy(raw,dest.map,dest.encounter);
  }
  return {pages,convert};
}
