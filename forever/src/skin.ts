import { modelUV } from "./model-uv.ts";
import {WorldMaterial} from "./draw-distance.ts";
import { modelView } from "./field-view.ts";
import * as T from "three";
import { readAnimation } from "./animation.ts";
import { readEffectData } from "./effect-data.ts";
import { modelDraws, skinPasses, type Surface } from "./model-assets.ts";
import { readModel, type ModelBatch } from "./model.ts";
import type { Textures } from "./texture.ts";
import { spellBillboard } from "./billboard.ts";
import { stride, upperBody } from "./stride.ts";
import { lighting } from "./lighting.ts";
import { effectOpacity } from "./effect-opacity.ts";

type Clip = { id: number; elapsed: number };
/** Age is measured in ms at the containing sample. A nested previous pose
 * describes the blend interrupted at that boundary, before applying yaw. */
export type PreviousPose = Clip & { upper?: Clip; age: number; previous?: PreviousPose };

// The outer age advances as the new transition plays. The clocks inside the
// interrupted state are fixed. Compare values, since callers may rebuild them.
function matches(a: PreviousPose, b: PreviousPose): boolean {
  return a.id === b.id && a.elapsed === b.elapsed &&
    a.upper?.id === b.upper?.id && a.upper?.elapsed === b.upper?.elapsed &&
    (!a.previous ? !b.previous : !!b.previous && a.previous.age === b.previous.age && matches(a.previous, b.previous));
}

function snapshot(p: PreviousPose): PreviousPose {
  return { id: p.id, elapsed: p.elapsed, age: p.age,
    upper: p.upper && {id: p.upper.id, elapsed: p.upper.elapsed},
    previous: p.previous && snapshot(p.previous) };
}

// Skinning matrices include inverse bind pivots. Recover the local transforms,
// interpolate each joint about its own pivot, then rebuild the hierarchy.
// Working from leaves to root keeps the original parents available in place.
function poseMixer(data: DataView, active: readonly number[]) {
  const start = data.getUint32(0x38, true);
  const parent = (i: number) => data.getInt16(start + 108*i + 8, true);
  const joints = active.map(i => {
    const p = start + 108*i + 96;
    const pivot = new T.Vector3(data.getFloat32(p, true), data.getFloat32(p+4, true), data.getFloat32(p+8, true));
    let depth = 0;
    for (let j = parent(i); j >= 0; j = parent(j)) depth++; // already validated by readAnimation
    return { i, pivot, depth, parent: parent(i), local: false };
  }).sort((a,b) => b.depth - a.depth || a.parent - b.parent);
  const oldParent = new T.Matrix4(), newParent = new T.Matrix4(), a = new T.Matrix4();
  const point = new T.Vector3(), target = new T.Vector3(), offset = new T.Vector3();
  const from = new T.Quaternion(), to = new T.Quaternion(), size = new T.Vector3(), end = new T.Vector3();
  return (before: T.Matrix4[], pose: T.Matrix4[], fraction: number) => {
    if (!fraction) {
      for (const i of active) pose[i].copy(before[i]);
      return;
    }
    let last = -1, local = false;
    for (const joint of joints) {
      const { i, parent, pivot } = joint;
      const b = pose[i];
      // Bind-only sockets inherit their parent's result with no local TRS.
      if (parent >= 0 && b.equals(pose[parent]) && before[i].equals(before[parent])) {
        b.identity();
        joint.local = true;
        continue;
      }
      if (last !== parent) {
        last = parent;
        local = parent >= 0 && !!before[parent].determinantAffine() && !!pose[parent].determinantAffine();
        if (local) {
          oldParent.copy(before[parent]).invert();
          newParent.copy(pose[parent]).invert();
        }
      }
      a.copy(before[i]);
      joint.local = local;
      if (local) {
        a.premultiply(oldParent);
        b.premultiply(newParent);
      }
      if (a.equals(b)) continue;
      if (!a.determinantAffine() || !b.determinantAffine()) {
        // A collapsed joint has no recoverable rotation. Preserve zero scale.
        for (let k = 0; k < 16; k++) b.elements[k] = T.MathUtils.lerp(a.elements[k], b.elements[k], fraction);
        continue;
      }
      a.decompose(point, from, size);
      b.decompose(target, to, end);
      point.copy(pivot).applyMatrix4(a).lerp(target.copy(pivot).applyMatrix4(b), fraction);
      from.slerp(to, fraction);
      size.lerp(end, fraction);
      offset.copy(pivot).multiply(size).applyQuaternion(from);
      b.compose(point.sub(offset), from, size);
    }
    for (let j = joints.length - 1; j >= 0; j--) {
      const { i, parent, local } = joints[j];
      if (local) pose[i].premultiply(pose[parent]);
    }
  };
}

