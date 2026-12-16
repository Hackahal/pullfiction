import {importInBrowser} from "./browser-import.ts";
import {forgetSession,hasSavedSession,hostedWcl,sessionHint} from "./wcl/wcl-auth.ts";
import {logPickers} from "./library-pickers.ts";
import {characterPull,compareNights,nights,percentileColor,rosterChange,type Night} from "./library-journal.ts";
import type {Listing,Ranking} from "./library-wcl.mjs";
import {categories as supplyKinds,pullSupplies} from "./consumables.ts";
import type {Evidence} from "./evidence.ts";
import {runURL} from "./run-url.ts";
import {runHistory,latestRuns,type Visit} from "./library-recents.ts";
import {landing} from "./home.ts";
import {progression,distribution,parseHistory,raceRows,starRows} from "./library-insights.ts";
import {sharedLoad} from "./library-shared.ts";
import {editorLink,type Launch} from "./library-launch.ts";
import {showcase,highlights,guidePull,selectedKills,selectedGuideURL,showcaseRun} from "./guide-examples.ts";
import {warcraft,availableRuns,type Account,type Report,type Replay,type ListingPage,type RankingSearch,type RankingRaid} from "./library-wcl.mjs";
import {progressRows,mergeReports,type BoardPage} from "./library-progress.ts";
import {specArt,faction,factionColor} from "./library-identity.ts";
import {icon,crest,discordMark,githubMark,emblem,seals,landscape} from "./library-art.ts";
import {closestWipe,encounterRows,percentLeft,aggregate,asChapter,clock,encounters,matchingPulls,reportRows,parseReport,type ReportOrder,type Catalog,type Room,type Score} from "./library-data.ts";
import {classes} from "./hud-data.ts";
import {packRun} from "./run-payload.ts";
import {nextSection,runChannel,type RunMessage} from "./run-stream.ts";
import type {Raid} from "./raid.ts";
import {guideKey,guideSource,guideURL,bossGuide,guideMaps,readGuide} from "./hyjal-guide.ts";
import {fileURL,planShelf} from "./library-plans.ts";
import {listDrafts} from "./plan-catalog.ts";
import {raidIndex} from "./raid-plans.ts";
import {localBuild,onlineBuild,showBuild} from "./library-build.ts";
import {tableRows,rankRows,type Table} from "./library-report-data.ts";
import {queryString,readScope} from "./library-analysis.ts";
import {views,type CompareSource} from "./library-analysis-view.ts";
import {meter,meterSnapshot,type MeterFocus} from "./library-meter.ts";
import type {Chapter} from "./raid.ts";
import {raidActivity,participants,guildAttendance,profilePath,readProfile,type Profile} from "./library-data.ts";
import type {GuildRef,RankingEntry} from "./library-wcl.mjs";

const $=<T extends HTMLElement=HTMLElement>(s:string,root:ParentNode=document)=>root.querySelector<T>(s)!;
const main=$("main"),nav=$("nav"),dialog=$<HTMLDialogElement>('dialog[aria-label="Search"]'),gate=$<HTMLDialogElement>("#connectGate");
const safe=(v:unknown)=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const error=(e:unknown)=>e instanceof Error?e.message:String(e);
const message=(v:string)=>`<div class="message" role="status">${safe(v)}</div>`;
const count=(n:number,s:string)=>n+" "+s+(n===1?"":"s");
const match=(v:string,q:string)=>v.toLowerCase().includes(q.trim().toLowerCase());
const searchInput=(hint:string)=>`<label class="search">${icon("search")}<input type="search" aria-label="${hint}" placeholder="${hint}"></label>`;
const options=(items:[string|number,string][],v?:string|number)=>items.map(([id,text])=>`<option value="${safe(id)}" ${id===v?"selected":""}>${safe(text)}</option>`).join("");
const section=(label:string,href:string,text:string)=>`<div class="section"><h2>${label}</h2><a href="${href}">${text} ${icon("right")}</a></div>`;
const title=(name:string,sub:string)=>`<div class="intro"><h1>${name}</h1><p>${sub}</p></div>`;
const badge=(c:Chapter)=>`<span class="badge ${c.kind}">${c.kind}</span>`;
const tile=(id:number)=>`<span class="tile">${portrait(id)}</span>`;
const chapterURL=(code:string,id:number|string="")=>"#report/"+encodeURIComponent(code)+(id?"/"+id:"");
const preview=(c:Chapter,ms=0)=>"/?fight="+c.id+"&ms="+ms;
// Only our own editor routes may retain an opener. Back focuses the existing library.
const editorTarget='target="_blank" rel="opener"';
const actions=(name:string)=>`<button class="gold connect">${icon("logs")}${name}</button>`;
let data:Catalog,wcl:ReturnType<typeof warcraft>,account:Account|undefined,controller:AbortController;
let connecting=false,timer=0;
let restoring:Promise<void>|undefined;
let restoreFailed=false;
const reports=new Map<string,Report>();
let replayCache:{key:string;raw:Replay;url?:string}|undefined;
function notify(text:string){
  const el=$("#notice");el.hidden=false;el.textContent=text;
  clearTimeout(timer);timer=window.setTimeout(()=>el.hidden=true,5500);
}
function header(active:string){
  nav.innerHTML=`<a href="#home" class="brand">${crest}Pull Fiction</a>
    <div class="tabs">${Object.entries({home:"Home",logs:"Raid logs",plans:"Plans"}).map(([id,name])=>
      `<a href="#${id}" ${active===id?'aria-current="page"':""}>${name}</a>`).join("")}
      <div class="communityLinks">
        <a href="https://discord.gg/dq6Db4pgY4" target="_blank" rel="noopener noreferrer"
          aria-label="Join Pull Fiction on Discord (opens in a new tab)" title="Join Pull Fiction on Discord">${discordMark}</a>
        <a href="https://github.com/Hackahal/pullfiction" target="_blank" rel="noopener noreferrer"
          aria-label="Pull Fiction on GitHub (opens in a new tab)" title="Pull Fiction on GitHub">${githubMark}</a>
      </div>
    </div>
    <button class="finder" aria-label="${active==="logs"?"Search logs, guilds and characters":"Search logs and plans"}">${icon("search")}<span>${active==="plans"?"Boss or plan":"Player, guild or log"}</span><kbd>/</kbd></button>
    <button class="account ${account?"":"connect"}" ${connecting||restoring?"disabled":""}>${icon(account?"person":"logs")}${account?safe(account.name):connecting||restoring?"Connecting…":"Connect WCL"}</button>`;
  $(".finder").onclick=lookup;
  if(account){
    $(".account").title="Disconnect Warcraft Logs";
    $(".account").onclick=async()=>{
      if(!confirm(hostedWcl?"Disconnect Warcraft Logs in all tabs on this browser?":"Disconnect Warcraft Logs for this tab?"))return;
      try{await forgetSession();}
      catch{notify("Couldn’t disconnect Warcraft Logs. Check your connection and try again.");return;}
      clearAccount();
      go("#home");
    };
  }
}
function clearAccount(){
  attempt++;
  restoring=undefined;
  restoreFailed=false;
  connecting=false;
  wcl.disconnect();account=undefined;replayCache=undefined;reports.clear();runLinks.clear();categories=undefined;
  try{sessionStorage.removeItem("forever.currentRun");}catch{}
  visits?.clear();visits=undefined;expandedStar=undefined;historyRows.clear();guild=0;logTab="recent";
}
function restoreAccount(){
  restoreFailed=false;
  if(!hasSavedSession())return;
  const token=++attempt;
  restoring=wcl.connect(true).then(result=>{
    if(token!==attempt||!result)return;
    account=result;
    visits=runHistory(result.id);
  }).catch(()=>{
    if(token===attempt)restoreFailed=hasSavedSession();
  }).finally(()=>{
    if(token===attempt){restoring=undefined;header(tab());}
  });
}
function go(hash:string){
  if(location.hash===hash)render();
  else location.hash=hash;
}
function connectRequired(){
  return `<div class="gate">${icon("logs")}<h2>Connect Warcraft Logs</h2><p>Sign in to browse your reports, look up players and guilds, and explore rankings.</p>${actions("Connect WCL")}</div>`;
}
let previousPage="#home",attempt=0;
function closeGate(){
  if(connecting){
    attempt++;
    wcl.disconnect();
    connecting=false;
    header(tab());
  }
  gate.close();
}
function requestAccount(required:boolean){
  if(restoring)return;
  if(hostedWcl)$("small",gate).textContent="Stay connected for up to 30 days on this browser. Select your account name to disconnect.";
  if(dialog.open)dialog.close();
  const submit=$<HTMLButtonElement>(".gold",gate),failure=$('[role="alert"]',gate);
  const close=$("button",gate);
  close.innerHTML=icon("close");
  close.onclick=()=>{
    closeGate();
    if(required){
      history.replaceState(null,"",previousPage);
      void render();
    }
  };
  gate.oncancel=e=>{e.preventDefault();close.click();};
  failure.hidden=true;
  submit.textContent="Connect WCL";
  submit.disabled=false;
  submit.onclick=async()=>{
    if(connecting)return;
    const token=++attempt;
    failure.hidden=true;
    connecting=submit.disabled=true;
    submit.textContent="Waiting for Warcraft Logs…";
    try{
      const result=await wcl.connect();
      if(token!==attempt)return;
      account=result;
      visits=runHistory(result.id);
      connecting=false;
      gate.close();
      if(required)void render();
      else go("#logs");
    }catch(e){
      if(token!==attempt)return;
      connecting=submit.disabled=false;
      failure.textContent=error(e);
      failure.hidden=false;
      submit.textContent="Try again";
      submit.focus();
    }
  };
  gate.showModal();
}
document.addEventListener("click",e=>{
  if((e.target as Element).closest("button.connect")&&!gate.open&&!account)requestAccount(false);
});
function planningRooms():Room[]{
  const rooms=new Map(data.rooms.map(room=>[room.encounter,room]));
  for(const {encounter,name} of guideRooms()){
    if(!rooms.has(encounter)&&selectedKills.has(encounter))
      rooms.set(encounter,{encounter,name,map:guideMaps.get(encounter)!});
  }
  return [...rooms.values()];
}
function roomURL(id:number){
  return "/?plan="+id+(!data.rooms.some(r=>r.encounter===id)&&selectedKills.has(id)?"&run="+showcaseRun(id):"");
}
function combatTime(chapters:Chapter[]){
  return clock(chapters.reduce((n,c)=>n+(c.reason?0:c.duration),0));
}
function summary(chapters:Chapter[]){
  const bosses=encounters(chapters),kills=bosses.filter(b=>b.pulls.some(f=>f.kind==="Kill")).length;
  return `${kills}/${bosses.length} bosses · ${count(chapters.filter(c=>c.kind==="Wipe").length,"wipe")} · ${combatTime(chapters)} in combat`;
}
function localRow(){
  return `<a href="${chapterURL(data.code)}" class="item reportRow"><span class="thumb"></span>
    <span class="desc"><b>${safe(data.title)}</b><small>${safe(data.zone)} · ${summary(data.chapters)}</small></span>${icon("next")}</a>`;
}
const historyRows=new Map<string,{name:string;current:Chapter}>();
const followKey="forever.library.following.v1";
function following(){
  try{
    const list:unknown=JSON.parse(localStorage.getItem(followKey)??"[]");
    return Array.isArray(list)?list.map(readProfile).filter((p):p is Profile=>!!p):[];
  }catch{return [];}
}
function guildPath(g:GuildRef){
  const region=g.server?.region?.slug?.toLowerCase();
  if(g.server?.slug&&region)return profilePath({kind:"guild",name:g.name,realm:g.server.slug,region})+"?raid="+zoneID;
  return "#logs/guild/"+encodeURIComponent(g.name);
}
function rankProfile(r:RankingEntry,speed:boolean){
  const kind=speed?"guild":"character";
  return r.server&&r.region&&/^(eu|us|kr|tw|cn)$/.test(r.region)
    ?profilePath({kind,name:r.name,realm:r.server,region:r.region})+"?raid="+zoneID
    :"#logs/"+kind+"/"+encodeURIComponent(r.name);
}
function guildStyle(value:unknown){
  const name=faction(value);
  return name?` style="color:${factionColor(name)}" title="${name}"`:"";
}
function guildName(g:GuildRef){
  return `<a class="identity" href="${guildPath(g)}"${guildStyle(g.faction)}>${safe(g.name)}</a>`;
}
function specImage(role?:string|null,name?:string){
  const spec=specArt(data.specIcons,role,name);
  return spec?`<img class="specIcon" width="20" height="20" src="/icon/${spec.icon}.png" alt="${safe(spec.name)}" title="${safe(spec.name)} ${safe(role)}">`:"";
}
function playerSpecs(row:Score&{specs?:string[]}){
  const art=(row.specs??[row.spec]).map(name=>specImage(row.role,name)).filter(Boolean);
  return art.length>1?`<span class="specPair" title="${safe(row.specs?.join(" / "))}">${art.join("")}</span>`:art.join("");
}
// Keep the path data once per document, including on long report pages.
function portrait(id:number){
  const drawing=seals[id]?`<svg class="painting" viewBox="0 0 100 100"><use href="#boss-art-${id}"/></svg>`:emblem(id);
  return `<span class="bossFace" style="--hue:#${seals[id]?.[2]??"ebc692"}" aria-hidden="true"><span class="portraitArt">${drawing}</span></span>`;
}
let visits:ReturnType<typeof runHistory>|undefined;
const replayTabs=new WeakMap<Window,{code:string;session:typeof visits}>();
function resumeLabel(boss:string,ms:number){
  return icon("play")+(ms?"Resume ":"Replay ")+safe(boss)+(ms?" · "+clock(ms):"");
}
window.addEventListener("message",e=>{
  if(e.origin!==location.origin||!e.source||e.data?.type!=="replay-position"||!visits)return;
  const editor=replayTabs.get(e.source as Window);
  if(!editor||editor.session!==visits)return;
  const {fight,boss,ms}=e.data;
  visits.checkpoint({code:editor.code,fight,boss,ms});
  const btn=main.querySelector<HTMLButtonElement>("[data-resume]");
  const saved=visits.resume();
  if(btn&&saved){
    Object.assign(btn.dataset,{code:saved.code,fight:String(saved.fight),ms:String(saved.ms)});
    btn.innerHTML=resumeLabel(saved.boss,saved.ms);
  }
});
let expandedStar:string|undefined;
function remember(code:string,title:string,pull?:{id:number;title:string;encounterID?:number|null}){
  if(!account||!visits)return;
  const report=reports.get(code);
  const local=code===data.code;
  const zone=report?.zone?.name??(local?data.zone:atlas.find(r=>r.bosses.includes(pull?.encounterID??0))?.name);
  visits.visit({code,title,zone,startTime:report?.startTime??(local?data.startTime:undefined),fight:pull?.id,boss:pull?.title});
  paintHistory();
}
function runRow(run:Visit){
  const date=run.startTime?new Date(run.startTime).toLocaleDateString(undefined,{day:"numeric",month:"short"}):"";
  const subtitle=[run.zone,run.boss,date].filter(Boolean).map(safe).join(" · ");
  const url=chapterURL(run.code);
  return `<div class="railRun"><a href="${url}" title="${safe(run.title)}"><b>${safe(run.title)}</b>
    <small>${subtitle}</small></a>${run.fight?`<a class="resumePull" href="${chapterURL(run.code,run.fight)}" title="Return to ${safe(run.boss)} · Fight ${run.fight}" aria-label="Return to ${safe(run.boss)} · Fight ${run.fight}">${icon("time")}</a>`:""}</div>`;
}
function paintHistory(){
  const target=main.querySelector<HTMLElement>("#viewedRuns");
  if(!target)return;
  const entries=visits?.entries()??[];
  target.hidden=!entries.length;
  target.innerHTML=`<div class="railTitle"><h2>Recently viewed</h2><button title="Clear recently viewed runs">Clear</button></div>
    ${entries.slice(0,4).map(runRow).join("")}
    ${entries.length>4?`<details><summary>Show ${entries.length-4} more</summary>${entries.slice(4).map(runRow).join("")}</details>`:""}`;
  $("button",target).onclick=()=>{visits?.clear();historyRows.clear();paintHistory();};
}
function starGroup(){
  const stars=following();
  return `<div class="railTitle"><h2>${icon("star")} Starred</h2><button id="findProfile" aria-label="Find a player or guild" title="Search for a guild or character">${icon("plus")}</button></div>
    ${stars.map((ref,i)=>`<div class="starProfile">
      <div><a href="${profilePath(ref)}?raid=${zoneID}" title="Open ${safe(ref.name)}’s profile">
        ${icon(ref.kind==="guild"?"swords":"person")}<span><b>${safe(ref.name)}</b><small>${safe(ref.realm)} · ${ref.region.toUpperCase()}</small></span></a>
        <button aria-controls="starRuns${i}" aria-expanded="false" aria-label="Recent runs for ${safe(ref.name)}" title="Recent runs">${icon("down")}</button></div>
      <section id="starRuns${i}" hidden></section>
    </div>`).join("")||`<p>Star a guild or character on their profile to see their latest runs here.</p>
      <div class="railFind"><a href="#logs/guild">${icon("swords")}Find guild</a><a href="#logs/character">${icon("person")}Find character</a></div>`}`;
}
function shelf(){
  const stars=new Set(following().map(p=>profilePath(p).toLowerCase()));
  const guilds=account?.guilds.filter(g=>!stars.has(guildPath(g).split("?")[0].toLowerCase()))??[];
  return `<aside class="runShelf" aria-label="Your raid logs">
    <section id="starred">${starGroup()}</section>
    <section id="viewedRuns" hidden></section>
    <section><div class="railTitle"><h2>My reports</h2><a href="#logs/mine">View all ${icon("right")}</a></div><div id="uploads"></div></section>
    ${guilds.length?`<section><div class="railTitle"><h2>My guilds</h2></div>
      ${guilds.map(g=>`<a class="shortcut" href="${guildPath(g)}">${icon("swords")}<b${guildStyle(g.faction)}>${safe(g.name)}</b><small>${safe(g.server?.slug)}</small></a>`).join("")}</section>`:""}
  </aside>`;
}
function logLayout(content:string){
  return `<div class="logLayout"><div class="logContent">${content}</div>
    <details class="logSide" ${matchMedia("(min-width: 1050px)").matches?"open":""}>
      <summary>${icon("star")}Starred & recent runs ${icon("down")}</summary>${shelf()}
    </details></div>`;
}
const atlas=[
  {id:3002,name:"Hyjal Summit",size:20,complete:30000,bosses:[3337,3338,3345,3346,3341,3342,3343,3344,3340,3347,3348,3339,3349]},
  {id:3003,name:"Barrow Deeps",size:10,complete:30001,bosses:[3489,3486,3491,3483,3485,3487,3484,3490]},
  {id:3001,name:"Onyxia",size:40,complete:251084,bosses:[251084]}
];
type Board=RankingSearch["metric"];
const boardNames:Record<Board,string>={progress:"Progress",speed:"Guild speed",execution:"Guild execution",playerspeed:"Player speed",dps:"Damage · DPS",bossdps:"Boss damage · DPS",wdps:"Weighted DPS",tanks:"Tank damage · DPS",hps:"Healing · HPS"};
const isGuildBoard=(metric:string)=>["speed","progress","execution"].includes(metric);
function rankingValue(r:RankingEntry,metric:Board){
  if(metric==="speed"||metric==="playerspeed")return clock(r.amount);
  if(metric==="progress")return r.killTime&&r.killTime>1e12?new Date(r.killTime).toLocaleString("en-GB",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):"Rank "+(r.position??"—");
  return r.amount.toLocaleString("en-US",{minimumFractionDigits:1,maximumFractionDigits:1});
}
function rankingLink(r:RankingEntry,board:Board,complete:boolean){
  if(!r.reportCode)return "";
  if(complete||!r.fightID)return chapterURL(r.reportCode);
  const scope=new URLSearchParams({metric:board==="hps"?"healing":"damage"});
  if(!isGuildBoard(board))scope.set("actor",r.name);
  return chapterURL(r.reportCode,r.fightID)+"?"+scope;
}
function categoryLinks(zone:number,enc:number){
  const target=enc||"all";
  const board=(name:string,metric:Board)=>`<a href="#rankings/${zone}/${metric==="wdps"?atlas.find(r=>r.id===zone)!.complete:target}/${metric}">${name}</a>`;
  return `<div class="categories">
    <div><strong>${icon("swords")}Guilds</strong>${board("Progress","progress")}${board("Speed","speed")}${board("Execution","execution")}<a href="#logs/guild">Find guild</a></div>
    <div><strong>${icon("person")}Players</strong>${board("Damage","dps")}${board("Boss damage","bossdps")}${board("Speed","playerspeed")}${!enc&&zone!==3001?board("Weighted DPS","wdps"):""}
      ${board("Tank damage","tanks")}${board("Healing","hps")}</div>
    <div><strong>${icon("logs")}Reports</strong><a href="#logs/recent/${zone}${enc?"/"+enc:""}">Browse reports</a><a href="#logs/mine">My reports</a></div>
    </div>`;
}
function linkedGuild(r:RankingEntry){
  const g=r.guild;
  if(!g)return "";
  if(g.server&&/^(eu|us|kr|tw|cn)$/.test(g.region))return guildName({name:g.name,faction:r.faction,server:{slug:g.server,region:{slug:g.region}}});
  return `<a class="identity"${guildStyle(r.faction)} href="${g.id?"#guild/"+g.id:"#logs/guild/"+encodeURIComponent(g.name)}">${safe(g.name)}</a>`;
}
type RaidZone=typeof atlas[number];
function raidNav(raid:RaidZone,boss:number,active:string,metric:Board="dps",params=new URLSearchParams(location.hash.split("?")[1])){
  function scope(same:boolean,mode:"board"|"stats"|"progress"|"logs"){
    const q=new URLSearchParams();
    const keys=mode==="logs"?["range","order","result","min","q","role"]:
      ["region","realm",...(same?["part","diff","size"]:[]),...(mode==="progress"?[]:["role","spec"])];
    if(mode==="logs"&&active!=="logs")return "";
    if(mode==="stats"){
      if(active==="stats")keys.push("metric","p","days","trend");
      else if(["dps","hps","bossdps","tanks"].includes(metric))q.set("metric",metric);
    }
    for(const k of keys)if(params.get(k))q.set(k,params.get(k)!);
    return q.size?"?"+q:"";
  }
  const zone=raid.id,enc=raid.bosses.includes(boss)?boss:0;
  const targetsFor=(zone:RaidZone,id:number)=>({
    home:`#logs/overview/${zone.id}${id?"/"+id:""}`,
    logs:`#logs/recent/${zone.id}${id?"/"+id:""}`+scope(zone.id===raid.id,"logs"),
    rankings:`#rankings/${zone.id}/${id||(metric==="wdps"?zone.complete:"all")}/${metric==="wdps"&&(id||zone.bosses.length===1)?"dps":metric}`+scope(zone.id===raid.id,"board"),
    stats:`#stats/${zone.id}/${id||"all"}`+scope(zone.id===raid.id,"stats"),
    progress:`#rankings/${zone.id}/${id||"all"}/progress`+scope(zone.id===raid.id,"progress")
  });
  const links=(id:number)=>targetsFor(raid,id);
  const targets=links(enc);
  return `<div class="zoneNav raidNav"><button class="zonePicker" popovertarget="raidChoices">${raid.name} ${icon("down")}</button>
    <div popover id="raidChoices">
    <div class="raidChoicesHead">${atlas.map(a=>`<a class="zone${a.id}" href="${targetsFor(a,0)[active as keyof typeof targets]??"#logs/overview/"+a.id}" aria-current="${a===raid}">${landscape(a.id)}<b>${a.name}</b></a>`).join("")}</div>
    ${[0,...raid.bosses].map(id=>{
      const to=links(id);
      return `<div class="raidChoice" aria-current="${id===enc}"><a href="${to.home}">${id?portrait(id):icon("layers")}${id?safe(seals[id][0]):"Full raid"}</a>
        <a href="${to.logs}">Reports</a><a href="${to.rankings}">Rankings</a><a href="${to.progress}">Progress</a><a href="${to.stats}">Stats</a></div>`;
    }).join("")}</div>
    ${Object.entries({home:"Overview",logs:"Reports",rankings:"Rankings",progress:"Progress",stats:"Statistics"}).map(([k,label])=>`<a href="${targets[k as keyof typeof targets]}" aria-current="${active===k}">${label}</a>`).join("")}
    </div>`;
}
function rankDate(time?:number){
  return time&&time>1e12&&Number.isFinite(time)?new Date(time).toLocaleString("en-GB",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):"—";
}

async function allBosses(host:HTMLElement,raid:RaidZone,query:RankingSearch,params:URLSearchParams,home=false,withinComplete=false){
  const metric=query.metric,guild=isGuildBoard(metric),progress=metric==="progress";
  const ids=raid.bosses;
  const href=(id:number|string,m:Board=metric)=>`#rankings/${raid.id}/${id}/${m}${params.size?"?"+params:""}`;
  const bossName=(id:number)=>safe(seals[id][0]);
  const pages:BoardPage[]=[];
  let page=1,remaining=ids;
  host.innerHTML=message("Reading "+ids.length+" boss rankings…");
  const online=()=>host.isConnected;
  async function fetchPage(){
    const next=await wcl.bosses(remaining,{...query,page});
    if(!online())return;
    pages.push(...next);
    remaining=next.filter(b=>b.more).map(b=>b.id);
    page++;
    draw();
  }
  function draw(){
    const missing=pages.filter(b=>b.error);
    const ranked=progress?progressRows(pages):[];
    const total=ranked.length;
    const name=progress?"Guild progress":boardNames[metric];
    const short=home&&(ranked.length>10||remaining.length>0);
    const into=(id:number,r:RankingEntry,inner:string,title:string)=>{
      const link=rankingLink(r,metric,false);
      return `<a href="${link?safe(link):href(id)}" title="${safe(title)}">${inner}</a>`;
    };
    const cells=ranked.slice(0,home?10:undefined).map(({guild:g,kills,last})=>{
      const marks=ids.map(id=>{
        const r=kills.get(id);
        if(!r)return `<span class="noPull" title="${bossName(id)} · No kill in loaded results">·</span>`;
        return into(id,r,icon("check"),seals[id][0]+" · "+clock(r.amount)+" · "+rankDate(r.killTime));
      }).join("");
      return `<div class="raceLine"><a class="identity" href="${rankProfile(g,true)}"${guildStyle(g.faction)}><b>${safe(g.name)}</b><small>${safe([g.server,g.region?.toUpperCase()].filter(Boolean).join(" · "))}</small></a>
        <strong>${kills.size}/${ids.length}</strong>${marks}<time>${rankDate(last)}</time></div>`;
    }).join("");
    const matrix=cells?`<div class="raceGrid" style="--bosses:${ids.length}"><div class="raceLine raceHeader"><span>Guild</span><span>Kills</span>${ids.map(id=>`<a href="${href(id)}" aria-label="${bossName(id)}" title="${bossName(id)}">${portrait(id)}</a>`).join("")}<span>Last kill</span></div>${cells}</div>`:"";
    const bars=progress&&cells?"":ids.map(id=>{
      const board=pages.find(p=>p.id===id)!;
      const entries=board.entries;
      const leader=entries[0];
      return `<section class="bossBoard"><div class="section"><a href="${href(id)}">${portrait(id)}<b>${bossName(id)}</b></a><a href="${href(id)}">View all ${icon("right")}</a></div>
        ${entries.slice(0,10).map(r=>{
          const pct=leader?.amount&&r.amount?Math.min(100,100*(["playerspeed","speed"].includes(metric)?leader.amount/r.amount:r.amount/leader.amount)):0;
          return `<div class="bossRank" style="--pct:${pct}%;--tint:${guild?factionColor(r.faction)??"#85d6c6":classes[r.className??""]??"#85d6c6"}">
            <span>${r.position??"—"}</span><div><a class="identity" href="${rankProfile(r,guild)}">${guild?"":specImage(r.className,r.spec)}<b>${safe(r.name)}</b></a><small>${!guild&&r.guild?linkedGuild(r)+" · ":""}${safe([r.server,r.region?.toUpperCase()].filter(Boolean).join(" "))}</small></div>
            ${into(id,r,safe(rankingValue(r,metric)),[r.name,r.spec,rankDate(r.killTime),r.duration&&clock(r.duration)].filter(Boolean).join(" · "))}${rankedPlay(r,metric)}</div>`;
        }).join("")||`<a class="bossReports" href="#logs/recent/${raid.id}/${id}">${board.error?"Rankings unavailable":"No ranked kills"} · Browse pulls ${icon("right")}</a>`}</section>`;
    }).join("");
    const info=progress?`${short?"Showing "+Math.min(10,total)+" of ":""}${count(total,"guild")} · Distinct boss kills in loaded rankings${remaining.length||missing.length?" · Partial coverage":""}`:"Top 10 per boss · Open a boss for the full list";
    const controls=withinComplete?"":home?`<a href="${href("all")}">${short?"View more":"Open progress"} ${icon("right")}</a>`:
      `<a href="${href(raid.complete)}">Complete raids ${icon("right")}</a>`;
    host.innerHTML=`<div class="bossSummary"><div><b>${name}</b><small>${info}</small></div>${controls}</div>
      ${missing.length?message("Unavailable rankings · "+missing.map(b=>seals[b.id][1]).join(", ")):""}
      ${progress&&!home?`<details class="insight raceOfficial"><summary>Race standings · Live competition</summary><div></div></details>`:""}
      ${matrix}
      ${progress&&!home&&remaining.length?`<div class="moreRows"><button class="soft">Load more guilds · ${remaining.length===1?"1 boss":remaining.length+" bosses"}</button><small role="status"></small></div>`:""}
      ${!progress||!cells?`<div class="bossTables">${bars}</div>`:""}`;
    const race=host.querySelector<HTMLDetailsElement>(".raceOfficial");
    if(race)race.ontoggle=async()=>{
      const dest=$("div",race);
      if(!race.open||dest.childElementCount)return;
      dest.innerHTML=message("Reading race standings…");
      try{
        const rows=raceRows(await wcl.standings(raid.id,query.region,query.serverSlug),ids.length);
        dest.innerHTML=rows.length?`<div class="facts">${rows.map(r=>`<a href="${r.id&&Number.isSafeInteger(r.id)?"#guild/"+r.id:"#logs/guild/"+encodeURIComponent(r.name)}">
          <span>${r.rank??"—"}</span><b${guildStyle(r.faction)}>${safe(r.name)}</b><strong>${r.kills}/${ids.length}</strong><span>${safe(r.boss??"")}</span><span>${r.pulls!=null?count(r.pulls,"pull"):""}</span><span>${r.best!=null?safe(r.best)+"%":""}</span></a>`).join("")}</div>`:message("No readable live race for this selection. Recorded kills are shown below.");
      }catch(e){dest.innerHTML=message(error(e));}
    };
    const more=host.querySelector<HTMLButtonElement>(".moreRows button");
    if(more)more.onclick=async()=>{
      more.disabled=true;more.textContent="Loading…";
      try{await fetchPage();}
      catch(e){more.disabled=false;more.textContent="Retry";more.nextElementSibling!.textContent=error(e);}
    };
  }
  try{await fetchPage();}
  catch(e){if(online())host.innerHTML=message(error(e));}
}

