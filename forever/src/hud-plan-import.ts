import {legacyInput,previewPages,type Destination} from "./plan-legacy.ts";
import {readStrategy,type Strategy} from "./plan-document.ts";

export function savePlanFile(value:unknown,name:string){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify(value)],{type:"application/json"}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}

// Stage both writes before changing the editor. Restore the earlier recovery
// slot on quota failure so a failed import never replaces either good copy.
export function storeImport(storage:Pick<Storage,"getItem"|"setItem"|"removeItem">,key:string,current:string,next:string){
  const slot=key+".backup";
  const backup=storage.getItem(slot);
  storage.setItem(slot,current);
  try{storage.setItem(key,next);}
  catch(error){
    if(backup===null)storage.removeItem(slot);
    else storage.setItem(slot,backup);
    throw error;
  }
}

export async function openPlanFile(file:File,dest:Destination){
  if(file.size>150000000)throw Error("Project exceeds 150 MB");
  const raw=await file.text();
  let data;
  try{data=JSON.parse(raw);}catch{throw Error("Unreadable JSON · current plan kept");}
  if(file.size>8000000&&data?.format!=="pullfiction.project")throw Error("Plan exceeds 8 MB");
  if(data?.version===3&&data.format!=="pullfiction.project")return {doc:readStrategy(raw,dest.map,dest.encounter)};
  const input=await legacyInput(data,dest);
  return {input,...previewPages(input,dest)};
}

export function previewImport(root:HTMLElement,signal:AbortSignal,title:string,
  result:Extract<Awaited<ReturnType<typeof openPlanFile>>,{input:object}>,load:(doc:Strategy)=>void){
  const {input,pages,convert}=result;
  const dialog=document.createElement("dialog");dialog.className="importPages smoke";
  dialog.innerHTML=`<header>Import a copy <button aria-label="Cancel import">×</button></header>
    <strong></strong><p></p><section><b></b><button>All</button><button>None</button></section>
    <div class="pageList"></div>
    <small>Positions become tokens. Drawings use the current palette and terrain. Private copies keep the original plan with all pages, notes and actor details. The replay stays in the source file.</small>
    <footer><span role="status"></span><button>Import selected</button></footer>`;
  const [cancel,all,none,accept]=dialog.querySelectorAll("button");
  const count=dialog.querySelector("b")!,status=dialog.querySelector("span")!,list=dialog.querySelector(".pageList")!;
  dialog.querySelector("strong")!.textContent=input.plan.name+" → "+title;
  dialog.querySelector("p")!.textContent=input.message;
  const chosen=new Set<string>();
  const boxes=pages.map(p=>{
    const row=document.createElement("label"),box=document.createElement("input"),body=document.createElement("div");
    box.type="checkbox";box.checked=p.selected;
    if(box.checked)chosen.add(p.page.id);
    box.onchange=()=>{if(box.checked)chosen.add(p.page.id);else chosen.delete(p.page.id);update();};
    const name=document.createElement("b"),detail=document.createElement("small");
    name.textContent=p.title;
    detail.textContent=p.count+(p.count===1?" object":" objects")+" · "+p.timing+(p.layers.every(l=>!l.visible)?" · Hidden":"");
    body.append(name,detail);
    if(p.warnings.length||p.page.notes){
      const warning=document.createElement("small");warning.className="warning";
      warning.textContent=p.warnings.join(" · ");body.append(warning);
      if(p.page.notes){
        const note=document.createElement("small");note.textContent=p.page.notes;body.append(note);
      }
    }
    row.append(box,body);list.append(row);return box;
  });
  function update(){
    count.textContent=chosen.size+" of "+pages.length+" pages";
    const n=pages.reduce((total,p)=>total+(chosen.has(p.page.id)?p.layers.length:0),0);
    status.textContent=n>256?"Select fewer pages · 256 layer limit":n+(n===1?" layer":" layers")+" · Current plan backed up on import";
    accept.disabled=!n||n>256;none.disabled=!chosen.size;all.disabled=chosen.size===pages.length;
  }
  function toggle(checked:boolean){
    boxes.forEach((box,i)=>{box.checked=checked;if(checked)chosen.add(pages[i].page.id);else chosen.delete(pages[i].page.id);});
    update();
  }
  all.onclick=()=>toggle(true);none.onclick=()=>toggle(false);
  accept.onclick=()=>{
    try{load(convert(chosen));dialog.close();}
    catch(error){status.textContent=error instanceof Error?error.message:"Could not import";}
  };
  const dismiss=()=>dialog.close();
  signal.addEventListener("abort",dismiss,{once:true});
  cancel.onclick=dismiss;
  dialog.onclose=()=>{signal.removeEventListener("abort",dismiss);dialog.remove();};
  dialog.onkeydown=e=>e.stopPropagation();
  update();root.append(dialog);dialog.showModal();
}
