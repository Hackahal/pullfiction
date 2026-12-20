import type {HudData} from "./hud-data.ts";
import type {Aura} from "./hud-combat.ts";
import {markerIntervals,markerName} from "./world-markers.ts";
import type {Scene} from "./scene.ts";
import type {Raid,Chapter} from "./raid.ts";

export type Subject={kind:"boss";entry:number}|{kind:"raid"}|{kind:"player";name:string};
export type Trigger=
  |{kind:"always"|"clips"}
  |{kind:"fixed";start:number;end:number}
  |{kind:"health";entry:number;from:number;to:number}
  |{kind:"add";entry:number}
  |{kind:"marker";icon:number}
  |{kind:"death";subject:Subject}
  |{kind:"cast"|"channel"|"interrupt"|"dispel"|"buff"|"debuff"|"release";subject:Subject;spell:number;stacks?:number;duration?:number;untilDispel?:true;hostileOnly?:true};
export type Condition={trigger:Trigger;title:string};
export type Rule=Condition&{until?:Condition;occurrence?:number;everyOther?:true|"even";lead?:number;tail?:number;phase?:string};
export type Window={
  // Index in the actor's original spell records, before filtering or sorting.
  recordIndex?:number;occurrence?:number;triggerAt?:number;castStart?:number;waveStart?:number;
  target?:number;instance?:number;start:number;end:number;actor?:number;open?:boolean;note?:string;
  release?:number;interrupted?:true;clippedEnd?:true;exclusiveEnd?:true;
};
export type Evidence={scene:Pick<Scene,"units"|"duration"|"fight">&Partial<Pick<Scene,"visuals">>;raid:Raid;stats:HudData};

export function planKey(map:number,chapter:Pick<Chapter,"encounterID">){
  return chapter.encounterID?"forever.plan.v3."+map+"."+chapter.encounterID:undefined;
}

export function bossEntry(e:Pick<Evidence,"scene">,id:number){
  return e.scene.units.find(u=>u.type==="NPC"&&u.id===id)?.entry;
}

export type SpellCondition="cast"|"channel"|"release"|"interrupt"|"dispel"|"buff"|"debuff";
export function ruleForUnit(e:Pick<Evidence,"scene"|"stats">,id:number,spell:number,kind:SpellCondition):Rule|undefined{
  if(!id||!spell||spell===1||!e.stats.combat.units[id])return;
  const entry=e.stats.bosses.some(b=>b.id===id)?bossEntry(e,id):undefined;
  const name=e.stats.actors.find(a=>a.id===id)?.name;
  const subject:Subject|undefined=entry?{kind:"boss",entry}:
    name&&e.stats.actors.filter(a=>a.name===name).length===1?{kind:"player",name}:undefined;
  if(!subject)return;
  const instant=kind==="release"||kind==="interrupt"||kind==="dispel";
  return {title:e.stats.combat.spells[spell]?.name??"Spell "+spell,
    trigger:{kind,spell,subject,...(instant?{duration:5000}:{})}};
}

export function hostileSources(stats:HudData){
  return new Set([...stats.bosses,...stats.enemies??[]].map(b=>b.id));
}

// Timers and removal arrows must use the application that created the
// window, even if another source applied the same spell to that player.
export function windowAura(stats:HudData,t:Trigger,w:Window,ms:number){
  if(!w.actor||t.kind!=="debuff"&&t.kind!=="buff")return;
  const auras=stats.combat.units[w.actor]?.auras;
  if(!auras)return;
  const live=(a:Aura)=>a.spell===t.spell&&a.harmful===(t.kind==="debuff")&&a.start<=ms&&ms<a.end;
  if(w.recordIndex!==undefined){
    const a=auras[w.recordIndex];
    return a&&live(a)?a:undefined;
  }
  const hostiles=t.hostileOnly?hostileSources(stats):undefined;
  return auras.find(a=>live(a)&&(!hostiles||hostiles.has(a.source)));
}

function matchUnits(e:Evidence,subject:Subject){
  const {stats}=e;
  if(subject.kind==="boss")return stats.bosses.filter(b=>bossEntry(e,b.id)===subject.entry).map(b=>b.id);
  return stats.actors.filter(a=>subject.kind==="raid"||a.name===subject.name).map(a=>a.id);
}