function guideRooms(){
  return atlas.flatMap(raid=>raid.bosses.filter(id=>guideMaps.has(id)).map(encounter=>({encounter,name:seals[encounter][0],raid})));
}
function walkthroughLink(id:number){
  const featured=selectedGuideURL(id,"walkthrough");
  if(featured)return featured;
  const pull=guidePull(data,id);
  return pull?editorLink(preview(pull),{code:data.code,fight:pull.id,guide:id,step:0,opening:"walkthrough"},pull.duration):guideLink(id);
}
function guideLink(id:number,step=0){
  return roomURL(id)+"&guide="+id+"&step="+step;
}
// A guide can be edited in another tab. Keep deep links in the same order
// as its local copy, even when the author has removed all teaching steps.
function guidePreview(id:number){
  try{
    const raw=localStorage.getItem(guideKey(id));
    if(raw){
      const doc=readGuide(raw,id);
      return {...doc,steps:doc.steps??[],edited:true};
    }
  }catch{ /* The planner handles recovery of unreadable copies. */ }
  const doc=bossGuide(id,()=>0,{});
  return {...doc,steps:doc.steps!,edited:false};
}
// Resolve the chosen report in the editor tab. Old links survive a server
// restart, and a temporary import can never select another guild by fight ID.
function guideLaunch(code:string,fight:number,guide:number,mode:string):Launch{
  if(mode==="walkthrough")return {code,fight,guide,step:0,opening:"walkthrough"};
  if(mode==="live")return {code,fight,guide,ms:0};
  return {code,fight,guide,step:/^\d+$/.test(mode)?Number(mode):undefined,opening:"highlight"};
}
async function openGuideKill(id:number,mode:string,signal:AbortSignal){
  const kill=selectedKills.get(id);
  if(!kill||!/^(live|highlight|walkthrough|\d{1,3})$/.test(mode))throw Error("Unknown guide example.");
  const {code,fight,duration}=kill;
  const request=guideLaunch(code,fight,id,mode),step=request.step;
  signal.throwIfAborted();
  // Some lessons are recorded on a different attempt in the same archive.
  const example=step===undefined?undefined:guidePreview(id).steps[step]?.example;
  const source=example?.recording===kill.recording&&id===3341&&example.fight===39?39:fight;
  const base="/?fight="+source+"&run="+showcaseRun(id);
  location.replace(editorLink(base,{...request,fight:source},duration));
}
function watchGuide(id:number){
  const selected=selectedGuideURL(id,"live");
  if(selected)return `<a class="gold" href="${selected}" ${editorTarget}>${icon("play")}Watch live</a>`;
  const pull=guidePull(data,id);
  if(!pull)return "";
  return `<a class="gold" href="/?fight=${pull.id}&reviewFight=${pull.id}&guide=${id}&live=1&ms=0" ${editorTarget} title="Start at ${safe(pull.title)} · ${safe(pull.kind)} and follow every boss guide">${icon("play")}Watch live</a>`;
}
function guideStepLink(id:number,doc:ReturnType<typeof guidePreview>,index:number){
  const step=doc.steps[index],layer=step.cue===undefined?undefined:doc.layers[step.cue];
  const pull=layer&&guidePull(data,id,layer);
  const title=`<i>${String(index+1).padStart(2,"0")}</i>${safe(step.title)}`;
  const selected=layer&&selectedGuideURL(id,index);
  if(selected)return `<a href="${selected}" ${editorTarget} title="Replay · ${safe(selectedKills.get(id)!.guild)}">${title}${icon("play")}</a>`;
  const url=pull?editorLink(preview(pull),{code:data.code,fight:pull.id,guide:id,step:index,opening:"highlight"},pull.duration):guideLink(id,index);
  return `<a href="${url}" ${editorTarget} title="${pull?"Replay · "+pull.kind+" #"+pull.id:"Open walkthrough"}">${title}${pull?.kind==="Wipe"?`<small>Wipe #${pull.id}</small>`:""}${icon(pull?"play":"next")}</a>`;
}
function guideGuild(){
  return safe(data.code===showcase.code?showcase.guild:data.guild||data.title);
}
function highlightLink(id:number){
  const pull=guidePull(data,id),name=highlights.get(id)?.[1];
  const chosen=selectedKills.get(id),selected=selectedGuideURL(id,"highlight");
  if(selected&&chosen&&name)return `<a class="guideExample" href="${selected}" ${editorTarget} title="${safe(chosen.guild)} · ${safe(name)}">${icon("play")}<b>${safe(name)}</b><span>${clock(chosen.duration)} kill</span><strong>Watch highlight</strong></a>`;
  if(!pull||!name)return "";
  const href=editorLink(preview(pull),{code:data.code,fight:pull.id,guide:id,opening:"highlight"},pull.duration)+"&timeline=raid";
  return `<a class="guideExample" href="${href}" ${editorTarget} title="Replay ${safe(name)} in this run">${icon("play")}<b>${safe(name)}</b><span>${clock(pull.duration)} kill</span><strong>Watch highlight</strong></a>`;
}
function guideLibrary(){
  const rooms=guideRooms();
  const first=data.chapters.find(c=>c.encounterID&&guideSource(c.encounterID)&&!c.pending&&!c.reason&&c.duration>0);
  main.innerHTML=`<div class="wrap guideLibrary">
    <a class="under" href="#home">${icon("back")}Home</a>
    <div class="guideIntro">${title("Boss guides",rooms.length+" encounters · Follow a kill, loop a mechanic or edit a copy in the planner.")}
    ${first?`<a class="gold" href="/?fight=${first.id}&reviewFight=${first.id}&guide=${first.encounterID}&live=1&ms=0&timeline=raid" ${editorTarget}>${icon("play")}Watch Hyjal from the first boss</a>`:""}</div>
    ${atlas.map(raid=>`<h2 style="margin:32px 0 14px">${safe(raid.name)}</h2><div class="grid">${rooms.filter(r=>r.raid===raid).map(({name,encounter:id},i)=>{
      const source=guideSource(id)!,doc=guidePreview(id);
      return `<section class="guideCard">
        <a class="guideLead" href="${walkthroughLink(id)}" ${editorTarget}>${portrait(id)}<div>
          <small>${String(i+1).padStart(2,"0")} · ${doc.steps.length} steps · ${selectedKills.has(id)?safe(selectedKills.get(id)!.guild):guideGuild()}${doc.edited?" · Your copy":""}</small><h3>${safe(name)}</h3><span>${safe(doc.name)}</span></div>${icon("play")}</a>
        <div class="guideSteps">${doc.steps.map((_,index)=>guideStepLink(id,doc,index)).join("")}</div>
        ${doc.edited?"":highlightLink(id)}
        <footer><a href="${source.url}" target="_blank" rel="noopener noreferrer">Inspiration · ${source.name} ↗</a>
        <a href="${walkthroughLink(id)}" ${editorTarget}>Walkthrough</a>${watchGuide(id)}</footer>
      </section>`;
    }).join("")}</div>`).join("")}</div>`;
}

