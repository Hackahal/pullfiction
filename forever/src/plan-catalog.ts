import {readStrategy,type Strategy} from "./plan-document.ts";
import {planKey} from "./plan-timing.ts";
import type {Room} from "./library-data.ts";

export type PlanMeta={created?:number;edited?:number;opened?:number;pinned?:boolean;trash?:number;collections?:string[]};
export type FileRow={key:string;room:Room;doc:Strategy;meta:PlanMeta;guide:boolean};
export type Store=Pick<Storage,"getItem"|"setItem"|"removeItem"|"key"|"length">;
const metaKey=(k:string)=>"forever.plan.details."+k;
const primaryKey=(base:string)=>"forever.plan.primary."+base;
export const baseKey=(room:Room)=>planKey(room.map,{encounterID:room.encounter})!;
export function details(store:Store,key:string):PlanMeta{
  try{return JSON.parse(store.getItem(metaKey(key))??"{}")??{};}catch{return {};}
}
export function organize(store:Store,key:string,patch:PlanMeta){
  store.setItem(metaKey(key),JSON.stringify({...details(store,key),...patch}));
}
export function saveDraft(store:Store,key:string,value:string,now=Date.now(),first?:boolean){
  const before=store.getItem(key);
  if(before===value&&first===undefined)return;
  store.setItem(key,value);
  // A pre-existing v3 file has no trustworthy creation time. Never date a
  // legacy plan by when the library first saw it.
  try{
    const owner=key.startsWith("forever.plan.raid.v1.")?key.replace(/\.[0-9]+$/,""):key;
    const meta=details(store,owner);
    organize(store,owner,{created:meta.created??(before===null||first?now:undefined),edited:now});
  }catch{ /* The drawing itself is saved even if the quota is now full. */ }
}
export function addDraft(store:Store,doc:Strategy,base:string){
  const raw=JSON.stringify(doc);
  readStrategy(raw,doc.map,doc.encounter);
  const key=store.getItem(base)===null?base:base+"."+crypto.randomUUID();
  saveDraft(store,key,raw);
  return key;
}
export function chooseDefault(store:Store,base:string,key:string){
  if(key===base)store.removeItem(primaryKey(base));
  else store.setItem(primaryKey(base),key);
}
function variant(base:string,key:string){
  return key.startsWith(base+".")&&/^[a-f0-9-]{36}$/.test(key.slice(base.length+1));
}
export function currentDraft(store:Store,base:string){
  const key=store.getItem(primaryKey(base));
  if(key&&variant(base,key)&&store.getItem(key)&&!details(store,key).trash)return key;
  if(!details(store,base).trash)return base;
  // Never reuse a trashed file or write a preference just for viewing a log.
  for(let i=0;i<store.length;i++){
    const other=store.key(i);
    if(other&&variant(base,other)&&!details(store,other).trash)return other;
  }
}
export function draftKey(store:Store,base:string,requested?:string|null){
  if(requested&&(requested===base||variant(base,requested))&&store.getItem(requested)&&!details(store,requested).trash)return requested;
  return currentDraft(store,base)??base+"."+crypto.randomUUID();
}
export function listDrafts(store:Store,rooms:Room[],guideKey:(id:number)=>string){
  const keys=Array.from({length:store.length},(_,i)=>store.key(i)??"");
  const rows:FileRow[]=[],unreadable:{room:Room;key:string}[]=[];
  for(const room of rooms){
    const base=baseKey(room),guide=guideKey(room.encounter);
    for(const key of keys){
      if(key!==base&&key!==guide&&!variant(base,key))continue;
      try{
        const doc=readStrategy(store.getItem(key)!,room.map,room.encounter);
        rows.push({key,room,guide:key===guide,doc,meta:details(store,key)});
      }catch{unreadable.push({room,key});}
    }
  }
  return {rows,unreadable};
}
export function facts(doc:Strategy){
  const marks=doc.layers.flatMap(l=>l.marks);
  return {elements:marks.length,layers:doc.layers.length,steps:doc.steps?.length??0,
    cues:doc.layers.filter(l=>l.rule.trigger.kind!=="always").length,
    words:[doc.name,...doc.layers.map(l=>l.name+" "+l.rule.title),...marks.map(m=>[m.note,m.privateNotes?.text,m.token,m.shape?.kind,m.assignment?.who.kind].join(" ")),
      ...doc.steps?.map(s=>s.title+" "+s.instruction)??[]].join(" ").toLowerCase()};
}
// Separate count phrases from ordinary words so "2 layers" won't match 12.
export function planSearch(query:string){
  const filters:{field:"elements"|"layers"|"steps"|"cues";value:number}[]=[];
  const words=query.toLowerCase().replace(/\b(\d+)\s+(element|layer|step|trigger)s?\b/g,(_,n,kind)=>{
    filters.push({field:kind==="trigger"?"cues":kind+"s" as typeof filters[number]["field"],value:Number(n)});
    return " ";
  }).trim().split(/\s+/);
  return (info:ReturnType<typeof facts>,extra:string)=>{
    const text=info.words+" "+extra.toLowerCase();
    return filters.every(({field,value})=>info[field]===value)&&words.every(w=>text.includes(w));
  };
}
export function orderPlans(a:FileRow,b:FileRow,by:string){
  if(by==="name")return a.doc.name.localeCompare(b.doc.name);
  if(by==="boss")return a.room.name.localeCompare(b.room.name);
  const value=(r:FileRow)=>by==="elements"?r.doc.layers.reduce((n,l)=>n+l.marks.length,0):by==="layers"?r.doc.layers.length:
    by==="steps"?r.doc.steps?.length??0:by==="created"?r.meta.created??0:by==="opened"?r.meta.opened??0:r.meta.edited??0;
  return value(b)-value(a)||(b.meta.edited??0)-(a.meta.edited??0)||a.doc.name.localeCompare(b.doc.name);
}
