import {equipmentSlots,type Equipment,type Inspection,type Snapshot,type TalentBranch,type TalentPick} from "./inspection.ts";

export const quality=["#aeafb0","#f1f3f5","#70dc66","#60acff","#cb91ff","#ffad58","#efca75"];
export const slots=[[0,1,2,14,4,3,18,8],[9,5,6,7,10,11,12,13],[15,16,17]];

export function snapshotAt(rows:Snapshot[],at:number,kind:"gear"|"talentTree"){
  return rows.findLast(row=>row.timestamp<=at&&row[kind]!==undefined);
}

export function slotInfo(slot:number,gear:Equipment[],profile:Inspection){
  const item=gear[slot],meta=profile.gear[item?.id];
  const name=meta?.name||(item?.id?"Item "+item.id:item?.id===0?"Empty":"Not recorded");
  const color=item?.id?quality[item.quality??1]??quality[1]:"#87949e";
  const label=equipmentSlots[slot];
  const enchant=(id:number)=>profile.enchants[id]||"Enchant "+id;
  const enchants=[item?.permanentEnchant?enchant(item.permanentEnchant):"",
    item?.temporaryEnchant?enchant(item.temporaryEnchant)+" (temporary)":""].filter(Boolean);
  const set=meta?.set;
  const worn=set?new Set(gear.flatMap(g=>g?.id&&set.items.includes(g.id)?[g.id]:[])).size:0;
  const bonuses=set?.bonuses.map(([n,text])=>(worn>=n?"✓ ":"")+"("+n+") "+text)??[];
  const tip=[name,label+(item?.itemLevel?"  ·  Item level "+item.itemLevel:""),...enchants,...meta?.effects??[],
    set?set.name+"  ·  "+worn+" equipped":"",...bonuses,item?.id?"Item "+item.id:""].filter(Boolean).join("\n");
  const replayTip=[label+(item?.itemLevel?"  ·  Item level "+item.itemLevel:""),...enchants,
    set?set.name+"  ·  "+worn+" equipped":""].filter(Boolean).join("\n");
  return {slot,label,name,item,color,icon:meta?.icon,enchants,tip,replayTip,setCount:set?worn:undefined};
}

export function talentSummary(picks:TalentPick[],profile:Inspection,role:string){
  const branches=profile.branches?.[role]??[];
  const totals=new Map<string,number>(branches.map(b=>[b.name,0]));
  const ranks=new Map<number,number>(),unknown:TalentPick[]=[];
  for(const pick of picks){
    const trait=profile.talents[pick.id];
    if(!trait||trait.node!==pick.nodeID){unknown.push(pick);continue;}
    totals.set(trait.tree,(totals.get(trait.tree)??0)+pick.rank);
    ranks.set(pick.id,pick.rank);
  }
  const leading=Math.max(0,...totals.values());
  const top=[...totals].filter(([,n])=>n===leading&&n>0);
  return {totals,ranks,branches,unknown,points:picks.reduce((n,p)=>n+p.rank,0),
    spec:top.length===1&&!unknown.length?top[0][0]:undefined};
}

// Forever uses independent offsets for each branch. Derive a common
// grid pitch from adjacent nodes while preserving gaps and minor offsets.
export function talentPositions(branch:TalentBranch){
  const xs=branch.entries.map(e=>e.x),ys=branch.entries.map(e=>e.y);
  const left=Math.min(...xs),top=Math.min(...ys);
  const columns=[...new Set(xs)].sort((a,b)=>a-b);
  const pitch=Math.min(...columns.slice(1).map((x,i)=>x-columns[i]));
  const rows=Math.max(...ys)-top;
  return new Map(branch.entries.map(e=>[e.node,{x:((e.x-left)/pitch+.5)*25,y:((e.y-top)/(rows||1)*6+.5)*100/7}]));
}
