import test from "node:test";
import assert from "node:assert/strict";
import {skinPasses} from "../src/model-assets.ts";

const indices=new Uint16Array([0,1,2, 1,2,3, 5,6,7, 9,7,4]);
function section(index:number,start:number,texture="cloth"){
  return {index,keys:[texture],batch:{
    start,count:3,section:100*index,shader:0,flags:0,blend:2,batchFlags:0,layer:0,
    layers:[{slot:0,type:1,flags:3,path:"",uv:0}]
  }};
}
test("combine adjacent passes without sorting, dropping repeated triangles or exposing hidden sections",()=>{
  const draws=[section(1,9),section(3,3),section(5,3),section(6,0,"hair"),section(7,6)];
  const result=skinPasses(indices,draws,()=>true);
  assert.deepEqual(result.draws.map(d=>[d.index,d.batch.start,d.batch.count]),[[1,0,9],[6,9,3],[7,12,3]]);
  assert.deepEqual([...result.indices],[9,7,4,1,2,3,1,2,3,0,1,2,5,6,7]);
  assert.equal(draws[0].batch.count,3);
  assert.equal(draws[0].batch.start,9);
});
test("different animated channels and material state keep their draw boundaries",()=>{
  const a=section(1,0),b=section(2,3);
  assert.equal(skinPasses(indices,[a,b],(i,j)=>i===j).indices,indices);
  for(const field of ["shader","flags","blend","layer","batchFlags"] as const){
    const c=section(3,6);
    c.batch[field]++;
    assert.equal(skinPasses(indices,[a,c],()=>true).indices,indices);
  }
  for(const field of ["uv","flags"] as const){
    const c=section(3,6);
    c.batch.layers[0][field]++;
    assert.equal(skinPasses(indices,[a,c],()=>true).indices,indices);
  }
});
