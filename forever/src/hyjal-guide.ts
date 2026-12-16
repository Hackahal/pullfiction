import plan3483 from "./guides/well-of-sorrow.forever.json" with {type:"json"};
import plan3486 from "./guides/elder-tangleclaw.forever.json" with {type:"json"};
import plan3489 from "./guides/khalith-the-dreadspinner.forever.json" with {type:"json"};
import plan3491 from "./guides/chillhowl.forever.json" with {type:"json"};
import plan3485 from "./guides/ravus-and-darlissa.forever.json" with {type:"json"};
import plan3490 from "./guides/sonya-darkhallow.forever.json" with {type:"json"};
import plan3484 from "./guides/amethrax.forever.json" with {type:"json"};
import plan3487 from "./guides/dellynar-songwood.forever.json" with {type:"json"};
import plan251084 from "./guides/onyxia.forever.json" with {type:"json"};
import plan3341 from "./guides/anara-chillwind.forever.json" with {type:"json"};
import plan3342 from "./guides/elder-minderel.forever.json" with {type:"json"};
import plan3343 from "./guides/tracker-stillwind.forever.json" with {type:"json"};
import plan3347 from "./guides/council-of-thorns.forever.json" with {type:"json"};
import plan3348 from "./guides/nythus-the-dreambound.forever.json" with {type:"json"};
import plan3349 from "./guides/wild-king.forever.json" with {type:"json"};
import kathris from "./guides/kathris-the-haunted.forever.json" with {type:"json"};
import gharalis from "./guides/gharalis-the-abyssal.forever.json" with {type:"json"};
import gloomlurker from "./guides/old-gloomlurker.forever.json" with {type:"json"};
import dusksong from "./guides/sylvestris-dusksong.forever.json" with {type:"json"};
import battalion from "./guides/time-lost-battalion.forever.json" with {type:"json"};
import ancient from "./guides/ancient-of-decay.forever.json" with {type:"json"};
import bandalar from "./guides/bandalar.forever.json" with {type:"json"};
import {readStrategy} from "./plan-document.ts";
import type {Strategy} from "./plan-document.ts";
import {toolOf,type Floor} from "./plan-ink.ts";
import type {SpellInfo} from "./hud-combat.ts";

// Coordinates are encounter landmarks in map 2981, independent of a pull's
// starting player positions. Local +y points away from the teaching camera.
export const hyjalMap=2981;
export const lessons=[
  [3337,"bandalar","Cleave the treants, spread for lightning",-5051,4858,-1],
  [3344,"ancient-of-decay","Drop spores outside and swap sides",-5054,4478,-1],
  [3339,"time-lost-battalion","Carry out Bloom and time the tank swaps",-5040,4166,-1],
  [3340,"sylvestris-dusksong","Move through arrows and leaps",-5045,3860,-1],
  [3338,"old-gloomlurker","Split for the Horrors and break Renewing Fog",-4740,4698,1],
  [3345,"gharalis-the-abyssal","Wash off Miasma and burn Kathris to 40%",-4925,4412,1],
  [3346,"kathris-the-haunted","Rotate Soul Rip drops and burn at 10%",-5361,3703,1],
  [3341,"anara-chillwind","Mark drops along the rim",-5320,5006,-1],
  [3342,"elder-minderel","The split pull and regroup",-5640,5149,1],
  [3343,"tracker-stillwind","Follow the turn after the gust",-5565,5340,1],
  [3347,"council-of-thorns","Four positions, one main group",-5049,5020,1],
  [3348,"nythus-the-dreambound","Two tanks on the left",-5047,5036,1],
  [3349,"wild-king","Follow the raid across the room",-4806,14274,1],
] as const;
const otherSlugs=new Map<number,string>([
  [3483,"well-of-sorrow"],
  [3486,"elder-tangleclaw"],
  [3489,"khalith-the-dreadspinner"],
  [3491,"chillhowl"],
  [3485,"ravus-and-darlissa"],
  [3490,"sonya-darkhallow"],
  [3484,"amethrax"],
  [3487,"dellynar-songwood"],
  [251084,"onyxia"],
]);
export function guideSource(id:number){
  const lesson=lessons.find(([boss])=>boss===id);
  if(!lesson){
    const map=guideMaps.get(id);
    if(!map)return;
    const slug=otherSlugs.get(id)!;
    if(id===3485||id===3487||id===3490)return {name:"Icy Veins",url:"https://www.icy-veins.com/wow-forever/"+slug+"-boss-guide"};
    return {name:"Method",url:"https://www.method.gg/wow-forever/raids/"+(map===249?"onyxias-lair/":"the-barrow-deeps/")+slug};
  }
  return id>=3347||id===3342?{name:"Mobalytics",url:"https://mobalytics.gg/wow-forever/raids/"+lesson[1]+"-boss-guide"}:
    {name:"Method",url:"https://www.method.gg/wow-forever/raids/hyjal-summit/"+lesson[1]};
}
export const guideKey=(id:number)=>"forever.guide."+(guideMaps.get(id)===hyjalMap?"hyjal":guideMaps.get(id))+".v2."+id;
export function guideURL(id:number,fight?:number,step=0){
  const path=fight?`fight=${fight}&reviewFight=${fight}&workspace=plan`:"plan="+id;
  return `/?${path}&guide=${id}&step=${step}`;
}

const plans=[bandalar,ancient,battalion,dusksong,gloomlurker,gharalis,kathris,plan3341,plan3342,plan3343,plan3347,plan3348,plan3349,
  plan3483,plan3486,plan3489,plan3491,plan3485,plan3490,plan3484,plan3487,plan251084];
export const guideMaps=new Map(plans.map(p=>[p.encounter,p.map]));

// Apply the same defaults to older editor copies without replacing their
// vertices, cameras, or explicit Sharp / Architect choices. Range tests
// and actual spell footprints need their precise, unbroken boundaries.
function guideInk(doc:Strategy){
  for(const layer of doc.layers)for(const m of layer.marks){
    const tool=toolOf(m);
    if(!tool||m.anchor?.kind==="density"||m.anchor?.kind==="affected"&&m.anchor.range||
      m.spell||m.groundSpell||m.replay==="facing"||tool==="cone")continue;
    m.roughness??=2;
    if(tool!=="ring")m.curved??=true;
  }
  return doc;
}

export function readGuide(raw:string,id:number){
  return guideInk(readStrategy(raw,guideMaps.get(id)!,id));
}

export function bossGuide(id:number,_floor:Floor,_spells:Record<number,SpellInfo>):Strategy{
  const plan=plans.find(p=>p.encounter===id);
  if(!plan)throw Error("Unknown encounter "+id);
  return readGuide(JSON.stringify(plan),id);
}
export const hyjalGuide=bossGuide;
