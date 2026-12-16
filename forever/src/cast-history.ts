import type {Cast,SpellInfo} from "./hud-combat.ts";
type Row=Record<string,unknown>&{timestamp:number};
const num=(n:unknown)=>typeof n==="number"&&Number.isSafeInteger(n)?n:0;
export function casterKey(e:Row,side:"source"|"target"="source"){
  return num(e[side+"ID"])+"/"+(num(e[side+"Instance"])||1);
}
export type Attempt<T extends Row>={
  caster:string;spell:number;start?:T;release?:T;interrupt?:T;boundary?:T;
  windup?:Cast;channel?:Cast;hits?:T[];inferredHits?:T[];ambiguousHits?:T[];
};

// The HUD and review use the same event transitions. Keep the two stages
// separate: a recorded release can be followed by an interrupted channel.
export function castHistory<T extends Row>(events:readonly T[],origin:number,duration:number,
  lookup:(spell:number)=>SpellInfo|undefined,resolve:(id:number,instance:unknown)=>number=id=>id){
  const attempts:Attempt<T>[]=[],pending=new Map<string,Attempt<T>>(),channels=new Map<string,Attempt<T>>();
  const incoming=new Map<string,Set<string>>();
  const ended=new Map<string,Attempt<T>>();
  const player=(e:Row)=>resolve(num(e.sourceID),e.sourceInstance);
  const target=(e:Row)=>Math.max(0,resolve(num(e.targetID),e.targetInstance));
  function closeChannel(key:string,e:T,reason:Cast["outcome"]){
    const row=channels.get(key);
    if(!row)return;
    const c=row.channel!,at=e.timestamp-origin;
    channels.delete(key);
    incoming.get(casterKey(row.release!,"target"))?.delete(key);
    // Expiry from client duration is an estimate. A replacement is an
    // upper bound, not proof of completion. Never stretch to a later cast.
    if(reason==="unknown"){
      c.end=Math.min(at,c.end);return;
    }
    if(at>c.end&&reason==="death")return;
    c.end=at;c.outcome=reason;row.boundary=e;
    if(reason==="remove")ended.set(key,row);
  }
  for(const e of events){
    const type=e.type;
    if(type!=="cast"&&type!=="begincast"&&type!=="interrupt"&&type!=="death"&&type!=="instakill"&&
      type!=="removebuff"&&type!=="removedebuff")continue;
    const at=e.timestamp-origin;
    if(type==="death"||type==="instakill"){
      if(e.isFeign)continue;
      const key=casterKey(e,"target"),row=pending.get(key);
      if(row){
        const c=row.windup!;
        if(at<=c.end){c.outcome="death";c.end=at;row.boundary=e;}
        pending.delete(key);
      }
      closeChannel(key,e,"death");
      for(const src of incoming.get(key)??[])closeChannel(src,e,"death");
      continue;
    }
    const spell=num(e.abilityGameID)||num((e.ability as {guid?:number})?.guid);
    if(type==="interrupt"){
      const key=casterKey(e,"target"),stopped=num(e.extraAbilityGameID);
      const row=pending.get(key),chan=channels.get(key)??ended.get(key);
      if(num(e.targetID)>0&&row&&row.spell===stopped&&at-row.windup!.start<=Math.max(8000,2*(lookup(stopped)?.castMs??0))){
        const c=row.windup!;
        row.interrupt=e;c.end=at;c.outcome="interrupt";c.by=player(e);
        pending.delete(key);
      }else if(num(e.targetID)>0&&chan&&chan.spell===stopped&&!chan.interrupt&&
        (channels.has(key)&&at<=chan.channel!.end||chan.boundary?.timestamp===e.timestamp)){
        closeChannel(key,e,"interrupt");ended.delete(key);
        chan.interrupt=e;chan.channel!.outcome="interrupt";chan.channel!.by=player(e);
      }else attempts.push({caster:key,spell:stopped,interrupt:e});
      continue;
    }
    if(!spell)continue;
    const key=casterKey(e),last=pending.get(key),chan=channels.get(key);
    if(type==="removebuff"||type==="removedebuff"){
      const dst=casterKey(e,"target");
      if(chan&&chan.spell===spell&&(dst===key||dst===casterKey(chan.release!,"target")))
        closeChannel(key,e,"remove");
      continue;
    }
    const info=lookup(spell);
    const ms=Math.max(0,info?.castMs??0);
    if(type==="begincast"){
      if(last)last.windup!.end=Math.min(at,last.windup!.end);
      closeChannel(key,e,"unknown");ended.delete(key);
      const windup:Cast={spell,start:at,end:Math.min(duration,at+ms),outcome:"unknown",target:target(e)};
      if(ms)windup.expected=ms;
      const row={caster:key,spell,start:e,windup};
      if(num(e.sourceID)>0)pending.set(key,row);
      attempts.push(row);
      continue;
    }
    let row:Attempt<T>;
    if(last&&last.spell===spell&&at-last.windup!.start<=Math.max(8000,2*ms)){
      row=last;row.release=e;
      const c=row.windup!;
      // The release can name a different recipient or be the first record
      // naming one. Never copy that knowledge into a live windup.
      c.end=at;c.outcome="cast";
      pending.delete(key);
    }else{
      row={caster:key,spell,release:e};attempts.push(row);
    }
    if(info?.channel){
      if(last&&row!==last){
        last.windup!.end=Math.min(at,last.windup!.end);pending.delete(key);
      }
      closeChannel(key,e,"unknown");ended.delete(key);
      const length=info.durationMs??0,dst=casterKey(e,"target");
      row.channel={spell,start:at,end:length>0?Math.min(duration,at+length):at,
        target:target(e),channel:true,outcome:"unknown",expected:length>0?length:undefined};
      if(num(e.sourceID)<1)continue;
      channels.set(key,row);
      if(target(e)>0&&dst!==key){
        if(!incoming.has(dst))incoming.set(dst,new Set());
        incoming.get(dst)!.add(key);
      }
    }
  }
  // Match recorded hits only. A periodic client trigger tells us which
  // child spell to look for, never how many hits to synthesize. Keep
  // simultaneous area hits distinct for review and share their timestamp
  // on the compact display. The final hit may coincide with removal.
  const byCaster=new Map<string,Attempt<T>[]>();
  for(const a of attempts)if(a.channel&&a.channel.end>a.channel.start){
    const list=byCaster.get(a.caster);
    if(list)list.push(a);else byCaster.set(a.caster,[a]);
  }
  if(byCaster.size){
    const cursor=new Map<string,number>();
    for(const e of events){
      if(e.type!=="damage"&&e.type!=="heal")continue;
      const key=casterKey(e),rows=byCaster.get(key);
      if(!rows)continue;
      const t=e.timestamp-origin,id=num(e.abilityGameID)||num((e.ability as {guid?:number})?.guid);
      let i=cursor.get(key)??0;
      while(i<rows.length&&rows[i].channel!.end<t)i++;
      cursor.set(key,i);
      let match:Attempt<T>|undefined,inferred=false,ambiguous=false;
      for(;i<rows.length&&rows[i].channel!.start<=t;i++){
        const row=rows[i],c=row.channel!;
        if(t>c.end)continue;
        const parent=lookup(c.spell);
        const exact=id===c.spell||parent?.periodicSpells?.includes(id);
        if(!exact){
          if(e.type!=="damage"||!parent?.areaCast)continue;
          const hit=lookup(id);
          if(!hit||hit.areaDamage!==parent.areaCast||hit.name!==parent.name)continue;
        }
        if(match){
          if(!ambiguous)(match.ambiguousHits??=[]).push(e);
          (row.ambiguousHits??=[]).push(e);ambiguous=true;continue;
        }
        match=row;inferred=!exact;
      }
      if(!match||ambiguous)continue;
      const field=inferred?"inferredHits":"hits";
      (match[field]??=[]).push(e);
      const times=match.channel![field]??=[];
      if(times.at(-1)!==t)times.push(t);
    }
  }
  return attempts;
}
