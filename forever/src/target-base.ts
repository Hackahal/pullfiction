type Row = Record<string,unknown>;
const zero = (v:unknown) => Array.isArray(v) && v.length===3 && v.every(n=>n===0);

// Static source socket on the actor that owns a target kit. Event and
// selector checks belong to the caller, since impact and removal differ.
export function targetBase(catalog:Row,p:Row):19|undefined {
  const source=catalog.source as Row|undefined;
  if (source?.buildKey!=="c92e92629e8cc3b3e5c28db0b6429cc4" ||
      p.positioner!==113 || p.attachment!==-1 || p.flags!==0 ||
      typeof p.id!=="number" || !Number.isSafeInteger(p.id) || p.id<=0 ||
      !zero(p.rotation) || !zero(p.offset)) return;
  const tables=(catalog.referenceDefinitions as Record<string,any>)?.tables;
  const root=tables?.Positioner?.rows?.[113];
  const state=tables?.PositionerState?.rows?.[root?.FirstStateID];
  if (root?.Flags!==0 || root.StartLife!==0 || root.StartLifePercent!==0 ||
      state?.Flags!==256 || state.NextStateID!==0 || state.TransformMatrixID!==0 ||
      state.EndLife!==100 || state.EndLifePercent!==100) return;
  const entries=tables.PositionerStateEntry?.rows;
  if ([state.PosEntryID,state.RotEntryID,state.ScaleEntryID].every((key,i)=>{
    const v=entries?.[key];
    return v?.EntryType===i && v.Style===[0,4,1][i] && v.CurveID===0 && v.ParamA===0 && v.ParamB===0 &&
      v.SrcType===(i?-1:0) && v.SrcValType===1 && v.SrcVal===(i?-1:19) &&
      v.DstType===-1 && v.DstValType===1 && v.DstVal===-1;
  })) return 19;
}
