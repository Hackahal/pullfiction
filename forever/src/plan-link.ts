import type {Rule,Window,Evidence} from "./plan-timing.ts";
import {bossEntry} from "./plan-timing.ts";
import type {Layer,Mark} from "./plan-document.ts";

export function defaultLink(source:Rule):Rule{
  const rule=structuredClone(source),t=rule.trigger;
  if(rule.phase)return rule;
  if(t.kind==="cast"||t.kind==="channel"||t.kind==="add")rule.lead=3000;
  if(t.kind==="interrupt"||t.kind==="dispel"||t.kind==="release")t.duration=3000;
  if(t.kind==="health")t.to=0;
  return rule;
}

export function linkEnd(start:Rule,end:Rule):Rule{
  // Named phases share their definition. A custom end is a local copy.
  const {phase,tail,...rule}=structuredClone(start);
  if("untilDispel" in rule.trigger)delete rule.trigger.untilDispel;
  rule.until={title:end.phase??end.title,trigger:structuredClone(end.trigger)};
  if("untilDispel" in rule.until.trigger)delete rule.until.trigger.untilDispel;
  return rule;
}

export function subjectName(rule:Rule,e:Evidence){
  const t=rule.trigger,s="subject" in t?t.subject:undefined;
  const entry=s?.kind==="boss"?s.entry:"entry" in t?t.entry:0;
  if(entry)return e.stats.bosses.find(b=>bossEntry(e,b.id)===entry)?.name??
    e.stats.combat.names[e.scene.units.find(u=>u.entry===entry)?.id??0]??"Creature "+entry;
  return s?.kind==="player"?s.name:s?.kind==="raid"?"Any player":t.kind==="marker"?"World marker":"Encounter";
}
export function eventName(rule:Rule){
  if(rule.phase)return "phase";
  const k=rule.trigger.kind;
  return k==="add"?"spawn":k==="marker"?"placement":k==="health"?"threshold":k==="buff"||k==="debuff"?"application":k;
}
export function hideAt(rule:Rule){
  const t=rule.trigger;
  if(rule.until)return "Next "+(rule.until.trigger.kind==="health"?rule.until.trigger.from+"%":rule.until.title+" "+eventName(rule.until));
  if(rule.phase)return "Phase ends";
  switch(t.kind){
    case "health":return t.to?t.to+"% health":"Fight ends";
    case "cast":return "Cast ends";
    case "channel":return "Channel ends";
    case "buff":case "debuff":return t.untilDispel?"Dispelled":(t.stacks??1)>1?"Below "+t.stacks+" stacks":"Aura removed";
    case "death":return "Resurrected";
    case "add":return "Add dies or leaves";
    case "marker":return "Marker cleared";
    case "interrupt":case "dispel":case "release":return (t.duration??0)/1000+"s later";
    default:return "End";
  }
}
export function offsetText(ms:number,what:string){
  return ms?Math.abs(ms)/1000+"s "+(ms<0?"before ":"after ")+what:"At "+what;
}
export function repeatText(rule:Rule){
  const what=eventName(rule);
  return rule.occurrence?what+" #"+rule.occurrence:rule.everyOther?"Every other "+what+(rule.everyOther==="even"?" from second":""):"Every "+what;
}
export function linkDescription(rule:Rule,windows:Window[]){
  return [rule.phase??rule.title,repeatText(rule),offsetText(-(rule.lead??0),eventName(rule))+" → "+
    (rule.tail?offsetText(rule.tail,hideAt(rule).toLowerCase()):hideAt(rule)),
    windows.length+(windows.length===1?" match":" matches")+" in this pull"].join(" · ");
}
export function canFollow(rule:Rule){
  const t=rule.trigger;
  return (t.kind==="debuff"||t.kind==="buff")&&t.subject.kind!=="boss";
}
export function needsPlayerAura(mark:Mark,rule:Rule){
  return (mark.anchor?.kind==="affected"||mark.assignment?.who.kind==="affected")&&!canFollow(rule);
}
// Only change the automatic anchors. A named player or boss is an explicit choice.
export function setFollowing(layer:Layer,on:boolean){
  if(on)layer.followAffected=true;else delete layer.followAffected;
  for(const mark of layer.marks){
    if(on&&!mark.anchor&&!mark.replay&&mark.token===undefined)mark.anchor={kind:"affected"};
    if(!on&&mark.anchor?.kind==="affected")delete mark.anchor;
  }
}
