type Row=Record<string,unknown>;
export type BeamStyle={
  attachment:number; texture:string; halfWidth:number; avgSegLen:number;
  noiseScale:number; scrollPeriod:number; strands:number; lifeMs?:number; repeatLength?:number;
};
export type Beam=BeamStyle & { start:number; end:number; spell:number; from:string; to:string };

const row=(x:unknown):x is Row => typeof x==="object" && !!x && !Array.isArray(x);
const positive=(x:unknown):x is number => typeof x==="number" && Number.isFinite(x) && x>0;

// Modern DB2 rows can still describe a simple ribbon. Require an actual
// constant unit curve and a single repeating U texture. Never discard an
// active wave, pulse, width animation, child effect or additional layer.
function repeatedRibbon(source:unknown,chain:Row,id:number,file:number) {
  const tables=row(source) && source.tables;
  if (!row(tables) || !row(tables.Curve) || !row(tables.CurvePoint) ||
      !row(tables.Curve.rows) || !row(tables.CurvePoint.rows) ||
      tables.Curve.status!=="decoded" || tables.CurvePoint.status!=="decoded" ||
      !row(chain.authored)) return;
  const a=chain.authored;
  if (!positive(a.WidthScaleCurveID)) return;
  const curve=tables.Curve.rows[a.WidthScaleCurveID];
  if (!row(curve) || curve.Type!==0 || curve.Flags!==1 || curve.ID!==a.WidthScaleCurveID) return;
  const points=Object.values(tables.CurvePoint.rows).filter(row).filter(p=>p.CurveID===curve.ID);
  const point=points[0];
  if (points.length!==1 || point.OrderIndex!==0 || !Array.isArray(point.Pos) ||
      point.Pos[0]!==0 || point.Pos[1]!==1) return;
  const unit=0x3f800000; // raw DB2 float32 1.0
  const first=(x:unknown):x is number[] => Array.isArray(x) && x.length===3 && x[1]===0 && x[2]===0;
  if (a.ID!==id || a.Flags!==4 || a.BlendMode!==3 || a.StartWidth!==a.EndWidth ||
      ![a.Red,a.Green,a.Blue,a.Alpha].every(n=>n===255) ||
      a.JointsPerMinorJoint!==1 || a.MinorJointsPerMajorJoint!==1 ||
      !first(a.TextureFileDataID) || a.TextureFileDataID[0]!==file ||
      !first(a.TextureRepeatLengthU) || !Array.isArray(a.TextureCoordScaleU) ||
      a.TextureCoordScaleU.length!==3 || !a.TextureCoordScaleU.every(n=>n===unit)) return;
  for (const [k,v] of Object.entries(a))
    if (!ribbonFields.has(k) && v!==0 && !(Array.isArray(v) && v.every(n=>n===0))) return;
  const bits=a.TextureRepeatLengthU[0];
  if (!Number.isSafeInteger(bits) || bits<0 || bits>0xffffffff) return;
  const length=new Float32Array(new Uint32Array([bits]).buffer)[0];
  if (positive(length)) return length;
}
const ribbonFields=new Set([
  "ID","Flags","BlendMode","Red","Green","Blue","Alpha","StartWidth","EndWidth","WidthScaleCurveID",
  "JointsPerMinorJoint","MinorJointsPerMajorJoint","AvgSegLen","NoiseScale","TexCoordScale",
  "TextureFileDataID","TextureRepeatLengthU","TextureCoordScaleU","SegDuration","SegDelay","SoundKitID",
  // Ignored only because flipbook frame counts and particle file IDs must be zero.
  "TimePerFlipFrame","VariancePerFlipFrame","ParticleEmissionRateMultiplier","ParticleScaleMultiplier",
]);

// A channel uses the observed end. A one-shot uses the bolt's own lifetime.
// Only the first hop is unambiguous when WCL omits the chain target order.
export function beamStyle(chains:unknown,visual:unknown,proc:Row,channel:boolean,definitions?:unknown):BeamStyle|undefined {
  if (!row(chains) || !row(visual) || proc.type!==0 && proc.type!==12 ||
      !Array.isArray(proc.values) || proc.values.length!==4 || proc.rendererCompatible===false) return;
  const [id,count,held]=proc.values;
  if (![id,count].every(n=>Number.isSafeInteger(n) && n>0 && n<=0xffffffff) ||
      !Number.isSafeInteger(held) || held<0 || held>0xffffffff || !!held!==channel) return;
  const chain=chains[id];
  if (!row(chain) || !Array.isArray(chain.textureFileDataIDs)) return;
  const {halfWidth,avgSegLen,noiseScale,scrollPeriod}=chain, file=chain.textureFileDataIDs[0];
  const attachment=(row(visual.authored) ? visual.authored.MissileDestinationAttachment : undefined) ?? 34;
  if (!positive(halfWidth) || !positive(avgSegLen) || typeof noiseScale!=="number" ||
      !Number.isFinite(noiseScale) || noiseScale<0 || typeof scrollPeriod!=="number" ||
      !Number.isFinite(scrollPeriod) || !Number.isSafeInteger(file) || file<=0 ||
      typeof attachment!=="number" || !Number.isInteger(attachment) || attachment<0 || attachment>=65535) return;
  const style:BeamStyle={texture:"read:id:"+file,attachment,halfWidth,avgSegLen,noiseScale,scrollPeriod,strands:Math.min(count,3)};
  if (chain.rendererCompatible!==true) {
    const repeatLength=repeatedRibbon(definitions,chain,id,file);
    if (chain.rendererCompatible!==false || !repeatLength) return;
    style.repeatLength=repeatLength;
  }
  if(channel) return style;
  if(positive(chain.boltLifeMs) && Number.isSafeInteger(chain.boltLifeMs)) return {...style,lifeMs:chain.boltLifeMs};
}
