import type {Mark} from "./plan-document.ts";
import {polar,reach,type Floor} from "./plan-ink.ts";

export type Footprint={radii:number[];angle:number;source?:string};
export type Catalog={version:string;areas:Record<number,Footprint>};

function localCatalog():Catalog|undefined{
  // Resolve only in a local browser bundle. Imported plans keep their
  // geometry even when opened without the matching build's catalog.
  try{return require("../private/plan-areas.json") as Catalog;}catch{return;}
}
const catalog=localCatalog();
export function footprint(id:number,version?:string,index=catalog){
  if(index&&version===index.version)return index.areas[id];
}
export function dimension(a:Footprint){
  return a.radii.map(v=>+v.toFixed(2)).join(" / ")+" yd"+(a.angle?" · "+a.angle+"°":"");
}
export function spellMarker(id:number,stamp:number|undefined,note:string,area?:Footprint):Partial<Mark>{
  const m:Partial<Mark>={spell:id,stamp,note};
  if(area){
    if(!area.angle)m.radius=area.radii[0];
    if(area.radii.length>1)m.bands=area.radii.slice(1).map(r=>r/area.radii[0]);
    m.ink="mint";m.stroke=2;m.fill=area.radii[0]>=50?"clear":"solid";
  }
  return m;
}

// The cone's end handle sets facing. Never shorten the cone to fit the floor.
export function orientCone(mark:Mark,area:Footprint,floor:Floor){
  for(let i=0;i<16;i++){
    const tip=polar(mark.point,i*Math.PI/8,area.radii[0],floor);
    if(tip){
      mark.shape={kind:"cone",points:[tip],angle:area.angle};
      return true;
    }
  }
  return false;
}

export function markerArea(mark:Mark):Footprint|undefined{
  if(!mark.spell&&!mark.groundSpell&&!mark.stamp)return;
  const length=reach(mark);
  if(!length||mark.to||mark.shape&&mark.shape.kind!=="cone")return;
  return {radii:[length,...(mark.bands??[]).map(r=>r*length)],angle:mark.shape?.angle??0};
}
