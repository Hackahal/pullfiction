import {test} from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {build} from "esbuild";

const origins=["http://127.0.0.1:18161","http://127.0.0.1:18163"];
const redirectUri="http://127.0.0.1:8096/";
const clientId="public-id";
const bundle=(await build({entryPoints:["tools/ranking-window.mjs"],bundle:true,format:"iife",
  platform:"browser",write:false,define:{"import.meta.env":"undefined",RANKING_CONFIG:JSON.stringify({origins,redirectUri,clientId,kills:[]})}})).outputFiles[0].text;

// Exercise the actual popup code across a fresh document for each navigation.
// No real browser session or WCL account is involved.
function popup(){
  const storage=new Map<string,string>();
  const messages:{payload:{kind:string;ready?:boolean;callback?:string;error?:string};target:string}[]=[];
  const opener={postMessage:(payload:typeof messages[number]["payload"],target:string)=>messages.push({payload,target})};
  let destination="";
  function open(search:string){
    let receive=(event:unknown)=>{};
    runInNewContext(bundle,{
      URL,URLSearchParams,fetch,TextEncoder,TextDecoder,crypto,
      sessionStorage:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v),removeItem:(k:string)=>storage.delete(k)},
      location:{href:redirectUri+search,replace:(url:string)=>{destination=url}},
      document:{querySelector:()=>({})},history:{replaceState(){}},
      window:{opener,addEventListener:(type:string,handler:typeof receive)=>{if(type==="message")receive=handler},removeEventListener(){}}
    });
    return (origin:string,source:object=opener)=>{
      const url=new URL("https://www.warcraftlogs.com/oauth/authorize");
      url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,state:"pf-rank-test",code_challenge_method:"S256"}).toString();
      receive({origin,source,data:{kind:"pf-library-login",url:url.href}});
      return destination;
    };
  }
  return {open,messages};
}

for(const origin of origins)test("library callback stays with "+origin,()=>{
  const {open,messages}=popup();
  const start=open("?forever-rankings&library&from="+encodeURIComponent(origin));
  assert.equal(messages[0].target,origin);
  assert.equal(messages[0].payload.ready,true);
  const other=origins.find(o=>o!==origin)!;
  assert.equal(start(other),"");
  assert.equal(start(origin,{}),"");
  assert.match(start(origin),/^https:\/\/www\.warcraftlogs\.com\/oauth\/authorize/);
  const callback="?code=test-code&state=pf-rank-test&from="+encodeURIComponent(other);
  open(callback);
  assert.equal(messages[1].target,origin);
  assert.equal(messages[1].payload.callback,redirectUri+callback);
  open(callback);
  assert.equal(messages.length,2);
});

test("unknown ports cannot initiate a login and bad state never forwards a code",()=>{
  const {open,messages}=popup();
  open("?forever-rankings&library&from=http://127.0.0.1:18164")(origins[0]);
  assert.equal(messages.length,0);
  open("?forever-rankings&library")(origins[0]);
  open("?code=test-code&state=pf-rank-wrong");
  assert.ok(messages[1].payload.error);
  assert.equal(messages[1].payload.callback,undefined);
});
