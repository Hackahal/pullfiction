import type {AuraLedger,Effect} from "./aura-ledger.ts";
import {outcome,schoolName} from "./incoming.ts";
import type {RecordEvent} from "./evidence.ts";
import {action,choice,node} from "./hud-evidence-list.ts";
import {compileQuery,rules,type Query,type AuraCondition,type Condition} from "./event-query.ts";

type View={
  body:HTMLElement;ledger:AuraLedger;spell:(id:number)=>string;icon:(id:number)=>HTMLElement;
  unit:(id:number,n:number)=>string;push:(title:string,render:()=>void)=>void;back:()=>void;
};
type Names=Pick<View,"spell"|"unit">;
// The rail has one line below the action. Keep the deciding threshold
// visible even when the ability has a long name. Full criteria stay on hover.
export function trackCondition(q:Query){
  const c=q.conditions.find(c=>c.kind==="aura")??q.conditions[0];
  if(!c)return;
  const more=q.conditions.length>1?" "+(q.join==="all"?"+":"or ")+(q.conditions.length-1):"";
  if(c.kind==="rule")return {text:(c.test==="amount"?"≥"+number(c.minimum):c.match??rules[c.test])+more};
  const state=c.status==="absent"?"None ":c.status==="unknown"?"? ":c.minimum>1?"×"+c.minimum+"+ ":"";
  return {spell:c.spell,text:state+(c.side==="source"?"Source":"Target")+more};
}
function sourceName(view:Names,key:string){
  const [id,n]=key.split("/").map(Number);
  return id>0?view.unit(id,n)+" · "+key:"Unknown caster";
}
const number=(n:number)=>n.toLocaleString("en-US");
const states={active:"Has",absent:"No active record",unknown:"Uncertain"};
export function queryText(q:Query,view:Names){
  return q.conditions.map(c=>c.kind==="rule"?rules[c.test]+(c.test==="amount"?" "+number(c.minimum):c.match?" · "+c.match:""):
    (c.side==="target"?"Target":"Source")+" · "+states[c.status]+" "+view.spell(c.spell)+
    (c.minimum>1?" ×"+c.minimum+"+":"")+(c.caster?" from "+sourceName(view,c.caster):""))
    .join(q.join==="all"?" AND ":" OR ");
}

