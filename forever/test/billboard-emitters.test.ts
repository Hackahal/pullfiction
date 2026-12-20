import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { emitterPose } from "../src/animation.ts";
import { CombatFrame } from "../src/combat-frame.ts";
import { spells } from "../src/effects.ts";
import { particleMode } from "../src/particle-sprites.ts";
import { readParticles } from "../src/particles.ts";
import type { Scene } from "../src/scene.ts";

// A world and a local ray in one draw. Both descend from joint zero.
function fixture({mask=8,spread=0,speed=3,localOnly=false,continuous=false,tilt=false}={}) {
  const b=Buffer.alloc(4096);
  b.write("MD20"); b.writeUInt32LE(256,4);
  b.write("PFM1",0x144); b.writeUInt32LE(1,0x148);
  let end=0x14c;
  function table(p:number,n:number,stride:number){
    const base=end;
    b.writeUInt32LE(n,p); b.writeUInt32LE(base,p+4);
    end+=n*stride;
    return base;
  }
  b.writeUInt32LE(1000,table(0x1c,1,68)+8);
  const root=table(0x34,3,108);
  b.writeInt16LE(-1,root+8); b.writeUInt32LE(mask,root+4);
  if(tilt){
    const track=root+40;
    b.writeInt16LE(-1,track+2);
    b.writeUInt32LE(1,table(track+4,1,8)+4);
    b.writeUInt32LE(200,table(track+12,2,4)+4);
    const keys=table(track+20,2,16);
    for(const [i,angle] of [.25,-.6].entries()){
      b.writeFloatLE(Math.sin(angle/2),keys+i*16);
      b.writeFloatLE(Math.cos(angle/2),keys+12+i*16);
    }
  }
  const texture=table(0x5c,1,16), path="__classic/1.blp\0";
  b.write(path,table(texture+8,path.length,1));
  const emitters=table(0x13c,2,504);
  for(let i=0;i<2;i++){
    const p=emitters+504*i;
    b.writeUInt32LE((continuous?0:0x8000) | (localOnly||i ? 16 : 0),p+4);
    b.writeUInt16LE(i+1,p+20);
    b.writeUInt16LE(4,p+40); b.writeUInt16LE(2,p+42); b[p+44]=1;
    b.writeFloatLE(1.5,p+380); b.writeFloatLE(1,p+388);
    for(const [offset,value] of [[52,speed],[108,spread],[192,1],[220,continuous?60:1]]){
      const a=p+offset;
      b.writeInt16LE(-1,a+2);
      table(a+4,1,8); table(a+12,1,4);
      b.writeFloatLE(value,table(a+20,1,4));
    }
  }
  const extension=end;
  for(let i=0;i<2;i++){
    b.writeFloatLE(1,end+132); b.writeFloatLE(1,end+136); end+=248;
  }
  b.write("PFP6",end); b.writeUInt32LE(extension,end+4); b.writeUInt32LE(2,end+8);
  return b.subarray(0,end+12);
}
const turn=(angle:number)=>new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),angle);
const close=(v:T.Vector3,w:T.Vector3)=>assert.ok(v.distanceTo(w)<1e-5,v.toArray()+" vs "+w.toArray());

test("emitter caches snapshot camera values, including interleaved views at one clock",()=>{
  const pose=emitterPose(fixture(),[1,2]), q=turn(0);
  const axis=(eye?:T.Quaternion)=>new T.Vector3(0,1,0).transformDirection(pose(1,0,10,10,eye)!);
  close(axis(q),new T.Vector3(1,0,0));
  close(axis(q.copy(turn(Math.PI))),new T.Vector3(-1,0,0));
  close(axis(),new T.Vector3(0,1,0));
  close(axis(q.identity()),new T.Vector3(1,0,0));
  close(axis(turn(Math.PI)),new T.Vector3(-1,0,0));
});

function rays(mesh:T.Object3D) {
  const {geometry}=mesh as T.Mesh<T.InstancedBufferGeometry>;
  assert.equal(geometry.instanceCount,2);
  const {array,stride}=(geometry.attributes.center as T.InterleavedBufferAttribute).data;
  return [0,stride].map(at=>{
    const v=new T.Vector3().fromArray(array,at+(stride===39?25:0)+3);
    return stride===19?v:v.multiplyScalar(array[at+24]);
  });
}

test("the billboard basis preserves keyed roll across views, cache reuse and rewind",()=>{
  // Like the tilted pairs in Scorch, the parent can rotate about model X.
  const b=fixture({tilt:true});
  const model=readParticles(b), cloud=model.spawn(()=>new T.Texture());
  const current=new T.Matrix4().makeRotationZ(.5);
  for(const [ms,yaw,roll] of [[100,0,.25],[100,1,.25],[300,-1,-.6],[100,0,.25]]){
    const camera=turn(yaw);
    cloud.sample(ms,ms,5,500,0,undefined,{current,inverse:current.clone().invert(),at:()=>current,camera});
    const local=rays(cloud.mesh.children[0])[1];
    close(local.applyQuaternion(turn(.5-yaw)),new T.Vector3(-4.5,0,0).applyQuaternion(turn(roll)));
  }
});

