import type {Listing} from "./library-wcl.mjs";
import {participants,type Profile} from "./library-data.ts";
import {attempts,progression} from "./library-insights.ts";

const slug=(s:string)=>s.trim().replaceAll("'","").replace(/\s+/g,"-").toLowerCase();
export function characterPull(report:Listing,profile:Profile){
  const candidates=report.masterData?.actors.filter(a=>a.name?.toLowerCase()===profile.name.toLowerCase())??[];
  const exact=candidates.filter(a=>a.server&&slug(a.server)===slug(profile.realm));
  const actor=exact.length===1?exact[0]:candidates.length===1&&!candidates[0].server?candidates[0]:undefined;
  if(!actor)return;
  const pulls=report.fights?.filter(f=>!f.completeRaid&&f.encounterID>0&&f.endTime>f.startTime&&f.friendlyPlayers.includes(actor.id));
  const fight=pulls?.find(f=>f.kill)??pulls?.[0];
  return fight&&{actor,fight,report};
}

export function nights(logs:Listing[]){
  const days=new Map<string,Listing[]>();
  for(const log of [...logs].sort((a,b)=>b.startTime-a.startTime)){
    // Count a late continuation as part of the evening that started it.
    const d=new Date(log.startTime);
    d.setHours(d.getHours()-4);
    const key=d.toDateString();
    if(!days.has(key))days.set(key,[]);
    days.get(key)!.push(log);
  }
  return [...days].map(([day,logs])=>{
    const rows=attempts(logs),kills=rows.filter(r=>r.c.kind==="Kill");
    return {day,logs,kills:kills.length,wipes:rows.length-kills.length,players:participants(logs),groups:progression(logs)};
  });
}
export type Night=ReturnType<typeof nights>[number];
export function rosterChange(before:Night,after:Night){
  const key=(p:Night["players"][number])=>slug(p.name)+"@"+slug(p.realm);
  const a=new Set(before.players.map(key)),b=new Set(after.players.map(key));
  return {joined:after.players.filter(p=>!a.has(key(p))),absent:before.players.filter(p=>!b.has(key(p)))};
}

export function compareNights(a:Night,b:Night){
  const byBoss=(night:Night)=>new Map(night.groups.map(g=>[g.boss,g]));
  const left=byBoss(a),right=byBoss(b);
  return [...new Set([...left.keys(),...right.keys()])].map(boss=>{
    const x=left.get(boss),y=right.get(boss);
    const size=(row:NonNullable<typeof x>["rows"][number])=>row.report.fights?.find(f=>f.id===row.c.id)?.size;
    const comparable=x?.fastest&&y?.fastest&&x.fastest.c.difficulty===y.fastest.c.difficulty&&size(x.fastest)===size(y.fastest);
    return {boss,x,y,delta:comparable?y!.fastest!.c.duration-x!.fastest!.c.duration:undefined};
  });
}
export function percentileColor(n?:number){
  return n==null?"var(--dim)":n>=100?"#f5d485":n>=99?"#ee95c9":n>=95?"#ffa553":n>=75?"#c485ff":n>=50?"#66afff":n>=25?"#83db81":"#b3b8c2";
}
