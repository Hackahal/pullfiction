import {test} from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/wcl.mjs";
import {WclSession, WclSignInRequired} from "../src/wcl/wcl-auth.ts";
import {browserQuery} from "../src/wcl/wcl-browser.ts";

const origin = "https://forever.pullfiction.com";
const config = {
  hosted:true, clientId:"01a17ff5-894b-721c-b29c-c1fdf84145e0", redirectUri:"https://pullfiction.com/",
};
const env = {WCL_SESSION_KEY:btoa("x".repeat(32))};
const token = (access, refresh) => Response.json({
  token_type:"Bearer", access_token:access, refresh_token:refresh, expires_in:3600,
});

function browser(t) {
  let cookie = "", now = Date.now();
  t.mock.method(Date,"now",()=>now);
  const responses = [token("first-access","first-refresh")];
  const grants = [], calls = [], headers = [];
  t.mock.method(globalThis,"fetch",async (url, init)=>{
    grants.push({url,params:init.body,redirect:init.redirect});
    return responses.shift();
  });
  const request = async (path, init)=>{
    const req = new Request(origin+path,init);
    req.headers.set("Origin",origin);
    if(cookie) req.headers.set("Cookie","other=abc; "+cookie);
    calls.push(path);
    assert.equal(init.credentials,"same-origin");
    const result = await worker.fetch(req,env);
    assert.equal(result.headers.get("Cache-Control"),"private, no-store");
    const set = result.headers.get("Set-Cookie");
    if(set){
      headers.push(set);
      cookie = set.includes("Max-Age=0") ? "" : set.split(";")[0];
    }
    assert.doesNotMatch(await result.clone().text(),/refresh|secret error/);
    return result;
  };
  function tab(){
    const map = new Map();
    return new WclSession(config,{
      getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key),
    }, request, Date.now);
  }
  async function login(){
    const auth = tab();
    const url = await auth.begin();
    const callback = new URL(config.redirectUri);
    callback.searchParams.set("state",url.searchParams.get("state"));
    callback.searchParams.set("code","one-time-code");
    await auth.finish(callback);
    return auth;
  }
  return {login,tab,grants,responses,calls,headers,request,advance:seconds=>now+=seconds*1000,
    tamper:()=>cookie=cookie.slice(0,-10)+"AAAAAAAAAA"};
}

test("actual PKCE exchange and fresh page restore keep renewal grant out of JS",async t=>{
  const b=browser(t);
  const first=await b.login();
  assert.equal(await first.accessToken(),"first-access");
  assert.match(b.headers[0],/^__Host-pf-wcl=[^;]+; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000$/);
  assert.doesNotMatch(b.headers[0],/first-access|first-refresh/);
  const grant=b.grants[0];
  assert.equal(grant.url,"https://www.warcraftlogs.com/oauth/token");
  assert.equal(grant.redirect,"manual");
  assert.equal(grant.params.get("code"),"one-time-code");
  assert.equal(grant.params.get("redirect_uri"),config.redirectUri);
  assert.match(grant.params.get("code_verifier"),/^[\w-]{43,128}$/);
  first.disconnect(); // releasing an in-memory instance leaves the saved session alone
  const next=b.tab();
  assert.equal(await next.restore(),true);
  assert.equal(await next.accessToken(),"first-access");
  assert.equal(b.grants.length,1);
  assert.equal(b.calls.length,2);
  b.advance(3590);
  b.responses.push(token("second-access","second-refresh"));
  assert.deepEqual(await Promise.all([next.accessToken(),next.accessToken()]),["second-access","second-access"]);
  assert.equal(b.grants.length,2);
  assert.equal(b.grants[1].params.get("refresh_token"),"first-refresh");
  b.advance(3600);
  b.responses.push(token("third-access"));
  assert.equal(await b.tab().restore(),true);
  assert.equal(b.grants[2].params.get("refresh_token"),"second-refresh");
  assert.match(b.headers.at(-1),/Max-Age=2584810$/);
});

