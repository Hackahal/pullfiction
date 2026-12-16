import type { Display } from "../src/appearance.ts";
import { prepareFrame } from "../src/frame.ts";
import type { Scene } from "../src/scene.ts";

type Issue = { actor: string; reason: string; at: number };
const key = (unit: {id:number; instance:number}) => unit.id + ":" + unit.instance;

/** One example per actor and reason. Probe the actual movement and floor
 * solver between samples; two isolated observations need not form a span. */
export function actorAudit(scene: Scene): Issue[] {
  const { positionAt } = prepareFrame(scene);
  const looks = new Map(scene.appearances.map(a => [key(a), a]));
  const issues: Issue[] = [];
  for (const unit of scene.units) {
    const actor = key(unit), look = looks.get(actor);
    const { samples, stationary } = unit.track;
    const first = stationary?.start ?? samples[0]?.t ?? 0;
    const seen = new Map<string, number>();
    function issue(reason: string, at: number) {
      seen.set(reason, Math.min(at, seen.get(reason) ?? Infinity));
    }
    function check(display: Display | null | undefined, part: "base" | "form", at: number) {
      if (display?.alpha === 0) return;
      if (!display) issue("missing " + part + " display", at);
      else if (display.fallbackRace !== undefined) issue("fallback race", at);
      else if (display.source === "estimate") issue("estimated " + part + " display", at);
    }
    check(look?.base, "base", first);
    for (const form of look?.forms ?? []) check(form.display, "form", form.start);
    if (look?.base?.alpha === 0 && look.forms.every(f => f.display?.alpha === 0)) continue;
    for (const d of unit.deaths ?? []) {
      if (!d.anchor) issue("death without position",d.start);
      else if (d.start-d.anchor.t>2000) issue("stale death position",d.start);
      if (d.returnBy==="alive") issue("inferred return to life",d.end);
      const last=positionAt(unit,Math.min(scene.duration,d.end-.001));
      if (d.end>d.start && (!last || last.kind==="unknown" || last.deadSince!==d.start ||
          last.x!==d.anchor?.x || last.y!==d.anchor?.y)) issue("missing or moving corpse",d.start);
    }

    if (!samples.length) issue("no position samples", first);
    else {
      let sustained = false, noFloor: number | undefined;
      function probe(a: number, b: number) {
        const start = Math.max(a, 0), end = Math.min(b, scene.duration);
        if (start >= end) return;
        const t = (start + end) / 2, pose = positionAt(unit, t);
        if (pose?.kind === "unknown" && pose.reason === "floor") noFloor ??= start;
        else if (pose && pose.kind !== "unknown" && pose.kind !== "observed") sustained = true;
      }
      if (stationary) {
        probe(stationary.start, stationary.cast);
        if (!sustained) probe(stationary.cast, stationary.end);
      }
      for (let i=1; !sustained && i<samples.length; i++) probe(samples[i-1].t, samples[i].t);
      if (!sustained) {
        if (noFloor !== undefined) issue("no floor under track", noFloor);
        else issue(samples.length === 1 ? "single position sample" : "no continuous position span", first);
      }
    }
    for (const [reason, at] of seen) issues.push({ actor, reason, at });
  }
  return issues;
}
