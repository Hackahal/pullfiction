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
const target=process.argv[4];
const limited=target&&process.argv[5]==="--network";
let free=0;
let importing=!!target&&!/^\d+$/.test(target);
const test=target?startupTest(target):`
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
const watch=target?startupWatch():`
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
async function checkTour(){
  // The reel and its poster exist even when the render worker fails.
  // Check that each worker has presented a non-blank frame.
  const chapters=document.querySelectorAll(".reelChapters button");
  const sample=new OffscreenCanvas(16,9).getContext("2d",{willReadFrequently:true});
  sample.globalCompositeOperation="copy";
  function hasFrame(boss){
    const canvas=document.querySelector('.cinema.live canvas.front[data-boss="'+boss+'"]');
    if(!canvas||!canvas.width||!canvas.height)return false;
    sample.drawImage(canvas,0,0,16,9);
    const pixels=new Uint32Array(sample.getImageData(0,0,16,9).data.buffer);
    return pixels.some(pixel=>pixel!==pixels[0]);
  }
  for(const [chapter,boss] of [[0,3337],[3,251084],[5,3349]]){
    if(chapter)chapters[chapter].click();
    const deadline=performance.now()+30000;
    while(!hasFrame(boss)){
      if(performance.now()>deadline)throw Error("No live homepage frame for "+boss);
      await new Promise(r=>setTimeout(r,100));
    }
  }
}
const poll=setInterval(()=>{
  if(document.querySelector("main .launch .reel")&&sessionStorage.getItem("editorUrl")){
    clearInterval(poll);
    const url=sessionStorage.getItem("editorUrl");
    sessionStorage.removeItem("editorUrl");
    checkTour().then(()=>done({home:true})).then(()=>location.replace(url)).catch(e=>done({error:e.message}));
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
    if(target&&message.imported){importing=false;calls=total=0;}
    if(target&&message.first)calls=total=0;
    res.end("ok");
    if(message.error||message.complete)finish(message.error||unexpected?1:0);
    return;
  }
  if(req.method!=="GET"){unexpected++;return res.writeHead(405).end();}
  if(path===session)return res.writeHead(200,{"Content-Type":"text/html"}).end('<script src="'+session+'/test.js"></script>');
  if(path===session+"/test.js"||path===session+"/watch.js")return res.writeHead(200,{"Content-Type":"text/javascript"}).end(path.endsWith("test.js")?test:watch);
  if(path===session+"/fixture"&&(!target||importing)){
    const fixture=target||"private/showcases/3337.json.gz";
    return createReadStream(fixture).pipe(res.writeHead(200,fixture.endsWith(".gz")?{"Content-Encoding":"gzip"}:{}));
  }
  if(!/^\/[A-Za-z0-9._/-]*$/.test(path)||path.includes(".."))return res.writeHead(404).end();
  const asset=path.startsWith("/forever/");
  const file=join(root,"site",path==="/"?"index.html":path);
  if(!statSync(file,{throwIfNoEntry:false})?.isFile()){
    unexpected++;console.log("Missing",path.slice(0,65));
    return res.writeHead(404).end();
  }
  if(asset){calls++;total+=statSync(file).size;}
  const type={".js":"text/javascript",".json":"application/json",".html":"text/html",".css":"text/css",".svg":"image/svg+xml",".ico":"image/x-icon",".woff2":"font/woff2",".webp":"image/webp"}[extname(file)]||"application/octet-stream";
  res.writeHead(200,{...headers,"Content-Type":type,"Cache-Control":importing?"no-store":asset?"max-age=31536000, immutable":"no-cache"});
  if(path==="/")return res.end(readFileSync(file,"utf8").replace("</body>",'<script src="'+session+'/watch.js"></script></body>'));
  if(limited&&asset&&!importing){
    // Shared 100 Mbit/s budget and 50 ms request latency
    await new Promise(r=>setTimeout(r,50));
    for await(const buf of createReadStream(file,{highWaterMark:131072})){
      free=Math.max(free,performance.now())+buf.length/12500;
      await new Promise(r=>setTimeout(r,Math.max(0,free-performance.now())));
      if(res.destroyed)return;
      res.write(buf);
    }
    res.end();
  }else createReadStream(file).pipe(res);
});
server.listen(port,"127.0.0.1",()=>{
  const chrome=process.env.CHROME??(process.platform==="win32"?"C:/Program Files/Google/Chrome/Application/chrome.exe":"google-chrome");
  child=spawn(chrome,["--headless=new","--no-first-run","--enable-gpu",...(target?["--window-size=1600,900"]:[]),"--user-data-dir="+profile,"http://127.0.0.1:"+port+session],{windowsHide:true,stdio:"ignore"});
  setTimeout(()=>{console.error("Static check timed out",{calls,unexpected});finish(1);},target?360000:240000).unref();
});

