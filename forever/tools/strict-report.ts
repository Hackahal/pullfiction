// node tools/strict-report.ts AUDIT.json COVERAGE.html
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Coverage, Integrity } from "./strict.ts";

type Summary={
  build:string; tested:number; skipped:{id:number;reason:string}[]; frames:number;
  abilities:number; verified:number; withIssues:number; scheduled:number; submitted:number; complete:number;
  records:number; unhandled:number; integrityIssues:number;
  report:{records:number;unassigned:number;ambiguous:number};
};
type Audit={summary:Summary; results:Coverage[]; integrity:Record<number,Integrity>};
type Line={fight:number; category:string; name:string; id?:number; reason:string; detail:string;
  count:number; at?:number; status:"gap"|"ok"|"note"};

// Keep only the fields needed in the offline artifact. Neither actor keys nor
// per-actor records are copied into it. Combine matching diagnostic reasons.
function project(a:Audit) {
  const s=a?.summary;
  if (!s?.report || !Array.isArray(s.skipped) || !Array.isArray(a.results) || !a.integrity ||
      ![s.records,s.unhandled,s.tested,s.report.records,s.integrityIssues,s.withIssues,s.scheduled,s.complete]
        .every(n=>Number.isSafeInteger(n) && n>=0)) throw Error("Expected strict replay audit JSON");
  const fights=new Map<number,string>(), gaps=new Map<string,Line>(), spells:Line[]=[], events:Line[]=[];
  const names=new Map<number,string>();
  const number=(n:number)=>n.toLocaleString("en-US");
  const clean=(v:string)=>v.replace(/[A-Za-z]:[\\/][^\r\n]*/g,"[local path]");
  function gap(line:Line) {
    const key=JSON.stringify([line.fight,line.category,line.name,line.id,line.reason,line.detail]);
    const entry=gaps.get(key);
    if (!entry) gaps.set(key,{...line});
    else {
      entry.count+=line.count;
      if (line.at!==undefined && (entry.at===undefined || line.at<entry.at)) entry.at=line.at;
    }
  }
  for (const f of a.results) {
    fights.set(f.fight,f.title);
    for (const [k,v] of Object.entries(f.bySpell)) {
      const id=Number(k), name=v.name || "Unnamed spell";
      names.set(id,name);
      const notes=Object.entries(v.notes).map(([label,n])=>label+" ×"+number(n)).join(" · ");
      const failures=v.issues.reduce((n,i)=>n+i.count,0);
      const status=failures?"gap":v.complete?"ok":"note";
      spells.push({fight:f.fight,category:failures?"With gaps":v.complete?"Passed probes":"Notes only",
        id,name,status,count:failures,reason:number(v.complete)+" / "+number(v.scheduled)+" complete",
        detail:[number(v.expectedRows)+" recipe rows",number(v.submitted)+" submitted",
          number(v.observed)+" / "+number(v.components)+" components",notes].filter(Boolean).join(" · ")});
      for (const i of v.issues) {
        const detail=[i.stage,i.kit!=null && "Kit "+i.kit,i.part!=null && "Part "+i.part,
          i.file!=null && "Model "+i.file,i.clip!=null && "Clip "+i.clip].filter(Boolean).join(" · ");
        gap({fight:f.fight,category:"Spell",id,name,reason:clean(i.reason),detail,
          at:i.firstMs,count:i.count,status:"gap"});
      }
    }
  }
  for (const [key,x] of Object.entries(a.integrity)) {
    const fight=Number(key);
    if (!fights.has(fight)) fights.set(fight,"No scene");
    for (const [category,items] of [["Actor",x.actors],["Animation",x.animations]] as const) {
      for (const i of items) {
        const id="spell" in i ? i.spell : undefined;
        gap({fight,category,id,name:id ? names.get(id) || "Unnamed spell" : category,
          reason:clean(i.reason),detail:"",at:i.at,count:1,status:"gap"});
      }
    }
    for (const r of x.resources) gap({fight,category:"Resource",name:"Asset check",
      reason:clean(r),detail:"",count:1,status:"gap"});
    for (const e of x.events.rows) {
      const bad=e.role.startsWith("unhandled ");
      const item:Line={fight,category:bad?"Unhandled":"Classified",name:e.type,reason:e.role,
        detail:e.spell!=null ? "First example · "+(names.get(e.spell) || "Spell")+" #"+e.spell : "",
        count:e.count,at:e.at,status:bad?"gap":"ok"};
      events.push(item);
      if (bad) gap({...item,category:"Event"});
    }
  }
  for (const c of s.skipped) {
    fights.set(c.id,"Skipped");
    gap({fight:c.id,category:"Skipped",name:"Skipped fight",reason:clean(c.reason),detail:"",count:1,status:"gap"});
  }
  const {records,unassigned,ambiguous}=s.report;
  for (const [label,n] of [["Unassigned records",unassigned],["Multiply assigned records",ambiguous]] as const)
    if (n) gap({fight:0,category:"Assignment",name:"Report",reason:label,detail:"",count:n,status:"gap"});
  const ledger=events.reduce((n,e)=>n+e.count,0);
  // --fight can select just one chapter of a longer source export. The
  // assignment counters cover the whole report, the ledger only that scope.
  if (ledger!==s.records)
    gap({fight:0,category:"Assignment",name:"Report",reason:"Ledger count mismatch",
      detail:number(ledger)+" grouped · "+number(s.records)+" assigned · "+number(records)+" raw",count:1,status:"gap"});
  const order=(x:Line,y:Line)=>y.count-x.count || x.fight-y.fight || (x.at??0)-(y.at??0);
  const rank=(v:Line)=>["Assignment","Skipped","Event"].includes(v.category)?0:1;
  const findings=[...gaps.values()].sort((x,y)=>rank(x)-rank(y) || order(x,y));
  const failed=!!(findings.length || !s.abilities || s.withIssues || s.integrityIssues || s.unhandled);
  return {failed,build:s.build,frames:s.frames,tested:s.tested,skipped:s.skipped.length,
    records,ledger,unhandled:s.unhandled,unassigned,ambiguous,verified:s.verified,
    withIssues:s.withIssues,integrity:s.integrityIssues,scheduled:s.scheduled,submitted:s.submitted,complete:s.complete,
    fights:[...fights].sort(([x],[y])=>x-y),pages:[findings,spells.sort(order),events.sort(order)]};
}

