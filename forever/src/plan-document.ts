import {recordingLabels,type RecordingMode} from "./plan-recording.ts";
import type {Rule} from "./plan-timing.ts";
import {checkPhases,type Phase} from "./plan-phases.ts";
import {simpleArea} from "./plan-ink.ts";
import {validSteps,type TeachingStep} from "./plan-steps.ts";
import {validNotes,type PrivateNotes} from "./plan-notes.ts";
import {animations,type Animation} from "./plan-studio.ts";
export type Point=[number,number,number];
export type Assignment={who:{kind:"player"|"slot";name:string}|{kind:"raid"|"affected"};check?:"start"|"end"|"release";tolerance?:number};
export type Shape={kind:"cone"|"route"|"area"|"freehand";points:Point[];angle?:number;primitive?:"ellipse"|"diamond"};
export type Anchor={kind:"density"}|{kind:"player";name:string}|{kind:"boss";entry:number;tip?:true}|{kind:"affected";range?:true;timer?:true|"duration";dispelFirstWith?:number};
export type DrawingStyle={ink?:"mint"|"coral"|"gold"|"violet";color?:string;stroke?:number;fill?:"clear"|"solid"|"hatch"|"cross";roughness?:0|1|2;curved?:boolean;dash?:"solid"|"dashed"|"dotted";head?:boolean};
export type Mark=DrawingStyle&{replay?:RecordingMode;start:number;end:number;point:Point;note:string;privateNotes?:PrivateNotes;anchor?:Anchor;radius?:number;to?:Point;marker?:number;stamp?:number;assignment?:Assignment;token?:string;estimated?:boolean;shape?:Shape;
  group?:string;motion?:Animation;creature?:number;facing?:number;groundSpell?:number;spell?:number;bands?:number[]};
export type Layer={name:string;visible:boolean;locked?:boolean;marks:Mark[];rule:Rule;followAffected?:true};
export type Strategy={version:3;map:number;encounter:number;name:string;layers:Layer[];steps?:TeachingStep[];phases?:Phase[];
  legacy?:{plan:unknown;source?:{code:string;fight:number|"run"}}};