// The instancer marks scenery after spawn, before compilation. Bare M2s
// used by spell kits and the sky never acquire an actor's material lighting.
const modelLight = `
  #if !defined(M2_UNLIT) && !defined(SKY_UV) && (defined(M2_SURFACE) || defined(DOODAD_INSTANCES))
    #define LIGHT_M2
    varying vec3 m2Normal;
  #endif
`;
const vertex = modelLight + `
  #include <skinning_pars_vertex>
  uniform float jointOffset;
  varying vec2 baseUV;
  varying vec2 secondUV;
  #ifdef EDGE_FADE
    varying float edgeFade;
  #endif
  attribute vec2 altUV;
  #ifdef DOODAD_INSTANCES
    #ifdef PLACEMENT_TABLE
      attribute uint placementID;
      uniform highp sampler2D placementTable;
    #else
      attribute mat4 placement;
    #endif
  #endif
  #ifdef GROUND_CONFORM
    uniform highp sampler2D groundOffsets;
    uniform float groundDiameter;
  #endif
  #ifdef SKY_UV
    uniform mat3 skyUV;
  #endif
  void main() {
    #ifdef USE_SKINNING
      vec4 joints = skinIndex + jointOffset;
      mat4 boneMatX = getBoneMatrix(joints.x);
      mat4 boneMatY = getBoneMatrix(joints.y);
      mat4 boneMatZ = getBoneMatrix(joints.z);
      mat4 boneMatW = getBoneMatrix(joints.w);
    #endif
    vec3 transformed = position;
    #include <skinning_vertex>
    #ifdef GROUND_CONFORM
      transformed.z += texture2D(groundOffsets, .5 + transformed.xy / groundDiameter * (16./17.)).r;
    #endif
    #ifdef DOODAD_INSTANCES
      #ifdef PLACEMENT_TABLE
        ivec2 at=ivec2(int(placementID & 255u)*4,int(placementID >> 8u));
        mat4 placement=mat4(texelFetch(placementTable,at,0),
                            texelFetch(placementTable,at+ivec2(1,0),0),
                            texelFetch(placementTable,at+ivec2(2,0),0),
                            texelFetch(placementTable,at+ivec2(3,0),0));
      #endif
      transformed = (placement * vec4(transformed, 1.)).xyz;
    #endif
    vec4 pos = modelViewMatrix * vec4(transformed, 1.);
    gl_Position = projectionMatrix * pos;
    baseUV = BASE_UV == 1 ? altUV : uv;
    #ifdef SKY_UV
      gl_Position.z = gl_Position.w;
      baseUV = (skyUV * vec3(baseUV, 1.)).xy;
    #endif
    #if defined(LIGHT_M2) || SECOND_UV == 65535 || defined(EDGE_FADE)
      vec3 objectNormal = normal;
      #include <skinnormal_vertex>
      #ifdef DOODAD_INSTANCES
        objectNormal = mat3(placement) * objectNormal;
      #endif
      vec3 n = normalMatrix * objectNormal;
      n *= inversesqrt(max(dot(n, n), 1e-20));
      #ifdef LIGHT_M2
        m2Normal = n * mat3(viewMatrix);
      #endif
    #endif
    #if SECOND_UV == 65535 || defined(EDGE_FADE)
      vec3 viewDir = normalize(pos.xyz);
    #endif
    #ifdef EDGE_FADE
      float facing = clamp(dot(-viewDir, n), 0., 1.);
      edgeFade = clamp(2.7 * facing * facing - 0.4, 0., 1.);
    #endif
    #if SECOND_UV == 65535
      vec3 reflected = reflect(viewDir, n);
      vec3 sphere = reflected + vec3(0., 0., 1.);
      secondUV = 0.5 + 0.5 * sphere.xy / max(length(sphere), 0.00001);
    #else
      secondUV = SECOND_UV == 1 ? altUV : uv;
    #endif
  }
`;

