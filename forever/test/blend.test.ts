import assert from "node:assert/strict";
import test from "node:test";
import {CombatFrame} from "../src/combat-frame.ts";
import { Matrix4, Quaternion, Skeleton, Texture, Vector3 } from "three";
import { combatPalette, gpuVisuals, visualClips, readSkin, type PreviousPose } from "../src/skin.ts";

// Head, spine and waist in reverse parent order. The run translates the
// waist four yards. The attack turns the spine about a pivot one yard out.
function fixture(options: { global?: boolean; billboard?: boolean } = {}) {
  const b = Buffer.alloc(2500).subarray(3);
  b.write("MD20");
  b.writeUInt32LE(256, 4);
  b.write("PFM1", 0x144);
  b.writeUInt32LE(1, 0x148);
  let end = 0x14c;
  function table(p: number, n: number, stride: number) {
    b.writeUInt32LE(n, p);
    b.writeUInt32LE(end, p + 4);
    end += n * stride;
    return end - n * stride;
  }
  const clips = table(0x1c, 4, 68);
  for (const [i, id] of [0, 5, 16, 13].entries()) {
    b.writeUInt16LE(id, clips + i * 68);
    b.writeUInt32LE(1000, clips + i * 68 + 8);
    b.writeUInt32LE([300, 200, 80, 0][i], clips + i * 68 + 32);
  }
  const joints = table(0x34, 3, 108), keys = table(0x3c, 7, 2);
  for (const [i, id] of [6, 4, 0].entries()) {
    const p = joints + i * 108;
    b.writeUInt32LE(id, p);
    b.writeInt16LE(i === 2 ? -1 : i + 1, p + 8);
    b.writeFloatLE(2 - i, p + 96);
    b.writeUInt16LE(i, keys + 2 * id);
  }
  function track(p: number, frames: number[][]) {
    b.writeInt16LE(-1, p + 2);
    const ranges = table(p + 4, 4, 8);
    table(p + 12, 4, 4);
    const values = table(p + 20, 4, 4 * frames[0].length);
    for (let i = 0; i < 8; i++) b.writeUInt32LE(i >> 1, ranges + 4*i);
    frames.flat().forEach((value, i) => b.writeFloatLE(value, values + 4*i));
  }
  track(joints + 216 + 12, [[0,0,0], [4,0,0], [9,0,0], [-4,0,0]]);
  if (options.global) {
    // A one-second global track raises the socket a yard, independent of clip time.
    b.writeUInt32LE(1000, table(0x14, 1, 4));
    const p = joints + 12;
    b.writeUInt16LE(1, p);
    b.writeUInt32LE(1, table(p + 4, 1, 8) + 4);
    b.writeUInt32LE(1000, table(p + 12, 2, 4) + 4);
    b.writeFloatLE(1, table(p + 20, 2, 12) + 20);
  }
  if (options.billboard) b.writeUInt32LE(8, joints + 216 + 4);
  const turn = Math.SQRT1_2;
  track(joints + 108 + 40, [[0,0,0,1], [0,0,0,1], [0,0,turn,turn], [0,0,0,1]]);
  const socket = table(0x104, 1, 48);
  b.writeFloatLE(2, socket + 8);
  table(0x10c, 1, 2);
  const vertex = table(0x44, 1, 48);
  b.writeFloatLE(2, vertex);
  b[vertex + 12] = 255;
  const view = table(0x4c, 1, 44);
  table(view, 1, 2);
  table(view + 8, 3, 2);
  b.writeUInt16LE(3, table(view + 24, 1, 32) + 10);
  const batch = table(view + 32, 1, 24);
  b.writeInt16LE(-1, batch + 8);
  b.writeUInt16LE(1, batch + 14);
  table(0x84, 1, 4);
  b.writeUInt32LE(2, table(0x5c, 1, 16));
  table(0x94, 1, 2);
  table(0x9c, 1, 2);
  return readSkin(b.subarray(0, end)).spawn({scale: 1, objectTexture: 1}, () => new Texture())!;
}

function point(rig: ReturnType<typeof fixture>, id: number, previous?: PreviousPose, attack = false, twist = 0) {
  assert.ok(rig.animate(id, 50, 900, new Quaternion(), twist, attack ? {id: 16, elapsed: 40} : undefined, previous));
  const socket = rig.attachment(0, new Matrix4())!;
  const anchor = new Vector3().setFromMatrixPosition(socket);
  assert.ok(anchor.distanceTo(rig.mesh.applyBoneTransform(0, new Vector3(2, 0, 0))) < 1e-8);
  return anchor;
}

