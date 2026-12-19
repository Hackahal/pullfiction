import type {readPull} from "./log.ts";
import type {Landing} from "./hyjal-ground.ts";

type Row=Record<string,any>;
type Event=Row&{timestamp:number;type:string};
type Intercept={launch:Event;impact:Event;child:number};
type Pull=ReturnType<typeof readPull>;
const spell=(e:Event)=>e.abilityGameID??e.ability?.guid;
const key=(id:number,instance?:number)=>id+":"+(instance||1);

export const barrowBuild=(pull:Pull,catalog:Row)=>pull.map===3052&&catalog.source?.buildKey==="c92e92629e8cc3b3e5c28db0b6429cc4";
const source=(e:Event)=>key(e.sourceID,e.sourceInstance);
const targetKey=(pull:Pull)=>(e:Event)=>key(e.targetID,pull.players.has(e.targetID)?1:e.targetInstance);

export function barrowFlight(launch:Event,entry:number|undefined,rows:Event[],target:(e:Event)=>string){
  const s=spell(launch),snow=s===1302770&&entry===259867;
  if(!snow&&!(s===1295752&&entry===259911))return;
  const child=snow?1302846:1297881;
  const impact=rows.find(h=>h.timestamp>launch.timestamp&&h.timestamp-launch.timestamp<(snow?6000:12000)&&
    (snow?spell(h)===child&&h.type==="damage":
      (spell(h)===1298674&&h.type==="applydebuff"||spell(h)===child&&h.type==="damage")&&
      (!launch.targetID||target(h)===target(launch))));
  if(impact)return {launch,impact,child,snow};
}

export function barrowReleases(pull:Pull,events:Event[],catalog:Row,targets:Row){
  if(!barrowBuild(pull,catalog))return;
  const target=targetKey(pull),flights:Intercept[]=[];
  const entries=new Map(pull.units.map(u=>[key(u.id,u.instance),u.entry]));
  for(const e of events){
    if(e.type!=="cast")continue;
    const f=barrowFlight(e,entries.get(source(e)),events,target);
    if(f)flights.push(f);
  }
  return interceptReleases(pull,events,flights,targets);
}

// A destination-area damage batch can witness a missing release, but its
// victims do not identify the center. Require a single directed flight and
// an exact observation of its primary target at the measured endpoint.
export function interceptReleases(pull:Pull,rows:Event[],flights:Intercept[],targets:Row){
  if(!flights.length)return;
  const releases=new Map<Row,Landing>();
  const target=targetKey(pull);
  for(const {launch,impact,child} of flights){
    const selectors=targets[child];
    if(!Array.isArray(selectors)||selectors.length!==1)continue;
    const [r]=selectors;
    if(r?.effect!==2||r.a!==138||r.b!==16||r.chain||r.trigger)continue;
    const same=(e:Event)=>source(e)===source(launch)&&e.timestamp===impact.timestamp;
    if(!(launch.targetID>0)||launch.timestamp>=impact.timestamp||
        source(launch)!==source(impact)||target(launch)!==target(impact)||
        flights.filter(f=>f.child===child&&same(f.impact)&&source(f.launch)===source(launch)).length!==1)continue;
    const batch=rows.filter(e=>same(e)&&spell(e)===child);
    if(batch.some(e=>e.type==="cast"))continue;
    const hits=batch.filter(e=>e.type==="damage"&&!e.tick&&e.targetID>0&&
      ![0,7,8,10,13,14].includes(Number(e.hitType)));
    const primary=hits.find(e=>{
      if(target(e)!==target(launch))return false;
      const p=e.resourceActor===2?e:e.targetResources;
      return Number.isFinite(p?.x)&&Number.isFinite(p?.y)&&(p.x!==0||p.y!==0);
    });
    if(!primary||new Set(hits.map(target)).size<2)continue;
    const at=impact.timestamp-pull.startTime;
    const unit=pull.units.find(u=>key(u.id,u.instance)===target(primary));
    const samples=unit?.track.samples.filter(s=>s.t===at);
    if(!samples?.length)continue;
    const {x,y}=samples[0];
    if(samples.some(s=>s.x!==x||s.y!==y))continue;
    releases.set(primary,{x,y,at,method:"Measured flight intercept",estimated:true});
  }
  return releases;
}
