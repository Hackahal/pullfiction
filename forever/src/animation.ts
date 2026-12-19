import { modelView } from "./field-view.ts";
import { Matrix4, Quaternion, Vector3 } from "three";

function check(valid: boolean, what: string): asserts valid {
  if (!valid) throw Error(`Invalid PFM1 ${what}`);
}

const loop = (ms: number, duration: number) => duration ? (ms % duration + duration) % duration : 0;
// Spherical billboards have their front along +X and their top along +Z.
const billboardAxes = new Quaternion(-0.5, -0.5, -0.5, 0.5);

/** PFM1 expands aliases, stores full XYZW quaternions and gives each sequence
 * its own inclusive range of keys within a shared timeline. Keep keys in place. */
export function readTimeline(bytes: Uint8Array) {
  const view = modelView(bytes);
  const byte = (at: number) => view.getUint8(at);
  const u = (at: number) => view.getUint32(at, true);
  const h = (at: number) => view.getUint16(at, true);
  const signed = (at: number) => view.getInt16(at, true);
  const f = (at: number) => {
    const n = view.getFloat32(at, true);
    check(Number.isFinite(n), "animation value");
    return n;
  };
  check(bytes.length >= 0x14c && view.getUint32(0) === 0x4d443230 && u(4) === 256 &&
    view.getUint32(0x144) === 0x50464d31 && u(0x148) === 1, "MD20 header");
  function table(p: number, stride: number) {
    const count = u(p), offset = u(p + 4);
    check(!count || (offset >= 0x14c && offset + count * stride <= bytes.length), "table");
    return offset;
  }
  const globals = table(0x14, 4), clips = table(0x1c, 68);
  const sequences = Array.from({ length: u(0x1c) }, (_, i) => {
    const p = clips + 68*i;
    const duration = u(p + 8) - u(p + 4);
    check(duration >= 0, "sequence duration");
    return { id: h(p), variation: h(p + 2), duration, speed: f(p + 12) };
  });

  function track(p: number, stride: number) {
    const interpolation = h(p), global = signed(p + 2);
    const count = u(p + 12);
    check(interpolation <= 1 && count === u(p + 20), "animation track");
    if (!count) return;
    check(global >= -1 && global < u(0x14), "global sequence");
    const ranges = table(p + 4, 8), times = table(p + 12, 4), values = table(p + 20, stride);
    const slots = global < 0 ? sequences.length : 1;
    check(u(p + 4) === slots, "range count");
    for (let k = 0; k < slots; k++) {
      const first = u(ranges + 8*k), last = u(ranges + 8*k + 4);
      check(first <= last && last < count, "key range");
      for (let j = first; j < last; j++)
        check(u(times + 4*j) <= u(times + 4*j + 4), "key order");
    }
    return { interpolation, period: global < 0 ? -1 : u(globals + 4*global), ranges, times, values, stride };
  }

  const defaults=new Map<number,number>();
  for (let i=0;i<sequences.length;i++) {
    const s=sequences[i];
    if (!s.variation && !defaults.has(s.id)) defaults.set(s.id,i);
  }
  let slot = 0, ms = 0, globalMs = 0;
  function select(id: number, elapsedMs: number, clock: number, variation: number) {
    slot = variation===0 ? defaults.get(id) ?? -1 : sequences.findIndex(s => s.id === id && s.variation === variation);
    if (slot < 0) return false;
    check(Number.isFinite(elapsedMs) && Number.isFinite(clock), "animation time");
    ms = u(clips + slot*68 + 4) + loop(elapsedMs, sequences[slot].duration);
    globalMs = clock;
    return true;
  }

  const next = new Vector3(), nextRotation = new Quaternion();
  function sample(t: NonNullable<ReturnType<typeof track>>, out?: Vector3 | Quaternion) {
    const { period, ranges, times, values, stride } = t;
    const range = ranges + (period < 0 ? slot*8 : 0);
    const time = period < 0 ? ms : loop(globalMs, period);
    let a = u(range), b = u(range + 4);
    while (a + 1 < b) {
      const mid = Math.floor((a + b) / 2);
      if (u(times + 4*mid) <= time) a = mid;
      else b = mid;
    }
    const start = u(times + 4*a), end = u(times + 4*b);
    if (time >= end) a = b;
    const mix = t.interpolation && a !== b && time > start ? (time - start) / (end - start) : 0;
    const p = values + a*stride, q = values + b*stride;
    if (stride === 1) return byte(p); // Visibility keys are discrete.
    if (stride === 2) return (signed(p) + mix * (signed(q) - signed(p))) / 32767;
    check(out !== undefined, "vector destination");
    if (out instanceof Quaternion) {
      out.set(f(p), f(p+4), f(p+8), f(p+12)).normalize();
      if (mix) out.slerp(nextRotation.set(f(q), f(q+4), f(q+8), f(q+12)).normalize(), mix);
    } else {
      out.set(f(p), f(p+4), f(p+8));
      if (mix) out.lerp(next.set(f(q), f(q+4), f(q+8)), mix);
    }
  }

  return { byte, u, h, signed, f, table, track, select, sample, sequences, get slot() { return slot }, get ms() { return ms } };
}

