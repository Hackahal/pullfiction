import type { Point } from "./hyjal-ground.ts";

export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const mean=(points:Point[])=>({x:points.reduce((s,p)=>s+p.x,0)/points.length,
  y:points.reduce((s,p)=>s+p.y,0)/points.length});

// Find a compact centre constrained by the observed hit positions. With a
// missile clock also constrain travel distance. No use of misses as negatives.
export function fit(points:Point[],origin?:Point,range?:number) {
  const score=(c:Point)=>Math.max(...points.map(p=>distance(c,p)));
  let best=mean(points), error=score(best);
  if (origin && range!==undefined) {
    error=Infinity;
    for (let i=0;i<720;i++) {
      const a=i*Math.PI/360;
      const c={x:origin.x+range*Math.cos(a),y:origin.y+range*Math.sin(a)};
      const r=score(c);
      if (r<error) {best=c;error=r;}
    }
  } else {
    // Convex minimax distance. Search to sub-yard precision, offline.
    for (let step=error/2;step>.005;step/=2) {
      const p=best;
      for (let i=0;i<16;i++) {
        const a=i*Math.PI/8,c={x:p.x+step*Math.cos(a),y:p.y+step*Math.sin(a)};
        const r=score(c);
        if (r<error) {best=c;error=r;}
      }
    }
  }
  return {point:best,error};
}