// Collect the underlying starts before applying occurrence numbers or
// presentation offsets. A recorded start can also be another layer's end.
function observations(t:Trigger,e:Evidence,boundary:boolean):{windows:Window[];reason?:string}{
  const {scene,raid,stats}=e,{duration}=scene;
  const raw:Window[]=[];
  const missing=(reason:string)=>({windows:[] as Window[],reason});
  switch(t.kind){
    case "clips":return {windows:[]};
    case "always":raw.push({start:0,end:duration});break;
    case "fixed":raw.push({start:t.start,end:t.end});break;
    case "marker":{
      const rows=stats.worldMarkers??[];
      for(const m of markerIntervals(rows,duration)){
        if(!m.placed||m.icon!==t.icon)continue;
        const closed=m.closed!==undefined;
        raw.push({start:m.t,end:m.end,open:!closed,...(closed?{exclusiveEnd:true as const}:{}),
          note:!closed?"No recorded clear":rows.find(r=>r.record===m.closed)?.placed?"Replaced":"Cleared"});
      }
      if(!raw.length)return missing("No recorded "+markerName(t.icon)+" placement on this pull");
      break;
    }
    case "health":{
      const boss=stats.bosses.find(b=>bossEntry(e,b.id)===t.entry);
      if(!boss?.hp.length)return missing("No health samples for this boss");
      const samples=boss.hp;
      // Some bosses collapse at one hit point and return at full health.
      // Split only on a witnessed full reset, never an ordinary small heal.
      if(t.from>0&&t.from<100&&t.to===0&&!boundary){
        let start=-1,collapsed=false;
        for(let i=0;i<samples.length;i++){
          const [time,hp,max]=samples[i];
          if(max<=0)continue;
          if(start===-1&&hp*100<=t.from*max){
            if(i===0)return missing("Health already below start at first observation");
            start=i;
          }
          if(start<0)continue;
          if(hp<=1)collapsed=true;
          if(collapsed&&hp>=max&&max>1){
            raw.push({start:samples[start][0],end:time,actor:boss.id,note:"Health reset"});
            start=-1;collapsed=false;
          }
        }
        if(raw.length){
          if(start>=0)raw.push({start:samples[start][0],end:duration,actor:boss.id,note:"Health crossing"});
          break;
        }
      }
      const crossing=(pct:number)=>samples.findIndex(([,,max],i)=>max>0 && samples[i][1]*100<=pct*max);
      const first=t.from===100?0:crossing(t.from),last=boundary||t.to===0?-1:crossing(t.to);
      if(first<0)return missing("No sample at or below "+t.from+"%");
      if(first===0&&t.from<100)return missing("Health already below start at first observation");
      if(first===last)return missing("Both thresholds fell between the same two samples");
      const bounds=(i:number)=>i>0?(samples[i-1][0]/1000).toFixed(3)+"–"+(samples[i][0]/1000).toFixed(3)+"s":"";
      raw.push({start:t.from===100?0:samples[first][0],end:last<0?duration:samples[last][0],
        open:t.to!==0&&last<0,actor:boss.id,note:("Health crossing "+[bounds(first),bounds(last)].filter(Boolean).join(" and ")).trim()});
      break;
    }
    case "add":{
      const chapter=raid.chapters.find(c=>c.id===scene.fight);
      if(!chapter)return missing("No pull boundary");
      for(const m of raid.engagements??[]){
        if(m.fight!==scene.fight||m.boss)continue;
        if(!scene.units.some(u=>u.type==="NPC"&&u.id===m.id&&u.instance===m.instance&&u.entry===t.entry))continue;
        raw.push({start:m.start-chapter.start,end:m.end-chapter.start,actor:m.id,instance:m.instance,
          open:m.last==="last seen"||m.last==="wipe",note:m.name+" #"+m.instance+" · "+m.first+" → "+m.last});
      }
      break;
    }
    default:{
      const actors=matchUnits(e,t.subject);
      const hostiles=t.kind==="debuff"&&t.hostileOnly?hostileSources(stats):undefined;
      if(t.subject.kind==="player"&&actors.length>1)return missing("Ambiguous player name on this pull");
      if(!actors.length)return missing("Unit absent on this pull");
      for(const id of actors){
        if(t.kind==="death"){
          for(const d of scene.units.find(u=>u.id===id)?.deaths??[])
            raw.push({start:d.start,end:d.end,actor:id,open:!d.returnBy,note:d.returnBy?"Return · "+d.returnBy:"No return observed"});
          continue;
        }
        const unit=stats.combat.units[id];
        if(!unit)continue;
        if(t.kind==="cast"||t.kind==="channel"){
          const channel=t.kind==="channel";
          for(const [recordIndex,c] of (channel?unit.channels??[]:unit.casts).entries())if(c.spell===t.spell){
            const by=c.by&&stats.combat.names[c.by];
            const note=c.outcome==="interrupt"?"Interrupted"+(by?" by "+by:""):c.outcome==="cast"?"Released":
              c.outcome==="death"?"Death":c.outcome==="remove"?"Aura removed":"End unconfirmed";
            raw.push({start:c.start,end:c.outcome==="unknown"?c.start:c.end,actor:id,recordIndex,note,...(c.outcome==="interrupt"?{interrupted:true as const}:{}),
              release:channel?c.start:c.outcome==="cast"?c.end:undefined});
          }
        }else if(t.kind==="interrupt"||t.kind==="dispel"){
          for(const [recordIndex,r] of (unit.responses??[]).entries())if(r.kind===t.kind&&r.spell===t.spell&&t.duration){
            const by=stats.combat.names[r.by],skill=stats.combat.spells[r.action]?.name;
            raw.push({start:r.at,end:r.at+t.duration,actor:id,recordIndex,note:[skill,by].filter(Boolean).join(" · ")||t.kind});
          }
        }else if(t.kind==="release"){
          for(const [recordIndex,[ms,spell,target]] of unit.releases.entries())if(spell===t.spell&&t.duration)
            raw.push({start:ms,end:ms+t.duration,actor:id,recordIndex,...(target?{target}:{}),note:"Recorded release",release:ms});
        }else for(const [recordIndex,a] of unit.auras.entries()){
          if(a.spell!==t.spell||a.harmful!==(t.kind==="debuff")||hostiles&&!hostiles.has(a.source))continue;
          const threshold=t.stacks??1;
          if(t.untilDispel){
            // A dispel may remove a single stack. Only the matching full
            // removal of this exact aura closes a dispel-dependent interval.
            const at=threshold===1?a.start:a.changes.find(([,n])=>n>=threshold)?.[0];
            if(at!==undefined&&a.dispelled&&a.last==="remove")raw.push({start:at,end:a.end,actor:id,recordIndex,
              note:a.dispelled==="exact"?"Dispelled":"Dispel · adjacent removal (1 ms)"});
            continue;
          }
          let start:number|undefined=threshold===1?a.start:undefined;
          for(const [ms,n] of a.changes){
            if(n>=threshold)start??=ms;
            else if(start!==undefined){raw.push({start,end:ms,actor:id,recordIndex});start=undefined;}
          }
          if(start!==undefined)raw.push({start,end:a.end,actor:id,recordIndex,open:a.last==="unknown",
            note:(a.first==="apply"?"Applied":"First observed")+" · "+(a.last==="unknown"?"no recorded removal":a.last)});
        }
      }
    }
  }
  return {windows:raw.sort((a,b)=>a.start-b.start||a.end-b.end)};
}

