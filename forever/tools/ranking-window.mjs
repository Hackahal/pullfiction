import {WclSession,hasSavedSession} from "../src/wcl/wcl-auth.ts";
import {normalizeCallback,registeredCallback} from "../src/wcl/production-callback.ts";
import {WclParseData} from "../src/wcl/wcl-parse-data.ts";
import {browserQuery} from "../src/wcl/wcl-browser.ts";

const {origins,clientId,redirectUri=registeredCallback(location.origin),sources}=RANKING_CONFIG;
let {code,kills,recording}=RANKING_CONFIG;
const auth=new WclSession({clientId,redirectUri},sessionStorage);
const data=new WclParseData(browserQuery(auth));
const key="pullfiction.forever.rankingRequest";
const libraryState="pullfiction.forever.libraryState";
const message=document.querySelector("p"),go=document.querySelector("button");
const callback=normalizeCallback(new URL(location.href));
const returning=callback.searchParams.has("code")||callback.searchParams.has("error");
const openerKey="pullfiction.forever.opener";
// A redirect must return only to the same configured preview that began it.
// Old single-port launch links use the first configured preview.
const origin=returning?sessionStorage.getItem(openerKey):callback.searchParams.get("from")??origins[0];
if(returning)sessionStorage.removeItem(openerKey);
history.replaceState(null,"","/?forever-rankings");
function send(payload){
  window.opener?.postMessage({kind:"pf-rank",...payload},origin);
}
function fail(error){
  message.textContent=error instanceof Error?error.message:"Warcraft Logs request failed.";
  go.hidden=true;
  send({error:message.textContent});
}
async function check(request){
  if(sources){
    if(!/^[a-f0-9]{32}$/.test(request?.run))throw Error("Open a saved replay first.");
    const r=await fetch("/run/"+request.run+"/raid.json");
    if(!r.ok)throw Error("Reopen the report to refresh its rankings.");
    const raid=await r.json();
    recording=raid.recording;
    code=raid.reportCode??sources[recording];
    if(!/^[a-zA-Z0-9]{16}$/.test(code))throw Error("Missing Warcraft Logs report.");
    kills=raid.chapters.filter(c=>c.kind==="Kill").map(c=>({...c,name:c.title}));
  }
  const kill=kills.find(k=>k.id===request?.fight&&k.encounterID===request.encounterID);
  const o=request?.options;
  if(!kill||request.recording!==recording||!["Rankings","Parses"].includes(o?.compare)||
    !["Historical","Today"].includes(o.timeframe)||!["itemLevel","overall"].includes(o.bracket))
    throw Error("Open a matching kill in the configured Forever recording.");
  if(request.player&&[request.player.name,request.player.className].some(s=>typeof s!=="string"||s.length>150))
    throw Error("Invalid player.");
  return kill;
}
async function load(request){
  go.hidden=true;
  const kill=await check(request);
  message.textContent="Loading "+kill.name+" from Warcraft Logs…";
  const result=await data.load(code,kill,"forever",request.options,undefined,request.player);
  const packet={version:1,recording,fight:kill.id,options:request.options,data:result};
  const link=document.createElement("a");
  link.textContent="Save a private copy";
  link.href=URL.createObjectURL(new Blob([JSON.stringify(packet)],{type:"application/json"}));
  link.download="pull-fiction-rankings-"+kill.id+".json";
  document.body.append(link);
  message.textContent=kill.name+" · "+result.references.length+" results. If the editor didn't receive them, open a saved copy in Rankings. The file includes player names.";
  send({packet});
}
if(!origins.includes(origin)){
  message.textContent=returning?"Sign-in expired. Start again from Pull Fiction.":"This preview port is not configured for Warcraft Logs. Rebuild the sign-in window with this port.";
}else if(!window.opener&&(!returning||sessionStorage.getItem(libraryState))){
  message.textContent="The sign-in window lost its connection to Pull Fiction. Open the app in a browser that allows popups.";
}else if(!returning&&callback.searchParams.has("library")){
  // Only the configured library origin may start this login. Keep the
  // verifier in the opener and remember just the matching state here.
  message.textContent="Opening Warcraft Logs…";
  const receive=event=>{
    if(!window.opener||event.source!==window.opener||event.origin!==origin||
      event.data?.kind!=="pf-library-login")return;
    const url=new URL(event.data.url),params=url.searchParams;
    if(url.origin!=="https://www.warcraftlogs.com"||url.pathname!=="/oauth/authorize"||
      params.get("client_id")!==clientId||params.get("redirect_uri")!==redirectUri||
      !params.get("state")?.startsWith("pf-rank-")||params.get("code_challenge_method")!=="S256")return;
    window.removeEventListener("message",receive);
    sessionStorage.setItem(openerKey,origin);
    sessionStorage.setItem(libraryState,params.get("state"));
    location.replace(url.href);
  };
  window.addEventListener("message",receive);
  window.opener?.postMessage({kind:"pf-library",ready:true},origin);
}else if(returning&&sessionStorage.getItem(libraryState)){
  const expected=sessionStorage.getItem(libraryState);
  sessionStorage.removeItem(libraryState);
  if(callback.searchParams.get("state")!==expected){
    message.textContent="Sign-in verification failed. Start again from Pull Fiction.";
    window.opener.postMessage({kind:"pf-library",error:message.textContent},origin);
  }else{
    message.textContent="Finishing sign-in in Pull Fiction…";
    window.opener.postMessage({kind:"pf-library",callback:callback.href},origin);
  }
}else if(returning){
  const pending=sessionStorage.getItem(key);sessionStorage.removeItem(key);
  auth.finish(callback).then(()=>load(JSON.parse(pending))).catch(fail).finally(()=>auth.disconnect());
}else{
  const receive=async event=>{
    if(event.source!==window.opener||event.origin!==origin||event.data?.kind!=="pf-rank-query")return;
    window.removeEventListener("message",receive);
    try{
      const request=event.data.request,kill=await check(request);
      if(hasSavedSession()&&await auth.restore()){
        try{await load(request);}finally{auth.disconnect();}
        return;
      }
      message.textContent=kill.name+" · "+(request.player?.name||"Raid")+" · "+request.options.compare+" · "+request.options.timeframe+
        ". Sign in to read this pull’s rankings. Only the results are sent back to Pull Fiction.";
      go.hidden=false;go.onclick=async()=>{
        go.disabled=true;
        try{
          sessionStorage.setItem(openerKey,origin);
          sessionStorage.setItem(key,JSON.stringify(request));
          location.replace(await auth.begin("/","forever-rankings"));
        }catch(error){fail(error);}
      };
    }catch(error){fail(error);}
  };
  window.addEventListener("message",receive);
  send({ready:true});
}
