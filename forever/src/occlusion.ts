import {contactShadow,finishLight,glowPass,grade,lutCount} from "./radiance.ts";
import {atmosphere,gridBase} from "./atmosphere.ts";
import {graphics} from "./graphics.ts";
import * as T from "three";

// Use the resolved scene depth. No second draw of the raid, no normal
// override that would turn leaf cutouts or spell billboards into solid walls.
const vertexShader=`
  varying vec2 coord;
  void main() {
    coord = position.xy * .5 + .5;
    gl_Position = vec4(position.xy,0.,1.);
  }`;
const depth=`
  uniform highp sampler2D sceneDepth;
  uniform vec2 clipRange;
  float viewDistance(ivec2 pixel) {
    float z=texelFetch(sceneDepth,pixel,0).r;
    if(z>=1.)return 65536.;
    return clipRange.x*clipRange.y / mix(clipRange.y,clipRange.x,z);
  }`;
const sampleAO=depth+`
  uniform vec2 halfExtent;
  uniform vec4 contact;
  // Half-size UVs lie exactly BETWEEN depth texels at even resolutions.
  // Use one integer pixel for both the depth lookup and the reconstructed ray.
  vec3 pointAt(ivec2 pixel,ivec2 size) {
    pixel=clamp(pixel,ivec2(0),size-1);
    vec2 ray=((vec2(pixel)+.5)*(2./vec2(size))-1.)*halfExtent;
    return vec3(ray,-1.)*viewDistance(pixel);
  }
  vec3 tangentAt(vec3 p,ivec2 center,ivec2 offset,ivec2 size) {
    vec3 a=p-pointAt(center-offset,size), b=pointAt(center+offset,size)-p;
    return abs(a.z)<abs(b.z) ? a : b;
  }
  void main() {
    ivec2 size=textureSize(sceneDepth,0);
    ivec2 center=ivec2(gl_FragCoord.xy)*2;
    vec3 p=pointAt(center,size);
    if (-p.z>340. || any(lessThan(center,ivec2(1))) || any(greaterThanEqual(center,size-1))) {
      gl_FragColor=vec4(0.); return;
    }
    vec3 dx=tangentAt(p,center,ivec2(1,0),size);
    vec3 dy=tangentAt(p,center,ivec2(0,1),size);
    float footprint=-2.*p.z*halfExtent.y/float(size.y);
    // Don't infer a surface across two depth breaks on a thin silhouette.
    float slope=max(abs(dx.z),abs(dy.z))/footprint;
    vec3 n=normalize(cross(dx,dy));
    const float radius=1.55;
    float span=min(radius/footprint,100.);
    float bias=max(.015,footprint*.15);
    vec2 dir=vec2(1.,0.);
    float sum=0.;
    for (int i=0;i<12;i++) {
      float r=(float(i)+1.)/12.;
      ivec2 q=center+ivec2(round(dir*(.4*r+.6*r*r)*span));
      dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
      vec3 delta=pointAt(q,size)-p;
      float d2=max(dot(delta,delta),.0001);
      float contribution=max(0.,(dot(n,delta)-bias)*inversesqrt(d2)-.1);
      sum+=contribution*max(0.,1.-d2/(radius*radius));
    }
    float shade=min(.23,sum*(1.3/12.))*(1.-smoothstep(180.,340.,-p.z))*(1.-smoothstep(3.,7.,slope));
    ${contactShadow(false)}
    // Pack the receiver's view depth alongside its occlusion. Filter in the
    // composite after comparing depths, never across an untested silhouette.
    float encoded=floor(-p.z*128.+.5);
    gl_FragColor=vec4(shade,floor(encoded/256.)/255.,mod(encoded,256.)/255.,1.);
  }`;