function dashboard(zoneArg="",bossArg=""){
  const raid=atlas.find(r=>r.id===+zoneArg)??atlas[0];
  const zone=raid.id,enc=raid.bosses.includes(+bossArg)?+bossArg:raid.bosses.length===1?raid.bosses[0]:0;
  zoneID=zone;
  const live=!!account;
  const metrics:Board[]=enc?["speed","dps","hps"]:["progress","speed","dps","tanks","hps","wdps"];
  const logURL="#logs/recent/"+zone+(enc?"/"+enc:"");
  const rankURL=(metric:string)=>`#rankings/${zone}/${enc||(metric==="wdps"?raid.complete:"all")}/${metric}`;
  main.innerHTML=`<div class="wrap dashboard">
    <div class="expansion raidHeading"><h1>Raid logs</h1>${openReport()}<a href="${logURL}">Reports</a><a href="#logs/mine">My reports</a><a href="#logs/character">${icon("person")}Characters</a><a href="#logs/guild">${icon("swords")}Guilds</a>
    </div>
    ${logLayout(`<div class="atlas">${atlas.map(r=>`<a href="#logs/overview/${r.id}" class="zone${r.id}" aria-current="${r===raid}">
      ${landscape(r.id)}${Array.from({length:16},(_,i)=>`<i class="firefly" style="left:${26+i*29%71}%;top:${43+i*37%64}%;animation-delay:-${i*3.79%9}s;animation-duration:${5+i%5}s"></i>`).join("")}<span>${r.name}</span><small>${r.size} players · ${r.bosses.length} ${r.bosses.length===1?"boss":"bosses"}</small></a>`).join("")}</div>
    ${raidNav(raid,enc,"home")}
    ${raid.bosses.length>1?`<div class="lineup"><a href="#logs/overview/${zone}" aria-current="${!enc}" class="allRaid">${icon("layers")}<b>Full raid</b></a>${raid.bosses.map(id=>`<a href="#logs/overview/${zone}/${id}" aria-current="${id===enc}" title="${safe(seals[id][0])}">${portrait(id)}<b>${safe(seals[id][1])}</b></a>`).join("")}</div>`:""}
    <div class="bossTitle">${enc?portrait(enc):""}<div><h2>${enc?safe(seals[enc][0]):raid.name}</h2><small>${live?(enc?"World rankings":"Complete raid rankings · World"):"Connect Warcraft Logs to see world rankings and recent kills here."}</small></div>
      ${live?`<a class="soft" href="${logURL}">${icon("logs")}${enc?"Boss reports":"All reports"}</a>`:actions("Connect WCL")}
    </div>
    ${live&&!enc?'<section class="nightPulse"></section>':""}
    <div class="boards">${metrics.map(m=>`<section>${section(boardNames[m],rankURL(m),"View all")}<div id="board-${m}">${message("Loading rankings…")}</div></section>`).join("")}</div>
    ${categoryLinks(zone,enc)}
    <div class="below"><section>${section(enc?"Recent kills · "+safe(seals[enc][1]):"Recent kills",logURL,"All reports")}<div id="kills"></div></section></div>`)}
    </div>`;
  bindReport();
  const strip=main.querySelector<HTMLElement>(".lineup");
  if(strip){
    const active=$('[aria-current=true]',strip);
    strip.scrollLeft=active.offsetLeft-strip.offsetLeft-(strip.clientWidth-active.offsetWidth)/2;
  }
  initShelf();
  if(!live)return;
  const feed=wcl.recent(zone,1);
  killFeed($("#kills"),feed,enc);
  if(!enc){
    const pulse=$(".nightPulse");
    void feed.then(({data:logs})=>{
      if(!pulse.isConnected)return;
      const stats=progression(logs).filter(g=>raid.bosses.includes(g.boss)).sort((a,b)=>b.rows.at(-1)!.end-a.rows.at(-1)!.end);
      if(!stats.length)return;
      pulse.innerHTML=section("Latest activity",logURL,count(logs.length,"recent report"))+
        `<div class="pulseList">${stats.map(g=>{
          const {report,c,end}=g.rows.at(-1)!;
          const name=report.guild?.name??report.owner?.name??report.title;
          return `<article><a href="${chapterURL(report.code,c.id)}">${portrait(g.boss)}<div class="desc"><b>${safe(seals[g.boss][1])}</b><small>${safe(name)} · ${rankDate(end)}</small></div></a>
          <div class="desc"><b class="${c.kind}">${c.kind==="Kill"?clock(c.duration):c.remaining==null?"Wipe":safe(percentLeft(c))+" left"}</b><small>${g.kills} / ${g.rows.length} kills</small></div>
          ${playButton(report.code,c.id,c.title)}</article>`;
        }).join("")}</div>`;
    }).catch(()=>{});
  }
  const signal=controller.signal;
  const boardHost=$(".boards");
  let scope:RankingSearch;
  const results=(async()=>{
    const raids=categories??await wcl.raids();
    signal.throwIfAborted();categories=raids;
    const r=raids.find(r=>r.zoneID===zone&&(!enc||r.encounters.some(e=>e.id===enc)));
    const d=r?.difficulties[0],partition=r?.partitions.find(p=>p.default)??r?.partitions[0];
    if(!d||!partition)throw Error("No ranking category for this encounter.");
    const selection={encounter:enc||raid.complete,partition:partition.id,difficulty:d.id,size:d.sizes.length===1?d.sizes[0]:null};
    scope={...selection,metric:"progress",region:"",className:"",page:1};
    return wcl.boards(selection,metrics);
  })();
  async function scores(metric:Board){
    const host=$("#board-"+metric),guild=isGuildBoard(metric);
    try{
      const entries=(await results)[metric];
      if(!host.isConnected)return;
      if(entries instanceof Error)throw entries;
      if(!entries.length&&metric==="progress"){
        host.innerHTML=message("No recorded clears.");
        return;
      }
      host.innerHTML=entries.slice(0,3).map((r,i)=>{
        const color=guild?factionColor(r.faction)??"inherit":classes[r.className??""]??"inherit";
        const url=rankProfile(r,guild);
        const result=rankingLink(r,metric,!enc);
        const detail=[!guild&&linkedGuild(r),safe([r.server,r.region?.toUpperCase()].filter(Boolean).join(" "))||safe(r.className)].filter(Boolean).join(" · ");
        return `<div class="place" style="--class:${color}"><span>${r.position??i+1}</span>${guild?"":specImage(r.className,r.spec)}<div class="person"><a class="identity" href="${url}"${guild?guildStyle(r.faction):""}><b>${safe(r.name)}</b></a><small>${detail}</small></div>
          <a ${result?`href="${result}" title="View report"`:""}>${metric==="progress"?`<span class="clearTime">${raid.bosses.length}/${raid.bosses.length}<small>${safe(rankingValue(r,metric))}</small></span>`:safe(rankingValue(r,metric))}${result?icon("next"):""}</a>
          ${enc?rankedPlay(r,metric):r.reportCode?`<button class="launchPull" data-map="${zone===3002?2981:3052}" data-code="${safe(r.reportCode)}" title="Replay full run" aria-label="Replay ${safe(r.name)} · Full run">${icon("play")}</button>`:""}${metric==="progress"?"":`<i style="width:${Math.min(100,100*(guild?entries[0].amount/(r.amount||1):r.amount/(entries[0].amount||1)))}%"></i>`}</div>`;
      }).join("")||message(metric==="wdps"?"No weighted scores published.":enc?"No rankings for this encounter.":"No complete runs ranked by WCL.");
    }catch(e){host.innerHTML=message(error(e));}
  }
  function showProgress(){
    $(".bossTitle h2").textContent=raid.name;
    $(".bossTitle small").textContent="Boss progress · Select a kill to open its report";
    boardHost.classList.add("progressView");
    void allBosses(boardHost,raid,scope,new URLSearchParams(),true);
  }
  results.then(boards=>{
    if(signal.aborted||!boardHost.isConnected)return;
    if(!enc&&!Object.values(boards).some(rows=>Array.isArray(rows)&&rows.length))showProgress();
    else metrics.forEach(scores);
  },e=>{
    if(signal.aborted||!boardHost.isConnected)return;
    if(!enc&&scope&&error(e)==="No ranking category returned by WCL.")showProgress();
    else boardHost.innerHTML=message(error(e));
  });
}
function initShelf(){
  const side=main.querySelector<HTMLDetailsElement>(".logSide");
  const stars=following();
  const buttons=main.querySelectorAll<HTMLButtonElement>(".starProfile button");
  const uploads=$("#uploads");
  let started=false;
  $("#findProfile").onclick=lookup;
  paintHistory();
  const recent=(logs:ListingPage["data"])=>latestRuns(logs).map(l=>runRow({code:l.code,title:l.title,startTime:l.startTime,zone:l.zone?.name})).join("")||"<p>No reports available.</p>";
  async function expand(i:number){
    const ref=stars[i],button=buttons[i];
    const show=button.getAttribute("aria-expanded")!=="true";
    expandedStar=show?profilePath(ref):"";
    buttons.forEach((b,j)=>{
      b.setAttribute("aria-expanded",String(show&&j===i));
      $("#starRuns"+j).hidden=!show||j!==i;
    });
    const panel=$("#starRuns"+i);
    if(!show||panel.dataset.loaded)return;
    panel.dataset.loaded="true";
    panel.innerHTML="<p>Finding recent runs…</p>";
    try{
      const response=await wcl.find(ref.kind,ref.name,ref.realm,ref.region,1);
      if(!panel.isConnected)return;
      const color=response.player?.className?classes[response.player.className]:factionColor(response.guild?.faction);
      if(color)$("b",button.parentElement!).style.color=color;
      panel.innerHTML=recent(response.data);
    }catch(e){
      delete panel.dataset.loaded;
      panel.innerHTML=`<p>${safe(error(e))}</p>`;
    }
  }
  buttons.forEach((button,i)=>button.onclick=()=>void expand(i));
  function start(){
    if(started||!account||!uploads.isConnected||side&&!side.open)return;
    started=true;
    if(stars.length&&expandedStar!=="")void expand(Math.max(0,stars.findIndex(p=>profilePath(p)===expandedStar)));
    uploads.innerHTML="<p>Finding reports…</p>";
    wcl.reports({userID:account.id,page:1}).then(({data})=>{
      uploads.innerHTML=recent(data);
    }).catch(e=>uploads.innerHTML=`<p>${safe(error(e))}</p>`);
  }
  if(side){
    side.ontoggle=start;
    const wide=matchMedia("(min-width: 1050px)");
    wide.addEventListener("change",()=>{side.open=wide.matches;},{signal:controller.signal});
  }
  start();
}
async function killFeed(host:HTMLElement,feed:Promise<ListingPage>,enc:number){
  host.innerHTML=message("Checking recent reports…");
  try{
    const page=await feed;
    if(!host.isConnected)return;
    const {kills}=raidActivity(page.data);
    host.innerHTML=kills.filter(k=>!enc||k.c.encounterID===enc).slice(0,12).map(({report,c,time})=>{
      const date=new Date(time);
      const href=chapterURL(report.code,c.id);
      return `<div class="killRow"><a href="${href}" aria-label="View ${safe(c.title)}">${portrait(c.encounterID!)}</a>
        <span class="desc"><a href="${href}"><b>${safe(c.title)}</b></a><small>${report.guild?guildName(report.guild):safe(report.owner?.name??report.title)}</small></span>
        <a class="killTime" href="${href}" title="Open pull · ${safe(date.toLocaleString())}">${clock(c.duration)}<small>${safe(date.toLocaleString(undefined,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}))}</small></a>
        ${playButton(report.code,c.id,c.title)}</div>`;
    }).join("")||message("No kills in the latest reports for this encounter.");
  }catch(e){host.innerHTML=message(error(e));}
}
function lookup(){
  $("#lookup").innerHTML=searchInput(tab()==="logs"?"Search bosses, players, guilds or paste a log link":"Search bosses, players, plans or paste a log link")+`<button type="button" aria-label="Close">${icon("close")}</button>`;
  const form=$<HTMLFormElement>("#lookup"),input=$<HTMLInputElement>("input",form),results=$("#matches");
  $("button",form).onclick=()=>dialog.close();
  const items=tab()==="logs"?[]:listDrafts(localStorage,planningRooms(),guideKey).rows.filter(r=>!r.meta.trash);
  const books=tab()==="logs"?[]:raidIndex(localStorage);
  const local=location.hash==="#collection"||location.hash.startsWith(chapterURL(data.code))||
    (tab()==="logs"&&logTab==="local"&&location.hash.startsWith("#logs"));
  function show(){
    const q=input.value.trim(),ref=parseReport(q);
    const row=(href:string,label:string,tag:string,graphic:string)=>`<a class="item" href="${safe(href)}">${graphic}<b>${safe(label)}</b><small>${safe(tag)}</small></a>`;
    const list=ref?[row(chapterURL(ref.code,ref.fight),"Open "+ref.code,"Report",icon("logs"))]:[
      ...following().filter(p=>match(p.name+" "+p.realm,q)).map(p=>row(profilePath(p)+"?raid="+zoneID,p.name,p.realm+" · "+p.region.toUpperCase()+" · Starred",icon(p.kind==="guild"?"swords":"person"))),
      ...(visits?.entries()??[]).filter(r=>match(r.title+" "+(r.zone??""),q)).map(r=>row(chapterURL(r.code),r.title,"Recently viewed",icon("time"))),
      ...[...historyRows].reverse().filter(([,r])=>match(r.current.title+" "+r.name,q)).map(([href,r])=>row(href,r.current.title,r.current.kind+" · "+clock(r.current.duration)+" · Recent",portrait(r.current.encounterID??0))),
      ...books.filter(p=>match([p.name,atlas.find(a=>a.id===p.raid)?.name,...p.bosses.map(id=>seals[id]?.[0])].join(" "),q))
        .map(p=>row("#plans/raid/"+p.key,p.name,"Whole raid · "+p.bosses.length+(p.bosses.length===1?" boss":" bosses"),icon("layers"))),
      ...items.filter(p=>match(p.room.name+" "+p.doc.name,q)).map(p=>row(fileURL(p,{roomURL,guideLink}),p.doc.name,p.room.name,icon("plans"))),
      ...atlas.filter(r=>match(r.name,q)).map(r=>row("#logs/overview/"+r.id,r.name,"Raid",icon("swords"))),
      ...atlas.flatMap(r=>r.bosses.filter(id=>q&&match(seals[id][0],q)).map(id=>row("#logs/overview/"+r.id+"/"+id,seals[id][0],r.name,tile(id)))),
      ...(local?encounters(data.chapters).filter(b=>match(b.chosen.title,q)).map(b=>row(chapterURL(data.code,b.chosen.id),b.chosen.title,"Local · "+count(b.pulls.length,"pull"),tile(b.id))):[]),
      ...(local?aggregate(data).filter(p=>match(p.name,q)).map(p=>row(chapterURL(data.code,"player/"+p.id),p.name,"Local · "+p.role+" · "+count(p.pulls,"pull"),icon("person"))):[]),
      ...[...reports.values()].filter(r=>q&&!visits?.entries().some(v=>v.code===r.code)&&match(r.title,q)).map(r=>row(chapterURL(r.code),r.title,"Report",icon("book"))),
      ...(local&&match(data.title+" "+data.zone,q)?[localRow()]:[]),
      ...(q?["character","guild","realm"].map(kind=>row("#logs/"+kind+"/"+encodeURIComponent(q),"Find "+q,kind,icon("search"))):[])
    ];
    results.innerHTML=list.join("")||message("Nothing matched.");
  }
  input.oninput=show;results.onclick=e=>{if((e.target as Element).closest("a"))dialog.close();};
  form.onsubmit=e=>{e.preventDefault();results.querySelector("a")?.click();};
  dialog.showModal();show();input.focus();
}
const zones:[number,string][]=[[3002,"Hyjal Summit"],[3003,"Barrow Deeps"],[3001,"Onyxia"]];
const classOptions=()=>options([["","All classes"],...Object.keys(classes).sort().map(k=>[k,k] as [string,string])]);
let logTab="recent",guild=0,searchName="",realm="",region="eu",page=1,zoneID=3002,days=0;
function pagination(n:number,more:boolean,select:(page:number)=>void){
  if(n===1&&!more)return;
  $("#pager").innerHTML=`<button ${n===1?"disabled":""}>Previous</button> Page ${n} <button ${more?"":"disabled"}>Next</button>`;
  $("#pager").querySelectorAll("button").forEach((el,i)=>el.onclick=()=>select(n+(i?1:-1)));
}
function openReport(){
  return `<form class="tools" id="open">${searchInput("Paste a Warcraft Logs link or report code")}<button class="gold">Open report ${icon("right")}</button></form>`;
}
function bindReport(){
  $("#open").onsubmit=e=>{
    e.preventDefault();const input=$<HTMLInputElement>("#open input"),ref=parseReport(input.value);
    if(ref)go(chapterURL(ref.code,ref.fight));
    else {input.focus();notify("Enter a Warcraft Logs report URL or its 16-character code.");}
  };
}
const dateLabel=(time:number)=>new Date(time).toLocaleDateString(undefined,{day:"numeric",month:"short"});
function banner(raid:typeof atlas[number],heading:string,detail:string){
  return `<div class="journalArt zone${raid.id}">${landscape(raid.id)}<div><small>${safe(detail)}</small><h2>${safe(heading)}</h2></div></div>`;
}
function rosterBar(players:ReturnType<typeof participants>){
  const roles=new Map<string,string[]>();
  for(const p of players){
    if(!roles.has(p.role))roles.set(p.role,[]);
    roles.get(p.role)!.push(p.name);
  }
  return players.length?`<span class="composition" aria-label="Raid composition">${[...roles].sort(([a],[b])=>a.localeCompare(b)).map(([role,names])=>
    `<i style="flex:${names.length};background:${classes[role]??"var(--dim)"}" title="${safe(role)} · ${names.length}&#10;${safe(names.join(", "))}"></i>`).join("")}</span>`:"";
}
function journalRow({report,groups,kills,wipes,duration}:ReturnType<typeof reportRows>[number],raid?:typeof atlas[number]){
  const idsInView=new Set(groups.flatMap(g=>g.pulls.map(c=>c.id)));
  const players=participants([{...report,fights:report.fights?.filter(f=>idsInView.has(f.id))}]),date=new Date(report.startTime);
  const runs=availableRuns({gameVersion:"forever",fights:report.fights??[]});
  const first=report.code===data.code&&data.chapters.find(c=>!c.reason&&c.duration>0);
  const full=first?`<a class="soft" href="${preview(first)}&timeline=raid" ${editorTarget}>${icon("play")}Full run</a>`:runs.length===1&&report.code!==data.code?
    `<button class="launchPull fullReplay" data-code="${safe(report.code)}" data-map="${runs[0].map}" aria-label="Replay full run · ${safe(report.title)}">${icon("play")}Full run</button>`:"";
  const ids=[...new Set([...(raid?.bosses??[]),...groups.map(g=>g.id)])];
  const guild=report.guild?.server?guildName(report.guild):safe(report.guild?.name??report.owner?.name);
  const region=report.guild?.server?.region?.slug||report.region?.slug;
  return `<article class="journalRow">
    <div class="journalTop"><div><a href="${chapterURL(report.code)}">${safe(report.title||report.zone?.name||"Raid report")}</a>
      <small>${guild}${guild?" · ":""}${dateLabel(report.startTime)} · ${date.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})} · ${clock(duration)}</small></div>
      <div class="journalScore"><b class="Kill">${count(kills,"kill")}</b><small>${count(wipes,"wipe")}</small></div>${full}</div>
    ${groups.length?`<div class="medallions">${ids.map(id=>{
      const g=groups.find(g=>g.id===id);
      if(!g)return `<span class="absent" title="${safe(seals[id]?.[0])} · No matching pulls">${portrait(id)}</span>`;
      const best=g.pulls.filter(c=>c.kind==="Kill").sort((a,b)=>a.duration-b.duration)[0]??closestWipe(g.pulls)??g.chosen;
      const result=best.kind==="Kill"?"Fastest kill · "+clock(best.duration):best.remaining!=null?"Best wipe · "+percentLeft(best)+" left":"Wipe · "+clock(best.duration);
      return `<a class="${best.kind}" href="${chapterURL(report.code,best.id)}" aria-label="${safe(best.title+" · "+result)}">${portrait(id)}<i>${g.pulls.length>1?g.pulls.length:icon(best.kind==="Kill"?"check":"close")}</i><span class="runTip"><b>${safe(best.title)}</b>${safe(result)} · ${count(g.pulls.length,"pull")}</span></a>`;
    }).join("")}</div>`:""}
    <details class="runBreakdown"><summary>${icon("down")} ${count(kills+wipes,"attempt")}${players.length?" · "+count(players.length,"player"):""} ${rosterBar(players)}</summary>
      <div class="runRoster">${players.map(p=>{
        const text=`<b style="color:${classes[p.role]??"inherit"}">${safe(p.name)}</b>`;
        return p.realm&&region?`<a href="${profilePath({kind:"character",name:p.name,realm:p.realm,region:region.toLowerCase()})}?raid=${raid?.id??zoneID}">${text}</a>`:text;
      }).join("")}</div>
      <div class="runTries">${groups.flatMap(g=>g.pulls).sort((a,b)=>a.start-b.start).map(c=>`<div><a href="${chapterURL(report.code,c.id)}">${portrait(c.encounterID!)}<b>${safe(c.title)}</b>${badge(c)}${healthLabel(c)}<time>${clock(c.duration)}</time></a>${playButton(report.code,c.id,c.title)}</div>`).join("")}</div>
    </details>
  </article>`;
}
function comparison(host:HTMLElement,days:Night[]){
  if(days.length<2){host.innerHTML=message("Two recorded nights are needed for a comparison.");return;}
  const choices=days.map((n,i)=>[i,n.day] as [number,string]);
  host.innerHTML=`<div class="tools"><select aria-label="First night">${options(choices,1)}</select>${icon("right")}<select aria-label="Second night">${options(choices,0)}</select></div><div class="duel"></div>`;
  const [a,b]=host.querySelectorAll("select"),out=$(".duel",host);
  function paint(){
    const left=days[+a.value],right=days[+b.value],{joined,absent}=rosterChange(left,right);
    if(left===right){out.innerHTML=message("Choose two different nights.");return;}
    const names=(label:string,list:typeof joined)=>list.length?`<p><b>${label}</b> ${list.map(p=>`<span style="color:${classes[p.role]??"inherit"}">${safe(p.name)}</span>`).join(", ")}</p>`:"";
    const cell=(group:Night["groups"][number]|undefined)=>{
      const r=group?.fastest??group?.best??group?.rows.at(-1);
      return r?`<a class="${r.c.kind}" href="${chapterURL(r.report.code,r.c.id)}">${r.c.kind==="Kill"?clock(r.c.duration):r.c.remaining!=null?percentLeft(r.c)+" left":"Wipe"}<small>${count(group!.rows.length,"pull")}</small></a>`:"<span>—</span>";
    };
    out.innerHTML=`<div class="duelRow"><b>Fastest kill / best wipe</b><span>${dateLabel(left.logs[0].startTime)}</span><span>${dateLabel(right.logs[0].startTime)}</span><small>Kill time</small></div>`+
      compareNights(left,right).map(({boss,x,y,delta:d})=>`<div class="duelRow"><b>${portrait(boss)}${safe((x??y)!.rows[0].c.title)}</b>${cell(x)}${cell(y)}<strong class="${d==null||!d?"":d<0?"Kill":"Wipe"}">${d==null?"—":(d>0?"+":d<0?"−":"")+clock(Math.abs(d))}</strong></div>`).join("")+
      (left.players.length&&right.players.length?names("Only on the second night",joined)+names("Only on the first night",absent):"");
  }
  a.onchange=b.onchange=paint;paint();
}
function nightJournal(host:HTMLElement,logs:Listing[]){
  const days=nights(logs);
  if(!days.length){host.innerHTML=message("No reports for this account.");return;}
  const saved=visits?.resume(),last=saved??visits?.entries().find(r=>r.fight&&r.boss);
  host.innerHTML=`<div class="journalHead"><h2>${count(days.length,"raid night")}</h2><small>${count(logs.length,"report")} on this page</small>
    ${last?`<button class="launchPull fullReplay" data-resume data-code="${safe(last.code)}" data-fight="${last.fight}" data-ms="${saved?.ms??0}">${resumeLabel(last.boss!,saved?.ms??0)}</button>`:""}</div>
    <div class="journalTabs">${["Nights","Calendar","Compare","Personal bests"].map((label,i)=>`<button aria-pressed="${!i}">${label}</button>`).join("")}</div><div id="journalBody"></div>`;
  const tabs=host.querySelectorAll<HTMLButtonElement>(".journalTabs button"),out=$("#journalBody",host);
  function pick(i:number){
    tabs.forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));
    out.replaceChildren();
    if(i===1)return nightReview(out,logs,true);
    if(i===2)return comparison(out,days);
    if(i===3)return personalBests(out,logs);
    out.innerHTML=days.map(day=>`<section class="nightEntry"><div class="journalHead"><h3>${safe(day.day)}</h3><span>${count(day.kills,"kill")} · ${count(day.wipes,"wipe")}</span></div>
      ${reportRows(day.logs,{encounter:0,result:"",min:0,role:""},"recent").map(row=>journalRow(row,atlas.find(a=>a.id===row.report.zone?.id))).join("")}</section>`).join("");
  }
  tabs.forEach((b,i)=>b.onclick=()=>pick(i));pick(0);
}

function personalBests(host:HTMLElement,logs:Listing[]){
  const players=participants(logs);
  const groups=progression(logs).filter(g=>g.kills>0);
  if(!players.length||!groups.length){host.innerHTML=message("No kills with player data in these reports.");return;}
  const recent=following().find(p=>p.kind==="character");
  const index=players.findIndex(p=>p.name===recent?.name&&p.realm===recent.realm);
  host.innerHTML=`<form class="tools"><select aria-label="Player">${options(players.map((p,i)=>[i,p.name+" · "+p.realm]),Math.max(index,0))}</select>
    <select aria-label="Boss">${options(groups.map(g=>[g.boss,g.rows[0].c.title]))}</select>
    <select aria-label="Performance metric"><option>DPS</option><option>HPS</option></select><button class="gold">Compare kills</button></form>
    <div class="personalTrend"><p>Choose your character to compare recorded kills across the reports on this page.</p></div>`;
  const form=$<HTMLFormElement>("form",host),[player,boss,metric]=form.querySelectorAll("select");
  let job=0;
  form.onchange=()=>{job++;$(".personalTrend",host).replaceChildren();};
  form.onsubmit=async e=>{
    e.preventDefault();
    const ticket=++job,signal=controller.signal,out=$(".personalTrend",host);
    const p=players[+player.value],key=metric.value;
    const series:{code:string;fight:number;value:number;date:number;actor:number}[]=[];
    const pulls=groups.find(g=>g.boss===+boss.value)!.rows.filter(r=>r.c.kind==="Kill");
    try{
      for(const {report,c,start} of pulls){
        if(!out.isConnected||job!==ticket)return;
        const actors=report.masterData!.actors.filter(a=>a.name===p.name&&(a.server||report.guild?.server?.slug||"")===p.realm);
        if(actors.length!==1||!report.fights?.find(f=>f.id===c.id)?.friendlyPlayers.includes(actors[0].id))continue;
        out.innerHTML=message("Reading kills · "+dateLabel(start));
        const score=tableRows(await wcl.table(report.code,[c.id],key==="DPS"?"DamageDone":"Healing",signal)).find(r=>r.id===actors[0].id);
        if(score)series.push({code:report.code,fight:c.id,value:score.total*1000/c.duration,date:start,actor:score.id});
      }
      if(job!==ticket)return;
      const best=Math.max(...series.map(s=>s.value));
      out.innerHTML=series.length?`<p>${safe(p.name)} · Best of ${count(series.length,"recorded kill")} · <strong>${best.toFixed(1)} ${key}</strong></p>`+series.map(r=>
        `<div class="trendLine"><a href="${chapterURL(r.code,r.fight)}?metric=${key==="DPS"?"damage":"healing"}&actor=${encodeURIComponent(p.name)}"><i style="width:${100*r.value/Math.max(1,best)}%"></i>${dateLabel(r.date)} · #${r.fight}<b>${r.value===best?"★ ":""}${r.value.toFixed(1)} ${key}</b></a>${playActor(r.code,r.fight,p.name,r.actor)}</div>`).join(""):message("No matching kill data for this character.");
    }catch(e){if(job===ticket)out.innerHTML=message(error(e));}
  };
}
function playActor(code:string,fight:number,name:string,actor:number){
  return `<button class="launchPull" data-code="${safe(code)}" data-fight="${fight}" data-actor="${actor}" title="Follow ${safe(name)} in 3D" aria-label="Follow ${safe(name)} in 3D">${icon("play")}</button>`;
}

async function directory(kind:"guild"|"character",filters:HTMLElement,list:HTMLElement){
  const raid=atlas.find(a=>a.id===zoneID)??atlas[0];
  const guild=kind==="guild";
  filters.insertAdjacentHTML("afterbegin",banner(raid,guild?"Guilds":"Characters",raid.name+" · Recent activity"));
  const choices=new Map<string,{ref:Profile;role?:string;color?:string;logs:Listing[]}>();
  const saved=new Set(following().map(p=>profilePath(p).toLowerCase()));
  function add(ref:Profile,log:Listing,role?:string,color?:string){
    const key=profilePath(ref).toLowerCase();
    if(!choices.has(key))choices.set(key,{ref,role,color,logs:[]});
    const group=choices.get(key)!;
    if(group.logs.at(-1)!==log)group.logs.push(log);
  }
  list.innerHTML=message("Reading recent reports…");
  try{
    const {data:logs}=await wcl.recent(raid.id,1);
    if(!list.isConnected)return;
    for(const log of logs){
      const g=log.guild,region=(g?.server?.region?.slug||log.region?.slug)?.toLowerCase();
      if(!region)continue;
      if(guild){
        if(g?.server?.slug)add({kind,name:g.name,realm:g.server.slug,region},log,undefined,factionColor(faction(g.faction)));
      }else for(const p of participants([log]))if(p.realm)add({kind,name:p.name,realm:p.realm,region},log,p.role,classes[p.role]);
    }
    const items=[...choices].map(([key,v])=>({...v,star:saved.has(key)})).sort((a,b)=>Number(b.star)-Number(a.star)||b.logs.length-a.logs.length);
    if(!items.length){list.innerHTML=message("No matching profiles in recent reports.");return;}
    list.innerHTML=`<div class="journalHead"><h3>Recently active</h3><span>${count(logs.length,"report")} · ${count(items.length,kind+" profile")}</span></div><div class="activeProfiles"></div>`;
    const grid=$(".activeProfiles",list),more=document.createElement("button");
    more.className="soft";more.textContent="Show more";list.append(more);
    let offset=0;
    function paint(){
      grid.insertAdjacentHTML("beforeend",items.slice(offset,offset+24).map(({ref,logs,star,role,color})=>{
        const pick=guild?undefined:characterPull(logs[0],ref);
        const win=guild?progression(logs).filter(g=>g.kills).length:0;
        return `<div class="activeEntry" style="--identity:${color??"var(--dim)"}">
          <a href="${profilePath(ref)}?raid=${raid.id}"><b>${star?icon("star"):""}${safe(ref.name)}</b>
          <small>${safe(role||win+" / "+raid.bosses.length+" defeated")} · ${safe(ref.realm)} ${safe(ref.region.toUpperCase())}</small></a>
          ${pick?playActor(logs[0].code,pick.fight.id,ref.name,pick.actor.id):`<a class="reportJump" href="${chapterURL(logs[0].code)}" title="Latest report">${icon("next")}</a>`}</div>`;
      }).join(""));
      offset+=24;more.hidden=offset>=items.length;
    }
    more.onclick=paint;paint();
  }catch(e){if(list.isConnected)list.innerHTML=message(error(e));}
}

