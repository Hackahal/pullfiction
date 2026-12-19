import { Vector3, Vector4 } from "three";

export const usesAO=(mode:string)=>mode==="occlusion"||mode==="atmosphere";

// Shared by all chapters in the single viewer. The vectors remain in the
// client's texture colour space and all positions/normals use WoW Z up.
export const lighting={
  fog:{value:new Vector4(0,0,0,0)},
  fullbright:{value:false},
  sunDirection:{value:new Vector3()},
  ambient:{value:new Vector3(0.45,0.52,0.65)},
  diffuse:{value:new Vector3(1,0.96,0.86)},
};

// LightData colours are display-space tints. Reserve room for the direct
// colour on horizontal surfaces instead of clipping ambient + sun per channel.
// The exposure limit is a renderer choice, not a decoded LightParams field.
export function outdoorExposure(ambient:Vector3,direct:Vector3,sun:Vector3,elevation:number){
  const strength=Math.min(1,Math.max(sun.x,sun.y,sun.z),Math.max(direct.x,direct.y,direct.z)*2);
  if(strength<=0||elevation<=0)return 0;
  const weight=strength*Math.min(1,elevation*4);
  ambient.multiplyScalar(1-.48*weight);
  let headroom=1.85;
  for(let i=0;i<3;i++){
    const channel=direct.getComponent(i)*elevation;
    if(channel>0)headroom=Math.min(headroom,(1-ambient.getComponent(i))/channel);
  }
  direct.multiplyScalar(1+weight*(headroom-1));
  return weight;
}

// Warm sun and cool sky partially neutralize one another when summed in
// texture space. Use their hue separation to restore midtone colour.
export function daylightChroma(ambient:Vector3,direct:Vector3){
  const a=Math.max(.001,ambient.x,ambient.y,ambient.z);
  const d=Math.max(.001,direct.x,direct.y,direct.z);
  const r=direct.x/d-ambient.x/a,g=direct.y/d-ambient.y/a,b=direct.z/d-ambient.z/a;
  return Math.min(.38,.4*(Math.max(r,g,b)-Math.min(r,g,b)));
}

// A clear outdoor profile has no distance fog ramp. Use its sky and
// ambient hues for the distant air, with the direct tint reserved for beams.
// Neutral and sunless profiles keep their original response.
export function daylightPalette(ambient:Vector3,direct:Vector3,sky:Vector3,weight:number,clear:number,out:Vector3){
  const contrast=daylightChroma(ambient,direct);
  const split=Math.min(1,contrast/.32)*weight*clear;
  out.copy(ambient);
  if(sky.lengthSq()>0)out.lerp(sky,.58*split);
  return split;
}

// Benilla daynight::sun_direction. This is the incoming light's opposite,
// which the shader dots with the normal. The sky's visible sun follows a
// different curve. LightData times are half-minutes since midnight.
export function towardSun(time:number,out=new Vector3()) {
  const phase=((time%1440)+1440)%1440/720;
  const phi=1.9198623+(2.2165682-1.9198623)*Math.abs(phase-1);
  const component=Math.sin(phi)*Math.SQRT1_2;
  return out.set(component,component,-Math.cos(phi));
}

export const vertexLight=`
  uniform bool fullbright;
  uniform vec3 ambient, diffuse, sunDirection;
  vec3 directLight(vec3 n) {
    return clamp(ambient + diffuse * max(0.,dot(n,sunDirection)),0.,1.);
  }`;
