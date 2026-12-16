import {icon,seals} from "./library-art.ts";
import {classes} from "./hud-data.ts";
import type {SpecArt} from "./library-identity.ts";
import {percentileColor} from "./library-journal.ts";

type Assets={portrait:(id:number)=>string;specImage:(role:string,spec:string)=>string;specs?:SpecArt;safe:(v:unknown)=>string};
type Choice={index:number;name:string;value:string;spec?:string;group?:string;hint?:string;disabled:boolean};
const names:Record<string,string>={"Kills and wipes":"Outcome","Minimum pull length":"Pull length","Sort reports":"Sort","Date range":"Date","Profile raid":"Raid","Performance metric":"Metric","Character metric":"Metric"};
const glyph:Record<string,string>={Encounter:"swords",Boss:"swords",Window:"calendar",Date:"calendar",Sort:"sort",Class:"person",Region:"globe",Realm:"globe",Outcome:"swords",Metric:"logs",Statistic:"logs",Percentile:"rankings","Pull length":"time",Player:"person",Raid:"layers","First night":"calendar","Second night":"calendar","Report owner":"book"};
const regions:Record<string,string>={eu:"Europe",us:"United States",kr:"Korea",tw:"Taiwan",cn:"China"};
const details:Record<string,string>={dps:"Damage per second",bossdps:"Damage dealt to bosses",hps:"Healing per second",tanks:"Damage by tanks",wdps:"Complete raids",playerspeed:"Fastest players",execution:"Execution score",speed:"Fastest guilds",progress:"Boss progression",kills:"Kills and wipes"};
const category=(v:string)=>["progress","speed","execution"].includes(v)?"Guilds":"Players";
const labelOf=(f:HTMLSelectElement)=>f.getAttribute("aria-label")??"";
const titleOf=(f:HTMLSelectElement)=>names[labelOf(f)]??labelOf(f);
const signature=(f:HTMLSelectElement)=>[f.value,f.selectedOptions[0]?.text,f.hidden,f.disabled,f.dataset.spec,f.dataset.active].join("/");