// This function runs in the generated file. Use DOM text nodes throughout.
function dashboard(data:ReturnType<typeof project>) {
  const get=(id:string)=>document.getElementById(id)!;
  const fmt=(n:number)=>n.toLocaleString("en-US");
  const el=(tag:string,text="",cls="")=>{
    const node=document.createElement(tag);node.textContent=text;node.className=cls;return node;
  };
  const status=get("status");
  status.textContent=data.failed?"Strict check failed":"Strict check passed";
  status.className=data.failed?"gap":"ok";
  get("build").textContent="WoW Forever "+data.build+"  /  "+fmt(data.frames)+" probe frames";
  function metric(label:string,value:number,detail:string,bad:boolean) {
    const block=el("section");
    block.append(el("small",label),el("strong",fmt(value),bad?"gap":"ok"),el("span",detail));
    get("metrics").append(block);
  }
  metric("Fights tested",data.tested,fmt(data.skipped)+" skipped",!!data.skipped);
  metric("Events classified",data.ledger-data.unhandled,fmt(data.ledger)+" audited · "+fmt(data.unhandled)+" unhandled",!!data.unhandled);
  metric("Spells with gaps",data.withIssues,fmt(data.verified)+" passed probes",!!data.withIssues);
  metric("Complete intervals",data.complete,fmt(data.submitted)+" submitted · "+fmt(data.scheduled)+" scheduled",data.complete!==data.scheduled);
  metric("Integrity findings",data.integrity,"Events, actors, animation and assets",!!data.integrity);
  get("ledger").textContent=fmt(data.records)+" source events   /   "+fmt(data.unassigned)+" unassigned   /   "+fmt(data.ambiguous)+" in multiple fights";
  const fight=get("fight") as HTMLSelectElement, category=get("category") as HTMLSelectElement;
  const search=get("search") as HTMLInputElement, back=get("back") as HTMLButtonElement, next=get("next") as HTMLButtonElement;
  const titles=new Map(data.fights), tabs=Array.from(document.querySelectorAll("nav button"));
  for (const [n,name] of data.fights) fight.add(new Option("#"+n+"  "+name,String(n)));
  const stamp=(n?:number)=>{
    if (n==null || n<0) return "—";
    const ms=Math.round(n);
    return Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0")+"."+String(ms%1000).padStart(3,"0");
  };
  let page=0,offset=0,filtered:Line[]=[];
  const size=60;
  function show() {
    const body=get("body");body.replaceChildren();
    for (const r of filtered.slice(offset,offset+size)) {
      const tr=el("tr"), name=el("td",r.name), detail=el("td",r.reason);
      if (r.id!=null) name.append(el("span"," #"+r.id,"id"));
      if (r.detail) detail.append(el("span",r.detail,"details"));
      const f=el("td",r.fight?"#"+r.fight+"  "+titles.get(r.fight):"Report");
      tr.append(el("td",fmt(r.count),"num"),el("td",r.category,r.status),name,detail,f,el("td",stamp(r.at),"time"));
      body.append(tr);
    }
    get("empty").hidden=!!filtered.length;
    get("empty").textContent=data.pages[page].length?"No matching rows":"No findings recorded";
    get("range").textContent=(filtered.length ? fmt(offset+1)+"–"+fmt(Math.min(offset+size,filtered.length))+" of " : "")+fmt(filtered.length)+" rows";
    back.disabled=!offset;next.disabled=offset+size>=filtered.length;
  }
  function filter() {
    const words=search.value.toLowerCase().split(/\s+/).filter(Boolean);
    filtered=data.pages[page].filter(r=>{
      if (fight.value && r.fight!==Number(fight.value) || category.value && r.category!==category.value) return false;
      if (!words.length) return true;
      const line=[r.category,r.name,r.reason,r.detail,r.id==null?"":"#"+r.id,titles.get(r.fight)].join(" ").toLowerCase();
      return words.every(w=>line.includes(w));
    });
    offset=0;show();
  }
  function select(index:number) {
    page=index;
    tabs.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===page)));
    category.replaceChildren(new Option(page?"All outcomes":"All categories",""));
    for (const k of [...new Set(data.pages[page].map(r=>r.category))].sort()) category.add(new Option(k,k));
    get("cols").replaceChildren(...[
      page===1?"Findings":"Count",page?"Outcome":"Category",["Subject","Spell","Event type"][page],
      ["Reason and source","Interval and component coverage","Role and first example"][page],"Fight","First seen"
    ].map(label=>el("th",label)));
    get("explain").textContent=[
      "Assignment gaps and skipped fights come first. Counts can overlap when one effect fails several checks.",
      "Complete intervals require every expected component. Notes explain excluded events. Counts are per spell and fight.",
      "Each assigned record has one role. The example spell identifies the first record in its group. Classification alone cannot verify rendering."
    ][page];
    filter();
  }
  tabs.forEach((b,i)=>b.addEventListener("click",()=>select(i)));
  fight.onchange=category.onchange=search.oninput=filter;
  get("clear").onclick=()=>{fight.value=category.value=search.value="";filter();search.focus();};
  back.onclick=()=>{offset-=size;show();};next.onclick=()=>{offset+=size;show();};
  select(0);
}

