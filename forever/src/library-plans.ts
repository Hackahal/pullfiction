import {isRaid,raidIndex,readFile,readRaid,saveRaid,type RaidPlan,type PlanFile} from "./raid-plans.ts";
import {icon,landscape} from "./library-art.ts";
import {addDraft,baseKey,chooseDefault,currentDraft,planSearch,details,facts,listDrafts,orderPlans,organize,saveDraft,type FileRow} from "./plan-catalog.ts";
import {newLayer,readStrategy,type Strategy} from "./plan-document.ts";
import {planPreview} from "./plan-preview.ts";
import {decodePlan,encodePlan,shareCopy} from "./plan-links.ts";
import {savePlanFile} from "./hud-plan-import.ts";
import type {Room} from "./library-data.ts";
import {guideKey} from "./hyjal-guide.ts";

type Raid={id:number;name:string;bosses:number[]};
type Art={portrait:(id:number)=>string;safe:(v:unknown)=>string;roomURL:(id:number)=>string;guideLink:(id:number)=>string;notify:(msg:string)=>void};
type Post={id:string;doc:PlanFile;posted:number;source?:string;vote?:number;views?:number;saved?:boolean;version:number};
type Item=FileRow&{info:ReturnType<typeof facts>;post?:Post;book?:RaidPlan};
const catalog="forever.plan.shelf.v1",postKey="forever.plan.public.v1.";
const count=(n:number,s:string)=>n+" "+s+(n===1?"":"s");
const date=(n?:number)=>n?new Date(n).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}):"Unknown";
function displayDate(n?:number){
  if(!n)return "Unknown";
  const d=new Date(n);
  if(d.getFullYear()!==new Date().getFullYear())return date(n);
  const day=date(n)===date(Date.now())?"Today":d.toLocaleDateString(undefined,{month:"short",day:"numeric"});
  return day+" · "+d.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
}
const stamp=(n?:number)=>n?new Date(n).toLocaleString():"No timestamp in original file";
const result=(e:unknown)=>e instanceof Error?e.message:String(e);
export function fileURL(row:FileRow,{guideLink,roomURL}:Pick<Art,"guideLink"|"roomURL">){
  return row.guide?guideLink(row.room.encounter)+"&opening=edit":roomURL(row.room.encounter)+"&draft="+encodeURIComponent(row.key);
}
export function planShelf(root:HTMLElement,rooms:Room[],raids:Raid[],art:Art,signal:AbortSignal,route?:string,payload?:string){
  const {portrait,safe}=art,store=localStorage;
  function notify(message:string){
    if(!modal.open)return art.notify(message);
    modal.querySelector('[role="alert"]')?.remove();
    modal.querySelector(".modalInner")?.insertAdjacentHTML("afterbegin",'<p role="alert">'+safe(message)+'</p>');
  }
  const $=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s)!;
  const raidFor=(r:Room)=>raids.find(a=>a.bosses.includes(r.encounter))!;
  const link=(r:FileRow)=>fileURL(r,art);
  const target='target="_blank" rel="opener"';
  const btn=(act:string,label:string,glyph="",cls="")=>`<button type="button" class="${cls}" data-action="${act}">${glyph?icon(glyph):""}${safe(label)}</button>`;
  const square=(act:string,label:string,glyph:string)=>`<button type="button" data-action="${act}" aria-label="${safe(label)}" title="${safe(label)}">${icon(glyph)}</button>`;
  const option=(value:string|number,text:string)=>`<option value="${safe(value)}">${safe(text)}</option>`;
  const field=(title:string,id:string,contents:string)=>`<select aria-label="${title}" id="${id}">${contents}</select>`;
  const currentRaid=raids.find(a=>a.id===Number(route));
  let kind="all";
  let publicView=route==="discover",scope="all",collection="",query="",raid=currentRaid?.id??0,boss=0,sort=publicView?"likes":"edited",volume="",period="";
  let files:Item[]=[],posts:Item[]=[],folders:string[]=[],bad:ReturnType<typeof listDrafts>["unreadable"]=[];
  function raidItem(key:string,book:RaidPlan,post?:Post):Item{
    const zone=raids.find(r=>r.id===book.raid);
    const members=book.sections.map(s=>rooms.find(r=>r.map===s.map&&r.encounter===s.encounter));
    if(!zone||!members.length||members.some(r=>!r||!zone.bosses.includes(r.encounter)))throw Error("Unsupported encounter in raid plan.");
    // The catalog row aggregates metrics only. Editor links always target one section.
    const doc={...book.sections[0],name:book.name,layers:book.sections.flatMap(s=>s.layers),steps:book.sections.flatMap(s=>s.steps??[])};
    const info=facts(doc);
    info.words+=" "+[...members.map(r=>r!.name),...book.sections.map(s=>s.name)].join(" ").toLowerCase();
    return {key,book,room:members[0]!,doc,info,guide:false,post,meta:post?{edited:post.posted}:details(store,key)};
  }
  function bossName(id:number){return rooms.find(r=>r.encounter===id)?.name??String(id);}
  function mosaic(book:RaidPlan){
    const sample=book.sections.slice().sort((a,b)=>Number(b.layers.some(l=>l.marks.length))-Number(a.layers.some(l=>l.marks.length))).slice(0,4);
    return '<span class="raidMosaic">'+sample.map(s=>'<span>'+ (s.layers.some(l=>l.marks.length)?paper(s):portrait(s.encounter))+'</span>').join("")+'</span>';
  }
  function raidView(x:Item,active?:number){
    const book=x.book!,zone=raidFor(x.room);
    const doc=book.sections.find(s=>s.encounter===active)??book.sections[0];
    const canEdit=!x.post&&!x.meta.trash;
    dialog(book.name,`<div class="bigPlan"><div class="fileEncounter">${icon("layers")} Whole raid · ${zone.name} · ${book.sections.length} of ${zone.bosses.length} bosses</div>
      <div class="raidPages"><div>${zone.bosses.map(id=>{
        const page=book.sections.find(d=>d.encounter===id);
        return `<button data-action="section" data-id="${id}" aria-pressed="${doc.encounter===id}" ${page?"":"disabled"}>${portrait(id)}<span>${safe(bossName(id))}<small>${page?count(facts(page).elements,"element"):"Unassigned"}</small></span></button>`;
      }).join("")}</div><section>${paper(doc)}<h3>${safe(doc.name)}</h3>
      <div class="layerNames">${doc.layers.map(l=>`<span>${safe(l.name)} · ${l.marks.length}</span>`).join("")}</div>
      ${canEdit?`<a class="gold" data-action="edit" href="${art.roomURL(doc.encounter)}&book=${encodeURIComponent(x.key)}" ${target}>Edit encounter ${icon("edit")}</a>`:""}</section></div>
      ${metrics(x)}${x.post?votes(x.post):""}
      <div class="modalActions">${canEdit?btn("configure","Manage bosses","layers","soft")+btn("share","Share","share","soft")+btn("logs","Use with logs","logs","gold"):x.post?btn("remix","Make a copy","plus","gold")+btn("bookmark",x.post.saved?"Unsave":"Save","save","soft"):btn("restore","Restore","back","gold")}</div></div>`,x);
  }
  function configure(zone:Raid,x?:Item){
    const selected=new Map(x?.book?.sections.map(s=>[s.encounter,s]));
    const relevant=zone.bosses.filter(id=>rooms.some(r=>r.encounter===id));
    const choices=(id:number)=>personal().filter(p=>!p.book&&p.room.encounter===id).sort((a,b)=>orderPlans(a,b,"edited"));
    dialog(x?"Manage bosses":"New raid plan",`<form class="raidSetup">
      <input aria-label="Raid plan name" required maxlength="256" value="${safe(x?.doc.name??zone.name)}">
      <p>${zone.name} · Each section is an independent copy. Unassigned bosses won’t show a plan during replay.</p>
      <div class="setupTools"><b></b>${relevant.some(id=>choices(id).length)?btn("fill","Use latest saves","layers","soft"):""}${btn("blankAll","Fill gaps with blanks","plus","soft")}</div>
      <div class="setupRows"></div><div class="modalActions"><button type="submit" class="gold">${x?"Save changes":"Create raid plan"}</button></div></form>`,x);
    const form=modal.querySelector("form")!,rows=$(".setupRows");
    const blank=(id:number):Strategy=>({name:bossName(id),map:rooms.find(r=>r.encounter===id)!.map,encounter:id,version:3,layers:[newLayer("Positions")]});
    function render(){
      form.querySelector("b")!.textContent=selected.size+" of "+relevant.length+" bosses";
      form.querySelector("button[type=submit]")!.toggleAttribute("disabled",!selected.size);
      rows.innerHTML=relevant.map(id=>{
        const current=selected.get(id);
        return `<div><div>${portrait(id)}<b>${safe(bossName(id))}</b>
          <button type="button" class="pagePick" data-pick="${id}">${current?safe(current.name)+" · "+count(facts(current).elements,"element"):"Add encounter"}${icon(current?"down":"plus")}</button>
          ${current?`<button type="button" data-clear="${id}" aria-label="Remove ${safe(bossName(id))}">${icon("close")}</button>`:""}</div></div>`;
      }).join("");
    }
    form.onclick=e=>{
      const b=(e.target as Element).closest("button");if(!b||b.type==="submit")return;
      e.stopPropagation();
      const {pick,clear,action}=b.dataset;
      if(pick){
        const id=+pick,parent=b.parentElement!.parentElement!,open=parent.querySelector(".sectionOptions");
        rows.querySelector(".sectionOptions")?.remove();
        if(open)return;
        const candidates=choices(id);
        const box=document.createElement("div");box.className="sectionOptions";
        box.innerHTML=btn("blank","Start blank","plus")+candidates.map(r=>`<button type="button">${preview(r)}<span>${safe(r.doc.name)}<small>${count(r.info.elements,"element")} · ${count(r.info.layers,"layer")} · ${displayDate(r.meta.edited)}</small></span></button>`).join("");
        for(const [i,opt] of box.querySelectorAll("button").entries())opt.onclick=ev=>{ev.stopPropagation();selected.set(id,i?candidates[i-1].doc:blank(id));render();};
        parent.append(box);box.scrollIntoView({block:"nearest"});return;
      }
      if(clear)selected.delete(+clear);
      if(action==="fill"||action==="blankAll")for(const id of relevant){
        if(selected.has(id))continue;
        const d=action==="fill"?choices(id)[0]?.doc:blank(id);
        if(d)selected.set(id,d);
      }
      render();
    };
    form.onsubmit=e=>{
      e.preventDefault();
      const name=form.querySelector("input")!.value.trim();
      if(!name||!selected.size)return;
      try{
        const book:RaidPlan={name,raid:zone.id,kind:"raid",version:1,sections:relevant.flatMap(id=>selected.get(id)??[])};
        if(!x)return add(book);
        const latest=readRaid(store,raidIndex(store).find(r=>r.key===x.key)!);
        if(JSON.stringify(latest)!==JSON.stringify(x.book))throw Error("This plan changed. Reopen it before managing encounters.");
        saveRaid(store,book,x.key);refresh();detailsView(get(x.key));
      }catch(e){notify(result(e));}
    };
    render();
  }
  function read(){
    const drafts=listDrafts(store,rooms,guideKey);
    files=drafts.rows.map(r=>({...r,info:facts(r.doc)}));bad=drafts.unreadable;
    for(const row of raidIndex(store,true)){
      try{files.push(raidItem(row.key,readRaid(store,row)));}
      catch{const room=rooms.find(r=>row.bosses.includes(r.encounter));if(room)bad.push({room,key:row.key});}
    }
    folders=JSON.parse(store.getItem(catalog)??"[]");
    posts=[];
    for(let i=0;i<store.length;i++){
      const key=store.key(i);if(!key?.startsWith(postKey))continue;
      try{
        const post:Post=JSON.parse(store.getItem(key)!);
        const data=readFile(JSON.stringify(post.doc));
        if(isRaid(data)){posts.push(raidItem(key,data,post));continue;}
        const room=rooms.find(r=>r.encounter===data.encounter&&r.map===data.map);
        if(!room)continue;
        const doc=data;
        posts.push({room,doc,key,post,info:facts(doc),meta:{edited:post.posted},guide:false});
      }catch{ /* Ignore incomplete snapshots. */ }
    }
  }
  read();
  root.innerHTML=`<div class="wrap planShelf">
    <div class="shelfTitle"><h1>Plans</h1><div class="journalTabs">${btn("mine","My plans","plans")}${btn("discover","Discover","globe")}</div>
    <div class="shelfActions">${btn("import","Import","upload","soft")}${btn("new","New plan","plus","gold")}</div></div>
    <div class="shelfBody"><section class="fileMain"><div id="shelfFilters"></div>
      <div class="shelfHeading"></div><div class="fileList"></div></section><aside class="shelfSide"></aside></div>
    <dialog class="planDialog" aria-labelledby="modalName"></dialog>
    <input type="file" id="planUpload" accept=".json,application/json" hidden></div>`;
  const modal=$<HTMLDialogElement>(".planDialog"),list=$(".fileList"),tools=$("#shelfFilters"),side=$(".shelfSide");
  const items=()=>publicView||scope==="saved"||scope==="published"?posts:files;
  const published=()=>items()===posts;
  const get=(key:string)=>[...files,...posts].find(r=>r.key===key)!;
  const personal=()=>files.filter(r=>!r.meta.trash);
  function nav(){
    for(const b of root.querySelectorAll<HTMLButtonElement>(".shelfTitle .journalTabs button"))b.setAttribute("aria-pressed",String((b.dataset.action==="discover")===publicView));
    const own=personal();
    function line(id:string,text:string,glyph:string,n:number){
      return `<button data-action="scope" data-id="${id}" aria-pressed="${scope===id}">${icon(glyph)}<span>${safe(text)}</span><b>${n}</b></button>`;
    }
    side.innerHTML=publicView?`<h3>Community</h3>${line("all","All plans","globe",posts.length)}${line("saved","Saved","save",posts.filter(x=>x.post?.saved).length)}
      <p>Local preview. Publications and reactions stay in this browser. You can share a snapshot by link or file.</p>`:
      `<h3>Library</h3>${line("all","All plans","plans",own.length)}${line("pinned","Pinned","pin",own.filter(r=>r.meta.pinned).length)}${line("recent","Recently opened","time",own.filter(r=>r.meta.opened).length)}
      ${line("saved","Saved","save",posts.filter(r=>r.post?.saved).length)}${line("published","Published","globe",posts.filter(r=>r.post?.source).length)}
      ${line("trash","Trash","trash",files.length-own.length)}
      <h3>Collections ${folders.length?square("folder","New collection","plus"):""}</h3>
      ${folders.map((f,i)=>line("folder"+i,f,"folder",own.filter(x=>x.meta.collections?.includes(f)).length)).join("")}
      ${!folders.length?btn("folder","New collection","plus"):""}
      <p>Saved in this browser. Export a backup before clearing site data.</p>`;
  }
  function filters(){
    const order=published()?[["likes","Most liked"],["views","Most viewed"],["edited","Newest"],["elements","Most elements"]]:
      [["edited","Last edited"],["created","Last created"],["opened","Last opened"],["elements","Most elements"],["layers","Most layers"],["steps","Most steps"],["boss","Boss name"],["name","Plan name"]];
    if(!order.some(([k])=>k===sort))sort=order[0][0];
    tools.innerHTML=`<div class="shelfSearch">${icon("search")}<input type="search" value="${safe(query)}" placeholder="Search plans, bosses and notes, or try “6 layers”" aria-label="Search plans"></div>
      <div class="tools">${field("Raid","fileRaid",option(0,"All raids")+raids.map(a=>option(a.id,a.name)).join(""))}
      ${field("Boss","fileBoss",option(0,"All bosses")+rooms.filter(r=>!raid||raidFor(r).id===raid).map(r=>option(r.encounter,r.name)).join(""))}
      ${field("Elements","fileSize",[["","Any count"],["0","Empty"],["1","1–5"],["6","6–15"],["16","16–30"],["31","31 or more"]].map(([k,v])=>option(k,v)).join(""))}
      ${field(published()?"Published":"Date","filePeriod",option("","Any time")+(published()?option(1,"Today")+option(7,"Last 7 days")+option(30,"Last 30 days")+option("older","Over 30 days"):
        ["Edited","Created"].map(label=>[["1","today"],["7","in last 7 days"],["30","in last 30 days"],["older","over 30 days ago"],["unknown","date unknown"]].map(([k,v])=>option(label+k,label+" "+v)).join("")).join("")))}
      ${field("Sort","fileSort",order.map(([k,v])=>option(k,v)).join(""))}</div>`;
    const [r,b,n,d,o]=tools.querySelectorAll("select");
    r.value=String(raid);b.value=String(boss);n.value=volume;d.value=period;o.value=sort;
    r.onchange=()=>{raid=+r.value;boss=0;filters();paint();};
    b.onchange=n.onchange=d.onchange=o.onchange=()=>{boss=+b.value;volume=n.value;period=d.value;sort=o.value;paint();};
    const input=tools.querySelector("input")!;
    input.oninput=()=>{query=input.value;paint();};
  }
  const metrics=(x:Item)=>`<div class="fileStats">${[["shapes",count(x.info.elements,"element")],["layers",count(x.info.layers,"layer")],["play",count(x.info.steps,"step")],["spark",count(x.info.cues,"trigger")]].map(([glyph,text])=>`<span>${icon(glyph)}${text}</span>`).join("")}</div>`;
  const previews=new WeakMap<Strategy,string>();
  function paper(doc:Strategy,step?:number){
    if(step===undefined&&!previews.has(doc))previews.set(doc,planPreview(doc));
    return '<span class="planPaper">'+(step===undefined?previews.get(doc):planPreview(doc,step))+'</span>';
  }
  function preview(x:Item,step?:number){
    return x.book?mosaic(x.book):paper(x.doc,step);
  }
  const dates=(x:Item)=>`<div class="fileDates">${[[x.post?"Published":"Edited",x.meta.edited],...x.post?[]:[["Created",x.meta.created]]].map(([label,n])=>`<div title="${stamp(n as number)}"><small>${label}</small><time>${displayDate(n as number)}</time></div>`).join("")}</div>`;
  const votes=(p:Post)=>`<div class="planVotes"><span>${icon("eye")} ${count(p.views??0,"view")}</span>${[1,-1].map(v=>`<button data-action="${v===1?"like":"dislike"}" title="${v===1?"Like":"Dislike"}" aria-label="${v===1?"Like":"Dislike"}" aria-pressed="${p.vote===v}">${icon(v===1?"like":"dislike")}${p.vote===v?1:0}</button>`).join("")}</div>`;
  function paint(){
    const matches=planSearch(query),range=period.replace(/^(Edited|Created)/,"");
    const visible=items().filter(x=>{
      const {room,meta,info,post}=x,when=period.startsWith("Created")?meta.created:meta.edited;
      const days=when?(Date.now()-when)/86400000:Infinity;
      if(scope==="trash"?!meta.trash:!!meta.trash)return false;
      if(scope==="saved"&&!post?.saved||scope==="published"&&!post?.source||scope==="pinned"&&!meta.pinned||scope==="recent"&&!meta.opened||collection&&!meta.collections?.includes(collection))return false;
      if(kind!=="all"&&(kind==="raid")!==!!x.book)return false;
      if(raid&&raidFor(room).id!==raid||boss&&!(x.book?x.book.sections.some(s=>s.encounter===boss):room.encounter===boss))return false;
      if(range&&(range==="unknown"?!!when:!when||(range==="older"?days<=30:range==="1"?date(when)!==date(Date.now()):days>+range)))return false;
      if(volume!==""&&(info.elements<+volume||info.elements>=({"0":1,"1":6,"6":16,"16":31,"31":Infinity} as Record<string,number>)[volume]))return false;
      return matches(info,[room.name,raidFor(room).name,...meta.collections??[]].join(" "));
    }).sort((a,b)=>(sort==="likes"?(b.post?.vote??0)-(a.post?.vote??0):sort==="views"?(b.post?.views??0)-(a.post?.views??0):0)||orderPlans(a,b,sort));
    const filtered=query||raid||boss||period||volume;
    $(".shelfHeading").innerHTML=`<div class="typeSwitch">${[["all","All"],["boss","Encounter"],["raid","Whole raid"]].map(([id,label])=>`<button data-action="kind" data-id="${id}" aria-pressed="${kind===id}">${label}</button>`).join("")}</div>${scope==="all"?"":`<strong>${safe(collection||side.querySelector('[aria-pressed="true"] span')?.textContent||"Plans")}</strong>`}<small>${count(visible.length,"plan")}</small>${filtered?btn("reset","Clear filters","close"):""}${published()?"<small>Local preview</small>":""}`;
    list.innerHTML=visible.map(x=>{
      const {key,doc,room,meta,post}=x;
      const primary=!x.book&&!x.guide&&!post&&currentDraft(store,baseKey(room))===key;
      return `<article data-key="${safe(key)}">
        <button class="fileThumb" data-action="preview" aria-label="Preview ${safe(doc.name)}">${preview(x)}<span>${icon("eye")} Preview</span></button>
        <div class="fileText"><div class="fileEncounter">${x.book?icon("layers"):portrait(room.encounter)}<span>${x.book?raidFor(room).name:safe(room.name)}</span><small>${x.book?"Whole raid · "+x.book.sections.length+"/"+raidFor(room).bosses.length+" bosses":raidFor(room).name}</small></div>
          <button data-action="preview" class="fileTitle" title="${safe(doc.name)}">${meta.pinned?icon("pin"):""}${safe(doc.name)}</button>
          ${metrics(x)}
          <div class="fileTags">${primary?'<span>Default for logs</span>':""}${(meta.collections??[]).map(c=>`<span>${safe(c)}</span>`).join("")}${post?votes(post):""}</div>
        </div>${dates(x)}
        <div class="fileActions">${meta.trash?btn("restore","Restore","back","soft"):post?square("bookmark",post.saved?"Unsave":"Save plan",post.saved?"check":"save")+btn("remix","Make a copy","plus","soft"):x.book?btn("preview","Open","layers","soft")+square("share","Share plan","share"):`<a data-action="edit" href="${link(x)}" ${target}>${icon("edit")} Edit</a>${square("share","Share plan","share")}`}
        ${square("menu","More actions for "+doc.name,"more")}</div></article>`;
    }).join("")||`<section class="emptyFiles">${icon(filtered?"search":"plans")}<h2>${filtered?"No matching plans":published()?"No plans here yet":scope==="all"?"Start your first plan":"Nothing here yet"}</h2>
      ${filtered?btn("reset","Clear filters","back","soft"):published()?"<p>Share a snapshot from My plans to preview a publication here.</p>"+btn("mine","My plans","plans","soft"):scope==="all"?btn("new","Choose a boss","plus","gold"):""}</section>`;
    if(bad.length&&!published())list.insertAdjacentHTML("beforeend",`<p>${count(bad.length,"unreadable save")} preserved · ${bad.map(x=>safe(x.room.name)).join(", ")}</p>`);
  }
  function refresh(){read();nav();paint();}
  function reset(){raid=boss=0;period=volume=query="";filters();paint();}
  function dialog(title:string,html:string,x?:Item){
    modal.innerHTML=`<div class="modalBar"><h2 id="modalName">${safe(title)}</h2>${square("close","Close","close")}</div><div class="modalInner">${html}</div>`;
    modal.dataset.key=x?.key??"";
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  function ask(title:string,value:string,action:string,done:(v:string)=>void){
    dialog(title,`<form><input required maxlength="256" aria-label="${safe(title)}" value="${safe(value)}"><button class="gold">${action}</button></form>`);
    const input=modal.querySelector("input")!;input.select();
    modal.querySelector("form")!.onsubmit=e=>{
      e.preventDefault();if(!input.value.trim())return;
      try{done(input.value.trim());if(input.isConnected)modal.close();refresh();}catch(e){notify(result(e));}
    };
  }
  function createFor(zone=raid||raids[0].id,whole=kind==="raid"){
    dialog("New plan",`<div class="typeSwitch"><button data-action="one" data-id="${zone}" aria-pressed="${!whole}">Encounter</button><button data-action="whole" data-id="${zone}" aria-pressed="${whole}">Whole raid</button></div><div class="raidChoicesHead">${raids.map(a=>`<a class="zone${a.id}" href="#" data-action="${whole?"whole":"one"}" data-id="${a.id}" aria-current="${zone===a.id}">${landscape(a.id)}<b>${a.name}</b></a>`).join("")}</div>
    <div class="newBoss">${whole?`<button data-action="build" data-id="${zone}">${icon("layers")} Choose bosses for ${raids.find(r=>r.id===zone)!.name} ${icon("right")}</button>`:rooms.filter(r=>raidFor(r).id===zone).map(r=>`<button data-action="create" data-id="${r.encounter}">${portrait(r.encounter)}${safe(r.name)}${icon("plus")}</button>`).join("")}</div>`);
  }
  function detailsView(x:Item,step?:number){
    if(x.book)return raidView(x);
    const steps=x.doc.steps??[],s=step===undefined?undefined:steps[step];
    dialog(x.doc.name,`<div class="bigPlan"><div class="fileEncounter">${portrait(x.room.encounter)} ${safe(x.room.name)} · ${raidFor(x.room).name}</div>
      ${preview(x,step)}${steps.length?`<div class="stepStrip">${["Overview",...steps.map(p=>p.title)].map((t,i)=>`<button data-action="step" data-id="${i}" aria-pressed="${(step??-1)===i-1}">${safe(t)}</button>`).join("")}</div>`:""}
      ${s?`<p>${safe(s.instruction)}</p>`:""}${metrics(x)}
      <div class="layerNames">${x.doc.layers.filter((_,i)=>!s||s.layers.includes(i)).map(l=>`<span>${safe(l.name)} · ${l.marks.length}</span>`).join("")}</div>
      ${x.post?votes(x.post):""}
      <div class="modalActions">${x.meta.trash?btn("restore","Restore","back","gold"):x.post?btn("remix","Make a copy","plus","gold")+btn("bookmark",x.post.saved?"Unsave":"Save","save","soft"):
      `<a class="gold" data-action="edit" href="${link(x)}" ${target}>Open in editor ${icon("right")}</a>${btn("share","Share","share","soft")}`}
      ${x.post||x.meta.trash?"":btn("logs","Use with logs","logs","soft")}</div></div>`,x);
  }
  function menu(x:Item){
    const options=x.meta.trash?[["restore","Restore","back"]]:x.post?[
      ["share","Share snapshot","share"],["remix","Make a copy","plus"],...(x.post.source?[["unpublish","Remove publication","trash"]]:[])]:[
      ["pin",x.meta.pinned?"Unpin":"Pin","pin"],["rename","Rename","edit"],["duplicate","Duplicate","layers"],
      ["organize","Add to collection","folder"],["logs","Use with logs","logs"],["share","Share","share"],
      ["backup","Export private backup","save"],["trash","Move to trash","trash"]];
    dialog(x.doc.name,'<div class="actionList">'+options.map(([a,l,i])=>btn(a,l,i)).join("")+'</div>',x);
  }
  function newFolder(x?:Item){
    ask("New collection","","Create",name=>{
      if(folders.some(f=>f.toLowerCase()===name.toLowerCase()))throw Error("Collection already exists.");
      store.setItem(catalog,JSON.stringify([...folders,name]));
      if(x)organize(store,x.key,{collections:[...x.meta.collections??[],name]});
    });
  }
  function share(x:Item,redact=true){
    let doc:PlanFile;
    try{doc=shareCopy(x.book??x.doc,redact);}
    catch(e){
      dialog("Check player names",`<p>${safe(result(e))}</p>${redact?btn("named","Include player names","person","soft"):""}`,x);return;
    }
    const shared=isRaid(doc)?doc.sections:[doc];
    const prior=posts.find(p=>p.post?.source===x.key);
    dialog("Share a snapshot",`<div class="sharing">${isRaid(doc)?mosaic(doc):paper(doc)}<h3>${safe(doc.name)}</h3>
      <p>Includes all layers and steps. Excludes private notes, comments and logs. Check for names in your drawings and instructions.</p>
      <details><summary>Review shared text</summary><p>${shared.flatMap(doc=>[...doc.layers.flatMap(l=>[l.name,l.rule.title,...l.marks.map(m=>m.note)]),...(doc.steps??[]).flatMap(s=>[s.title,s.instruction])]).filter(Boolean).map(safe).join(" · ")}</p></details>
      <div class="modalActions">${btn("copyLink","Copy link","link","gold")}${btn("download","Download","save","soft")}</div>
      <small>Anyone with the link or file can keep a copy. Links include the plan data and need access to this site.</small>
      ${x.post?"":`<hr><h3>Discover · Local preview</h3><p>This snapshot appears in Discover on this browser only. Later edits stay private until you update it.</p>${btn("publish",prior?"Update snapshot":"Publish locally","globe","soft")}`}</div>`,x);
    const copy=$<HTMLButtonElement>('[data-action="copyLink"]');
    copy.onclick=async()=>{
      try{
        const url=location.origin+location.pathname+"#plans/shared/"+await encodePlan(doc);
        await navigator.clipboard.writeText(url);
        copy.textContent="Link copied";
      }catch(e){copy.textContent="Could not copy";copy.insertAdjacentHTML("afterend","<p>"+safe(result(e))+"</p>");}
    };
    $('[data-action="download"]').onclick=()=>savePlanFile(doc,doc.name+".json");
    if(!x.post)$('[data-action="publish"]').onclick=()=>{
      try{
        const old=prior?.post;
        const post:Post={...old,id:old?.id??crypto.randomUUID(),doc,posted:Date.now(),source:x.key,version:(old?.version??0)+1};
        store.setItem(postKey+post.id,JSON.stringify(post));
        modal.close();navigate(true);
      }catch(e){notify(result(e));}
    };
  }
  function navigate(discover:boolean){
    kind="all";publicView=discover;scope="all";collection="";sort=discover?"likes":"edited";
    history.replaceState(null,"",discover?"#plans/discover":"#plans");
    read();nav();reset();
  }
  function add(doc:PlanFile,open=false){
    let key:string;
    if(isRaid(doc)){
      raidItem("new",doc);
      key=saveRaid(store,doc);
    }else{
      const room=rooms.find(r=>r.map===doc.map&&r.encounter===doc.encounter);
      if(!room)throw Error("Choose a supported raid plan.");
      key=addDraft(store,doc,baseKey(room));
    }
    if(collection&&!publicView)organize(store,key,{collections:[collection]});
    modal.close();navigate(false);
    const row=get(key);
    if(open){
      organize(store,key,{opened:Date.now()});
      if(!window.open(link(row),"_blank"))notify("Plan saved. Choose Edit to open it.");
    }else detailsView(row);
  }
  const upload=$<HTMLInputElement>("#planUpload");
  upload.onchange=async()=>{
    const file=upload.files?.[0];upload.value="";if(!file)return;
    try{
      if(file.size>8000000)throw Error("Plan exceeds 8 MB.");
      const raw=await file.text();
      if(!signal.aborted)add(readFile(raw));
    }catch(e){notify(result(e));}
  };
  let incoming:Item|undefined;
  function action(e:MouseEvent){
    const b=(e.target as Element).closest<HTMLElement>("[data-action]");
    if(!b)return;
    const a=b.dataset.action,id=b.dataset.id!,key=b.closest<HTMLElement>("[data-key]")?.dataset.key??"";
    const x=key==="incoming"?incoming!:get(key);
    if(a==="edit"){organize(store,key,{opened:Date.now()});read();nav();return;}
    if(a==="copyLink"||a==="download"||a==="publish")return;
    e.preventDefault();
    if(a==="close")return modal.close();
    if(a==="mine"||a==="discover")return navigate(a==="discover");
    if(a==="new")return createFor();
    if(a==="kind"){kind=id;paint();return;}
    if(a==="one"||a==="whole")return createFor(+id,a==="whole");
    if(a==="build")return configure(raids.find(r=>r.id===+id)!);
    if(a==="configure")return configure(raidFor(x.room),x);
    if(a==="section")return raidView(x,+id);
    if(a==="create"){
      const room=rooms.find(r=>r.encounter===+id)!;
      return ask("New plan",room.name,"Create & open",name=>add({version:3,name,encounter:room.encounter,map:room.map,layers:[newLayer("Positions")]},true));
    }
    if(a==="scope"){
      scope=id;collection=id.startsWith("folder")?folders[+id.slice(6)]:"";
      sort=scope==="recent"?"opened":published()?"likes":"edited";nav();reset();return;
    }
    if(a==="reset")return reset();
    if(a==="import")return upload.click();
    if(a==="folder")return newFolder();
    if(!x)return;
    const post=x.post;
    if(a==="preview"){
      if(post&&!post.views){post.views=1;store.setItem(key,JSON.stringify(post));paint();}
      return detailsView(x);
    }
    if(a==="step")return detailsView(x,+id?+id-1:undefined);
    if(a==="menu")return menu(x);
    if(a==="share"||a==="named")return share(x,a==="share");
    if(a==="backup")return savePlanFile(x.book??x.doc,x.doc.name+".json");
    if(a==="rename"||a==="duplicate"||a==="remix"){
      return ask(a==="rename"?"Rename plan":"Make a copy",a==="rename"?x.doc.name:("Copy of "+x.doc.name).slice(0,256),a==="rename"?"Save":"Create",name=>{
        if(a==="rename"){
          if(x.book){
            const row=raidIndex(store).find(r=>r.key===key)!;
            saveRaid(store,{...readRaid(store,row),name},key);return;
          }
          const fresh=readStrategy(store.getItem(key)!,x.room.map,x.room.encounter);
          saveDraft(store,key,JSON.stringify({...fresh,name}));
        }else add({...(x.book??x.doc),name});
      });
    }
    if(a==="logs"&&x.book){
      dialog("Use with logs",`<p>Open a ${raidFor(x.room).name} run, then choose <b>Apply plan → Whole raid · ${safe(x.doc.name)}</b>. The plan switches sections as you reach each assigned boss.</p><a class="gold" href="#logs/recent/${raidFor(x.room).id}">Find a run</a>`,x);return;
    }
    if(a==="logs"){
      dialog("Use with logs",`<p>Set <b>${safe(x.doc.name)}</b> as the default for ${safe(x.room.name)}. Choose My plan in the replay’s Apply plan menu.</p>${x.guide?"<p>A separate editable plan will be created.</p>":""}${btn("apply","Set default and find logs","logs","gold")}`,x);
      return;
    }
    if(a==="apply"){
      const base=baseKey(x.room);
      chooseDefault(store,base,x.guide?addDraft(store,x.doc,base):x.key);
      modal.close();location.hash="#logs/recent/"+raidFor(x.room).id+"/"+x.room.encounter;return;
    }
    if(a==="organize"){
      dialog("Collections",'<div class="actionList">'+folders.map((name,i)=>`<button data-action="membership" data-id="${i}">${icon(x.meta.collections?.includes(name)?"check":"folder")}${safe(name)}</button>`).join("")+btn("makeFolder","New collection","plus")+"</div>",x);return;
    }
    if(a==="makeFolder")return newFolder(x);
    if(a==="membership"){
      const values=new Set(details(store,key).collections),name=folders[+id];
      if(values.has(name))values.delete(name);else values.add(name);
      organize(store,key,{collections:[...values]});
    }
    if(a==="pin")organize(store,key,{pinned:!x.meta.pinned});
    if(a==="trash"||a==="restore"){
      organize(store,key,{trash:a==="trash"?Date.now():undefined});
      if(a==="trash"&&store.getItem("forever.plan.primary."+baseKey(x.room))===key)chooseDefault(store,baseKey(x.room),baseKey(x.room));
    }
    if(a==="unpublish"&&post?.source)store.removeItem(key);
    if(post&&["like","dislike","bookmark"].includes(a!)){
      if(a==="bookmark")post.saved=!post.saved;
      else{const v=a==="like"?1:-1;post.vote=post.vote===v?0:v;}
      if(incoming===x){
        const savedKey=postKey+post.id;
        if(a==="bookmark"&&!post.saved)store.removeItem(savedKey);
        else if(post.saved)store.setItem(savedKey,JSON.stringify(post));
      }else store.setItem(key,JSON.stringify(post));
      if(modal.open)detailsView(x);
      refresh();return;
    }
    modal.close();refresh();
  }
  root.addEventListener("click",e=>{try{action(e);}catch(e){notify(result(e));}},{signal});
  modal.onclick=e=>{if(e.target===modal)modal.close();};
  window.addEventListener("storage",e=>{
    if(!e.key?.startsWith("forever.plan.")&&!e.key?.startsWith("forever.guide."))return;
    if(!modal.open){refresh();return;}
    // An editor can remain open in another tab. Keep the chosen page when
    // its data changes, and never replace an in-progress form or share review.
    const preview=modal.querySelector(".bigPlan");
    if(!preview||modal.dataset.key==="incoming")return;
    const selected=preview.querySelector<HTMLElement>('[aria-pressed="true"][data-id]')?.dataset.id;
    refresh();
    const item=get(modal.dataset.key!);
    if(!item){modal.close();return;}
    if(item.book)raidView(item,Number(selected));
    else detailsView(item,Number(selected)?Number(selected)-1:undefined);
  },{signal});
  modal.addEventListener("close",refresh);
  nav();filters();paint();
  if(route==="raid"&&payload){
    const row=get(payload);
    if(row?.book&&!row.meta.trash)raidView(row);
    else notify("This raid plan is unavailable in this browser.");
    history.replaceState(null,"","#plans");
  }
  if(route==="shared"&&payload)void decodePlan(payload).then(doc=>{
    if(signal.aborted)return;
    if(isRaid(doc)){
      incoming=raidItem("incoming",doc,{doc,id:crypto.randomUUID(),version:1,posted:Date.now()});
      return detailsView(incoming);
    }
    const room=rooms.find(r=>r.map===doc.map&&r.encounter===doc.encounter);
    if(!room)throw Error("Unsupported encounter.");
    incoming={doc,room,key:"incoming",guide:false,meta:{},info:facts(doc),post:{doc,id:crypto.randomUUID(),version:1,posted:Date.now()}};
    detailsView(incoming);
  }).catch(()=>{if(!signal.aborted)notify("Could not read the shared plan link.");});
}
