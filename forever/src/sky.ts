import * as T from "three";
import {rangeOf} from "./draw-distance.ts";
import { readTimeline } from "./animation.ts";
import { modelDraws, modelKey } from "./model-assets.ts";
import { readModel } from "./model.ts";
import type { Reader } from "./scene.ts";
import { readSkin } from "./skin.ts";
import { lighting as light, towardSun } from "./lighting.ts";
import type { Textures } from "./texture.ts";

type Catalog = {
  lights: { map:number; position:[number,number,number]; params:(number|null)[];
    falloffStart:number; falloffEnd:number }[];
  params: { id:number; skybox:number }[];
  samples: { param:number; time:number; colors:number[] }[];
  skyboxes: { id:number; fileDataID:number }[];
};

const interior=new T.Vector3(.008568,.011612,.0185);
const lighting = "catalog:lighting";
const updates = new WeakMap<T.Group,(t:number,camera:T.PerspectiveCamera)=>void>();
const bands = () => Array.from({length:8},()=>new T.Vector3());

// No weather or server clock in the replay. Use clear air and the shared
// fixed time of the map's static profiles, otherwise noon (half-minutes).
function profiles(map:number, read:Reader) {
  const data:Catalog = JSON.parse(new TextDecoder().decode(read(lighting)));
  const lights = data.lights.filter(l=>l.map===map && l.params[0]).map(l=>{
    const param = l.params[0];
    const skybox = data.params.find(p=>p.id===param)?.skybox;
    const file = skybox && data.skyboxes.find(b=>b.id===skybox);
    const rows = data.samples.filter(s=>s.param===param).sort((a,b)=>a.time-b.time);
    return { position:new T.Vector3(...l.position), start:l.falloffStart, end:l.falloffEnd,
      key:file && file.fileDataID ? modelKey(file) : undefined, rows, colors:bands(), distance:0 };
  });
  const fixed = new Set(lights.flatMap(l=>l.rows.length===1 ? [l.rows[0].time] : []));
  const time = fixed.size===1 ? [...fixed][0] : 1440;
  const rgb = (c:number)=>new T.Vector3((c>>>16)&255,(c>>>8)&255,c&255).divideScalar(255);
  for (const {rows,colors} of lights) {
    if (!rows.length) continue;
    const a=rows.findLast(r=>r.time<=time) ?? rows.at(-1)!;
    const b=rows.find(r=>r.time>time) ?? rows[0];
    const weight=a===b ? 0 : ((time-a.time+2880)%2880)/((b.time-a.time+2880)%2880);
    for(let i=0;i<8;i++) colors[i].copy(rgb(a.colors[i])).lerp(rgb(b.colors[i]),weight);
  }
  return { time,global:lights.find(l=>!l.position.lengthSq()), local:lights.filter(l=>l.position.lengthSq()),
    keys:new Set(lights.flatMap(l=>l.key ? [l.key] : [])) };
}

export function skyResources(map:number,read:Reader):string[] {
  const resources = new Set([lighting]);
  for (const key of profiles(map,read).keys) {
    resources.add(key);
    for (const draw of modelDraws(readModel(read(key)),{})) for (const k of draw.keys) resources.add(k);
  }
  return [...resources];
}

// Camera-pinned, unlit M2. Preserve each batch's own texture transform,
// including global-sequence periods independent of the model's clip.
function skybox(bytes:Uint8Array, load:Textures) {
  const rig = readSkin(bytes).spawn({scale:1},load);
  if (!rig) throw Error("Empty skybox");
  const {mesh}=rig;
  const {u,h,signed,table,track,select,sample,sequences}=readTimeline(bytes);
  const base=table(0x74,84), lookup=table(0xac,2), draws=table(table(0x4c,44)+32,24);
  const tracks=Array.from({length:u(0x74)},(_,i)=>{
    const p=base+84*i;
    return {move:track(p,12),rot:track(p+28,16),size:track(p+56,12),uv:new T.Matrix3()};
  });
  mesh.visible=false;
  // Opaque queue, before the world. The sky's own layers still blend with
  // each other in model order and never write depth.
  const bindings=modelDraws(readModel(bytes),{});
  mesh.material.forEach((m,i)=>{
    const slot=h(draws+24*bindings[i].index+22);
    const index=slot<u(0xac) ? signed(lookup+2*slot) : -1;
    if(index>=tracks.length) throw Error("Invalid sky UV transform");
    m.defines.SKY_UV=1;
    m.uniforms.skyUV={value:tracks[index]?.uv ?? new T.Matrix3()};
    m.transparent=false;
    m.depthWrite=m.depthTest=false;
    if(m.defines.BLEND===2) {
      m.blending=T.CustomBlending;
      m.blendSrc=T.SrcAlphaFactor;
      m.blendDst=T.OneMinusSrcAlphaFactor;
    }
  });
  const move=new T.Vector3(),rot=new T.Quaternion(),size=new T.Vector3(),matrix=new T.Matrix4();
  const id=sequences[0]?.id ?? 0;
  function animate(t:number, camera:T.PerspectiveCamera) {
    if(!select(id,t,t,0) || !rig!.animateVisual(id,t,t,camera.quaternion)) return false;
    for(const a of tracks) {
      move.set(0,0,0); rot.identity(); size.set(1,1,1);
      if(a.move) sample(a.move,move);
      if(a.rot) sample(a.rot,rot);
      if(a.size) sample(a.size,size);
      // The client transforms UV about (1/2,1/2) after translation.
      const e=matrix.compose(move,rot,size).elements, x=move.x-.5, y=move.y-.5;
      a.uv.set(e[0],e[4],.5+e[0]*x+e[4]*y, e[1],e[5],.5+e[1]*x+e[5]*y, 0,0,1);
    }
    return mesh.material.some(m=>m.visible);
  }
  return {mesh,animate};
}

