import { Matrix4, Vector3 } from "three";
import { readAnimation } from "../src/animation.ts";
import { attachmentScale } from "../src/effect-scale.ts";
import { modelKey } from "../src/model-assets.ts";
import { rollingAnimation, rollingPath } from "../src/projectile-path.ts";
import type { Scene, Reader } from "../src/scene.ts";
import type { Visual } from "../src/spell-visuals.ts";

// Sample the skinned rock on level ground. A valid world path alone misses
// extra rotation and translations authored into the root bone.
export function checkBoulderPose(body:Visual,rig:Pick<ReturnType<typeof readAnimation>,"pose">){
  const r=body.roll!,matrix=new Matrix4(),origin=new Vector3();
  const path=rollingPath(body,[r.x,r.y,0],()=>0)!;
  const scale=attachmentScale(body,matrix.elements),radius=.26*scale;
  const forward=new Vector3(Math.cos(r.yaw),Math.sin(r.yaw),0);
  for(let i=0;i<=8;i++){
    const angle=i*Math.PI/4,d=angle*radius,elapsed=1000*d/r.speed;
    if(elapsed>=body.end-body.start)break;
    const t=body.start+elapsed,{clip,ms,now}=rollingAnimation(body,elapsed);
    const bone=rig.pose(clip,ms,now)?.[0];
    if(!bone)return "missing boulder root animation";
    path(t,matrix).scale(new Vector3(scale,scale,scale)).multiply(bone);
    const expected=forward.clone().multiplyScalar(d);
    expected.z=radius;
    if(origin.setFromMatrixPosition(matrix).distanceTo(expected)>.02)return "boulder center leaves rolling path";
    const up=new Vector3(0,0,1).transformDirection(matrix);
    const normal=forward.clone().multiplyScalar(Math.sin(angle));
    normal.z=Math.cos(angle);
    // Allow keyframe interpolation error in the original eight-tenths second loop.
    if(up.angleTo(normal)>.16)return "boulder rotation disagrees with distance traveled";
  }
}

type Issue={spell:number;at:number;actor:string;reason:string};
type Event={timestamp:number;type:string;abilityGameID?:number;ability?:{guid?:number};
  sourceID:number;sourceInstance?:number;targetID:number;targetInstance?:number;
  fight?:number;fake?:boolean;isFake?:boolean;tick?:boolean};

// Independent witnesses from the raw log. Look at bound scene clips, never
// at the scheduler's candidate list or the number of boss animations.
export function battalionAudit(events:readonly unknown[],start:number,scene:Scene,read?:Reader){
  const issues:Issue[]=[];
  let checked=0;
  let rock:ReturnType<typeof readAnimation>|undefined;
  const bound=(file:number)=>scene.particleModels.includes(file);
  const mesh=(file:number)=>scene.effectMeshes.includes(file);
  const times=new Map<string,number>();
  for(const e of events as Event[]){
    if(!e||e.fake||e.isFake||e.tick||e.fight!=null&&e.fight!==scene.fight)continue;
    const spell=e.abilityGameID??e.ability?.guid,at=e.timestamp-start;
    if(!spell||!(at>=0&&at<scene.duration))continue;
    const actor=e.sourceID+":"+(e.sourceInstance||1);
    const fail=(reason:string)=>issues.push({spell,actor,at,reason});
    if(spell===1291080&&e.type==="summon"){
      checked++;
      const parts=scene.visuals.filter(v=>v.spell===spell&&v.start===at&&v.end>at&&
        v.id===e.sourceID&&v.instance===(e.sourceInstance||1)&&v.roll?.summon.id===e.targetID&&
        v.roll.summon.instance===(e.targetInstance||1));
      const body=parts.find(v=>!v.roll!.dust&&v.fileDataID===165756);
      if(!body||!scene.effectMeshes.includes(body.fileDataID))fail("missing moving boulder mesh");
      else if(!(body.roll!.speed>0&&Number.isFinite(body.roll!.yaw+body.roll!.x+body.roll!.y)))
        fail("invalid boulder trajectory");
      else if(body.animation!==0)fail("expected centered boulder clip");
      else if(read){
        const reason=checkBoulderPose(body,rock??=readAnimation(read(modelKey(body))));
        if(reason)fail(reason);
      }
      if(!parts.some(v=>v.roll!.dust&&v.fileDataID===6336238&&scene.particleModels.includes(v.fileDataID)))
        fail("missing moving boulder debris");
    }
    if(e.type==="applybuff"&&spell===1291149){
      checked++;
      for(const file of [165582,978543])if(!scene.visuals.some(v=>v.id===e.targetID&&v.spell===spell&&
        v.instance===(e.targetInstance||1)&&v.start===at&&v.end>at&&v.fileDataID===file&&v.positioned&&mesh(file)&&bound(file)))fail("missing positioned shield "+file);
    }
    if(e.type!=="damage"||spell!==1294592&&spell!==1291152)continue;
    const k=actor+":"+spell;
    if(Math.abs(at-(times.get(k)??-Infinity))<=50)continue;
    times.set(k,at);
    checked++;
    const wave=scene.visuals.filter(v=>v.spell===spell&&v.id===e.sourceID&&v.instance===(e.sourceInstance||1)&&
      v.start<v.end&&Math.abs(v.end-at)<=50);
    if(spell===1294592){
      for(const file of [166412,1595249])if(!(file===166412?mesh(file):bound(file))||
        wave.filter(v=>v.missile?.motion===5084&&v.fileDataID===file).length!==1)
        fail("expected one Chaotic Attack missile component "+file);
    }else{
      for(const file of [1007493,304542])if(!mesh(file)||file===1007493&&!bound(file)||
        !wave.some(v=>v.orb&&v.orb.shadow===(file===304542)&&v.end-v.start===3000&&v.fileDataID===file))
        fail("missing Prismatic Aegis flight component "+file);
      for(const file of [165578,166525])if(!scene.visuals.some(v=>v.spell===spell&&v.id===e.sourceID&&
        v.instance===(e.sourceInstance||1)&&bound(file)&&v.ground?.point&&Math.abs(v.start-at)<=50&&v.fileDataID===file))fail("missing Aegis landing "+file);
    }
  }
  return {checked,issues};
}
