import {radiance} from "./radiance.ts";
import * as T from "three";
import {solarSky,cloudNoise} from "./sky-shader.ts";
import {shadowShader} from "./shadow-shader.ts";
import {applyFog,fogShader} from "./froxels.ts";
import {terrainDaylight,tuningBase,fogReach,volumeRows,volumeShader} from "./atmosphere.ts";
import {fogBlend,fogWidth} from "./draw-distance.ts";

// Draw records occupy two 256-byte alignment units. All transforms that carry
// world translations are rebased in double precision before the upload.
export const drawWords=128;
export const globals=`
struct Draw {
  projection:mat4x4f, mv:mat4x4f, model:mat4x4f, view:mat4x4f,
  normal:mat3x3f, light:vec4f, ambient:vec4f, diffuse:vec4f,
  a:vec4f, b:vec4f, c:vec4f, d:vec4f, e:vec4f, f:vec4f, g:vec4f, h:vec4f, pad:vec4f, args:vec4f
}
@group(0) @binding(0) var<storage,read> draws:array<Draw>;
var<private> u:Draw;
@group(0) @binding(1) var<storage,read> poses:array<mat4x4f>;
@group(0) @binding(2) var<storage,read> stream:array<f32>;
@group(0) @binding(3) var<storage,read> placements:array<mat4x4f>;
@group(0) @binding(4) var<uniform> volume:array<vec4f,${volumeRows}>;
${shadowShader(true)}
${cloudNoise(true)}
${fogShader(true)}
struct Out {
  @builtin(position) pos:vec4f, @location(4) @interpolate(flat) slot:u32,
  @location(5) sight:vec3f,
  @location(0) a:vec4f, @location(1) b:vec4f, @location(2) c:vec4f, @location(3) d:vec4f
}
fn direct(n:vec3f)->vec3f {
  return saturate(u.ambient.xyz+u.diffuse.xyz*max(0.,dot(n,u.light.xyz)));
}
fn linear(m:mat4x4f)->mat3x3f {return mat3x3f(m[0].xyz,m[1].xyz,m[2].xyz);}
fn v4(i:u32)->vec4f {return vec4f(stream[i],stream[i+1],stream[i+2],stream[i+3]);}
`;

type Def=T.ShaderMaterial["defines"];
function fade(d:Def,premult=false){
  const b=d.BLEND;
  return `
  let intensity=u.b.x;
  ${d.PLAN_PREVIEW?`
    let stripe=smoothstep(.28,.48,abs(fract((i.pos.x+u.args.w-i.pos.y)/11.)-.5));
    ${b===5||b===6?`
      let neutral=${b===5?"1.0":".5"};
      rgb=vec3f(neutral)-max(0.,neutral-min(min(rgb.r,rgb.g),rgb.b))*vec3f(1.,.24,.35)*(1.-.24*stripe);`:
      "rgb=max(max(rgb.r,rgb.g),rgb.b)*mix(vec3f(.12,1.,.85),vec3f(.64,1.,.96),stripe*.67);"}`:""}
  ${b===5||b===6?`rgb=mix(vec3f(${b===5?"1.":".5"}),rgb,intensity);`:
    b===3||b===7||premult&&b===4?"rgb*=intensity;":""}
  return vec4f(rgb,alpha*intensity*u.b.y);`;
}
function skinOp(op:number){
  switch(op){
    case 19:case 27:return `rgb*=mix(2.*s.rgb,vec3f(1.),alpha);alpha=1.;${op===27?"let glow=textureSample(t2,s2,i.a.xy);shine=glow.rgb*glow.a*u.b.z;":""}`;
    case 20:return "shine=s.rgb*s.a*(1.-alpha);alpha=1.;";
    case 6:case 14:case 21:return "shine=s.rgb*s.a;"+(op===21?"":"alpha=1.;");
    case 22:case 25:return "shine=s.rgb*s.a*u.b.z;"+(op===22?"alpha=1.;":"");
    case 13:case 17:return "rgb*=s.rgb;alpha="+(op===17?"s.a;":"1.;");
    case 11:case 12:return "shine=s.rgb;"+(op===11?"alpha+=s.a;":"");
    case 8:return "rgb*=2.*s.rgb;alpha*=2.*s.a;";
    case 29:return "rgb*=2.*s.rgb;alpha=saturate(4.*textureSample(t2,s2,i.c.xy).a);";
    case 9:case 16:return "rgb*=2.*s.rgb;"+(op===16?"alpha=1.;":"");
    case 10:case 26:return "rgb*=s.rgb;alpha*=s.a;";
    default:throw Error("Unknown WebGPU M2 operation "+op);
  }
}

