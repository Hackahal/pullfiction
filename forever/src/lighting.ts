import { Vector3, Vector4 } from "three";

// Shared by all chapters in the single viewer. The vectors remain in the
// client's texture colour space and all positions/normals use WoW Z up.
export const lighting={
  fog:{value:new Vector4(0,0,0,0)},
  fullbright:{value:false},
  sunDirection:{value:new Vector3()},
  ambient:{value:new Vector3(0.45,0.52,0.65)},
  diffuse:{value:new Vector3(1,0.96,0.86)},
};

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