test("world rays keep birth orientation through orbit, local rays follow live pose, seeks rebuild",()=>{
  for(const mode of ["cpu","compute","compare"] as const){
    particleMode(mode);
    try{
      const model=readParticles(fixture()), cloud=model.spawn(()=>new T.Texture());
      assert.equal(cloud.mesh.children.length,1);
      const at=(t:number)=>new T.Matrix4().makeRotationZ(t*.01).setPosition(t,0,0);
      function sample(ms:number,angle:number,playing=false){
        const current=at(ms);
        assert.ok(cloud.sample(ms,ms,5,500,0,undefined,
          {current,inverse:current.clone().invert(),at,camera:turn(angle),playing}));
        return rays(cloud.mesh.children[0]).map(v=>v.applyMatrix3(new T.Matrix3().setFromMatrix4(current)));
      }
      const left=new T.Vector3(-4.5,0,0), down=new T.Vector3(0,-4.5,0);
      sample(100,0).forEach(v=>close(v,left));
      for(const [w,l] of [sample(100,Math.PI/2),sample(200,Math.PI/2,true)]){
        close(w,left); close(l,down);
      }
      sample(150,Math.PI/2,true).forEach(v=>close(v,down));
      sample(300,0).forEach(v=>close(v,left));
    }finally{particleMode("cpu");}
  }
});

test("later world births use the new camera without rotating earlier positions or tails",()=>{
  const cloud=readParticles(fixture({continuous:true})).spawn(()=>new T.Texture());
  const at=(t:number)=>new T.Matrix4().makeRotationZ(.3+t*.01).setPosition(t,0,0);
  const sample=(t:number,angle:number)=>{
    const current=at(t);
    cloud.sample(t,t,1,500,0,undefined,{current,inverse:current.clone().invert(),at,camera:turn(angle),playing:true});
    const {geometry} = cloud.mesh.children[0] as T.Mesh<T.InstancedBufferGeometry>;
    const {array,stride}=(geometry.attributes.center as T.InterleavedBufferAttribute).data;
    return Array.from({length:geometry.instanceCount},(_,i)=>({
      center:new T.Vector3().fromArray(array,i*stride).applyMatrix4(current),
      tail:new T.Vector3().fromArray(array,i*stride+3).applyMatrix3(new T.Matrix3().setFromMatrix4(current))
    }));
  };
  sample(0,0);
  const rows=sample(20,Math.PI/2);
  assert.equal(rows.length,4);
  close(rows[0].center,new T.Vector3(.06,0,0));
  close(rows[0].tail,new T.Vector3(-4.5,0,0));
  close(rows[1].center,new T.Vector3(1000/60,.01,0));
  close(rows[2].center,new T.Vector3(20,.06,0));
  for(const row of rows.slice(1))close(row.tail,new T.Vector3(0,-4.5,0));
});

test("require directional billboard rays and preserve the camera-free fallback",()=>{
  for(const bytes of [fixture({mask:0}),fixture({mask:16}),fixture({spread:.1}),fixture({speed:0})])
    assert.equal(readParticles(bytes).cameraDependent(0),false);
  const cloud=readParticles(fixture()).spawn(()=>new T.Texture());
  cloud.sample(100,100);
  rays(cloud.mesh.children[0]).forEach(v=>close(v,new T.Vector3(0,-4.5,0)));
  const local=readParticles(fixture({speed:2,localOnly:true}));
  const pair=local.spawn(()=>new T.Texture());
  assert.equal(pair.world(0),false);
  const current=new T.Matrix4();
  pair.sample(100,100,5,500,0,undefined,{current,inverse:current,at:()=>current,camera:turn(0)});
  rays(pair.mesh.children[0]).forEach(v=>close(v,new T.Vector3(-3,0,0)));
});

test("a speculative worker cannot commit an old eye or disturb the next packet draw",()=>{
  const data={visuals:[1,2].map(id=>({id,instance:1,spell:id,kit:id,fileDataID:id,
    attachment:-1,scale:1,start:0,end:500})),particleModels:[1,2],effectMeshes:[],ribbonModels:[]} as unknown as Scene;
  function stage(){
    const fx=spells(new T.Scene(),data,key=>key==="model:id:1"?fixture():fixture({mask:0}),
      ()=>new T.Texture(),()=>{throw Error("unexpected skin");},(_k,_i,_t,m)=>{m.makeRotationZ(-.7);return true;});
    const body=new T.Group();
    body.rotation.z=.6;
    const host={mesh:body} as unknown as Parameters<typeof fx.show>[1];
    return (packet:CombatFrame,angle:number)=>{
      fx.begin(packet,true);
      for(const id of [1,2])fx.show(id+":1",host,100,turn(angle-.6),false);
      packet.end();
      return body;
    };
  }
  const packet=new CombatFrame(true);
  stage()(packet,0);
  const reader=new CombatFrame(false,packet.buffer);
  reader.rotated=true;
  const body=stage()(reader,Math.PI/2);
  assert.equal(body.children.length,2);
  for(const v of rays(body.children[0].children[0].children[0]))
    close(v.applyQuaternion(body.quaternion),new T.Vector3(0,-4.5,0));
});