// Keep each native field as the source of form state. Generate one menu on
// demand, outside the scrolling result tables. No polling or framework render.
export function logPickers(root:HTMLElement,assets:Assets){
  const {portrait,specImage,specs,safe}=assets;
  const pop=document.createElement("div");
  pop.popover="auto";pop.id="logChoices";pop.setAttribute("role","dialog");
  document.body.append(pop);
  let active:HTMLSelectElement|undefined,anchor:HTMLButtonElement|undefined;
  const controls=new Map<HTMLSelectElement,HTMLButtonElement>();
  const boss=(field:HTMLSelectElement,v:string)=>["Encounter","Boss"].includes(titleOf(field))&&!!seals[+v];
  function art(f:HTMLSelectElement,v:string,spec?:string){
    const key=titleOf(f);
    if(boss(f,v))return portrait(+v);
    if(key==="Class"&&v){
      if(spec)return specImage(v,spec);
      return '<span class="classMark">'+icon(classes[v]?v:"person")+'</span>';
    }
    if(key==="Percentile")return '<span class="pctBar"><i style="height:'+Math.min(100,+v)+'%"></i></span>';
    return icon(key==="Metric"&&category(v)==="Guilds"?"swords":v==="hps"?"heal":glyph[key]??"layers");
  }
  function tone(f:HTMLSelectElement,v:string){
    return (titleOf(f)==="Class"?classes[v]:titleOf(f)==="Percentile"?percentileColor(+v):v==="Wipe"?"#f19d90":v==="Kill"?"#84e1bd":"")||"var(--gold)";
  }
  function sync(){
    for(const [f,b] of controls){
      if(!root.contains(f)){controls.delete(f);if(f===active)pop.hidePopover();continue;}
      if(b.dataset.state===signature(f))continue;
      b.dataset.state=signature(f);b.hidden=f.hidden;b.disabled=f.disabled||!f.options.length;
      const title=titleOf(f),value=f.selectedOptions[0]?.text??"Choose",spec=f.dataset.spec;
      const text=spec?spec+" "+value:value;
      b.setAttribute("aria-label",labelOf(f)+" · "+text);
      b.style.setProperty("--tone",tone(f,f.value));
      b.innerHTML=art(f,f.value,spec)+'<span><small>'+safe(title)+'</small><b>'+safe(text)+'</b></span>'+icon("down");
      b.title=text;
    }
  }
  function bind(f:HTMLSelectElement){
    if(controls.has(f)||f.multiple||!labelOf(f)||labelOf(f)==="Specialization"||!root.contains(f))return;
    if(!f.closest(".logsPage,.rankingPage,.statsPage,.dossier,.nightTools,.nightBody,.planShelf"))return;
    const b=document.createElement("button");
    b.type="button";b.className="choiceTrigger";b.setAttribute("aria-haspopup","dialog");
    b.setAttribute("aria-expanded","false");b.setAttribute("aria-controls",pop.id);
    f.classList.add("choiceSource");f.after(b);controls.set(f,b);
    b.onclick=()=>open(f,b);
    b.onkeydown=e=>{
      if(!["ArrowUp","ArrowDown"].includes(e.key))return;
      e.preventDefault();open(f,b);
    };
  }
  function position(){
    if(!anchor||!pop.matches(":popover-open"))return;
    const r=anchor.getBoundingClientRect(),width=document.documentElement.clientWidth;
    const below=innerHeight-r.bottom-15,above=r.top-15,down=below>=Math.min(390,pop.scrollHeight)||below>=above;
    pop.style.maxHeight=Math.max(130,down?below:above)+"px";
    pop.style.left=Math.max(8,Math.min(width-pop.offsetWidth-8,r.left))+"px";
    pop.style.top=(down?r.bottom+6:Math.max(6,r.top-pop.offsetHeight-6))+"px";
    pop.style.transformOrigin=down?"top left":"bottom left";
  }
  pop.addEventListener("beforetoggle",e=>{
    if((e as ToggleEvent).newState==="closed"){
      anchor?.setAttribute("aria-expanded","false");active=undefined;anchor=undefined;
      window.removeEventListener("resize",position);window.removeEventListener("scroll",position);
    }
  });
  function open(f:HTMLSelectElement,b:HTMLButtonElement){
    if(pop.matches(":popover-open"))pop.hidePopover();
    active=f;anchor=b;
    const title=titleOf(f),enc=title==="Boss"||title==="Encounter",roles=title==="Class";
    const choices:Choice[]=[];
    for(const [index,o] of [...f.options].entries()){
      if(o.hidden)continue;
      const v=o.value,group=title==="Metric"&&details[v]?category(v):undefined;
      const hint=o.dataset.hint??(group?details[v]:title==="Region"?regions[v]:undefined);
      choices.push({index,value:v,name:o.text,disabled:o.disabled,group,hint});
      if(roles&&f.hasAttribute("data-spec"))for(const spec of Object.keys(specs?.[v]??{}))
        choices.push({index,value:v,name:o.text,spec,disabled:o.disabled});
    }
    const duration=title==="Pull length",realm=title==="Realm",search=realm||(!duration&&choices.length>7);
    pop.className=enc?"encChoices":roles?"roleChoices":title==="Metric"?"metricChoices":"";
    pop.setAttribute("aria-label",title);
    pop.innerHTML='<header><strong>'+safe(title)+'</strong><button type="button" aria-label="Close choices">'+icon("close")+'</button></header>'+
      (search?'<label>'+icon("search")+'<input autocomplete="off" placeholder="Find '+safe(title.toLowerCase())+'…" aria-label="Filter choices"></label>':"")+
      '<div class="choiceList"></div>'+
      (duration?'<form><input type="number" aria-label="Minimum seconds" min="0" max="86400" step="1" required placeholder="Seconds"><button type="submit">Set minimum</button></form>':"");
    const list=pop.querySelector<HTMLElement>(".choiceList")!,input=pop.querySelector("input");
    const close=()=>{pop.hidePopover();b.focus({preventScroll:true});};
    pop.querySelector("button")!.onclick=close;
    function paint(){
      const q=input?.value.toLowerCase().trim()??"";
      if(realm){
        choices.length=0;
        for(const [index,o] of [...f.options].entries())choices.push({index,value:o.value,name:o.text,disabled:false});
      }
      let group="";
      const rows=choices.map((o,i)=>{
        const {name,spec,value:v,hint,disabled}=o;
        if(q&&!(name+" "+(spec??"")+" "+(hint??"")+" "+(o.group??"")).toLowerCase().includes(q))return "";
        const selected=f.selectedIndex===o.index&&(spec||"")===(f.dataset.spec||"");
        const head=o.group&&o.group!==group?'<h4>'+safe(group=o.group)+'</h4>':"";
        const label=spec?spec+" · "+name:name;
        const text=spec&&!q?"":'<span><b>'+safe(spec?label:name)+'</b>'+(hint?'<small>'+safe(hint)+'</small>':"")+'</span>';
        return head+'<button type="button" data-i="'+i+'" style="--tone:'+tone(f,v)+'" aria-label="'+safe(label)+'" title="'+safe(label)+'" aria-pressed="'+selected+'"'+
          (disabled?" disabled":"")+' class="'+(spec&&!q?"specPick":roles&&v&&!q?"classPick":"")+'">'+art(f,v,spec)+text+(selected&&!spec?icon("check"):"")+'</button>';
      }).join("");
      if(!rows&&realm&&q){
        list.innerHTML='<button type="button" data-realm>'+icon("search")+'<b>Use '+safe(q)+'</b></button>';
      }else list.innerHTML=rows||'<p>No matches</p>';
      list.classList.toggle("byClass",roles&&!q);
      list.scrollTop=0;
    }
    function choose(i:number){
      const o=choices[i];if(!o||o.disabled)return;
      close();
      if(f.selectedIndex===o.index&&(f.dataset.spec||"")===(o.spec||""))return;
      f.selectedIndex=o.index;
      if(f.hasAttribute("data-spec"))f.dataset.spec=o.spec??"";
      f.dispatchEvent(new Event("change",{bubbles:true}));sync();
    }
    list.onclick=e=>{
      if(realm&&input&&(e.target as Element).closest("[data-realm]")){
        const name=input.value.trim().slice(0,70),value=name.toLowerCase().replaceAll("'","").replace(/\s+/g,"-");
        if(!value)return;
        close();
        if(![...f.options].some(o=>o.value===value))f.add(new Option(name,value));
        f.value=value;f.dispatchEvent(new Event("change",{bubbles:true}));sync();return;
      }
      const item=(e.target as Element).closest<HTMLElement>("[data-i]");
      if(item)choose(+item.dataset.i!);
    };
    if(duration&&input){
      input.value=+f.value?f.value:"";
      pop.querySelector("form")!.onsubmit=e=>{
        e.preventDefault();
        const n=input.valueAsNumber;
        if(!Number.isSafeInteger(n)||n<0||n>86400)return;
        if(!choices.some(o=>o.value===String(n))){
          f.querySelector("[data-custom]")?.remove();
          const option=new Option(n+"s or longer",String(n));option.dataset.custom="";f.add(option);
        }
        close();f.value=String(n);f.dispatchEvent(new Event("change",{bubbles:true}));sync();
      };
    }else if(input){
      input.oninput=paint;
      if(realm){
        input.maxLength=70;
        const watch=new MutationObserver(paint);
        watch.observe(f,{childList:true});
        pop.addEventListener("beforetoggle",function stop(e){
          if((e as ToggleEvent).newState!=="closed")return;
          watch.disconnect();pop.removeEventListener("beforetoggle",stop);
        });
      }
    }
    pop.onkeydown=e=>{
      if(e.key==="Escape"){e.preventDefault();close();return;}
      if(duration&&e.target===input)return;
      const items=[...list.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      if(!items.length)return;
      if(e.key==="Enter"&&e.target===input){e.preventDefault();items[0].click();return;}
      if(e.target===input&&!["ArrowUp","ArrowDown"].includes(e.key))return;
      const i=items.indexOf(e.target as HTMLButtonElement);
      const next=({ArrowDown:i+1,ArrowRight:i+1,ArrowUp:i>0?i-1:items.length-1,ArrowLeft:i-1,Home:0,End:items.length-1} as Record<string,number>)[e.key];
      if(next!=null){e.preventDefault();items[(next+items.length)%items.length].focus();}
    };
    paint();b.setAttribute("aria-expanded","true");pop.showPopover();position();
    const picked=list.querySelector<HTMLButtonElement>('[aria-pressed=true]:enabled');
    (input??picked??list.querySelector("button:enabled") as HTMLButtonElement)?.focus({preventScroll:true});
    if(picked)list.scrollTop=Math.max(0,picked.offsetTop-list.clientHeight/2);
    window.addEventListener("resize",position);window.addEventListener("scroll",position);
  }
  const observer=new MutationObserver(changes=>{
    for(const change of changes)for(const el of change.addedNodes)if(el instanceof HTMLElement){
      if(el instanceof HTMLSelectElement)bind(el);
      else if(!el.closest(".choiceTrigger")&&el.childElementCount)el.querySelectorAll("select").forEach(bind);
    }
    sync();
  });
  observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","disabled","data-spec"]});
  root.querySelectorAll("select").forEach(bind);sync();
  root.addEventListener("change",sync);
}
