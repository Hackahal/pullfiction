import type {Visual} from "./spell-visuals.ts";

type Placement = Pick<Visual,"id"|"instance"|"spell"|"kit"|"start">;

// Replay has no client RNG state. Sample once per attachment, independent
// of event order, frame count and whether other recipients missed.
export function attachmentRoll(v:Placement, part:number, axis?:number) {
  let seed=0;
  for (const n of [v.spell,v.kit,part,v.start,v.id,v.instance])
    seed=Math.imul(seed^n,0x9e3779b1);
  if (axis!==undefined) seed=Math.imul(seed^axis,0x9e3779b1);
  let x=Math.imul(seed^(seed>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return (x^(x>>>16))/2147483648;
}

// Ground clusters pair fixed offsets with zero-origin rows whose signed
// XY variation follows the same quadrants. Estimate each component between
// zero and its authored endpoint in yards, before model scale. Do not infer
// additive jitter, height variation or socket space from this layout.
export function groundSpread(v:Placement, a:Record<string,any>):Visual["offset"] {
  const words=a.authored?.OffsetVariation;
  if (!Array.isArray(words) || words.length!==3 || words[2]!==0 ||
      a.attachment!==-1 || a.flags!==0 || a.positioner!==0 || !Number.isSafeInteger(a.id) || a.id<=0 ||
      !Array.isArray(a.offset) || a.offset.length!==3 || !a.offset.every(n=>n===0)) return;
  const bits=new DataView(new ArrayBuffer(4));
  function component(axis:number) {
    const word=words[axis];
    if (!Number.isInteger(word) || word<0 || word>0xffffffff) return;
    bits.setUint32(0,word);
    const delta=bits.getFloat32(0);
    if (Number.isFinite(delta) && Math.abs(delta)>=2**-126)
      return delta*((attachmentRoll(v,a.id,axis)+1)/2);
  }
  const x=component(0),y=component(1);
  if (x!==undefined && y!==undefined) return [x,y,0];
}
