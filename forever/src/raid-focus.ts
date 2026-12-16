import { Vector3 } from "three";
import type { Scene } from "./scene.ts";
import type { prepareFrame, Positioned } from "./frame.ts";

// A long pull can traverse several hundred yards, including stairs and tunnels.
// Follow the observed pack, never the midpoint of the entire route's bounding box.
export function raidFocus(data:Pick<Scene,"units"|"duration">, at:ReturnType<typeof prepareFrame>) {
  const players=data.units.filter(u=>u.type==="Player");
  const centers:Vector3[]=[];
  const median=(values:number[])=>values.sort((a,b)=>a-b)[values.length>>1];
  for (let t=0;t<=Math.ceil(data.duration/1000);t++) {
    const poses=players.map(u=>at.positionAt(u,Math.min(t*1000,data.duration)))
      .filter((p):p is Positioned=>!!p && p.kind!=="unknown" && p.deadSince===undefined);
    if (poses.length) centers[t]=new Vector3(median(poses.map(p=>p.x)),median(poses.map(p=>p.y)),median(poses.map(p=>p.z))+2);
  }
  const first=centers.find(p=>p);
  if (!first) return;
  const path:Vector3[]=[];
  for (let i=0;i<centers.length;i++) {
    const avg=new Vector3();
    let total=0;
    for (let k=-2;k<=2;k++) {
      const row=centers[i+k];
      if (!row) continue;
      const weight=3-Math.abs(k);
      avg.addScaledVector(row,weight);
      total+=weight;
    }
    path.push(total ? avg.multiplyScalar(1/total) : path[i-1] ?? first);
  }
  return (ms:number,out:Vector3)=>{
    const t=Math.min(path.length-1,Math.max(0,ms/1000)), i=Math.floor(t);
    return out.lerpVectors(path[i],path[i+1] ?? path[i],t-i);
  };
}
