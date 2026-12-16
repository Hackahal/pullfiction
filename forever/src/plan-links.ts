import {handout} from "./plan-handout.ts";
import {isRaid,readFile,type PlanFile} from "./raid-plans.ts";

export function shareCopy(doc:PlanFile,redact=true):PlanFile{
  if(isRaid(doc))return {...doc,sections:doc.sections.map(s=>handout(s,new Set(),redact,[],true).doc)};
  return handout(doc,new Set(),redact,[],true).doc;
}
export async function encodePlan(doc:PlanFile){
  const bytes=new Blob([JSON.stringify(doc)]).stream().pipeThrough(new CompressionStream("gzip"));
  const buffer=new Uint8Array(await new Response(bytes).arrayBuffer());
  if(buffer.length>48000)throw Error("Too large for a link. Download the plan file instead.");
  return btoa(String.fromCharCode(...buffer)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}
export async function decodePlan(payload:string){
  if(payload.length>64000||!/^[a-zA-Z0-9_-]+$/.test(payload))throw Error("Invalid plan link.");
  const bytes=Uint8Array.from(atob(payload.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0));
  const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const parts:Uint8Array<ArrayBuffer>[]=[];
  let length=0;
  while(true){
    const chunk=await reader.read();if(chunk.done)break;
    if((length+=chunk.value.length)>8000000){await reader.cancel();throw Error("Plan exceeds 8 MB.");}
    parts.push(chunk.value);
  }
  return shareCopy(readFile(await new Blob(parts).text()),false);
}