function logs(kind?:string,name?:string){
  if(kind==="local")logTab="local";
  if(kind==="mine"){logTab="mine";guild=0;page=1;}
  if(kind==="guild"||kind==="character"){logTab=kind;searchName=decodeURIComponent(name??"");page=1;}
  if(kind==="realm"){logTab=kind;realm=decodeURIComponent(name??"");page=1;}
  if(kind==="recent"){logTab="recent";zoneID=zones.find(z=>z[0]===Number(name))?.[0]??3002;page=1;}
  main.innerHTML=`<div class="wrap logsPage"><div class="logHeading"><h1>Raid logs</h1>
    ${openReport()}</div>
    ${logLayout(`<div class="tools" id="sources">${Object.entries({recent:"All reports",mine:"My reports",guild:"Guild",character:"Character",realm:"Realm",local:"Local report"}).map(([key,text])=>
      `<button aria-pressed="${logTab===key}" data-tab="${key}">${text}</button>`).join("")}</div>
    <section id="filters"></section><div id="profile"></div><div id="list"></div><div id="pager"></div>`)}</div>`;
  bindReport();initShelf();
  $("#sources").querySelectorAll("button").forEach(b=>b.onclick=()=>{
    go("#logs/"+b.dataset.tab);
  });
  const list=$("#list"),filters=$("#filters");
  if(logTab==="local"){
    list.innerHTML=localRow()+`<h2>Boss encounters</h2><div class="grid">${encounters(data.chapters).map(({id,chosen,pulls})=>
      `<a class="item" href="${chapterURL(data.code,chosen.id)}">${tile(id)}<span class="desc"><b>${safe(chosen.title)}</b><small>${count(pulls.length,"pull")} · ${clock(chosen.duration)}</small></span>${badge(chosen)}</a>`).join("")}</div>`;
    return;
  }
  if(logTab==="recent"){recentReports(filters,list);return;}
  if(!account){list.innerHTML=connectRequired();return;}
  let request=0;
  async function load(n:number){
    const seq=++request;
    page=n;$("#pager").innerHTML="";$("#profile").innerHTML="";list.innerHTML=message("Finding reports…");
    try{
      if(logTab==="realm"){
        const result=await wcl.guilds(realm.toLowerCase().trim().replace(/\s+/g,"-"),region,n);
        if(!list.isConnected||seq!==request)return;
        list.innerHTML=result.data.map(g=>`<button class="item" data-guild="${safe(g.name)}">${icon("swords")}<span class="desc"><b${guildStyle(g.faction)}>${safe(g.name)}</b><small>${safe(g.server.name)} · ${safe(g.faction?.name)}</small></span>${icon("next")}</button>`).join("")||message("No guilds found.");
        list.querySelectorAll("button").forEach((b,i)=>b.onclick=()=>go(guildPath(result.data[i])));
        const p=new URLSearchParams({region,realm:realm.toLowerCase().trim().replace(/\s+/g,"-")});
        $("#profile").innerHTML=`<div class="bossSummary"><b>${safe(realm)} · ${safe(region.toUpperCase())}</b><div class="tools">${atlas.map(a=>`<a href="#rankings/${a.id}/all/progress?${p}">${a.name} ${icon("right")}</a>`).join("")}</div></div>`;
        pagination(n,result.has_more_pages,load);return;
      }
      const response:ListingPage=await wcl.reports({...(guild?{guildID:guild}:{userID:account!.id}),page,detailed:true});
      if(!list.isConnected||seq!==request)return;
      nightJournal(list,response.data);
      pagination(page,response.has_more_pages,load);
    }catch(e){if(seq===request)list.innerHTML=message(error(e));}
  }
  if(logTab==="mine"){
    if(account.guilds.length){
      filters.innerHTML=`<select aria-label="Report owner">${options([[0,"My uploads"],...account.guilds.map(g=>[g.id,g.name] as [number,string])],guild)}</select>`;
      $<HTMLSelectElement>("select",filters).onchange=e=>{guild=Number((e.target as HTMLSelectElement).value);load(1);};
    }
    load(page);
  }else{
    filters.innerHTML=`<form class="tools"><input ${logTab==="realm"?"hidden":"required"} maxlength="100" placeholder="${logTab==="guild"?"Guild":"Character"} name" value="${safe(searchName)}"><input required list="realms" placeholder="Realm" value="${safe(realm)}"><datalist id="realms"></datalist><select aria-label="Region">${regionOptions(region)}</select><button class="gold">Search</button></form>`;
    if(logTab==="guild"||logTab==="character")void directory(logTab,filters,list);
    const regionSelect=$<HTMLSelectElement>("select",filters);
    async function realms(){
      const current=regionSelect.value,menu=$("#realms");
      try{
        const result=await wcl.realms(current);
        if(regionSelect.value===current)menu.innerHTML=options(result.map(r=>[r.slug,r.name]));
      }catch{menu.innerHTML="";}
    }
    regionSelect.onchange=realms;realms();
    $("form",filters).onsubmit=e=>{
      e.preventDefault();const inputs=filters.querySelectorAll("input");
      searchName=inputs[0].value.trim();realm=inputs[1].value.trim();region=$<HTMLSelectElement>("select",filters).value;
      searchOrLoad();
    };
    function searchOrLoad(){
      if(logTab==="guild"||logTab==="character")go(profilePath({kind:logTab,name:searchName,realm,region}));
      else load(1);
    }
    if(realm&&logTab==="realm")load(page);
  }
}
function recentReports(filters:HTMLElement,list:HTMLElement){
  const requested=Number(location.hash.split("?")[0].split("/")[3]);
  const area=atlas.find(r=>r.id===zoneID)!;
  const initial=area.bosses.includes(requested)?requested:0;
  if(!account){
    filters.innerHTML=raidNav(area,initial,"logs");
    list.innerHTML=`<div class="bossTitle">${initial?portrait(initial):""}<div><h2>${initial?safe(seals[initial][0]):area.name} reports</h2>
      <small>Connect Warcraft Logs to browse reports here.</small></div>
      ${actions("Connect WCL")}</div>`;
    return;
  }
  const refreshNav=()=>$("#reportNav").innerHTML=raidNav(atlas.find(r=>r.id===zoneID)!,Number(boss.value),"logs");
  filters.innerHTML=`<div id="reportNav"></div><div class="tools reportTools"><select hidden aria-label="Raid">${options(zones,zoneID)}</select>
    <select aria-label="Date range">${options([[1,"Last 24 hours"],[7,"Last 7 days"],[30,"Last 30 days"],[0,"All dates"]],days)}</select>
    <select aria-label="Boss"><option value="">All bosses</option></select>
      <select aria-label="Kills and wipes">${options([["","Kills and wipes"],["Kill","Kills"],["Wipe","Wipes"]])}</select>
      <select aria-label="Minimum pull length">${options([[0,"Any duration"],[15,"15s or longer"],[30,"30s or longer"],[60,"1m or longer"],[90,"90s or longer"],[120,"2m or longer"],[180,"3m or longer"],[300,"5m or longer"]])}</select>
      <select aria-label="Class">${classOptions()}</select>
    <select aria-label="Sort reports">${options([["recent","Newest"],["duration","Longest run"],["kills","Most kills"],["wipes","Most wipes"],["guild","Guild"]])}</select></div>`;
  const [zone,range,boss,result,min,role,order]=filters.querySelectorAll("select");
  const search=document.createElement("input");search.type="search";search.placeholder="Guild, player, uploader…";search.setAttribute("aria-label","Search reports");
  $(".reportTools").prepend(search);
  const fields={range,result,min,role,order};
  const restore=new URLSearchParams(location.hash.split("?")[1]);
  search.value=restore.get("q")??"";
  const seconds=Number(restore.get("min"));
  if(Number.isSafeInteger(seconds)&&seconds>0&&seconds<=86400&&![...min.options].some(o=>+o.value===seconds)){
    const option=new Option(seconds+"s or longer",String(seconds));option.dataset.custom="";min.add(option);
  }
  for(const [key,field] of Object.entries(fields)){
    const value=restore.get(key);
    if(value&&[...field.options].some(o=>o.value===value))field.value=value;
  }
  const chips=document.createElement("div");chips.className="activeFilters";filters.append(chips);
  let ticket=0;
  function setBosses(id:number){
    const raid=atlas.find(r=>r.id===+zone.value)!;
    boss.innerHTML=options([["","All bosses"],...raid.bosses.map(k=>[k,seals[k][0]] as [number,string])],id);
  }
  setBosses(initial);
  let table=false;
  let loaded:ListingPage["data"]=[],since:number|undefined;
  async function load(n:number,scan=false,remaining=5){
    zoneID=+zone.value;days=+range.value;page=n;
    refreshNav();
    const task=++ticket;
    if(n===1){
      since=days?Date.now()-days*86400000:undefined;
      loaded=[];list.innerHTML=message("Finding reports…");
      boss.onchange=result.onchange=min.onchange=role.onchange=order.onchange=null;
    }
    const pager=$("#pager");pager.innerHTML=message("Finding reports…");
    try{
      const response=await wcl.recent(zoneID,n,since);
      if(!list.isConnected||task!==ticket)return;
      const previous=new Set(loaded.map(r=>r.code));
      loaded=mergeReports(loaded,response.data);
      const seen=new Map(atlas.find(r=>r.id===zoneID)!.bosses.map(id=>[id,seals[id][0]]));
      for(const report of loaded)for(const fight of report.fights??[]){
        if(!fight.completeRaid&&fight.encounterID>0)seen.set(fight.encounterID,fight.name);
      }
      if(boss.value&&!seen.has(+boss.value))seen.set(+boss.value,boss.selectedOptions[0].text);
      boss.innerHTML=options([["","All bosses"],...seen],+boss.value);
      function show(){
        refreshNav();
        const matched=search.value.trim()?loaded.filter(l=>match([l.title,l.guild?.name,l.owner?.name,l.code,...(l.masterData?.actors??[]).map(a=>a.name)].join(" "),search.value.trim())):loaded;
        const rows=reportRows(matched,{encounter:+boss.value,result:result.value,min:+min.value,role:role.value},order.value as ReportOrder);
        const ids=boss.value?[+boss.value]:[...seen.keys()];
        const available=new Map<number,number>();
        for(const row of matched){
          const eligible=matchingPulls(row,{encounter:0,result:result.value,min:+min.value,role:role.value});
          for(const id of new Set(eligible.map(f=>f.encounterID)))available.set(id,(available.get(id)??0)+1);
        }
        for(const o of boss.options)if(o.value)o.dataset.hint=count(available.get(+o.value)??0,"report")+" loaded";
        const headers=ids.map(id=>`<button data-boss="${id}" title="${boss.value?"Show all bosses":safe(seen.get(id))}" aria-label="${boss.value?"Show all bosses":"Filter by "+safe(seen.get(id))}">${portrait(id)}</button>`).join("");
        const lines=table?rows.map(({report,groups,kills,wipes,duration},i)=>{
          const href=chapterURL(report.code),date=new Date(report.startTime);
          const cells=ids.map(id=>{
            const group=groups.find(g=>g.id===id);
            if(!group)return `<span class="noPull" aria-hidden="true">·</span>`;
            const {chosen:c,pulls}=group,best=closestWipe(pulls);
            const detail=safe(`${c.title} · ${count(pulls.length,"attempt")} · ${c.kind} · ${clock(c.duration)}${best?" · Best wipe "+percentLeft(best):""}`);
            return `<a class="${c.kind}" href="${chapterURL(report.code,c.id)}" title="${detail}" aria-label="${detail}">${c.kind==="Kill"?icon("check"):""}${pulls.length===1&&c.kind==="Kill"?"":pulls.length}</a>`;
          }).join("");
          const runs=availableRuns({gameVersion:"forever",fights:report.fights??[]});
          return `<article class="raidLine">
            <div class="desc"><a class="reportName" href="${href}" title="${safe(report.title)}">${report.visibility&&report.visibility.toLowerCase()!=="public"?`<small>${safe(report.visibility)} · </small>`:""}${safe(report.title||report.zone?.name||"Report")}</a>
              <small>${report.guild?guildName(report.guild)+" · ":""}${safe(report.owner?.name)}${report.region?.slug?" · "+safe(report.region.slug.toUpperCase()):""}</small></div>
            <a class="reportDate" href="${href}" title="${safe(date.toLocaleString())}">${date.toLocaleDateString(undefined,{month:"short",day:"numeric"})}<small>${date.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</small></a>
            <span class="length">${clock(duration)}</span>
            <a class="outcomes" href="${href}"><span class="Kill">${count(kills,"kill")}</span><small>${count(wipes,"wipe")}</small></a>
            <div class="pullCells">${cells}</div>
            ${runs.length===1&&report.code!==data.code?`<button class="soft quickRun" data-row="${i}" data-map="${runs[0].map}" title="View full run" aria-label="View full run · ${safe(report.title)}">${icon("play")}<span>Full run</span></button>`:`<a href="${href}" class="soft">Report ${icon("next")}</a>`}
          </article>`;
        }).join(""):"";
        const matrix=`<div class="matrixKey"><span>${rows.length} of ${loaded.length} reports loaded</span>
          <span class="Kill">${icon("check")} Kill</span><span class="Wipe">Wipe</span><span>Numbers show attempts</span></div>
          <div class="matrix" style="--bosses:${ids.length}"><div class="raidLine colLabels"><span>Report / Guild · Uploader</span><span>Started</span><span>Duration</span><span>Results</span><div class="pullCells">${headers}</div></div>${lines}</div>`;
        const currentRaid=atlas.find(r=>r.id===zoneID)!;
        list.innerHTML=banner(currentRaid,boss.value?boss.selectedOptions[0].text:currentRaid.name,"Reports · "+count(rows.length,"run")+" in view")+
          `<div class="journalTabs"><button aria-pressed="${!table}">Runs</button><button aria-pressed="${table}">Table</button></div>`+
          (table?matrix:rows.map(row=>journalRow(row,boss.value?undefined:currentRaid)).join(""));
        list.querySelectorAll<HTMLButtonElement>(".journalTabs button").forEach((b,i)=>b.onclick=()=>{table=i===1;show();});
        if(!rows.length)list.insertAdjacentHTML("beforeend",message("No matching pulls in the loaded reports."));
        list.querySelectorAll<HTMLButtonElement>("[data-boss]").forEach(b=>b.onclick=()=>{
          boss.value=boss.value?"":b.dataset.boss!;
          show();
        });
        list.querySelectorAll<HTMLButtonElement>(".quickRun").forEach(b=>b.onclick=()=>openRun(rows[+b.dataset.row!].report.code,+b.dataset.map!,b));
        const params=new URLSearchParams();
        if(search.value.trim())params.set("q",search.value.trim());
        chips.replaceChildren();
        for(const [key,field] of Object.entries(fields)){
          if(field.value)params.set(key,field.value);
          if(["role","min","result"].includes(key)&&field.value&&field.value!=="0"){
            const clear=document.createElement("button");clear.textContent=field.selectedOptions[0].text+" ×";
            clear.onclick=()=>{field.selectedIndex=0;show();};chips.append(clear);
          }
        }
        if(boss.value||search.value||+range.value||chips.childElementCount||order.selectedIndex){
          const reset=document.createElement("button");reset.textContent="Reset filters";
          reset.onclick=()=>{
            const fetchAgain=!!+range.value;
            search.value=boss.value=result.value=role.value="";range.value=min.value="0";order.selectedIndex=0;
            if(fetchAgain)void load(1);else show();
          };
          chips.append(reset);
        }
        history.replaceState(null,"","#logs/recent/"+zoneID+(boss.value?"/"+boss.value:"")+(params.size?"?"+params:""));
        refreshNav();
        return rows.filter(r=>!previous.has(r.report.code)).length;
      }
      boss.onchange=result.onchange=min.onchange=role.onchange=order.onchange=show;
      search.oninput=()=>show();
      const found=show();
      if(scan&&remaining>1&&response.has_more_pages&&found===0&&loaded.length>previous.size){
        pager.replaceChildren();
        const stop=document.createElement("button");stop.textContent="Stop search · "+loaded.length+" checked";
        stop.onclick=()=>{ticket++;stop.textContent="Resume search";stop.onclick=()=>load(n+1,true);};
        pager.append(stop);
        await new Promise(resolve=>setTimeout(resolve,350));
        if(task===ticket&&list.isConnected)void load(n+1,true,remaining-1);
        return;
      }
      pager.innerHTML=response.has_more_pages?'<button>Load more reports</button><button class="scan" title="Check up to 5 older pages, stopping at the first page with a match">Find next match</button>':"";
      if(response.has_more_pages)$(".scan",pager).onclick=()=>load(n+1,true);
      if(response.has_more_pages)$("button",pager).onclick=()=>load(n+1);
    }catch(e){
      if(task!==ticket)return;
      if(!loaded.length)list.innerHTML="";
      pager.innerHTML=message(error(e))+"<button>Retry</button>";
      $("button",pager).onclick=()=>load(n);
    }
  }
  zone.onchange=()=>{setBosses(0);load(1);};
  range.onchange=()=>load(1);
  load(1);
}
async function rosterView(host:HTMLElement,id:number,ref:Profile){
  host.innerHTML=message("Reading guild membership…");
  async function load(page:number){
    try{
      const data=await wcl.roster(id,page);
      if(!host.isConnected)return;
      if(page===1)host.innerHTML="<p>Guild members · Ranks are recorded guild rank IDs</p>";
      for(const p of data.data){
        const path=profilePath({kind:"character",name:p.name,realm:p.server?.slug||ref.realm,region:p.server?.region?.slug.toLowerCase()||ref.region});
        host.insertAdjacentHTML("beforeend",`<a class="factLine" href="${path}?raid=${zoneID}"><b style="color:${classes[p.role??""]??"inherit"}">${safe(p.name)}</b><span>${[p.role,p.level&&"Level "+p.level].filter(Boolean).map(safe).join(" · ")}</span>${p.guildRank!=null?"Rank "+safe(p.guildRank):""} ${icon("right")}</a>`);
      }
      if(!data.data.length&&page===1)host.innerHTML=message("No published membership for this guild. Players shows recorded participants.");
      if(data.has_more_pages){
        const more=document.createElement("button");more.className="soft";more.textContent="Load more members";host.append(more);
        more.onclick=()=>{more.remove();void load(page+1);};
      }
    }catch(e){if(page===1)host.replaceChildren();host.insertAdjacentHTML("beforeend",message(error(e)));}
  }
  await load(1);
}
function nightReview(host:HTMLElement,logs:ListingPage["data"],calendar:boolean){
  if(!logs.length){host.innerHTML=message("No reports in this raid.");return;}
  if(calendar){
    const byDate=new Map<string,typeof logs>();
    for(const l of logs){
      const key=new Date(l.startTime).toDateString();
      if(!byDate.has(key))byDate.set(key,[]);
      byDate.get(key)!.push(l);
    }
    const months=[...new Set(logs.map(l=>{const d=new Date(l.startTime);return new Date(d.getFullYear(),d.getMonth(),1).getTime();}))].sort((a,b)=>b-a);
    let month=0;
    function draw(){
      const d=new Date(months[month]),length=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
      host.innerHTML=`<div class="tools"><button ${month+1>=months.length?"disabled":""}>‹ Older</button><b>${d.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</b><button ${month===0?"disabled":""}>Newer ›</button></div>
        <div class="nightCalendar">${["Mo","Tu","We","Th","Fr","Sa","Su"].map(n=>"<small>"+n+"</small>").join("")}
        ${Array.from({length},(_,i)=>{
          const day=new Date(d.getFullYear(),d.getMonth(),i+1),list=byDate.get(day.toDateString())??[];
          return `<div style="${i===0?"grid-column:"+((day.getDay()+6)%7+1):""}"><small>${i+1}</small>${list.map(l=>{
            const t=new Date(l.startTime).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",hour12:false});
            return `<a href="${chapterURL(l.code)}" title="${safe(l.title)} · ${clock(l.endTime-l.startTime)}">${t}</a>`;
          }).join("")}</div>`;
        }).join("")}</div><p>Local time · ${count(logs.length,"upload")} loaded</p>`;
      const [prev,next]=host.querySelectorAll("button");prev.onclick=()=>{month++;draw();};next.onclick=()=>{month--;draw();};
    }
    draw();return;
  }
  host.innerHTML=`<details class="insight"><summary>Choose reports · ${logs.length}</summary>${logs.map(l=>`<label class="factLine"><input type="checkbox" checked value="${safe(l.code)}"><b>${safe(l.title)}</b>${new Date(l.startTime).toLocaleString()}</label>`).join("")}</details><div class="nightCompare"></div>`;
  const out=$(".nightCompare",host);
  function paint(){
    const chosen=new Set([...host.querySelectorAll<HTMLInputElement>("input:checked")].map(el=>el.value));
    const groups=progression(logs.filter(l=>chosen.has(l.code)));
    out.innerHTML=`<p>${count(chosen.size,"upload")} · Matching pulls with the same guild, roster and times are counted once. Select an attempt to replay it.</p>`+
      (groups.map(({boss,rows,kills,toFirst,best,fastest})=>`<section class="nightGroup"><div class="factLine">${portrait(boss)}<b>${safe(rows[0].c.title)}</b>${kills}/${rows.length} kills</div><div class="attemptChain">${rows.map((r,i)=>{
        const title=`${i+1} · ${new Date(r.start).toLocaleString()} · ${r.c.kind} ${percentLeft(r.c)} · ${clock(r.c.duration)}`;
        return `<button class="launchPull ${r.c.kind}" data-code="${safe(r.report.code)}" data-fight="${r.c.id}" title="${safe(title)}" aria-label="${safe(title)}"><i style="height:${r.c.kind==="Kill"?100:r.c.remaining==null?3:100-r.c.remaining}%"></i></button>`;
      }).join("")}</div><div class="tools">${toFirst?"First kill on pull "+toFirst:""}${[best,fastest].map(r=>r?`<a href="${chapterURL(r.report.code,r.c.id)}">${r===best?"Best wipe "+safe(percentLeft(r.c)):"Fastest "+clock(r.c.duration)} ${icon("right")}</a>`:"").join("")}</div></section>`).join("")||message("Choose a report with boss pulls."));
  }
  host.onchange=paint;paint();
}
async function characterHistory(host:HTMLElement,id:number,boss:number,metric:string,ref:Profile){
  host.innerHTML=message("Reading historical parses…");
  try{
    const rows=parseHistory(await wcl.history(id,boss,metric));
    if(!host.isConnected)return;
    if(!rows.length){host.innerHTML=message("No published parse history for this boss and metric.");return;}
    const size=Math.max(1,...rows.map(r=>r.amount));
    const pct=(n?:number,pop?:number)=>n==null?"—":n.toFixed(1)+(pop?" / "+pop.toLocaleString():"");
    host.innerHTML=`<p>${count(rows.length,"parse")} · ${metric.toUpperCase()} over time · Oldest first</p><div class="attemptChain">${rows.slice().reverse().map((r,i)=>`<button data-index="${rows.length-1-i}" title="${rankDate(r.date)} · ${r.amount.toFixed(1)}"><i style="height:${100*r.amount/size}%"></i></button>`).join("")}</div>
      ${rows.map((r,i)=>{
        const link=r.code&&r.fight?chapterURL(r.code,r.fight)+"?"+new URLSearchParams({actor:ref.name,metric:metric==="hps"?"healing":"damage"}):"";
        return `<div class="parseRow"><div class="factLine"><b>${rankDate(r.date)}</b><strong>${r.amount.toFixed(1)} ${metric.toUpperCase()}</strong>${r.duration?clock(r.duration):""}
          ${link?`<a href="${link}">Report</a><button class="soft" data-gear="${i}">Gear</button>${playButton(r.code!,r.fight!,ref.name,ref.name)}`:""}</div>
          <small>${[r.guild,r.spec,r.ilvl&&"iLvl "+r.ilvl,r.historical!=null&&"Historical % "+pct(r.historical,r.historicalCount),r.today!=null&&"Today % "+pct(r.today,r.todayCount),r.percentile!=null&&"Parse % "+pct(r.percentile,r.count)].filter(Boolean).map(safe).join(" · ")}</small></div>`;
      }).join("")}`;
    host.querySelectorAll<HTMLButtonElement>("[data-index]").forEach(b=>b.onclick=()=>{
      const el=host.querySelectorAll<HTMLElement>(".parseRow")[+b.dataset.index!];
      el.scrollIntoView({block:"center"});el.animate([{background:"#80eed43b"},{background:"transparent"}],{duration:900});
    });
    host.querySelectorAll<HTMLButtonElement>("[data-gear]").forEach(b=>b.onclick=async()=>{
      const r=rows[+b.dataset.gear!],row=b.closest(".parseRow")!;
      const shown=row.querySelector<HTMLElement>(".build");
      if(shown){shown.hidden=!shown.hidden;return;}
      const box=document.createElement("div");box.className="build";row.append(box);box.textContent="Reading recorded gear…";
      try{showBuild(box,onlineBuild(await wcl.fightDetails(r.code!,r.fight!,controller.signal),{name:ref.name,server:ref.realm}));}
      catch(e){box.textContent=error(e);}
    });
  }catch(e){host.innerHTML=message(error(e));}
}