// Benilla lighting/sh.rs, the closed form of the Model2 order-2 sun lobe.
// The back side of a two-sided face still uses the authored normal. Clamp
// the total, since the lobe itself has a small negative region.
const fragment = modelLight + `
  uniform float objectOpacity;
  ${effectOpacity}
  #ifdef LIGHT_M2
    uniform bool fullbright;
    uniform vec3 ambient, diffuse, sunDirection;
    vec3 surfaceLight() {
      if (fullbright) return vec3(1.);
      vec3 n = m2Normal * inversesqrt(max(dot(m2Normal,m2Normal),1e-20));
      float mu = dot(n,sunDirection);
      float lobe = (4. / 17.) * (0.375 + mu * (2. + 1.875 * mu));
      return clamp(ambient + diffuse * lobe, 0., 1.);
    }
  #endif
  varying vec2 baseUV;
  varying vec2 secondUV;
  #ifdef EDGE_FADE
    varying float edgeFade;
  #endif
  uniform sampler2D primary;
  uniform sampler2D secondary;
  #if OP == 29
    uniform mat3 firstUV, otherUV;
  #endif
  #if OP == 27 || OP == 29
    uniform sampler2D tertiary;
  #endif
  #if OP == 27 || OP == 22 || OP == 25
    uniform float glowWeight;
  #endif
  uniform vec3 tint;
  uniform float opacity;
  #if OP == 21 && BLEND == 7
    uniform float tintAlpha;
  #endif
  void main() {
    #if OP == 29
      vec4 a = texture2D(primary, (firstUV * vec3(baseUV, 1.)).xy);
      vec4 b = texture2D(secondary, (otherUV * vec3(secondUV, 1.)).xy);
      a *= 2. * b;
      // The scrolling layers supply detail, the fixed mask supplies
      // coverage. 4x is an approximation of the observed opaque footprint.
      a.a = min(1.,4. * texture2D(tertiary, baseUV).a);
    #else
      vec4 a = texture2D(primary, baseUV);
    #endif
    vec3 specular = vec3(0.);
    #if SECOND_UV >= 0 && OP != 29
      vec4 b = texture2D(secondary, secondUV);
      #if OP == 19 || OP == 27
        a.rgb *= mix(2. * b.rgb, vec3(1.), a.a);
        a.a = 1.;
        #if OP == 27
          vec4 glow = texture2D(tertiary, baseUV);
          specular = glow.rgb * glow.a * glowWeight;
        #endif
      #elif OP == 20
        specular = b.rgb * b.a * (1. - a.a);
        a.a = 1.;
      #elif OP == 6 || OP == 14 || OP == 21
        specular = b.rgb * b.a;
        #if OP != 21
          a.a = 1.;
        #endif
      #elif OP == 22 || OP == 25
        specular = b.rgb * b.a * glowWeight;
        #if OP == 22
          a.a = 1.;
        #endif
      #elif OP == 13 || OP == 17
        a.rgb *= b.rgb;
        #if OP == 17
          a.a = b.a;
        #else
          a.a = 1.;
        #endif
      #elif OP == 11 || OP == 12
        specular = b.rgb;
        #if OP == 11
          a.a += b.a;
        #endif
      #elif OP == 8
        a *= 2. * b;
      #elif OP == 9 || OP == 16
        a.rgb *= 2. * b.rgb;
        #if OP == 16
          a.a = 1.;
        #endif
      #elif OP == 10 || OP == 26
        a *= b;
      #endif
    #endif
    #ifdef EDGE_FADE
      a.a *= edgeFade;
    #endif
    #ifdef GRASS_COVERAGE
      float width = max(fwidth(a.a),1./255.);
      a.a = smoothstep(.50196-.5*width,.50196+.5*width,a.a);
      if (a.a <= 0.) discard;
    #elif BLEND == 1
      if (a.a < 0.50196) discard;
    #endif
    #if BLEND < 2 && !defined(GRASS_COVERAGE)
      a.a = 1.;
    #endif
    vec3 albedo = a.rgb * tint;
    #ifdef LIGHT_M2
      albedo *= surfaceLight();
    #endif
    gl_FragColor = fadeEffect(vec4(albedo + specular, a.a * opacity));
    #if OP == 21 && BLEND == 7
      gl_FragColor.rgb *= tintAlpha * objectOpacity;
    #endif
    gl_FragColor.a *= objectOpacity;
  }
`;

