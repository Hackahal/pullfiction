import type { readPull } from "./log.ts";
import type { Plan, Rule, Visual } from "./spell-visuals.ts";

type Row=Record<string,unknown>;
type Resolve=(spell:number)=>Plan;
type Length=(file:number,clip?:number)=>number;
type State={spell:number;rule:Rule};

function singleState(plan:Plan,attachment:number) {
  const rules=plan.stages.get("Aura Start");
  if (plan.info.durationMs!==-1 || plan.stages.size!==1 || rules?.length!==1) return;
  const [r]=rules;
  if (r.model?.attachment===attachment && r.model.loop && !r.model.positioned && !r.model.clock &&
      !r.model.offset && !r.model.rotation && !r.multiples &&
      r.event.target==="Target" && r.event.end==="Aura End" && r.event.delay===0 && r.attachMs===0) return r;
}

// An unlogged carrier can have a second self aura for its physical model.
// A shared name is insufficient. Require matching spell art, complementary
// self effects, a single root attachment and the object's Spawn/Stand clips.
function companion(base:Plan,spells:Row,targets:Row,resolve:Resolve,length:Length):State|undefined {
  const {name,iconFile}=base.info;
  if (!name || !iconFile) return;
  let found:State|undefined;
  for (const key of Object.keys(targets)) {
    const info=spells[key] as Row|undefined;
    if (info?.name!==name || info.iconFile!==iconFile) continue;
    const effects=targets[key];
    if (!Array.isArray(effects) || effects.length!==1) continue;
    const [self]=effects;
    if (self?.effect!==6 || self.a!==1 || self.b!==0 || self.trigger!==0) continue;
    const spell=Number(key), rule=singleState(resolve(spell),19);
    if (!rule?.model || rule.explicitAnimation) continue;
    const file=rule.model.fileDataID;
    if (!length(file,145) || !length(file,0) || length(file,158)) continue;
    if (found) return;
    found={spell,rule:{...rule,birth:145,hold:0,decay:undefined}};
  }
  return found;
}

export function landingStates(pull:ReturnType<typeof readPull>,visuals:Visual[],spells:Row,targets:Row,
  resolve:Resolve,length:Length,emit:(v:Visual,r:Rule)=>void) {
  // The log exposes Stillwind's splash, but neither a summon nor a self
  // aura application. Do not equate other splash spells with trap summons.
  const hits=visuals.filter(v=>v.spell===1288847 && v.ground?.stage==="Travel End" &&
    v.ground.point && pull.units.some(u=>u.entry===250074 && u.id===v.id && u.instance===v.instance));
  if (!hits.length) return;
  const base=resolve(1288851), field=singleState(base,-1);
  const duration=resolve(1288852).info.durationMs;
  if (!field || typeof duration!=="number" || !Number.isSafeInteger(duration) || duration<=0) return;
  const trigger=targets[1288851];
  const self=Array.isArray(trigger) && trigger.length===1 && trigger[0];
  const object=self?.effect===6 && self.a===1 && self.b===0 && self.trigger>0 && self.periodMs>0
    ? companion(base,spells,targets,resolve,length) : undefined;
  // Several impact parts may describe the same splash. Only the landing
  // (not the part or the number of victims) identifies a planted pair.
  const seen=new Set<string>();
  for (const hit of hits) {
    const ground=hit.ground!, at=ground.point!.at, end=Math.min(at+duration,pull.duration);
    const point={...ground.point!,until:end,method:"Freezing Arrow landing",estimated:true};
    const key=[hit.id,hit.instance,at,point.x,point.y].join(":");
    if (seen.has(key)) continue;
    seen.add(key);
    function plant({spell,rule}:State,start:number) {
      if (!rule.model || start>=end) return;
      emit({...rule.model,id:hit.id,instance:hit.instance,spell,start,end,animation:rule.birth,
        attachment:-1,plantedAt:at,ground:{...ground,part:rule.part!,point}},rule);
    }
    if (object) plant(object,at);
    // Client description 1288850 specifies three seconds to arm. Both
    // phases expire against the landing clock of the 60 s area trigger.
    plant({spell:1288851,rule:field},at+3000);
  }
}
