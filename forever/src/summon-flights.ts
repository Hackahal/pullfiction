import type { readPull } from "./log.ts";
import type { Visual } from "./spell-visuals.ts";

type Row=Record<string,any>;
type Event=Row & {type:string;timestamp:number};
type Pull=ReturnType<typeof readPull>;
type Unit=Pull["units"][number];
const ability=(e:Event)=>e.abilityGameID ?? e.ability?.guid;
const id=(n:unknown):n is number=>typeof n==="number" && Number.isSafeInteger(n) && n>0;
const single=(rows:unknown):Row|undefined=>Array.isArray(rows) && rows.length===1 ? rows[0] : undefined;
const source=(e:Event)=>e.sourceID+":"+(e.sourceInstance??1);
const target=(e:Event)=>e.targetID+":"+(e.targetInstance??1);
const missed=(e:Event)=>[0,7,8,10,13,14].includes(Number(e.hitType));
const positioned=(p?:Row)=>p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.x!==0 || p.y!==0);

// SpellEffect 32 launches a trigger at a destination. Its child must do
// exactly one thing there (28, summon). The type-2 visual supplies its own
// CreatureDisplayInfo. Neither the summoned unit's scale nor its skin is
// the missile's, even when both use the same M2.
function recipe(spell:number,spells:Row,targets:Row,creatures:Row) {
  const parent=single(targets[spell]);
  if (parent?.effect!==32 || parent.a!==72 || parent.b!==138 || parent.chain!==0 || !id(parent.trigger)) return;
  const child=single(targets[parent.trigger]);
  if (child?.effect!==28 || child.a!==87 || child.b!==0 || child.chain!==0 || child.trigger!==0) return;
  const info=spells.spells?.[spell], ref=single(info?.visuals);
  if (ref?.difficulty!==0 || !Array.isArray(ref.conditions) || ref.conditions.some(Boolean) ||
      !Number.isFinite(info.speed) || info.speed<=0 || info.channel) return;
  const visual=spells.visuals?.[ref.id], shot=single(visual?.missiles);
  if (!visual?.hasMissile || !shot || !id(shot.id) || shot.positioner!==0 || shot.motion!==13 ||
      shot.attachment!==-1 || shot.destination!==34 || shot.authored?.Flags!==0x40004) return;
  const fx=spells.effects?.[shot.effect];
  if (fx?.type!==2 || fx.fileDataID!==0 || fx.scale!==1 || fx.alpha!==1 || !id(fx.authored?.GenericID)) return;
  const display=creatures.displays?.[fx.authored.GenericID], model=creatures.models?.[display?.modelID];
  if (!display || !id(model?.fileDataID) || model.scale!==1 || display.scale!==1 || display.alpha!==255 ||
      display.extraDisplayID!==0 || display.particleColorID!==0 || !Array.isArray(display.textures) ||
      !id(display.textures[0]) || display.textures.slice(1).some(Boolean)) return;
  return {child:parent.trigger,kit:shot.id,fileDataID:model.fileDataID,textures:display.textures,
    speed:info.speed,motion:shot.motion,attachment:shot.destination};
}

// readPull preserves conflicting samples. Ignore facing changes at the
// same position but never pick one side of a jump or use a later pose.
function observed(unit:Unit,t:number) {
  const samples=unit.track.samples.filter(s=>s.t===t);
  const first=samples[0];
  if (first && samples.every(s=>s.x===first.x && s.y===first.y)) return first;
}