// PFM1 retains the modern shader. Benilla m2_batches::classic_stage1_combine
// selects the pixel preset separately from the framebuffer blend. Fixed IDs
// use a table, packed IDs encode the two operations independently of UV flags.
// wow.export ShaderMapper entries 33 and 34 select EdgeFade vertex
// variants with Mod_Mod2x and Mod respectively, independent of blend.
const fixed = new Map([[0x8000,19],[0x8001,6],[0x8002,20],[0x8004,21],[0x800a,22],[0x800e,25],[0x8015,26],[0x8021,8]]);
const packed = new Map([[0,13],[1,17],[6,16],[7,14],[9,17],[14,16],[15,14],[16,10],[17,10],[19,11],[20,8],[22,9],[23,12],[25,10],[27,11],[28,8]]);
export function modelOperation(shader:number, layers:number) {
  if (layers===1) return shader===0x8013 ? 28 : [0,16,144,0x8022].includes(shader) ? 0 : undefined;
  if (layers===2) return shader & 0x8000 ? fixed.get(shader) : packed.get(shader & 255);
  if (layers===3 && shader===0x8003) return 27;
  if (layers===3 && shader===0x4014) return 29;
}

export function supportsBatch(batch: ModelBatch) {
  return batch.blend<=7 && modelOperation(batch.shader,batch.layers.length)!==undefined;
}

function material(batch: ModelBatch, keys: string[], textures: Textures, alpha: number, surface: boolean) {
  const { flags, blend, layers, shader } = batch;
  const operation = modelOperation(shader,layers.length);
  if (blend>7 || operation===undefined)
    throw Error("Unsupported model shader " + shader + ", blend " + blend);
  return new WorldMaterial({
    defines: { OP: operation, BLEND: blend, BASE_UV: layers[0].uv, SECOND_UV: layers[1]?.uv ?? -1,
      EDGE_FADE:[0x8013,0x8015,0x8021,0x8022].includes(shader),
      M2_SURFACE:surface, M2_UNLIT:!!(flags & 1) || blend===5 || blend===6 },
    uniforms: {
      ...lighting,
      jointOffset:{value:0},objectOpacity:{value:1},
      primary: { value: textures(keys[0], layers[0].flags) },
      secondary: { value: keys.length > 1 ? textures(keys[1], layers[1].flags) : null },
      ...((operation===27 || operation===29) && {tertiary:{value:textures(keys[2],layers[2].flags)}}),
      ...([22,25,27].includes(operation) && {glowWeight:{value:1}}),
      ...(operation===21 && blend===7 && {tintAlpha:{value:1}}),
      tint: { value: new T.Color() }, opacity: { value: 1 }, effectAlpha:{value:alpha/255},
    },
    vertexShader: vertex, fragmentShader: fragment,
    side: flags & 4 ? T.DoubleSide : T.FrontSide, forceSinglePass: true,
    transparent: blend >= 2 || alpha < 255, depthWrite: !(flags & 16), depthTest: !(flags & 8),
    blending: blend === 4 ? T.AdditiveBlending : blend >= 3 ? T.CustomBlending : T.NormalBlending,
    blendSrc: blend === 5 || blend === 6 ? T.DstColorFactor : T.OneFactor,
    blendDst: blend === 5 ? T.ZeroFactor : blend === 6 ? T.SrcColorFactor :
      blend === 7 ? T.OneMinusSrcAlphaFactor : T.OneFactor,
  });
}

