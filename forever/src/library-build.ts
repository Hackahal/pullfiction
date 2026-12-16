import {equipmentSlots,type Inspection,type TalentPick} from "./inspection.ts";

type Item={id:number;slot?:number;itemLevel?:number;name?:string;quality?:number;icon?:number|string;permanentEnchantName?:string};
type Build={spec?:string;gear?:Item[];talentTree?:TalentPick[]};
type Combatant={id:number;name:string;server?:string;combatantInfo?:Build;specs?:{spec:string}[]};

export function onlineBuild(details:unknown,actor:{name:string;server?:string;id?:number}):Build|undefined{
  const groups=(details as {data?:{playerDetails?:Record<string,Combatant[]>}})?.data?.playerDetails;
  if(!groups)return;
  const matches=Object.values(groups).filter(Array.isArray).flat().filter(p=>p&&
    (actor.id!=null?p.id===actor.id:p.name?.toLowerCase()===actor.name.toLowerCase()));
  const unique=matches.length===1?matches:matches.filter(p=>actor.server&&p.server?.toLowerCase()===actor.server.toLowerCase());
  if(unique.length!==1)return;
  const [player]=unique;
  return {...player.combatantInfo,spec:player.specs?.length===1?player.specs[0].spec:undefined};
}
export function localBuild(profile:Inspection,id:number,start:number):Build{
  const records=profile.history[id]??[];
  const current=records.filter(x=>x.timestamp>=start);
  const items=current.find(x=>x.gear)??records.findLast(x=>x.gear);
  const picks=current.find(x=>x.talentTree)??records.findLast(x=>x.talentTree);
  return {talentTree:picks?.talentTree,gear:items?.gear?.map((item,slot)=>({...item,...profile.gear[item.id],slot,
    permanentEnchantName:item.permanentEnchant?profile.enchants[item.permanentEnchant]:undefined}))};
}
export function showBuild(host:HTMLElement,build?:Build,profile?:Inspection){
  host.replaceChildren();
  const element=(parent:HTMLElement,tag:string,text:string)=>{
    const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
  };
  if(!build){element(host,"small","No matching build in this fight.");return;}
  const points=new Map<string,number>(),picks:string[]=[];
  for(const p of build.talentTree??[]){
    const t=profile?.talents[p.id];
    const branch=t&&t.node===p.nodeID?t.tree:"Talent points";
    if(!Number.isFinite(p.rank)||p.rank<=0)continue;
    points.set(branch,(points.get(branch)??0)+p.rank);
    if(t?.name)picks.push(t.name+" ×"+p.rank);
  }
  const header=element(host,"div","");header.className="buildHeader";
  if(build.spec)element(header,"strong",build.spec);
  for(const [tree,n] of points)element(header,"b",tree+" "+n).title=picks.join("\n");
  const grid=element(host,"div","");grid.className="loadout";
  for(const [i,item] of (build.gear??[]).entries()){
    if(!item?.id)continue;
    const row=element(grid,"div",""),slot=equipmentSlots[item.slot??i]??"Item";
    if(typeof item.icon==="number"&&item.icon>0){
      const img=document.createElement("img");img.src="/icon/"+item.icon+".png";img.alt="";img.loading="lazy";row.append(img);
    }
    const label=element(row,"span","");
    element(label,"small",slot+(item.itemLevel?" · "+item.itemLevel:""));
    const name=element(label,"b",item.name??"Item "+item.id);
    row.title=[slot,name.textContent,item.permanentEnchantName,"Item "+item.id].filter(Boolean).join(" · ");
    name.style.color=({2:"#77da6a",3:"#68afff",4:"#cb91ff",5:"#ffad55"} as Record<number,string>)[item.quality??0]??"inherit";
  }
  if(!grid.childElementCount)element(host,"small","Equipment was not recorded for this player.");
}