const css=`
:root{color-scheme:dark;--muted:#a3adba;--line:#303846;--amber:#f1c47c}
*{box-sizing:border-box}
body{margin:0;background:#10141a;color:#ecf0f6;font:14px/1.45 "Segoe UI",system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1670px;margin:auto;padding:20px clamp(16px,3vw,52px)}
header,.top,nav,.filters,footer{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header{font-weight:650;letter-spacing:.02em;color:var(--amber)}
header span,footer,#build,.details,p,small,th,section span,.id,.time{color:var(--muted)}
header span{font-weight:400}#build,#ledger{margin-left:auto;font-size:12px;font-weight:400;letter-spacing:0}
.top{margin:20px 0 15px}h1{font-size:26px;letter-spacing:-.03em;margin:0;font-weight:600}
#status{font-size:13px;font-weight:650;border-left:2px solid currentColor;padding-left:10px}
.gap{color:#ff978d}.ok{color:#75d9b2}.note{color:var(--amber)}
#metrics{display:grid;grid-template-columns:repeat(5,1fr);background:#191f28;border-block:1px solid var(--line);margin-bottom:20px}
section{padding:14px 18px}section+section{border-left:1px solid var(--line)}
small,th{text-transform:uppercase;letter-spacing:.08em;font-weight:600;font-size:11px}
strong{display:block;font-size:25px;font-weight:560;letter-spacing:-.02em}section span,.details,.id,p,footer{font-size:12px}
nav{border-bottom:1px solid var(--line);gap:22px}
button,select,input{font:inherit;color:inherit;background:#1a212b;padding:7px 12px;border:1px solid #394251;border-radius:4px;max-width:100%}
button,select{cursor:pointer}button:disabled{opacity:.42;cursor:default}
button:enabled:hover,select:hover{background:#242d3a}
nav button{background:none;border:none;color:var(--muted);padding:10px 0;border-radius:0;font-weight:600;border-bottom:2px solid transparent}
nav button[aria-pressed=true]{color:var(--amber);border-color:currentColor}
:focus-visible{outline:2px solid var(--amber);outline-offset:1px}
.filters{margin-top:16px;gap:8px}input{flex:1;min-width:min(280px,100%);background:#0d1117}
select{max-width:min(330px,100%)}p{margin:10px 0 15px}
article{overflow:auto;max-height:max(370px,calc(100vh - 436px));border-block:1px solid var(--line)}
table{width:100%;min-width:870px;border-collapse:collapse;table-layout:fixed;font-size:13px}
td,th{padding:9px 12px;text-align:left;overflow-wrap:anywhere;vertical-align:top}
th{position:sticky;top:0;background:#222a35}
th:first-child,.num{width:94px;text-align:right;font-weight:650}
th:nth-child(2){width:115px}th:nth-child(3){width:21%}th:nth-child(5){width:18%}
th:last-child,.time{width:112px;text-align:right}
tr:nth-child(even){background:#151a22}tbody tr:hover{background:#222a33}
.id,.time{font:12px/1.6 Consolas,monospace}.details{display:block;margin-top:3px}
#empty{text-align:center;padding:44px;color:var(--muted)}footer{margin-top:12px}footer button{padding:5px 10px}
@media(max-width:950px){#metrics{grid-template-columns:repeat(2,1fr)}section{padding:8px 12px}section+section{border:0}#build,#ledger{margin-left:0}strong{font-size:21px}}
@media(max-width:570px){nav{gap:12px}.top{margin-top:10px}#metrics{margin-bottom:8px}.filters select{flex:1;min-width:120px}footer{gap:6px}}
`;

