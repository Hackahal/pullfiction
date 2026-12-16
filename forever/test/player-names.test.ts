import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {namePitch,nameQuads,nameSeat,playerNames,type NameFont} from "../src/player-names.ts";

const font:NameFont={pitch:36,width:1,height:1,alpha:"/w==",glyphs:{
  A:[0,0,20,28,2,27,24],V:[0,0,22,28,-1,27,23],
  "<":[0,0,16,15,0,17,16],">":[0,0,16,15,0,17,16],
},kern:{AV:-2}};

test("world names center the ink of each line separately and place the guild one pitch below",()=>{
  const {quads}=nameQuads(font,"AV","A");
  assert.equal(quads.length,5);
  assert.equal(quads[0].x+quads[1].x+quads[1].w,0);
  assert.equal(quads[1].x-quads[0].x,19);
  assert.equal(quads[2].x+quads[4].x+quads[4].w,0);
  assert.equal(quads[0].y-quads[3].y,36);
  assert.equal(quads[3].y,nameQuads(font,"A").quads[0].y);
  assert.equal(quads[3].y-27,36);
});

test("on-foot names follow attachment 18 through scale, facing and pose changes with no lag",()=>{
  const mesh=new T.Object3D(),m=new T.Matrix4(),v=new T.Vector3();
  mesh.position.set(1,2,3);mesh.scale.setScalar(2);mesh.rotation.z=Math.PI/2;
  let height=2;
  const actor={unit:{type:"Player" as const,id:1},mesh,boundsHeight:3,
    attachment:(slot:number,out:T.Matrix4)=>slot===18?out.makeTranslation(1,0,height):undefined};
  assert.equal(nameSeat(actor,m,v),.2);
  assert.ok(v.distanceTo(new T.Vector3(1,4,7))<1e-10);
  height=4;
  assert.ok(Math.abs(nameSeat(actor,m,v)-.6)<1e-10);
  assert.equal(v.z,11);
  assert.equal(namePitch(4),.2);
  assert.ok(namePitch(4.01)>.3);
  nameSeat({...actor,attachment:()=>undefined},m,v);
  assert.deepEqual(v.toArray(),[1,2,10.5]);
});

test("a single depth-tested batch excludes the selected player's boss plate and drops stale poses and hidden UI",()=>{
  const combat=new T.Scene();combat.position.set(100,200,7);
  const names=playerNames(combat,[{id:1,name:"A"},{id:2,name:"V"}],font);
  const batch=combat.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  assert.equal(combat.children.length,1);
  assert.ok(batch.material.depthTest&&!batch.material.depthWrite&&batch.material.transparent);
  const show=(id:number)=>names.add({mesh:new T.Object3D(),unit:{id,type:"Player"},boundsHeight:2,attachment:()=>undefined});
  names.begin(true,true,0);show(1);show(2);
  assert.equal(names.seats.size,2);
  assert.deepEqual(names.seats.get(2)!.anchor.toArray(),[100,200,9.5]);
  names.begin(true,true,1);show(1);show(2);
  assert.deepEqual([...names.seats.keys()],[2]);
  assert.equal(batch.geometry.getAttribute("seat").getW(0),0);
  names.begin(true,true,0);show(1);
  assert.deepEqual([...names.seats.keys()],[1]);
  names.begin(true,false,2);show(2);
  assert.equal(batch.visible,false);
  assert.equal(names.seats.size,0);
  names.begin(false,true,1);show(1);
  assert.equal(batch.visible,false);
  assert.equal(names.seats.size,0);
});
