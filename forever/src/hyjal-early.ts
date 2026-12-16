import {type GroundContext, type Point, type Row} from "./hyjal-ground.ts";
import { fit } from "./ground-fit.ts";

export const earlyIDs=[1290792,1272594];
export const earlyRelated=[1290793,1272591,1272606];

export function early(ctx:GroundContext) {
  const {targets,catalog,rows,subject,time,same,at,trigger}=ctx;
  const selector=(id:number,match:(r:Row)=>boolean)=>Array.isArray(targets[id]) && targets[id].some(match);
  const area=(id:number,entry:number)=>selector(id,r=>r.effect===179 && r.areaTrigger===entry);
  const pair=(a:Row,b:Row)=>same(a,b) && a.targetID===b.targetID && (a.targetInstance||1)===(b.targetInstance||1);

  // Chaos Brand creates a persistent patch each second at the carrier.
  // Fel Fire (1313148) records subsequent exposure, including other players.
  // Require the periodic hit even for absorbed ticks. A resisted cast alone
  // does not start a trail. Freeze each point independently of later ticks.
  if (area(1290792,44544) && selector(1290793,r=>r.trigger===1290792 && r.b===63 && r.periodMs===1000)) {
    const ticks=rows(1290793,"damage").filter(e=>e.tick);
    for (const aura of rows(1290793,"applydebuff")) {
      const start=time(aura), holder=subject(aura);
      if (holder?.type!=="Player") continue;
      const end=rows(1290793,"removedebuff").find(r=>pair(aura,r) && time(r)>=start);
      const duration=catalog.spells?.[1290793]?.durationMs;
      const until=Math.min(start+duration,end ? time(end) : Infinity);
      let last=0;
      for (const hit of ticks) {
        const t=time(hit), n=Math.round((t-start)/1000);
        if (!pair(aura,hit) || n<=last || !(t<=until+50) || Math.abs(t-start-1000*n)>100) continue;
        const p=at(hit);
        if (!p) continue;
        const observed=holder.track.samples.some(s=>s.t===t && s.x===p.x && s.y===p.y);
        trigger(hit,1290792,p,"chaos brand carrier tick",!observed,t);
        last=n;
      }
    }
  }

  // Rain of Arrows. WCL exposes the victims of 1272606 but omits the
  // destination cast. The client joins 1272591 to 1272594, with a 25s
  // lifetime and a 5s delay to the first Volley in kit 252411. The model
  // (1375502) spans roughly 20 yards. Use this only to separate footprints,
  // never as an authoritative damage radius. Both time and centre are inferred.
  if (!area(1272594,40884) || !selector(1272591,r=>r.effect===140 && r.trigger===1272594)) return;
  const span=catalog.spells?.[1272594]?.durationMs;
  const volley=catalog.kits?.[252411]?.effects?.find((p:Row)=>p.id===601763);
  if (span!==25000 || volley?.delay!==5) return;
  const lead=volley.delay*1000;
  type Patch={first:Row; start:number; points:Point[]};
  const patches:Patch[]=[];
  const ticks=rows(1272606,"damage").filter(e=>e.tick && e.amount>0);
  const exits=rows(1272606,"removedebuff");
  for (const enter of rows(1272606,"applydebuff")) {
    const t=time(enter);
    const exit=exits.find(r=>pair(enter,r) && time(r)>=t);
    const end=Math.min(t+span-lead,exit ? time(exit) : Infinity);
    const hits=ticks.filter(h=>pair(enter,h) && time(h)>=t && time(h)<=end);
    const contacts=[at(enter),...hits.map(h=>at(h))].filter((p):p is Point=>!!p);
    if (!contacts.length || fit(contacts).error>10) continue;
    const last=hits.length ? time(hits[hits.length-1]) : t;
    const patch=patches.find(p=>same(p.first,enter) && last<p.start+span && fit([...p.points,...contacts]).error<=10);
    if (patch) patch.points.push(...contacts);
    else patches.push({first:enter,start:Math.max(0,t-lead),points:contacts});
  }
  for (const patch of patches)
    trigger(patch.first,1272594,fit(patch.points).point,"rain of arrows contact footprint",true,patch.start);
}