test("the Worker never follows a redirect with a WCL grant",async t=>{
  const b=browser(t);
  b.responses[0]=Response.redirect("https://example.test/other",307);
  await assert.rejects(b.login(),/sign-in service/);
  assert.equal(b.grants[0].redirect,"manual");
  assert.equal(b.headers.length,0);
});

test("logout deletes the cookie, tamper and absolute expiry fail closed",async t=>{
  const b=browser(t);
  await b.login();
  await b.request("/api/wcl/session",{method:"POST",credentials:"same-origin",
    headers:{"X-Pull-Fiction":"session"},body:new URLSearchParams({grant_type:"logout"})});
  assert.match(b.headers.at(-1),/Max-Age=0$/);
  assert.equal(await b.tab().restore(),false);
  b.responses.push(token("short-access"),token("new-access","new-refresh"));
  await b.login();
  assert.match(b.headers.at(-1),/Max-Age=3600$/);
  b.tamper();
  assert.equal(await b.tab().restore(),false);
  await b.login();
  b.advance(30*86400);
  assert.equal(await b.tab().restore(),false);
  assert.equal(b.grants.length,3);
});

test("temporary provider failures preserve the session, invalid grants expire it",async t=>{
  const b=browser(t);
  await b.login();
  b.advance(3600);
  b.responses.push(Response.json({error:"secret error"},{status:503}),
    Response.json({error:"invalid_grant"},{status:400}));
  await assert.rejects(b.tab().restore(),/sign-in service/);
  assert.equal(b.headers.length,1);
  assert.equal(await b.tab().restore(),false);
  assert.equal(b.grants.length,3);
  assert.match(b.headers.at(-1),/Max-Age=0$/);
});

test("expired access retries a WCL query once and never switches accounts during import",async t=>{
  const b=browser(t);
  const auth=await b.login();
  b.responses.push(token("replacement","replacement-refresh"),token("another-user"));
  const sent=[];
  const query=browserQuery(auth,async (url,init)=>{
    sent.push(init.headers.Authorization);
    return sent.length===1 ? new Response(null,{status:401}) : Response.json({data:{ok:true}});
  });
  assert.deepEqual(await query("query{}",{},"forever"),{ok:true});
  assert.deepEqual(sent,["Bearer first-access","Bearer replacement"]);
  await b.login();
  b.advance(3590);
  await assert.rejects(auth.accessToken(),WclSignInRequired);
  assert.equal(b.grants.length,3);
});

test("oversized access tokens persist only the grant and renew on resume",async t=>{
  const b=browser(t);
  b.responses.splice(0,1,token("a".repeat(4000),"first-refresh"),token("new-access"));
  await b.login();
  assert.ok(b.headers[0].length<4096);
  const next=b.tab();
  assert.ok(await next.restore());
  assert.equal(await next.accessToken(),"new-access");
});

test("the session endpoint refuses cross-origin, simple, and arbitrary grants",async t=>{
  const b=browser(t);
  const headers={Origin:origin,"X-Pull-Fiction":"session"};
  const post=async (extra,grant_type="logout")=>worker.fetch(new Request(origin+"/api/wcl/session",{
    method:"POST",headers:{...headers,...extra},body:new URLSearchParams({grant_type}),
  }),env);
  for (const extra of [{Origin:"https://pullfiction.com"},{Origin:"null"},{"X-Pull-Fiction":""}]){
    const res=await post(extra);
    assert.equal(res.status,403);
    assert.equal(res.headers.has("Set-Cookie"),false);
    assert.equal(res.headers.has("Access-Control-Allow-Origin"),false);
  }
  assert.equal((await post({},"refresh_token")).status,400);
  assert.equal((await post({},"authorization_code")).status,400);
  assert.equal(b.grants.length,0);
});

test("the session handler rejects GET and URLs with query parameters",async ()=>{
  const url=origin+"/api/wcl/session";
  assert.equal((await worker.fetch(new Request(url),env)).status,403);
  const response=await worker.fetch(new Request(url+"?invalid",{method:"POST"}),env);
  assert.equal(response.status,404);
  assert.equal(response.headers.has("Set-Cookie"),false);
});
