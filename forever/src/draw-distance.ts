import * as T from "three";
import {lighting} from "./lighting.ts";

export const fogWidth=100, defaultRange=240, unlimited=65536;

// Keep 60 clear yards behind the orbit pivot at long zoom. The flight
// pivot is an inferred focus and can jump to a distant object in one frame.
export function drawDistance(zoom:number,fly=false,base=defaultRange){
  return fly?base:Math.max(base,zoom+60+fogWidth);
}
export function setViewRange(camera:T.PerspectiveCamera,near:number,far:number){
  if(camera.near===near&&camera.far===far)return;
  camera.near=near;
  camera.far=far;
  camera.updateProjectionMatrix();
}
export function rangeOf(camera:T.Camera){
  return camera instanceof T.PerspectiveCamera&&camera.far<unlimited ? camera.far : 0;
}

// Additive and multiplicative surfaces approach the neutral colour for
// their blend equation. Tinting them like solid terrain would brighten fog.
export function fogBlend(m:T.Material){
  if(m.blending===T.AdditiveBlending)return "add";
  if(m.blending!==T.CustomBlending)return "solid";
  if(m.blendSrc===T.DstColorFactor)return m.blendDst===T.SrcColorFactor?"double":"multiply";
  return m.blendSrc===T.OneFactor||m.blendDst===T.OneFactor?"add":"solid";
}

// WebGL uses the same camera-space radius as WebGPU. Wrap the final clip
// position so batched combat shaders and individual meshes agree.
export class WorldMaterial extends T.ShaderMaterial{
  override customProgramCacheKey(){return this.defines.SKY_UV?"sky":"range-"+fogBlend(this);}
  override onBeforeCompile(shader:Parameters<T.ShaderMaterial["onBeforeCompile"]>[0],_renderer:T.WebGLRenderer){
    if(this.defines.SKY_UV)return;
    const blend=fogBlend(this);
    shader.uniforms.zoneFog=lighting.fog;
    const wrap=(source:string)=>source.replace(/void\s+main\s*\(/,"void surfaceMain(");
    shader.vertexShader=`varying vec3 sight;
      ${wrap(shader.vertexShader)}
      void main(){
        surfaceMain();
        sight=projectionMatrix[2].w==0. ? vec3(0.) :
          vec3(gl_Position.x/projectionMatrix[0].x,gl_Position.y/projectionMatrix[1].y,gl_Position.w);
      }`;
    shader.fragmentShader=`varying vec3 sight;
      uniform vec4 zoneFog;
      ${wrap(shader.fragmentShader)}
      void main(){
        surfaceMain();
        if(zoneFog.w>0.){
          float r=length(sight);
          if(r>=zoneFog.w)discard;
          float amount=smoothstep(zoneFog.w-${fogWidth}.,zoneFog.w,r);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,${blend==="solid"?"zoneFog.rgb":blend==="add"?"vec3(0.)":blend==="double"?"vec3(.5)":"vec3(1.)"},amount);
          ${blend==="add"?"gl_FragColor.a*=1.-amount;":""}
        }
      }`;
  }
}
