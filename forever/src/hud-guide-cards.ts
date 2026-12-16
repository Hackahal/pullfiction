import type {TeachingStep} from "./plan-steps.ts";
import type {Layer} from "./plan-document.ts";
import type {SpellInfo} from "./hud-combat.ts";

export function guideCards(root:HTMLElement,boss:string,spell:(id:number)=>SpellInfo|undefined,select:(i:number)=>void){
  const rail=document.createElement("nav");
  rail.hidden=true;rail.className="guideRail";rail.setAttribute("aria-label","Walkthrough steps");
  rail.innerHTML='<section class="smoke"><small>WALKTHROUGH</small><strong></strong></section><div></div>';
  rail.querySelector("strong")!.textContent=boss;
  root.append(rail);
  const list=rail.querySelector("div")!;
  let selected:HTMLButtonElement|undefined;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  let meter:HTMLElement|undefined,previous=-1;
  function open(steps:TeachingStep[],layers:Layer[]){
    selected=undefined;meter=undefined;
    list.replaceChildren(...steps.map((step,i)=>{
      const card=document.createElement("button");
      card.className="smoke";
      const t=step.cue===undefined?undefined:layers[step.cue].rule.trigger;
      const info=t&&"spell" in t?spell(t.spell):undefined;
      card.innerHTML='<i></i><span><b></b><small></small><em></em></span><sup></sup><u></u>';
      card.querySelector("sup")!.textContent=String(i+1).padStart(2,"0");
      const icon=card.querySelector("i")!;
      if(info?.icon){
        const art=document.createElement("img");
        art.src="/icon/"+info.icon+".png";art.alt="";art.title=info.name;
        icon.append(art);
      }else{
        const paths=t?.kind==="add"?"M3 4l5 5m-5 0h5V4m13 0-5 5m0-5v5h5M3 20l5-5m0 5v-5H3m18 5-5-5m5 0h-5v5M10 12h4":
          "M3 19l6-3 6 3 6-3V5l-6 3-6-3-6 3zM9 5v11m6-8v11";
        icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths+'"/></svg>';
      }
      const last=step.through===undefined?undefined:layers[step.through].rule.trigger;
      const finish=last&&"spell" in last?spell(last.spell):undefined;
      if(finish?.icon&&finish.icon!==info?.icon){
        const art=document.createElement("img");
        art.src="/icon/"+finish.icon+".png";art.alt="";art.title=finish.name;art.className="followUpSpell";
        icon.append(art);
      }
      card.querySelector("b")!.textContent=step.title;
      card.querySelector("small")!.textContent=step.instruction;
      card.setAttribute("aria-label","Step "+(i+1)+" · "+step.title);
      card.onclick=()=>select(i);
      return card;
    }));
    rail.hidden=false;
  }
  function focus(index:number){
    const card=list.children[index] as HTMLButtonElement|undefined;
    if(card===selected)return;
    const animate=!!selected&&!reduced.matches&&list.childElementCount<=24;
    const before=animate?Array.from(list.children,el=>el.getBoundingClientRect().top):[];
    selected?.removeAttribute("aria-current");
    selected=card;meter=card?.querySelector("u")??undefined;previous=-1;
    if(card){
      card.setAttribute("aria-current","step");
      const top=card.offsetTop,bottom=top+card.offsetHeight;
      if(top<list.scrollTop||bottom>list.scrollTop+list.clientHeight)
        list.scrollTop=Math.max(0,top-12);
    }
    if(animate){
      const after=Array.from(list.children,el=>el.getBoundingClientRect().top);
      before.forEach((y,i)=>{
        const dy=y-after[i];
        if(Math.abs(dy)>1&&Math.abs(dy)<260)
          list.children[i].animate([{transform:"translateY("+dy+"px)"},{transform:"translateY(0)"}],
            {duration:290,easing:"cubic-bezier(.18,.75,.22,1)"});
      });
    }
  }
  function progress(fraction:number){
    if(!meter)return;
    const value=Math.round(Math.max(0,Math.min(1,fraction))*500);
    if(value!==previous)meter.style.transform="scaleX("+value/500+")";
    previous=value;
  }
  return {open,focus,progress,close(){rail.hidden=true;},status(text:string){
    const line=selected?.querySelector("em");
    if(line&&line.textContent!==text)line.textContent=text;
  }};
}
