import test from "node:test";
import assert from "node:assert/strict";
import {BufferGeometry,Float32BufferAttribute,Mesh,PlaneGeometry} from "three";
import {shoreline} from "../src/shoreline.ts";

test("shoreline keeps the highest local bank and ignores submerged geometry",()=>{
  const water=new Mesh(new PlaneGeometry(30,30));
  water.position.set(-5100,3600,75);
  const geometry=new BufferGeometry();
  const levels=[6,2,-1,50];
  geometry.setAttribute("position",new Float32BufferAttribute(
    levels.flatMap(z=>[-5,-5,z,5,-5,z,0,5,z]),3));
  geometry.setIndex([0,1,2,5,4,3,6,7,8,9,10,11]);
  const bank=new Mesh(geometry);
  bank.position.copy(water.position);
  bank.position.x+=10;
  bank.updateMatrix();
  const {map,region}=shoreline(bank,water);
  const {width,data}=map.image;
  assert.ok(data);
  const at=(x:number,y:number)=>data[Math.round((x-region.x)*region.w*width)
    +width*Math.round((y-region.y)*region.w*width)];
  assert.equal(region.z,75);
  assert.equal(at(-5090,3600),48);
  assert.equal(at(-5100,3600),0);
});