export function editQuery(view:View,query:Query,base:RecordEvent[],save:(q:Query,predicate:(e:RecordEvent)=>boolean)=>void){
  const {body,ledger,icon,spell,back,push}=view;
  const draft=structuredClone(query);
  const choices=new Map<string,[string,string][]>();
  function damageValues(key:"school"|"outcome"){
    const saved=choices.get(key);
    if(saved)return saved;
    const counts=new Map<string,number>();
    for(const e of ledger.data.events)if(e.type==="damage"){
      const name=key==="school"?schoolName(ledger.data,e):outcome(e);
      counts.set(name,(counts.get(name)??0)+1);
    }
    const values=[...counts].sort((a,b)=>b[1]-a[1]).map(([s]):[string,string]=>[s,s]);
    choices.set(key,values);
    return values;
  }
  function pick(prior?:AuraCondition){
    let harmful=prior?.harmful??true,search="";
    push("Choose aura",()=>{
      const tools=node("div","evTools"),field=node("input"),list=node("div","evScroll queryChoices");
      field.type="search";field.placeholder="Ability or ID";field.setAttribute("aria-label","Find condition aura");
      field.value=search;field.oninput=()=>{search=field.value;paint();};
      const polarity=[true,false].map(flag=>action(flag?"Debuffs":"Buffs",()=>{harmful=flag;paint();}));
      tools.append(field,...polarity);body.append(tools,list);
      const choices=[...ledger.effects.values()].sort((a,b)=>b.runs.length-a.runs.length||a.spell-b.spell);
      function add(e:Effect){
        const c:AuraCondition={kind:"aura",side:prior?.side??"target",spell:e.spell,harmful:e.harmful,
          caster:"",status:prior?.status??"active",minimum:1};
        if(prior)draft.conditions[draft.conditions.indexOf(prior)]=c;
        else draft.conditions.push(c);
        back();
      }
      function paint(){
        polarity.forEach((b,i)=>b.setAttribute("aria-pressed",String((i===0)===harmful)));
        const term=search.trim().toLowerCase();
        list.replaceChildren();list.scrollTop=0;
        for(const e of choices){
          if(e.harmful!==harmful||!(spell(e.spell)+" "+e.spell).toLowerCase().includes(term))continue;
          const b=action("",()=>add(e),"evRank");
          const count=new Set(e.runs.map(r=>r.target)).size;
          b.append(icon(e.spell),node("b","",spell(e.spell)),node("small","",String(e.spell)),node("span","push"),
            node("small","",count?number(count)+(count===1?" unit":" units"):"Removal only"));
          list.append(b);
        }
        if(!list.childElementCount)list.append(node("p","evEmpty","No matching "+(harmful?"debuffs":"buffs")+" in this pull"));
      }
      paint();field.focus();
    });
  }
  push("Event conditions",()=>{
    const tools=node("div","evTools queryActions"),list=node("div","evScroll queryList"),foot=node("div","evLine queryFoot");
    const mode=choice("Combine conditions",[["all","Match all"],["any","Match any"]],draft.join,v=>{draft.join=v as Query["join"];update();});
    const add=action("＋ Aura",()=>pick());
    const rule=action("＋ Rule",()=>{draft.conditions.push({kind:"rule",test:"external",minimum:1});paint();list.scrollTop=list.scrollHeight;});
    const reset=action("Clear",()=>{draft.conditions=[];paint();});
    tools.append(mode,add,rule,reset);
    const count=node("b");
    let matches:(e:RecordEvent)=>boolean;
    const apply=action("Apply",()=>{save(draft,matches);back();},"applyQuery");
    foot.append(count,node("span","push"),apply);
    body.append(tools,list,foot);
    function update(){
      matches=compileQuery(ledger,draft);
      let n=0;
      for(const event of base)if(matches(event))n++;
      count.textContent=number(n)+" of "+number(base.length)+" records";
      apply.disabled=!!list.querySelector("input:invalid");
    }
    function minimum(row:HTMLElement,c:Condition,label:string){
      const field=node("input");field.type="number";field.step="1";field.min="1";field.required=true;field.max=String(Number.MAX_SAFE_INTEGER);
      field.value=String(c.minimum);field.setAttribute("aria-label",label);field.title=label;
      field.oninput=()=>{if(field.validity.valid)c.minimum=field.valueAsNumber;update();};
      row.append(field);
    }
    function paint(){
      list.replaceChildren();mode.disabled=draft.conditions.length<2;reset.disabled=!draft.conditions.length;
      for(const c of draft.conditions){
        const block=node("div","queryCondition"),first=node("div","evFilters"),second=node("div","evFilters");
        const remove=action("×",()=>{draft.conditions.splice(draft.conditions.indexOf(c),1);paint();},"queryRemove");
        remove.setAttribute("aria-label","Remove "+queryText({join:"all",conditions:[c]},view));
        if(c.kind==="aura"){
          const e=ledger.effects.get(c.spell+"/"+Number(c.harmful))!;
          const name=action("",()=>pick(c),"queryPick");
          name.append(icon(c.spell),node("b","",spell(c.spell)),node("small","",c.harmful?"Debuff":"Buff"));
          name.title=spell(c.spell)+" · "+c.spell+" · Change aura";
          first.append(name);
          const side=choice("Check aura on",[["target","Target"],["source","Source"]],c.side,v=>{c.side=v as AuraCondition["side"];update();});
          const state=choice("Aura state",Object.entries(states),c.status,v=>{c.status=v as AuraCondition["status"];c.minimum=1;paint();});
          second.append(side,state);
          if(c.status==="active"&&e.runs.some(r=>r.aura.changes.some(([,n])=>n>1))){
            second.append(node("small","","Stacks ≥"));minimum(second,c,"Minimum stacks");
          }
          const casters=[...new Set([...e.runs,...e.unpaired].map(r=>r.source))];
          if(casters.length>1){
            const choices=casters.map((s):[string,string]=>[s,sourceName(view,s)]).sort((a,b)=>a[1].localeCompare(b[1]));
            const extra=node("div","evFilters");
            extra.append(choice("Aura caster",[["","Any caster"],...choices],c.caster,v=>{c.caster=v;update();}));
            block.append(extra);
          }
        }else{
          first.append(choice("Record rule",Object.entries(rules),c.test,v=>{
            c.test=v as typeof c.test;
            c.match=c.test==="school"||c.test==="outcome"?damageValues(c.test)[0]?.[0]:undefined;
            paint();
          }));
          if(c.test==="school"||c.test==="outcome"){
            const values=damageValues(c.test);
            if(values.length)second.append(choice(rules[c.test],values,c.match??"",v=>{c.match=v;paint();}));
            else second.append(node("small","","No damage records on this pull"));
          }
          if(c.test==="amount")minimum(first,c,"Minimum amount");
        }
        first.append(remove);block.prepend(first,second);list.append(block);
      }
      const note=node("p","queryHelp");
      const hints=new Set<string>();
      if(!draft.conditions.length)hints.add("Add an aura to check the source or target before each event. Rules cover damage, healing, amounts and pets.");
      for(const c of draft.conditions){
        if(c.kind==="aura")hints.add("Auras are checked before each record. Missing boundaries are uncertain.");
        else if(c.test==="school")hints.add("School matches the exact ability classification. Mixed schools appear separately.");
        else if(c.test==="outcome")hints.add("Outcomes include zero damage. Unknown hit codes keep their recorded number.");
        else if(c.test==="external")hints.add("Other players excludes self and own pets.");
        else if(c.test==="amount")hints.add("Amount uses the recorded event amount.");
      }
      note.textContent=[...hints].join(" ");
      list.append(note);update();
    }
    paint();
  });
}
