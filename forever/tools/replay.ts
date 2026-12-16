import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {createHash} from "node:crypto";
import { dirname, join } from "node:path";
import { compile, serve, type Routes } from "./serve.ts";
import { imported, finishImport, readImport } from "./run-import.ts";
import { parseArgs } from "node:util";
import { openPack } from "./pack.ts";
import { withSupplement } from "./spell-supplement.ts";
import { referenceClocks } from "./reference-clocks.ts";
import { reportSpellArt } from "./report-spells.ts";
import { gzipSync } from "node:zlib";
import { iconPNG } from "./hud-icon.ts";
import { inspectModels } from "./model-fields.ts";
import { strictFailure, issues, type Integrity, type Coverage } from "./strict.ts";
import { verify } from "./verify.ts";
import {reconstruct} from "./reconstruct.ts";
import {guildIndex} from "../src/guilds.ts";
const { values } = parseArgs({ options: {
  pack: { type: "string" }, log: { type: "string" }, fight: { type: "string" }, "save-arenas":{type:"string"},
  references: { type: "string" }, observations: { type: "string" }, transforms: { type: "string" },
  details: { type: "string" }, races: { type: "string" }, bodies: { type: "string" },
  motion: {type:"string"}, shapeshift: {type:"string"}, supplement: {type:"string"}, inspection:{type:"string"},
  port: { type: "string", default: "8097" }, check: { type: "boolean" }, raid: { type: "boolean" }, audit: { type: "boolean" },
  dev: { type:"boolean" }, watch:{type:"boolean"}, hud:{type:"boolean"}, "field-test":{type:"string"}, "spell-test":{type:"string"}, spell:{type:"string"},
} });
if (!values.pack || !values.log) throw Error("Supply --pack DIRECTORY --log EXPORT.json [--fight ID]");
const pack = withSupplement(openPack(values.pack), values.supplement, !!imported);
const json = (path?: string) => path ? JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")) : undefined;
const input = imported ? readImport(imported,map=>pack.has("map:"+map)) : json(values.log);
const original=input.replay ?? input;
const listfile=join(dirname(values.pack),"verified-listfile.csv");
const logArt=reportSpellArt(values.hud?original.abilities:undefined,
  values.hud&&existsSync(listfile)?readFileSync(listfile,"utf8"):"");
const guildPath=values.log+".guilds.json";
const guilds=values.hud?guildIndex(original,!imported&&existsSync(guildPath)?json(guildPath):undefined):undefined;

