import * as T from "three";
import type {Scene} from "./scene.ts";
import {WorldMaterial} from "./draw-distance.ts";
import {stageGround} from "./stage.ts";

// Wind 277865 reports its emitter and heading, even when it has just
// one sample. The 71346 pack lacks 6067035. Reconstruct the airflow
// over the actual floor instead of rotating a screen-space overlay.
export function windFields(data:Pick<Scene,"units"|"cues">){
  return data.units.flatMap(u=>{
    if(u.entry!==277865)return [];
    const sample=u.track.samples[0];
    const cue=data.cues.find(c=>c.id===u.id&&c.instance===u.instance&&c.spell===1335354&&c.kind==="cast");
    if(!cue||sample?.facing==null)return [];
    return [{x:sample.x,y:sample.y,yaw:sample.facing,start:cue.t,end:cue.t+5000}];
  });
}
export function stillwind(data:Scene,scene:T.Scene){
  const fields=windFields(data);
  if(!fields.length)return;
  const ground=stageGround(data.floor);
  const surfaces=new Map<string,T.Mesh<T.BufferGeometry,WorldMaterial>>();
  const waves=fields.map(f=>{
    const key=[f.x,f.y,f.yaw].join();
    let mesh=surfaces.get(key);
    if(!mesh){
      const positions:number[]=[],uv:number[]=[],idx:number[]=[];
      const cos=Math.cos(f.yaw),sin=Math.sin(f.yaw);
      // Narrow curved ribbons. UV.x measures distance downwind, UV.y
      // spans the ribbon. Gaps in the floor break both sides of a strip.
      for(let j=0;j<68;j++){
        let linked=false;
        for(let i=0;i<=55;i++){
          const a=i*2,b=(j-33.5)*1.25+Math.sin(.21*i+j)*.5;
          const x=f.x+cos*a-sin*b,y=f.y+sin*a+cos*b,z=ground(x,y);
          if(z===undefined){linked=false;continue;}
          const n=positions.length/3;
          for(const side of [-1,1]){
            positions.push(x-f.x-side*sin*.21,y-f.y+side*cos*.21,z+.52+.16*Math.cos(j+.4*i));
            uv.push(a/25+j*.618,side);
          }
          if(linked)idx.push(n-2,n-1,n,n,n-1,n+1);
          linked=true;
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
      g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
      g.setIndex(idx);
      const material=new WorldMaterial({defines:{GUST:true},transparent:true,side:T.DoubleSide,depthWrite:false,
        uniforms:{opacity:{value:0},tint:{value:new T.Vector3()}},
        vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec2 v;uniform vec3 tint;uniform float opacity;
          void main(){
            float d=fract(v.x-tint.x);
            float a=smoothstep(.15,.55,d)*(1.-smoothstep(.55,.65,d));
            gl_FragColor=vec4(.59,.86,1.,a*(1.-abs(v.y))*opacity);
          }`});
      mesh=new T.Mesh(g,material);mesh.position.set(f.x,f.y,0);
      mesh.name="Howling Wind";mesh.visible=false;
      scene.add(mesh);surfaces.set(key,mesh);
    }
    return {...f,mesh};
  });
  return (time:number)=>{
    for(const mesh of surfaces.values())mesh.visible=false;
    for(const {start,end,mesh} of waves)if(time>=start&&time<end){
      mesh.visible=true;
      const u=mesh.material.uniforms;
      u.tint.value.x=(time-start)/1100;
      u.opacity.value=.62*Math.min(1,(time-start)/350,(end-time)/550);
    }
  };
}
