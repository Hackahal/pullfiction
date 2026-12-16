import type {Layer,Mark} from "./plan-document.ts";
import {drawingName} from "./plan-ink.ts";

export type PlanComment={author:string;at:number;text:string;resolved?:boolean};
export type PrivateNotes={text:string;comments:PlanComment[]};
export const noteLimit=2000,commentLimit=800,authorLimit=48,threadLimit=100;
export function validNotes(notes:PrivateNotes){
  return !!notes&&typeof notes.text==="string"&&notes.text.length<=noteLimit&&
    Array.isArray(notes.comments)&&notes.comments.length<=threadLimit&&notes.comments.every(c=>
      c&&typeof c.author==="string"&&c.author.length<=authorLimit&&!!c.author.trim()&&
      Number.isSafeInteger(c.at)&&c.at>=0&&c.at<=8640000000000000&&
      typeof c.text==="string"&&!!c.text.trim()&&c.text.length<=commentLimit&&
      (c.resolved===undefined||typeof c.resolved==="boolean"));
}

export function storeNotes(mark:Mark,text:string,comments:PlanComment[]){
  if(!text.trim()&&!comments.length){delete mark.privateNotes;return;}
  const value={text,comments};
  if(!validNotes(value))throw Error("Invalid private note or comment");
  mark.privateNotes=value;
}
export function subject(mark:Mark){
  const who=mark.assignment?.who;
  return mark.note.trim()||(who&&"name" in who?who.name:drawingName({...mark,note:""}));
}
export function noteIndex(layers:Layer[],query="",unresolved=false){
  const rows:{layer:Layer;mark:Mark;number:number;open:number;preview:string}[]=[];
  const term=query.trim().toLowerCase();
  for(const layer of layers)for(const [i,mark] of layer.marks.entries()){
    const n=mark.privateNotes;
    if(!n)continue;
    const open=n.comments.filter(c=>!c.resolved);
    if(unresolved&&!open.length)continue;
    const matches=(s:string)=>s.toLowerCase().includes(term);
    const match=term&&(unresolved?open:n.comments).find(c=>matches(c.text)||matches(c.author));
    if(term&&!match&&![layer.name,subject(mark),n.text].some(matches))continue;
    const preview=match?match.text:term&&matches(n.text)?n.text:open.at(-1)?.text||n.text||n.comments.at(-1)?.text||"";
    rows.push({layer,mark,number:i+1,open:open.length,preview});
  }
  return rows.sort((a,b)=>Number(!!b.open)-Number(!!a.open));
}