// These bones already store the final skinning matrices. All bind inverses
// are identity, so Three's usual matrix product per bone is redundant.
export type VisualClip={keys:Float32Array;ms:number;count:number;now:number;eye:T.Quaternion};
let visualBackend:"compute"|"compare"|undefined;
export function gpuVisuals(mode?:"compute"|"compare"){visualBackend=mode;}
export const visualClips=new WeakMap<T.Skeleton,VisualClip>();
class Palette extends T.Skeleton {
  serial=-1;
  start=0;
  dirty=true;
  override update() {
    if (!this.dirty) return;
    const {bones,boneMatrices,boneTexture}=this;
    const out=boneMatrices!;
    for(let i=0;i<bones.length;i++){
      const m=bones[i].matrixWorld.elements,j=i*16;
      // Affine pose matrices always end in the row [0,0,0,1].
      out[j]=m[0];out[j+1]=m[1];out[j+2]=m[2];out[j+3]=0;
      out[j+4]=m[4];out[j+5]=m[5];out[j+6]=m[6];out[j+7]=0;
      out[j+8]=m[8];out[j+9]=m[9];out[j+10]=m[10];out[j+11]=0;
      out[j+12]=m[12];out[j+13]=m[13];out[j+14]=m[14];out[j+15]=1;
    }
    if (boneTexture && this.serial===-1) boneTexture.needsUpdate=true;
    this.dirty=false;
  }
}

// Stream the visible combat palettes in a few contiguous uploads. A shared
// pose occupies one range even if many meshes reference it. Repack
// each frame so seeks, gear swaps and invisible rigs never reserve space.
// World props, portraits and large standalone rigs use Three's normal path.
export function combatPalette(){
  const pages:T.DataTexture[]=[];
  const max=4096; // 512 x 32 RGBA32F texels, four per matrix
  let page=0,base=0,frame=0;
  function begin(){
    frame++;
    page=0;base=0;
  }
  function submit(node:T.Object3D){
    if(!(node instanceof T.SkinnedMesh))return;
    const rig=node.skeleton;
    if(!(rig instanceof Palette)||rig.bones.length>max)return;
    if(rig.serial!==frame){
      if(base+rig.bones.length>max){base=0;page++;}
      const texture=pages[page]??=new T.DataTexture(new Float32Array(max*16),512,max/128,T.RGBAFormat,T.FloatType);
      if(!base)texture.needsUpdate=true;
      rig.serial=frame;
      rig.start=base;
      rig.boneTexture=texture;
      rig.update();
      texture.image.data!.set(rig.boneMatrices!,base*16);
      base+=rig.bones.length;
    }
    for(const material of node.material)material.uniforms.jointOffset.value=rig.start;
  }
  return {begin,submit,dispose(){for(const page of pages)page.dispose();}};
}