export function sky(map:number,read:Reader,load:Textures):T.Group {
  const {time,global,local,keys}=profiles(map,read);
  const toward=towardSun(time);
  const group=new T.Group();
  group.renderOrder=-100;
  const colors=bands();
  const boxed={value:false};
  // LightData stops, zenith to fog. When a skybox replaces the dome, the
  // backdrop becomes the client's clear colour (fog), including below it.
  const material=new T.ShaderMaterial({
    uniforms:{stops:{value:colors.slice(2)},boxed}, side:T.BackSide, depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      uniform vec3 stops[6];
      uniform bool boxed;
      varying vec3 dir;
      void main(){
        float h=degrees(asin(clamp(normalize(dir).z,-1.,1.)));
        vec3 c=stops[5];
        if(!boxed && h>0.) {
          if(h<1.8) c=mix(c,stops[4],h/1.8);
          else if(h<3.7) c=mix(stops[4],stops[3],(h-1.8)/1.9);
          else if(h<9.8) c=mix(stops[3],stops[2],(h-3.7)/6.1);
          else if(h<16.8) c=mix(stops[2],stops[1],(h-9.8)/7.);
          else c=mix(stops[1],stops[0],(h-16.8)/73.2);
        }
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const dome=new T.Mesh(new T.SphereGeometry(1,24,16),material);
  dome.renderOrder=-1;
  dome.frustumCulled=false;
  group.add(dome);
  const boxes=new Map([...keys].map(key=>[key,skybox(read(key),load)]));
  for (const box of boxes.values()) group.add(box.mesh);
  const active:typeof local=[];
  updates.set(group,(t,camera)=>{
    group.position.copy(camera.position);
    active.length=0;
    let chosen=global;
    for(const l of local) {
      l.distance=l.position.distanceTo(camera.position);
      if(l.distance>l.end) continue;
      active.push(l);
      // The tightest containing sphere selects the authored sky model.
      if(chosen===global || !chosen || l.end<chosen.end) chosen=l;
    }
    for(let i=0;i<8;i++) global ? colors[i].copy(global.colors[i]) : colors[i].setScalar(0);
    if (!global) {
      colors[0].set(1,0.96,0.86);
      colors[1].set(0.45,0.52,0.65);
    }
    // Area colours blend farthest first, closest last.
    for(const l of active.sort((a,b)=>b.distance-a.distance)) {
      const w=l.distance>=l.end ? 0 : l.distance<=l.start ? 1 : (l.end-l.distance)/(l.end-l.start);
      for(let i=0;i<8;i++) colors[i].lerp(l.colors[i],w);
    }
    const fog=colors[7];
    if(chosen)light.fog.value.set(fog.x,fog.y,fog.z,rangeOf(camera));
    else light.fog.value.set(.008568,.011612,.0185,rangeOf(camera));
    light.diffuse.value.copy(colors[0]);
    light.ambient.value.copy(colors[1]);
    light.sunDirection.value.copy(toward);
    boxed.value=false;
    for (const [key,box] of boxes) {
      box.mesh.visible=key===chosen?.key && box.animate(t,camera);
      if (box.mesh.visible) boxed.value=true;
    }
    // The below-horizon dome is visible through cutaway dungeon floors
    // in high overhead shots. Fade just the backdrop, not the room light.
    if(map===3052||map===249){
      const blend=T.MathUtils.smoothstep(camera.matrixWorld.elements[10],.55,.88);
      colors[7].lerp(interior,blend);
    }
    dome.visible=!!chosen;
  });
  return group;
}

export function updateSky(group:T.Group,t:number,camera:T.PerspectiveCamera) {
  updates.get(group)?.(t,camera);
}
