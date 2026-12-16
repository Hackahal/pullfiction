import {atTime} from "./hud-data.ts";
import {keyFor,type Channel} from "./hud-channels.ts";
import type {encounterTimeline} from "./hud-encounters.ts";
import {markerRule} from "./hud-timing.ts";
import {bossEntry,ruleForUnit,type Evidence,type Rule,type Window} from "./plan-timing.ts";
import {defaultLink} from "./plan-link.ts";

export type Source={rule:Rule;channel:Channel;at:number;el:HTMLElement};
export function linkEvents(root:HTMLElement,e:Evidence,timeline:ReturnType<typeof encounterTimeline>){
  const selector=".transport .tracks [data-track-key]";
  function source(target:Element,x:number,y:number):Source|undefined{
    const row=target.closest<HTMLElement>(selector);
    if(!row)return;
    const ch=timeline.tracks.visible.find(c=>keyFor(c)===row.dataset.trackKey);
    const el=target.closest<HTMLElement>("[data-clip-start],[data-event-at],canvas");
    if(!ch||!el)return;
    const {mode,actor=0,marks}=ch,d=el.dataset;
    const at=Number(d.clipStart??d.eventAt);
    const spell=Number(d.spell??ch.spell);
    const linked=(rule:Rule|undefined,time=at)=>rule?{rule:defaultLink(rule),at:time,channel:ch,el}:undefined;
    if(marks?.phase)return linked(marks.phase);
    if(marks?.marker)return d.clipEnd?linked(markerRule(marks.marker)):undefined;
    if(marks)return;
    if(mode==="trash"){
      const m=timeline.engagementAt(el,x,y);
      if(!m||m.fight!==e.scene.fight||m.boss)return;
      const entry=e.scene.units.find(u=>u.id===m.id&&u.instance===m.instance)?.entry;
      if(entry)return linked({title:m.name,trigger:{kind:"add",entry}},m.start-e.raid.chapters.find(c=>c.id===m.fight)!.start);
    }
    if(mode==="health"&&d.health){
      const entry=bossEntry(e,actor),box=el.getBoundingClientRect();
      const time=timeline.local((x-box.left)/box.width);
      const hp=e.stats.bosses.find(b=>b.id===actor)?.hp;
      const sample=hp&&atTime(hp,time);
      if(!entry||!sample||!sample[2]||time>e.scene.duration)return;
      const from=Math.max(1,Math.min(100,Math.ceil(100*sample[1]/sample[2])));
      return linked({title:"Boss health",trigger:{kind:"health",entry,from,to:0}},time);
    }
    if(mode==="death"){
      const player=e.stats.actors.find(a=>a.id===Number(d.unit??actor));
      if(player)return linked({title:player.name+" dies",trigger:{kind:"death",subject:{kind:"player",name:player.name}}});
    }
    if(mode==="cast"||mode==="channel"||mode==="buff"||mode==="debuff"){
      return linked(ruleForUnit(e,actor,spell,mode==="cast"&&!d.clipEnd?"release":mode));
    }
  }

  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  const path=document.createElementNS(svg.namespaceURI,"path");
  svg.classList.add("linkWire");svg.append(path);root.append(svg);
  function clear(){
    path.removeAttribute("d");
    for(const el of root.querySelectorAll(".eventMatch"))el.classList.remove("eventMatch");
  }
  function light(rule:Rule,from:HTMLElement,pointer?:MouseEvent,windows?:Window[]){
    clear();
    const t=rule.trigger;
    const a=from.getBoundingClientRect();
    let x=pointer?.clientX,y=pointer?.clientY,best=Infinity;
    for(const el of root.querySelectorAll<HTMLElement>(".transport .tracks :is([data-event-at],[data-clip-start])")){
      const other=source(el,0,0)?.rule;
      if(!other)continue;
      if(windows&&(rule.occurrence||rule.everyOther)){
        const time=Number(el.dataset.clipStart??el.dataset.eventAt);
        if(!windows.some(w=>Math.max(0,time-(rule.lead??0))===w.start))continue;
      }
      const k=other.trigger;
      if(rule.phase?other.phase!==rule.phase:other.phase||t.kind!==k.kind||
        "spell" in t&&(!("spell" in k)||t.spell!==k.spell)||
        "subject" in t&&("subject" in k&&JSON.stringify(t.subject)!==JSON.stringify(k.subject))||
        t.kind==="marker"&&k.kind==="marker"&&t.icon!==k.icon)continue;
      el.classList.add("eventMatch");
      const span=el.dataset.eventAt&&el.dataset.clipEnd?el.nextElementSibling:undefined;
      const focus=span?.tagName==="I"?span:el.querySelector("img")??el;
      const b=focus.getBoundingClientRect(),clip=el.closest(".tracks")!.getBoundingClientRect();
      const distance=Math.abs(a.x+a.width/2-b.x-b.width/2);
      if(!pointer&&b.y>=clip.top-1&&b.bottom<=clip.bottom+1&&distance<best){
        best=distance;x=b.x+b.width/2;y=b.bottom;
      }
    }
    if(x===undefined||y===undefined)return;
    wire(from,x,y);
  }
  function wire(from:HTMLElement,x:number,y:number){
    const a=from.getBoundingClientRect();
    const left=a.x+a.width/2,top=a.y+a.height/2,mid=(top+y)/2;
    path.setAttribute("d","M"+left+" "+top+" C"+left+" "+mid+" "+x+" "+mid+" "+x+" "+y);
  }
  function aim(on:boolean){
    root.classList.toggle("aimingLink",on);
    if(on)for(const el of root.querySelectorAll<HTMLElement>(selector+" :is([data-event-at],[data-clip-start],canvas)")){
      if(el.matches(".trashLane canvas,[data-health]")||source(el,0,0))el.classList.add("eventTarget");
    }
    if(!on){clear();for(const el of root.querySelectorAll(".eventTarget"))el.classList.remove("eventTarget");}
  }
  return {source,light,wire,clear,aim,dispose(){aim(false);svg.remove();}};
}
