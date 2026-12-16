import { indexRaid } from "../src/raid.ts";

type Row = Record<string, unknown>;
const row = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
type Clock = {
  fight:number; id:number; stamp:number; at:number; expectedHP?:number; hp?:number;
  cast?:string; castSpell?:number; castAt?:number; template?:number; failures:string[];
};

// Dyse's uncut Vexillum recording x1_Rr0X6v10. These are the hand-read
// checkpoints in the original raid benchmark. One global offset:
// video 04:32 = report 24,962 ms. Never retime an individual checkpoint.
const observations: [number,number,number,number|null,string?,number?][] = [
  [1,37,323,73,"Heaven's Wrath"], [1,37,343,61], [5,78,797,null,"Mycosis"],
  [10,110,1248,95], [15,138,2433,80,"Charged Shot"], [19,147,2935,64],
  [24,153,3466,19], [33,173,4868,25,"Soul Tether"], [41,206,6369,59],
  [48,201,7470,99], [52,246,7942,63,"Freezing Arrow"], [62,26,11276,72],
  [66,307,13093,57,"Breath of Decay"], [72,335,15687,89,undefined,256411],
  [72,335,15730,null,undefined,256412], [72,335,15801,55,undefined,256409],
  [72,335,15820,49,undefined,256409], [72,335,15885,null,undefined,256466],
];
// SpellEffect Transform template joins from Forever 1.60.1.71346. The
// recorded aura establishes phase timing, the GPU audit checks its model.
const forms = new Map([[1268815,256411],[1268826,256412],[1268774,256409],[1269150,256466]]);

export function referenceClocks(raw: unknown): Clock[] {
  if (!row(raw) || !row(raw.report) || raw.report.code !== "GxCpwQB94D8jnatZ" ||
      !row(raw.fight) || !number(raw.fight.startTime) || !Array.isArray(raw.events)) return [];
  const raid = indexRaid(raw), origin = raw.fight.startTime;
  const actors = new Set((Array.isArray(raw.actors) ? raw.actors : []).filter(a=>row(a) && a.type==="NPC").map(a=>a.id));
  const names = new Map<number,string>();
  for (const a of Array.isArray(raw.abilities) ? raw.abilities : [])
    if (row(a) && number(a.gameID) && typeof a.name==="string") names.set(a.gameID,a.name);
  const clocks: Clock[] = [];
  for (const [fight,id,stamp,expectedHP,cast,template] of observations) {
    const chapter = raid.chapters.find(c=>c.id===fight);
    if (!chapter) continue;
    const {start,duration} = chapter;
    if (row(raw.stream) && (!Array.isArray(raw.stream.full) || !raw.stream.full.some(r=>
      Array.isArray(r) && r[0]<=start-origin && r[1]>=start+duration-origin))) continue;
    const at = (stamp-272)*1000 + 24962 - start;
    const clock: Clock = {fight,id,stamp,at,failures:[]};
    clocks.push(clock);
    if (expectedHP!==null) clock.expectedHP=expectedHP;
    if (cast) clock.cast=cast;
    if (template) clock.template=template;
    if (at<0 || at>=duration) clock.failures.push("time");
    if (!actors.has(id)) clock.failures.push("actor");
    const events = raid.source(fight).events.filter(e=>
      number(e.timestamp) && e.timestamp>=start && e.timestamp<=start+duration &&
      !e.fake && !e.isFake && (e.sourceID===id || e.targetID===id))
      .sort((a,b)=>Number(a.timestamp)-Number(b.timestamp));
    const active = new Map<number,number>(), casts: {spell:number;t:number}[] = [];
    for (const e of events) {
      const t=Number(e.timestamp)-start;
      const spell=e.abilityGameID ?? (row(e.ability) ? e.ability.guid : undefined);
      if (cast && e.type==="cast" && e.sourceID===id && number(spell) &&
          (names.get(spell) ?? (row(e.ability) ? e.ability.name : undefined))===cast) casts.push({spell,t});
      if (t>at) continue;
      const value = e.resourceActor===1 && e.sourceID===id || e.resourceActor===2 && e.targetID===id
        ? e : e.targetID===id ? e.targetResources : e.sourceResources;
      if (row(value) && number(value.hitPoints) && number(value.maxHitPoints) && value.maxHitPoints>0 &&
          value.hitPoints>=0 && value.hitPoints<=value.maxHitPoints)
        clock.hp=Math.round(100*value.hitPoints/value.maxHitPoints);
      if (e.targetID!==id || !number(spell)) continue;
      if (e.type==="removebuff") active.delete(spell);
      if (e.type==="applybuff" && e.sourceID===id) active.set(spell,t);
    }
    if (expectedHP!==null && (clock.hp===undefined || Math.abs(clock.hp-expectedHP)>2)) clock.failures.push("HP");
    if (cast) {
      // Soul Tether is already channeling at the observed time. Require
      // the matching self-aura to still be active and tied to the cast.
      const match = casts.filter(c=>Math.abs(c.t-at)<=2000 || active.get(c.spell)===c.t)
        .sort((a,b)=>Math.abs(a.t-at)-Math.abs(b.t-at))[0];
      if (!match) clock.failures.push("cast");
      else { clock.castSpell=match.spell; clock.castAt=match.t; }
    }
    if (template) {
      const phases = [...active.keys()].filter(s=>forms.has(s));
      if (phases.length!==1 || forms.get(phases[0])!==template) clock.failures.push("form");
    }
  }
  return clocks;
}