// Offline exporters register their own model buffers to trace clip use on cache misses.
export const tracedClips=new WeakMap<Uint8Array,Set<number>>();

export function readAnimation(bytes: Uint8Array, required?: readonly number[]) {
  const timeline = readTimeline(bytes);
  const { u, signed, f, table, track, select, sequences } = timeline;
  const joints = table(0x34, 108);
  const bones = Array.from({ length: u(0x34) }, (_, i) => {
    const p = joints + i*108;
    const pivot = new Vector3(f(p + 96), f(p + 100), f(p + 104));
    return {
      parent: signed(p + 8), billboard: u(p + 4) & 0x78, pivot,
      move: track(p + 12, 12), turn: track(p + 40, 16), size: track(p + 68, 12),
    };
  });
  const order: number[] = [];
  const state = new Uint8Array(bones.length);
  function visit(i: number) {
    check(i >= 0 && i < bones.length && state[i] !== 1, "bone parent");
    if (state[i] === 2) return;
    state[i] = 1;
    if (bones[i].parent !== -1) visit(bones[i].parent);
    state[i] = 2;
    order.push(i);
  }
  bones.forEach((_, i) => visit(i));

  // A probe always samples the union of its sockets and their ancestors.
  // Freeze this set for the sampler's entire lifetime, including blend history.
  let active = order;
  if (required) {
    const needed = new Set<number>();
    for (const index of required) {
      check(Number.isInteger(index) && index >= 0 && index < bones.length, "probe bone");
      for (let i=index; i>=0 && !needed.has(i); i=bones[i].parent) needed.add(i);
    }
    active = order.filter(i => needed.has(i));
  }

  const next = new Vector3();
  const matrices = bones.map(() => new Matrix4());
  const position = new Vector3(), rotation = new Quaternion(), scale = new Vector3();
  // Benilla's billboard_basis in the M2 frame. Rebuild only the two free
  // axes of each cylindrical joint. Separate roots may carry separate cards.
  const axes=[new Vector3(),new Vector3(),new Vector3()];
  const forward=new Vector3(), basis=new Matrix4();
  function lockAxis(kind:number,camera:Quaternion,parent:Matrix4|undefined) {
    const axis=kind&0x10 ? 0 : kind&0x20 ? 1 : 2;
    const kept=axes[axis], across=axes[(axis+2)%3], last=axes[(axis+1)%3];
    kept.setScalar(0).setComponent(axis,1).applyQuaternion(rotation);
    if (parent) kept.transformDirection(parent);
    if (!kept.lengthSq()) return;
    forward.set(0,0,-1).applyQuaternion(camera);
    across.crossVectors(forward,kept);
    if (across.lengthSq()<1e-12) {
      // When looking along the locked axis, screen right and up both
      // lie in the free plane. Keep an orthogonal basis at the pole.
      if (axis===0) across.set(0,1,0); else across.set(1,0,0);
      across.applyQuaternion(camera);
      across.addScaledVector(kept,-across.dot(kept));
    }
    across.normalize();
    last.crossVectors(across,kept);
    rotation.setFromRotationMatrix(basis.makeBasis(axes[0],axes[1],axes[2]));
  }
  // A body can have hundreds of clips. Decode just the current key ranges,
  // preserving normalized quaternions in double precision for exact slerp.
  function channel(source: ReturnType<typeof track>, slot: number) {
    if (!source) return;
    const { ranges, times, values, stride, interpolation, period } = source;
    const range = ranges + (period < 0 ? 8*slot : 0);
    const first = u(range), last = u(range + 4) - first, width = 1 + stride / 4;
    const keys = new Float64Array((last + 1)*width);
    let constant=true;
    for (let i = 0; i <= last; i++) {
      const p = values + stride*(first+i), at = width*i;
      keys[at] = u(times + 4*(first+i));
      if (stride === 16) rotation.set(f(p), f(p+4), f(p+8), f(p+12)).normalize().toArray(keys, at+1);
      else position.set(f(p), f(p+4), f(p+8)).toArray(keys, at+1);
      if (constant && i && (keys[at+1]!==keys[1] || keys[at+2]!==keys[2] || keys[at+3]!==keys[3])) constant=false;
      // Only collapse repeated quaternions on an exact coordinate axis.
      // General slerp normalizes even when its endpoints are identical.
      if (constant && stride === 16 && last) {
        if (i) constant = keys[at+4] === keys[4];
        else constant = Number(keys[1] !== 0) + Number(keys[2] !== 0) +
          Number(keys[3] !== 0) + Number(keys[4] !== 0) === 1;
      }
    }
    // The short arc, angle and denominator depend only on the two
    // normalized keys. Compute them once across all instances of this clip.
    let arcs:Float64Array|undefined;
    if(stride===16 && interpolation && last && !constant){
      arcs=new Float64Array(last*2);
      for(let i=0;i<last;i++){
        const a=i*5+1,b=a+5;
        const dot=keys[a]*keys[b]+keys[a+1]*keys[b+1]+keys[a+2]*keys[b+2]+keys[a+3]*keys[b+3];
        const angle=Math.abs(dot)<.9995?Math.acos(Math.abs(dot)):0;
        arcs[i*2]=angle;
        arcs[i*2+1]=(dot<0?-1:1)*(angle?Math.sin(angle):1);
      }
    }
    return { keys, arcs, last:constant ? 0 : last, width, interpolation, period, cursor: 0,
      start:keys[0],end:last?keys[width]:Infinity };
  }
  type Channel = NonNullable<ReturnType<typeof channel>>;
  function fraction(c: Channel, ms: number, global: number) {
    const t=c.period<0?ms:loop(global,c.period);
    if(t<c.start || t>=c.end){
      const {keys,last,width}=c;
      let a=c.cursor;
      if(t>=c.end && (a+1===last || t<keys[(a+2)*width]))a++;
      else{
        // Inclusive last key, and upper bound for equal timestamps.
        let b=last+1;
        a=0;
        while(a+1<b){
          const mid=(a+b)>>>1;
          if(keys[mid*width]<=t)a=mid;
          else b=mid;
        }
      }
      c.cursor=a;
      c.start=keys[a*width];
      c.end=a<last?keys[(a+1)*width]:Infinity;
    }
    return c.interpolation && t>c.start && c.cursor<c.last ? (t-c.start)/(c.end-c.start) : 0;
  }
  // Keep the vector and quaternion decoders separate in the per-bone loop.
  // Their packed stride is known, including for single-key channels.
  function vector(c:Channel,out:Vector3,ms:number,global:number){
    const mix=c.last?fraction(c,ms,global):0;
    const offset=c.cursor*4+1;
    out.fromArray(c.keys,offset);
    if(mix)out.lerp(next.fromArray(c.keys,offset+4),mix);
  }
  function quaternion(c:Channel,ms:number,global:number){
    const mix=c.last?fraction(c,ms,global):0;
    const offset=c.cursor*5+1;
    const k=c.keys;
    if(!mix){rotation.fromArray(k,offset);return;}
    const angle=c.arcs![2*c.cursor],denominator=c.arcs![2*c.cursor+1];
    const a=angle?Math.sin((1-mix)*angle)/Math.abs(denominator):1-mix;
    const b=angle?Math.sin(mix*angle)/denominator:mix*denominator;
    rotation.set(k[offset]*a+k[offset+5]*b,k[offset+1]*a+k[offset+6]*b,
      k[offset+2]*a+k[offset+7]*b,k[offset+3]*a+k[offset+8]*b);
    if(!angle)rotation.normalize();
  }
  // Joint transforms are affine. Compose the three basis columns and
  // translation in place, keeping double precision until palette upload.
  function inherit(parent:Matrix4,child:Matrix4){
    const a=parent.elements,b=child.elements;
    for(let i=0;i<12;i+=4){
      const x=b[i],y=b[i+1],z=b[i+2];
      b[i]=a[0]*x+a[4]*y+a[8]*z;
      b[i+1]=a[1]*x+a[5]*y+a[9]*z;
      b[i+2]=a[2]*x+a[6]*y+a[10]*z;
    }
    const x=b[12],y=b[13],z=b[14];
    b[12]=a[0]*x+a[4]*y+a[8]*z+a[12];
    b[13]=a[1]*x+a[5]*y+a[9]*z+a[13];
    b[14]=a[2]*x+a[6]*y+a[10]*z+a[14];
  }
  const identity=new Matrix4();
  function prepare(slot: number) {
    const constant=new Uint8Array(bones.length);
    const joints=active.map(i => {
      const bone = bones[i];
      const move=channel(bone.move,slot), turn=channel(bone.turn,slot), size=channel(bone.size,slot);
      const fixed=!bone.billboard && !move?.last && !turn?.last && !size?.last;
      const absolute=fixed && (bone.parent<0 || !!constant[bone.parent]);
      if (absolute) constant[i]=1;
      return { bone, i, move, turn, size,
        fixed, absolute, cached: undefined as Matrix4 | undefined };
    });
    return {joints,stable:joints.every(j=>j.absolute)};
  }
  // The key table is immutable and shared across every instance of a clip.
  // Records are in parent-first order even when file indices are reversed.
  function pack(clip:ReturnType<typeof prepare>){
    const words:number[]=new Array(clip.joints.length*8).fill(0);
    function save(c?:Channel){
      if(!c)return -1;
      const at=words.length;
      words.push(c.last,c.interpolation,c.period,c.width);
      for(let j=0;j<(c.last+1)*c.width;j++)words.push(c.keys[j]);
      return at;
    }
    for(const [index,j] of clip.joints.entries()){
      const at=index*8;
      words[at]=j.i;words[at+1]=j.bone.parent;words[at+2]=j.bone.billboard;
      words[at+3]=save(j.move);words[at+4]=save(j.turn);words[at+5]=save(j.size);
      words[at+6]=words.length;
      words.push(j.bone.pivot.x,j.bone.pivot.y,j.bone.pivot.z);
    }
    return new Float32Array(words);
  }
  // GPU offsets are keyed by this array's identity. Keep it stable even
  // when the bounded CPU sampler evicts a clip during repeated seeks.
  let packed:Map<number,Float32Array>|undefined;
  function gpuClip(id:number,elapsed:number,now:number){
    if(!select(id,elapsed,now,0))return;
    const {slot,ms}=timeline;
    packed??=new Map();
    let keys=packed.get(slot);
    if(!keys){keys=pack(forSlot(slot));packed.set(slot,keys);}
    return {keys,ms,count:active.length};
  }
  let stable=false;
  const clips = new Map<number, ReturnType<typeof prepare>>();
  function forSlot(slot:number){
    let clip=clips.get(slot);
    if(!clip){
      tracedClips.get(bytes)?.add(slot);
      if(clips.size>=12)clips.delete(clips.keys().next().value!);
      clips.set(slot,clip=prepare(slot));
    }
    return clip;
  }
  /** Reuses the same model-space skinning matrices on each call. cameraInModel
   * is the camera's orientation relative to the actor, for billboard bones. */
  function pose(id: number, elapsedMs: number, globalMs = elapsedMs, variation = 0, cameraInModel?: Quaternion, output=matrices) {
    if (!select(id, elapsedMs, globalMs, variation)) return;
    const { slot, ms } = timeline;
    const clip=forSlot(slot);
    stable=clip.stable;
    for (const joint of clip.joints) {
      const { bone, i, move, turn, size, cached } = joint;
      const result=output[i],parent=bone.parent<0?undefined:output[bone.parent];
      if (cached) {
        if (joint.absolute) result.copy(cached);
        else if (cached===identity) result.copy(parent!);
        else result.multiplyMatrices(parent!,cached);
        continue;
      }
      if (move) vector(move,position,ms,globalMs);
      else position.set(0,0,0);
      if (turn) quaternion(turn,ms,globalMs);
      else rotation.identity();
      if (size) vector(size,scale,ms,globalMs);
      else scale.setScalar(1);
      position.add(bone.pivot);
      const billboard = bone.billboard && cameraInModel;
      if (billboard) {
        if (parent) {
          position.applyMatrix4(parent);
          scale.multiply(next.setFromMatrixScale(parent));
        }
        if (bone.billboard & 8) rotation.premultiply(billboardAxes).premultiply(billboard);
        else lockAxis(bone.billboard,billboard,parent);
      }
      result.compose(position,rotation,scale);
      // Only the translation column changes when multiplying by T(-pivot).
      // Keep the addition order of Matrix4.multiplyMatrices.
      const {x,y,z}=bone.pivot, m=result.elements;
      m[12]=m[0]*-x + m[4]*-y + m[8]*-z + m[12];
      m[13]=m[1]*-x + m[5]*-y + m[9]*-z + m[13];
      m[14]=m[2]*-x + m[6]*-y + m[10]*-z + m[14];
      if (joint.fixed && !joint.absolute) joint.cached=result.equals(identity) ? identity : result.clone();
      if (parent && !billboard) inherit(parent,result);
      if (joint.absolute) joint.cached=result.clone();
    }
    return output;
  }
  // Independent of the selected clip and elapsed time. The caller must
  // still match global time and camera before sharing a palette.
  const globalBones=bones.every(b=>[b.move,b.turn,b.size].every(t=>!t || t.period>=0));
  return { sequences, boneCount: bones.length, pose, gpuClip, active, globalBones, get stable() { return stable; } };
}

