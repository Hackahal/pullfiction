import {solarRow} from "./atmosphere.ts";

// Direction-space clouds keep a continuous horizon with no cube seams.
export function cloudNoise(gpu:boolean){
  const v=gpu?"let":"vec2",vec=gpu?"vec2f":"vec2";
  return `
    ${gpu?"fn skyHash(p:vec2f)->f32{":"float skyHash(vec2 p){"}
      ${gpu?"var":"vec3"} q=fract(p.xyx*.1031);
      q+=${gpu?"vec3f":"vec3"}(dot(q,q.yzx+${gpu?"vec3f":"vec3"}(33.33)));
      return fract((q.x+q.y)*q.z);
    }
    ${gpu?"fn skyNoise(p:vec2f)->f32{":"float skyNoise(vec2 p){"}
      ${v} a=floor(p);
      ${v} t=fract(p);
      ${v} w=t*t*(${vec}(3.)-2.*t);
      return mix(mix(skyHash(a),skyHash(a+${vec}(1.,0.)),w.x),
        mix(skyHash(a+${vec}(0.,1.)),skyHash(a+${vec}(1.)),w.x),w.y);
    }`;
}

export function solarSky(gpu:boolean){
  const v=gpu?"let":"vec3",vec=gpu?"vec3f":"vec3",f=gpu?"let":"float";
  return `
    if(volume[0].w>0.&&${gpu?"u.a.x==0.":"!boxed"}&&h>0.){
      ${v} skyRay=normalize(${gpu?"i.a.xyz":"dir"});
      ${gpu?"let":"vec4"} sun=volume[${solarRow}];
      ${gpu?"let":"vec4"} cloudLight=${gpu?"u.b":"cloud"};
      ${v} cloudBase=${gpu?"u.a.yzw":"cloudAmbient"};
      ${f} distanceSun=length(skyRay-${gpu?"u.light.xyz":"sunDirection"});
      ${f} corona=exp(-distanceSun*6.);
      ${f} disc=1.-smoothstep(.021,.024,distanceSun);
      ${f} horizon=smoothstep(0.,.09,skyRay.z);
      c+=sun.xyz*horizon*((.17+sun.w*.27)*corona+.27*exp(-distanceSun*29.));
      c=mix(c,sun.xyz*1.65,disc*horizon*min(1.,length(sun.xyz)));
      if(cloudLight.w>0.){
        ${gpu?"let":"vec2"} plane=skyRay.xy*(3.2/(.14+skyRay.z))+${gpu?"vec2f(u.c.w,0.)":"vec2(drift,0.)"};
        ${f} wisps=.55*skyNoise(plane)+.26*skyNoise(plane*2.15)+.13*skyNoise(plane*4.4)+.06*skyNoise(plane*9.);
        ${f} cover=smoothstep(.56,.81,wisps+.55*(cloudLight.w-.5));
        ${v} tint=mix(c,cloudBase,.32)+cloudLight.xyz*(.16+corona*(1.-cover*.68));
        c=mix(c,tint,horizon*cover*min(.86,cloudLight.w*1.6));
      }
    }`;
}