export function summonFlights(pull:Pull,events:Event[],spells:Row,targets:Row,catalog:unknown,
    height?:(x:number,y:number)=>number|undefined) {
  const flights=new Map<Row,Visual>();
  const creatures=catalog as Row|undefined;
  if (!height || !creatures || spells.source?.buildKey!=="c92e92629e8cc3b3e5c28db0b6429cc4" ||
      creatures.source?.buildKey!==spells.source.buildKey) return flights;
  const births=events.filter(e=>e.type==="summon");
  if (!births.length) return flights;
  const units=new Map(pull.units.map(u=>[u.id+":"+u.instance,u]));
  const casts=new Map<number,Event[]>();
  for (const e of events) if (e.type==="cast" && id(ability(e))) {
    const spell=ability(e);
    if (!casts.has(spell)) casts.set(spell,[]);
    casts.get(spell)!.push(e);
  }
  for (const [spell,rows] of casts) {
    const shot=recipe(spell,spells,targets,creatures);
    if (!shot) continue;
    // A competing trigger from the same actor makes ownership ambiguous.
    const competing=new Set((casts.get(shot.child)??[]).map(source));
    for (const [other,list] of casts) {
      const selectors=targets[other];
      if (other!==spell && Array.isArray(selectors) && selectors.some(r=>r?.trigger===shot.child))
        for (const e of list) competing.add(source(e));
    }
    const unambiguous=(e:Event)=>id(e.sourceInstance) ||
      !pull.units.some(u=>u.id===e.sourceID && u.instance!==1);
    const launches=rows.filter(e=>!competing.has(source(e)) && !missed(e) && unambiguous(e) &&
      (e.targetID==null || e.targetID===-1) && e.resourceActor===1 && positioned(e));
    const groups=new Map<Event,{casts:Event[];results:Visual[]}>();
    for (const birth of births) {
      if (ability(birth)!==shot.child || missed(birth) || !id(birth.targetInstance)) continue;
      const from=units.get(source(birth)), to=units.get(target(birth)), end=birth.timestamp-pull.startTime;
      if (!from || !to || from===to || to.type!=="NPC" || to.track.samples[0]?.t!==end ||
          !unambiguous(birth) ||
          births.some(e=>e!==birth && target(e)===target(birth))) continue;
      // Only a real, explicitly instanced resource row can certify birth.
      // The track alone can also contain synthetic or unnumbered samples.
      if (!events.some(e=>e.timestamp===birth.timestamp && !missed(e) && (
          e.sourceID===to.id && e.sourceInstance===to.instance && positioned(e.resourceActor===1?e:e.sourceResources) ||
          e.targetID===to.id && e.targetInstance===to.instance && positioned(e.resourceActor===2?e:e.targetResources)))) continue;
      const point=observed(to,end);
      if (!point || to.deaths?.some(d=>d.start<=end)) continue;
      const z=height(point.x,point.y);
      if (z===undefined) continue;
      const matches=launches.filter(e=>{
        if (source(e)!==source(birth) || e.timestamp>=birth.timestamp) return false;
        const start=e.timestamp-pull.startTime, p=observed(from,start);
        if (!p || from.deaths?.some(d=>d.start<=end && start<d.end)) return false;
        const h=height(p.x,p.y);
        if (h===undefined) return false;
        const ms=1000*Math.hypot(point.x-p.x,point.y-p.y,z-h)/shot.speed;
        // Allow one combat-log batch of jitter. Keep both logged clocks.
        return ms>0 && Math.abs(ms-(end-start))<=50;
      });
      // Simultaneous copies of the same cast at the same origin are
      // interchangeable at log precision. Consume each at most once.
      const first=matches[0];
      if (!first || matches.some(e=>e.timestamp-first.timestamp>1 || e.x!==first.x || e.y!==first.y)) continue;
      // A timing tolerance boundary must not split an otherwise
      // interchangeable volley and make assignment depend on result order.
      if (launches.some(e=>source(e)===source(first) && Math.abs(e.timestamp-first.timestamp)<=1 &&
          e.x===first.x && e.y===first.y && !matches.includes(e))) continue;
      const group=groups.get(first) ?? {casts:matches,results:[]};
      groups.set(first,group);
      const start=first.timestamp-pull.startTime, {x,y}=observed(from,start)!;
      group.results.push({id:from.id,instance:from.instance,spell,start,end,kit:shot.kit,
        fileDataID:shot.fileDataID,creatureTextures:shot.textures,scale:1,loop:true,attachment:-1,
        missile:{origin:{x,y},speed:shot.speed,motion:shot.motion,attachment:shot.attachment,
          point:{x:point.x,y:point.y,at:end,method:"Observed summon",estimated:false}}});
    }
    for (const {casts,results} of groups.values()) {
      if (results.length>casts.length) continue;
      results.forEach((v,i)=>{
        v.start=casts[i].timestamp-pull.startTime;
        flights.set(casts[i],v);
      });
    }
  }
  return flights;
}
