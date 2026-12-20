import {newLayer,readStrategy,type Strategy} from "./plan-document.ts";
import {remapSteps} from "./plan-steps.ts";

// Only the known v3 fields can enter a handout. Full backups can retain
// extensions supplied by other tools, even inside a mark or a camera.
const fields={
  root:"version map encounter name layers steps phases",phases:"name rule",
  layers:"name visible locked marks rule followAffected",rule:"title trigger lead tail occurrence everyOther until phase",until:"title trigger",
  marks:"replay point start end note radius to marker stamp assignment token estimated shape ink color stroke fill roughness curved dash head anchor group motion creature facing groundSpell spell bands",
  assignment:"who check tolerance",who:"kind name",shape:"kind points angle primitive",
  steps:"title instruction layers cue through example frame",example:"recording fight wave",frame:"x y span eye aim"
};
function keysFor(item:object,field:string){
  const kind="kind" in item?item.kind:undefined;
  if(field==="who"&&kind!=="slot"&&kind!=="player")return "kind";
  if(field==="anchor"&&kind==="affected")return "kind range timer dispelFirstWith";
  if(field==="anchor"&&kind==="boss")return "kind entry tip";
  if(field==="subject"||field==="anchor")return kind==="boss"?"kind entry":kind==="player"?"kind name":"kind";
  if(field==="frame")return "span" in item?"x y span":"eye aim";
  if(field==="trigger"){
    switch(kind){
      case "always":case "clips":return "kind";
      case "fixed":return "kind start end";
      case "add":return "kind entry";
      case "marker":return "kind icon";
      case "health":return "kind entry from to";
      case "death":return "kind subject";
      case "release":case "interrupt":case "dispel":return "kind subject spell duration stacks";
      case "buff":return "kind subject spell stacks untilDispel";
      case "debuff":return "kind subject spell stacks untilDispel hostileOnly";
      default:return "kind subject spell stacks";
    }
  }
  return fields[field as keyof typeof fields];
}
function portable(item:unknown,field="root"):unknown{
  if(Array.isArray(item))return item.map(v=>portable(v,field));
  if(!item||typeof item!=="object")return item;
  const keys=keysFor(item,field).split(" ");
  return Object.fromEntries(keys.filter(k=>Object.hasOwn(item,k)).map(k=>[k,portable((item as Record<string,unknown>)[k],k)]));
}
export function handout(source:Strategy,selected:Set<number>,redact:boolean,roster:string[]=[],wholePlan=false){
  const steps=source.steps?.filter((_,i)=>wholePlan||selected.has(i))??[];
  if(!steps.length&&!wholePlan)throw Error("Choose at least one step.");
  const needed=new Set(steps.flatMap(s=>s.layers));
  const layers=source.layers.filter((_,i)=>wholePlan||needed.has(i));
  const copy=structuredClone(steps);
  if(wholePlan)for(const step of copy)delete step.example;
  remapSteps(copy,source.layers,layers);
  const doc:Strategy={version:3,name:source.name,map:source.map,encounter:source.encounter,
    layers:layers.length?structuredClone(layers):[newLayer("Positions")],steps:copy};

  const known=new Set(roster),names=new Set<string>(),slots=new Set<string>();
  const cues=new Set<string>();
  for(const phase of source.phases??[])for(const t of [phase.rule.trigger,phase.rule.until?.trigger]){
    if(t&&"subject" in t&&t.subject.kind==="player")known.add(t.subject.name);
  }
  for(const l of source.layers){
    for(const t of [l.rule.trigger,l.rule.until?.trigger]){
      if(t&&"subject" in t&&t.subject.kind==="player"){
        known.add(t.subject.name);
        if(layers.includes(l))cues.add(t.subject.name);
      }
    }
    for(const m of l.marks){
      if(m.anchor?.kind==="player"){
        known.add(m.anchor.name);
        if(layers.includes(l))cues.add(m.anchor.name);
      }
      const who=m.assignment?.who;
      if(who?.kind==="player")known.add(who.name);
      if(who?.kind==="slot")slots.add(who.name);
    }
  }
  if(redact&&cues.size)throw Error("A timing rule or moving drawing needs a named player. Omit that step or include player names.");
  const aliases=new Map<string,string>();
  let serial=0;
  function alias(name:string){
    const key=name.toLowerCase();
    if(!aliases.has(key)){
      let tag;
      do tag="Raider "+(++serial);while(slots.has(tag)||known.has(tag));
      aliases.set(key,tag);
    }
    return aliases.get(key)!;
  }
  function clean(input:string,limit=256){
    if(!input)return input;
    const result=re?input.replace(re,name=>{
      names.add(name);
      return redact?alias(name):name;
    }):input;
    if(result.length>limit)throw Error("Text exceeds "+limit+" characters after replacing names. Shorten it before sharing.");
    return result;
  }
  const escaped=[...known].filter(Boolean).sort((a,b)=>b.length-a.length).map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"));
  const re=escaped.length?new RegExp("(?<![\\p{L}\\p{N}])(?:"+escaped.join("|")+")(?![\\p{L}\\p{N}])","giu"):undefined;
  doc.name=clean(doc.name);
  for(const step of copy){
    step.title=clean(step.title,80);step.instruction=clean(step.instruction);
  }
  for(const l of doc.layers){
    l.name=clean(l.name);l.rule.title=clean(l.rule.title);
    if(l.rule.until)l.rule.until.title=clean(l.rule.until.title);
    if(l.rule.phase){
      l.rule.phase=clean(l.rule.phase,60);
      const {phase:name,lead,tail,...rule}=l.rule;
      doc.phases??=[];
      if(!doc.phases.some(p=>p.name===name))doc.phases.push({name,rule});
    }
    for(const m of l.marks){
      m.note=clean(m.note);
      if(m.token)m.token=clean(m.token);
      const who=m.assignment?.who;
      if(who?.kind==="slot")who.name=clean(who.name);
      if(who?.kind==="player"){
        names.add(who.name);
        if(redact)m.assignment!.who={kind:"slot",name:alias(who.name)};
      }
    }
  }
  for(const name of cues)names.add(name);
  const raw=JSON.stringify(portable(doc));
  if(new TextEncoder().encode(raw).length>8000000)throw Error("Over 8 MB. Choose fewer steps.");
  return {doc:readStrategy(raw,source.map,source.encounter),raw,names:redact?[]:[...names],redacted:aliases.size};
}
