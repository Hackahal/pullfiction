import type {Strategy} from "./plan-document.ts";
import {handout} from "./plan-handout.ts";
import {ruleLabel} from "./hud-timing.ts";

export function handoutPreview(parent:HTMLElement,source:()=>Strategy,roster:string[],back:()=>void){
  const pane=document.createElement("section");pane.className="handout";pane.hidden=true;
  pane.innerHTML=`
    <b>Steps to share</b><div class="stepLayers"></div>
    <label><input type="checkbox" checked>Replace known names with slots</label>
    <small>Check the text for nicknames and private details. Includes every drawing on the chosen layers.</small>
    <div class="recipient"></div>
    <small>Excludes private notes, comments, replay, bookmarks and game files. Downloads cannot be revoked.</small>
    <div class="stepActions"><button>Back</button><button class="accent">Download plan</button></div>`;
  parent.append(pane);
  const items=pane.querySelector<HTMLElement>(".stepLayers")!,preview=pane.querySelector<HTMLElement>(".recipient")!;
  const redact=pane.querySelector("input")!,[cancel,download]=pane.querySelectorAll("button");
  cancel.onclick=back;redact.onchange=paint;
  const selected=new Set<number>();
  function paint(){
    preview.replaceChildren();download.disabled=true;download.onclick=null;
    function line(tag:string,text:string){
      const el=document.createElement(tag);el.textContent=text;preview.append(el);
      return el;
    }
    try{
      const {doc,raw,names,redacted}=handout(source(),selected,redact.checked,roster);
      line("small","Recipient preview");
      line("b",doc.name+" · "+doc.layers.length+(doc.layers.length===1?" layer":" layers"));
      if(redacted)line("div","Replaced "+redacted+(redacted===1?" known name":" known names"));
      if(names.length)line("div","Includes names · "+names.join(", ")).className="sensitive";
      for(const [i,s] of doc.steps!.entries()){
        line("b",(i+1)+" · "+s.title+(s.frame?" · "+("eye" in s.frame?"3D":"2D"):""));
        if(s.instruction)line("div",s.instruction);
        line("small",s.layers.map(n=>doc.layers[n].name+(s.cue===n?" (cue)":s.through===n?" (play through)":"")).join(", ")||"Instruction only");
      }
      for(const l of doc.layers){
        const detail=line("details","");
        const label=document.createElement("summary");
        label.textContent=l.name+" · "+l.marks.length+(l.marks.length===1?" drawing":" drawings");
        const list=document.createElement("div");
        list.textContent=ruleLabel(l.rule);
        detail.append(label,list);
        for(const m of l.marks){
          const who=m.assignment?.who;
          const text=[who&&("name" in who?who.name:who.kind),m.note].filter(Boolean).join(" · ");
          if(text){const row=document.createElement("div");row.textContent=text;detail.append(row);}
        }
      }
      download.disabled=false;
      download.onclick=()=>{
        const a=document.createElement("a");
        a.href=URL.createObjectURL(new Blob([raw],{type:"application/json"}));
        a.download="Raid plan "+doc.encounter+".forever.json";
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
      };
    }catch(error){line("div",error instanceof Error?error.message:"Unable to prepare plan").className="sensitive";}
  }
  return {
    close(){pane.hidden=true;preview.replaceChildren();download.onclick=null;},
    open(){
      items.replaceChildren();selected.clear();redact.checked=true;
      for(const [i,s] of (source().steps??[]).entries()){
        const label=document.createElement("label"),box=document.createElement("input");
        box.type="checkbox";box.checked=true;selected.add(i);
        box.onchange=()=>{if(box.checked)selected.add(i);else selected.delete(i);paint();};
        label.append(box,(i+1)+" · "+s.title);items.append(label);
      }
      pane.hidden=false;paint();
    }
  };
}
