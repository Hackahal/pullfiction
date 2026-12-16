import type {Chapter} from "./raid.ts";
import type {HudData} from "./hud-data.ts";

// Replay actor keys can change when a different set of enemies is indexed.
// Persist the recording's own identifiers alongside the pull.
type Subject={kind:"player";id:number}|{kind:"enemy";id:number;instance:number};
export type Orbit={eye:[number,number,number];aim:[number,number,number]};
export type Overhead={x:number;y:number;span:number;tracking:boolean;filter:string;names:boolean;grid:boolean;radius:number};
export type Viewpoint=Orbit&{map:number;selected?:Subject;focus?:Subject;follow:"free"|"raid"|Subject;
  range?:readonly [number,number];overhead?:Overhead};
export type Bookmark={id:string;fight:number;ms:number;note:string;view?:Viewpoint};
export type Notebook={version:1;recording:string;marks:Bookmark[]};

export function subjectRef(stats:HudData,id:number):Subject|undefined{
  if(!id)return;
  const enemy=stats.enemies?.find(m=>m.id===id);
  if(enemy)return {kind:"enemy",id:enemy.actor,instance:enemy.instance};
  if(stats.actors.some(a=>a.id===id))return {kind:"player",id};
}
export function subjectKey(stats:HudData,ref?:Subject){
  if(!ref)return 0;
  if(ref.kind==="player")return stats.actors.some(a=>a.id===ref.id)?ref.id:0;
  return stats.enemies?.find(m=>m.actor===ref.id&&m.instance===ref.instance)?.id??0;
}
export function resolveView(stats:HudData,view:Viewpoint,map:number){
  const selected=subjectKey(stats,view.selected),focus=subjectKey(stats,view.focus);
  const follow=view.follow==="free"?-1:view.follow==="raid"?0:subjectKey(stats,view.follow);
  if(map!==view.map)throw Error("Saved camera belongs to another map");
  if((view.selected&&!selected)||(view.focus&&!focus)||(typeof view.follow==="object"&&!follow))
    throw Error("A saved unit is missing from this pull");
  return {selected,focus,follow};
}