function attendanceView(logs:ListingPage["data"],ref:Profile){
  const {columns,rows}=guildAttendance(logs);
  if(!columns.length)return message("No boss participation recorded for this raid.");
  const day=(t:number)=>new Date(t).toLocaleDateString(undefined,{month:"short",day:"numeric"});
  return `<p>Boss pulls per report · ${count(columns.length,"upload")} with player data. A dash means no recorded participation.</p>
    <div class="attendance"><table><thead><tr><th>Player</th><th>Seen</th>${columns.map(({report:r})=>`<th><a href="${chapterURL(r.code)}" title="${safe(r.title+" · "+new Date(r.startTime).toLocaleString())}">${safe(day(r.startTime))}</a></th>`).join("")}</tr></thead>
    <tbody>${rows.map(({player:p,cells,seen})=>`<tr><th><a style="color:${classes[p.role]??"inherit"}" href="${profilePath({kind:"character",name:p.name,realm:p.realm||ref.realm,region:ref.region})}?raid=${zoneID}" title="${safe(p.realm)}">${safe(p.name)}</a></th>
      <td>${seen}/${columns.length}</td>${cells.map((c,i)=>c?`<td><a href="${chapterURL(columns[i].report.code)}" title="${safe(c.name+" · "+count(c.pulls,"pull")+" · "+count(c.kills,"kill"))}">${c.pulls}</a></td>`:"<td>—</td>").join("")}</tr>`).join("")}</tbody></table></div>`;
}
function comparePlayers(host:HTMLElement,ref:Profile,rows:Ranking[],raid:number,metric:string){
  const starred=following().filter(p=>p.kind==="character"&&profilePath(p)!==profilePath(ref));
  host.innerHTML=`<details class="insight"><summary>Compare characters</summary><form class="tools">
    <input required maxlength="100" placeholder="Character" aria-label="Compare character">
    <input required aria-label="Comparison realm" value="${safe(ref.realm)}"><select aria-label="Comparison region">${regionOptions(ref.region)}</select>
    <button class="gold">Compare</button></form>
    <div class="railFind">${starred.map(p=>`<button>${safe(p.name)} · ${safe(p.realm)}</button>`).join("")}</div><div class="duel"></div></details>`;
  const form=$<HTMLFormElement>("form",host),[name,server]=form.querySelectorAll("input"),area=$<HTMLSelectElement>("select",form),box=$(".duel",host);
  host.querySelectorAll<HTMLButtonElement>(".railFind button").forEach((b,i)=>b.onclick=()=>{
    const p=starred[i];name.value=p.name;server.value=p.realm;area.value=p.region;form.requestSubmit();
  });
  let seq=0;
  form.onsubmit=async e=>{
    e.preventDefault();const token=++seq;
    const peer:Profile={kind:"character",name:name.value.trim(),realm:server.value.trim(),region:area.value};
    box.innerHTML=message("Reading "+peer.name+"’s rankings…");
    try{
      const result=await wcl.find("character",peer.name,peer.realm,peer.region,1);
      if(!result.player)throw Error("Character unavailable.");
      const other=await wcl.profile(result.player.id,raid,metric);
      if(seq!==token||!box.isConnected)return;
      if(other?.hidden||!other?.zoneRankings?.rankings)throw Error("No published rankings for this character.");
      const two=other.zoneRankings.rankings;
      const cell=(r?:Ranking)=>r?.bestAmount!=null?`<span style="color:${percentileColor(r.rankPercent)}">${r.bestAmount.toFixed(1)}<small>${r.rankPercent==null?"":r.rankPercent.toFixed(1)+"%"}</small></span>`:"<span>—</span>";
      box.innerHTML=`<div class="duelRow"><b>Best ${metric.toUpperCase()}</b><span>${safe(ref.name)}</span><a href="${profilePath(peer)}?raid=${raid}&metric=${metric}">${safe(other.name)}</a><small>Difference</small></div>`+
        atlas.find(a=>a.id===raid)!.bosses.map(id=>{
          const x=rows.find(r=>r?.encounter?.id===id),y=two.find(r=>r?.encounter?.id===id);
          const diff=x?.bestAmount!=null&&y?.bestAmount!=null?x.bestAmount-y.bestAmount:undefined;
          return `<div class="duelRow"><b>${portrait(id)}${safe(seals[id][1])}</b>${cell(x)}${cell(y)}<strong class="${diff==null||!diff?"":diff>0?"Kill":"Wipe"}">${diff==null?"—":(diff>0?"+":"")+diff.toFixed(1)}</strong></div>`;
        }).join("");
    }catch(e){if(token===seq)box.innerHTML=message(error(e));}
  };
}

function guildSummary(host:HTMLElement,logs:Listing[],raid:typeof atlas[number],id:number,ref:Profile){
  const groups=progression(logs);
  const recent=groups.filter(g=>!g.kills&&raid.bosses.includes(g.boss)).sort((a,b)=>b.rows.at(-1)!.end-a.rows.at(-1)!.end)[0];
  const push=recent?.best??recent?.rows.at(-1);
  const defeated=groups.filter(g=>g.kills&&raid.bosses.includes(g.boss)).length;
  host.innerHTML=`<div class="progressHead"><b>${defeated} / ${raid.bosses.length} defeated</b><small>Last ${count(logs.length,"report")} · ${raid.name}</small></div>
    <div class="medallions">${raid.bosses.map(b=>{
      const g=groups.find(g=>g.boss===b);
      const last=g?.fastest??g?.best??g?.rows.at(-1);
      if(!last)return `<span class="absent" title="${safe(seals[b][0])} · No pulls in these reports">${portrait(b)}</span>`;
      return `<a href="${chapterURL(last.report.code,last.c.id)}" class="${last.c.kind}" title="${safe(last.c.title)} · ${last.c.kind==="Kill"?clock(last.c.duration):last.c.remaining!=null?percentLeft(last.c)+" left":"Wipe"}">${portrait(b)}<i>${last.c.kind==="Kill"?icon("check"):g!.rows.length}</i></a>`;
    }).join("")}</div>
    ${push?`<div class="pushBoss">${portrait(recent.boss)}<div><small>Latest progression · ${count(recent.rows.length,"attempt")}</small><a href="${chapterURL(push.report.code,push.c.id)}">${safe(push.c.title)}</a></div>
      <b>${recent.best?percentLeft(push.c)+" left":"Latest wipe"}</b>${playButton(push.report.code,push.c.id,push.c.title)}</div>`:""}`;
  const ranks=$("#guildRanks");
  if(ranks.dataset.raid===String(raid.id))return;
  ranks.dataset.raid=String(raid.id);
  ranks.innerHTML=`<details><summary>Progress rankings ${icon("down")}</summary><div></div></details>`;
  const details=$<HTMLDetailsElement>("details",ranks);
  details.ontoggle=()=>{
    if(!details.open||details.dataset.loaded)return;
    details.dataset.loaded="true";
    const results=$("div",details);
    for(const [label,region,realm] of [["World",""],[ref.region.toUpperCase(),ref.region],[ref.realm,ref.region,ref.realm]]){
      const el=document.createElement("a");
      el.href="#rankings/"+raid.id+"/all/progress?"+new URLSearchParams({region,...(realm?{realm}:{})});
      el.textContent=label+" …";results.append(el);
      wcl.standings(raid.id,region,realm).then(raw=>{
        const row=raceRows(raw,raid.bosses.length,realm?"realm":region?"region":"world").find(g=>g.id===id);
        el.textContent=label+(row?.rank?" #"+row.rank:" · No published rank");
      }).catch(()=>el.textContent=label+" · Unavailable");
    }
  };
}
function inspectPull(ref:Profile,pick:NonNullable<ReturnType<typeof characterPull>>){
  const {report,fight,actor}=pick;
  const signal=controller.signal,stage=$("#profileStudio"),build=$("#playerBuild");
  const url=chapterURL(report.code,fight.id);
  const caption=`<a href="${url}">${safe(fight.name)} · ${dateLabel(report.startTime)} ${icon("right")}</a>`;
  stage.innerHTML=`<button class="soft">Inspect in 3D ${icon("right")}</button>`;
  build.innerHTML=`<details class="insight"><summary>Recorded equipment & talents</summary>${caption}<div class="build"></div><div class="supplies"></div></details>`;
  const detail=$<HTMLDetailsElement>("details",build),gear=$(".build",build),supplies=$(".supplies",build);
  let ready=false;
  detail.ontoggle=async()=>{
    if(!detail.open||ready||gear.childElementCount)return;
    gear.innerHTML=message("Reading equipment…");
    try{
      const result=await wcl.fightDetails(report.code,fight.id,signal);
      if(!ready)showBuild(gear,onlineBuild(result,{name:ref.name,id:actor.id}));
    }catch(e){if(!ready)gear.textContent=error(e);}
  };
  const button=$<HTMLButtonElement>("button",stage);
  button.onclick=async()=>{
    button.disabled=true;
    button.textContent="Reading recorded gear…";
    try{
      const key=report.code+"/"+fight.id;
      let base="/?fight="+fight.id;
      if(report.code!==data.code){
        if(replayCache?.key===key&&replayCache.url)base=replayCache.url;
        else{
          const raw=replayCache?.key===key?replayCache.raw:await readPull(report.code,fight.id,signal,p=>button.textContent="Reading "+p.events.toLocaleString()+" events…");
          button.textContent="Preparing model…";
          base=await imports(account!.id+"/"+key,signal,cancel=>importReplay(raw,cancel));
          signal.throwIfAborted();replayCache={key,raw,url:base};
        }
      }
      if(!button.isConnected)return;
      const q=new URL(base,location.origin).searchParams;
      q.set("fight",String(fight.id));q.set("profileModel",String(actor.id));
      const frame=document.createElement("iframe");
      frame.title="Inspect "+ref.name+" · Drag to rotate";
      // The editor document disallows framing. Start the same renderer in
      // a blank studio with no editor markup or network navigation.
      frame.dataset.studio=q.toString();
      frame.srcdoc='<!doctype html><meta charset="utf-8"><script defer src="/app.js"></script><body></body>';
      stage.replaceChildren(frame);
      const evidenceResponse=await fetch(runURL("/evidence/"+fight.id,"?"+q),{signal});
      if(!evidenceResponse.ok)throw Error("No inspection details in this recording.");
      const evidence:Evidence=await evidenceResponse.json();
      const inspection=evidence.inspection;
      if(!inspection)throw Error("No inspection details in this recording.");
      ready=true;detail.open=true;
      const info=localBuild(inspection,actor.id,evidence.start);
      showBuild(gear,info,inspection);
      const talents=info.talentTree?.flatMap(t=>{
        const skill=inspection.talents[t.id];
        return skill&&t.rank>0?[`<span title="${safe(skill.description)}">${safe(skill.name)} ×${t.rank}</span>`]:[];
      })??[];
      const catalog=inspection.consumables??{},record=pullSupplies(evidence,[actor.id],catalog)[0];
      const used=new Set([...record.casts.map(c=>c.spell),...record.snapshots.flatMap(s=>s.buffs.map(b=>b.spell))]);
      const scene=await (await fetch(runURL("/chapter/"+fight.id,"?"+q),{signal})).json();
      const consumables=[...used].filter(spell=>catalog[spell]).map(spell=>`<span>${supplyKinds[catalog[spell].category]} · ${safe(scene.spellNames?.[spell]??"Spell "+spell)}</span>`);
      supplies.innerHTML=(talents.length?"<h3>Talents</h3>"+talents.join(""):"")+"<h3>Recorded consumables</h3>"+(consumables.join("")||"<small>No matching casts or buffs recorded.</small>");
    }catch(e){
      if(signal.aborted)return;
      if(button.isConnected){button.disabled=false;button.textContent="Retry 3D inspection";notify(error(e));}
      else {detail.open=true;supplies.textContent=error(e);}
    }
  };
  if(report.code===data.code||replayCache?.key===report.code+"/"+fight.id)button.click();
}

