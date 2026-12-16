// node tools/check-flight-predictions.ts --pack DIR --log REPORT.json --motion motion-targets.json [--fight ID] [--output FILE]
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { rangedVisuals } from "../src/cues.ts";
import { readPull } from "../src/log.ts";
import { projectiles } from "../src/projectile-events.ts";
import { indexRaid } from "../src/raid.ts";
import { openPack } from "./pack.ts";

type Actor={id:number;instance:number};
type Row=Record<string,any>;
type Point={cast:boolean; at:number; target?:Actor; missed:boolean};
type Sample={spell:number; observed:number; isolated:boolean; error?:number};
const id=(n:unknown):n is number=>typeof n==="number" && Number.isSafeInteger(n) && n>0;
const direct=new Set([6,21,25,35,57]); // explicit enemy, ally, unit, party or raid recipient
const miss=new Set([0,7,8,10,13,14]);
const round=(n:number)=>Math.round(n*100)/100;

function metrics(samples:Sample[]) {
  const errors=samples.flatMap(s=>s.error===undefined ? [] : [s.error]);
  const absolute=errors.map(Math.abs).sort((a,b)=>a-b);
  const n=errors.length;
  const mean=(values:number[])=>values.length ? round(values.reduce((a,b)=>a+b,0)/values.length) : null;
  const percentile=(fraction:number)=>absolute[Math.ceil(fraction*n)-1] ?? null;
  const within=(ms:number)=>absolute.filter(d=>d<=ms).length;
  return {paired:samples.length,predicted:n,missing:samples.length-n,
    coveragePct:samples.length ? round(100*n/samples.length) : null,
    biasMs:mean(errors),maeMs:mean(absolute),p50Ms:percentile(.5),p90Ms:percentile(.9),
    p95Ms:percentile(.95),maxMs:percentile(1),
    within50ms:within(50),within100ms:within(100),within250ms:within(250)};
}