export function readSkin(bytes: Uint8Array, probeSlots?: ReadonlySet<number>, resources?: ReadonlySet<string>) {
  const model = readModel(bytes);
  const fx = readEffectData(bytes,probeSlots);
  const required = probeSlots ? fx.socketBones : undefined;
  const animation = readAnimation(bytes, required);
  let socketSampler:ReturnType<typeof readAnimation>|undefined;
  const data = modelView(bytes);
  const records = data.getUint32(0x20, true);
  const sequences = animation.sequences.map((s, i) => ({
    ...s, blendMs: data.getUint32(records + 68*i + 0x20, true),
  }));
  // Use one origin-centered envelope across all clips. Include the
  // bind mesh and every authored box, even during interrupted blends.
  let envelope:number|undefined;
  function visualRadius(geometry:T.BufferGeometry){
    if(envelope!==undefined)return envelope;
    geometry.computeBoundingSphere();
    const bind=geometry.boundingSphere!;
    let r=bind.center.length()+bind.radius;
    function expand(offset:number){
      const extent=(i:number)=>Math.max(Math.abs(data.getFloat32(offset+i,true)),Math.abs(data.getFloat32(offset+12+i,true)));
      r=Math.max(r,Math.hypot(extent(0),extent(4),extent(8)),data.getFloat32(offset+24,true));
    }
    expand(0xb4);
    for(let i=0;i<sequences.length;i++)expand(records+i*68+36);
    return envelope=Number.isFinite(r)&&r>0?r*1.15+.5:Infinity;
  }
  const blendMs = (id: number) => sequences.find(s => s.id === id && !s.variation)?.blendMs ?? 0;
  let mix: ReturnType<typeof poseMixer> | undefined;
  const cameraDependent=hasBillboards();
  function hasBillboards() {
    const start = data.getUint32(0x38, true);
    for (let i = 0; i < animation.boneCount; i++) {
      if (data.getUint32(start + 108*i + 4, true) & 0x78) return true;
    }
    return false;
  }
  const billboard = spellBillboard(bytes, model);
  const steer = stride(bytes), overlay = upperBody(bytes);
  let action: ReturnType<typeof readAnimation> | undefined;
  const attributes = {
    position: new T.BufferAttribute(model.positions, 3), normal: new T.BufferAttribute(model.normals, 3),
    uv: new T.BufferAttribute(model.uvs[0], 2), altUV: new T.BufferAttribute(model.uvs[1], 2),
    skinIndex: new T.BufferAttribute(model.boneIndices, 4), skinWeight: new T.BufferAttribute(model.boneWeights, 4, true),
  };
  const index = new T.BufferAttribute(model.indices, 1);
  function spawn(display: Surface & { scale: number; alpha?: number; displayID?: number; world?: boolean },
                 textures: Textures) {
    const geometry = new T.BufferGeometry();
    for (const [name, buffer] of Object.entries(attributes)) geometry.setAttribute(name, buffer);
    const selected = modelDraws(model, display);
    if (!selected.length) return;
    // Actors and equipment only. Effects, sky and world meshes have
    // individual batch observers, UV animations or geometry consumers.
    const passes=display.displayID!==undefined&&!probeSlots ? skinPasses(model.indices,selected,fx.sameTracks) : undefined;
    geometry.setIndex(passes&&passes.indices!==model.indices?new T.BufferAttribute(passes.indices,1):index);
    const draws=passes?.draws??selected;
    const materials = draws.map(({ batch, keys }, i) => {
      geometry.addGroup(batch.start, batch.count, i);
      // Chapters prepared before projected masks listed only the two detail
      // textures. Use the original packed shader for these chapters.
      if (batch.shader===0x4014 && keys.length===3 && resources && !resources.has(keys[2])) {
        batch={...batch,layers:batch.layers.slice(0,2)};
        keys=keys.slice(0,2);
      }
      return material(batch, keys, textures, display.alpha ?? 255, display.displayID !== undefined || !!display.world);
    });
    let uv:ReturnType<typeof modelUV>|undefined;
    for (const [i,m] of materials.entries()) if (m.defines.OP===29) {
      uv??=modelUV(bytes);
      m.uniforms.firstUV={value:uv.binding(draws[i].index)};
      m.uniforms.otherUV={value:uv.binding(draws[i].index,1)};
    }
    const animated=draws.flatMap((draw,i)=>fx.dynamic.includes(draw.index)?[i]:[]);
    const mesh = new T.SkinnedMesh(geometry, materials);
    // Draw the projection before its mist and any transparent model at
    // the same landing. A pooled mesh's creation order can vary on seek.
    if (uv) {
      mesh.renderOrder=-1;
      const priority=(i=0)=>materials[i].defines.OP===29 ? 0 : 1;
      geometry.groups.sort((a,b)=>priority(a.materialIndex)-priority(b.materialIndex));
    }
    if(visualBackend&&!probeSlots)mesh.userData.visualRadius=visualRadius(geometry);
    // M2 colors and the packed RGB multiplier use the same normalized
    // channels. The material tint feeds ordinary GL, multi-draw and WebGPU.
    let actorRGB=0xffffff, multiplier:T.Color|undefined;
    function setActorTint(rgb=0xffffff) {
      if (actorRGB===rgb) return;
      actorRGB=rgb;
      multiplier ??= new T.Color();
      multiplier.setRGB((rgb>>>16)/255, ((rgb>>>8)&255)/255, (rgb&255)/255);
      // Static batches may skip sampling altogether. Animated ones are
      // recomputed from their original tracks on the following animate().
      for (const m of materials) m.uniforms.tint.value.copy(multiplier);
    }
    // Only the entering/leaving rigs use blending. Restore each batch's
    // authored alpha and render queue on completion, including after a seek.
    let visibility=1;
    function setVisibility(value=1){
      if(value===visibility)return;
      visibility=value;
      const alpha=display.alpha??255;
      for(let i=0;i<materials.length;i++){
        const m=materials[i];
        m.uniforms.effectAlpha.value=alpha/255*value;
        m.transparent=value<1||alpha<255||draws[i].batch.blend>=2;
      }
    }
    const bones = Array.from({ length: animation.boneCount }, () => new T.Bone());
    const matrices = bones.map(b => b.matrixWorld);
    // Only the final socket transforms cross the worker boundary for
    // unblended GPU clips. Ancestors stay in the simulation worker.
    const sockets=Array.from(new Set(fx.socketBones),i=>matrices[i]);
    // pose() already computes model-space matrices including parents and inverse
    // pivots. The actor transform is applied once by the mesh, outside the rig.
    mesh.bindMode = T.DetachedBindMode;
    const palette=new Palette(bones,bones.map(() => new T.Matrix4()));
    mesh.bind(palette,new T.Matrix4());
    mesh.frustumCulled = false;
    mesh.scale.setScalar(display.scale);
    // Both samplers reuse scratch storage. Consume sockets for this instance
    // immediately after animate(), before animating another copy of this skin.
    let pose: ReturnType<typeof animation.pose>;
    let frame: ReturnType<typeof fx.sample>;
    function attachment(slot: number, out: T.Matrix4) {
      return pose && frame?.attachment(slot, pose, out);
    }
    function masked(base: T.Matrix4[], upper: Clip, now: number, camera: T.Quaternion) {
      action ??= readAnimation(bytes, required);
      const arms = action.pose(upper.id, upper.elapsed, now, 0, camera);
      if (arms) overlay(base, arms);
    }
    // One lazy buffer per interrupted rig. The inner sample finishes before
    // the outer one reuses this buffer. Camera-dependent joints and global
    // animation clocks must match even when the local clip clocks are equal.
    let saved: { at: number; state: PreviousPose; camera: T.Quaternion; joints: T.Matrix4[] } | undefined;
    function interrupted(state: PreviousPose, at: number, camera: T.Quaternion): T.Matrix4[] | undefined {
      if (saved && saved.at === at && (!cameraDependent || saved.camera.equals(camera)) &&
          matches(state, saved.state)) return saved.joints;
      const joints = sample(state.id, state.elapsed, at, camera, state.upper, state.previous);
      if (!joints) return;
      const buffer = saved?.joints ?? joints.map(() => new T.Matrix4());
      for (const i of animation.active) buffer[i].copy(joints[i]);
      saved = {at, state: snapshot(state), camera: camera.clone(), joints: buffer};
      return buffer;
    }
    function sample(id: number, elapsed: number, now: number, camera: T.Quaternion,
                    upper?: Clip, previous?: PreviousPose): T.Matrix4[] | undefined {
      let current: T.Matrix4[] | undefined, source: T.Matrix4[] | undefined;
      let fraction = 1;
      if (previous && previous.age >= 0) {
        // Benilla's masked one-shot releases over a fixed 150 ms. Other
        // transitions are timed by the incoming sequence's packed blendTime.
        const duration = previous.upper && !upper ? 150 :
          blendMs(upper && (upper.id !== previous.upper?.id || id === previous.id) ? upper.id : id);
        if (previous.age < duration) {
          if (previous.previous) {
            source = interrupted(previous, now - previous.age, camera);
          } else {
            const before = animation.pose(previous.id, previous.elapsed, now, 0, camera);
            if (before) {
              // A masked attack transition shares the gait clock on both sides.
              if (previous.id === id && previous.elapsed === elapsed) current = before;
              for (const i of animation.active) matrices[i].copy(before[i]);
              if (previous.upper) masked(matrices, previous.upper, now, camera);
              source = matrices;
            }
          }
          fraction = previous.age / duration;
        }
      }
      current ??= animation.pose(id, elapsed, now, 0, camera);
      if (!current) return;
      if (upper) masked(current, upper, now, camera);
      if (source) {
        mix ??= poseMixer(data, animation.active);
        mix(source, current, fraction);
      }
      return current;
    }
    let stableClip:number|undefined;
    function animate(id: number, elapsed: number, now: number, camera: T.Quaternion,
                     twist = 0, upper?: Clip, previous?: PreviousPose) {
      // Reuse only this instance's immutable palette. The shared animation
      // sampler may have been used by a different instance in between.
      const plain=!probeSlots && !twist && !upper && !previous;
      // Only a rig with no animated bindings or attachment visibility
      // can skip advancing the material/sockets timeline entirely.
      if(plain&&!uv&&stableClip===id&&!animated.length&&!fx.socketBones.length){pose=matrices;return true;}
      if (!animateMaterials(id,elapsed,now)) return false;
      if (plain && stableClip===id) { pose=matrices; return true; }
      stableClip=undefined;
      // Write an uninterrupted pose straight into the rig. Blends still
      // need the previous pose in this buffer until mixing is complete.
      pose = previous || probeSlots ? sample(id, elapsed, now, camera, upper, previous)
        : animation.pose(id,elapsed,now,0,camera,matrices);
      if (pose && pose===matrices && upper) masked(pose,upper,now,camera);
      if (!pose) return false;
      if (twist) steer(pose, twist);
      if (probeSlots) return true;
      if(pose!==matrices) for (let i = 0; i < matrices.length; i++) matrices[i].copy(pose[i]);
      palette.dirty=true;
      if (plain && animation.stable) stableClip=id;
      return true;
    }
    // Import into the live palette so attachments, held gear, raycasts
    // and nameplates all see the same full precision pose as local playback.
    function restore(id:number,elapsed:number,now:number) {
      stableClip=undefined;
      pose=matrices;
      palette.dirty=true;
      return animateMaterials(id,elapsed,now);
    }
    // A clip is evaluated once per palette, even when shared between batches.
    function animateVisual(id:number,elapsed:number,now:number,eye:T.Quaternion){
      if(!visualBackend)return animate(id,elapsed,now,eye);
      const clip=animation.gpuClip(id,elapsed,now);
      if(!clip)return false;
      const old=visualClips.get(palette);
      if(old){old.keys=clip.keys;old.ms=clip.ms;old.now=now;old.count=clip.count;old.eye.copy(eye);}
      else visualClips.set(palette,{...clip,now,eye:eye.clone()});
      return visualBackend==="compare"?animate(id,elapsed,now,eye):animateMaterials(id,elapsed,now);
    }
    // A single unblended actor clip needs no full-pose packet. Animation
    // workers send the final sockets. A camera change can require resampling.
    // The compare renderer keeps an independent complete CPU reference.
    function animateActor(id:number,ms:number,now:number,eye:T.Quaternion,imported=false){
      stableClip=undefined;
      if(visualBackend){
        if(!animateVisual(id,ms,now,eye))return false;
        if(visualBackend==="compare")return true;
      }else if(!animateMaterials(id,ms,now))return false;
      if(imported){pose=matrices;return true;}
      socketSampler??=readAnimation(bytes,fx.socketBones);
      pose=socketSampler.pose(id,ms,now,0,eye,matrices);
      return !!pose;
    }
    function clearVisual(){visualClips.delete(palette);}
    let staticMaterialClip:number|undefined;
    const staticMaterial=!animated.length&&!fx.socketBones.length;
    function animateMaterials(id:number,elapsed:number,now:number) {
      if(uv && !uv.animate(id,elapsed,now))return false;
      if(staticMaterialClip===id && Number.isFinite(elapsed) && Number.isFinite(now))return true;
      frame = fx.sample(id,elapsed,now);
      if (!frame) { staticMaterialClip=undefined; return false; }
      if(staticMaterial)staticMaterialClip=id;
      if (probeSlots) return true;
      for (const i of animated) {
        const { color, opacity, weights, tintAlpha, hasSecondWeight } = frame.batches[draws[i].index];
        const m = materials[i], u = m.uniforms;
        u.tint.value.copy(color);
        if (multiplier) u.tint.value.multiply(multiplier);
        u.opacity.value = opacity;
        if (u.glowWeight) u.glowWeight.value = weights[1] ?? 1;
        if (u.tintAlpha) {
          // Mod_AddAlpha with ONE, ONE_MINUS_SRC_ALPHA still adds RGB at
          // zero coverage. Only a live, separately bound second layer can
          // keep this pass open. The mesh tint fades both RGB and coverage.
          u.tintAlpha.value = tintAlpha;
          m.visible = tintAlpha > 0 && (opacity > 0 ||
            (weights[0] === 0 && hasSecondWeight && weights[1] > 0));
        } else m.visible = opacity > 0;
      }
      return true;
    }
    const boundsHeight=Math.max(0,data.getFloat32(0xc8,true)-data.getFloat32(0xbc,true));
    return { mesh, animate, animateVisual, animateActor, clearVisual, restore, matrices, sockets, animateMaterials, setVisibility, setActorTint, globalBones:animation.globalBones, cameraDependent, sequences, blendMs, attachment, boundsHeight, billboard,
      batchIndices: draws.map(draw=>draw.index) };
  }
  return { spawn, sequences };
}
