import type {Raid} from "./raid.ts";
import {guideSource,guideMaps} from "./hyjal-guide.ts";
import {planKey} from "./plan-timing.ts";

type Choice="guide"|"mine"|"off";

// Each chapter remounts the HUD. Retain choices, never the previous pull's
// document, resolved timings or actor IDs. Read the launch URL only once.
export function planSession(params:URLSearchParams){
  const choices=new Map<string,Choice>();
  const live=params.get("live")==="1"&&!!guideSource(Number(params.get("guide")));
  let all=live,book:string|undefined;
  return {
    route:undefined as string|undefined,
    get all(){return all;},
    get book(){return book;},
    useBook(key?:string){
      book=key;all=false;choices.clear();
    },
    get(key:string,compatible:boolean,covered=false):Choice{
      const choice=choices.get(key);
      if(choice==="guide"&&!compatible)return "off";
      return choice??(book&&covered?"mine":compatible&&all?"guide":"off");
    },
    set(key:string,value:Choice){choices.set(key,value);},
    guides(on:boolean){
      if(on&&book){book=undefined;choices.clear();}
      all=on;
      // Explicitly enabling the entire raid replaces per-boss exceptions.
      // Turning it off leaves active personal plans alone.
      for(const [encounterID,map] of guideMaps){
        const key=planKey(map,{encounterID})!;
        if(on||choices.get(key)==="guide")choices.delete(key);
      }
    }
  };
}

const sessions=new WeakMap<Raid,ReturnType<typeof planSession>>();
export function sessionFor(raid:Raid,params:URLSearchParams){
  const prior=sessions.get(raid);
  if(prior)return {session:prior,initial:false};
  const session=planSession(params);
  sessions.set(raid,session);
  return {session,initial:true};
}