const combine=depth+`
  uniform sampler2D glow;
  uniform vec4 finishParams,grade[${lutCount}];
  uniform sampler2D sceneColor, occlusion;
  void main() {
    ivec2 pixel=ivec2(gl_FragCoord.xy);
    vec3 color=texelFetch(sceneColor,pixel,0).rgb;
    float z=viewDistance(pixel);
    float total=0., weight=0.;
    if (z<340.) {
      ivec2 size=textureSize(occlusion,0);
      float tolerance=max(.045,z*.0025);
      for (int i=0;i<4;i++) {
        ivec2 q=clamp(pixel/2+ivec2(i%2,i/2),ivec2(0),size-1);
        vec3 sampleValue=texelFetch(occlusion,q,0).rgb;
        float other=dot(sampleValue.gb,vec2(256.,1.))*(255./128.);
        vec2 delta=vec2(q*2-pixel);
        float w=max(0.,1.-abs(z-other)/tolerance)/(1.+dot(delta,delta));
        total+=w*sampleValue.r;
        weight+=w;
      }
    }
    float aoFactor=1.-total/max(weight,.2);
    vec3 rgb=color*mix(aoFactor,aoFactor*aoFactor,finishParams.x);
    ${finishLight(false)}
    gl_FragColor=vec4(rgb,1.);
  }`;

export function ambientOcclusion(renderer:T.WebGLRenderer) {
  const sceneDepth=new T.DepthTexture(1,1,T.UnsignedIntType);
  const type=renderer.extensions.has("EXT_color_buffer_float")?T.HalfFloatType:T.UnsignedByteType;
  const bright=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false});
  const blur=bright.clone();
  const color=new T.WebGLRenderTarget(1,1,{type,depthTexture:sceneDepth,
    samples:Math.min(4,renderer.capabilities.maxSamples)});
  const ao=new T.WebGLRenderTarget(1,1,{depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  const size=new T.Vector2();
  const clipRange=new T.Vector2(), halfExtent=new T.Vector2();
  const uniforms={contact:{value:new T.Vector4()},finishParams:{value:new T.Vector4()},grade:{value:grade},glow:{value:blur.texture},
    inputTex:{value:color.texture},sceneDepth:{value:sceneDepth},sceneColor:{value:color.texture},
    occlusion:{value:ao.texture},clipRange:{value:clipRange},halfExtent:{value:halfExtent}};
  const pass=(fragmentShader:string)=>new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false,blending:T.NoBlending,
  });
  const bloom=[false,true].map(b=>pass("uniform sampler2D inputTex; void main(){"+glowPass(false,b)+"}"));
  const sample=pass(sampleAO), composite=pass(combine);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const screen=new T.Mesh(geometry,sample), flat=new T.OrthographicCamera();
  screen.frustumCulled=false;
  function draw(scene:T.Scene,camera:T.PerspectiveCamera,afterScene?:()=>void) {
    renderer.getDrawingBufferSize(size);
    color.setSize(size.x,size.y);
    ao.setSize(Math.ceil(size.x/2),Math.ceil(size.y/2));
    clipRange.set(camera.near,camera.far);
    const projection=camera.projectionMatrix.elements;
    halfExtent.set(1/projection[0],1/projection[5]);
    const reset=renderer.info.autoReset;
    if (reset) renderer.info.reset();
    renderer.info.autoReset=false;
    try {
      renderer.setRenderTarget(color);
      renderer.render(scene,camera);
      afterScene?.();
      const a=atmosphere.value;
      uniforms.contact.value.set(a[4],a[5],-a[6],a[gridBase*4+10]*Math.min(graphics.shadows,graphics.actors)/100);
      uniforms.finishParams.value.set(+atmosphere.enabled,graphics.bloom/100,atmosphere.grading,0);
      if(atmosphere.enabled&&graphics.bloom){
        for(let i=0;i<2;i++){
          const target=i?blur:bright;
          target.setSize(Math.ceil(size.x/4),Math.ceil(size.y/4));
          uniforms.inputTex.value=i?bright.texture:color.texture;
          renderer.setRenderTarget(target);
          screen.material=bloom[i];
          renderer.render(screen,flat);
        }
      }
      renderer.setRenderTarget(ao);
      screen.material=sample;
      renderer.render(screen,flat);
      renderer.setRenderTarget(null);
      screen.material=composite;
      renderer.render(screen,flat);
    } finally {
      renderer.info.autoReset=reset;
      renderer.setRenderTarget(null);
    }
  }
  function dispose() {
    for(const m of bloom)m.dispose();
    bright.dispose();blur.dispose();
    color.dispose();
    ao.dispose();
    geometry.dispose();
    sample.dispose();
    composite.dispose();
  }
  return {draw,dispose,sceneDepth,color};
}
