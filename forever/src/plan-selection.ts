import type {Layer,Mark} from "./plan-document.ts";
import {beginMove,freeSlots} from "./plan-formation.ts";
import {needsPlayerAura} from "./plan-link.ts";
import type {Floor} from "./plan-ink.ts";

// Use the camera's right vector projected onto the arena. Screen up is
// perpendicular on the floor, independent of camera tilt and zoom.
export function screenStep(rightX:number,rightY:number,right:number,up:number){
  const n=Math.hypot(rightX,rightY);
  if(!n)return;
  return [(right*rightX-up*rightY)/n,(right*rightY+up*rightX)/n] as const;
}

export function clipContains(mark:Pick<Mark,"start"|"end">,at:number,duration:number){
  return at>=mark.start&&(at<mark.end||at===duration&&mark.end===duration&&mark.end>mark.start);
}

export type Source={mark:Mark;layer:Layer};
// Duplicate retains each source layer and clip. Paste takes the destination's
// timing and preserves identities so a formation can carry over between steps.
export function copyMarks(layers:Layer[],sources:Source[],floor:Floor,
  offset:readonly [number,number],paste?:{layer:Layer;span:readonly [number,number]}){
  if(!sources.length)return;
  const counts=new Map<Layer,number>();
  const copies:Mark[]=[],destinations:Layer[]=[];
  const groups=new Map<string,string>();
  const slots=freeSlots(sources.length,layers),rename=new Map<string,string>();
  for(const {layer,mark} of sources){
    const target=paste?.layer??layer;
    if(!target.visible||target.locked||!layers.includes(target))return;
    if(paste&&needsPlayerAura(mark,target.rule))return;
    const count=(counts.get(target)??target.marks.length)+1;
    if(count>2000)return;
    counts.set(target,count);
    const copy=structuredClone(mark);
    if(copy.group){
      if(!groups.has(copy.group))groups.set(copy.group,crypto.randomUUID());
      copy.group=groups.get(copy.group);
    }
    // Review history belongs to the original drawing.
    delete copy.privateNotes;
    if(paste){
      if(target.rule.trigger.kind==="clips"){
        [copy.start,copy.end]=paste.span;
        if(copy.end<=copy.start)return;
      }else{
        // Only clips use the playhead range. Other marks follow the layer.
        copy.start=copy.end=0;
      }
    }else{
      const who=copy.assignment?.who;
      if(who?.kind==="slot"&&/^Slot [1-9]\d*$/.test(who.name)){
        if(!rename.has(who.name))rename.set(who.name,"Slot "+slots[rename.size]);
        who.name=rename.get(who.name)!;
      }
    }
    copies.push(copy);destinations.push(target);
  }
  if(!beginMove(copies,floor).move(...offset))return;
  copies.forEach((m,i)=>destinations[i].marks.push(m));
  return copies;
}
