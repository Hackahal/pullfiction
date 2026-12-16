import type {Chapter} from "../src/raid.ts";
import {snapshotIndex,snapshots,type Inspection,type TalentPosition,type TalentBranch} from "../src/inspection.ts";
import type {RosterEntry} from "../src/roster.ts";
import type {HudData} from "../src/hud-data.ts";
import type {Scene} from "../src/scene.ts";

type Item={iconFile?:number};
type Items={items:Record<number,Item>;unresolvedItems?:Record<number,Item>;enchantments:Record<number,{name?:string}>};
type Trait={id:number;nodeID:number;spellID:number;maxRank:number;name?:string;iconFile?:number};
type Talents={classes?:{id:number;name:string}[];trees:{name:string;classId?:number;order?:number;icon?:string;traits?:Trait[]}[]};
type Spell={name?:string;iconFile?:number;durationMs?:number};
type Tooltips={
  descriptions:Record<number,string>;points:Record<number,Record<number,number>>;
  sets:Record<number,{name:string;items:number[];effects:[number,number][]}>;
  actions:Record<number,[number,number][]>;
};

// Only substitute literal client values. Never evaluate client strings or
// imply that a base spell value has been scaled to the player's talent rank.
export function spellText(id:number,spells:Record<number,Spell>,tips?:Tooltips){
  const raw=tips?.descriptions[id];
  if(!raw||!tips)return;
  const value=(ref:string,index:string,divisor=1)=>{
    const n=tips.points[Number(ref)||id]?.[Number(index)];
    return n==null||!divisor?"…":String(Number((n/divisor).toFixed(3)));
  };
  return raw.replace(/\$\?[^\n]+/g,"").replace(/\|c[\da-f]{8}|\|r/gi,"")
    .replace(/\$l([^:;]+):[^;]+;/gi,"$1")
    .replace(/\$\{\$(\d*)[ms](\d+)(?:\/-?(\d+))?\}(?:\.\d)?/gi,
      (_,ref,index,div)=>value(ref,index,Number(div??1)))
    .replace(/\$\{[^}]*\}(?:\.\d)?/g,"…")
    .replace(/\$(?:\/(\d+);)?(\d*)[ms](\d+)/gi,(_,div,ref,index)=>value(ref,index,Number(div??1)))
    .replace(/\$(\d*)d\b/gi,(_,ref)=>{
      const duration=spells[Number(ref)||id]?.durationMs;
      return duration&&duration>0?duration/1000+"s":"…";
    })
    .replace(/\$@spelltooltip(\d+)/gi,(_,key)=>spells[Number(key)]?.name??"…")
    .replace(/\$[\w<>@]+/g,"…").replace(/\s+/g," ").trim();
}

