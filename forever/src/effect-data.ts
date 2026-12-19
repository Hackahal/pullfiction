import { Color, Matrix4, Vector3 } from "three";
import { readTimeline } from "./animation.ts";

// Keep event positions in a separate range from attachment IDs and -1
// (the unit root). A model can repeat a marker for multiple animations.
export const CSL=-2, CSR=-3, CST=-4, BWR=-5, BEAM_ORIGIN=-6;
const markerIDs=new Map([["$CSL",CSL],["$CSR",CSR],["$CST",CST],["$BWR",BWR]]);

/** Attachment slots and first-profile materials use the same timeline as the bones.
 * The returned frame is reused. Copy transforms and colors before sampling another actor. */
export function readEffectData(bytes: Uint8Array, probeSlots?: ReadonlySet<number>) {
  const { byte, u, h, signed, f, table, track, sequences, select, sample: key } = readTimeline(bytes);
  const records = table(0x104, 48), slots = table(0x10c, 2);
  const sockets = Array.from({ length: u(0x10c) }, (_, id) => {
    const index = h(slots + 2*id);
    if (index === 0xffff) return;
    const p = records + 48*index;
    if (index >= u(0x104) || u(p) !== id || u(p + 4) >= u(0x34))
      throw Error("Invalid PFM1 attachment lookup");
    if (probeSlots && !probeSlots.has(id)) return;
    const local = new Matrix4().makeTranslation(f(p + 8), f(p + 12), f(p + 16));
    return { bone: u(p + 4), local, enabled: track(p + 20, 1) };
  });
  const markers=new Map<number,{bone:number;local:Matrix4}>();
  const eventBase=table(0x114,44);
  for(let i=0;i<u(0x114);i++) {
    const p=eventBase+i*44,bone=u(p+8);
    const tag=u(p);
    const id=markerIDs.get(String.fromCharCode(tag&255,(tag>>>8)&255,(tag>>>16)&255,tag>>>24));
    if(id===undefined || markers.has(id) || bone>=u(0x34)) continue;
    markers.set(id,{bone,local:new Matrix4().makeTranslation(f(p+12),f(p+16),f(p+20))});
  }
  function attachment(id: number, pose: readonly Matrix4[], out: Matrix4) {
    if(id<0) {
      const marker=markers.get(id===BEAM_ORIGIN ? CSL : id);
      if(marker) return out.multiplyMatrices(pose[marker.bone],marker.local);
      // Benilla's channel origin fallback is 75% of model height.
      if(id===BEAM_ORIGIN && f(0xc8)>f(0xbc)) return out.makeTranslation(0,0,.75*(f(0xc8)-f(0xbc)));
      return;
    }
    const socket = sockets[id];
    if (!socket || (socket.enabled && !key(socket.enabled))) return;
    if (!pose[socket.bone]) throw Error("Missing attachment bone in pose");
    return out.multiplyMatrices(pose[socket.bone], socket.local);
  }

  const colors = table(0x54, 56), alphas = table(0x64, 28), lookup = table(0xa4, 2);
  const tints = Array.from({ length: u(0x54) }, (_, i) => ({
    rgb: track(colors + 56*i, 12), alpha: track(colors + 56*i + 28, 2),
  }));
  const weights = Array.from({ length: u(0x64) }, (_, i) => track(alphas + 28*i, 2));
  const profile = table(0x4c, 44);
  const draws = u(0x4c) ? table(profile + 32, 24) : 0;

  // The legacy adapter pads a single MD21 texture weight with opaque keys
  // for missing clips. All audited projected additive passes of this shape
  // have one inline key. Keep the independent color alpha fade intact.
  const projected: typeof weights = [];
  function projectedWeight(index: number) {
    const t = weights[index];
    if (!t || t.interpolation || t.period !== -1 || sequences.length !== 3 ||
        u(alphas + 28*index + 12) !== 3 || signed(t.values) <= 0 || signed(t.values) === 32767) return t;
    const clips = u(0x20), ids = [0, 158, 159];
    for (let j = 0; j < ids.length; j++) {
      const clip = clips + 68*j;
      if (sequences[j].id !== ids[j] || sequences[j].variation || !(u(clip + 16) & 0x20) ||
          u(t.ranges + 8*j) !== j || u(t.ranges + 8*j + 4) !== j ||
          u(t.times + 4*j) !== u(clip + 4) || (j && signed(t.values + 2*j) !== 32767)) return t;
    }
    // A zero-period global track selects only the first range. Share that
    // view between matching passes without changing other users of t.
    return projected[index] ??= { ...t, period: 0 };
  }

  const bindings = Array.from({ length: u(0x4c) ? u(profile + 32) : 0 }, (_, i) => {
    const p = draws + 24*i;
    const color = signed(p + 8), first = h(p + 20);
    if (color < -1 || color >= tints.length) throw Error("Invalid PFM1 batch color");
    // A multi-texture shader may have a single shared transparency channel.
    const count = first === 0xffff ? 0 : Math.min(h(p + 14), u(0xa4) - first);
    if (count < 0) throw Error("Invalid PFM1 weight lookup");
    const channels = Array.from({ length: count }, (_, j) => {
      const index = h(lookup + (first+j)*2);
      if (index === 0xffff) return;
      if (index >= weights.length) throw Error("Invalid PFM1 weight index");
      if ((byte(p) & 4) && h(p + 2) === 16 && h(p + 14) === 1 && h(p + 10) < u(0x84) &&
          h(table(0x84, 4) + 4*h(p + 10) + 2) === 4) return projectedWeight(index);
      return weights[index];
    });
    return { tint: tints[color], channels };
  });
  const batches = bindings.map(({ channels }) => ({
    color: new Color(), opacity: 1, tintAlpha: 1, weights: channels.map(() => 1),
    // A missing binding also samples as one, but cannot enable another layer.
    hasSecondWeight: !!channels[1],
  }));
  // Bindings without keys retain their initial white/opaque values. Large
  // character meshes can have dozens of alternative, entirely static geosets.
  const dynamic=bindings.flatMap(({tint,channels},i)=>
    tint?.rgb||tint?.alpha||channels.some(Boolean)?[i]:[]);
  const frame = { attachment, batches };
  const rgb = new Vector3();
  // The frame and its socket visibility cursor belong to this sampler.
  // Copies at a shared clock can reuse both until the next selection.
  let clip=-1,local=NaN,global=NaN,variant=-1;
  function sample(id: number, elapsedMs: number, globalMs = elapsedMs, variation = 0) {
    if (clip===id && local===elapsedMs && global===globalMs && variant===variation) return frame;
    local=NaN;
    if (!select(id, elapsedMs, globalMs, variation)) return;
    clip=id;local=elapsedMs;global=globalMs;variant=variation;
    if (probeSlots) return frame;
    for (const i of dynamic) {
      const { tint, channels } = bindings[i], batch = batches[i];
      if (tint?.rgb) {
        key(tint.rgb, rgb);
        batch.color.setRGB(rgb.x, rgb.y, rgb.z);
      } else batch.color.setRGB(1, 1, 1);
      const alpha = tint?.alpha ? key(tint.alpha)! : 1;
      for (let j = 0; j < channels.length; j++) {
        const channel = channels[j];
        batch.weights[j] = channel ? key(channel)! : 1;
      }
      batch.tintAlpha = Math.max(0, Math.min(1, alpha));
      batch.opacity = Math.max(0, Math.min(1, alpha * (batch.weights[0] ?? 1)));
    }
    return frame;
  }
  const socketBones=sockets.flatMap(socket => socket ? [socket.bone] : []);
  for (const marker of markers.values()) socketBones.push(marker.bone);
  // Compare authored bindings, never sampled colors or alpha. Two identical
  // first frames can diverge later in the clip or on a global clock.
  function sameTracks(i:number,j:number){
    const a=bindings[i],b=bindings[j];
    // UV selectors only guard against merging distinct transforms here.
    // Decoding a batch alone does not mean its UV animation was applied.
    return a.tint===b.tint && h(draws+24*i+22)===h(draws+24*j+22) && a.channels.length===b.channels.length &&
      a.channels.every((v,k)=>v===b.channels[k]);
  }
  return { sample, socketBones, sameTracks, dynamic };
}
