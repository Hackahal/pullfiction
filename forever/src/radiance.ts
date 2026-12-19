// Authored materials return display RGB. Decode before MSAA resolve and
// alpha/additive blending. Multiplicative kits have a neutral value of
// either 1 or 0.5 and must preserve that pivot.
export function radiance(gpu:boolean,rgb:string,blend:string){
  const v=gpu?"vec3f":"vec3";
  return `if(volume[0].w>0.){
    ${rgb}=max(${v}(0.),${rgb});
    ${rgb}*=${rgb}${blend==="double"?"*2.":blend==="add"?"*1.35":""};
  }`;
}

// A quarter-resolution bright pass, followed by a wide tent blur.
export function glowPass(gpu:boolean,blur:boolean){
  const v=gpu?"vec3f":"vec3",i=gpu?"vec2i":"ivec2",f=gpu?"f32":"float";
  const radius=blur?3:2;
  return `
    ${gpu?"let size=vec2i(textureDimensions(inputTex));":"ivec2 size=textureSize(inputTex,0);"}
    ${gpu?"let p=vec2i(pos.xy)":"ivec2 p=ivec2(gl_FragCoord.xy)"}${blur?"":"*4+2"};
    ${gpu?"var":"vec3"} sum=${v}(0.);
    for(${gpu?"var":"int"} y=-${radius};y<${blur?4:2};y++){
      for(${gpu?"var":"int"} x=-${radius};x<${blur?4:2};x++){
        ${gpu?"let":"vec3"} c=${gpu?"textureLoad":"texelFetch"}(inputTex,clamp(p+${i}(x,y),${i}(0),size-1),0).rgb;
        sum+=${blur?`c*(${f}((4-abs(x))*(4-abs(y)))/256.)`:
          `min(c,${v}(4.))*(smoothstep(.59,1.35,max(c.x,max(c.y,c.z)))/16.)`};
      }
    }
    ${gpu?"return vec4f":"gl_FragColor=vec4"}(sum,1.);`;
}

// Short view-space rays supplement the shadow map at contact points.
// Only accept a thin blocker in front of the ray, never a distant silhouette.
export function contactShadow(gpu:boolean){
  const sun=gpu?"u.contact":"contact",i=gpu?"vec2i":"ivec2";
  const f=gpu?"let":"float",q=gpu?"let":"vec3";
  return `
    ${gpu?"var":"float"} blocker=0.;
    if(${sun}.w>0.&&-p.z<65.&&dot(n,${sun}.xyz)>.08){
      for(${gpu?"var":"int"} s=1;s<=6;s++){
        ${f} travel=${gpu?"f32":"float"}(s)*.085;
        ${q} probe=p+${sun}.xyz*travel+n*.022;
        ${gpu?"let":"ivec2"} uv=${i}((probe.xy/(-probe.z*${gpu?"u.clip.zw":"halfExtent"})+1.)*.5*${gpu?"vec2f":"vec2"}(size));
        if(all(${gpu?"uv>=vec2i(0)":"greaterThanEqual(uv,ivec2(0))"})&&all(${gpu?"uv<size":"lessThan(uv,size)"})){
          ${f} gap=-probe.z-${gpu?"distanceAt":"viewDistance"}(uv);
          blocker=max(blocker,smoothstep(.018,.05,gap)*(1.-smoothstep(.10,.24,gap))*(1.-travel));
        }
      }
    }
    shade+=blocker*.34*${sun}.w*(1.-smoothstep(28.,65.,-p.z));`;
}

export const lutSize=6, lutCount=lutSize**3;
export const grade=new Float32Array(lutCount*4);
export function finishLight(gpu:boolean){
  const f=gpu?"let":"float",v=gpu?"vec3f":"vec3",q=gpu?"let":"vec3",i=gpu?"let":"int";
  const pos=gpu?"pos.xy":"gl_FragCoord.xy",settings=gpu?"u.finish":"finishParams";
  const lut=(k:number)=>(gpu?"u.grade":"grade")+"[base+"+k+"].xyz";
  const plane=(k:number)=>`mix(mix(${lut(k)},${lut(k+1)},w.x),mix(${lut(k+6)},${lut(k+7)},w.x),w.y)`;
  return `
    if(${settings}.x>0.){
      ${q} bloomRGB=${gpu?"textureSampleLevel(glow,linearFilter,pos.xy/(4.*vec2f(textureDimensions(glow))),0.)":"texture(glow,gl_FragCoord.xy/(4.*vec2(textureSize(glow,0))))"}.rgb;
      ${q} hdr=max(${v}(0.),rgb+bloomRGB*(.16*${settings}.y));
      // Continuous highlight shoulder with a linear toe and midtones.
      ${q} over=max(hdr-${v}(.63),${v}(0.));
      rgb=sqrt(min(hdr,${v}(.63))+over/(${v}(1.)+over/.37));
      if(${settings}.z>0.){
        ${q} cell=min(rgb*5.,${v}(4.9999));
        ${q} w=fract(cell);
        ${i} base=${gpu?"i32":"int"}(dot(floor(cell),${v}(1.,6.,36.)));
        rgb=mix(rgb,mix(${plane(0)},${plane(36)},w.z),${settings}.z);
      }
      ${f} rounding=fract(52.982*fract(dot(${pos},${gpu?"vec2f":"vec2"}(.06711056,.00583715))))-.5;
      rgb+=${v}(rounding/255.);
    }`;
}
