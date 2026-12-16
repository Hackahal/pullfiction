// The outer window sizes the viewport. Each row keeps the same room
// for a portrait, a label and a secondary line, regardless of track count.
export const trackHeight=46;
export const trackPitch=trackHeight+4;
export function trackViewport(limit:number){
  return Math.max(1,Math.floor(limit/trackPitch))*trackPitch;
}