// Optional fourth argument: showcase encounter ID or local raid JSON[.gz].
// Import outside the clock with no HTTP caching, then retire its worker so
// neither its inflated chunks nor its manifest can warm the first navigation.
function startupTest(target){
  if(/^\d+$/.test(target)){
    const id=Number(target);
    return `location.replace("/?run=${showcaseRun(id)}&fight=${selectedKills.get(id).fight}");`;
  }
  return `
  (async()=>{
    const reg=await navigator.serviceWorker.register("/replay-cache.js");
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.oncontrollerchange=r);
    const body=new Uint8Array(await (await fetch("${session}/fixture")).arrayBuffer());
    const worker=new Worker("/prepare.js");
    const url=await new Promise((ok,fail)=>{
      worker.onmessage=({data})=>data.error?fail(Error(data.error)):ok(data.url);
      worker.onerror=()=>fail(Error("Import failed"));
      worker.postMessage({kind:"forever-run",body},[body.buffer]);
    });
    worker.terminate();
    await reg.unregister();
    await fetch("${session}",{method:"POST",body:JSON.stringify({imported:true})});
    location.replace(url);
  })().catch(e=>fetch("${session}",{method:"POST",body:JSON.stringify({error:e.message})}));`;
}
function startupWatch(){
  return `
  const send=data=>fetch("${session}",{method:"POST",body:JSON.stringify(data)});
  window.addEventListener("error",e=>send({error:e.message}));
  window.addEventListener("unhandledrejection",e=>send({error:String(e.reason)}));
  const now=()=>Math.round(performance.now()),phases={};
  let longTasks=0,eye,frames=0;
  window.Worker=class extends Worker{
    postMessage(data,...rest){
      if(["terrain","world","open"].includes(data?.op))phases[data.op+" sent"]??=now();
      super.postMessage(data,...rest);
    }
    constructor(url,options){
      super(url,options);
      if(String(url).includes("?render"))this.addEventListener("message",({data})=>{
        if(data.op==="map")phases["cover received"]??=now();
        if(data.op==="frame"){
          frames++;
          if(data.pose)eye=data.pose.eye.join();
        }
      });
    }
  };
  new PerformanceObserver(list=>{
    for(const entry of list.getEntries())longTasks+=Math.round(entry.duration);
  }).observe({type:"longtask",buffered:true});
  const observer=new MutationObserver(()=>{
    const text=document.querySelector("#arrivalText")?.textContent||"";
    if(text)phases[text.split(" · ")[0]]??=now();
    const failed=document.querySelector("#status.failed");
    if(failed)send({error:failed.textContent});
    const play=document.querySelector("#play");
    if(!play||play.disabled||document.body.classList.contains("starting")||!document.querySelector("#hud .miniMap"))return;
    observer.disconnect();
    const frame=()=>new Promise(requestAnimationFrame);
    (async()=>{
      await frame();await frame();
      const interactive=now(),seek=document.querySelector("#hud .playhead"),start=seek.style.cssText;
      const canvas=document.querySelector("canvas[data-gpu]"),before=eye,count=frames;
      canvas.dispatchEvent(new WheelEvent("wheel",{deltaY:80,bubbles:true}));
      while((!eye||eye===before||frames===count)&&now()-interactive<3000)await frame();
      if(!eye||eye===before||frames===count)throw Error("Camera stalled");
      const camera=now()-interactive;
      if(play.textContent==="Play")play.click();
      while(seek.style.cssText===start&&now()-interactive<5000)await frame();
      if(seek.style.cssText===start)throw Error("Playback stalled");
      const playback=now()-interactive-camera;
      const warm=!!sessionStorage.getItem("reloaded");
      await send({phases,interactive,playback,camera,gpu:canvas.dataset.gpu,longTasks,...(warm?{complete:true}:{first:true})});
      if(!warm){sessionStorage.setItem("reloaded","1");location.reload();}
    })().catch(e=>send({error:e.message}));
  });
  observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["class","disabled"]});`;
}
