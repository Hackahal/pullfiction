import {actorSize,actorHeight,faceSize} from "./actor-shadows.ts";
import {movingBase,coneBase,shadowBase,tuningBase} from "./atmosphere.ts";
import {sunSize,sunDepth} from "./light-shadows.ts";

export function shadowShader(gpu:boolean,volumePass=false){
  const f=gpu?"let":"float",v=gpu?"let":"vec2",vec=gpu?"vec2f":"vec2";
  const sample=(offset:string)=>gpu?
    `textureSampleCompareLevel(lightAtlas,depthFilter,uv+${vec}(.5,1.)*${offset},depth)`:
    `texture(lightAtlas,vec3(uv+${vec}(.5,1.)*${offset},depth))`;
  // A separable tent on surfaces avoids the discrete quarter-light steps
  // from four equally weighted comparisons. Fog already samples along depth.
  const solarTaps=volumePass?
    `.25*(${["d,d","-d,d","d,-d","-d,-d"].map(x=>sample(vec+"("+x+")")).join("+")})`:
    `(${["-d","0.","d"].flatMap((x,i)=>["-d","0.","d"].map((y,j)=>
      `${(i===1?2:1)*(j===1?2:1)}.*${sample(vec+"("+x+","+y+")")}`)).join("+")})/16.`;
  const n=gpu?"let":"int",cast=gpu?"f32":"float",vec4=gpu?"vec4f":"vec4";
  const taps=["d.x,d.y","-d.x,d.y","d.x,-d.y","-d.x,-d.y"].map(x=>
    gpu?`textureSampleCompareLevel(actorAtlas,depthFilter,uv+vec2f(${x}),depth)`:
      `texture(actorAtlas,vec3(uv+vec2(${x}),depth))`).join("+");
  return `
    ${gpu?`@group(0) @binding(7) var actorAtlas:texture_depth_2d;
    fn cubeSide(p:vec3f)->i32{`:`uniform highp sampler2DShadow actorAtlas;
    int cubeSide(vec3 p){`}
      ${f} x=dot(p,volume[${coneBase-3}].xyz);
      ${f} y=dot(p,volume[${coneBase-2}].xyz);
      ${f} z=dot(p,volume[${coneBase-1}].xyz);
      if(abs(x)>=max(abs(y),abs(z))){if(x<0.){return 1;}return 0;}
      if(abs(y)>=abs(z)){if(y<0.){return 3;}return 2;}
      if(z<0.){return 5;}return 4;
    }
    ${gpu?"fn actorVisibility(p:vec3f,tile:i32,bias:f32)->f32{":"float actorVisibility(vec3 p,int tile,float bias){"}
      ${n} k=${movingBase}+tile*4;
      ${gpu?"let clip=mat4x4f":"vec4 clip=mat4"}(volume[k],volume[k+1],volume[k+2],volume[k+3])*${vec4}(p,1.);
      if(clip.w<=0.||abs(clip.z)>clip.w){return 1.;}
      ${v} st=clip.xy*(.5/clip.w)+${vec}(.5);
      ${f} edge=.5-max(abs(st.x-.5),abs(st.y-.5));
      if(edge<0.){return 1.;}
      ${gpu?"var":"float"} width=${actorSize}.;
      ${gpu?"var":"float"} dz=bias/160.;
      ${gpu?"var":"float"} fade=smoothstep(0.,.07,edge);
      ${gpu?"var":"vec2"} origin=${vec}(0.);
      if(tile>0){
        width=${faceSize}.;
        origin=${vec}(${cast}((tile-1)%6),${cast}((tile-1)/6))*width+${vec}(0.,${actorSize}.);
        dz=bias*.1613/(clip.w*clip.w);
        fade=smoothstep(.16,.42,clip.w);
      }
      ${v} texel=1./${vec}(${actorSize}.,${actorHeight}.);
      ${v} uv=(origin+clamp(st*width,${vec}(1.5),${vec}(width-1.5)))*texel;
      ${f} depth=clip.z*(.5/clip.w)+.5-dz;
      ${v} d=.65*texel;
      return mix(1.,.25*(${taps}),fade*volume[${tuningBase}].y);
    }
    ${gpu?`@group(0) @binding(5) var lightAtlas:texture_depth_2d;
    @group(0) @binding(6) var depthFilter:sampler_comparison;
    fn cascade(st:vec2f,depth:f32,d:f32,tile:f32)->f32{`:`uniform highp sampler2DShadow lightAtlas;
    float cascade(vec2 st,float depth,float d,float tile){`}
      ${v} uv=clamp(st*.5+${vec}(.5),${vec}(.004),${vec}(.996))*${vec}(.5,1.)+${vec}(tile*.5,0.);
      return ${solarTaps};
    }
    ${gpu?"fn sunVisibility(p:vec3f,bias:f32)->f32{":"float sunVisibility(vec3 p,float bias){"}
      ${gpu?"let clip=mat4x4f":"vec4 clip=mat4"}(volume[${shadowBase}],volume[${shadowBase+1}],
        volume[${shadowBase+2}],volume[${shadowBase+3}])*${gpu?"vec4f":"vec4"}(p,1.);
      ${f} edge=max(abs(clip.x),max(abs(clip.y),abs(clip.z)));
      if(edge>=1.){return 1.;}
      ${f} nearWeight=1.-smoothstep(.19,.245,max(abs(clip.x),abs(clip.y)));
      ${f} depth=clip.z*.5+.5-bias/${sunDepth}.;
      // In the medium, filter over the growing footprint of a volume cell.
      ${f} d=${volumePass?"clamp(.65+.034*length(p),.65,3.)":"1."}*volume[${tuningBase}].z/${sunSize}.;
      ${gpu?"var":"float"} visibility=1.;
      if(nearWeight<1.){visibility=cascade(clip.xy,depth-.045/${sunDepth}.,d,0.);}
      if(nearWeight>0.){visibility=mix(visibility,cascade(clip.xy*4.,depth,d*1.65,1.),nearWeight);}
      return mix(1.,visibility,volume[${tuningBase}].x*(1.-smoothstep(.85,1.,edge)));
    }
  `;
}