test("GPU body packets restore final sockets without their ancestors",()=>{
  const source=fixture(),target=fixture(),eye=new Quaternion();
  const packet=new CombatFrame(true);
  assert.ok(source.animateActor(5,75,75,eye));
  assert.ok(source.sockets.length>0&&source.sockets.length<source.matrices.length);
  packet.pose(1,0,42,5,source.sockets);
  packet.end();
  const frame=new CombatFrame(false,packet.buffer);
  assert.ok(frame.pose(1,0,42,5,target.sockets));
  frame.end();
  try{
    gpuVisuals("compute");
    assert.ok(target.animateActor(5,75,75,eye,true));
    const expected=source.attachment(0,new Matrix4())!;
    assert.ok(expected&&!expected.equals(new Matrix4()));
    assert.deepEqual(target.attachment(0,new Matrix4())!.elements,expected.elements);
  }finally{gpuVisuals();}
});

test("GPU body clips keep socket poses exact and relinquish the palette for blended attacks",()=>{
  const rig=fixture({global:true,billboard:true}),reference=fixture({global:true,billboard:true});
  const eye=new Quaternion(),a=new Matrix4(),b=new Matrix4();
  try{
    for(const mode of ["compute","compare",undefined] as const){
      gpuVisuals(mode);
      for(const clock of [100,710,20,900]){
        eye.setFromAxisAngle(new Vector3(0,0,1),clock/1000);
        const id=clock>700?16:5;
        assert.ok(rig.animateActor(id,50,clock,eye));
        assert.ok(reference.animate(id,50,clock,eye));
        assert.deepEqual(rig.attachment(0,a)!.elements,reference.attachment(0,b)!.elements);
        const clip=visualClips.get(rig.mesh.skeleton);
        if(mode){
          assert.equal(clip?.count,3);
          assert.equal(clip?.now,clock);
          assert.ok(clip?.eye.equals(eye));
          assert.notEqual(clip?.eye,eye);
        }else assert.equal(clip,undefined);
        rig.clearVisual();
        assert.equal(visualClips.has(rig.mesh.skeleton),false);
        const previous={id,elapsed:50,age:30};
        assert.deepEqual(point(rig,0,previous,true),point(reference,0,previous,true));
      }
    }
  }finally{gpuVisuals();}
});

test("seeking out of an entrance restores the rig's original alpha and opaque draw queue",()=>{
  const rig=fixture(),m=rig.mesh.material[0];
  assert.equal(m.transparent,false);
  rig.setVisibility(.5);
  assert.equal(m.transparent,true);
  assert.equal(m.uniforms.effectAlpha.value,.5);
  rig.setVisibility();
  assert.equal(m.transparent,false);
  assert.equal(m.uniforms.effectAlpha.value,1);
});

test("a static clip reuses the uploaded palette until a blend or clip change",()=>{
  const rig=fixture(), skeleton=rig.mesh.skeleton;
  assert.equal(rig.globalBones,false);
  skeleton.computeBoneTexture();
  const texture=skeleton.boneTexture!;
  const upload=(clip:number,previous?:PreviousPose)=>{
    const position=point(rig,clip,previous);
    skeleton.update();
    return position.x;
  };
  assert.equal(upload(5),6);
  const version=texture.version;
  assert.equal(upload(5),6);
  assert.equal(texture.version,version);
  assert.equal(upload(5,{id:0,elapsed:40,age:100}),4);
  assert.ok(texture.version>version);
  assert.equal(upload(5),6);
  assert.equal(upload(13),-2);
  const direct=skeleton.boneMatrices!.slice();
  Skeleton.prototype.update.call(skeleton);
  assert.ok(direct.every((value,i)=>value===skeleton.boneMatrices![i]));
});

test("combat texture preserves pose data across reordering, shared skeletons and seeks",()=>{
  const stream=combatPalette(),a=fixture(),b=fixture(),copy=fixture();
  copy.mesh.skeleton=b.mesh.skeleton;
  const offset=(v:typeof a)=>v.mesh.material[0].uniforms.jointOffset.value;
  const read=(v:typeof a)=>{
    const start=offset(v)*16;
    const texture=v.mesh.skeleton.boneTexture!;
    const expected=v.mesh.skeleton.boneMatrices!;
    assert.deepEqual(texture.image.data!.slice(start,start+expected.length),expected);
    return texture;
  };
  point(a,5);point(b,13);
  stream.begin();
  stream.submit(a.mesh);stream.submit(b.mesh);stream.submit(copy.mesh);
  const texture=read(a);
  assert.equal(read(b),texture);
  assert.equal(read(copy),texture);
  assert.equal(offset(copy),offset(b));
  assert.equal(offset(b),a.mesh.skeleton.bones.length);
  const version=texture.version;
  point(a,13);
  stream.begin();
  stream.submit(copy.mesh);stream.submit(a.mesh);
  assert.equal(offset(copy),0);
  assert.equal(read(copy),texture);
  assert.equal(read(a),texture);
  assert.equal(texture.version,version+1);
  stream.dispose();
});

