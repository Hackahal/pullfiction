// The offline decoder audit can supply an instrumented view for one model.
// Playback receives native DataViews and pays no per-field tracking cost.
const probes=new WeakMap<Uint8Array,DataView>();
export function modelView(bytes:Uint8Array) {
  return probes.get(bytes) ?? new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
}
export function withModelView(bytes:Uint8Array,view:DataView,decode:()=>void) {
  probes.set(bytes,view);
  try { decode(); } finally { probes.delete(bytes); }
}
