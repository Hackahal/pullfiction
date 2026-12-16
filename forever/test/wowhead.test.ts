import test from "node:test";
import assert from "node:assert/strict";
import {lookup,parseReference,referenceCache} from "../src/wowhead.ts";

test("only positive numeric game IDs are eligible for reference lookups",()=>{
  assert.deepEqual(lookup("42"),{kind:"item",id:42});
  assert.deepEqual(lookup(undefined,"42"),{kind:"spell",id:42});
  for(const id of ["", "0","-1","12?name=x","../123","343.5","123456789012","player"])assert.equal(lookup(id),undefined);
});

test("tooltip text retains spell and buff variants without a synthetic time remaining",()=>{
  const data={name:"Test",tooltip:'<b>Test</b><table><tr><td>12 Mana</td><th>15 yd range</th></tr></table>Instant<div>Restore 5.</div>',
    buff:"<b>Test</b><br>Restores 5.<br><span>10 seconds remaining</span>"};
  const r=parseReference(data,"spell")!;
  assert.deepEqual(r.lines.map(l=>l.text),["12 Mana · 15 yd range","Instant","Restore 5."]);
  assert.deepEqual(r.aura.map(l=>l.text),["Restores 5."]);
});

test("items keep effects and set thresholds without claiming a default equipped count",()=>{
  const r=parseReference({name:"Helm",tooltip:'<b>Helm</b><br>+10 Intellect<br>Equip: A &amp; B<br><span>Test (0/8)</span>'+
    '<div class="q0 indent"><a>Hat</a></div><span>(2) Set : Test bonus</span><div class="whtt-sellprice">Sell Price: 4</div>'},"item");
  assert.deepEqual(r?.lines,[{tone:"stat",text:"+10 Intellect"},{tone:"effect",text:"Equip: A & B"},
    {tone:"set",text:"Test"},{tone:"bonus",text:"(2) Test bonus"}]);
});

test("reference parsing ignores scripts, image sources, style rules and invalid responses",()=>{
  assert.equal(parseReference({name:"Test",tooltip:"<script>alert(1)</script><style>p{}</style><img src=x>"},"item"),undefined);
  assert.equal(parseReference({name:"Test",tooltip:123},"spell"),undefined);
  assert.equal(parseReference({error:"Not found"},"spell"),undefined);
});

test("hover requests share in-flight data, isolate items and spells and omit credentials and referrers",async()=>{
  const calls:string[]=[];
  const cache=referenceCache(async(url,init)=>{
    calls.push(String(url));
    assert.equal(init?.credentials,"omit");assert.equal(init?.referrerPolicy,"no-referrer");
    return Response.json({name:"Test",tooltip:"<b>Test</b><br>+5"});
  });
  const a=lookup("12")!,b=lookup(undefined,"12")!;
  const first=cache.get(a);
  assert.equal(first,cache.get(a));
  assert.equal((await first)?.name,"Test");
  assert.equal(cache.get(a),first);
  await cache.get(b);
  assert.deepEqual(calls,["https://nether.wowhead.com/tooltip/item/12?dataEnv=16&locale=0",
    "https://nether.wowhead.com/tooltip/spell/12?dataEnv=16&locale=0"]);
});

test("failed lookups leave local content intact and retry after a short cooldown",async()=>{
  for(const failure of [()=>Promise.reject(Error("offline")),()=>Promise.resolve(new Response("",{status:404})),
      ()=>Promise.resolve(new Response("not JSON"))]){
    let now=0,calls=0;
    const cache=referenceCache(async()=>++calls===1?failure():Response.json({name:"Test",tooltip:"<br>Available"}),()=>now);
    const q=lookup("8")!;
    assert.equal(await cache.get(q),undefined);
    assert.equal(await cache.get(q),undefined);
    assert.equal(calls,1);
    now=61000;
    assert.equal(cache.has(q),false);
    assert.equal((await cache.get(q))?.name,"Test");
  }
});
