// End-to-end test of the actual static bundles in an isolated Chromium
// profile. No Cloudflare credentials or real WCL session are required.
import {createServer} from "node:http";
import {createReadStream,readFileSync,rmSync,mkdtempSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,extname} from "node:path";
import {spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import {selectedKills,showcaseRun} from "../src/guide-examples.ts";
const root=process.argv[2],port=Number(process.argv[3]||18182);
const codes=[...selectedKills.keys()].map(id=>[id,showcaseRun(id),selectedKills.get(id).fight]);
const session="/"+randomUUID();
const headers=Object.fromEntries(readFileSync(join(root,"site","_headers"),"utf8").split("\n/forever/")[0].trim().split("\n").slice(1).map(l=>{
  const i=l.indexOf(":");return [l.slice(0,i).trim(),l.slice(i+1).trim()];
}));
let calls=0,total=0,unexpected=0;
const test=`
const send=message=>fetch("${session}",{method:"POST",body:JSON.stringify(message)});
async function json(url){
  const res=await fetch(url);
  if(!res.ok)throw Error(url+" returned "+res.status);
  return res.json();
}
async function run(){
  await navigator.serviceWorker.register('/replay-cache.js');
  await navigator.serviceWorker.ready;
  if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.oncontrollerchange=r);
  for(const [id,run,fight] of ${JSON.stringify(codes)}){
    const base="/run/"+run+"/";
    const [raid,scene,hud,arena]=await Promise.all([json(base+"raid.json"),json(base+"chapter/"+fight),json(base+"hud/"+fight),json("/arena/"+id)]);
    if(!raid.chapters.length||!scene.units.length||!hud.actors.length||arena.encounter!==id)throw Error("Invalid chapter "+id);
    // A single pull only seeks. Use the two Anara attempts for real HUD remounts.
    if(id===3341)sessionStorage.setItem("runUrl","/?run="+run+"&fight="+raid.chapters[0].id);
  }
  await send({showcases:22});
  const body=new Uint8Array(await (await fetch("${session}/fixture")).arrayBuffer());
  const worker=new Worker("/prepare.js");
  const url=await new Promise((ok,fail)=>{
    worker.onmessage=({data})=>data.error?fail(Error(data.error)):ok(data.url);
    worker.onerror=e=>fail(Error(e.message));
    worker.postMessage({kind:"forever-pull",body},[body.buffer]);
  });
  worker.terminate();
  const q=new URL(url,location.origin).searchParams;
  const prefix="/run/"+q.get("run")+"/",fight=q.get("fight");
  const [chapter,hud,raid,evidence]=await Promise.all([json(prefix+"chapter/"+fight),json(prefix+"hud/"+fight),json(prefix+"raid.json"),json(prefix+"evidence/"+fight)]);
  const expected=await json("/run/${showcaseRun(3337)}/chapter/"+fight);
  for(const name of ["units","visuals","cues","appearances"]){
    if(!chapter[name].length||chapter[name].length!==expected[name].length)throw Error("Imported "+name+" differ: "+chapter[name].length+" / "+expected[name].length);
  }
  if(!hud.actors.length||raid.initial!==+fight||!evidence.events.length)throw Error("Incomplete local import");
  await send({imported:chapter.title,actors:hud.actors.length,visuals:chapter.visuals.length});
  sessionStorage.setItem("editorUrl",url+"&reviewFight="+fight+"&workspace=review&ms=12000");
  location.replace("/");
}
run().catch(e=>send({error:e.message+" "+e.stack?.slice(0,320)}));
`;
const watch=`
const done=message=>fetch("${session}",{method:"POST",body:JSON.stringify(message)});
window.addEventListener("error",e=>done({error:e.message}));
window.addEventListener("unhandledrejection",e=>done({error:String(e.reason)}));
const button=name=>document.querySelector("#hud ."+name);
function checkPlan(map){
  if(button("plan").getAttribute("aria-pressed")!=="true"||
     button("studioMap").getAttribute("aria-pressed")!==String(map)||
     document.querySelector("#hud").classList.contains("overhead")!==map)
    throw Error("Expected Plan in "+(map?"2D":"3D"));
}
async function switchChapter(id,map){
  const old=button("plan");
  const control=document.getElementById(id);
  if(control.disabled)throw Error(id+" unavailable");
  control.click();
  while(old.isConnected||!button("plan")){
    const failed=document.querySelector("#status.failed");
    if(failed)throw Error(failed.textContent);
    await new Promise(r=>setTimeout(r,50));
  }
  await new Promise(requestAnimationFrame);
  checkPlan(map);
}
async function transitions(){
  button("plan").click();
  button("studioMap").click();
  checkPlan(true);
  await switchChapter("next",true);
  button("studioMap").click();
  checkPlan(false);
  await switchChapter("prev",false);
  button("review").click();
  if(button("review").getAttribute("aria-pressed")!=="true")throw Error("Review unavailable");
  await done({complete:true});
}
const poll=setInterval(()=>{
  if(document.querySelector("main .launch .reel")&&sessionStorage.getItem("editorUrl")){
    clearInterval(poll);
    const url=sessionStorage.getItem("editorUrl");
    sessionStorage.removeItem("editorUrl");
    done({home:true}).then(()=>location.replace(url));
    return;
  }
  const failed=document.querySelector("#status.failed");
  if(failed){clearInterval(poll);done({error:failed.textContent});}
  if(document.querySelector("#hud .miniMap")&&!document.body.classList.contains("starting")){
    clearInterval(poll);
    const run=sessionStorage.getItem("runUrl");
    if(!run)transitions().catch(e=>done({error:e.message}));
    else if(sessionStorage.getItem("reloaded")){
      sessionStorage.removeItem("runUrl");
      done({reloaded:true}).then(()=>location.replace(run));
    }else{
      sessionStorage.setItem("reloaded","1");
      done({first:true}).then(()=>location.reload());
    }
  }
},250);`;
const profile=mkdtempSync(join(tmpdir(),"pf-host-"));
let child;
function finish(code){
  child?.kill();server.close();server.closeAllConnections();
  setTimeout(()=>{rmSync(profile,{recursive:true,force:true,maxRetries:4});process.exit(code);},600);
}
const server=createServer(async(req,res)=>{
  if(req.headers.host!=="127.0.0.1:"+port)return res.writeHead(403).end();
  const path=req.url.split("?")[0];
  if(path===session&&req.method==="POST"){
    let data="";for await(const s of req)data+=s;
    const message=JSON.parse(data);
    console.log(message,{calls,assetMB:Math.round(total/1e6),unexpected});
    res.end("ok");
    if(message.error||message.complete)finish(message.error||unexpected?1:0);
    return;
  }
  if(req.method!=="GET"){unexpected++;return res.writeHead(405).end();}
  if(path===session)return res.writeHead(200,{"Content-Type":"text/html"}).end('<script src="'+session+'/test.js"></script>');
  if(path===session+"/test.js"||path===session+"/watch.js")return res.writeHead(200,{"Content-Type":"text/javascript"}).end(path.endsWith("test.js")?test:watch);
  if(path===session+"/fixture")return createReadStream("private/showcases/3337.json.gz").pipe(res.writeHead(200,{"Content-Encoding":"gzip"}));
  if(!/^\/[A-Za-z0-9._/-]*$/.test(path)||path.includes(".."))return res.writeHead(404).end();
  const asset=path.startsWith("/forever/");
  const file=join(root,"site",path==="/"?"index.html":path);
  if(!statSync(file,{throwIfNoEntry:false})?.isFile()){
    if(path!=="/favicon.ico"){unexpected++;console.log("Missing",path.slice(0,65));}
    return res.writeHead(404).end();
  }
  if(asset){calls++;total+=statSync(file).size;}
  const type={".js":"text/javascript",".json":"application/json",".html":"text/html",".css":"text/css",".svg":"image/svg+xml",".woff2":"font/woff2",".webp":"image/webp"}[extname(file)]||"application/octet-stream";
  res.writeHead(200,{...headers,"Content-Type":type,"Cache-Control":asset?"max-age=31536000, immutable":"no-cache"});
  if(path==="/")return res.end(readFileSync(file,"utf8").replace("</body>",'<script src="'+session+'/watch.js"></script></body>'));
  createReadStream(file).pipe(res);
});
server.listen(port,"127.0.0.1",()=>{
  const chrome=process.env.CHROME??(process.platform==="win32"?"C:/Program Files/Google/Chrome/Application/chrome.exe":"google-chrome");
  child=spawn(chrome,["--headless=new","--no-first-run","--enable-gpu","--user-data-dir="+profile,"http://127.0.0.1:"+port+session],{windowsHide:true,stdio:"ignore"});
  setTimeout(()=>{console.error("Static check timed out",{calls,unexpected});finish(1);},240000).unref();
});
