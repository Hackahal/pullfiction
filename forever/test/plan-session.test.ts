import test from "node:test";
import assert from "node:assert/strict";
import {planSession,sessionFor} from "../src/plan-session.ts";
import {hyjalMap,lessons} from "../src/hyjal-guide.ts";
import {planKey} from "../src/plan-timing.ts";

const key=(encounterID:number)=>planKey(hyjalMap,{encounterID})!;
const live=new URLSearchParams("fight=72&reviewFight=72&guide=3349&live=1&ms=0");

test("Watch live follows every Hyjal boss in either direction and ignores trash",()=>{
  const session=planSession(live);
  for(const [id] of [...lessons,...lessons.toReversed()]){
    assert.equal(session.get(key(id),true),"guide");
    session.set(key(id),"guide");
    assert.equal(session.get("trash",false),"off");
    assert.equal(session.get(key(id),false),"off");
  }
});

test("personal plans and hidden bosses are local exceptions, stopping applies across remounts",()=>{
  const raid={initial:72,chapters:[]};
  const {session,initial}=sessionFor(raid,live);
  assert.ok(initial);
  session.set(key(3349),"off");
  session.set(key(3348),"mine");
  session.set(key(3347),"guide");
  assert.equal(session.get(key(3349),true),"off");
  assert.equal(session.get(key(3348),true),"mine");
  assert.equal(session.get(key(3341),true),"guide");
  session.guides(false);
  const next=sessionFor(raid,live);
  assert.equal(next.initial,false);
  assert.equal(next.session.get(key(3347),true),"off");
  assert.equal(next.session.get(key(3348),true),"mine");
  assert.equal(next.session.get(key(3349),true),"off");
  session.guides(true);
  for(const [id] of lessons)assert.equal(session.get(key(id),true),"guide");
  assert.equal(sessionFor({...raid},new URLSearchParams()).session.all,false);
});

test("walkthroughs and single-boss plans stay local until the user chooses the entire raid",()=>{
  const session=planSession(new URLSearchParams("workspace=plan&guide=3349&step=5"));
  session.set(key(3349),"guide");
  assert.equal(session.get(key(3348),true),"off");
  session.guides(true);
  assert.equal(session.get(key(3348),true),"guide");
  session.guides(false);
  assert.equal(session.get(key(3349),true),"off");
});
