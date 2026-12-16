// Build a local, single-report authorization window using the registered
// public browser client. No access tokens or account data enter this bundle.
import {createServer} from "node:http";
import {build} from "esbuild";
import {parseEnv} from "node:util";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

const [file,...ports]=process.argv.slice(2);
if(!ports.length)ports.push("18167");
if(!file||ports.some(port=>!(/^[1-9]\d{0,4}$/.test(port))||Number(port)>65535||port==="8096"))
  throw Error("Supply report JSON and optional replay ports.");
const origins=[...new Set(ports)].map(port=>"http://127.0.0.1:"+port);
const config=parseEnv(readFileSync(".env.local","utf8"));
const clientId=config.VITE_WCL_CLIENT_ID,redirectUri=config.VITE_WCL_REDIRECT_URI;
if(!/^[a-zA-Z0-9_-]+$/.test(clientId??"")||redirectUri!=="http://127.0.0.1:8096/")
  throw Error("Set a local public WCL client with the registered 8096 redirect.");
const {report,gameVersion,fight}=JSON.parse(readFileSync(file,"utf8"));
if(gameVersion!=="forever"||!/^[a-zA-Z0-9]{16}$/.test(report?.code))throw Error("Expected a Forever report.");
const kills=(fight.chapters??[fight]).filter(f=>f.kill&&f.encounterID>0)
  .map(({id,encounterID,name})=>({id,encounterID,name}));
const recording=createHash("sha256").update("wcl:"+report.code).digest("hex");
const {outputFiles}=await build({entryPoints:["tools/ranking-window.mjs"],write:false,bundle:true,format:"esm",platform:"browser",target:"es2023",
  define:{RANKING_CONFIG:JSON.stringify({origins,recording,code:report.code,kills,clientId,redirectUri})}});
const page=`<!DOCTYPE html><html lang="en"><meta charset="utf-8">
<title>Connect | Pull Fiction</title><style>
body{background:#0e151d;color:#edf5fa;font:15px/1.6 system-ui;margin:12% 9%}
h1{font-size:20px}p{color:#c3d2db}a,button{color:#8ce4d9}button{background:#1d343b;padding:10px 15px;border:0;cursor:pointer}
</style><h1>Connect Warcraft Logs</h1><p>Return to Pull Fiction to choose a report.</p>
<button hidden>Continue to Warcraft Logs</button><script type="module" src="/forever-rankings.js"></script>`;
// Only serve the two OAuth resources. Never log the callback query or
// expose files from the local replay directory.
createServer((req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; connect-src https://www.warcraftlogs.com https://forever.warcraftlogs.com");
  if(req.method==="GET"&&req.headers.host==="127.0.0.1:8096"){
    const path=req.url.split("?",1)[0];
    if(path==="/")return res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(page);
    if(path==="/forever-rankings.js")return res.writeHead(200,{"Content-Type":"text/javascript; charset=utf-8"}).end(outputFiles[0].contents);
  }
  res.writeHead(404).end();
}).listen(8096,"127.0.0.1",()=>console.log("WCL callback ready for",origins.join(", ")));
