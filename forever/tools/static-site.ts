import {build,type Plugin} from "esbuild";
import {assetOrigin,hostedInputs,publishInputs,tables} from "./hosted-release.ts";
import {parseArgs,parseEnv} from "node:util";
import {existsSync,mkdirSync,readFileSync,writeFileSync,readdirSync,statSync,linkSync} from "node:fs";
import {join} from "node:path";
import {gzipSync} from "node:zlib";
import {replayMatrices} from "./replay-matrices.ts";
import {libraryCSS} from "./library.ts";
import {summitArt} from "./summit-art.ts";
import {showcaseRun,selectedKills} from "../src/guide-examples.ts";
const {values}=parseArgs({options:{out:{type:"string"},hosted:{type:"boolean"}}});
if(!values.out)throw Error("Supply --out DIRECTORY from static-assets");
const root=values.out,site=join(root,"site");
const hosted=values.hosted?await hostedInputs():undefined;
if(hosted&&existsSync(site)&&readdirSync(site).length)throw Error("Use a clean output directory for production");
const {rooms,specIcons,sources,tour,path,bodies}=hosted?.release??JSON.parse(readFileSync(join(root,"release.json"),"utf8"));
const clientId=hosted?.clientId||process.env.VITE_WCL_CLIENT_ID||(existsSync(".env.local")&&parseEnv(readFileSync(".env.local","utf8")).VITE_WCL_CLIENT_ID);
if(!clientId||!/^[a-zA-Z0-9_-]+$/.test(clientId))throw Error("Set VITE_WCL_CLIENT_ID to a public PKCE client");
if(!hosted)console.log("Game release hash",publishInputs(root,clientId));
for(const [id,kill] of selectedKills){
  if(sources[kill.recording]!==kill.code||!rooms.some((room:{encounter:number})=>room.encounter===id))
    throw Error("Publish the matching game release before changing showcase "+id);
}
const publicTables:Plugin={name:"verified-client-tables",setup(b){
  b.onResolve({filter:/^\.\.\/private\/(unit-font|plan-areas)\.json$/},args=>({
    namespace:"release",path:args.path.slice("../private/".length,-5)
  }));
  b.onLoad({filter:/.*/,namespace:"release"},args=>{
    if(!tables.some(name=>args.path===name)||!hosted[args.path])throw Error("Missing table "+args.path);
    return {contents:JSON.stringify(hosted[args.path]),loader:"json"};
  });
}};
mkdirSync(site,{recursive:true});
function write(name:string,bytes:string|Uint8Array){
  if(Buffer.byteLength(bytes)>25*1024*1024)throw Error("Oversized static file "+name);
  writeFileSync(join(site,name),bytes);
}
const arenas=Object.fromEntries([...selectedKills.keys()].map(id=>["/arena/"+id,"/run/"+showcaseRun(id)+"/arena/"+id]));
const release={path,root:(hosted?assetOrigin:"")+"/forever/",tour,arenas};
const entries={
  "start.js":"src/static-start.ts","connect.js":"tools/ranking-window.mjs",
  "replay-cache.js":"src/static-router.ts","prepare.js":"src/prepare-worker.ts",
  "library.js":"src/library.ts","app.js":"src/view.ts","combat-worker.js":"src/combat-worker.ts",
  "chapter-worker.js":"src/chapter-worker.ts","comparison-worker.js":"src/comparison-worker.ts"
};
const editor=readFileSync("index.html","utf8").replace('<script src="/app.js"></script>',"");
for(const [name,entry] of Object.entries(entries)){
  const auth=name==="connect.js",inject=name==="prepare.js"?["src/browser-buffer.ts"]:[];
  const result=await build({entryPoints:[entry],inject,bundle:true,write:false,minify:true,platform:"browser",target:"es2023",
    format:auth||name==="library.js"?"esm":"iife",
    plugins:[...(hosted?[publicTables]:[]),...(name==="app.js"||name==="combat-worker.js"?[replayMatrices]:[])],
    banner:auth?{js:'const RANKING_CONFIG={origins:[location.origin],clientId:'+JSON.stringify(clientId)+',sources:'+JSON.stringify(sources)+'};'}:undefined,
    define:{REPLAY_BODIES:JSON.stringify(bodies)??"undefined",STATIC_FOREVER:"true",EDITOR_TEMPLATE:JSON.stringify(editor),RELEASE:JSON.stringify(release)}
  });
  const bytes=result.outputFiles[0].contents;
  write(name,bytes);
  console.log(name,bytes.length,gzipSync(bytes).length);
}
if(hosted)write("404.html",readFileSync("404.html"));
write("index.html",readFileSync("library.html","utf8")
  .replace('<link rel="stylesheet" href="/library.css">','<style>body{background:#0b0f12;color:white}</style>')
  .replace('src="/library.js"','src="/start.js"'));
