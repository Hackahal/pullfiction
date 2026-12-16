import * as T from "three";
import {WorldMaterial} from "./draw-distance.ts";
import {eruptionWaves,type Vent} from "./onyxia.ts";
import type {Scene} from "./scene.ts";

// One draw for the whole room. Motion is evaluated from absolute
// replay time on the GPU, so loops and backward seeks need no warmup.
export function lavaEruptions(data:Pick<Scene,"map"|"units"|"cues"|"lavaHits">,vents:Vent[],scene:T.Scene){
  const waves=eruptionWaves(data,vents);
  if(!waves.length)return;
  const positions:number[]=[],uv:number[]=[],arc:number[]=[],life:number[]=[],indices:number[]=[];
  let seed=1297431;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const particles=5;
  for(const {x,y,z} of vents){
    const height=1.6+random()*2.2;
    for(let i=0;i<particles;i++){
      const glow=i===0,spark=i>2;
      const rise=glow?0:height*(spark?1.5:.65+.35*random());
      const size=glow?1.18:spark?.09+random()*.12:.38+random()*.30;
      const duration=glow?1.1:spark?.7+random()*.24:.48+random()*.23;
      // The fissure brightens just before the hot spray breaks the surface.
      const lag=glow?-.1:random()*.21;
      const dx=(random()-.5)*(spark?4:1.3),dy=(random()-.5)*(spark?4:1.3);
      const n=positions.length/3;
      for(const [u,v] of corners){
        positions.push(x,y,z+(glow?.85:.22));
        uv.push(u,v);
        arc.push(dx,dy,rise,size);
        life.push(lag,duration);
      }
      indices.push(n,n+1,n+2,n,n+2,n+3);
    }
  }
  const geometry=new T.BufferGeometry();
  const delay=new T.BufferAttribute(new Float32Array(positions.length/3),1);
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute("arc",new T.Float32BufferAttribute(arc,4));
  geometry.setAttribute("life",new T.Float32BufferAttribute(life,2));
  geometry.setAttribute("delay",delay);
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius+=8;
  const material=new WorldMaterial({defines:{ERUPTION:true},transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{tint:{value:new T.Vector3()}},
    vertexShader:`attribute vec4 arc;attribute vec2 life;attribute float delay;
      uniform vec3 tint;varying vec4 v;
      void main(){
        float t=clamp((tint.x-delay-life.x)/life.y,0.,1.);
        float glow=step(arc.z,0.);
        float a=smoothstep(0.,.09,t)*(1.-smoothstep(.42,1.,t));
        vec3 p=position+vec3(arc.xy*(t*(1.-glow)),arc.z*4.*t*(1.-t));
        vec4 eye=modelViewMatrix*vec4(p,1.);
        eye.xy+=uv*arc.w*min(1.,a*5.);
        gl_Position=projectionMatrix*eye;
        v=vec4(uv,a,glow);
      }`,
    fragmentShader:`varying vec4 v;
      void main(){
        float r=dot(v.xy,v.xy);
        float heat=1.-smoothstep(.01,.5,r);
        float edge=1.-smoothstep(.02,1.,r);
        vec3 color=mix(vec3(1.,.36*heat+.065,.07*heat),vec3(1.,.16,.01),v.w);
        gl_FragColor=vec4(color,edge*v.z*mix(.76,.22,v.w));
      }`});
  const mesh=new T.Mesh(geometry,material);
  mesh.name="Lava Eruption";
  mesh.visible=false;
  scene.add(mesh);
  let loaded:typeof waves[number]|undefined;
  return (time:number)=>{
    const wave=waves.findLast(w=>time>=w.start&&time<w.end);
    mesh.visible=!!wave;
    if(!wave)return;
    if(wave!==loaded){
      const stride=particles*4;
      wave.delays.forEach((value,i)=>delay.array.fill(value,i*stride,(i+1)*stride));
      delay.needsUpdate=true;
      loaded=wave;
    }
    material.uniforms.tint.value.x=(time-wave.start)/1000;
  };
}