test("global tracks and billboard cameras still animate with a frozen local clip",()=>{
  for (const options of [{global:true},{billboard:true}]) {
    const rig=fixture(options), skeleton=rig.mesh.skeleton;
    const sample=(t:number)=>{
      assert.ok(rig.animate(0,0,t,new Quaternion().setFromAxisAngle(new Vector3(0,0,1),t/100)));
      skeleton.update();
      return skeleton.boneMatrices!.slice();
    };
    const first=sample(100);
    assert.notDeepEqual(sample(300),first);
    assert.deepEqual(sample(100),first);
    assert.equal(rig.animateMaterials(999,0,100),false);
  }
});

test("the incoming clip sets the transition interval and a seek reproduces the pose", () => {
  const rig = fixture();
  assert.equal(rig.blendMs(0), 300);
  assert.equal(rig.sequences[1].blendMs, 200);
  const stand = {id: 0, elapsed: 100, age: 100};
  assert.equal(point(rig, 5, stand).x, 4);
  assert.equal(point(rig, 5, {...stand, age: 0}).x, 2);
  assert.equal(point(rig, 5, {...stand, age: 200}).x, 6);
  assert.equal(point(rig, 0, {id: 5, elapsed: 80, age: 150}).x, 4);
  assert.equal(point(rig, 13, {...stand, age: 0}).x, -2);
  assert.equal(point(rig, 5, {...stand, id: 999}).x, 6);
  assert.equal(point(rig, 5, stand).x, 4);
});

test("masked swings interpolate the joint rotation about the moving waist and release in 150ms", () => {
  const rig = fixture();
  const gait = {id: 5, elapsed: 50, age: 40};
  const mid = new Vector3(5 + Math.SQRT1_2, Math.SQRT1_2, 0);
  assert.ok(point(rig, 5, gait, true).distanceTo(mid) < 1e-7);
  const release = {...gait, upper: {id: 16, elapsed: 999}, age: 75};
  assert.ok(point(rig, 5, release).distanceTo(mid) < 1e-7);
  assert.equal(point(rig, 5, {...release, age: 150}).x, 6);
  assert.ok(point(rig, 5, {...gait, age: 0}, true, 0.9).distanceTo(point(rig, 5, undefined, false, 0.9)) < 1e-8);
});

test("repeated interruptions start from the blended joints, even after a seek or a yaw change", () => {
  const rig = fixture();
  const rest = {id: 0, elapsed: 50, age: 100};
  const run = {id: 5, elapsed: 50, age: 0, previous: rest};
  const start = point(rig, 5, rest);
  assert.equal(start.x, 4);
  assert.deepEqual(point(rig, 0, run), start);
  run.age = 150;
  assert.equal(point(rig, 0, run).x, 3);
  const stop = {id: 0, elapsed: 50, age: 0, previous: run};
  assert.equal(point(rig, 5, stop).x, 3);
  assert.equal(point(rig, 5, {...stop, age: 100}).x, 4.5);
  const interrupted = point(rig, 0, run, false, 0.7);
  assert.ok(point(rig, 5, stop, false, 0.7).distanceTo(interrupted) < 1e-8);
  point(rig, 13);
  assert.equal(point(rig, 5, stop).x, 3);
  rest.age = 50;
  assert.equal(point(rig, 5, stop).x, 2.5);
});

test("interrupting a masked swing retains its partial rotation, including the first release frame", () => {
  const rig = fixture();
  const gait = {id: 5, elapsed: 50, age: 40};
  const previous = {...gait, age: 0, upper: {id: 16, elapsed: 40}, previous: gait};
  const mid = point(rig, 5, gait, true, 0.6);
  assert.ok(point(rig, 5, previous, false, 0.6).distanceTo(mid) < 1e-8);
  previous.age = 75;
  const expected = new Vector3(5 + Math.cos(Math.PI / 8), Math.sin(Math.PI / 8), 0);
  assert.ok(point(rig, 5, previous).distanceTo(expected) < 1e-8);
});

test("interrupted global tracks sample the boundary and cached spherical joints follow camera changes", () => {
  const rig = fixture({global: true});
  const previous = {id: 5, elapsed: 50, age: 100, previous: {id: 0, elapsed: 50, age: 100}};
  assert.ok(Math.abs(point(rig, 0, previous).z - (0.8 + 0.1/3)) < 1e-8);
  previous.age = 200;
  assert.ok(Math.abs(point(rig, 0, previous).z - (0.7 + 0.4/3)) < 1e-8);

  const card = fixture({billboard: true}), camera = new Quaternion();
  previous.age = 0;
  function at(target: typeof card) {
    assert.ok(target.animate(0, 50, 900, camera, 0, undefined, previous));
    return target.attachment(0, new Matrix4())!;
  }
  const front = at(card);
  camera.setFromAxisAngle(new Vector3(0, 1, 0), 0.8);
  assert.ok(!front.equals(at(card)));
  assert.ok(at(card).equals(at(fixture({billboard: true}))));
});
