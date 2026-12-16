import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {Matrix4,Quaternion,Vector3} from "three";
import {replayMatrices} from "../tools/replay-matrices.ts";

test("the browser build keeps full precision across Three's internal and explicit transforms",async()=>{
  const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {Object3D, Matrix4, Matrix3, Matrix2} from "three";
    const actor=new Object3D();
    actor.position.set(1/7,1/11,1/13);
    actor.rotation.z=.123;
    actor.updateMatrixWorld(true);
    export const results=[new Matrix2(),new Matrix3(),new Matrix4(),actor.matrixWorld.clone()].map(m=>m.elements);
  `},format:"esm",bundle:true,plugins:[replayMatrices],write:false,minify:true});
  const code=Buffer.from(bundle.outputFiles[0].contents).toString("base64");
  const {results}=await import("data:text/javascript;base64,"+code);
  assert.deepEqual(results.map((a:Float64Array)=>a.length),[4,9,16,16]);
  for(const a of results)assert.ok(a instanceof Float64Array);
  const expected=new Matrix4().compose(new Vector3(1/7,1/11,1/13),
    new Quaternion().setFromAxisAngle(new Vector3(0,0,1),.123),new Vector3(1,1,1));
  assert.deepEqual(Array.from(results[3]),expected.elements);
});