export function flightPredictions(report:unknown,spells:Row,items:unknown,motion:Row,fight?:number) {
  if (spells.source?.product!=="wowf" || motion.product!=="wowf" || !motion.targets ||
      !spells.source.buildKey || spells.source.buildKey!==motion.buildKey)
    throw Error("Expected matching Forever spells and motion targets");
  const raid=indexRaid(report), chapters=raid.chapters.filter(c=>fight===undefined || c.id===fight);
  if (!chapters.length) throw Error("Fight not found");
  const samples:Sample[]=[], bySpell=new Map<number,Sample[]>(), byFight:Record<number,ReturnType<typeof metrics>>={};
  const rejected:Record<string,number>={};
  function reject(reason:string) { rejected[reason]=(rejected[reason] ?? 0)+1; }
  for (const chapter of chapters) {
    const raw=raid.source(chapter.id), pull=readPull(raw,chapter.id);
    const weapons=rangedVisuals(raw,pull,spells,items);
    const actors=new Map(pull.units.map(u=>[u.id+":"+u.instance,u]));
    const actor=(key:unknown,n:unknown)=>id(key) ?
      actors.get(key+":"+(!pull.players.has(key) && id(n) ? n : 1)) : undefined;
    const groups=new Map<string,{spell:number;speed:number;source:Actor;points:Point[]}>();
    for (const e of raw.events) {
      if (e.fake || e.isFake || e.tick || !(e.type==="cast" || e.type==="damage" || e.type==="heal") ||
          typeof e.timestamp!=="number" || !Number.isSafeInteger(e.timestamp)) continue;
      const at=e.timestamp-pull.startTime;
      if (at<0 || at>pull.duration) continue;
      const spell=e.abilityGameID ?? (e.ability as Row)?.guid;
      if (!id(spell) || spell===1 || spell===6603) continue;
      const info=spells.spells[spell];
      if (!Number.isFinite(info?.speed) || !(info.speed>0)) continue;
      const source=actor(e.sourceID,e.sourceInstance);
      if (!source) continue;
      const key=[source.id,source.instance,spell].join(":");
      let group=groups.get(key);
      if (!group) {
        const refs=info.visuals.filter((v:Row)=>v.difficulty===0 && !v.conditions.some(Boolean));
        if (refs.length>1 || !refs.length && info.visuals.length) continue;
        const weapon=weapons.get(source.id);
        const own=spells.visuals[refs[0]?.id];
        const fallback=info.attributes?.[0]&2 && weapon && spells.visuals[weapon];
        if (!own?.hasMissile && !fallback?.hasMissile) continue;
        const primary=motion.targets[spell]?.find((r:Row)=>r.index===0);
        if (!primary || !direct.has(primary.a) || primary.b!==0 || primary.chain>1) {
          if (e.type==="cast") reject("area, chain or unverified target");
          continue;
        }
        groups.set(key,group={source,spell,speed:info.speed,points:[]});
      }
      group.points.push({cast:e.type==="cast",at,target:actor(e.targetID,e.targetInstance),
        missed:e.type==="damage" && miss.has(Number(e.hitType))});
    }

    // Select labels with no distance or prediction threshold. Ties, duplicate
    // hits and busy sequences C C H H are deliberately not resolved by FIFO.
    const trial=projectiles(pull,motion.targets), selected:Sample[]=[];
    for (const {source,spell,speed,points} of groups.values()) {
      points.sort((a,b)=>a.at-b.at);
      // A stream C C H C H H contains an adjacent C H in its middle,
      // but at least two shots are still outstanding there. Exclude the
      // entire busy period. This queue counts outstanding shots only,
      // never assigns a specific arrival label to overlapping launches.
      const outstanding:number[]=[];
      for (let i=0;i<points.length;i++) {
        const cast=points[i];
        while (outstanding.length && cast.at-outstanding[0]>30000) outstanding.shift();
        if (!cast.cast) { outstanding.shift(); continue; }
        outstanding.push(cast.at);
        const prev=points[i-1],hit=points[i+1],after=points[i+2];
        if (!cast.target || cast.target===source) {reject("no distinct target"); continue;}
        if (outstanding.length>1 || hit?.cast) {reject("overlapping or unmatched releases"); continue;}
        if (!hit) {reject("missing result"); continue;}
        if (prev?.at===cast.at || hit.at===cast.at || hit.at===after?.at || after && !after.cast) {
          reject("ambiguous times or multiple results"); continue;
        }
        if (hit.target!==cast.target || hit.missed) {reject("different target or miss"); continue;}
        if (hit.at-cast.at>30000) {reject("outside 30 second pairing horizon"); continue;}
        const isolated=cast.at-(prev?.at ?? 0)>=3000 && (after?.at ?? pull.duration)-hit.at>=3000;
        const sample:Sample={spell,observed:hit.at-cast.at,isolated};
        selected.push(sample);
        // Hold back the result. Only the release and the unmodified position
        // tracks reach production timing code. Never send a result or aura.
        trial.add({kind:"cast",source,target:cast.target,spell,speed,t:cast.at,emit:flight=>{
          if (flight.estimated!=="arrival" || flight.start!==cast.at || sample.error!==undefined)
            throw Error("Expected at most one cast-only estimate");
          sample.error=flight.end-flight.start-sample.observed;
        }});
      }
    }
    trial.resolve(()=>{});
    byFight[pull.id]=metrics(selected);
    for (const sample of selected) {
      samples.push(sample);
      const list=bySpell.get(sample.spell) ?? [];
      list.push(sample);
      bySpell.set(sample.spell,list);
    }
  }
  return {buildKey:motion.buildKey,fights:chapters.length,summary:metrics(samples),
    isolated:metrics(samples.filter(s=>s.isolated)),rejected,
    bySpell:Object.fromEntries([...bySpell].map(([spell,pairs])=>
      [spell,{name:spells.spells[spell].name,...metrics(pairs)}])),byFight,
    limits:[
      "Explicit single-target, positive-speed missile casts with one later direct damage or heal within 30 s. No ticks, misses, area, chain, tied timestamps or overlapping releases.",
      "The isolated subset also requires three seconds of quiet on both sides within the same fight for the same caster and spell. Combat logs do not supply projectile IDs.",
      "Only cast events reach the predictor. Actor tracks retain all positions, including any from result rows. This tests offline timing with known tracks, not live forecasting.",
      "Labels are log result timestamps, subject to server batching. They do not measure screen impact, projectile path, orientation, terrain or visual fidelity.",
      "Bias is predicted minus recorded in milliseconds. Errors and nearest-rank percentiles use returned estimates only. Within-threshold fields are counts. Missing estimates remain in the coverage denominator.",
    ]};
}

if (import.meta.main) {
  const {values}=parseArgs({options:{
    pack:{type:"string"},log:{type:"string"},motion:{type:"string"},fight:{type:"string"},output:{type:"string"},
  }});
  if (!values.pack || !values.log || !values.motion)
    throw Error("Supply --pack DIR --log REPORT.json --motion motion-targets.json [--fight ID] [--output FILE]");
  const pack=openPack(values.pack);
  const catalog=(key:string)=>JSON.parse(pack.read("catalog:"+key).toString("utf8"));
  const json=(path:string)=>JSON.parse(readFileSync(path,"utf8").replace(/^\uFEFF/,""));
  const spells=catalog("spells");
  if (spells.source.buildKey!==pack.build.buildKey) throw Error("Wrong spell catalog");
  const report=flightPredictions(json(values.log),spells,catalog("items"),json(values.motion),
    values.fight===undefined ? undefined : Number(values.fight));
  if (values.output) writeFileSync(values.output,JSON.stringify(report,null,2)+"\n");
  console.log(values.output ? JSON.stringify(report.summary) : JSON.stringify(report,null,2));
}
