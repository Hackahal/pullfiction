import type { spellAudit } from "./spell-audit.ts";
import type { eventLedger } from "./event-ledger.ts";

export type Coverage = ReturnType<ReturnType<typeof spellAudit>["run"]>;
export type Integrity = {
  events:ReturnType<typeof eventLedger>;
  actors:{actor:string;reason:string;at:number}[];
  animations:{actor:string;reason:string;at:number;spell?:number}[];
  resources:string[];
};
export function issues(a:Integrity) {
  return a.events.unhandled+a.actors.length+a.animations.length+a.resources.length;
}

// Preserve the first failure of each category in the terminal/browser. Full
// records live in the machine-readable audit so a common shader failure can't
// obscure an unrelated missing summon or a single broken animation.
export function strictFailure(result:Coverage,a:Integrity) {
  if (!result.withIssues && !issues(a)) return;
  const lines=[`Strict mode stopped fight ${result.fight} · ${result.title}`,
    `${result.withIssues} spells with gaps · ${a.actors.length} actor issues · ${a.animations.length} animation issues · ${a.resources.length} resource issues · ${a.events.unhandled} unhandled events`];
  const examples=new Set<string>();
  for (const [id,s] of Object.entries(result.bySpell)) for (const i of s.issues) {
    const kind=i.reason.replace(/:\d+$/,"");
    if (examples.size>=7 || examples.has(kind)) continue;
    examples.add(kind);
    lines.push([`+${i.firstMs}ms`,s.name,id,i.stage,i.kit && "kit "+i.kit,i.file && "model "+i.file,
      i.actor && "actor "+i.actor,i.reason].filter(Boolean).join(" · "));
  }
  for (const i of [a.actors[0],a.animations[0]]) if (i) lines.push(`+${i.at}ms · actor ${i.actor} · ${i.reason}`);
  if (a.resources.length) lines.push(a.resources[0]);
  const event=a.events.rows.find(e=>e.role.startsWith("unhandled "));
  if (event) lines.push(`+${event.at}ms · ${event.type} · ${event.role}`);
  lines.push(`Run --fight ${result.fight} --spell-test audit.json for the complete list.`);
  return lines.join("\n");
}
