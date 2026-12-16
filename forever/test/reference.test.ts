import test from "node:test";
import assert from "node:assert/strict";
import { effectReferences,evaluate,pixelChanges,type Reference } from "../src/reference.ts";

const p:Reference={fight:72,id:335,stamp:15801,at:145900,template:256409,failures:[]};
const present={pixels:500,unstable:0,targets:1,entries:[256409]};
test("aura probes keep their own kit, target and recording clock even without scheduled visuals",()=>{
  const effects=effectReferences([p]);
  assert.equal(effects.length,3);
  assert.deepEqual(effects.map(e=>[e.id,e.effect?.kit]),[[335,280023],[335,280023],[13,277751]]);
  for (const e of effects) {
    assert.equal(e.stamp,Math.round(p.stamp+(e.at-p.at)/1000));
    assert.ok(evaluate(e,{...present,targets:0}).failures.includes("subject missing"));
  }
  assert.ok(evaluate(effects[2],present).failures.includes("no measurable opacity change"));
  assert.deepEqual(evaluate(effects[2],{...present,opacityPixels:12}).failures,[]);
});
test("reference verdict rejects an absent actor, wrong form, empty frame and unstable measurement",()=>{
  assert.deepEqual(evaluate(p,present).failures,[]);
  for (const [change,why] of [[{entries:[256411]},"wrong displayed form"],
      [{targets:0},"subject missing"],[{pixels:0},"no measurable pixel contribution"],
      [{unstable:1},"unstable control frame"]] as const)
    assert.ok(evaluate(p,{...present,...change,entries:[...("entries" in change?change.entries:present.entries)]}).failures.includes(why));
  assert.deepEqual(evaluate({...p,cast:"Test",failures:["HP"]},present).failures,["HP","cast absent from playback cues"]);
});

test("a mushroom is visible after the burst, and gone after its summon lifetime",()=>{
  const absent={targets:0,entries:[],pixels:0,unstable:0};
  const after:Reference={fight:5,id:78,stamp:791,at:41578,mechanic:"Mushrooms after burst",failures:[]};
  const expiry:Reference={...after,stamp:793,at:43578,mechanic:"Mushroom expiry"};
  assert.ok(evaluate(after,absent).failures.includes("subject missing"));
  assert.deepEqual(evaluate(expiry,absent).failures,[]);
  assert.deepEqual(evaluate(expiry,present).failures,["mushrooms outlived summon duration"]);
});

test("framebuffer comparison ignores alpha-only changes and tiny colour noise",()=>{
  const a=Uint8Array.of(0,0,0,0,10,20,30,40);
  assert.equal(pixelChanges(a,a),0);
  assert.equal(pixelChanges(a,Uint8Array.of(0,3,0,255,10,20,34,40)),1);
  const b=Uint8Array.of(10,0,0,0,10,20,34,40);
  assert.equal(pixelChanges(a,b,Uint8Array.of(11,0,0,0,10,20,31,40)),0);
  assert.equal(pixelChanges(a,b,a),2);
  assert.throws(()=>pixelChanges(a,new Uint8Array(4)));
});