const {finish,fieldPath,reads,fields,assets,strictPath,checks,integrity,results,failed,chapters,wanted,strict,section,
  validate,raid,arenas,routes,performanceRows,specIcons}=reconstruct({
  values,pack,original,imported,guilds,logArt,json,iconPNG,verify,
  readBody:id=>readFileSync(join(dirname(values.bodies!),id+".blp")),
  hash:data=>createHash("sha256").update(data).digest("hex"),
  gzip:data=>gzipSync(data,{level:1})
});
if (fieldPath && reads && fields) {
  const events=reads.summary();
  const catalogs=fields.summarize();
  const binary=inspectModels(assets);
  const summarize=(rows:{present:number;read:number;reached?:number}[])=>({
    paths:rows.length,present:rows.reduce((s,r)=>s+r.present,0),
    untouched:rows.filter(r=>!r.read && (r.reached ?? r.present)>0).length,
    partial:rows.filter(r=>r.read>0 && r.read<(r.reached ?? r.present)).length,
    outside:rows.filter(r=>r.reached===0).length,
  });
  const summary={build:pack.build.version,report:raid.accounting,chapters:chapters.length,failed,
    events:summarize(events),catalogs:summarize(catalogs),models:binary.models,
    modelFields:summarize(binary.fields),decoderErrors:binary.problems.filter(p=>p.error).length};
  const notes=["Event examples are absolute timestamps. Catalog examples are numeric keys. Model examples are file IDs.",
    "Read includes property copies and validation. It does not imply use in rendering.",
    "Catalog present counts include unrelated numeric records. Reached excludes records outside the selected replay.",
    "PFM1 read counts are records with at least one scalar access through the model decoder during setup. Decoding is separate from draw and animation probes."];
  writeFileSync(fieldPath,JSON.stringify({summary,notes,events,catalogs,binary},null,2)+"\n");
  console.log(JSON.stringify({fieldTest:summary,output:fieldPath}));
  if (summary.decoderErrors || raid.accounting.unassigned || raid.accounting.ambiguous ||
      [summary.events,summary.catalogs,summary.modelFields].some(s=>s.untouched || s.partial)) process.exitCode=1;
}
if (strictPath) {
  const skipped=chapters.filter(c=>c.reason).map(({id,reason})=>({id,reason}));
  const ids=new Set<string>(), gaps=new Set<string>(), triggered=new Set<string>();
  const causes:Record<string,number>={};
  let scheduled=0,submitted=0,complete=0,frames=0;
  for (const chapter of results) {
    scheduled+=chapter.scheduled;
    submitted+=chapter.submitted;
    complete+=chapter.complete;
    frames+=chapter.frames;
    for (const [id,s] of Object.entries(chapter.bySpell)) {
      ids.add(id);
      if (s.scheduled || s.expectedRows) triggered.add(id);
      if (s.issues.length) gaps.add(id);
      for (const i of s.issues) causes[i.reason]=(causes[i.reason] ?? 0)+i.count;
    }
  }
  const records=Object.values(integrity).reduce((s,c)=>s+c.events.total,0);
  const unhandled=Object.values(integrity).reduce((s,c)=>s+c.events.unhandled,0);
  const integrityIssues=Object.values(integrity).reduce((s,c)=>s+issues(c),0);
  const summary={build:pack.build.version,tested:results.length,skipped,frames,abilities:ids.size,
    records,unhandled,integrityIssues,report:raid.accounting,
    verified:[...triggered].filter(id=>!gaps.has(id)).length,withIssues:gaps.size,scheduled,submitted,complete};
  const reasons=Object.fromEntries(Object.entries(causes).sort((a,b)=>b[1]-a[1]));
  writeFileSync(strictPath,JSON.stringify({summary,reasons,integrity,checks,results},null,2)+"\n");
  console.log(JSON.stringify({spellTest:summary,output:strictPath}));
  if (!ids.size || gaps.size || skipped.length || focus===undefined && integrityIssues) {
    console.error("Spell coverage incomplete",Object.entries(reasons).slice(0,8));
    process.exitCode=1;
  }
}
pack.release();
if (values.check || values.audit) {
  if (failed) process.exitCode=1;
} else {
  const initial=chapters.find(c=>c.id===wanted && !c.reason) ?? (!strict && (chapters.find(c=>!c.reason) ?? (section && chapters[0])));
  if (!initial) throw Error(chapters[0]?.reason ?? "No chapters are playable");
  if (!imported) {
    const bundle=await compile();
    routes.set("/",{type:"text/html",body:readFileSync("index.html")});
    if (!strict) {
      const references=referenceClocks(input.replay ?? input).filter(p=>chapters.some(c=>c.id===p.fight));
      if (references.length) {
        routes.set("/reference",routes.get("/")!);
        routes.set("/reference.json",{type:"application/json",body:Buffer.from(JSON.stringify(references))});
      }
    }
    routes.set("/app.js",{type:"text/javascript",body:bundle.outputFiles[0].contents});
    routes.set("/combat-worker.js",{type:"text/javascript",body:(await compile("src/combat-worker.ts")).outputFiles[0].contents});
    routes.set("/chapter-worker.js",{type:"text/javascript",body:(await compile("src/chapter-worker.ts")).outputFiles[0].contents});
    if(values.hud)routes.set("/comparison-worker.js",{type:"text/javascript",body:(await compile("src/comparison-worker.ts")).outputFiles[0].contents});
  }
  if(values["save-arenas"])writeFileSync(values["save-arenas"],JSON.stringify([...arenas.values()]));
  const recording=values.hud?createHash("sha256").update(original.report?.code?
    "wcl:"+original.report.code:readFileSync(values.log!)).digest("hex"):undefined;
  finish(initial,recording);
  if(imported)finishImport(imported,initial.id,routes,validate);
  else {
    if(values.hud){
      const {libraryRoutes}=await import("./library.ts");
      const {showcaseRoutes}=await import("./showcase-routes.ts");
      showcaseRoutes(routes,pack,values.bodies);
      const {wipeHealth}=await import("./library-health.ts");
      const bosses=new Set<number>(original.actors.filter((a:{subType:string})=>a.subType==="Boss").map((a:{id:number})=>a.id));
      const libraryChapters=chapters.map(c=>{
        const fight=original.fight.chapters?.find((f:{id:number})=>f.id===c.id)??(original.fight.id===c.id?original.fight:undefined);
        return {...c,...wipeHealth(c,fight,bosses,raid.source(c.id).events as import("../src/evidence.ts").RecordEvent[])};
      });
      await libraryRoutes(routes,{
        code:original.report?.code??"local",title:original.report?.title??original.fight.name,
        zone:original.fight.gameZone?.name,chapters:libraryChapters,initial:initial.id,
        startTime:original.report?.startTime,guild:original.report?.guild?.name,
        rooms:[...arenas.values()].map(({map,name,encounter})=>({map,name,encounter})),
        scores:performanceRows,specIcons,guildFaction:original.report?.guild?.faction?.name
      });
    }
    serve(routes,values,validate);
  }
}
