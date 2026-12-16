// node tools/field-report.ts Hyjal-fields.json Hyjal-fields.html
import { readFileSync,writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import type { FieldRow } from "./log-fields.ts";
import type { fieldAudit } from "./field-audit.ts";
import type { inspectModels } from "./model-fields.ts";

type Report={
  summary:{build:string;chapters:number;report:{records:number}};
  events:FieldRow[]; catalogs:ReturnType<ReturnType<typeof fieldAudit>["summarize"]>;
  binary:ReturnType<typeof inspectModels>;
};
const esc=(x:unknown)=>String(x).replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;");

export function fieldReport(r:Report) {
  type Entry=FieldRow & {reached?:number;exampleID?:number};
  const rows:{source:string;path:string;state:string;present:number;inScope:number;read:number;example:string}[]=[];
  function append(source:string,fields:Entry[]) {
    for(const f of fields) {
      const inScope=f.reached ?? f.present;
      const state=!inScope?"Unreached":!f.read?"Unread":f.read<inScope?"Partial":"Read";
      const example=f.exampleID!==undefined?"Key "+f.exampleID:f.example===undefined?"":source==="Models"?"File "+f.example:f.example+" ms";
      rows.push({source,path:f.path,state,present:f.present,inScope,read:f.read,example});
    }
  }
  append("Events",r.events);
  append("Catalogs",r.catalogs);
  append("Models",r.binary.fields);
  const fmt=(n:number)=>n.toLocaleString("en-US");
  rows.sort((a,b)=>(b.inScope-b.read)-(a.inScope-a.read) || a.path.localeCompare(b.path));
  const html=rows.map(({source,path,state,present,inScope,read,example})=>
    `<tr data-source="${source}" data-state="${state}"><td>${source}</td><td><code>${esc(path)}</code></td><td>${state}</td>
    <td>${fmt(present)}</td><td>${fmt(inScope)}</td><td>${fmt(read)}</td><td>${esc(example)}</td></tr>`).join("");
  const script=`
    const [scope,state,search]=document.querySelectorAll("select,input");
    const rows=[...document.querySelectorAll("tbody tr")].map(node=>({node,text:node.textContent.toLowerCase()}));
    function update(){
      let hits=0;
      const q=search.value.toLowerCase().trim();
      for(const {node,text} of rows) {
        const d=node.dataset;
        node.hidden=!!(scope.value && d.source!==scope.value ||
          (state.value==="Gaps" ? !["Unread","Partial"].includes(d.state) : state.value && d.state!==state.value) ||
          q && !text.includes(q));
        if(!node.hidden) hits++;
      }
      document.querySelector("output").textContent=hits.toLocaleString()+" paths";
    }
    for(const el of [scope,state,search]) el.addEventListener("input",update);
    update();`;
  const digest=createHash("sha256").update(script).digest("base64");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'">
  <title>Field coverage · Pull Fiction</title><style>
  *{box-sizing:border-box}body{margin:0 auto;padding:24px;max-width:1600px;background:#0e1218;color:#e6edf7;font:14px/1.5 "Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
  header{color:#efc080}header span,output{float:right}p,th,span,td:first-child,td:last-child{color:#a7b6c8}h1{font-size:26px;margin:17px 0 7px}
  nav{display:flex;align-items:center;gap:12px;padding:12px 0;flex-wrap:wrap}select,input{font:inherit;background:#1a222e;color:inherit;padding:7px 12px;border:1px solid #374353;border-radius:4px}input{flex:1}
  article{overflow:auto;max-height:calc(100vh - 260px);min-height:320px}table{width:100%;border-spacing:0;white-space:nowrap}th{position:sticky;top:0;background:#1d2734;font-weight:600}th,td{text-align:right;border-bottom:1px solid #26303a;padding:7px 12px}th:nth-child(-n+3),td:nth-child(-n+3){text-align:left}td:nth-child(3){color:#9aa8bb}
  tr[data-state=Unread] td:nth-child(3){color:#ff978d}tr[data-state=Partial] td:nth-child(3){color:#efc080}tr[data-state=Read] td:nth-child(3){color:#75d9b2}
  tr:hover{background:#1b2430}code{font:13px Consolas,monospace;color:#d0ddee}</style>
  <header>Pull Fiction · Forever <span>Build ${esc(r.summary.build)}</span></header>
  <h1>Field coverage</h1>
  <p>${fmt(r.summary.report.records)} source events · ${fmt(r.summary.chapters)} selected chapters · ${fmt(r.binary.models)} models. The audit includes the full event list and excludes unrelated numeric catalog records from scope. Reads can include copying and validation. Model counts measure decoder access during setup, including curve descriptors.</p>
  <nav><select aria-label="Source"><option value="">All sources</option><option>Events</option><option>Catalogs</option><option>Models</option></select>
  <select aria-label="Field status"><option value="Gaps">Unread and partial</option><option>Unread</option><option>Partial</option><option>Read</option><option>Unreached</option><option value="">All paths</option></select>
  <input type="search" aria-label="Search fields" placeholder="Search paths or example IDs"><output></output></nav>
  <article><table><thead><tr><th>Source</th><th>Field</th><th>State</th><th>Present</th><th>In scope</th><th>Read</th><th>Example</th></tr></thead><tbody>${html}</tbody></table></article>
  <script>${script}</script></html>`;
}

if (import.meta.main) {
  const [input,output]=process.argv.slice(2);
  if (!input || !output || resolve(input)===resolve(output)) throw Error("Supply field audit JSON and a separate output HTML path");
  writeFileSync(output,fieldReport(JSON.parse(readFileSync(input,"utf8"))));
}