export function inspectionIndex(raw:{events:unknown[];playerDetails?:{data?:{playerDetails?:Record<string,unknown>}}},
  items:Items,trees:Talents|undefined,spells:Record<number,Spell>,races:Record<number,string>,icon:(file?:number)=>number|undefined,
  layout?:Record<number,TalentPosition>,tips?:Tooltips){
  const sets=new Map<number,import("../src/inspection.ts").ItemSetInfo>();
  for(const entry of Object.values(tips?.sets??{})){
    const bonuses: [number,string][]=entry.effects.sort((a,b)=>a[0]-b[0]).map(([threshold,spell])=>
      [threshold,spellText(spell,spells,tips)||spells[spell]?.name||"Spell "+spell]);
    for(const id of entry.items)sets.set(id,{name:entry.name,items:entry.items,bonuses});
  }
  const names=new Map<number,Set<string>>(),enchants=new Map<number,string>();
  // The aggregate player details are only a dictionary. Slot membership, item
  // level, talent ranks and enchants must always come from timed observations.
  for(const list of Object.values(raw.playerDetails?.data?.playerDetails??{})){
    if(!Array.isArray(list))continue;
    for(const entry of list){
      const gear=entry?.combatantInfo?.gear;
      if(!Array.isArray(gear))continue;
      for(const g of gear){
        if(!g?.id)continue;
        if(typeof g.name==="string"&&g.name){
          const variants=names.get(g.id)??new Set<string>();variants.add(g.name);names.set(g.id,variants);
        }
        for(const k of ["permanentEnchant","temporaryEnchant"])
          if(g[k]&&typeof g[k+"Name"]==="string")enchants.set(g[k],g[k+"Name"]);
      }
    }
  }
  const snapshotsById=snapshotIndex(raw.events);
  const traits=new Map<number,Trait&{tree:string}>();
  for(const tree of trees?.trees??[])for(const trait of tree.traits??[])traits.set(trait.id,{...trait,tree:tree.name});
  const branches:Record<string,TalentBranch[]>={};
  if(layout)for(const cls of trees?.classes??[]){
    const tabs=trees!.trees.filter(t=>t.classId===cls.id).sort((a,b)=>(a.order??0)-(b.order??0));
    if(!tabs.length)continue;
    branches[cls.name]=tabs.map(tab=>{
      const entries=(tab.traits??[]).map(t=>{
        const pos=layout[t.nodeID],spell=spells[t.spellID];
        if(!pos)throw Error("Missing Forever talent node "+t.nodeID);
        return {...pos,id:t.id,spell:t.spellID,node:t.nodeID,tree:tab.name,max:t.maxRank,
          name:t.name||spell?.name,icon:icon(t.iconFile||spell?.iconFile),description:spellText(t.spellID,spells,tips)};
      });
      return {name:tab.name,icon:icon(Number(tab.icon?.replace(/^id:/,""))||undefined),entries};
    });
  }
  return (chapter:Chapter,stats:HudData,scene:Scene,roster?:Map<number,RosterEntry>)=>{
    const out:Inspection={gear:{},history:{},identity:{},talents:{},enchants:{}};
    for(const {id,role} of stats.actors){
      if(branches[role])(out.branches??={})[role]=branches[role];
      const records=snapshots(snapshotsById.get(id)??[],chapter);
      out.history[id]=records;
      const p=roster?.get(id);
      if(p){
        const race=p.race??scene.appearances.find(a=>a.id===id)?.base?.fallbackRace;
        out.identity[id]={raceName:race?races[race]??"Race "+race:undefined,raceSource:p.raceSource,
          sex:p.sex,sexSource:p.sexSource,conflict:p.conflict};
      }
      for(const r of records){
        for(const g of r.gear??[]){
          if(!g?.id)continue;
          const item=items.items[g.id]??items.unresolvedItems?.[g.id];
          const variants=names.get(g.id);
          out.gear[g.id]={name:variants?.size===1?[...variants][0]:undefined,icon:icon(item?.iconFile)};
          if(sets.has(g.id))out.gear[g.id].set=sets.get(g.id);
          const effects=tips?.actions[g.id]?.map(([trigger,spell])=>
            ["Use","Equip","Chance on hit"][trigger]+": "+(spellText(spell,spells,tips)||spells[spell]?.name||"Spell "+spell));
          if(effects?.length)out.gear[g.id].effects=effects;
          for(const k of [g.permanentEnchant,g.temporaryEnchant])if(k)
            out.enchants[k]=enchants.get(k)||items.enchantments[k]?.name||"Enchant "+k;
        }
        for(const picked of r.talentTree??[]){
          const trait=traits.get(picked.id);
          if(!trait||trait.nodeID!==picked.nodeID)continue;
          const spell=spells[trait.spellID];
          out.talents[picked.id]={spell:trait.spellID,node:trait.nodeID,tree:trait.tree,max:trait.maxRank,
            name:trait.name||spell?.name,icon:icon(trait.iconFile||spell?.iconFile)};
        }
      }
    }
    return out;
  };
}
