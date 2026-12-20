import type {readPull} from "./log.ts";
import {barrowBuild,barrowFlight} from "./barrow-flights.ts";
import type {Visual,Trace} from "./spell-visuals.ts";
import {groundSpread} from "./effect-variation.ts";
import {compilePlayer,driveGap} from "./driver.ts";
import {compileTrack} from "./track.ts";

type Row=Record<string,any>;
type Point={x:number;y:number};
type Event=Row&{timestamp:number;type:string};
type Pull=ReturnType<typeof readPull>;
const spell=(e:Event)=>e.abilityGameID??e.ability?.guid;
const key=(id:number,instance?:number)=>id+":"+(instance||1);

// A kit can also occur on an unrelated Area Trigger Start. Only the
// reconstructed child's selected event establishes a one-shot lifetime.
function burstStage(catalog:Row,child:number,kit:number){
  const refs:Row[]=catalog.spells?.[child]?.visuals??[];
  if(refs.length!==1||refs[0].difficulty||refs[0].conditions?.some(Boolean))return;
  const events:Row[]=catalog.visuals?.[refs[0].id]?.events?.filter((e:Row)=>e.kit===kit)??[];
  const e=events[0];
  if(events.length===1&&e.target==="Area"&&e.end==="One-Shot"&&
      (e.start==="Cast"||e.start==="Impact")&&e.delay===0&&e.maxDelay===0&&
      !Object.keys(e.authored??{}).length)return e.start;
}

