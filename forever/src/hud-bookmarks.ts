import {bookmarkTicks,mergeMarks,openNotebook,readNotebook,type Bookmark,type Viewpoint} from "./bookmarks.ts";
import {node,action} from "./hud-evidence-list.ts";
import {timecode} from "./hud-track.ts";
import type {Raid} from "./raid.ts";
import type {encounterTimeline} from "./hud-encounters.ts";

type Actions={time:()=>number;capture:()=>Viewpoint;jump:(fight:number,ms:number,view?:Viewpoint)=>void};
const stores=new Map<string,ReturnType<typeof openNotebook>>();
const id=()=>crypto.randomUUID();

export function bookmarks(root:HTMLElement,raid:Raid,fight:number,timeline:ReturnType<typeof encounterTimeline>,ops:Actions,signal:AbortSignal){
  const recording=raid.recording??"";
  let store=stores.get(recording);
  if(!store){
    store=openNotebook(recording,raid.chapters,{
      getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),
    });
    stores.set(recording,store);
  }else store.load();
  const data=store;
  const byId=new Map(raid.chapters.map(c=>[c.id,c]));
  const current=byId.get(fight)!;
  const get=(s:string)=>root.querySelector<HTMLElement>(s)!;
  const add=get(".markNow"),toggle=get(".markList"),ruler=get(".scrub");
  const strip=node("div","bookmarkTicks"),overview=node("div","overviewMarks");
  ruler.after(strip);get(".overviewWrap").append(overview);
  const win=node("section","notebook panel smoke");
  win.hidden=true;win.setAttribute("aria-label","Private bookmarks");
  win.innerHTML=`
    <div class="head"><b>Bookmarks</b><span class="sub">Private</span><span class="push"></span>
      <button class="more" aria-label="Bookmark files" title="Save a copy or import">•••</button>
      <button class="close" aria-label="Close bookmarks">×</button></div>
    <div class="bookFiles" hidden>
      <small>Copies include private notes, viewpoints and a recording identifier. No combat log or plan.</small>
      <div><button class="copyBook">Save a copy</button><button class="loadBook">Merge copy…</button>
      <input type="file" accept=".json,application/json" hidden></div></div>
    <div class="bookBar"><button class="newMark">+ Bookmark</button><button class="newView">+ Viewpoint</button></div>
    <div class="bookItems"></div>
    <div class="bookFoot"><span role="status"></span><button class="retry" hidden>Retry</button><button class="undoMark" hidden>Undo</button></div>`;
  const toast=node("button","markToast smoke");
  toast.hidden=true;root.append(win,toast);
  const el=<T extends HTMLElement=HTMLElement>(s:string)=>win.querySelector<T>(s)!;
  const list=el(".bookItems"),status=el(".bookFoot span"),files=el(".bookFiles");
  const retry=el(".retry"),undo=el(".undoMark");
  let edit="",notice="",timeout=0,deleted:Bookmark|undefined;
  const absolute=(b:Bookmark)=>byId.get(b.fight)!.start+b.ms;
  const title=(b:Bookmark)=>b.note.trim()||byId.get(b.fight)!.title;
  function feedback(){
    status.textContent=data.error||notice||(data.book.marks.length?"Saved locally · "+data.book.marks.length:"B to mark · Shift+B with view");
    status.classList.toggle("unsaved",!!data.error);
    undo.hidden=!deleted;retry.hidden=!data.error;
    toggle.classList.toggle("hasMarks",!!data.book.marks.length);
    toggle.classList.toggle("saveError",!!data.error);
    toggle.title=data.error||"Bookmarks · "+data.book.marks.length+" saved";
  }
  function save(msg=""){
    notice=msg;data.save();feedback();
  }
  function flash(message:string,open:()=>void){
    clearTimeout(timeout);toast.hidden=false;toast.textContent=message;
    toast.onclick=()=>{toast.hidden=true;open();};
    timeout=window.setTimeout(()=>toast.hidden=true,3200);
  }
  function jump(b:Bookmark,restore=false){
    try{
      ops.jump(b.fight,b.ms,restore?b.view:undefined);
      close();
    }catch(error){warn(error);}
  }
  function warn(error:unknown){
    notice=error instanceof Error?error.message:String(error);
    feedback();show();
  }
  function show(mark?:Bookmark,focus=false){
    toast.hidden=true;
    win.hidden=false;toggle.setAttribute("aria-pressed","true");
    win.dispatchEvent(new Event("revealTool"));
    edit=mark?.id??"";
    render();
    if(mark){
      const field=el<HTMLInputElement>(".markNote");
      field.scrollIntoView({block:"nearest"});
      if(focus){field.focus({preventScroll:true});field.select();}
    }
  }
  function close(){
    win.hidden=true;files.hidden=true;toggle.setAttribute("aria-pressed","false");
  }
  function render(){
    list.replaceChildren();
    const marks=data.book.marks.slice().sort((a,b)=>absolute(a)-absolute(b));
    let prior=-1;
    for(const b of marks){
      const c=byId.get(b.fight)!;
      if(prior!==c.id){
        const header=node("div","bookChapter",c.title+" · "+c.kind+" "+c.id);
        header.classList.toggle("here",c.id===fight);list.append(header);prior=c.id;
      }
      const row=node("div","bookRow");
      row.classList.toggle("editing",edit===b.id);
      const go=action("",()=>jump(b),"goMark");
      const summary=node("b","",b.note.trim()||(b.view?"Viewpoint":"Bookmark"));
      go.append(node("time","",timecode(b.ms)),summary);
      go.title="Go to "+timecode(b.ms)+" · "+title(b);
      go.disabled=!!c.reason;
      row.append(go);
      if(b.view){
        const view=action("Restore view",()=>jump(b,true),"restoreMark");
        view.title="Return to time, "+(b.view.overhead?"2D map":"3D camera")+", selection and time range";
        view.disabled=!!c.reason;row.append(view);
      }
      const editBtn=action(edit===b.id?"Done":"Edit",()=>{
        if(edit===b.id)show();else show(b,true);
      },"editMark");
      editBtn.setAttribute("aria-label",(edit===b.id?"Done editing":"Edit bookmark at")+" "+timecode(b.ms));
      row.append(editBtn);list.append(row);
      if(edit!==b.id)continue;
      const detail=node("div","bookDetail"),input=node("input","markNote");
      input.type="text";input.maxLength=500;input.placeholder="Add a private note…";
      input.setAttribute("aria-label","Bookmark note");input.value=b.note;
      input.oninput=()=>{
        b.note=input.value;summary.textContent=b.note.trim()||(b.view?"Viewpoint":"Bookmark");
        go.title="Go to "+timecode(b.ms)+" · "+title(b);
        save();paint();
      };
      input.onkeydown=e=>{
        if(e.key==="Enter"||e.key==="Escape"){e.preventDefault();e.stopPropagation();show();}
      };
      const tools=node("div","bookActions");
      if(b.fight===fight){
        const capture=action(b.view?"Update view":"Save view",()=>{
          b.view=ops.capture();save("View saved");show(b);paint();
        });
        capture.title="Attach current camera, selection and range to this time";
        const move=action("Move here",()=>{
          b.ms=localTime();save("Moved to playhead");show(b);paint();
        });
        move.title="Move time to the playhead and keep attached view";
        tools.append(capture,move);
      }
      if(b.view)tools.append(action("Detach",()=>{delete b.view;save();show(b);paint();}));
      tools.append(node("span","push"),action("Delete",()=>{
        deleted=b;data.book.marks=data.book.marks.filter(m=>m!==b);
        save("Bookmark deleted");show();paint();
      },"deleteMark"));
      detail.append(input,tools);
      if(c.reason)detail.append(node("small","",c.reason));
      list.append(detail);
    }
    if(!marks.length)list.append(node("div","bookEmpty","Mark a moment to find it again. A viewpoint also saves your camera, target and time range."));
    feedback();
  }
  function localTime(){return Math.max(0,Math.min(current.duration,Math.floor(ops.time())));}
  function drop(withView:boolean,quick=false){
    const b:Bookmark={id:id(),fight,ms:localTime(),note:"",view:withView?ops.capture():undefined};
    data.book.marks.push(b);save();paint();
    if(!quick||data.error){show(b,true);return;}
    if(!win.hidden){show(b);return;}
    flash((withView?"Viewpoint":"Bookmark")+" · "+timecode(b.ms)+"   Edit",()=>show(b,true));
  }
  const start=Math.min(...raid.chapters.map(c=>c.start));
  const duration=Math.max(...raid.chapters.map(c=>c.start+c.duration))-start;
  function paint(){
    strip.replaceChildren();overview.replaceChildren();
    if(!data.book.marks.length)return;
    const width=ruler.clientWidth;
    if(!width)return;
    for(const group of bookmarkTicks(data.book.marks,raid.chapters,abs=>timeline.x(abs-current.start),width)){
      const b=group.marks[0],many=group.marks.length>1;
      const pin=node("button","bookmarkTick",many?String(group.marks.length):"");
      pin.style.left=group.x+"px";
      const caption=many?group.marks.length+" bookmarks · Click to choose":title(b)+" · "+timecode(b.ms);
      pin.setAttribute("aria-label",caption);
      pin.title=caption+(many?"":" · Drag to move · Right-click to edit");
      pin.onpointerenter=e=>timeline.hint(e.clientX,caption.slice(0,64)+(caption.length>64?"…":""));
      pin.onfocus=()=>timeline.hint(pin.getBoundingClientRect().left,caption.slice(0,64));
      pin.onblur=timeline.hideHint;
      pin.onpointerleave=timeline.hideHint;
      pin.oncontextmenu=e=>{e.preventDefault();timeline.hideHint();show(b,true);};
      let moved=false;
      pin.onpointerdown=e=>{
        e.stopPropagation();moved=false;
        if(e.button||many)return;
        pin.setPointerCapture(e.pointerId);
        const rect=ruler.getBoundingClientRect(),c=byId.get(b.fight)!;
        let next=b.ms;
        pin.onpointermove=m=>{
          if(!moved&&Math.abs(m.clientX-e.clientX)<4)return;
          moved=true;
          const delta=timeline.length*(m.clientX-e.clientX)/rect.width;
          next=Math.max(0,Math.min(c.duration,Math.round(b.ms+delta)));
          pin.style.left=timeline.x(c.start+next-current.start)+"px";
          timeline.hint(m.clientX,timecode(next));
        };
        const release=(end:PointerEvent)=>{
          end.stopPropagation();pin.onpointermove=pin.onpointerup=pin.onpointercancel=pin.onlostpointercapture=null;
          timeline.hideHint();
          if(!moved)return;
          if(end.type==="pointerup"){
            b.ms=next;save("Moved to "+timecode(next));if(!win.hidden)render();
            if(data.error)show(b);
          }
          paint();
        };
        pin.onpointerup=pin.onpointercancel=pin.onlostpointercapture=release;
      };
      pin.onclick=e=>{
        e.stopPropagation();timeline.hideHint();
        if(moved)return;
        if(many)show(b);else jump(b);
      };
      strip.append(pin);
    }
    for(const group of bookmarkTicks(data.book.marks,raid.chapters,abs=>(abs-start)*width/duration,width)){
      const dot=node("i");dot.style.left=group.x+"px";overview.append(dot);
    }
  }
  function refresh(){
    data.load();deleted=undefined;notice="";
    paint();feedback();if(!win.hidden)render();
  }
  add.onclick=e=>drop(e.shiftKey);
  el(".newMark").onclick=()=>drop(false);
  el(".newView").onclick=()=>drop(true);
  toggle.onclick=()=>win.hidden?show():close();
  el(".close").onclick=close;
  el(".more").onclick=()=>{files.hidden=!files.hidden;};
  retry.onclick=()=>{if(data.dirty)save();else refresh();};
  undo.onclick=()=>{
    if(!deleted)return;
    const before=data.book.marks.length;
    data.book.marks=mergeMarks(data.book.marks,[deleted],id);deleted=undefined;
    save("Restored");paint();show(data.book.marks[before]);
  };
  el(".copyBook").onclick=()=>{
    const a=node("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(data.book)],{type:"application/json"}));
    a.download="Pull Fiction private bookmarks.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  const upload=el<HTMLInputElement>("input[type=file]");
  el(".loadBook").onclick=()=>upload.click();
  upload.onchange=async()=>{
    const file=upload.files?.[0];upload.value="";
    if(!file)return;
    try{
      if(file.size>5_000_000)throw Error("Bookmark file too large");
      const incoming=readNotebook(await file.text(),recording,raid.chapters);
      if(signal.aborted)return;
      const before=data.book.marks.length;
      data.book.marks=mergeMarks(data.book.marks,incoming.marks,id);
      deleted=undefined;
      const count=data.book.marks.length-before;
      save(count===1?"1 bookmark added":count+" bookmarks added");paint();show();
    }catch(err){if(!signal.aborted)warn(err);}
  };
  window.addEventListener("keydown",e=>{
    if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||root.classList.contains("clean"))return;
    if(e.key==="Escape"&&!win.hidden&&!(e.target instanceof HTMLInputElement)&&!(e.target instanceof HTMLSelectElement)){
      e.preventDefault();e.stopImmediatePropagation();close();return;
    }
    if(e.code!=="KeyB"||(e.target as Element)?.closest?.("input,textarea,select,[contenteditable=true]"))return;
    e.preventDefault();e.stopImmediatePropagation();drop(e.shiftKey,true);
  },{signal,capture:true});
  window.addEventListener("storage",e=>{if(e.key===data.key)refresh();},{signal});
  window.addEventListener("beforeunload",e=>{if(data.dirty)e.preventDefault();},{signal});
  signal.addEventListener("abort",()=>clearTimeout(timeout),{once:true});
  timeline.onChange(paint);
  feedback();
  return {warn,close};
}
