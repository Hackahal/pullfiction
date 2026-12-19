// Percentages relative to the map lighting and the original 16 vegetation picks.
export const tuning={
  vegetation:["Ground cover",0,300,25,300],
  bloom:["Bloom",0,200,5,100],
  bounce:["Indirect light",0,200,5,100],
  detail:["Surface detail",0,200,5,100],
  sunlight:["Sunlight",0,200,5,100],
  ambient:["Ambient light",0,200,5,100],
  colour:["Colour intensity",0,180,5,100],
  lamps:["Static lights",0,250,5,100],
  spells:["Spell light",0,300,5,100],
  shadows:["World shadows",0,100,5,100],
  actors:["Character shadows",0,100,5,100],
  softness:["Sun shadow softness",25,200,5,100],
  fog:["Fog density",0,250,5,100],
  mist:["Local mist",0,250,5,100],
  shafts:["Sunshafts",0,300,5,100],
  drift:["Fog movement",0,200,5,100],
} as const;
export type Option=keyof typeof tuning;
export type Graphics=Readonly<Record<Option,number>>;
export const options=Object.keys(tuning) as Option[];
export function normalizeGraphics(input:unknown):Graphics{
  const result={} as Record<Option,number>;
  for(const key of options){
    const [,lo,hi,step,fallback]=tuning[key];
    const value=(input as Partial<Graphics>|null)?.[key];
    result[key]=typeof value==="number"&&Number.isFinite(value)?
      Math.min(hi,Math.max(lo,Math.round(value/step)*step)):fallback;
  }
  return result;
}
export const defaults=normalizeGraphics(null);
export let graphics=defaults;
export function setGraphics(value:Graphics){graphics=value;}
