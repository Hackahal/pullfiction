import test from "node:test";
import assert from "node:assert/strict";
import {actorGround} from "../src/stage.ts";

test("only Nythus at the summit socket uses the raid platform above the lower collision surface",()=>{
  const floor={area:"66798487:0",level:1042.12,vertices:[],indices:[]};
  const below=()=>1022.87;
  const boss=actorGround(floor,250078,below);
  assert.equal(boss(-5047.06,5065.35),1042.12);
  assert.equal(boss(-5047.06,5069),1022.87);
  assert.equal(actorGround(floor,123,below),below);
  assert.equal(actorGround({...floor,area:"other"},250078,below),below);
  assert.equal(actorGround(floor,250078,()=>1042.4)(-5047,5065),1042.4);
  assert.equal(actorGround(floor,250078,()=>undefined)(-5047,5065),undefined);
});