// Server-created area triggers have no combatant or summon position in
// WCL. Reconstruct their parent event only, never synthetic damage rows.
export function barrowEffects(pull:Pull,events:Event[],catalog:Row,visuals:Visual[],
    length:(file:number,animation?:number)=>number,trace?:(v:Visual,t:Trace)=>void){
  if(!barrowBuild(pull,catalog))return;
  const units=new Map(pull.units.map(u=>[key(u.id,u.instance),u]));
  const tracks=new Map<string,ReturnType<typeof compileTrack>>();
  const time=(e:Event)=>e.timestamp-pull.startTime;
  const source=(e:Event)=>key(e.sourceID,e.sourceInstance);
  const target=(e:Event)=>key(e.targetID,pull.players.has(e.targetID)?1:e.targetInstance);
  function at(k:string,t:number){
    const u=units.get(k);
    if(!u)return;
    const track=tracks.get(k)??(u.type==="Player"?compilePlayer(u.track):compileTrack(u.track,u.type==="NPC"));
    tracks.set(k,track);
    const p=track(t);
    if(p.kind!=="unknown")return {x:p.x,y:p.y};
    if(p.reason==="sparse"&&u.type==="Player"){
      // Match the visible actor during short recording gaps, but never
      // carry a bomb across a teleport, death or missing map boundary.
      const a=u.track.samples.findLast(s=>s.t<t),b=u.track.samples.find(s=>s.t>t);
      if(a&&b&&b.t-a.t<5000){
        const q=driveGap(a,b,u.track.breaks)(t);
        if(q.kind!=="unknown")return {x:q.x,y:q.y};
      }
    }
    const near=u.track.samples.find(s=>Math.abs(s.t-t)<=100);
    if(near)return {x:near.x,y:near.y};
  }
  const watched=new Set([1297898,1295752,1297881,1298674,1292397,1292407,1305053,
    1304936,1304518,1305127,1302770,1302846]);
  const rows=events.filter(e=>watched.has(spell(e)));
  const seen=new Set<string>();
  function place(e:Event,selection:number|{child:number;kit:number},p:Point|undefined,method:string,until=pull.duration,
      flight?:{to:Point;arc:boolean},estimated=true){
    if(!p)return;
    const kit=typeof selection==="number"?selection:selection.kit;
    const stage=typeof selection==="number"?"Area Trigger Start":burstStage(catalog,selection.child,kit);
    if(!stage)return;
    const burst=stage!=="Area Trigger Start";
    const start=time(e),u=units.get(source(e))??units.get(target(e));
    const parts:Row[]=catalog.kits?.[kit]?.effects??[];
    if(!u||until<=start||!parts.length)return;
    const token=[kit,start,p.x,p.y].join(":");
    if(seen.has(token))return;
    seen.add(token);
    for(const [part,a] of parts.entries()){
      const fx=catalog.effects?.[a.effect],file=fx?.fileDataID;
      if(!file||fx.assetFormat!=="m2")continue;
      // Snowlder reuses the precast model. Its three-second wind-up
      // delay has already elapsed when the observed flight starts.
      const t=flight?start:start+Math.round(1000*a.delay);
      // The sampler wraps local time. Bound each burst by its own clip,
      // including AnimKit 37837's double-speed 146 and its unclocked siblings.
      const shard=a.authored?.AnimKitID===37837;
      const speed=shard?2:a.authored?.AnimKitID===37117?3:1;
      const clip=shard?146:0;
      const end=Math.min(until,pull.duration,burst?t+length(file,clip)/speed:Infinity);
      if(t>=end)continue;
      const base:Visual={id:u.id,instance:u.instance,kit,spell:spell(e),fileDataID:file,scale:a.scale,
        attachment:-1,start:t,end,loop:!burst,plantedAt:t,
        ground:{source:key(u.id,u.instance),stage,witness:start,part,
          point:{x:p.x,y:p.y,at:t,until:end,estimated,method}}};
      if(a.rotation?.some(Boolean))base.rotation=a.rotation;
      if(a.offset?.some(Boolean))base.offset=a.offset;
      else if(!flight && a.authored?.OffsetVariation){
        const offset=groundSpread(base,a);
        if(offset)base.offset=offset;
      }
      if(fx.alpha<1)base.alpha=fx.alpha;
      if(flight){
        base.travel={from:p,to:flight.to,start:t,end,arc:flight.arc};
        delete base.offset;
      }
      function emit(animation:number,begin:number,stop:number,speed=1){
        if(begin>=stop)return;
        const v={...base,start:begin,end:stop,animation};
        if(speed!==1)v.clock={kit:a.authored.AnimKitID,clip:animation,startMs:0,speed,flags:0};
        trace?.(v,{stage,kit,part});
        visuals.push(v);
      }
      if(burst){emit(clip,t,end,speed);continue;}
      // AnimKit 37117 has a 3x birth followed by a 3x looping hold.
      const split=length(file,158)?Math.min(end,t+length(file)/speed):end;
      emit(0,t,split,speed);
      if(split<end)emit(158,split,end,speed);
      if(!flight&&length(file,159))emit(159,end,Math.min(pull.duration,end+length(file,159)));
    }
  }
  for(const e of rows){
    const s=spell(e),t=time(e);
    if(e.type==="removedebuff"&&(s===1292397||s===1292407)){
      const applied=rows.findLast(r=>r.timestamp<e.timestamp&&r.type==="applydebuff"&&spell(r)===s&&target(r)===target(e));
      const duration=catalog.spells[s]?.durationMs;
      if(applied&&Math.abs(t-time(applied)-duration)<300)
        place(e,263433,at(target(e),t),"Out With a Bang expiration");
      continue;
    }
    if(e.type!=="cast")continue;
    const entry=units.get(source(e))?.entry;
    const from=at(source(e),t);
    if(s===1297898&&(entry===259911||entry===265728)){
      place(e,268019,from,"Inexorable Advance pulse",t+catalog.spells[s].durationMs,undefined,false);
    }else if(s===1305053&&entry===259912){
      place(e,276368,from,"Shadow Barrage landing");
    }else if(s===1304936&&entry===259867){
      place(e,{child:1309064,kit:272951},from,"Furious Smash impact");
    }else if((s===1304518||s===1305127)&&entry===259907){
      place(e,272735,from,"Unstable Amethyst drop");
    }else{
      const f=barrowFlight(e,entry,rows,target);
      if(!f)continue; // An avoided toss can have no recorded destination.
      const {impact,snow}=f;
      const end=time(impact),to=at(target(impact),end);
      if(!to)continue;
      place(e,snow?271763:266164,from,snow?"Snowlder hit":"Arcane Orb intercept",end,{to,arc:snow});
      if(snow)place(impact,{child:spell(impact),kit:274934},to,"Snowlder impact");
    }
  }
}
