import type { readPull } from "../src/log.ts";

type Event=Record<string,unknown>;
type Count={type:string; count:number; role:string; at:number; spell?:number};
const row=(v:unknown):v is Event=>!!v && typeof v==="object" && !Array.isArray(v);
const integer=(v:unknown):v is number=>typeof v==="number" && Number.isSafeInteger(v);
const positive=(v:unknown):v is number=>integer(v) && v>0 && v<=0xffffffff;
const roles:Record<string,string>={
  encounterstart:"encounter opening", encounterend:"encounter outcome", zonechange:"map boundary",
  worldmarkerplaced:"map marker placement", worldmarkerremoved:"map marker removal",
  combatantinfo:"combatant snapshot", begincast:"cast windup", cast:"cast release",
  damage:"direct damage result", heal:"direct healing result", absorbed:"absorption attribution",
  applybuff:"buff application", applydebuff:"debuff application",
  refreshbuff:"buff refresh", refreshdebuff:"debuff refresh",
  removebuff:"buff removal", removedebuff:"debuff removal",
  applybuffstack:"buff stack gain", applydebuffstack:"debuff stack gain",
  removebuffstack:"buff stack loss", removedebuffstack:"debuff stack loss",
  dispel:"dispel attribution", aurabroken:"aura break", interrupt:"cast interruption",
  death:"unit death", instakill:"instant kill", resurrect:"resurrection",
  summon:"summoned unit birth", create:"object creation", despawn:"unit despawn",
  resourcechange:"resource change", drain:"resource drain", extraattacks:"extra attacks granted",
};
const metadata=new Set(["encounterstart","encounterend","zonechange","worldmarkerplaced","worldmarkerremoved"]);
const noSpell=new Set([...metadata,"combatantinfo","death","despawn"]);

function classify(e:Event,type:string,spell:unknown) {
  if (!Object.hasOwn(roles,type)) return "unhandled event type";
  if (!positive(spell) && !(noSpell.has(type) && (spell==null || spell===0)))
    return "unhandled invalid spell ID";
  const extra=e.extraAbilityGameID ?? (row(e.extraAbility)?e.extraAbility.guid:undefined);
  if (extra!=null && !positive(extra) && !(type==="aurabroken" && extra===0))
    return "unhandled invalid secondary spell ID";
  if (e.fake || e.isFake) return "synthetic record excluded from combat";
  if (e.isFeign) return "feigned death excluded from life boundaries";
  if (metadata.has(type)) return roles[type];
  if (type==="combatantinfo") return positive(e.sourceID) ? roles[type] : "unhandled invalid combatant ID";
  if (type!=="death" && type!=="despawn" && !positive(e.sourceID) && e.sourceID!==-1)
    return "unhandled invalid source ID";
  const optional=type==="cast" || type==="begincast" || type==="create";
  if (!positive(e.targetID) && !(optional && (e.targetID==null || e.targetID===-1)))
    return "unhandled invalid target ID";
  if (e.sourceInstance!=null && !positive(e.sourceInstance) || e.targetInstance!=null && !positive(e.targetInstance))
    return "unhandled invalid actor instance";
  // WCL uses -1 for no named actor and spell 0 for death rows. These
  // sentinels do not prove a launch, a destination or a killing ability.
  if (type==="death" || type==="despawn") return roles[type];
  let role=roles[type];
  if (type==="damage" && e.tick) role="periodic damage result";
  else if (type==="heal" && e.tick) role="periodic healing result";
  else if (type==="damage" && spell===1) role="melee result";
  else if (type==="cast" && spell===1) role="melee swing";
  else if (type==="aurabroken" && !positive(extra)) role="aura break without named breaker";
  if (e.sourceID===-1) role+=" without named source";
  if (optional && !positive(e.targetID)) role+=" without unit target";
  return role;
}

/** One entry per assigned record, including malformed ones. The first
 * example in each type/role pair is pull-relative. No draw is implied. */
export function eventLedger(raw:unknown,pull:ReturnType<typeof readPull>) {
  if (!row(raw) || !Array.isArray(raw.events)) throw Error("Missing event ledger input");
  const groups=new Map<string,Count>();
  let unhandled=0;
  for (const value of raw.events) {
    const e=row(value)?value:{};
    const type=typeof e.type==="string" && e.type.trim() ? e.type : "(missing)";
    const spell=e.abilityGameID ?? (row(e.ability)?e.ability.guid:undefined);
    const at=integer(e.timestamp) ? e.timestamp-pull.startTime : -1;
    const role=!row(value) ? "unhandled malformed record" :
      !integer(e.timestamp) ? "unhandled invalid timestamp" :
      e.fight!=null && e.fight!==pull.id || at<0 || at>pull.duration ? "unhandled outside fight" :
      classify(e,type,spell);
    if (role.startsWith("unhandled ")) unhandled++;
    const key=type+"\0"+role, prior=groups.get(key);
    if (!prior || at<prior.at) groups.set(key,{type,role,at,count:(prior?.count ?? 0)+1,
      ...(integer(spell) && {spell})});
    else prior.count++;
  }
  const total=raw.events.length;
  return {total,classified:total-unhandled,unhandled,rows:[...groups.values()]};
}
