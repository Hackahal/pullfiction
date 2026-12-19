// SpellVisualEffectName's optional bounds are raw DB2 float bits in the
// catalog. The attachment's scale already includes the effect's own scale.
export type ScaleRange = [number, number];
const bits = new DataView(new ArrayBuffer(4));
function bound(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > 0xffffffff) return fallback;
  bits.setUint32(0,value,true);
  const scale=bits.getFloat32(0,true);
  return Number.isFinite(scale) && scale>0 ? scale : fallback;
}

// ScaleVariation is a float word in attachment units. A row of scale 5
// can vary by 2, while a scale-1 row on a .25 effect can vary by .99.
// Convert the spread to the same units as the catalog's combined scale.
export function scaleSpread(word:unknown, scale:number, effect:number) {
  const delta=bound(word,0);
  const spread=delta*effect;
  if (delta>=2**-126 && spread>0 && spread<scale && Number.isFinite(scale+spread)) return spread;
}

// Replay has no client RNG state. Sample once per attachment, independent
// of event order, frame count and whether other recipients missed.
export function variedScale(v:{id:number;instance:number;spell:number;kit:number;start:number;scale:number},
                            part:number, spread:number) {
  let seed=0;
  for (const n of [v.spell,v.kit,part,v.start,v.id,v.instance])
    seed=Math.imul(seed^n,0x9e3779b1);
  let x=Math.imul(seed^(seed>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return v.scale+spread*((x^(x>>>16))/2147483648);
}

// https://github.com/wowdev/WoWDBDefs/blob/master/meta/flags/SpellVisualKitFlags.dbdf
const ABSOLUTE_SCALE=0x20000, UNLIMITED_IMPACT=0x8000000;
export function effectRange(flags:number, impact:boolean, scale:number, fields?:Record<string,unknown>, socketEffectScale?:number, casterBaseBurst=false):ScaleRange|undefined {
  let min=bound(fields?.MinAllowedScale,0);
  let max=bound(fields?.MaxAllowedScale,Number.MAX_VALUE);
  if (min>max) return;
  // When the effect itself fits its range but a socket row shrinks it
  // below the minimum, protect against further shrinkage by the host.
  // Stop at the authored product so the floor never enlarges that row.
  if (socketEffectScale!==undefined && min<=socketEffectScale && socketEffectScale<=max &&
      min<max && !(flags & ABSOLUTE_SCALE)) {
    min=Math.min(min,scale);
    // Direct bursts at the caster's feet can author several distinct
    // sizes above the effect limit. Keep those sizes without letting
    // a large form or scaled bone enlarge them further.
    if (casterBaseBurst) max=Math.max(max,scale);
  }
  // Limit the inherited enlargement. Preserve a kit authored larger than
  // the normal impact size, and respect tighter per-effect limits.
  const upper=impact && !(flags & UNLIMITED_IMPACT) ? Math.max(min,Math.min(max,1.5*scale)) : max;
  if (flags & ABSOLUTE_SCALE) {
    const fixed=Math.max(min,Math.min(upper,scale));
    return [fixed,fixed];
  }
  if (!min && upper===Number.MAX_VALUE) return;
  return [min,upper];
}

// Return the multiplier in socket space. Leave translation and orientation
// intact. Historical births and the live renderer must use the same basis.
export function attachmentScale(part:{scale:number;scaleRange?:ScaleRange;ground?:unknown}, basis:ArrayLike<number>, host=1) {
  // A world anchor has no actor size to inherit. Clamping the authored
  // multiplier itself turns a 0.07 Mycosis patch into a 0.5 room-wide cloud.
  if (part.ground || !part.scaleRange) return part.scale;
  const inherited=host*Math.sqrt(basis[0]**2+basis[1]**2+basis[2]**2);
  if (!(inherited>0)) return part.scale;
  const [min,max]=part.scaleRange, total=part.scale*inherited;
  return total>max ? max/inherited : total<min ? min/inherited : part.scale;
}