export function pairedByUnit(a:Trigger,b:Trigger){
  return "subject" in a&&"subject" in b&&a.subject.kind==="raid"&&b.subject.kind==="raid";
}

// A response to this same spell belongs to the attempt or aura that
// generated it. Do not steal a later kick from another rotation.
export function linkedOutcome(a:Trigger,b:Trigger){
  if(!("spell" in a)||!("spell" in b)||a.spell!==b.spell)return;
  const x=a.subject,y=b.subject;
  if(x.kind!==y.kind||x.kind==="boss"&&y.kind==="boss"&&x.entry!==y.entry||
    x.kind==="player"&&y.kind==="player"&&x.name!==y.name)return;
  if((a.kind==="buff"||a.kind==="debuff")&&b.kind==="dispel")return "dispel";
  if((a.kind==="cast"||a.kind==="channel")&&b.kind==="interrupt")return "interrupt";
  if(a.kind==="cast"&&(b.kind==="release"||b.kind==="channel"))return b.kind;
}

function statsReleases(stats:HudData,spell:number){
  return (stats.bosses??[]).flatMap(b=>stats.combat.units[b.id]?.releases?.filter(r=>r[1]===spell)??[])
    .sort((a,b)=>a[0]-b[0]);
}

export function resolveTiming(rule:Rule,e:Evidence,numberEvents=false):{windows:Window[];reason?:string;skipped?:number}{
  const {duration}=e.scene,t=rule.trigger;
  if(t.kind==="clips")return {windows:[]};
  const missing=(reason:string)=>({windows:[] as Window[],reason});
  const outcome=rule.until&&linkedOutcome(t,rule.until.trigger);
  const source=outcome==="dispel"&&"spell" in t?{...t,untilDispel:true as const}:t;
  const first=observations(source,e,!!rule.until),spans=first.windows;
  if(!spans.length)return missing(first.reason??("untilDispel" in source&&source.untilDispel?"No full dispel after the requested stacks":"No matching event on this pull"));
  // Number the original observations, before an unconfirmed cast or a
  // clipped interval can drop out of the visible events.
  if(numberEvents)spans.forEach((span,i)=>span.occurrence=i+1);
  const chosen=rule.everyOther?spans.filter((_,i)=>i%2===(rule.everyOther==="even"?1:0)):rule.occurrence?spans.slice(rule.occurrence-1,rule.occurrence):spans;
  if(!chosen.length)return missing("Occurrence "+rule.occurrence+" was not observed");
  const until=rule.until;
  let matches:Window[];
  if(outcome){
    matches=chosen.filter(w=>{
      if(w.end<=w.start)return false;
      if(outcome==="interrupt")return w.interrupted;
      if(outcome==="channel"&&"spell" in t&&w.actor)return w.release!==undefined&&
        e.stats.combat.units[w.actor].channels?.some(c=>c.start===w.release&&c.spell===t.spell);
      return outcome==="dispel"||w.release!==undefined;
    });
  }else if(until){
    const same=pairedByUnit(t,until.trigger);
    const last=observations(until.trigger,e,true);
    const ends=new Map<number,Window[]>();
    for(const w of last.windows){
      const k=same?w.actor!:0;
      if(!ends.has(k))ends.set(k,[]);
      ends.get(k)!.push(w);
    }
    matches=chosen.map(w=>{
      const list=ends.get(same?w.actor!:0)??[];
      let lo=0,hi=list.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(list[mid].start<=w.start)lo=mid+1;else hi=mid;
      }
      const next=list[lo];
      const note=next?"Until "+until.title+" · "+until.trigger.kind+(next.actor?" · "+(e.stats.combat.names[next.actor]??""):""):
        "No later "+until.title+(same?" on this player":"")+(last.reason?" · "+last.reason:"");
      const {exclusiveEnd,...start}=w;
      return {...start,end:next?.start??duration,open:!next,note};
    });
  }else matches=chosen.filter(w=>w.end>w.start);
  const skipped=chosen.length-matches.length;
  if(!matches.length&&outcome)return missing("No observed span ending in this "+outcome);
  if(!matches.length)return missing(t.kind==="cast"||t.kind==="channel"?"No confirmed "+t.kind+" interval. Try a release.":"No matching interval");
  // A single cast can reach several players at different times. Group
  // replays by logged release without moving any player's actual window.
  if(t.kind==="debuff"&&t.subject.kind==="raid"&&(t.stacks??1)===1&&matches.length>1){
    const launches=statsReleases(e.stats,t.spell);
    let next=0,first:number|undefined;
    for(const w of matches){
      const applied=w.start;
      while(next<launches.length&&launches[next][0]<=applied){next++;first=undefined;}
      const launch=launches[next-1];
      // Bound the match to short projectile travel. A missing release
      // must not pull a later application into an old wave.
      if(!launch||applied-launch[0]>2500||launch[2]&&launch[2]!==w.actor)continue;
      first??=w.start;
      if(w.start!==first)w.waveStart=Math.max(0,first-(rule.lead??0));
    }
  }
  // A guide can start before the cast, even before time zero. Keep the
  // logged timestamp for matching the exact interrupt after clipping.
  const windows=matches.map(w=>({...w,
    // Preserve the actual event when a pre-warning extends before the pull.
    ...(w.start<(rule.lead??0)?{triggerAt:w.start}:{}),...(w.interrupted&&rule.lead?{castStart:w.start}:{}),start:Math.max(0,w.start-(rule.lead??0)),
    ...((w.end+(rule.tail??0))>duration?{clippedEnd:true as const}:{}),
    end:Math.min(duration,w.end+(rule.tail??0))})).filter(w=>w.start<w.end);
  return windows.length?{windows,...(skipped?{skipped}:{})}:missing("Outside this pull");
}

export function windowContains(w:Window,ms:number,duration:number){
  return w.start<=ms&&(ms<w.end||ms===duration&&w.end===duration&&(!w.exclusiveEnd||!!w.clippedEnd));
}
export function activeWindow(windows:Window[],ms:number,duration:number){
  return windows.some(w=>windowContains(w,ms,duration));
}

// Dragging one occurrence adjusts a portable offset for the whole layer.
// Clamp an inward trim to the shortest visible occurrence so it can't
// silently discard a different, shorter cast. The form allows explicit cuts.
export function trimRule(rule:Rule,windows:Window[],edge:"start"|"end",delta:number):Rule{
  const field=edge==="start"?"lead":"tail";
  const previous=rule[field]??0;
  const room=windows.reduce((n,w)=>Math.min(n,Math.max(0,w.end-w.start-100)),Infinity);
  const change=Math.round((edge==="start"?-delta:delta)/100)*100;
  const value=Math.max(-600000,Math.min(600000,previous+Math.max(change,-Math.floor(room/100)*100)));
  if(previous===value||!windows.length)return rule;
  return {...rule,[field]:value};
}
