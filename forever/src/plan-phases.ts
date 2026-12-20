import type {Layer} from "./plan-document.ts";
import type {Rule} from "./plan-timing.ts";

// Keep the resolved rule on each linked layer so all existing consumers
// (including older v3 viewers) can read the same mechanics. Never store
// pull-local matches. Only offsets belong to individual layers.
export type Phase={name:string;rule:Rule};
export type PhaseBook={layers:Layer[];phases:Phase[]};
export type PhaseEdit={name:string;previous?:string};

export function portablePhase(r:Rule){
  return !["always","clips","fixed"].includes(r.trigger.kind);
}
function shared({phase,lead,tail,...rule}:Rule){return structuredClone(rule);}
export function linkPhase(phase:Phase,local?:Rule):Rule{
  const result={...shared(phase.rule),phase:phase.name} as Rule;
  if(local?.lead!==undefined)result.lead=local.lead;
  if(local?.tail!==undefined)result.tail=local.tail;
  return result;
}
const key=(name:string)=>name.toLowerCase();
export function phaseProblem(book:PhaseBook,change:PhaseEdit){
  const {name,previous}=change;
  if(!name.trim()||name.trim()!==name||name.length>60)return "Use a phase name of 1–60 characters";
  if(book.phases.some(p=>p.name!==previous&&key(p.name)===key(name)))return "That phase name is taken";
  if(previous===undefined){
    if(book.phases.length>=128)return "This plan already has 128 phases";
  }else{
    if(!book.phases.some(p=>p.name===previous))return "Phase no longer available";
    const locked=book.layers.find(l=>l.rule.phase===previous&&l.locked);
    if(locked)return "Unlock "+locked.name+" to edit this shared phase";
  }
}

// JSON field order is insignificant. Compare a validated layer's copy to
// its definition before accepting an imported strategy or a saved draft.
function same(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object")return false;
  const keys=Object.keys(a) as (keyof object)[];
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
export function sameRule(a:Rule,b:Rule){return same(a,b);}
export function checkPhases(book:PhaseBook,valid:(rule:Rule)=>boolean){
  if(!Array.isArray(book.phases)||book.phases.length>128)throw Error("Invalid phase list");
  const names=new Set<string>(),byName=new Map<string,Rule>();
  for(const p of book.phases){
    if(!p||typeof p.name!=="string"||!p.name||p.name.trim()!==p.name||p.name.length>60||names.has(key(p.name))||
      !valid(p.rule)||!portablePhase(p.rule)||p.rule.phase!==undefined||p.rule.lead!==undefined||p.rule.tail!==undefined)
      throw Error("Invalid or duplicate phase");
    names.add(key(p.name));byName.set(p.name,p.rule);
  }
  for(const {rule} of book.layers)if(rule.phase!==undefined){
    const definition=byName.get(rule.phase);
    if(!definition||!sameRule(definition,shared(rule)))throw Error("Missing or inconsistent phase link");
  }
}

export function commitPhase(book:PhaseBook,edit:PhaseEdit,rule:Rule):Rule{
  const reason=phaseProblem(book,edit);
  if(reason||!portablePhase(rule))throw Error(reason??"Choose a mechanic for this phase");
  const phase={name:edit.name,rule:shared(rule)};
  if(edit.previous===undefined)book.phases.push(phase);
  else{
    book.phases[book.phases.findIndex(p=>p.name===edit.previous)]=phase;
    for(const layer of book.layers)if(layer.rule.phase===edit.previous)layer.rule=linkPhase(phase,layer.rule);
  }
  return linkPhase(phase,rule);
}

export function discardUnused(book:PhaseBook,name:string){
  const i=book.phases.findIndex(p=>p.name===name);
  if(i<0||book.layers.some(l=>l.rule.phase===name))return false;
  book.phases.splice(i,1);
  return true;
}
