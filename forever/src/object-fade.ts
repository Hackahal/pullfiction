import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";

export type Fade={opacity:number;time:number;clearAt:number;progress:number};
// Real time, including when playback is paused. Retain the current progress
// through reversals and wait for a clear line of sight before returning.
export function visibilityStep(old:Fade|undefined,blocked:boolean,now:number,snap=false){
  if((snap||!old)&&!blocked)return;
  const f=!old||snap?{opacity:1,progress:snap?0:1,time:now,clearAt:now}:old;
  if(blocked){
    f.progress=Math.max(0,f.progress-(now-f.time)/360);
    f.clearAt=Infinity;
  }else if(!Number.isFinite(f.clearAt)){
    f.clearAt=now+220;
  }else if(now>f.clearAt){
    f.progress=Math.min(1,f.progress+(now-Math.max(f.time,f.clearAt))/650);
    if(f.progress>=1)return;
  }
  f.time=now;
  f.opacity=f.progress*f.progress*(3-2*f.progress);
  return f;
}

type Mesh=T.Mesh<T.BufferGeometry,T.ShaderMaterial[]>;
type Proxy={mesh:Mesh;alpha:{value:number}};
function proxy(source:Mesh){
  const alpha={value:1};
  const materials=source.material.map(m=>{
    return new WorldMaterial({
      defines:{...m.defines,PLACEMENT_TABLE:false},side:m.side,vertexShader:m.vertexShader,
      // For opaque source passes use Three's opaque program key. With
      // transparent=false Three also maps NormalBlending to GL blend off.
      // Keep the non-opaque key for originally blended and coverage passes.
      fragmentShader:m.fragmentShader,
      blending:!m.transparent&&m.blending===T.NormalBlending&&!m.alphaToCoverage
        ?T.NormalBlending:T.NoBlending,
      uniforms:{...m.uniforms,objectOpacity:alpha}
    });
  });
  // Keep the existing instancing shader for single fading placements.
  // Compiling another skin variant here stalls the first camera turn.
  const geometry=source instanceof T.SkinnedMesh?new T.InstancedBufferGeometry():new T.BufferGeometry();
  if(geometry instanceof T.InstancedBufferGeometry){
    geometry.instanceCount=1;
    geometry.setAttribute("placement",new T.InstancedBufferAttribute(new Float32Array(16),16));
  }
  geometry.setIndex(source.geometry.index);
  for(const [key,value] of Object.entries(source.geometry.attributes))
    if(key!=="placement"&&key!=="placementID")geometry.setAttribute(key,value);
  let mesh:Mesh;
  if(source instanceof T.SkinnedMesh){
    const skin=new T.SkinnedMesh(geometry,materials);
    skin.bindMode=source.bindMode;
    skin.bind(source.skeleton,source.bindMatrix);
    skin.boundingSphere=source.geometry.boundingSphere;
    mesh=skin;
  }else mesh=new T.Mesh(geometry,materials);
  mesh.frustumCulled=mesh.matrixAutoUpdate=false;
  return {mesh,alpha};
}

// Borrow the exact material, pose and geometry of the object that left the
// solid draw list. Pool per source and peak concurrent transitions only.
export function transitionLayer(){
  const group=new T.Group();
  group.matrixWorldAutoUpdate=false;
  const pools=new WeakMap<Mesh,{frame:number;used:number;items:Proxy[]}>();
  let frame=0;
  function reset(){frame++;group.children.length=0;}
  function show(source:Mesh,opacity:number){
    let pool=pools.get(source);
    if(!pool)pools.set(source,pool={frame,used:0,items:[]});
    if(pool.frame!==frame){pool.frame=frame;pool.used=0;}
    const {mesh,alpha}=pool.items[pool.used++]??=proxy(source);
    alpha.value=opacity;
    for(let i=0;i<mesh.material.length;i++)mesh.material[i].visible=source.material[i].visible;
    mesh.geometry.groups=source.geometry.groups;
    mesh.matrixWorld.copy(source.matrixWorld);
    group.children.push(mesh);
    return mesh;
  }
  function placement(source:Mesh,opacity:number,poses:Float64Array,id:number){
    const mesh=show(source,opacity);
    const attr=mesh.geometry.getAttribute("placement");
    if(mesh.userData.placementId!==id){
      mesh.userData.placementId=id;
      attr.array.set(poses.subarray(id*16,id*16+16));
      attr.needsUpdate=true;
    }
  }
  return {reset,show,placement,group};
}

// A private depth buffer prevents the front and back faces of a building
// accumulating opacity. Only transitioning objects enter this pass.
export function transitionPass(renderer:T.WebGLRenderer){
  const depth=new T.DepthTexture(1,1,T.UnsignedIntType);
  const target=new T.WebGLRenderTarget(1,1,{depthTexture:depth});
  const size=new T.Vector2(),flat=new T.OrthographicCamera();
  const uniforms={surface:{value:target.texture},zbuffer:{value:depth},hasAO:{value:false},
    sceneDepth:{value:null as T.DepthTexture|null}};
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`void main(){gl_Position=vec4(2.*position.xy,0.,1.);}`,
    fragmentShader:`
      uniform highp sampler2D zbuffer,sceneDepth,surface;
      uniform bool hasAO;
      void main(){
        ivec2 pixel=ivec2(gl_FragCoord.xy);
        float z=texelFetch(zbuffer,pixel,0).r;
        if(z>=1. || (hasAO && z>texelFetch(sceneDepth,pixel,0).r))discard;
        gl_FragDepth=z;
        gl_FragColor=texelFetch(surface,pixel,0);
      }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(1,1),material);
  quad.frustumCulled=false;
  function draw(group:T.Group,camera:T.PerspectiveCamera,sceneDepth?:T.DepthTexture){
    if(!group.children.length)return;
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x,size.y);
    uniforms.hasAO.value=!!sceneDepth;
    uniforms.sceneDepth.value=sceneDepth??null;
    material.depthTest=!sceneDepth;
    const auto=renderer.autoClear,reset=renderer.info.autoReset,prior=renderer.getRenderTarget();
    try{
      renderer.info.autoReset=false;renderer.autoClear=true;
      renderer.setRenderTarget(target);renderer.render(group,camera);
      renderer.setRenderTarget(prior);renderer.autoClear=false;
      renderer.render(quad,flat);
    }finally{
      renderer.setRenderTarget(prior);renderer.autoClear=auto;renderer.info.autoReset=reset;
    }
  }
  return {draw,prepare:()=>renderer.compileAsync(quad,flat,new T.Scene()),dispose(){quad.geometry.dispose();material.dispose();target.dispose();}};
}