export function program(m:T.ShaderMaterial){
  const d=m.defines as Def & Record<"OP"|"SECOND_UV"|"BLEND"|"MATERIAL"|"PATH"|"SECOND_MODE"|"THIRD_MODE",number>, uniform=m.uniforms;
  let inputs="position3",images:string[]=[],vert="",frag="",extra="";
  if(d.ERUPTION){
    inputs+=" uv2 arc4 life2 delay1";
    vert=`let t=saturate((u.a.x-delay-life.x)/life.y);
      let glow=step(arc.z,0.);
      let a=smoothstep(0.,.09,t)*(1.-smoothstep(.42,1.,t));
      let p=position+vec3f(arc.xy*(t*(1.-glow)),arc.z*4.*t*(1.-t));
      let eye=u.mv*vec4f(p,1.)+vec4f(uv*arc.w*min(1.,a*5.),0.,0.);
      o.pos=u.projection*eye;
      o.a=vec4f(uv,a,glow);`;
    frag=`let r=dot(i.a.xy,i.a.xy);
      let heat=1.-smoothstep(.01,.5,r);
      let edge=1.-smoothstep(.02,1.,r);
      let color=mix(vec3f(1.,.36*heat+.065,.07*heat),vec3f(1.,.16,.01),i.a.w);
      return vec4f(color,edge*i.a.z*mix(.76,.22,i.a.w));`;
  }else if(d.GUST){
    inputs+=" uv2";vert="o.a=vec4f(uv,0.,0.);";
    frag=`let d=fract(i.a.x-u.a.x);
      let a=smoothstep(.15,.55,d)*(1.-smoothstep(.55,.65,d));
      return vec4f(.59,.86,1.,a*(1.-abs(i.a.y))*u.a.w);`;
  }else if(d.OP!==undefined){
    const lit=!d.M2_UNLIT&&!d.SKY_UV&&(d.M2_SURFACE||d.DOODAD_INSTANCES);
    inputs+=" normal3 uv2 altUV2 skinIndex4 skinWeight4";
    images=["primary"];
    if(d.SECOND_UV>=0)images.push("secondary");
    if(d.OP===27||d.OP===29)images.push("tertiary");
    const ground=images.length;
    if(d.GROUND_CONFORM)images.push("groundOffsets");
    vert=`
      let j=vec4u(skinIndex)+vec4u(u32(u.args.x));
      let skin=poses[j.x]*skinWeight.x+poses[j.y]*skinWeight.y+poses[j.z]*skinWeight.z+poses[j.w]*skinWeight.w;
      var p=vec4f((skin*vec4f(position,1.)).xyz,1.);
      var n=linear(skin)*normal;
      ${d.GROUND_CONFORM?`p.z+=textureSampleLevel(t${ground},s${ground},.5+p.xy/u.b.w*(16./17.),0.).r;`:""}
      ${d.DOODAD_INSTANCES?`
        let k=u32(u.args.y)+inst;let b=u32(u.args.y)+inst*16;
        let place=${d.PLACEMENT_TABLE?"placements[u32(u.args.z)+bitcast<u32>(stream[k])]":
        "mat4x4f(v4(b),v4(b+4),v4(b+8),v4(b+12))"};
        p=place*p;n=linear(place)*n;`:""}
      let eye=u.mv*p;
      o.pos=u.projection*eye;
      var base=${d.BASE_UV===1?"altUV":"uv"};
      ${d.SKY_UV?"o.pos.z=o.pos.w;base=(mat3x3f(u.c.xyz,u.d.xyz,u.e.xyz)*vec3f(base,1.)).xy;":""}
      n=u.normal*n;n*=inverseSqrt(max(dot(n,n),1e-20));
      var other=${d.SECOND_UV===1?"altUV":"uv"};
      ${d.SECOND_UV===65535?"let sphere=reflect(normalize(eye.xyz),n)+vec3f(0.,0.,1.);other=.5+.5*sphere.xy/max(length(sphere),.00001);":""}
      ${d.OP===29?`o.c=vec4f(base,0.,0.);
        base=(mat3x3f(u.c.xyz,u.d.xyz,u.e.xyz)*vec3f(base,1.)).xy;
        other=(mat3x3f(u.f.xyz,u.g.xyz,u.h.xyz)*vec3f(other,1.)).xy;`:""}
      o.a=vec4f(base,other);
      o.b=vec4f(n*linear(u.view),1.);
      ${d.EDGE_FADE?"let facing=saturate(dot(-normalize(eye.xyz),n));o.b.w=saturate(2.7*facing*facing-.4);":""}`;
    frag=`
      let t=textureSample(t0,s0,i.a.xy);
      var rgb=t.rgb;var alpha=t.a;var shine=vec3f(0.);
      ${d.SECOND_UV>=0?"let s=textureSample(t1,s1,i.a.zw);"+skinOp(d.OP):""}
      alpha*=i.b.w;
      ${d.GRASS_COVERAGE?`let w=max(fwidth(alpha),1./255.);
        alpha=smoothstep(.50196-.5*w,.50196+.5*w,alpha);if(alpha<=0.){discard;}`:
        (d.BLEND===1?"if(alpha<.50196){discard;}":"")+(d.BLEND<2?"alpha=1.;":"")}
      rgb*=u.a.rgb;
      ${lit?`if(u.light.w==0.){
        let n=i.b.xyz*inverseSqrt(max(dot(i.b.xyz,i.b.xyz),1e-20));
        let mu=dot(n,u.light.xyz);
        rgb*=saturate(u.ambient.xyz+u.diffuse.xyz*((4./17.)*(.375+mu*(2.+1.875*mu))));
      }`:""}
      rgb+=shine;alpha*=u.a.w;
      ${d.OP===21&&d.BLEND===7?"rgb*=u.b.z*u.b.y;":""}
      ${fade(d)}`;
  }else if(d.MATERIAL!==undefined){
    inputs+=" normal3 uv2"+(d.BAKED?" bake4":"")+(d.LOCAL_LIGHTS?" roomLight3":"")+(d.LAYERED?" layerUV2 mask4":"");
    images=["primary"];
    if(d.LAYERED||d.REFLECTIVE)images.push("secondary");
    if(d.REFLECTIVE&&d.MATERIAL===7)images.push("reflection");
    vert=`
      var light=vec3f(1.);
      ${d.UNLIT?"":`if(u.light.w==0.){
        light=direct(normalize(linear(u.model)*normal));
        ${d.LOCAL_LIGHTS?(d.INTERIOR?"light=u.ambient.xyz;":"")+"light=saturate(light+roomLight);":""}
        ${d.BAKED?(d.INTERIOR&&!d.LOCAL_LIGHTS?"light=saturate(bake.bgr*(1.+4.*bake.a));":
        "if(any(bake.rgb<vec3f(.99999))){light=saturate(light+bake.bgr);}"): ""}
      }`}
      o.b=vec4f(light,1.);o.a=vec4f(uv,0.,0.);
      ${d.REFLECTIVE?"o.a=vec4f(uv,reflect(normalize((u.mv*vec4f(position,1.)).xyz),normalize(u.normal*normal)).xy);":""}
      ${d.LAYERED?"o.c=vec4f(layerUV,mask.a,1.);":""}`;
    frag=`
      let t=textureSample(t0,s0,i.a.xy);var rgb=t.rgb;var alpha=t.a;
      ${d.LAYERED?`let s=textureSample(t1,s1,i.c.xy);
      ${d.MATERIAL===6?"rgb=mix(rgb,s.rgb,s.a*(1.-i.c.z));":d.MATERIAL===9?"rgb+=s.rgb*s.a*i.c.z;":
        "let surface=mix(s,t,i.c.z);rgb=surface.rgb;"+(d.REFLECTIVE&&d.MATERIAL===7?"rgb+=rgb*surface.a*textureSample(t2,s2,i.a.zw).rgb;":"")}`:
        d.REFLECTIVE&&d.MATERIAL===5?"rgb+=rgb*alpha*textureSample(t1,s1,i.a.zw).rgb;":""}
      ${[4,5,13].includes(d.MATERIAL)?"alpha=1.;":""}
      if(i.pos.z<u.a.x){discard;}
      ${d.BLEND===1?"if(alpha<.5){discard;}":""}
      return vec4f(rgb*i.b.rgb,${d.BLEND<2?"1.":"alpha"}*u.b.y);`;
  }else if(uniform.layers){
    const n=uniform.layers.value.length,w=uniform.weights.value.length;
    inputs+=" normal3 uvw3 tint3";
    images=[...Array.from({length:n},(_,i)=>"layers:"+i),...Array.from({length:w},(_,i)=>"weights:"+i)];
    if(d.BAKED_MASK)images.push("shade");
    vert=`o.a=vec4f(uvw,1.);o.b=vec4f(select(tint*direct(normal),tint,u.light.w>0.),1.);
      var d2=1600.;
      for(var j=0;j<i32(u.c.x);j++){
        let delta=position-v4(u32(u.c.w)+u32(j)*4u).xyz;
        d2=min(d2,dot(delta,delta));
      }
      o.c=vec4f(position.xy,sqrt(d2),0.);`;
    frag=`
      let coord=i.a.xy*8.;let z=i32(round(i.a.z));
      let base=textureSample(t0,s0,coord).rgb;var rgb=base;
      ${Array.from({length:w},(_,i)=>`let a${i}=textureSample(t${i+n},s${i+n},i.a.xy,z);`).join("")}
      ${Array.from({length:n-1},(_,i)=>`rgb+=(textureSample(t${i+1},s${i+1},coord).rgb-base)*a${i>>2}[${i%4}];`).join("")}
      ${d.BAKED_MASK?`let shadow=textureSample(t${n+w},s${n+w},i.a.xy,z).r;
      if(u.light.w==0.){rgb*=1.-.3*shadow;}`:""}
      let grain=textureSample(t0,s0,coord*3.93).rgb;
      let local=textureSampleBias(t0,s0,coord*3.93,2.4).rgb;
      rgb*=1.+clamp(dot(grain-local,vec3f(.3,.55,.15)),-.18,.18)*.75*volume[${tuningBase-1}].w*volume[0].w;
      ${terrainDaylight(true)}
      if(u.c.x>=0.){
        let p=i.c.xy;
        let t=u.c.y;
        let wisps=sin(dot(p,vec2f(.21,.17))+t*.38+sin(p.y*.38-t*.26))
                 *cos(dot(p,vec2f(-.15,.22))-t*.21)+.35*sin(p.x*.62+p.y*.46+t*.52);
        let edge=smoothstep(u.c.z-3.,u.c.z+4.,i.c.z+wisps*.95);
        let light=dot(rgb,vec3f(.3,.55,.15));
        let haze=vec3f(.16,.23,.27)+vec3f(light*.42+wisps*.043);
        rgb=mix(rgb,haze,edge*.76);
      }
      return vec4f(rgb,1.);`;
  }else if(uniform.grid){
    images=d.MULTI?["primary","second","third"]:["primary"];
    vert=`
      let k=u32(u.args.y)+u32(stream[u32(u.pad.y)+inst])*u32(u.args.z);
      let center=v4(k).xyz;let tail=v4(k+3).xyz;
      let dims=v4(k+6);let cell=stream[k+18];
      let side=position.xy;var p=(u.mv*vec4f(center,1.)).xyz;
      let size=dims.xy${d.SCALE_SIZE?"*length(u.mv[0].xyz)":""};
      let streak=linear(u.mv)*tail;
      if(dot(streak.xy,streak.xy)>.00077){
        p+=streak*(side.x+1.)*.5+vec3f(normalize(vec2f(-streak.y,streak.x))*size.x*side.y,0.);
      }else{
        let c=cos(dims.z);let s=sin(dims.z);
        let offset=mat2x2f(c,s,-s,c)*(side*size);
        p+=${d.FLAT?"linear(u.mv)*":""}vec3f(offset,0.);
      }
      let corner=.5+vec2f(.5,-.5)*side;
      o.pos=u.projection*vec4f(p,1.);
      o.a=vec4f((vec2f(cell%u.c.x,floor(cell/u.c.x))+corner)/u.c.xy,corner);
      o.b=v4(k+10);o.c=v4(k+14)${d.TXAC?"":"+corner.xyxy*u.c.zzww"};
      o.d.x=dims.w;`;
    const layer=(idx:number,mode:number)=>{
      const uv=idx===1?"xy":"zw",scale=idx===1?"z":"w";
      if(!d.TXAC)return `textureSample(t${idx},s${idx},i.c.${uv})`;
      const coords=mode===0?"i.a.zw":(mode===1?"polar(i.a.zw)":"i.a.zw")+".xy*u.c."+scale+"+i.c."+uv;
      return `textureSampleGrad(t${idx},s${idx},${coords},dpdx(i.a.zw),dpdy(i.a.zw))`;
    };
    if(d.TXAC)extra=`fn polar(q:vec2f)->vec2f {
      let p=q-.5;let r=length(p);
      return vec2f(.5+select(atan2(p.y,p.x),0.,r==0.)/6.28318530718,r);
    }`;
    frag=`
      var t=textureSample(t0,s0,i.a.xy);
      ${d.MULTI?`t*=${layer(1,d.SECOND_MODE)};
        let other=${layer(2,d.THIRD_MODE)};
        t*=vec4f(${d.THREE_COLORS?"other.rgb*4.":"vec3f(2.)"},other.a*${d.ALPHA_SCALE});`:""}
      var rgb=t.rgb*i.b.rgb;var alpha=t.a*i.b.a;
      if(t.a<i.d.x||min(t.a,alpha)<${d.THRESHOLD}){discard;}
      ${d.MULTI&&d.BLEND===7?`
        if(volume[0].w>0.){
          let gain=${d.THREE_COLORS?"4.":"2."};
          let decoded=pow(max(rgb/gain,vec3f(0.)),vec3f(2.2));
          rgb=sqrt(decoded*gain);
          alpha=saturate(alpha);
        }`:d.MULTI&&d.BLEND===4?`
        if(volume[0].w>0.){
          let gain=${d.THREE_COLORS?"4.":"2."};
          let linearRGB=pow(max(rgb/gain,vec3f(0.)),vec3f(2.2));
          rgb=sqrt(linearRGB*gain*saturate(alpha));
        }else{rgb*=alpha;}
        alpha=0.;`:d.BLEND<2?"alpha=1.;":d.BLEND===3||d.BLEND===4?"rgb*=alpha;alpha=0.;":""}
      ${fade(d,true)}`;
  }else if(uniform.image){
    images=["image"];inputs+=" uv2";vert="o.a=vec4f(uv,0.,0.);";
    frag=uniform.tint?`
      let t=textureSample(t0,s0,i.a.xy)*u.a;var rgb=t.rgb;var alpha=t.a;
      ${d.BLEND===1?"if(alpha<224./255.){discard;}":""}
      ${d.BLEND<2?"alpha=1.;":d.BLEND===3||d.BLEND===4?"rgb*=alpha;alpha=0.;":""}
      ${fade(d,true)}`:"return textureSample(t0,s0,i.a.xy);";
  }else if(uniform.stops){
    vert="o.pos.z=o.pos.w;o.a=vec4f(position,1.);";
    frag=`let h=degrees(asin(clamp(normalize(i.a.xyz).z,-1.,1.)));var c=u.h.xyz;
      if(u.a.x==0.&&h>0.){
        if(h<1.8){c=mix(c,u.g.xyz,h/1.8);}
        else if(h<3.7){c=mix(u.g.xyz,u.f.xyz,(h-1.8)/1.9);}
        else if(h<9.8){c=mix(u.f.xyz,u.e.xyz,(h-3.7)/6.1);}
        else if(h<16.8){c=mix(u.e.xyz,u.d.xyz,(h-9.8)/7.);}
        else{c=mix(u.d.xyz,u.c.xyz,(h-16.8)/73.2);}
      }
      ${solarSky(true)}
      return vec4f(c,1.);`;
  }else if(uniform.disc){
    images=["disc"];inputs+=" projection4";vert="o.a=projection;";
    frag=`let mask=textureSample(t0,s0,i.a.xy);
      if(any(i.a.xyz<vec3f(0.))||any(i.a.xyz>vec3f(1.))){discard;}
      let ramp=min(1.,6.*min(i.a.z,1.-i.a.z));
      return vec4f(mix(vec3f(1.),mask.rgb,mask.a*i.a.w*ramp),1.);`;
  }else if(uniform.shallow){
    // Match liquid.ts. The model translation here is relative to the eye,
    // while u.e.xyw retains the world origin for the two tiled textures.
    images=["sheet"];inputs+=" uv2 depth1";vert="o.a=vec4f(uv,depth,0.);";
    if(d.PATH===3){
      frag="return vec4f(textureSample(t0,s0,i.a.xy).rgb,1.);";
    }else{
      images.push("ripples","shore","spectrum");
      inputs+=" swell1";
      vert+=`o.b=vec4f(linear(u.model)*position+u.e.xyw,0.);
        o.c=-(u.model*vec4f(position,1.));
        let sea=textureSampleLevel(t3,s3,o.b.xy/67.+vec2f(-2.,1.)*u.e.z,0.)-.5;
        let wind=textureSampleLevel(t3,s3,o.b.yx/83.+vec2f(1.,-1.)*u.e.z,0.)-.5;
        let roll=textureSampleLevel(t3,s3,o.b.xy/184.+vec2f(0.,-1.)*u.e.z,0.)-.5;
        let chop=clamp(.4+roll.a+.65*wind.a,.1,.8);
        o.d=vec4f(swell*(.46*sea.rg+.27*wind.gr+.13*roll.rg),
          swell*(.68*sea.b+.43*wind.b+.35*roll.b),chop);
        o.c.z-=o.d.z;
        o.pos=u.projection*(u.mv*vec4f(position.xy,position.z+o.d.z,1.));`;
      frag=`let detail=textureSample(t0,s0,i.a.xy);
        let swatch=mix(u.c,u.d,i.a.z);
        let wave=i.b.xy/10.;
        let drift=u.e.z;
        let a=textureSample(t3,s3,wave+vec2f(drift,2.*drift)).rg-.5;
        let b=textureSample(t3,s3,wave.yx*2.37+vec2f(-3.*drift,drift)).gr-.5;
        let turn=mat2x2f(.8,.6,-.6,.8);
        let fine=textureSample(t1,s1,turn*wave*1.35+vec2f(4.*drift,-2.*drift)).rg-.5;
        let ripplesXY=(.28+.44*i.d.w)*a+.27*b+.22*(fine*turn);
        let n=normalize(vec3f(i.d.xy+ripplesXY,1.));
        let v=normalize(i.c.xyz);
        let ray=reflect(-v,n);
        let edge=1.-saturate(abs(dot(n,v)));
        let fresnel=.12+.80*edge*edge*edge;
        let origin=(i.b.xy-u.f.xy)*u.f.w;
        let height=i.b.z-u.f.z;
        var bank=0.;
        if(u.f.w>0. && v.z>0. && v.z<.82){
          var dist=.6;
          for(var j=0;j<11;j++){
            let uv=origin+ray.xy*(dist*u.f.w);
            let z=textureSampleLevel(t2,s2,uv,0.).r*31.875;
            let gap=z-height-dist*max(.025,ray.z);
            bank=max(bank,smoothstep(-.05,.35+.085*dist,gap)*(1.-smoothstep(25.,60.,dist)));
            dist*=1.51;
          }
        }
        ${d.PATH===2?`let base=u.d.rgb;
          let alpha=saturate(swatch.a+detail.a);`:`let base=swatch.rgb;
          let alpha=swatch.a;`}
        bank*=1.-smoothstep(.58,.82,v.z);
        let body=(mix(base,vec3f(.025,.29,.30),.58)+.26*detail.rgb)*(1.+.65*i.d.z+dot(i.d.xy,u.light.xy));
        let horizon=mix(vec3f(.64,.86,.92),vec3f(u.ambient.w,u.diffuse.w,u.pad.z),.38);
        let sky=mix(horizon,vec3f(.24,.51,.66),smoothstep(0.,.68,ray.z));
        let reflected=mix(sky,body*.74,bank*.86);
        let sun=saturate(dot(ray,u.light.xyz));
        let glint=(1.-bank)*vec3f(1.,.91,.73)*(.2*pow(sun,48.)+1.6*pow(sun,680.));
        return vec4f(mix(body,reflected,fresnel)+glint,mix(alpha,1.,fresnel));`;
    }
  }else if(uniform.sheet){
    images=["sheet"];inputs+=" uv2 seat4";
    vert="o.pos=u.projection*(u.mv*vec4f(seat.xyz,1.)+vec4f(position.xy*seat.w,0.,0.));o.a=vec4f(uv,0.,0.);";
    frag="return vec4f(170./255.,170./255.,1.,textureSample(t0,s0,i.a.xy).r);";
  }else throw Error("No WebGPU material for "+Object.keys(uniform).join(", "));
  const fields=inputs.split(" ").map(x=>({name:x.slice(0,-1),size:Number(x.at(-1))}));
  const arrays=images.map(key=>key.startsWith("weights:")||key==="shade");
  const sky=!!(d.SKY_UV||uniform.stops),blend=fogBlend(m);
  const neutral=blend==="solid"?"vec3f(u.ambient.w,u.diffuse.w,u.pad.z)":blend==="add"?"vec3f(0.)":blend==="double"?"vec3f(.5)":"vec3f(1.)";
  const code=globals+extra+images.map((_,j)=>`
    @group(1) @binding(${j*2}) var t${j}:texture_2d${arrays[j]?"_array":""}<f32>;
    @group(1) @binding(${j*2+1}) var s${j}:sampler;`).join("")+`
    @vertex fn vs(${fields.map(({name,size},j)=>`@location(${j}) ${name}:${size===1?"f32":"vec"+size+"f"}`).join(",")},
      @builtin(instance_index) instance:u32)->Out{
      let inst=instance&262143u;var o:Out;o.slot=instance>>18u;u=draws[o.slot];o.pos=u.projection*(u.mv*vec4f(position,1.));
      ${vert}
      o.sight=vec3f(o.pos.xy/vec2f(u.projection[0].x,u.projection[1].y),o.pos.w);
      o.pos.z=(o.pos.z+o.pos.w)*.5;
      return o;
    }
    fn surface(i:Out)->vec4f{${frag}}
    @fragment fn fs(i:Out)->@location(0) vec4f{
      u=draws[i.slot];
      ${sky?"":"let face=cross(dpdx(i.sight),dpdy(i.sight));"}
      let color=surface(i);
      ${sky?`var skyRGB=color.rgb;
      ${applyFog(true,blend==="solid","normalize(i.sight)",fogReach+".","skyRGB",neutral)}
      ${radiance(true,"skyRGB",blend)}
      return vec4f(skyRGB,color.a);`:`let radius=u.pad.w;
      if(radius>0.){
        let r=length(i.sight);
        var lit=color.rgb;
        ${volumeShader(true,d,blend==="solid")}
        if(r>=radius){discard;}
        let amount=smoothstep(radius-${fogWidth}.,radius,r);
        lit=mix(lit,${neutral},amount);
        ${applyFog(true,blend==="solid","i.sight/max(r,.001)","r","lit",neutral)}
        ${radiance(true,"lit",blend)}
        return vec4f(lit,color.a${blend==="add"?"*(1.-amount)":""});
      }
      return color;`}
    }
  `;
  return {fields,images,arrays,code};
}
