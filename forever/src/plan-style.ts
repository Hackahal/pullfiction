import type {DrawingStyle,Mark} from "./plan-document.ts";
import {paintColor,hasFill,fillOf,tracksUnit,toolOf} from "./plan-ink.ts";

export function commonStyle(marks:Mark[]){
  const strokes=marks.filter(toolOf),closed=strokes.filter(hasFill);
  const common=<T>(values:T[])=>values.every(v=>v===values[0])?values[0]:undefined;
  return {color:common(marks.map(m=>paintColor(m).toLowerCase())),
    stroke:common(strokes.map(m=>m.stroke??3)),fill:common(closed.map(fillOf)),
    paths:strokes.length,closed:closed.length};
}

// Only change the requested property. Editing a mixed selection must not
// copy one shape's color, dimensions or fill to the others.
export function styleMarks(marks:Mark[],change:DrawingStyle){
  for(const m of marks){
    if(change.color){m.color=change.color;delete m.ink;}
    if(change.ink){m.ink=change.ink;delete m.color;}
    if(change.stroke!==undefined&&toolOf(m))m.stroke=change.stroke;
    if(change.fill&&hasFill(m)&&(!tracksUnit(m)||change.fill==="clear"||change.fill==="solid"))m.fill=change.fill;
    const tool=toolOf(m);
    if(!tool)continue;
    if(change.roughness!==undefined&&!tracksUnit(m))m.roughness=change.roughness;
    if(change.dash)m.dash=change.dash;
    if(change.curved!==undefined&&tool!=="ring"&&tool!=="cone")m.curved=change.curved;
    if(change.head!==undefined&&(tool==="arrow"||tool==="route"))m.head=change.head;
  }
}