type Dict=Record<string,unknown>;
function object(v:unknown):v is Dict{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function valid(ok:unknown):asserts ok{if(!ok)throw Error("Invalid bookmark data");}
function limited(v:unknown,lo:number,hi:number):v is number{
  return typeof v==="number"&&Number.isFinite(v)&&v>=lo&&v<=hi;
}
function positive(n:unknown):n is number{return Number.isSafeInteger(n)&&Number(n)>0;}
function subject(v:unknown):Subject|undefined{
  if(v===undefined)return;
  valid(object(v)&&positive(v.id));
  if(v.kind==="player")return {kind:"player",id:v.id};
  valid(v.kind==="enemy"&&positive(v.instance));
  return {kind:"enemy",id:v.id,instance:v.instance};
}
function vector(v:unknown):Orbit["eye"]{
  valid(Array.isArray(v)&&v.length===3&&v.every(n=>limited(n,-100000,100000)));
  return [v[0],v[1],v[2]];
}
function readView(v:unknown,duration:number):Viewpoint|undefined{
  if(v===undefined)return;
  valid(object(v)&&Number.isSafeInteger(v.map)&&typeof v.map==="number");
  const eye=vector(v.eye),aim=vector(v.aim);
  const distance=Math.hypot(...eye.map((n,i)=>n-aim[i]));
  valid(distance>=4.99&&distance<=400.01);
  const follow=v.follow==="free"||v.follow==="raid"?v.follow:subject(v.follow);
  valid(follow);
  const view:Viewpoint={eye,aim,map:v.map,follow,selected:subject(v.selected),focus:subject(v.focus)};
  const r=v.range;
  if(r!==undefined){
    valid(Array.isArray(r)&&r.length===2&&r.every(x=>Number.isSafeInteger(x)&&limited(x,0,duration))&&r[0]<r[1]);
    view.range=[r[0],r[1]];
  }
  const o=v.overhead;
  if(o!==undefined){
    valid(object(o)&&limited(o.x,-100000,100000)&&limited(o.y,-100000,100000)&&limited(o.span,16,800)
      &&typeof o.filter==="string"&&["All units","Raid & bosses","Players","Enemies"].includes(o.filter)
      &&typeof o.tracking==="boolean"&&typeof o.names==="boolean"&&typeof o.grid==="boolean"
      &&typeof o.radius==="number"&&[0,8,10,15,30,40].includes(o.radius));
    view.overhead={x:o.x,y:o.y,tracking:o.tracking,span:o.span,filter:o.filter,names:o.names,grid:o.grid,radius:o.radius};
  }
  return view;
}
export function readNotebook(text:string,recording:string,chapters:readonly Chapter[]):Notebook{
  valid(text.length<=5_000_000);
  const book:unknown=JSON.parse(text);
  valid(object(book)&&book.version===1&&Array.isArray(book.marks));
  if(!recording||book.recording!==recording)throw Error("These bookmarks belong to a different recording");
  const seen=new Set<string>(),byId=new Map(chapters.map(c=>[c.id,c]));
  const marks=book.marks.map((v:unknown):Bookmark=>{
    valid(object(v)&&typeof v.id==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(v.id)&&!seen.has(v.id));
    seen.add(v.id);
    valid(positive(v.fight)&&typeof v.note==="string"&&v.note.length<=500);
    const c=byId.get(v.fight);
    if(!c||!limited(v.ms,0,c.duration)||!Number.isSafeInteger(v.ms))throw Error("A bookmark falls outside this recording");
    return {id:v.id,fight:v.fight,ms:v.ms,note:v.note,view:readView(v.view,c.duration)};
  });
  return {version:1,recording,marks};
}
export function mergeMarks(current:Bookmark[],incoming:Bookmark[],id:()=>string){
  const out=current.slice(),ids=new Set(current.map(m=>m.id));
  const signature=({fight,ms,note,view}:Bookmark)=>JSON.stringify([fight,ms,note,view],(_key,item)=>
    object(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
  const seen=new Set(current.map(signature));
  for(const m of incoming){
    const value=signature(m);
    if(seen.has(value))continue;
    const next=ids.has(m.id)?{...m,id:id()}:m;
    out.push(next);ids.add(next.id);seen.add(value);
  }
  return out;
}
export function bookmarkTicks(marks:Bookmark[],chapters:readonly Chapter[],x:(absolute:number)=>number,width:number){
  const starts=new Map(chapters.map(c=>[c.id,c.start]));
  const points=marks.map(mark=>({mark,x:x(starts.get(mark.fight)!+mark.ms)}))
    .filter(p=>p.x>=0&&p.x<=width).sort((a,b)=>a.x-b.x);
  const ticks:{x:number;marks:Bookmark[]}[]=[];
  for(const p of points){
    const prev=ticks.at(-1);
    if(prev&&p.x-prev.x<17)prev.marks.push(p.mark);
    else ticks.push({x:p.x,marks:[p.mark]});
  }
  return ticks;
}

// Mounts change between pulls. Keep unsaved work alive across mounts and
// compare with the last known disk version before replacing anything.
export function openNotebook(recording:string,chapters:Chapter[],storage:Pick<Storage,"getItem"|"setItem">){
  const key="forever.bookmarks.v1."+recording;
  let stored:string|null=null,error="",dirty=false;
  let book:Notebook={version:1,recording,marks:[]};
  function load(){
    if(dirty)return;
    try{
      if(!recording)throw Error("Recording identity unavailable");
      const data=storage.getItem(key);
      if(data!==null)book=readNotebook(data,recording,chapters);
      else book.marks=[];
      stored=data;error="";
    }catch{error="Cannot read bookmarks. Original data was left intact.";}
  }
  load();
  function save(){
    dirty=true;
    try{
      if(!recording)throw Error("Missing recording");
      if(storage.getItem(key)!==stored){
        error="Changed elsewhere. Save a copy, then reload to merge.";return false;
      }
      const next=JSON.stringify(book);
      readNotebook(next,recording,chapters);
      storage.setItem(key,next);
      stored=next;error="";dirty=false;
      return true;
    }catch{error="Unsaved. Retry or save a copy before closing.";return false;}
  }
  return {save,load,key,get book(){return book;},get error(){return error;},get dirty(){return dirty;}};
}
