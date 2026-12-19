import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import type { Textures } from "./texture.ts";
import { effectOpacity } from "./effect-opacity.ts";

type Material = {
  keys: string[];
  blend: number;
  flags: number;
  modern: number;
  txac: number;
  columns: number;
  rows: number;
  zoom: number[];
};

type Pass = Material & { priorityPlane: number };

// Only adjacent siblings on the same plane can share a draw. Keep opaque
// draws separate since Three orders those by material ID.
export function sameSpritePass(a:Pass,b:Pass){
  return a.blend>=2 && a.blend===b.blend && a.priorityPlane===b.priorityPlane &&
    ((a.flags^b.flags)&0x1020)===0 && ((a.modern^b.modern)&0x60000000)===0 &&
    a.txac===b.txac && a.columns===b.columns && a.rows===b.rows &&
    a.keys.length===b.keys.length && a.keys.every((k,i)=>b.keys[i]===k) &&
    a.zoom[0]===b.zoom[0] && a.zoom[1]===b.zoom[1];
}

// Each instance is a camera-facing head, a velocity streak or a local XY card.
// Expand after transforming the center so the host cannot rotate a head edge-on.
const vertexShader = `
  attribute vec3 center, trail;
  attribute vec4 dimensions, tint, scroll;
  attribute float cell;
  uniform vec2 grid, zoom;
  varying vec2 base;
  #ifdef TXAC
    varying vec2 spriteUV;
  #endif
  varying vec4 layers, color;
  varying float cutoff;
  void main() {
    vec4 p = modelViewMatrix * vec4(center, 1.);
    vec2 side = position.xy;
    vec2 radius = dimensions.xy;
    #ifdef SCALE_SIZE
      radius *= length(modelViewMatrix[0].xyz);
    #endif
    vec3 streak = mat3(modelViewMatrix) * trail;
    if (dot(streak.xy, streak.xy) > 0.00077) {
      p.xyz += streak * (side.x + 1.) * 0.5;
      p.xy += normalize(vec2(-streak.y, streak.x)) * radius.x * side.y;
    } else {
      float c = cos(dimensions.z), s = sin(dimensions.z);
      vec2 offset = mat2(c, s, -s, c) * (side * radius);
      #ifdef FLAT
        p.xyz += mat3(modelViewMatrix) * vec3(offset, 0.);
      #else
        p.xy += offset;
      #endif
    }
    vec2 corner = vec2(0.5 + 0.5 * side.x, 0.5 - 0.5 * side.y);
    base = (vec2(mod(cell, grid.x), floor(cell / grid.x)) + corner) / grid;
    #ifdef TXAC
      spriteUV = corner;
      layers = scroll;
    #else
      layers = scroll + corner.xyxy * zoom.xxyy;
    #endif
    color = tint;
    cutoff = dimensions.w;
    gl_Position = projectionMatrix * p;
  }
`;

// Forever 71346, FileDataID 2977197. Combined sprites supply raw quad UV
// and two layer offsets. Both texture gradients use the unwarped UV, so the
// angular seam does not produce a stripe at the coarsest mip level.
const fragmentShader = `
  #define PREMULTIPLY_ADD
  ${effectOpacity}
  uniform sampler2D primary, second, third;
  varying vec2 base;
  varying vec4 layers, color;
  varying float cutoff;
  #ifdef TXAC
    uniform vec2 zoom;
    varying vec2 spriteUV;
    vec2 sampleUV(int mode, float scale, vec2 offset) {
      if (mode == 0) return spriteUV;
      vec2 uv = spriteUV;
      if (mode == 1) {
        vec2 p = uv - 0.5;
        float radius = length(p);
        float angle = radius == 0. ? 0. : atan(p.y, p.x);
        uv = vec2(0.5 + angle / 6.28318530718, radius);
      }
      return uv * scale + offset;
    }
  #endif
  void main() {
    vec4 texel = texture2D(primary, base);
    #ifdef MULTI
      #ifdef TXAC
        vec2 dx = dFdx(spriteUV), dy = dFdy(spriteUV);
        texel *= textureGrad(second, sampleUV(SECOND_MODE, zoom.x, layers.xy), dx, dy);
        vec4 last = textureGrad(third, sampleUV(THIRD_MODE, zoom.y, layers.zw), dx, dy);
      #else
        texel *= texture2D(second, layers.xy);
        vec4 last = texture2D(third, layers.zw);
      #endif
      #ifdef THREE_COLORS
        texel.rgb *= last.rgb * 4.;
      #else
        texel.rgb *= 2.;
      #endif
      texel.a *= last.a * ALPHA_SCALE;
    #endif
    vec4 result = texel * color;
    if (texel.a < cutoff || min(texel.a, result.a) < THRESHOLD) discard;
    #if BLEND < 2
      result.a = 1.;
    #elif defined(MULTI) && BLEND == 7
      if (volume[0].w > 0.) {
        // 2977197 decodes the layer product before applying its gain.
        // ONE / ONE_MINUS_SRC_ALPHA keeps RGB independent of coverage.
        // Undo WorldMaterial's square without folding alpha into RGB.
        #ifdef THREE_COLORS
          const float gain = 4.;
        #else
          const float gain = 2.;
        #endif
        vec3 decoded = pow(max(result.rgb / gain, vec3(0.)), vec3(2.2));
        result = vec4(sqrt(decoded * gain), clamp(result.a, 0., 1.));
      }
    #elif BLEND == 3 || BLEND == 4
      #if defined(MULTI) && BLEND == 4
        if (volume[0].w > 0.) {
          // 2977197 linear path. Apply modulation after decoding RGB and
          // saturate the source alpha before additive blending. WorldMaterial
          // squares its input, so pass the square root of the contribution.
          #ifdef THREE_COLORS
            const float gain = 4.;
          #else
            const float gain = 2.;
          #endif
          vec3 linearRGB = pow(max(result.rgb / gain, vec3(0.)), vec3(2.2));
          result = vec4(sqrt(linearRGB * gain * clamp(result.a, 0., 1.)), 0.);
        } else
      #endif
      result = vec4(result.rgb * result.a, 0.);
    #endif
    gl_FragColor = fadeEffect(result);
  }
`;

