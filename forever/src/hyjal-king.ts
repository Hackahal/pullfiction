import { compileTrack } from "./track.ts";
import type { GroundContext, Point, Row } from "./hyjal-ground.ts";

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);

// 71346 SpellEffect 1269525 requests a random destination around the
// caster (18,91), SpellRadius 471 = 30 yards. WCL omits the server RNG.
// Only use a contact once, in the latest eligible wave. Other placements
// favour clear ground over paths where no player reported an exposure.
export function assimilation(ctx:GroundContext,height?:(x:number,y:number)=>number|undefined) {
  const {catalog,targets,rows,time,same,units,key,at,pull,trigger}=ctx;
  const child=1269525, lifetime=catalog.spells?.[child]?.durationMs;
  const casts=targets[1269526]?.filter((s:Row)=>s.effect===64 && s.trigger===child);
  if (casts?.length!==3 || lifetime!==20000 ||
      !targets[child]?.some((s:Row)=>s.effect===179 && s.areaTrigger===40678 && s.a===18 && s.b===91)) return;
  const players=pull.units.filter(u=>u.type==="Player").map(u=>({u,pose:compileTrack(u.track)}));
  const contacts=rows(1269532,"applydebuff");
  const active:(Point&{until:number})[]=[];
  for (const id of [1269048,1269933]) for (const aura of rows(id,"applybuff")) {
    const boss=units.get(key(aura.sourceID,aura.sourceInstance));
    const period=targets[id]?.find((s:Row)=>s.effect===6 && s.trigger===1269526)?.periodMs;
    if (boss?.entry!==250079 || period!==10000) continue;
    const pose=compileTrack(boss.track,true);
    const off=rows(id,"removebuff").find(e=>same(e,aura) && time(e)>time(aura));
    const stop=off?time(off):pull.duration;
    for(let t=time(aura)+period;t<stop;t+=period) {
      const origin=pose(t);
      if (origin.kind==="unknown") continue;
      const z=height?.(origin.x,origin.y);
      const until=Math.min(t+lifetime,pull.duration);
      const touched=contacts.filter(e=>time(e)>=t && time(e)<t+period)
        .flatMap(e=>{ const p=at(e);return p?[p]:[]; });
      const traffic:Point[]=[];
      for (const {u,pose} of players) for(let ms=t;ms<until;ms+=1000) {
        if (u.deaths?.some(d=>ms>=d.start && ms<d.end)) continue;
        const p=pose(ms);
        if (p.kind!=="unknown") traffic.push(p);
      }
      // Deterministic disc samples. Exclude unsupported floor positions
      // and other storeys. Separation is a preference, not a game rule.
      const choices=[];
      for(let i=0;i<160;i++) {
        const angle=i*2.39996323+(t%997)*.01, radius=30*Math.sqrt((i+.5)/160);
        const x=origin.x+Math.cos(angle)*radius, y=origin.y+Math.sin(angle)*radius;
        const h=height?.(x,y);
        if (height && (h===undefined || z!==undefined && Math.abs(z-h)>3)) continue;
        let cost=0;
        for(const p of traffic) {
          const d2=(x-p.x)**2+(y-p.y)**2;
          if(d2<100) cost+=1-d2/100;
        }
        choices.push({x,y,cost});
      }
      for(let n=0;n<casts.length;n++) {
        const contact=touched.shift();
        let best:typeof choices[number]|undefined, score=Infinity;
        for(const p of choices) {
          let s=p.cost;
          for(const prior of active) if(prior.until>t) s+=Math.max(0,18-distance(p,prior))**2;
          if(contact) s+=distance(contact,p)**2*4;
          if(s<score) {score=s;best=p;}
        }
        if (!best) break;
        choices.splice(choices.indexOf(best),1);
        active.push({x:best.x,y:best.y,until});
        trigger(aura,child,best,contact?"assimilation contact":"assimilation inferred random destination",true,t,until);
      }
    }
  }
}