// Effects only read joint matrices. Sibling emitters often evaluate the very
// same pose. Keep their sampler private so no blending or steering can mutate
// the cached matrices, and never reuse a local pose across global clocks.
export function emitterPose(bytes:Uint8Array,bones:readonly number[]){
  const sampler=readAnimation(bytes,bones);
  // Many copies of the same aura interleave identical emission ticks.
  // Cache only the emitter sockets, never a mutable body or a whole rig.
  // Preserve the single-pose fast path and allocate ring entries lazily.
  const recent:{id:number;ms:number;now:number;pose:Matrix4[];view?:Quaternion}[]=[];
  // Callers reuse camera scratch. Snapshot its value in both cache tiers.
  let view:Quaternion|undefined;
  const matches=(a?:Quaternion,b?:Quaternion)=>a===b||!!a&&!!b&&a.equals(b);
  let cursor=0;
  let clip=-1,local=NaN,global=NaN,last:Matrix4[]|undefined;
  const sockets=sampler.active;
  return (bone:number,id:number,ms:number,now:number,camera?:Quaternion)=>{
    if(id!==clip||ms!==local||now!==global||!matches(view,camera)){
      for(const row of recent)if(row.id===id&&row.ms===ms&&row.now===now&&matches(row.view,camera))return row.pose[bone];
      if(last){
        let row=recent[cursor];
        if(!row){
          const pose:Matrix4[]=[];
          for(const j of sockets)pose[j]=new Matrix4();
          row=recent[cursor]={id:clip,ms:local,now:global,pose};
        }
        row.id=clip;row.ms=local;row.now=global;
        row.view=view && (row.view??new Quaternion()).copy(view);
        for(const j of sockets)row.pose[j].copy(last[j]);
        cursor=(cursor+1)%12;
      }
      view=camera && (view??new Quaternion()).copy(camera);
      last=sampler.pose(id,ms,now,0,view);
      clip=id;local=ms;global=now;
    }
    return last?.[bone];
  };
}