export function newLayer(name:string):Layer{
  return {name,visible:true,marks:[],rule:{title:"Always",trigger:{kind:"always"}}};
}
// Marks made without a replay have no clock. Only assign them a time when
// the author explicitly chooses clips in a recording.
export function setLayerTiming(layer:Layer,rule:Rule,span?:readonly [number,number]){
  if(rule.trigger.kind==="clips"&&span&&span[1]>span[0]){
    for(const mark of layer.marks)if(mark.end===0)[mark.start,mark.end]=span;
  }
  layer.rule=rule;
}
const text=(v:unknown)=>typeof v==="string"&&v.length<=256;
const finite=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<1000000000;
const id=(n:unknown):n is number=>finite(n)&&Number.isInteger(n)&&n>0;
const point=(p:unknown)=>Array.isArray(p)&&p.length===3&&p.every(finite);
export function validRule(r:Rule){
  if(!r||!text(r.title)||!r.trigger||![r.lead,r.tail,r.occurrence].every(n=>n===undefined||finite(n)))return false;
  if(r.occurrence!==undefined&&(!Number.isInteger(r.occurrence)||r.occurrence<0))return false;
  if(r.everyOther!==undefined&&((r.everyOther!==true&&r.everyOther!=="even")||!!r.occurrence))return false;
  if(!validTrigger(r.trigger)||r.phase!==undefined&&!text(r.phase))return false;
  if(r.until===undefined)return true;
  const portable=(t:Rule["trigger"])=>t.kind!=="always"&&t.kind!=="clips"&&t.kind!=="fixed"&&!("untilDispel" in t&&t.untilDispel);
  return !!r.until&&typeof r.until==="object"&&!Object.hasOwn(r.until,"until")&&text(r.until.title)&&
    !!r.until.trigger&&validTrigger(r.until.trigger)&&portable(r.trigger)&&portable(r.until.trigger);
}
function validTrigger(t:Rule["trigger"]){
  if(typeof t!=="object")return false;
  if("hostileOnly" in t&&(t.hostileOnly!==true||t.kind!=="debuff"||t.subject?.kind!=="raid"))return false;
  switch(t.kind){
    case "always":case "clips":return true;
    case "fixed":return finite(t.start)&&finite(t.end)&&t.start>=0&&t.end>t.start;
    case "health":return id(t.entry)&&finite(t.from)&&finite(t.to)&&t.from<=100&&t.to>=0&&t.from>t.to;
    case "add":return id(t.entry);
    case "marker":return id(t.icon)&&t.icon<=8;
    case "channel":case "interrupt":case "dispel":case "cast":case "buff":case "debuff":case "release":case "death":{
      const s=t.subject;
      if(!s||!(s.kind==="raid"||s.kind==="boss"&&id(s.entry)||s.kind==="player"&&text(s.name)))return false;
      if(t.kind==="death")return true;
      if(t.untilDispel!==undefined&&(t.untilDispel!==true||t.kind!=="buff"&&t.kind!=="debuff"))return false;
      return id(t.spell)&&(t.stacks===undefined||id(t.stacks))&&(!["release","interrupt","dispel"].includes(t.kind)||id(t.duration));
    }
    default:return false;
  }
}
function validAssignment(a:Assignment){
  const s=a?.who;
  return !!s&&(s.kind==="raid"||s.kind==="affected"||
    (s.kind==="player"||s.kind==="slot")&&text(s.name)&&!!s.name.trim())&&
    (a.tolerance===undefined||!!a.check&&finite(a.tolerance)&&a.tolerance>0&&a.tolerance<=1000)&&
    (a.check===undefined||a.check==="start"||a.check==="end"||a.check==="release");
}
export function validShape(m:Mark){
  const s=m.shape;
  if(s===undefined)return true;
  if(!s||m.marker||m.stamp&&(!m.spell||s.kind!=="cone")||m.to||m.token||m.radius||m.assignment?.check||
    !Array.isArray(s.points)||s.points.length<1||s.points.length>255||!s.points.every(point))return false;
  if(s.primitive!==undefined&&(s.kind!=="area"||s.points.length!==3||!["ellipse","diamond"].includes(s.primitive)))return false;
  if(s.kind==="cone")return s.points.length===1&&finite(s.angle)&&s.angle>=5&&s.angle<=355&&
    (s.points[0][0]!==m.point[0]||s.points[0][1]!==m.point[1]);
  if(s.angle!==undefined)return false;
  return s.kind==="area"?simpleArea([m.point,...s.points]):s.kind==="route"||s.kind==="freehand";
}
function validAnchor(a:Anchor){
  if(!a||typeof a!=="object")return false;
  if(a.kind==="density")return Object.keys(a).length===1;
  const allowed=a.kind==="boss"?["kind","entry","tip"]:a.kind==="player"?["kind","name"]:["kind","range","timer","dispelFirstWith"];
  return Object.keys(a).every(k=>allowed.includes(k))&&
    (a.kind==="affected"&&(a.range===undefined||a.range===true)&&(a.timer===undefined||a.timer===true||a.timer==="duration")&&(a.dispelFirstWith===undefined||id(a.dispelFirstWith))||a.kind==="boss"&&id(a.entry)&&(a.tip===undefined||a.tip===true)||a.kind==="player"&&text(a.name)&&!!a.name.trim());
}
export function validMark(m:Mark){
  return m&&text(m.note)&&point(m.point)&&(m.to===undefined||point(m.to))&&finite(m.start)&&m.start>=0&&finite(m.end)&&(m.end>m.start||m.end===0&&m.start===0)
    &&(m.radius===undefined||finite(m.radius)&&m.radius>=0&&m.radius<=1000)
    &&(m.spell===undefined||id(m.spell))
    &&(m.bands===undefined||!!m.spell&&Array.isArray(m.bands)&&m.bands.length<=32&&m.bands.every(v=>finite(v)&&v>0&&v<1))
    &&(m.motion===undefined||animations.includes(m.motion))&&(m.group===undefined||text(m.group))
    &&(m.groundSpell===undefined||id(m.groundSpell))&&(m.creature===undefined||id(m.creature))&&(m.facing===undefined||finite(m.facing))
    &&(m.marker===undefined||id(m.marker)&&m.marker<=8)&&(m.stamp===undefined||id(m.stamp))
    &&(m.token===undefined||text(m.token))&&(m.estimated===undefined||typeof m.estimated==="boolean")
    &&(m.assignment===undefined||validAssignment(m.assignment))
    &&(m.privateNotes===undefined||validNotes(m.privateNotes))
    &&(m.replay===undefined||typeof m.replay==="string"&&Object.hasOwn(recordingLabels,m.replay))
    &&(m.anchor?.kind!=="density"||!!m.radius&&!m.to&&!m.shape&&!m.replay&&!m.stamp&&!m.marker&&!m.creature&&!m.groundSpell)
    &&(m.anchor===undefined||m.token===undefined&&validAnchor(m.anchor))
    &&(m.color===undefined||typeof m.color==="string"&&/^#[a-f0-9]{6}$/i.test(m.color))
    &&(m.stroke===undefined||finite(m.stroke)&&m.stroke>=1&&m.stroke<=8)
    &&(m.fill===undefined||["clear","solid","hatch","cross"].includes(m.fill))
    &&(m.roughness===undefined||m.roughness===0||m.roughness===1||m.roughness===2)
    &&(m.dash===undefined||["solid","dashed","dotted"].includes(m.dash))
    &&(m.curved===undefined||typeof m.curved==="boolean")&&(m.head===undefined||typeof m.head==="boolean")
    &&(m.ink===undefined||["mint","coral","gold","violet"].includes(m.ink))&&validShape(m);
}
export function validateLayers(layers:Layer[]){
  if(!Array.isArray(layers)||!layers.length||layers.length>256||!layers.every((l:Layer)=>
    l&&text(l.name)&&typeof l.visible==="boolean"&&(l.locked===undefined||typeof l.locked==="boolean")&&(l.followAffected===undefined||l.followAffected===true)&&validRule(l.rule)&&Array.isArray(l.marks)&&l.marks.length<=2000&&l.marks.every(validMark)))
    throw Error("Invalid layer, timing rule or drawing");
}
export function readStrategy(raw:string,map:number,encounter:number){
  const doc:Strategy=JSON.parse(raw);
  if(doc?.version!==3||!text(doc.name)||!id(doc.map)||!id(doc.encounter))throw Error("Invalid Forever plan");
  if(doc.map!==map||doc.encounter!==encounter)throw Error("This plan belongs to another encounter or map");
  validateLayers(doc.layers);
  checkPhases({layers:doc.layers,phases:doc.phases===undefined?[]:doc.phases},validRule);
  if(doc.steps!==undefined&&!validSteps(doc.steps,doc.layers.length))throw Error("Invalid teaching step, layer link or camera");
  return doc;
}
export function priorLayers(raw:string){
  const data=JSON.parse(raw);
  if(!Array.isArray(data)||!data.length||!data.every(l=>l&&text(l.name)&&typeof l.visible==="boolean"&&Array.isArray(l.marks)&&l.marks.every(validMark)))
    throw Error("Invalid local draft");
  return data.map((l):Layer=>({...l,rule:{title:"Fixed clips",trigger:{kind:"clips"}}}));
}