write("library.json",JSON.stringify({code:"",title:"",zone:"",chapters:[],scores:{},initial:0,rooms,specIcons,clientId}));
write("library.css",libraryCSS());
for(const name of ["favicon.ico","favicon.svg"])write(name,readFileSync(name));
write("summit.svg",summitArt());
for(const name of ["inter-latin-wght-normal","source-serif-4-latin-standard-normal","source-serif-4-latin-standard-italic"]){
  const folder=name.split("-latin")[0];
  write(name+".woff2",readFileSync("node_modules/@fontsource-variable/"+folder+"/files/"+name+".woff2"));
}
mkdirSync(join(site,"tour/flight"),{recursive:true});
write("tour/flight/0.webp",readFileSync("tour/flight/0.webp"));
write("_headers",[
  "/*","  X-Content-Type-Options: nosniff","  X-Frame-Options: DENY","  Referrer-Policy: no-referrer",
  "  Content-Security-Policy: default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' "+assetOrigin+" https://www.warcraftlogs.com https://forever.warcraftlogs.com https://nether.wowhead.com/tooltip/",
  "/forever/*","  Cache-Control: public, max-age=31536000, immutable",
  "/replay-cache.js","  Cache-Control: no-cache",
  "/","  Cache-Control: no-cache"
].join("\n")+"\n");
if(hosted){
  writeFileSync(join(root,"release.json"),JSON.stringify(hosted.release));
}else{
  const input=join(root,"assets/forever"),output=join(site,"forever");
  mkdirSync(output,{recursive:true});
  for(const file of readdirSync(input)){
    if(!/^[a-f0-9]{64}\.bin$/.test(file))throw Error("Unexpected game file "+file);
    const src=join(input,file),dst=join(output,file);
    if(!existsSync(dst))linkSync(src,dst);
    if(statSync(src).ino!==statSync(dst).ino)throw Error("Game data directory changed. Build a fresh release.");
  }
  function config(file:string,name:string,pattern:string,directory:string){
    writeFileSync(join(root,file),JSON.stringify({
      name,compatibility_date:"2026-10-27",workers_dev:false,preview_urls:false,
      routes:[{pattern,custom_domain:true,zone_id:"881c1e9b25d31dc8c9c17fb2ff4cedb5"}],
      assets:{directory,not_found_handling:"none"}
    },null,2));
  }
  config("wrangler.json","pullfiction-forever","forever.pullfiction.com","./site");
  config("data.json","pullfiction-forever-assets","forever-assets.pullfiction.com","./assets");
  mkdirSync(join(root,"redirect"),{recursive:true});
  writeFileSync(join(root,"redirect","_redirects"),"/* https://forever.pullfiction.com/:splat 302\n");
  writeFileSync(join(root,"redirect","index.html"),'<a href="https://forever.pullfiction.com/">Pull Fiction</a>');
  config("apex.json","pullfiction","pullfiction.com","./redirect");
}
