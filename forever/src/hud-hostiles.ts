import type {Engagement} from "./engagements.ts";
import type {Unit} from "./log.ts";

export type Hostile={id:number;actor:number;instance:number;name:string;boss:boolean;hp:[number,number,number][]};

// The renderer and the log keep the pair intact. Allocate keys only for UI
// components which address units by a single number, scoped to this chapter.
// Do not give the first copy of a repeated actor a special implicit identity.
export function hostileIndex(lives:readonly Engagement[],names:Record<number,string>){
  let next=0;
  for(const key of Object.keys(names))next=Math.max(next,Number(key));
  const table=new Map<number,Map<number,Hostile>>();
  const enemies:Hostile[]=[];
  for(const m of lives){
    next=Math.max(next,m.id);
    let list=table.get(m.id);
    if(!list)table.set(m.id,list=new Map());
    if(list.has(m.instance))continue;
    const enemy:Hostile={id:m.id,actor:m.id,instance:m.instance,name:m.name,boss:m.boss,hp:[]};
    list.set(m.instance,enemy);enemies.push(enemy);
  }
  for(const list of table.values())for(const e of list.values()){
    if(list.size>1||e.instance!==1){
      e.id=++next;
      e.name+=" #"+e.instance;
    }
    names[e.id]=e.name;
  }
  function resolve(actor:number,instance:unknown){
    const list=table.get(actor);
    if(!list)return actor;
    const n=typeof instance==="number"&&instance>0?instance:1;
    return list.get(n)?.id??0;
  }
  return {enemies,resolve};
}

export function unitKeys(enemies:readonly Hostile[]=[]){
  const map=new Map<number,Map<number,number>>();
  for(const e of enemies){
    let list=map.get(e.actor);
    if(!list)map.set(e.actor,list=new Map());
    list.set(e.instance,e.id);
  }
  return ({id,instance,type}:Pick<Unit,"id"|"instance"|"type">)=>type==="Player"?id:map.get(id)?.get(instance)??0;
}
