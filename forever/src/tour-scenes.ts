

export type SparseRanges=Record<string,number[]>;

export function tourFiles(bytes:Uint8Array,blocks:readonly (readonly [string,number])[],ranges:SparseRanges={}){
  const files=new Map<string,Uint8Array>();
  let offset=0;
  for(const [key,n] of blocks){
    const spans=ranges[key];
    if(!spans){
      files.set(key,bytes.subarray(offset,offset+n));offset+=n;
      continue;
    }
    const model=new Uint8Array(n);
    for(let i=0;i<spans.length;i+=2){
      const size=spans[i+1];
      model.set(bytes.subarray(offset,offset+size),spans[i]);
      offset+=size;
    }
    files.set(key,model);
  }
  if(offset!==bytes.length)throw Error("Incomplete tour resources");
  return files;
}
// The offline exporter samples these same instants, including socket probes
// and cross-fades. Camera motion remains continuous between pose samples.
export const shots=[
  {id:3337,from:11350,to:17650},
  {id:251084,from:160500,to:166600},
  {id:3349,from:141000,to:149000},
] as const;
export const poseInterval=8;
export function shotTime(id:number,q:number,intro:number){
  const shot=shots.find(s=>s.id===id)!;
  const time=id===3337?12850+q*4800-intro*1500:shot.from+q*(shot.to-shot.from);
  return Math.min(shot.to,shot.from+Math.round((time-shot.from)/poseInterval)*poseInterval);
}