const digest=(s:string)=>createHash("sha256").update(s).digest("base64");
export function strictReport(input:unknown) {
  const data=project(input as Audit);
  const payload=JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,s=>"\\u"+s.charCodeAt(0).toString(16).padStart(4,"0"));
  const script="("+dashboard.toString().replace(/\r\n?/g,"\n")+")("+payload+");";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest(script)}'; style-src 'sha256-${digest(css)}'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Replay coverage · Pull Fiction</title><style>${css}</style></head>
<body><main>
<header><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 2v20l15-10L3 2zm4 7 5 3-5 3z" fill-rule="evenodd"/><path d="M19 3h2v18h-2z"/></svg> Pull Fiction <span>/ Replay diagnostics</span><span id="build"></span></header>
<div class="top"><h1>Replay coverage</h1><span id="status"></span><span id="ledger"></span></div>
<div id="metrics"></div>
<nav aria-label="Coverage views"><button>Findings</button><button>Spell coverage</button><button>Event ledger</button></nav>
<div class="filters"><select id="fight" aria-label="Fight"><option value="">All fights</option></select>
<select id="category" aria-label="Category"></select>
<input id="search" type="search" aria-label="Search diagnostics" placeholder="Search spell, ID, model or reason…" autocomplete="off">
<button id="clear">Reset filters</button></div>
<p id="explain"></p>
<article tabindex="0" aria-label="Filtered diagnostics"><table aria-describedby="explain"><thead><tr id="cols"></tr></thead><tbody id="body"></tbody></table>
<div id="empty" hidden></div></article>
<footer><span id="range" aria-live="polite"></span><button id="back">Previous</button><button id="next">Next</button></footer>
<noscript>Enable JavaScript to inspect this offline report.</noscript>
</main><script>${script}</script></body></html>`;
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const [input,output,...extra]=process.argv.slice(2);
  if (!input || !output || extra.length || resolve(input)===resolve(output))
    throw Error("Usage: node tools/strict-report.ts AUDIT.json COVERAGE.html");
  const json=JSON.parse(readFileSync(input,"utf8").replace(/^\uFEFF/,""));
  writeFileSync(output,strictReport(json),"utf8");
}