function profilePage(ref:Profile){
  const href=profilePath(ref);
  const scope=new URLSearchParams(location.hash.split("?")[1]);
  const keepScope=()=>history.replaceState(null,"",href+"?"+scope);
  scope.set("raid",String(zoneID));keepScope();
  const isGuild=ref.kind==="guild";
  main.innerHTML=`<div class="wrap dossier"><div id="profileNav">${raidNav(atlas.find(a=>a.id===zoneID)??atlas[0],0,"profile")}</div><a class="back" href="#logs">${icon("back")}Raid logs</a>
    <div class="profileHeader"><div id="profileArt"></div><div class="profileName"><div class="kicker">${isGuild?"Guild":"Character"} · ${safe(ref.realm)} · ${ref.region.toUpperCase()}</div>
    <h1>${safe(ref.name)}</h1><div id="membership"></div><div id="profileFacts"></div>
      <button id="follow" class="soft"></button></div>
      ${isGuild?'<div id="guildRanks"></div>':'<div id="profileStudio"></div>'}</div>
    <div id="profileHighlights"></div>
    ${account?`<div class="profileGrid"><section><div class="section"><h2>${isGuild?"Guild progress":"Performance"}</h2></div>
      <div class="tools"><select aria-label="Profile raid">${options(zones,zoneID)}</select>
      ${isGuild?`<button aria-pressed="true">Bosses</button><button aria-pressed="false">Players</button><button aria-pressed="false">Attendance</button><button aria-pressed="false">Calendar</button><button aria-pressed="false">Compare</button><button aria-pressed="false">Roster</button>`:`<select aria-label="Character metric"><option value="dps">Damage</option><option value="hps">Healing</option></select>`}</div>
      <div id="comparePlayers"></div><div id="career"></div><div id="playerBuild"></div><div class="profileStats">${message("Finding profile…")}</div></section>
      <section><div class="section"><h2>Recent reports</h2></div><div id="nights"></div><div id="pager"></div></section></div>`:connectRequired()}</div>`;
  const refreshArt=()=>{
    const raid=atlas.find(r=>r.id===+zone.value)!;
    $("#profileArt").innerHTML=`<div class="zone${raid.id}">${landscape(raid.id)}</div>`;
  };
  const follow=$("#follow");
  function sync(){
    const active=following().some(p=>profilePath(p).toLowerCase()===href.toLowerCase());
    follow.innerHTML=icon("star")+(active?"Starred":"Star");
    follow.setAttribute("aria-pressed",String(active));
    follow.title=active?"Remove from starred":"Star to see recent runs in Raid logs";
  }
  follow.onclick=()=>{
    const list=following().map(profilePath),i=list.findIndex(p=>p.toLowerCase()===href.toLowerCase());
    if(i===-1)list.unshift(href);else list.splice(i,1);
    try{localStorage.setItem(followKey,JSON.stringify(list));expandedStar=i===-1?href:undefined;sync();}
    catch{notify("Could not save starred profiles in this browser.");}
  };
  sync();
  if(!account)return;
  const [zone,metric]=main.querySelectorAll("select"),panel=$(".profileStats"),nightList=$("#nights"),member=$("#membership");
  refreshArt();
  if(metric&&scope.get("metric")==="hps")metric.value="hps";
  let seq=0,request=0,id=0,playerClass:string|null|undefined;
  async function show(){
    if(!id)return;
    const ticket=++seq;
    $("#career").replaceChildren();$("#profileHighlights").replaceChildren();$("#profileFacts").replaceChildren();$("#comparePlayers").replaceChildren();
    panel.innerHTML=message(isGuild?"Loading recent kills…":"Loading character rankings…");
    try{
      if(isGuild){
        let batch=await wcl.recent(+zone.value,1,undefined,id);
        let logs=batch.data,n=1;
        function paint(){
          if(seq!==ticket||!panel.isConnected)return;
          const grouped=progression(logs);
          const raid=atlas.find(a=>a.id===+zone.value)!;
          guildSummary($("#profileHighlights"),logs,raid,id,ref);
          const progress=grouped.map(g=>({id:g.boss,pulls:g.rows.length,kills:g.kills,latest:g.rows.at(-1)!,first:g.first,best:g.fastest,closest:g.best}));
          const kills=grouped.flatMap(g=>g.rows.filter(r=>r.c.kind==="Kill"));
          const trend=(boss:number)=>{
            const wins=grouped.find(g=>g.boss===boss)?.rows.filter(r=>r.c.kind==="Kill")??[];
            if(wins.length<2)return "";
            const first=wins[0],last=wins.at(-1)!;
            if(last.c.difficulty!==first.c.difficulty||last.report.fights?.find(f=>f.id===last.c.id)?.size!==first.report.fights?.find(f=>f.id===first.c.id)?.size)return "";
            const delta=last.c.duration-first.c.duration;
            if(!delta)return "";
            return `<small class="${delta>0?"Wipe":"Kill"}" title="First to latest recorded kill">${delta>0?"+":"−"}${clock(Math.abs(delta))}</small>`;
          };
          const bossList=progress.length?`<p>${progress.filter(p=>p.best).length} / ${atlas.find(a=>a.id===+zone.value)?.bosses.length} bosses defeated · ${count(kills.length,"kill")} across the latest ${count(logs.length,"report")}</p>
            <div class="sheet">${progress.map(({id,latest,pulls,kills,first,best,closest})=>`<div class="guildRow">
              <a href="${chapterURL(latest.report.code,latest.c.id)}">${portrait(id)}<b>${safe(latest.c.title)}</b></a>
              <span>${count(pulls,"pull")}</span>${first?`<a href="${chapterURL(first.report.code,first.c.id)}" class="Kill" title="First recorded kill · ${rankDate(first.end)}">${count(kills,"kill")}${trend(id)}</a>`:'<span class="Wipe">0 kills</span>'}
              <div class="killLinks">${best?`<a href="${chapterURL(best.report.code,best.c.id)}" title="Fastest recorded kill">Best ${clock(best.c.duration)} ${icon("next")}</a>`:""}${closest?`<a class="Wipe" href="${chapterURL(closest.report.code,closest.c.id)}" title="Closest wipe">${safe(percentLeft(closest.c))} left ${icon("next")}</a>`:""}</div>${playButton((best??closest??latest).report.code,(best??closest??latest).c.id,latest.c.title)}</div>`).join("")}</div>`:message("No boss pulls in recent reports for this raid.");
          const players=participants(logs);
          const playerList=players.length?`<p>${count(players.length,"player")} in boss pulls across the latest ${count(logs.length,"report")} · Includes guests</p>
            <div class="sheet">${players.map(p=>`<a class="guest" href="${profilePath({kind:"character",name:p.name,realm:p.realm||ref.realm,region:ref.region})}?raid=${zoneID}">
              <b style="color:${classes[p.role]??"inherit"}">${safe(p.name)}</b><small>${safe(p.realm||ref.realm)}</small><span>${count(p.pulls,"pull")}</span><span class="Kill">${count(p.kills,"kill")}</span>${icon("next")}</a>`).join("")}</div>`:message("No players in these reports.");
          const tabs=main.querySelectorAll<HTMLButtonElement>(".profileGrid .tools button[aria-pressed]");
          function pick(index:number){
            tabs.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===index)));
            scope.set("view",["bosses","players","attendance","calendar","compare","roster"][index]);keepScope();
            panel.innerHTML=index===2?attendanceView(logs,ref):index===1?playerList:index===0?bossList:"";
            if(index===5){const box=document.createElement("div");panel.append(box);void rosterView(box,id,ref);return;}
            if(index===3||index===4){
              const box=document.createElement("div");panel.append(box);
              if(index===4){
                comparison(box,nights(logs));
                const all=document.createElement("div");panel.append(all);nightReview(all,logs,false);
              }else nightReview(box,logs,true);
            }
            if(batch.has_more_pages){
              const more=document.createElement("button");
              more.className="soft";more.textContent="Include older reports";
              panel.append(more);
              more.onclick=async()=>{
                more.disabled=true;more.textContent="Loading…";
                try{
                  const next=await wcl.recent(+zone.value,n+1,undefined,id);
                  if(!more.isConnected||ticket!==seq)return;
                  logs=mergeReports(logs,next.data);batch=next;n++;paint();
                }catch(e){more.textContent="Retry · "+error(e);more.disabled=false;}
              };
            }
          }
          tabs.forEach((b,i)=>b.onclick=()=>pick(i));
          pick(Math.max(0,["bosses","players","attendance","calendar","compare","roster"].indexOf(scope.get("view")??"")));
        }
        paint();
        return;
      }
      const char=await wcl.profile(id,+zone.value,metric.value);
      if(seq!==ticket||!panel.isConnected)return;
      const ranks=char?.zoneRankings,rows=ranks?.rankings;
      if(char&&!char.hidden)member.innerHTML=[char.level?"Level "+char.level:"",...(char.guilds??[]).map(guildName)].filter(Boolean).join(" · ");
      if(char?.hidden||!ranks||!Array.isArray(rows)||!rows.length){panel.innerHTML=message("No visible rankings for this raid.");return;}
      const stat=(n?:number)=>typeof n==="number"?n.toLocaleString(undefined,{maximumFractionDigits:1}):"—";
      const color=percentileColor;
      const best=rows.filter(r=>r?.rankPercent!=null).sort((a,b)=>b.rankPercent!-a.rankPercent!)[0];
      $("#profileFacts").innerHTML=`<span>${specImage(playerClass,best?.spec)}${safe(best?.spec)}</span>
        <span><b style="color:${color(ranks.bestPerformanceAverage)}">${stat(ranks.bestPerformanceAverage)}</b> Best average</span>
        <span><b style="color:${color(ranks.medianPerformanceAverage)}">${stat(ranks.medianPerformanceAverage)}</b> Median</span>
        <span><b>${rows.filter(r=>r?.totalKills).length}</b> bosses killed</span>`;
      comparePlayers($("#comparePlayers"),ref,rows,+zone.value,metric.value);
      panel.innerHTML=`<div class="sheet"><div class="scoreRow"><b>Encounter</b><span>Best %</span><span>Median</span><span>${metric.value.toUpperCase()}</span><span>Kills</span><span>Fastest</span></div>
        ${rows.filter(r=>r?.encounter).map(r=>{
          const key=r.encounter!.id;
          const linked=r.report?.code&&parseReport(r.report.code);
          const href=linked?chapterURL(r.report!.code,r.report!.fightID)+"?"+new URLSearchParams({actor:ref.name,metric:metric.value==="hps"?"healing":"damage"}):`#rankings/${+zone.value}/${key}/${metric.value}`;
          return `<div class="characterRecord" style="--pct:${Math.min(100,Math.max(0,r.rankPercent??0))}%;--rank:${color(r.rankPercent)}"><a class="scoreRow" href="${safe(href)}" title="${linked?"Open report":"Compare world rankings"}"><b>${portrait(key)}${safe(r.encounter!.name)}${specImage(playerClass,r.spec)}</b><span style="color:${color(r.rankPercent)}">${stat(r.rankPercent)}</span><span>${stat(r.medianPercent)}</span><span>${stat(r.bestAmount)}</span><span>${stat(r.totalKills)}</span><span>${r.fastestKill?clock(r.fastestKill):"—"}</span></a><button class="historyButton" data-history="${key}" aria-expanded="false" title="Open parse history for ${safe(r.encounter!.name)}">History ${icon("down")}</button></div>`;
        }).join("")}</div>`;
      panel.querySelectorAll<HTMLButtonElement>("[data-history]").forEach(b=>b.onclick=()=>{
        let box=b.parentElement!.querySelector<HTMLElement>(".parseHistory");
        if(box)box.hidden=!box.hidden;
        else{box=document.createElement("div");box.className="parseHistory";b.parentElement!.append(box);
          void characterHistory(box,id,+b.dataset.history!,metric.value,ref);}
        b.setAttribute("aria-expanded",String(!box.hidden));
      });
      const career=$("#career");
      career.innerHTML=`<details class="insight"><summary>All Stars · All raids</summary><div></div></details>`;
      const details=$<HTMLDetailsElement>("details",career);
      details.ontoggle=async()=>{
        const box=$("div",details);
        if(!details.open||box.childElementCount)return;
        box.innerHTML=message("Loading raid scores…");
        try{
          const all=await wcl.career(id,atlas.map(a=>a.id),metric.value);
          box.innerHTML=atlas.map(a=>{
            const info=all?.["z"+a.id],stars=starRows(info);
            const kills=info?.rankings?.filter(r=>r.totalKills&&r.totalKills>0).length;
            return `<a class="factLine" href="${href}?raid=${a.id}&metric=${metric.value}"><b>${a.name}</b>${kills==null?"":kills+"/"+a.bosses.length}<span>${stars.map(s=>[s.spec,s.points.toFixed(2)+" pts",s.rank?"#"+s.rank:""].filter(Boolean).map(safe).join(" · ")).join(" / ")||"No published points"}</span>${icon("right")}</a>`;
          }).join("");
        }catch(e){box.innerHTML=message(error(e));}
      };
    }catch(e){if(seq===ticket)panel.innerHTML=message(error(e));}
  }
  async function load(n:number){
    const token=++request;
    nightList.innerHTML=message("Finding reports…");$("#pager").innerHTML="";
    try{
      const response=await wcl.find(ref.kind,ref.name,ref.realm,ref.region,n,!isGuild);
      if(!nightList.isConnected||request!==token)return;
      if(!id){
        id=(response.player??response.guild)?.id??0;
        if(!id)throw Error("Profile unavailable.");
        const role=playerClass=response.player?.className;
        const side=faction(response.guild?.faction);
        if(isGuild&&side){
          $(".profileHeader").style.setProperty("--profile",factionColor(side)!);
          $(".profileHeader h1").style.color="var(--profile)";
          $(".profileHeader .kicker").textContent=side+" · "+ref.realm+" · "+ref.region.toUpperCase();
        }
        if(role&&classes[role]){
          $(".profileHeader").style.setProperty("--profile",classes[role]);
          $(".profileHeader .kicker").textContent=role+" · "+ref.realm+" · "+ref.region.toUpperCase();
        }
        if(!isGuild){
          const pick=response.data.map(l=>characterPull(l,ref)).find(p=>p&&atlas.some(a=>a.bosses.includes(p.fight.encounterID)));
          if(pick)inspectPull(ref,pick);
        }
        show();
      }
      nightList.innerHTML=response.data.map(l=>{
        const pick=!isGuild&&characterPull(l,ref);
        return `<div class="profileNight"><a class="shortcut" href="${chapterURL(l.code)}"><span class="desc"><b>${safe(l.title)}</b><small>${safe(l.zone?.name)} · ${dateLabel(l.startTime)} · ${clock(l.endTime-l.startTime)}</small></span></a>
          ${pick?playActor(l.code,pick.fight.id,ref.name,pick.actor.id):icon("next")}</div>`;
      }).join("")||message("No reports available.");
      pagination(n,response.has_more_pages,load);
    }catch(e){
      if(request!==token)return;
      nightList.innerHTML=message(error(e));
      if(!id)panel.innerHTML=`<a class="soft" href="#logs/${ref.kind}/${encodeURIComponent(ref.name)}">Search another realm</a>`;
    }
  }
  zone.onchange=()=>{refreshArt();zoneID=+zone.value;scope.set("raid",zone.value);keepScope();$("#profileNav").innerHTML=raidNav(atlas.find(a=>a.id===zoneID)??atlas[0],0,"profile");show();};
  if(metric)metric.onchange=()=>{scope.set("metric",metric.value);keepScope();show();};
  load(1);
}
// Keep the signed-in library mounted. Only the local replay URL and progress
// travel to the editor tab, never the Warcraft Logs session or its events.
function playButton(code:string,fight:number,label:string,name="",ms=0){
  const title=safe("Replay · "+label);
  return `<button type="button" class="launchPull" data-code="${safe(code)}" data-fight="${fight}" data-name="${safe(name)}" data-ms="${ms}" title="${title}" aria-label="${title}">${icon("play")}</button>`;
}
function rankedPlay(row:RankingEntry,metric:Board){
  return row.reportCode&&row.fightID?playButton(row.reportCode,row.fightID,row.name,isGuildBoard(metric)?"":row.name):"";
}
const pullReads=sharedLoad<Replay,{events:number}>(),imports=sharedLoad<string,never>();
function readPull(code:string,id:number,signal:AbortSignal,progress?:(p:{events:number})=>void){
  return pullReads([account?.id,code,id].join("/"),signal,(cancel,publish)=>wcl.replay(code,id,cancel,publish),progress);
}
async function launch(request:Launch,button?:HTMLButtonElement){
  const {code,fight}=request,local=code===data.code,key=code+"/"+fight;
  const chapter=local?data.chapters.find(c=>c.id===fight):undefined;
  const cached=replayCache?.key===key?replayCache:undefined;
  const chosen=request.guide&&selectedKills.get(request.guide);
  if(chosen&&request.guide&&chosen.code===code&&chosen.fight===fight){
    const base="/?fight="+fight+"&run="+showcaseRun(request.guide);
    if(!window.open(editorLink(base,request,chosen.duration),"_blank"))notify("Allow the editor tab to open, then try again.");
    return;
  }
  const base=chapter?preview(chapter):cached?.url;
  const duration=chapter?.duration??(cached?cached.raw.fight.endTime-cached.raw.fight.startTime:0);
  if(base){
    const tab=window.open(editorLink(base,request,duration),"_blank");
    if(!tab)notify("Allow the editor tab to open, then try again.");
    else if(!request.guide){
      replayTabs.set(tab,{code,session:visits});
      remember(code,chapter?data.title:cached!.raw.report.title,chapter??asChapter(cached!.raw.fight));
    }
    return;
  }
  if(local||!account){notify(local?"Pull unavailable.":"Connect Warcraft Logs to replay this fight.");return;}
  const encounter=request.guide??reports.get(code)?.fights.find(f=>f.id===fight)?.encounterID;
  const zone=atlas.find(r=>r.bosses.includes(encounter??0))?.id??zoneID;
  const tab=window.open("/?loadingRun="+(zone===3003?3052:zone===3001?249:2981)+"&single="+(encounter??0),"_blank");
  if(!tab){notify("Allow the editor tab to open, then try again.");return;}
  const abort=new AbortController(),signal=abort.signal;
  let state={text:"Reading recorded pull…",failed:false},ready=false;
  const update=(text:string,failed=false)=>{
    state={text,failed};
    if(ready&&!tab.closed)tab.postMessage(state,location.origin);
  };
  const connect=(e:MessageEvent)=>{
    if(e.origin!==location.origin||e.source!==tab||e.data!=="run-ready")return;
    ready=true;update(state.text,state.failed);
    window.removeEventListener("message",connect);
  };
  window.addEventListener("message",connect);
  const closed=setInterval(()=>{if(tab.closed)abort.abort();},500);
  if(button)button.disabled=true;
  const owner=account;
  try{
    const raw=cached?.raw??await readPull(code,fight,signal,p=>update("Reading "+p.events.toLocaleString()+" combat events…"));
    signal.throwIfAborted();
    if(account!==owner)throw Error("Account changed during import.");
    update("Building the replay…");
    const url=await imports(owner.id+"/"+key,signal,cancel=>importReplay(raw,cancel));
    if(account!==owner)throw Error("Account changed during import.");
    replayCache={key,raw,url};
    if(!tab.closed){
      tab.location.replace(editorLink(url,request,raw.fight.endTime-raw.fight.startTime));
      if(!request.guide){replayTabs.set(tab,{code,session:visits});remember(code,raw.report.title,asChapter(raw.fight));}
    }
  }catch(e){
    if(!signal.aborted){update(error(e),true);notify(error(e));}
  }finally{
    clearInterval(closed);
    if(!ready&&state.failed)setTimeout(()=>window.removeEventListener("message",connect),30000);
    else window.removeEventListener("message",connect);
    if(button)button.disabled=false;
  }
}
main.addEventListener("click",event=>{
  const b=(event.target as Element).closest<HTMLButtonElement>("button.launchPull");
  if(b?.dataset.map){void openRun(b.dataset.code!,+b.dataset.map,b);return;}
  if(b)void launch({code:b.dataset.code!,fight:Number(b.dataset.fight),ms:Number(b.dataset.ms),name:b.dataset.name,actor:Number(b.dataset.actor)||undefined},b);
});

const runLinks=new Map<string,string>();
const preparingRuns=new Map<string,Window>();
function cachedRun(key:string){
  if(runLinks.has(key))return runLinks.get(key);
  try{
    const saved=JSON.parse(sessionStorage.getItem("forever.currentRun")??"null");
    if(saved?.key===key&&typeof saved.url==="string"&&/^\/\?fight=\d+&run=[a-f0-9]{32}&timeline=raid$/.test(saved.url))return saved.url as string;
  }catch{}
}
function runActions(code:string,chapters:Chapter[]){
  const host=$(".runActions");
  const first=chapters.find(c=>!c.reason&&c.duration>0);
  if(!first)return;
  if(code===data.code){
    host.innerHTML=`<a class="gold" href="${preview(first)}&timeline=raid" ${editorTarget}>${icon("play")}View full run</a>`;
    return;
  }
  const runs=availableRuns(reports.get(code)!);
  for(const {map,name} of runs){
    const button=document.createElement("button");
    button.className="gold";
    button.innerHTML=icon("play")+"View full run"+(runs.length>1?" · "+safe(name):"");
    button.onclick=()=>openRun(code,map,button);
    host.append(button);
  }
  if(!runs.length)host.textContent="No supported raid in this report.";
}

async function openRun(code:string,map:number,button:HTMLButtonElement){
  const runOwner=account;
  const runKey=[account?.id,code,map].join("/");
  const active=preparingRuns.get(runKey);
  if(active&&!active.closed){active.focus();return;}
  const tab=window.open("/?loadingRun="+map,"_blank");
  if(!tab){notify("Allow the editor tab to open, then try again.");return;}
  preparingRuns.set(runKey,tab);
  replayTabs.set(tab,{code,session:visits});
  const cancel=new AbortController(),{signal}=cancel;
  const label=button.innerHTML;
  button.disabled=true;
  let state={text:"Reading Warcraft Logs…",failed:false};
  let connected=false;
  const update=(text:string,failed=false)=>{
    state={text,failed};
    button.textContent=text;
    if(connected)tab.postMessage(state,location.origin);
  };
  const ready=(event:MessageEvent)=>{
    if(event.source!==tab||event.origin!==location.origin||event.data!=="run-ready")return;
    connected=true;
    tab.postMessage(state,location.origin);
    if(state.failed)window.removeEventListener("message",ready);
  };
  const stop=()=>{
    const failed="The report tab closed. Reopen the report to continue loading pulls.";
    if(launched)channel?.postMessage({failed} satisfies RunMessage);
    else update(failed,true);
    cancel.abort();
  };
  window.addEventListener("pagehide",stop,{once:true});
  window.addEventListener("message",ready);
  const closed=window.setInterval(()=>{if(tab.closed)cancel.abort();},1000);
  let channel:BroadcastChannel|undefined,launched=false;
  const completed=new Set<number>();
  const launch=(url:string)=>{
    const id=new URL(url,location.origin).searchParams.get("run")!;
    channel=runChannel(id);
    tab.location.replace(url);
    launched=true;
    if(account===runOwner)remember(code,reports.get(code)!.title);
    button.disabled=false;
    window.removeEventListener("message",ready);
    button.textContent="Loading remaining pulls…";
    return id;
  };
  const timings=performance.now();
  try{
    update(state.text);
    const report=reports.get(code)??await wcl.report(code);
    signal.throwIfAborted();
    reports.set(code,report);
    const key=["stage-v2",runKey,report.revision,report.endTime].join("/");
    let append:string|undefined;
    const cached=cachedRun(key);
    if(cached){
      const id=new URL(cached,location.origin).searchParams.get("run");
      const response=await fetch("/run/"+id+"/raid.json",{signal});
      if(response.ok){
        const index:Raid=await response.json();
        if(!index.chapters.some(c=>c.pending)){tab.location.replace(cached);if(account===runOwner)remember(code,report.title);return;}
        for(const c of index.chapters)if(!c.pending)completed.add(c.id);
        append=launch(cached);
      }else runLinks.delete(key);
    }
    const source=await wcl.run(report,map,signal);
    const seconds=()=>((performance.now()-timings)/1000).toFixed(2);
    console.info("Raid index ready in "+seconds()+"s");
    let priority=0;
    let reading:AbortController|undefined;
    let batch:typeof source.chapters=[];
    const prioritize=({data}:MessageEvent<RunMessage>)=>{
      if(!("request" in data)||completed.has(data.request)||batch.some(c=>c.id===data.request))return;
      priority=data.request;
      reading?.abort();
    };
    if(channel)channel.onmessage=prioritize;
    const unplayableStarts=new Set<number>();
    while(completed.size<source.chapters.length){
      signal.throwIfAborted();
      batch=nextSection(source.chapters,completed,priority);
      priority=0;
      reading=new AbortController();
      let raw;
      try{
        raw=await source.read(batch,reading.signal,p=>{
          if(!launched)update("Reading "+p.events.toLocaleString()+" events…");
        });
      }catch(e){if(reading.signal.aborted&&!signal.aborted)continue;throw e;}
      reading=undefined;
      if(!launched){
        console.info("First combat data in "+seconds()+"s");
        update("Preparing "+batch[0].name+"…");
      }
      let result:string;
      try{
        result=await importReplay(await packRun(raw,signal),signal,append)+"&timeline=raid";
      }catch(e){
        // A report may begin with a very short cleanup pull lacking movement.
        // Find the first playable one, then let the server index the skipped
        // sections with their actual reasons once a run exists.
        if(append||error(e)!=="No playable pulls in this section.")throw e;
        for(const c of batch){completed.add(c.id);unplayableStarts.add(c.id);}
        if(completed.size===source.chapters.length)throw e;
        continue;
      }
      signal.throwIfAborted();
      for(const c of batch)completed.add(c.id);
      if(!append){
        console.info("First replay available in "+seconds()+"s");
        runLinks.set(key,result);
        try{sessionStorage.setItem("forever.currentRun",JSON.stringify({key,url:result}));}catch{}
        for(const id of unplayableStarts)completed.delete(id);
        append=launch(result);
        channel!.onmessage=prioritize;
      }else channel!.postMessage({updated:true} satisfies RunMessage);
      button.textContent="View full run · "+completed.size+" / "+source.chapters.length;
    }
  }catch(e){
    if(!signal.aborted){
      const text=error(e);
      notify(text);
      if(!launched)update(text,true);
      else channel?.postMessage({failed:text} satisfies RunMessage);
    }
  }finally{
    if(preparingRuns.get(runKey)===tab)preparingRuns.delete(runKey);
    channel?.close();
    window.removeEventListener("pagehide",stop);
    if(state.failed&&!connected)window.setTimeout(()=>window.removeEventListener("message",ready),30000);
    else window.removeEventListener("message",ready);
    clearInterval(closed);
    button.innerHTML=label;button.disabled=false;
  }
}

async function importReplay(raw:Replay|Awaited<ReturnType<typeof packRun>>,signal:AbortSignal,append?:string){
  if(typeof STATIC_FOREVER!=="undefined"&&STATIC_FOREVER)
    return importInBrowser(raw,"eventPages" in raw,signal,append);
  const headers:Record<string,string>={"Content-Type":"application/json"};
  if("eventPages" in raw)headers["X-Forever-Run"]="1";
  if(append)headers["X-Forever-Append"]=append;
  const res=await fetch("/import",{method:"POST",headers,body:JSON.stringify(raw),signal});
  const result=await res.json();
  if(!res.ok||typeof result.url!=="string"||!result.url.startsWith("/?"))throw Error(result.error||"Replay unavailable.");
  return result.url as string;
}

function healthLabel(c:Chapter){
  return c.remaining==null?"":`<span class="hpLeft" title="${c.observed?"Lowest recorded boss health":"Remaining at wipe"}">${safe(percentLeft(c))}${c.observed?" low":" left"}</span>`;
}
function encounterList(list:Chapter[],url:(c:Chapter)=>string,expanded:Set<number>,chronological=false,current?:Chapter){
  return encounterRows(list,chronological).map(({chosen:c,id,pulls})=>{
    const best=closestWipe(pulls),multi=pulls.length>1,open=multi&&expanded.has(id);
    const selected=current&&pulls.includes(current);
    const main=selected?current:c;
    const marks=pulls.map((p,i)=>`<i class="${p.kind}" style="--pct:${p.kind==="Kill"?100:p.remaining==null?0:100-p.remaining}%" title="Attempt ${i+1} · ${p.kind} ${safe(percentLeft(p))} · ${clock(p.duration)}"></i>`).join("");
    return `<article class="nightRow${selected?" selected":""}">
      <div class="nightMain"><a class="nightLink" href="${url(main)}" ${selected?'aria-current="true"':""}>
      ${id?portrait(id):icon("swords")}<span class="desc"><b>${safe(c.title)}</b>
      <small>${chronological?"+"+clock(c.start-list[0].start):multi?count(pulls.length,"attempt"):"1 attempt"}${best&&multi&&!current?` · <span class="bestLabel" title="${best.observed?"Lowest recorded boss health":"Closest wipe"}">Best wipe ${safe(percentLeft(best))}</span>`:""}</small></span>
      ${multi?`<span class="tryMarks" aria-hidden="true">${marks}</span>`:""}
      <span class="nightResult">${main.reason?"Skipped":badge(main)}${healthLabel(main)}</span>
      <time>${clock(main.duration)}</time></a>
      ${!main.reason?playButton(decodeURIComponent(url(main).split("/")[1]),main.id,main.title):""}
      ${multi?`<button class="reveal" data-group="${id}" aria-label="Attempts for ${safe(c.title)}" aria-expanded="${open}" aria-controls="tries-${id}">${icon("down")}</button>`:`<a class="reveal" href="${url(c)}" aria-label="Open ${safe(c.title)}">${icon("next")}</a>`}</div>
      ${multi?`<div class="tryGrid" id="tries-${id}" ${open?"":"hidden"}>${pulls.map((p,i)=>`<a class="try ${p.kind}${p===best?" closest":""}" href="${url(p)}" aria-current="${p===current}" title="${safe(p.title)} · Fight ${p.id} · ${clock(p.duration)}">
        <small>${i+1} · ${p.reason?"Skipped":p.kind} <time>${clock(p.duration)}</time></small>
        <b>${p.kind==="Kill"?icon("check")+" Kill":healthLabel(p)||"Wipe"}</b>
        ${p.kind==="Kill"||p.remaining!=null?`<i style="width:${p.kind==="Kill"?100:100-p.remaining!}%"></i>`:""}</a>`).join("")}</div>`:""}
    </article>`;
  }).join("")||message("No matching pulls.");
}
function toggleAttempts(root:HTMLElement,expanded:Set<number>,save:()=>void){
  root.onclick=e=>{
    const button=(e.target as Element).closest<HTMLButtonElement>("button[data-group]");
    if(!button)return;
    const id=Number(button.dataset.group),open=!expanded.has(id);
    if(open)expanded.add(id);else expanded.delete(id);
    button.setAttribute("aria-expanded",String(open));$("#tries-"+id,root).hidden=!open;
    save();
  };
}
function reportRaid(chapters:Chapter[]){
  const matches=atlas.filter(r=>chapters.some(c=>r.bosses.includes(c.encounterID??0)));
  return matches.length===1?matches[0]:undefined;
}
function raidTitle(code:string,name:string,chapters:Chapter[],player?:Score){
  const r=reports.get(code),raid=reportRaid(chapters);
  const started=r?.startTime??(code===data.code?data.startTime:undefined);
  const guild=r?.guild?guildName(r.guild):code===data.code&&data.guild?`<span${guildStyle(data.guildFaction)}>${safe(data.guild)}</span>`:"";
  const elapsed=r?r.endTime-r.startTime:chapters.length?Math.max(...chapters.map(c=>c.start+c.duration))-chapters[0].start:0;
  const room=raid?.name??r?.zone?.name??(code===data.code?data.zone:"Raid report");
  const meta=[player?guild:"",!raid?safe(room):"",started?new Date(started).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"",r?.owner?"Uploaded by "+safe(r.owner.name):"",elapsed>0?clock(elapsed)+" elapsed":"",combatTime(chapters)+" combat"].filter(Boolean);
  return `<div class="nightTitle"><div>
    <h2>${player?playerSpecs(player)+safe(player.name)+" · "+safe(player.role):guild||safe(name)}</h2>
    <span class="nightMeta">${meta.join("　·　")}</span>
    ${player||guild?`<p>${safe(name)}</p>`:""}</div><div class="runActions"></div></div>`;
}
function remoteSummary(host:HTMLElement,code:string,list:Chapter[]){
  const report=reports.get(code)!;
  const ids=new Map(list.map(c=>[c.id,c]));
  const fights=report.fights.filter(f=>ids.has(f.id));
  const members=report.masterData.actors.filter(p=>p.type==="Player").map(p=>({
    p,pulls:fights.filter(f=>f.friendlyPlayers?.includes(p.id))
  })).filter(p=>p.pulls.length).sort((a,b)=>b.pulls.length-a.pulls.length||a.p.name.localeCompare(b.p.name));
  const signal=controller.signal;
  host.innerHTML=`<div class="nightHead"><h2>Raid performance</h2><small>${count(fights.length,"pull")}</small></div>
    <div class="scopes">${[["","Players"],["DamageDone","Damage"],["Healing","Healing"],["DamageTaken","Taken"]].map(([key,title])=>`<button data-summary="${key}">${title}</button>`).join("")}</div><div class="reportTable"></div>`;
  const table=$(".reportTable",host);
  let ticket=0;
  async function show(kind:Table|""){
    const current=++ticket;
    for(const b of host.querySelectorAll<HTMLButtonElement>("[data-summary]"))b.setAttribute("aria-pressed",String(kind===b.dataset.summary));
    if(!fights.length){table.innerHTML=message("No matching pulls.");return;}
    try{
      if(kind)table.innerHTML=message("Reading recorded totals…");
      const rows=kind?tableRows(await wcl.table(code,[...ids.keys()],kind,signal)):[];
      if(signal.aborted||current!==ticket||!host.isConnected)return;
      const key=kind==="DamageTaken"?"taken":kind==="Healing"?"healing":kind?"damage":"summary";
      const values=new Map(rows.map(r=>[r.id,r]));
      const items=kind?members.filter(({p})=>values.get(p.id)?.name===p.name).sort((a,b)=>values.get(b.p.id)!.total-values.get(a.p.id)!.total):members;
      table.innerHTML=items.map(({p,pulls})=>{
        const row=values.get(p.id);
        const href=(id:number)=>chapterURL(code,id)+"/"+p.id+"?metric="+key;
        return `<details class="reportPerson"><summary style="--class:${classes[p.subType]??"inherit"}"><b>${safe(p.name)}</b>
          <small>${count(pulls.length,"pull")}</small>${row?`<strong>${row.total.toLocaleString()}</strong>`:""}</summary>
          ${pulls.map(f=>`<div class="factLine"><b><a href="${href(f.id)}">${f.id} · ${safe(f.name)}</a></b>${badge(ids.get(f.id)!)} ${clock(f.endTime-f.startTime)}
            ${playButton(code,f.id,p.name,p.name)}</div>`).join("")}</details>`;
      }).join("")||message("No player records for this selection.");
    }catch(e){if(!signal.aborted&&current===ticket)table.innerHTML=message(error(e));}
  }
  for(const b of host.querySelectorAll<HTMLButtonElement>("[data-summary]"))b.onclick=()=>show(b.dataset.summary as Table|"");
  void show("");
}
function published(host:HTMLElement,code:string,c:Chapter){
  const signal=controller.signal;
  if(!account)return;
  host.innerHTML=`<details class="insight"><summary>${c.kind==="Kill"?"Published ranks and threat":"Threat"} · Full pull</summary>
    <div class="tools">${c.kind==="Kill"?'<button data-table="Ranks">Damage parses</button><button data-table="HealingRanks">Healing parses</button>':""}<button data-table="Threat">Threat</button></div><div class="official"></div></details>`;
  const box=$(".official",host),details=$<HTMLDetailsElement>("details",host);
  const roster=code===data.code?data.scores[c.id]??[]:reports.get(code)?.masterData.actors.filter(a=>a.type==="Player")??[];
  let ticket=0;
  async function show(kind:Table){
    const t=++ticket;
    box.innerHTML=message("Reading full pull…");
    for(const b of host.querySelectorAll<HTMLButtonElement>("[data-table]"))b.setAttribute("aria-pressed",String(kind===b.dataset.table));
    try{
      const response=await wcl.table(code,[c.id],kind,signal);
      if(t!==ticket||signal.aborted)return;
      if(kind==="Threat"){
        box.innerHTML=tableRows(response).map(r=>`<div class="factLine"><b>${safe(r.name)}</b>${r.total.toLocaleString()} threat ${playButton(code,c.id,r.name,r.name)}</div>`).join("")||message("No published threat totals for this pull.");
        return;
      }
      const fmt=(s?:{pct:number;count?:number;bracket?:number})=>s?`<span title="${s.bracket==null?"":"Bracket "+s.bracket.toFixed(1)+"%"}">${s.pct.toFixed(1)}%<small>${s.count!=null?s.count.toLocaleString()+" parses":""}</small></span>`:"<span>—</span>";
      const rows=rankRows(response,c.id,c.encounterID!);
      box.innerHTML=rows.length?`<div class="parseCols"><b>Player</b><span>${kind==="Ranks"?"DPS":"HPS"}</span><span>Historical</span><span>Today</span></div>`+
        rows.map(r=>{
          const unique=roster.filter(p=>p.name===r.name);
          const title=specImage(r.role,r.spec)+safe(r.name);
          return `<div class="parseCols"><b style="color:${classes[r.role]??"inherit"}">${unique.length===1?`<a href="${chapterURL(code,c.id)}/${unique[0].id}?metric=${kind==="Ranks"?"damage":"healing"}">${title}</a>`:title}</b><span>${r.amount?.toFixed(1)??"—"}</span>
            ${fmt(r.historical)}${fmt(r.today)}${playButton(code,c.id,r.name,r.name)}</div>`;
        }).join(""):message("No published parses in this category.");
    }catch(e){if(!signal.aborted&&t===ticket)box.innerHTML=message(error(e));}
  }
  for(const b of host.querySelectorAll<HTMLButtonElement>("[data-table]"))b.onclick=()=>show(b.dataset.table as Table);
  details.ontoggle=()=>{if(details.open&&!ticket)void show(c.kind==="Kill"?"Ranks":"Threat");};
}
function overview(code:string,name:string,chapters:Chapter[],local:boolean,id:number){
  const player=local&&id?aggregate(data).find(p=>p.id===id):undefined;
  const groups=encounters(chapters),last=chapters.findLast(c=>c.kind!=="Trash")??chapters.at(-1);
  focus.player=player?.id??0;
  if(player)focus.metric=player.healing>player.damage?"healing":"damage";
  const route=chapterURL(code,player?"player/"+player.id:""),params=new URLSearchParams(location.hash.split("?")[1]);
  const expanded=new Set((params.get("open")??"").split(",").map(Number).filter(n=>groups.some(g=>g.id===n)));
  const modes=[["Bosses","Bosses",groups.length],["Kill","Kills"],["Wipe","Wipes"],["Trash","Trash"],["All pulls","All combat",chapters.length]] as const;
  let mode=modes.find(([v])=>v===params.get("scope"))?.[0]??"Bosses";
  const cols=["damage","healing","taken","deaths","interrupts","dispels"] as const;
  let sort=cols.find(k=>k===params.get("sort"))??(player?"":"damage");
  const raid=reportRaid(chapters);
  main.innerHTML=`<div class="wrap night">
    ${raid?raidNav(raid,0,"report"):""}
    <a class="back" href="${player?chapterURL(code)+(params.size?"?"+params:""):"#logs"}">${icon("back")}${player?"Report overview":"Raid logs"}</a>
    ${raidTitle(code,name,chapters,player)}
    <div class="nightTools"><div class="scopes">${modes.map(([k,label,n])=>`<button data-scope="${k}">${label} <span class="${k}">${n??chapters.filter(c=>c.kind===k).length}</span></button>`).join("")}</div>
      <select aria-label="Encounter">${options([["","All encounters"],...groups.map(g=>[g.id,g.chosen.title] as [number,string])],Number(params.get("boss")))}</select>
      <select aria-label="Minimum duration">${options([[0,"Any duration"],[30,"30s or longer"],[60,"1m or longer"],[120,"2m or longer"]],Number(params.get("min")))}</select></div>
    <div class="nightBody"><section><div class="nightHead"><h2 id="nightHeading">Encounters</h2>${last?`<a href="${chapterURL(code,last.id)}">Last pull · ${safe(last.title)} ${clock(last.duration)} ${icon("right")}</a>`:""}</div>
    <div id="nightRows"></div></section>${local?`<section><div class="nightHead"><h2>${player?"Performance by pull":"Raid performance"}</h2><small id="range"></small></div>
    <div class="sheet"></div><small>Rates use each player’s recorded combat time. Skipped pulls are excluded.</small></section>`:'<section id="remoteTotals"></section>'}</div></div>`;
  runActions(code,chapters);
  const [boss,min]=main.querySelectorAll<HTMLSelectElement>(".nightTools select");
  const roster=$("#nightRows");
  function save(){
    const next=new URLSearchParams();
    if(mode!=="Bosses")next.set("scope",mode);
    if(boss.value)next.set("boss",boss.value);
    if(+min.value)next.set("min",min.value);
    if(expanded.size)next.set("open",[...expanded].join(","));
    if(sort&&(sort!=="damage"||player))next.set("sort",sort);
    history.replaceState(null,"",route+(next.size?"?"+next:""));
  }
  toggleAttempts(roster,expanded,save);
  function show(){
    boss.disabled=mode==="Trash";
    if(boss.disabled)boss.value="";
    save();
    main.querySelectorAll<HTMLElement>("[data-scope]").forEach(b=>b.setAttribute("aria-pressed",String(mode===b.dataset.scope)));
    const list=chapters.filter(c=>(!boss.value||c.encounterID===Number(boss.value))&&c.duration>=Number(min.value)*1000&&
      (mode==="All pulls"||mode==="Bosses"&&c.kind!=="Trash"||mode===c.kind));
    const url=(c:Chapter)=>chapterURL(code,c.id)+"/"+(player?.id??0)+"?metric="+(player?(sort||focus.metric):"summary");
    $("#nightHeading").textContent=mode==="Bosses"?"Encounters":mode==="All pulls"?"All combat":mode==="Trash"?"Trash fights":mode==="Kill"?"Kills":"Wipes";
    roster.innerHTML=encounterList(list,url,expanded,mode==="All pulls"||mode==="Trash");
    if(!local){remoteSummary($("#remoteTotals"),code,list);return;}
    $("#range").textContent=(boss.value?boss.selectedOptions[0].text+" · ":"")+count(list.filter(c=>!c.reason).length,mode==="Wipe"?"wipe":mode==="Kill"?"kill":"pull");
    const names=["DPS","HPS","Taken","Deaths","Interrupts","Dispels"];
    const rowValues=(r:Score,ms:number)=>cols.map((k,i)=>i<2?r[k]*1000/ms:r[k]);
    const rows=player?list.flatMap(c=>{
      const r=data.scores[c.id]?.find(s=>s.id===player.id);
      if(!r||c.reason||c.duration<=0)return [];
      return [{art:specImage(r.role,r.spec),text:c.id+" · "+c.title,values:rowValues(r,c.duration),color:c.kind==="Wipe"?"#f5a098":"#abdcca",href:url(c)}];
    }):aggregate(data,list).map(r=>({art:playerSpecs(r),text:r.name,values:rowValues(r,r.duration),color:classes[r.role]??"#fff",href:chapterURL(code,"player/"+r.id)+(location.hash.includes("?")?"?"+location.hash.split("?")[1]:"")}));
    const idx=cols.findIndex(c=>c===sort);
    if(idx>=0)rows.sort((a,b)=>b.values[idx]-a.values[idx]);
    const sheet=$(".sheet");
    sheet.innerHTML=rows.length?`<div class="scoreRow"><b>${player?"Pull":"Player"}</b>${cols.map((k,i)=>`<button data-key="${k}" title="${k==="taken"?"Damage taken after absorbs":"Sort by "+names[i]}" aria-pressed="${sort===k}">${names[i]}</button>`).join("")}</div>`+
      rows.map(row=>`<a class="scoreRow" href="${row.href}"><b style="color:${row.color}" title="${safe(row.text)}">${row.art}${safe(row.text)}</b>${row.values.map(n=>`<span>${Math.round(n).toLocaleString()}</span>`).join("")}</a>`).join(""):message("No player data for these filters.");
    sheet.querySelectorAll("button").forEach(el=>el.onclick=()=>{sort=el.dataset.key!;show();});
  }
  main.querySelectorAll<HTMLButtonElement>("[data-scope]").forEach(b=>b.onclick=()=>{
    mode=modes.find(([k])=>k===b.dataset.scope)![0];show();
  });
  boss.onchange=min.onchange=show;show();
  if(expanded.size===1)roster.querySelector(".tryGrid:not([hidden])")?.closest("article")?.scrollIntoView({block:"nearest"});
}
let focus:MeterFocus={metric:"summary",player:0},focusCode="",pullKind="Bosses",pullFilter="";
async function reportPage(code:string,id:string|undefined,signal:AbortSignal,player?:string){
  if(focusCode!==code){focusCode=code;focus={metric:"summary",player:0};pullKind="Bosses";pullFilter="";}
  focus.player=Number(player)||0;
  const search=new URLSearchParams(location.hash.split("?")[1]);
  focus.filters=readScope(search);
  const metric=search.get("metric");
  focus.metric="summary";
  if(metric&&["summary","damage","healing","taken","deaths","casts","interrupts","dispels","shields","overheal",...Object.keys(views)].includes(metric))focus.metric=metric as MeterFocus["metric"];
  const local=code===data.code;
  const top=`<a href="#logs" class="back">${icon("back")} Raid logs</a>`;
  if(!local&&!account){main.innerHTML=`<div class="wrap">${top}${connectRequired()}</div>`;return;}
  let chapters=data.chapters,name=data.title;
  if(!local){
    main.innerHTML=`<div class="wrap">${top}${message("Opening report…")}</div>`;
    const report=reports.get(code)??await wcl.report(code);
    if(signal.aborted)return;
    reports.set(code,report);name=report.title;
    chapters=report.fights.filter(f=>!f.completeRaid&&f.endTime>f.startTime).map(asChapter);
  }
  const boss=chapters.filter(c=>c.kind!=="Trash");
  if(!id||id==="player"){
    remember(code,name);
    overview(code,name,chapters,local,id==="player"?Number(player):0);
    return;
  }
  const selected=id==="last"?boss.at(-1)??chapters.at(-1):chapters.find(c=>c.id===Number(id));
  if(!selected){
    main.innerHTML=`<div class="wrap">${top}${message(id?"This fight is unavailable.":"No fights were recorded.")}${id?`<a href="${chapterURL(code)}">View report</a>`:""}</div>`;return;
  }
  const current=selected;
  remember(code,name,current);
  historyRows.delete(chapterURL(code,current.id));
  historyRows.set(chapterURL(code,current.id),{current,name});
  if(historyRows.size>4)historyRows.delete(historyRows.keys().next().value!);
  const actor=new URLSearchParams(location.hash.split("?")[1]).get("actor");
  if(actor){
    const candidates=local?data.scores[current.id]??[]:reports.get(code)?.masterData.actors.filter(a=>a.type==="Player")??[];
    const matched=candidates.filter(p=>p.name.toLowerCase()===actor.toLowerCase());
    focus.player=matched.length===1?matched[0].id:0;
  }
  const group=chapters.filter(c=>c.encounterID===current.encounterID);
  const raid=reportRaid(chapters);
  main.innerHTML=`<div class="wrap fightPage">${raid?raidNav(raid,current.encounterID??0,"report"):""}<a class="back" href="${chapterURL(code)}${current.encounterID&&group.length>1?"?open="+current.encounterID:""}">${icon("back")}Report overview</a>
    ${raidTitle(code,name,chapters)}
    <div class="review"><aside>${searchInput("Filter encounters")}
    <select aria-label="Fight result">${options(["Bosses","All pulls","Kill","Wipe","Trash"].map(k=>[k,k]),current.kind==="Trash"?"Trash":"Bosses")}</select>
    <div id="pulls"></div></aside>
    <section class="content">
      <div class="heading">${tile(current.encounterID??0)}<span class="desc"><h2>${safe(current.title)}</h2>
      <small>${badge(current)} · ${clock(current.duration)} ${healthLabel(current)} · ${current.encounterID?"Attempt "+(group.indexOf(current)+1)+" of "+group.length:"Fight "+current.id}</small></span>
      <span id="watch"></span></div>
      <div id="meter">${message("Loading combat data…")}</div>
    </section></div></div>`;
  runActions(code,chapters);
  const filter=$<HTMLSelectElement>("aside select"),q=$<HTMLInputElement>("aside input"),list=$("#pulls");
  const expanded=new Set<number>(current.encounterID?[current.encounterID]:[]);
  toggleAttempts(list,expanded,()=>{});
  function rows(){
    const matches=chapters.filter(c=>match(c.title,q.value)&&(filter.value==="All pulls"||
      (filter.value==="Bosses"?c.kind!=="Trash":filter.value===c.kind)));
    list.innerHTML=encounterList(matches,c=>chapterURL(code,c.id)+"/"+focus.player+"?metric="+focus.metric,expanded,
      filter.value==="Trash"||filter.value==="All pulls",current);
    const active=$('[aria-current=true]',list);
    if(active)list.scrollTop=active.offsetTop-list.clientHeight*.3;
  }
  const showCurrent=pullKind==="All pulls"||pullKind===current.kind||pullKind==="Bosses"&&current.kind!=="Trash";
  if(showCurrent)filter.value=pullKind;
  if(match(current.title,pullFilter))q.value=pullFilter;
  q.oninput=filter.onchange=()=>{pullFilter=q.value;pullKind=filter.value;rows();};rows();
  const host=$("#meter"),watch=$("#watch");
  const syncFocus=()=>{
    const query=queryString(focus.filters??{});
    const url=chapterURL(code,current.id)+"/"+focus.player+"?metric="+focus.metric+(query?"&"+query:"");
    history.replaceState(null,"",url);
    for(const a of main.querySelectorAll<HTMLAnchorElement>("#pulls a,.attempts a")){
      a.hash=a.hash.split("/").slice(0,3).join("/")+"/"+focus.player+"?metric="+focus.metric;
    }
  };
  if(current.reason){host.innerHTML=message(current.reason);return;}
  const play=(ms:number,actor=focus.player,view:Launch["view"]="review",spell?:number)=>void launch({code,fight:current.id,ms,actor,view,spell,from:focus.filters?.from,to:focus.filters?.to});
  const extra=document.createElement("section");host.after(extra);published(extra,code,current);
  const comparison:CompareSource={
    phases:account&&current.encounterID?()=>wcl.phases(code,current.id,signal):undefined,
    options:[...new Map([...historyRows,...group.map(c=>[chapterURL(code,c.id),{current:c,name}] as const)])]
      .filter(([url,{current:c}])=>url!==chapterURL(code,current.id)&&!c.reason&&c.encounterID===current.encounterID)
      .map(([url,{current:c,name}])=>[url,c.title+" · "+c.kind+" #"+c.id+" · "+clock(c.duration)+" · "+name]),
    async load(input){
      const path=input.split("#report/")[1]?.split(/[/?]/);
      const ref=path?{code:path[0],fight:Number(path[1])}:parseReport(input);
      if(!ref||ref.code!==data.code&&!/^[a-zA-Z0-9]{16}$/.test(ref.code)||typeof ref.fight!=="number"||!Number.isSafeInteger(ref.fight)||ref.fight<1)
        throw Error("Use a report link that includes a fight number.");
      const other=ref.code,fight=ref.fight;
      let c:Chapter,raw:unknown;
      if(other===data.code){
        const ch=data.chapters.find(r=>r.id===fight);
        if(!ch||ch.reason)throw Error("Unavailable pull.");c=ch;
        const [hud,evidence]=await Promise.all(["hud","evidence"].map(async k=>{
          const r=await fetch("/"+k+"/"+fight,{signal});if(!r.ok)throw Error("Combat data unavailable.");return r.json();
        }));raw={hud,evidence};
      }else{
        if(!account)throw Error("Connect Warcraft Logs to compare another report.");
        const pull=await readPull(other,fight,signal);raw=pull;c=asChapter(pull.fight);
      }
      if(!current.encounterID||c.encounterID!==current.encounterID||current.difficulty&&c.difficulty&&current.difficulty!==c.difficulty)
        throw Error("Choose the same encounter and difficulty to compare.");
      const snap=meterSnapshot(raw,c);
      return {data:snap.evidence,hud:snap.hud,label:c.title+" #"+fight,phases:account?()=>wcl.phases(other,fight,signal):undefined,play:(ms,actor,view,spell)=>void launch({code:other,fight,ms,actor,view,spell})};
    }
  };
  watch.innerHTML=`<button class="gold">${icon("play")}Replay</button><button class="soft" title="Open 2D replay">2D</button>`;
  const actions=watch.querySelectorAll("button");
  actions.forEach((b,i)=>{b.disabled=!local;b.onclick=()=>play(focus.filters?.from||0,focus.player,i===1?"map":"review",focus.filters?.spell);});
  if(local){
    const [hud,evidence]=await Promise.all(["hud","evidence"].map(async key=>{
      const response=await fetch("/"+key+"/"+current.id,{signal});
      if(!response.ok)throw Error("Combat data unavailable for this fight.");
      return response.json();
    }));
    if(!signal.aborted)meter(host,{hud,evidence},current,play,focus,syncFocus,data,comparison);
    return;
  }
  const key=code+"/"+current.id;
  const cached=replayCache?.key===key?replayCache:undefined;
  const raw=cached?.raw??await readPull(code,current.id,signal,p=>{
    host.innerHTML=message("Reading "+p.events.toLocaleString()+" combat events…");
  });
  if(signal.aborted)return;
  if(replayCache?.key!==key)replayCache={key,raw};
  actions.forEach(b=>b.disabled=false);
  meter(host,raw,asChapter(raw.fight),play,focus,syncFocus,data,comparison);
}
let categories:RankingRaid[]|undefined;
const regionOptions=(value:string)=>options(["eu","us","kr","tw","cn"].map(id=>[id,id.toUpperCase()]),value);
// The same region and realm scope follows a player from rankings to statistics.
// A typed realm remains usable when the server directory is unavailable.
function realmPicker(region:HTMLSelectElement,server:HTMLSelectElement,restore:URLSearchParams){
  let seq=0;
  async function populate(initial=""){
    const area=region.value,current=++seq;
    server.hidden=!area||region.hidden;
    server.replaceChildren(new Option("All realms",""));
    if(!area)return;
    if(initial)server.add(new Option(initial,initial,true,true));
    try{
      const realms=await wcl.realms(area);
      if(!server.isConnected||current!==seq||region.value!==area)return;
      const selected=server.value;
      const values=new Map(realms.map(r=>[r.slug,r.name]));
      if(selected&&!values.has(selected))values.set(selected,selected);
      server.innerHTML=options([["","All realms"],...[...values].sort((a,b)=>a[1].localeCompare(b[1]))],selected);
    }catch{ /* The picker also accepts a manually entered realm. */ }
  }
  region.addEventListener("change",()=>{void populate();});
  void populate((restore.get("realm")??"").slice(0,70));
}
async function statistics(zone:number,enc:number,signal:AbortSignal){
  const area=atlas.find(a=>a.id===zone)??atlas[0];
  zoneID=area.id;
  const restore=new URLSearchParams(location.hash.split("?")[1]);
  const boss=area.bosses.includes(enc)?enc:0;
  main.innerHTML=`<div class="wrap statsPage"><div id="statsNav">${raidNav(area,boss,"stats")}</div><div class="boardHead">${boss?portrait(boss):icon("rankings")}<div><h2>Statistics</h2><small>${area.name} · Recorded results</small></div></div>
    ${account?`<div class="tools statTools"><select aria-label="Encounter">${options([[0,"All bosses"],...area.bosses.map(i=>[i,seals[i][0]] as [number,string])],boss)}</select>
    <select aria-label="Statistic">${options([["dps","Damage · DPS"],["bossdps","Boss damage · DPS"],["hps","Healing · HPS"],["tanks","Tank damage · DPS"],["kills","Kills and wipes"]],restore.get("metric")??"dps")}</select>
    <select aria-label="Class">${classOptions()}</select><select aria-label="Percentile">${options([10,25,50,75,90,95,99,100].map(n=>[n,n===50?"Median":n===100?"Maximum":"P"+n]),+(restore.get("p")||50))}</select>
    <select aria-label="Window">${options([[0,"All dates"],[1,"24 hours"],[7,"7 days"],[14,"14 days"],[60,"60 days"]],+(restore.get("days")||0))}</select>
    <select aria-label="Region"><option value="">All regions</option>${regionOptions(restore.get("region")??"")}</select>
    <select aria-label="Realm"></select>
    <button class="soft" aria-pressed="false">Daily trend</button></div><div id="statBody"></div><div id="pager"></div>`:connectRequired()}</div>`;
  if(!account)return;
  const [which,metric,role,pct,days,regionField,realmField]=main.querySelectorAll("select"),trend=$<HTMLButtonElement>(".statTools button");
  realmPicker(regionField,realmField,restore);
  trend.setAttribute("aria-pressed",String(restore.get("trend")==="1"));
  if(restore.has("role")&&[...role.options].some(o=>o.value===restore.get("role")))role.value=restore.get("role")!;
  role.dataset.spec=Object.keys(data.specIcons?.[role.value]??{}).find(s=>s===restore.get("spec"))??"";
  const host=$("#statBody"),pager=$("#pager");
  let pages:BoardPage[]=[],logs:ListingPage["data"]=[],n=0,seq=0,more=true,rest:number[]=[],since=0;
  let params=new URLSearchParams();
  function show(){
    const kill=metric.value==="kills",chosen=+which.value;
    const ids=chosen?[chosen]:area.bosses;
    const daily=trend.getAttribute("aria-pressed")==="true";
    const selectedClass=role.hidden?"":role.value;
    const q=new URLSearchParams({metric:metric.value,p:pct.value,days:days.value,role:selectedClass,trend:daily?"1":"0"});
    if(!kill)params.forEach((v,k)=>q.set(k,v));
    history.replaceState(null,"",`#stats/${area.id}/${chosen||"all"}?${q}`);
    $("#statsNav").innerHTML=raidNav(area,chosen,"stats",kill?"dps":metric.value as Board,q);
    const groups=kill?progression(logs):[];
    const context=[params.get("region")?.toUpperCase()||"World",params.get("realm"),params.get("spec"),params.has("part")?"Partition "+params.get("part"):"",params.has("size")?params.get("size")+" players":""].filter(Boolean).join(" · ");
    $(".statsPage .boardHead small").textContent=area.name+" · "+(kill?"Public reports":context);
    const total=pages.reduce((a,b)=>a+b.entries.length,0);
    const date=(t:number)=>new Date(t).toISOString().slice(0,10);
    const failures=pages.filter(b=>b.error);
    host.innerHTML=`<div class="bossSummary"><div><b>${kill?count(logs.length,"report"):count(total,"ranked record")} loaded${more?" · Partial sample":""}</b>
      <small>${kill?"Boss pulls in these uploads only":"Percentiles within loaded rankings, biased toward the leaders · Bars show the middle 50% and selected percentile"}</small></div>
      ${more?'<button class="soft" data-older>Load more</button>':""}</div>${failures.length?message("Unavailable rankings · "+failures.map(p=>seals[p.id][1]).join(", ")):""}`;
    host.innerHTML+=ids.map(id=>{
      const path=kill?`#logs/recent/${area.id}/${id}`:`#rankings/${area.id}/${id}/${metric.value}?`+new URLSearchParams({...Object.fromEntries(params),role:selectedClass});
      const title=section(portrait(id)+safe(seals[id][0]),path,kill?"Reports":"Rankings");
      if(kill){
        const g=groups.find(g=>g.boss===id);if(!g)return `<section>${title}${message("No pulls in these reports.")}</section>`;
        const samples=new Map<string,typeof g.rows>();
        for(const row of g.rows){
          const key=daily?date(row.start):"All pulls";
          if(!samples.has(key))samples.set(key,[]);
          samples.get(key)!.push(row);
        }
        return `<section>${title}${[...samples].map(([label,rows])=>{
          const kills=rows.filter(r=>r.c.kind==="Kill").length;
          const frac=100*kills/rows.length;
          const best=closestWipe(rows.map(r=>r.c)),r=rows.find(r=>r.c===best)??rows[0];
          return `<div class="distRow"><b>${label}</b><span>${kills} / ${rows.length}</span><div class="spread"><i style="left:0;width:${frac}%"></i></div><strong>${frac.toFixed(1)}%</strong><span>${best?safe(percentLeft(best))+" left":kills===rows.length?"Kill":"No wipe HP"}</span>${playButton(r.report.code,r.c.id,r.c.title)}</div>`;
        }).join("")}</section>`;
      }
      const entries=pages.filter(b=>b.id===id).flatMap(b=>b.entries).filter(r=>(!selectedClass||r.className===selectedClass)&&(!since||(r.killTime??0)>=since));
      const rows=distribution(entries,+pct.value);
      const max=Math.max(1,...rows.map(r=>r.max));
      const timeline=[...new Set(entries.filter(r=>r.killTime&&r.killTime>1e12).map(r=>Math.floor(r.killTime!/86400000)))].sort((a,b)=>a-b);
      return `<section>${title}${rows.length?`<div class="distRow distHeader"><span>Specialization</span><span>Results</span><span>${daily?"Daily · UTC":"P25 – P75"}</span><span>P${pct.value}</span><span>Peak</span><span>Replay</span></div>`:""}${rows.map(r=>{
        const item=r.rows[0],example=r.example;
        const graph=daily?timeline.map(day=>{
          const sample=distribution(r.rows.filter(e=>Math.floor((e.killTime??0)/86400000)===day),+pct.value)[0];
          return sample?`<i title="${new Date(day*86400000).toISOString().slice(0,10)} · ${sample.value.toFixed(1)} · ${sample.rows.length} results" style="height:${sample.value/max*100}%"></i>`:"<span></span>";
        }).join("")||"No dated results":`<i style="left:${r.low/max*100}%;width:${(r.high-r.low)/max*100}%"></i><b style="left:${r.value/max*100}%"></b>`;
        return `<div class="distRow" style="--tint:${classes[item.className??""]??"#87d3cd"}"><a href="${safe(path.split("?")[0]+"?"+new URLSearchParams({...Object.fromEntries(params),role:item.className??"",spec:item.spec??""}))}" class="identity">${specImage(item.className,item.spec)}${safe(r.label)}</a><span>${r.rows.length}</span>
          <div class="${daily?"dailyBars":"spread"}" title="P25 ${r.low.toFixed(1)} · Median ${r.median.toFixed(1)} · P75 ${r.high.toFixed(1)}">${graph}</div><strong>${r.value.toFixed(1)}</strong><span>${r.max.toFixed(1)}</span>${example?playButton(example.reportCode!,example.fightID!,example.name+" · "+example.amount.toFixed(1),example.name):""}</div>`;
      }).join("")||message("No matching records in the loaded rankings.")}</section>`;
    }).join("");
    pager.innerHTML=more?'<button data-older>Load more</button>':"";
    main.querySelectorAll<HTMLButtonElement>("[data-older]").forEach(b=>b.onclick=()=>load(false));
  }
  async function load(reset:boolean){
    const ticket=++seq,kill=metric.value==="kills";
    pct.hidden=regionField.hidden=kill;role.hidden=kill||metric.value==="tanks";realmField.hidden=kill||!regionField.value;
    if(reset){
      n=0;pages=[];logs=[];rest=+which.value?[+which.value]:area.bosses;since=+days.value?Date.now()-+days.value*86400000:0;
      host.innerHTML=message("Reading statistics…");pager.replaceChildren();
    }
    main.querySelectorAll<HTMLButtonElement>("[data-older]").forEach(b=>{b.disabled=true;b.textContent="Loading…";});
    const active=()=>ticket===seq&&!signal.aborted;
    try{
      if(kill){
        const next=await wcl.recent(area.id,n+1,since||undefined);if(!active())return;
        logs=mergeReports(logs,next.data);more=next.has_more_pages;
      }else{
        const raid=(categories??await wcl.raids()).find(r=>r.zoneID===area.id);
        if(!active())return;
        if(!raid)throw Error("Raid rankings unavailable.");
        const d=raid.difficulties.find(d=>String(d.id)===restore.get("diff"))??raid.difficulties[0];
        const partition=raid.partitions.find(p=>String(p.id)===restore.get("part"))??raid.partitions.find(p=>p.default)??raid.partitions[0];
        if(!d||!partition)throw Error("No ranking category for this raid.");
        const size=d.sizes.length===1?d.sizes[0]:d.sizes.find(s=>String(s)===restore.get("size"))??null;
        const region=regionField.value;
        const serverSlug=region?realmField.value||undefined:undefined;
        const spec=!role.hidden&&role.value?role.dataset.spec||undefined:undefined;
        params=new URLSearchParams({part:String(partition.id),diff:String(d.id)});
        if(size)params.set("size",String(size));if(region)params.set("region",region);
        if(serverSlug)params.set("realm",serverSlug);if(spec)params.set("spec",spec);
        const next=await wcl.bosses(rest,{metric:metric.value as Board,encounter:area.complete,partition:partition.id,difficulty:d.id,size,page:n+1,region,serverSlug,specName:spec?.replace("Feral Combat","Feral").replaceAll(" ",""),className:metric.value==="tanks"?"":role.value});
        if(!active())return;
        pages.push(...next);rest=next.filter(p=>p.more).map(p=>p.id);more=!!rest.length;
      }
      n++;show();
    }catch(e){if(active()){
      if(!n)host.replaceChildren();
      pager.innerHTML=message(error(e))+"<button>Retry</button>";$("button",pager).onclick=()=>load(!n);
    }}
  }
  regionField.onchange=realmField.onchange=which.onchange=metric.onchange=days.onchange=role.onchange=()=>load(true);
  pct.onchange=()=>{if(n)show();};
  trend.onclick=()=>{trend.setAttribute("aria-pressed",String(trend.getAttribute("aria-pressed")!=="true"));if(n)show();};
  await load(true);
}
async function rankings(signal:AbortSignal){
  const [,zoneArg,bossArg,metricArg]=location.hash.split("?")[0].split("/");
  const selectedZone=atlas.find(r=>r.id===Number(zoneArg))??atlas.find(r=>r.id===zoneID)??atlas[0];
  const selection=selectedZone.bosses.includes(Number(bossArg))?Number(bossArg):0;
  const board=Object.hasOwn(boardNames,metricArg)?metricArg as Board:"dps";
  main.innerHTML=`<div class="wrap rankingPage"><div id="boardNav">${raidNav(selectedZone,selection,board==="progress"?"progress":"rankings")}</div>
    <div class="boardHead">${selection?portrait(selection):icon("rankings")}<div><h2>${selection?safe(seals[selection][0]):(+bossArg===selectedZone.complete?"Complete raids":"All bosses")}</h2><small>${boardNames[board]} · Warcraft Logs</small></div></div>
    <section id="filters"></section><div id="list">${account?message("Reading ranking categories…"):connectRequired()}</div><div id="pager"></div></div>`;
  if(!account)return;
  const list=$("#list"),filters=$("#filters");
  const raids=(categories??await wcl.raids()).filter(c=>c.encounters.length);
  if(signal.aborted)return;
  categories=raids;
  if(!raids.length){list.innerHTML=message("No ranking categories are available right now.");return;}
  const selectedRaid=raids.find(r=>r.zoneID===selectedZone.id);
  if(!selectedRaid||!selectedRaid.difficulties.length||!selectedRaid.partitions.length||
    (selection&&!selectedRaid.encounters.some(e=>e.id===selection))){
    list.innerHTML=message("Warcraft Logs has no ranking category for "+(selection?seals[selection][0]:selectedZone.name)+".");
    return;
  }
  let raid=selectedRaid,seq=0;
  filters.innerHTML=`<div class="tools">
    <select hidden aria-label="Raid">${options(raids.map(r=>[r.map,r.name]),raid.map)}</select>
    <select aria-label="Encounter"></select>
    <select aria-label="Metric">${options(Object.entries(boardNames),"dps")}</select>
    <select aria-label="Region"><option value="">All regions</option>${regionOptions("")}</select>
    <select aria-label="Partition"></select><select aria-label="Difficulty"></select><select aria-label="Raid size"></select><select aria-label="Class">${classOptions()}</select>
    <select aria-label="Specialization" class="choiceSource"></select><select aria-label="Realm"></select></div>`;
  const server=$<HTMLSelectElement>('select[aria-label="Realm"]',filters);
  const [zone,enc,metric,region,part,diff,size,role,spec]=filters.querySelectorAll("select");
  const chips=document.createElement("div");chips.className="activeFilters";filters.after(chips);
  function activeFilters(){
    chips.replaceChildren();
    function add(label:string,reset:()=>void){
      const b=document.createElement("button");b.textContent=label+" ×";b.title="Remove "+label;b.onclick=()=>{reset();load(1);};chips.append(b);
    }
    const p=raid.partitions.find(p=>p.default)??raid.partitions[0];
    for(const field of [region,part,diff,size,role,spec]){
      if(field.hidden||!field.value||(field===part?+field.value===p.id:field.selectedIndex===0))continue;
      add(field.selectedOptions[0].text,()=>{
        if(field===part)field.value=String(p.id);else field.selectedIndex=0;
        if(field===role)specs();if(field===diff)sizes();if(field===region)server.value="";
      });
    }
    if(server.value.trim())add(server.value.trim(),()=>{server.value="";});
    if(chips.childElementCount){
      const clear=document.createElement("button");
      clear.textContent="Reset filters";
      clear.onclick=()=>{
        role.value=role.dataset.spec=region.value=server.value="";
        diff.selectedIndex=0;part.value=String(p.id);sizes();specs();load(1);
      };
      chips.append(clear);
    }
  }
  function specs(){
    const names=Object.keys(data.specIcons?.[role.value]??{});
    spec.innerHTML=options([["","All specs"],...names.map(n=>[n,n] as [string,string])]);
    spec.hidden=!names.length||role.hidden;
    if(names.includes(role.dataset.spec??""))spec.value=role.dataset.spec!;
    role.dataset.spec=spec.value;
  }
  function sizes(){
    const d=raid.difficulties.find(d=>d.id===Number(diff.value))!;
    size.innerHTML=options([["","All sizes"],...d.sizes.map(n=>[n,n+" players"] as [number,string])]);
    if(d.sizes.length===1)size.selectedIndex=1;
    part.hidden=part.options.length<=1;diff.hidden=diff.options.length<=1;size.hidden=d.sizes.length<=1;
  }
  function choose(){
    raid=raids.find(r=>r.map===Number(zone.value))!;
    const category=atlas.find(r=>r.id===raid.zoneID);
    enc.innerHTML=options([...(category&&category.bosses.length>1?[["all","All bosses"] as [string,string],[category.complete,"Complete raids"] as [number,string]]:[]),...raid.encounters.map(e=>[e.id,e.name] as [number,string])]);
    part.innerHTML=options(raid.partitions.map(p=>[p.id,p.name]),raid.partitions.find(p=>p.default)?.id);
    diff.innerHTML=options(raid.difficulties.map(d=>[d.id,d.name]));
    sizes();
  }
  async function load(n:number){
    const ticket=++seq;$("#pager").innerHTML="";list.innerHTML=message("Loading rankings…");
    if(metric.value==="wdps"&&raid.encounters.length===1)metric.value="dps";
    const combined=metric.value==="wdps";
    const queryBoard=metric.value as Board;
    const guild=isGuildBoard(queryBoard);
    role.hidden=guild||metric.value==="tanks";
    spec.hidden=role.hidden||spec.options.length<2;
    role.dataset.spec=spec.value;
    server.hidden=!region.value;
    if(server.hidden)server.value="";

    const slug=server.value.trim().toLowerCase().replace(/\s+/g,"-");
    activeFilters();
    if(slug&&!region.value){list.innerHTML=message("Choose a region for this realm.");return;}
    const area=atlas.find(r=>r.id===raid.zoneID);
    if(area){
      zoneID=area.id;
      const multi=area.bosses.length>1;
      const trash=[...metric.options].find(o=>o.value==="wdps")!;
      trash.disabled=!multi;
      for(const option of enc.options)option.disabled=multi&&combined&&+option.value!==area.complete;
      if(combined&&multi)enc.value=String(area.complete);
      const boss=area.bosses.includes(+enc.value)?+enc.value:0;
      $(".boardHead").innerHTML=`${boss?portrait(boss):icon("rankings")}<div><h2>${safe(enc.selectedOptions[0].text)}</h2><small>${safe(metric.selectedOptions[0].text)} · ${region.value?region.value.toUpperCase():"World"}${!role.hidden&&role.value?" · "+safe(role.value):""}</small></div>`;
    }
    const params=new URLSearchParams();
    for(const [key,field] of Object.entries({region,part,diff,size,role,spec}))if(!field.hidden&&field.value)params.set(key,field.value);
    if(slug)params.set("realm",slug);
    if(area)$("#boardNav").innerHTML=raidNav(area,+enc.value,metric.value==="progress"?"progress":"rankings",queryBoard,params);
    if(n>1&&enc.value!=="all")params.set("page",String(n));
    history.replaceState(null,"",`#rankings/${raid.zoneID}/${enc.value}/${metric.value}${params.size?"?"+params:""}`);
    const query:RankingSearch={encounter:+enc.value,metric:metric.value as Board,region:region.value,partition:+part.value,
      difficulty:+diff.value,size:+size.value||null,className:role.hidden?"":role.value,specName:spec.hidden?"":spec.value.replace("Feral Combat","Feral").replaceAll(" ",""),serverSlug:slug,page:n};
    try{
      if(area&&enc.value==="all"){
        const container=document.createElement("div");list.replaceChildren(container);
        await allBosses(container,area,{...query,encounter:area.complete,page:1},params);
        return;
      }
      const result=await wcl.ranking(query);
      if(signal.aborted||ticket!==seq)return;
      const complete=atlas.some(a=>a.bosses.length>1&&a.complete===query.encounter);
      const label=query.metric==="progress"?"Cleared":query.metric==="execution"?"Score":query.metric==="speed"||query.metric==="playerspeed"?"Time":query.metric==="hps"?"HPS":"DPS";
      list.innerHTML=result.entries.length?`<div class="standing columns"><span>#</span><span>${guild?"Guild":"Player"}</span><span>${guild?"Realm":"Guild"}</span><span>${query.metric==="progress"?"Faction":"Date"}</span><span>${query.metric==="speed"?"Faction":"Duration"}</span><span>${label}</span><span></span></div>`+result.entries.map((r,i)=>{
        const link=rankingLink(r,query.metric,complete);
        const date=r.killTime&&r.killTime>1e12?new Date(r.killTime):undefined;
        const inspect=!complete&&r.fightID&&r.reportCode;
        const full=complete&&r.reportCode?`<button class="launchPull" data-code="${safe(r.reportCode)}" data-map="${raid.map}" title="Replay full run" aria-label="Replay full run">${icon("play")}</button>`:"";
        return `<article class="standingRow"><div class="standing">
          <b class="position">${r.position??"—"}</b>
          <a href="${rankProfile(r,guild)}" class="desc identity"${guild?guildStyle(r.faction):""}>${guild?"":specImage(r.className,r.spec)}<b style="color:${classes[r.className??""]??"inherit"}">${safe(r.name)}</b>
          <small>${safe([r.spec,r.className,!guild&&r.server,r.region?.toUpperCase()].filter(Boolean).join(" · "))}</small></a>
          <span class="rankGuild">${guild?safe(r.server):linkedGuild(r)||"—"}</span>
          ${query.metric==="progress"?`<span${guildStyle(r.faction)}>${safe(r.faction??"—")}</span>`:`<time title="${date?safe(date.toLocaleString()):""}">${date?date.toLocaleDateString(undefined,{month:"short",day:"numeric"}):"—"}</time>`}
          <span${query.metric==="speed"?guildStyle(r.faction):""}>${query.metric==="speed"?safe(r.faction??"—"):r.duration?clock(r.duration):guild&&query.metric==="progress"?clock(r.amount):"—"}</span>
          <a class="rankValue" ${link?`href="${safe(link)}" title="Open ranked ${complete?"run":"pull"}"`:""}>${safe(rankingValue(r,query.metric))}${link?icon("next"):""}</a>
          <div class="rankActions">${complete?full:rankedPlay(r,query.metric)}${inspect?`<button data-build="${i}" aria-expanded="false" aria-label="Inspect ${safe(r.name)}" title="${guild?"Raid composition":"Show recorded build"}">${icon("down")}</button>`:""}</div></div></article>`;
      }).join(""):message("No rankings for these filters.");
      list.querySelectorAll<HTMLButtonElement>("[data-build]").forEach(b=>b.onclick=async()=>{
        const parent=b.closest("article")!,row=result.entries[+b.dataset.build!];
        const shown=parent.querySelector<HTMLElement>(".build");
        if(shown){shown.hidden=!shown.hidden;b.setAttribute("aria-expanded",String(!shown.hidden));return;}
        const box=document.createElement("div");box.className="build";parent.append(box);b.setAttribute("aria-expanded","true");
        box.textContent="Reading recorded equipment…";
        try{
          const info=await wcl.fightDetails(row.reportCode!,row.fightID!,signal);
          if(!box.isConnected)return;
          if(!guild){showBuild(box,onlineBuild(info,row));return;}
          type Member={id:number;name:string;server?:string;type?:string};
          const groups=(info as {data?:{playerDetails?:Record<string,Member[]>}})?.data?.playerDetails;
          box.replaceChildren();
          for(const [role,members] of Object.entries(groups??{})){
            if(!Array.isArray(members)||!members.length)continue;
            const lineup=document.createElement("details");lineup.className="insight";lineup.open=true;
            lineup.innerHTML=`<summary>${safe(role.toUpperCase())} · ${members.length}</summary>`;
            for(const p of members){
              if(!p?.name||!Number.isSafeInteger(p.id))continue;
              const slot=document.createElement("div"),gear=onlineBuild(info,p);
              const profile=p.server&&row.region?profilePath({kind:"character",name:p.name,realm:p.server,region:row.region})+"?raid="+zoneID:"";
              slot.innerHTML=`<div class="factLine">${specImage(p.type,gear?.spec)}<b style="color:${classes[p.type??""]??"inherit"}">${profile?`<a href="${safe(profile)}">${safe(p.name)}</a>`:safe(p.name)}</b>${safe(gear?.spec??"")}
                <a href="${chapterURL(row.reportCode!,row.fightID!)}/${p.id}?metric=summary">Performance</a>${gear?.gear?.length?'<button class="soft">Gear</button>':""}
                ${playButton(row.reportCode!,row.fightID!,p.name,p.name)}</div>`;
              const toggle=slot.querySelector<HTMLButtonElement>(".soft");
              if(toggle)toggle.onclick=()=>{
                const existing=slot.querySelector<HTMLElement>(".loadoutBox");
                if(existing){existing.hidden=!existing.hidden;return;}
                const detail=document.createElement("div");detail.className="loadoutBox";slot.append(detail);showBuild(detail,gear);
              };
              lineup.append(slot);
            }
            box.append(lineup);
          }
          if(!box.childElementCount)box.textContent="No recorded lineup for this pull.";
        }catch(e){if(!signal.aborted)box.textContent=error(e);}
      });
      if(complete&&area){
        const scope=document.createElement("div");
        scope.className="bossSummary";
        const alt=query.metric==="wdps"?"dps":query.metric;
        params.delete("page");
        const path=`#rankings/${area.id}/all/${alt}${params.size?"?"+params:""}`;
        scope.innerHTML=`<div><b>${count(result.entries.length,"complete run"+(guild?"":" score"))} on page ${n}</b><small>Only runs ranked for the entire raid</small></div><a href="${path}">All bosses · ${boardNames[alt]} ${icon("right")}</a>`;
        list.prepend(scope);
        if(n===1&&!result.entries.length){
          list.replaceChildren(scope);
          const container=document.createElement("div");list.append(container);
          await allBosses(container,area,{...query,metric:alt},params,false,true);
          return;
        }
      }
      pagination(n,result.more,load);
    }catch(e){if(seq===ticket)list.innerHTML=message(error(e));}
  }
  filters.onchange=e=>{if(e.target===zone)choose();if(e.target===diff)sizes();if(e.target===role)specs();if(e.target===region)server.value="";load(1);};
  choose();
  if([...enc.options].some(o=>o.value===bossArg))enc.value=bossArg;
  metric.value=board;
  const restore=new URLSearchParams(location.hash.split("?")[1]);
  for(const [key,field] of Object.entries({region,part,diff,size,role,spec})){
    const value=restore.get(key);
    if(value&&[...field.options].some(o=>o.value===value))field.value=value;
    if(field===diff)sizes();if(field===role)specs();
  }
  realmPicker(region,server,restore);
  const n=Number(restore.get("page"));
  load(Number.isSafeInteger(n)&&n>0?n:1);
}
function tab(){
  const path=location.hash.slice(1).split(/[/?]/)[0];
  return ["logs","stats","rankings","report","profile","guild","collection"].includes(path)?"logs":path||"home";
}
async function render(){
  if(gate.open)closeGate();
  controller?.abort();controller=new AbortController();
  const {signal}=controller;
  // Preserve old bookmarks, including links to a specific walkthrough step.
  if(/^#strategies(?:[/?]|$)/.test(location.hash)){
    const route=location.hash.replace(/^#strategies\/guides(?=[/?]|$)/,"#showcases").replace(/^#strategies/,"#plans");
    history.replaceState(null,"",route);
  }
  const [path,id,arg,player]=location.hash.slice(1).split("?")[0].split("/");
  // Keep old raid and encounter bookmarks on the overview.
  if(path==="home"&&id)history.replaceState(null,"",location.hash.replace("#home/","#logs/overview/"));
  header(tab());window.scrollTo(0,0);
  document.title=({rankings:"Rankings",stats:"Statistics"} as Record<string,string>)[path]??(tab()==="logs"?"Raid logs":tab()==="plans"?"Plans":path==="showcases"?"Showcases":"Home");
  document.title+=" · Pull Fiction";
  if(tab()==="logs"&&restoring){
    main.innerHTML=message("Restoring Warcraft Logs…");
    await restoring;
    if(signal.aborted)return;
  }
  if(tab()==="logs"&&!account){
    if(restoreFailed){
      main.innerHTML=`<div class="wrap">${message("Couldn’t restore your Warcraft Logs connection.")}<button class="soft" id="retry">Retry</button> ${actions("Sign in again")}</div>`;
      $("#retry").onclick=()=>{restoreAccount();void render();};
      return;
    }
    main.innerHTML=`<div class="accessBackdrop" aria-hidden="true"></div>`;
    requestAccount(true);
    return;
  }
  if(tab()!=="logs")previousPage=location.hash||"#home";
  try{
    if(path==="report")await reportPage(id,arg,signal,player);
    else if(path==="guild"&&/^[1-9]\d*$/.test(id)){
      if(!account){main.innerHTML=connectRequired();return;}
      main.innerHTML=message("Finding guild…");
      const g=await wcl.guild(+id);
      if(signal.aborted)return;
      if(!g)throw Error("Guild unavailable.");
      location.replace(guildPath(g));
    }
    else if(path==="profile"){
      const ref=readProfile(location.hash.split("?")[0]);
      const requested=Number(new URLSearchParams(location.hash.split("?")[1]).get("raid"));
      if(atlas.some(a=>a.id===requested))zoneID=requested;
      if(!ref)throw Error("Invalid profile link.");
      profilePage(ref);
    }
    else if(path==="home"&&id)dashboard(id,arg);
    else if(path==="logs"&&(!id||id==="overview"))dashboard(arg,player);
    else if(path==="logs")logs(id,arg);
    else if(path==="collection"){history.replaceState(null,"","#logs");dashboard();}
    else if(path==="stats")await statistics(+id,+arg,signal);
    else if(path==="rankings")await rankings(signal);
    else if(path==="showcases"&&id)await openGuideKill(+id,arg,signal);
    else if(path==="showcases"&&guideRooms().length)guideLibrary();
    else if(path==="plans")planShelf(main,planningRooms(),atlas,{portrait,safe,roomURL,guideLink,notify},signal,id,arg);
    else landing(main,{raids:atlas,portrait,signal,target:editorTarget,
      edited:id=>guidePreview(id).edited,
      link:(id,step)=>{
        const pull=guidePull(data,id);
        const index=step!==undefined&&!guidePreview(id).edited?step:undefined;
        if(pull&&!selectedKills.has(id))return guideURL(id,pull.id,index??0)+"&opening="+(index===undefined?"walkthrough":"highlight");
        return selectedGuideURL(id,index??"walkthrough")||walkthroughLink(id);
      }
    });
  }catch(e){
    if(signal.aborted)return;
    const host=main.querySelector("#meter")??main;
    host.innerHTML=`<div class="wrap">${message(error(e))}<button class="soft" id="retry">Try again</button></div>`;
    $("#retry").onclick=render;
  }
}
async function boot(){
  const artwork=Object.keys(seals).map(id=>`<g id="boss-art-${id}">${emblem(+id)}</g>`).join("");
  document.body.insertAdjacentHTML("afterbegin",`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${artwork}</defs></svg>`);
  const response=await fetch("/library.json");
  if(!response.ok)throw Error("Raid library unavailable.");
  data=await response.json();
  wcl=warcraft(data.clientId,()=>{clearAccount();void render();});
  restoreAccount();
  window.addEventListener("storage",e=>{
    if(!hostedWcl||e.key!==sessionHint)return;
    clearAccount();
    if(e.newValue)restoreAccount();
    void render();
  });
  logPickers(main,{portrait,specImage,specs:data.specIcons,safe});
  window.addEventListener("keydown",e=>{
    if(gate.open||dialog.open||main.querySelector("dialog[open]")||/^(INPUT|SELECT|TEXTAREA)$/.test((e.target as Element).tagName))return;
    if(e.key==="/"||(e.ctrlKey||e.metaKey)&&e.key==="k"){e.preventDefault();lookup();}
  });
  window.addEventListener("hashchange",render);
  window.addEventListener("pageshow",e=>{if(e.persisted)render();});
  window.addEventListener("storage",e=>{if((e.key?.startsWith("forever.plan.")||e.key?.startsWith("forever.guide."))&&["home","showcases"].includes(tab()))render();});
  await render();
}
boot().catch(e=>main.innerHTML=message(error(e)));