// Select one packet layout per renderer and simulation lane. Validation
// keeps a second copy of the CPU center and velocity for the WebGL draw.
export type ParticleMode="cpu"|"compute"|"compare";
let mode:ParticleMode="cpu";
export function particleMode(next?:ParticleMode){
  if(next)mode=next;
  return mode;
}
export function spriteStride(kind:ParticleMode){return kind==="cpu"?19:kind==="compute"?25:39;}
export function sprites(m: Material, textures: Textures, limit: number, opacity=1) {
  const stride=spriteStride(mode);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const buffer = new T.InstancedInterleavedBuffer(new Float32Array(limit * stride), stride).setUsage(
    T.DynamicDrawUsage
  );
  for (const [name, size, offset] of [
    ["center", 3, 0],
    ["trail", 3, 3],
    ["dimensions", 4, 6],
    ["tint", 4, 10],
    ["scroll", 4, 14],
    ["cell", 1, 18],
  ] as const)
    geometry.setAttribute(name, new T.InterleavedBufferAttribute(buffer, size, offset));
  const { blend, flags, modern } = m;
  const [base, layer1, layer2] = m.keys.map((key) => textures(key, 3));
  const material = new WorldMaterial({
    vertexShader,
    fragmentShader,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      effectAlpha: { value: opacity },
      primary: { value: base },
      second: { value: layer1 },
      third: { value: layer2 },
      grid: { value: [m.columns, m.rows] },
      zoom: { value: m.zoom },
    },
    defines: {
      FLAT: !!(flags & 0x1000),
      SCALE_SIZE: !!(flags & 0x20) && !(flags & 0x1000),
      MULTI: m.keys.length === 3,
      TXAC: !!m.txac,
      SECOND_MODE: m.txac & 255,
      THIRD_MODE: m.txac >>> 8,
      THREE_COLORS: !!(modern & 0x40000000),
      ALPHA_SCALE: modern & 0x20000000 ? "4.0" : "2.0",
      BLEND: blend,
      THRESHOLD: blend === 0 ? "0.0" : (blend === 1 ? 128 : 1) / 255,
    },
    transparent: blend >= 2 || opacity<1,
    depthWrite: blend < 2,
    blending: blend < 3 ? T.NormalBlending : T.CustomBlending,
    blendSrc: blend === 5 || blend === 6 ? T.DstColorFactor : T.OneFactor,
    blendDst: blend === 5 ? T.ZeroFactor : blend === 6 ? T.SrcColorFactor : T.OneMinusSrcAlphaFactor,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.userData.effectStream="sprite";
  mesh.frustumCulled = false;
  geometry.instanceCount = 0;
  function finish(count: number) {
    mesh.visible = count > 0;
    geometry.instanceCount = count;
    if (count) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, count * stride);
      buffer.needsUpdate = true;
    }
  }
  return { mesh, finish, data: buffer.array, stride };
}
