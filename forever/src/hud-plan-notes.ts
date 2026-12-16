import type {Layer,Mark} from "./plan-document.ts";
import {node,action} from "./hud-evidence-list.ts";
import {noteIndex,subject,storeNotes,noteLimit,commentLimit,threadLimit,authorLimit,type PlanComment} from "./plan-notes.ts";

type Options={
  layers:()=>Layer[];badge:(m:Mark)=>HTMLElement;save:(history:boolean)=>boolean;
  locate:(layer:Layer,mark:Mark)=>void;changed:(mark:Mark)=>void;
};
export const bubble='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h14v11H9l-5 4v-4H3zM6 7h8M6 10h5"/></svg>';
export function planNotes(root:HTMLElement,signal:AbortSignal,trigger:HTMLButtonElement,ops:Options){
  const panel=node("section","smoke planNotes"),head=node("div","head"),body=node("div","noteBody");
  const title=node("b","","Private notes"),back=action("All",browse),dismiss=action("×",close,"close");
  dismiss.setAttribute("aria-label","Close private notes");back.title="Browse notes on every layer";
  head.append(title,node("span","push"),back,dismiss);
  panel.append(head,body);panel.hidden=true;root.append(panel);
  const sizes=new ResizeObserver(([entry])=>{
    const w=entry.borderBoxSize[0].inlineSize;
    if(w>0)root.style.setProperty("--notes-width",Math.ceil(w)+"px");
  });
  sizes.observe(panel);
  signal.addEventListener("abort",()=>sizes.disconnect(),{once:true});
  const scope=node("small","notePrivacy","Hidden in Present and Share. Saved in full backups.");
  const drafts=new WeakMap<Mark,string>();
  let current:Mark|undefined,selection:Mark|undefined,owner:Layer|undefined;
  let author="",query="",openOnly=false,flush:(()=>void)|undefined;
  let readOnly=false,refreshIdentity:(()=>void)|undefined;
  function sync(){
    const n=selection?.privateNotes;
    trigger.hidden=!selection;
    trigger.classList.toggle("hasNotes",!!n);
    trigger.setAttribute("aria-pressed",String(!!selection&&!panel.hidden&&selection===current));
    trigger.title="Private notes"+(n?.comments.length?" · "+n.comments.filter(c=>!c.resolved).length+" open":"");
  }
  function show(){
    panel.hidden=false;panel.dispatchEvent(new Event("revealTool"));sync();
  }
  function clear(){
    flush?.();flush=undefined;
    current=undefined;owner=undefined;refreshIdentity=undefined;
    body.replaceChildren();
  }
  function close(){
    clear();panel.hidden=true;sync();
  }
  function caption(row:HTMLElement,layer:Layer,mark:Mark,n:number){
    row.title=subject(mark)+" · "+layer.name;
    row.querySelector("b")!.textContent=subject(mark);
    row.querySelector("small")!.textContent=layer.name+" · #"+n+(layer.locked?" · Locked":"");
  }
  function identity(layer:Layer,mark:Mark,n:number){
    const row=node("div","noteIdentity"),copy=node("div");
    if(mark.marker||mark.stamp)row.append(ops.badge(mark));
    copy.append(node("b"),node("small"));row.append(copy);caption(row,layer,mark,n);
    return row;
  }
  function browse(){
    clear();back.hidden=true;
    const search=node("input"),filter=action("Open",()=>{openOnly=!openOnly;paint();});
    search.type="search";search.placeholder="Search notes, names or layers";
    search.setAttribute("aria-label","Find private notes");search.value=query;
    filter.title="Only drawings with unresolved comments";
    const line=node("div","noteLine"),list=node("div","noteIndex");
    function paint(){
      filter.setAttribute("aria-pressed",String(openOnly));list.replaceChildren();
      for(const row of noteIndex(ops.layers(),query,openOnly)){
        const {layer,mark,number,open,preview}=row;
        const button=action("",()=>detail(layer,mark),"noteResult");
        const identityRow=identity(layer,mark,number);
        if(open)identityRow.append(node("strong","",open+" open"));
        button.append(identityRow,node("span","",preview));list.append(button);
      }
      if(!list.childElementCount)list.append(node("p","",query||openOnly?"No matching notes.":"Select a drawing and click the speech bubble to add a private note."));
    }
    search.oninput=()=>{query=search.value;paint();};
    line.append(search,filter);body.append(line,list,scope);show();paint();
  }
  function detail(layer:Layer,mark:Mark){
    clear();current=mark;owner=layer;back.hidden=false;
    const locked=readOnly=!!layer.locked;
    const identityRow=identity(layer,mark,layer.marks.indexOf(mark)+1);
    if(!locked){
      const locate=action("Select",()=>ops.locate(layer,mark));
      identityRow.append(locate);
    }
    refreshIdentity=()=>{
      caption(identityRow,layer,mark,layer.marks.indexOf(mark)+1);
      const locate=identityRow.querySelector("button");
      if(locate){
        locate.disabled=!layer.visible;
        locate.title=layer.visible?"Select this drawing in the plan":"Layer hidden";
      }
    };
    refreshIdentity();
    const note=node("textarea"),status=node("small","noteStatus"),main=node("div","noteThread");
    const list=node("div","noteMessages"),heading=node("div","noteLine");
    note.setAttribute("aria-label","Private note");note.placeholder="Private note about this drawing…";
    note.maxLength=noteLimit;note.value=mark.privateNotes?.text??"";note.readOnly=locked;
    const count=node("b");
    heading.append(count,status);
    main.append(note,heading,list);body.append(identityRow,main);
    const composer=node("div","noteComposer"),name=node("input"),reply=node("textarea");
    name.placeholder="Your name (optional)";name.setAttribute("aria-label","Comment author");
    name.value=author;name.maxLength=authorLimit;name.autocomplete="off";
    name.oninput=()=>author=name.value;
    reply.setAttribute("aria-label","New private comment");reply.placeholder="Add a private comment…";
    reply.value=drafts.get(mark)??"";reply.maxLength=commentLimit;
    const post=action("Add comment",submit,"addComment");
    post.title="Add comment · Ctrl Enter";
    const controls=node("div","noteLine");controls.append(name,post);
    composer.append(reply,controls);
    if(!locked)body.append(composer);
    body.append(scope);
    const messages=()=>mark.privateNotes?.comments??[];
    let timer:number|undefined,group=false;
    function saved(history:boolean){
      ops.changed(mark);
      const ok=ops.save(history);
      status.textContent=ok?"Saved":"Session only · save failed";status.classList.toggle("error",!ok);sync();
    }
    function commit(){
      if(timer===undefined)return;
      window.clearTimeout(timer);timer=undefined;saved(!group);group=true;
    }
    flush=commit;
    note.oninput=()=>{
      if(locked)return;
      storeNotes(mark,note.value,messages());
      status.textContent="Saving…";sync();window.clearTimeout(timer);
      timer=window.setTimeout(commit,350);
    };
    note.onblur=()=>{commit();group=false;};
    function change(next:PlanComment[]){
      commit();storeNotes(mark,note.value,next);saved(true);paint();
    }
    function ready(){
      const full=messages().length>=threadLimit;
      post.disabled=!reply.value.trim()||full;
      post.textContent=full?"Thread full":"Add comment";
    }
    function submit(){
      if(locked||post.disabled)return;
      const text=reply.value.trim();
      if(!text)return;
      reply.value="";drafts.delete(mark);
      change([...messages(),{text,author:author.trim()||"Local editor",at:Date.now()}]);
      main.scrollTop=main.scrollHeight;reply.focus();
    }
    reply.oninput=()=>{drafts.set(mark,reply.value);ready();};
    reply.onkeydown=e=>{
      if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();submit();}
    };
    function paint(){
      const all=messages(),open=all.filter(c=>!c.resolved).length;
      count.textContent="Comments"+(all.length?" · "+open+" open":"");
      list.replaceChildren();ready();
      for(const c of all){
        const row=node("article"),meta=node("div","noteLine"),time=node("time");
        const at=new Date(c.at);
        time.dateTime=at.toISOString();time.title=at.toLocaleString();
        time.textContent=at.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
        const who=node("b","",c.author);who.title=c.author;
        meta.append(who,time);row.append(meta,node("p","",c.text));
        row.classList.toggle("resolved",!!c.resolved);
        if(!locked){
          const actions=node("div","noteActions");
          actions.append(action(c.resolved?"Reopen":"Resolve",()=>change(all.map(m=>m===c?{...m,resolved:!m.resolved}:m))),
            action("Delete",()=>change(all.filter(m=>m!==c))));
          actions.lastElementChild!.setAttribute("aria-label","Delete comment by "+c.author);
          row.append(actions);
        }else if(c.resolved)row.append(node("small","","Resolved"));
        list.append(row);
      }
    }
    show();paint();
  }
  trigger.onclick=()=>{
    if(!selection)return;
    if(current===selection&&!panel.hidden){close();return;}
    const layer=ops.layers().find(l=>l.marks.includes(selection!));
    if(layer)detail(layer,selection);
  };
  panel.onkeydown=e=>{if(e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLInputElement)e.stopPropagation();};
  window.addEventListener("keydown",e=>{
    if(panel.hidden||e.key!=="Escape"||e.isComposing||!panel.contains(e.target as Node))return;
    e.preventDefault();e.stopImmediatePropagation();close();
  },{signal,capture:true});
  window.addEventListener("pagehide",()=>flush?.(),{signal});
  signal.addEventListener("abort",close,{once:true});
  return {close,browse,detail,rename(){refreshIdentity?.();},select(mark?:Mark){
    selection=mark;sync();
    if(panel.hidden)return;
    if(!current||!owner||!ops.layers().includes(owner)||!owner.marks.includes(current)){
      browse();return;
    }
    if(readOnly!==!!owner.locked){detail(owner,current);return;}
    if(mark&&mark!==current){
      const layer=ops.layers().find(l=>l.marks.includes(mark));
      if(layer)detail(layer,mark);
    }else refreshIdentity?.();
  }};
}
