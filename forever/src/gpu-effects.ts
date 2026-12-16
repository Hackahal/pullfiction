import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import type {RenderItem} from "three/src/renderers/webgl/WebGLRenderLists.js";
import {effectOpacity} from "./effect-opacity.ts";

// Draw a sequence of interleaved ribbon segments and particle quads directly
// from a single float stream. gl_VertexID addresses a record, so there is no
// geometry allocation or VAO rebinding per emitter. Keep CPU matrix precision
// until after view-space rebasing, exactly like Three's modelViewMatrix.
const slots=12, row=1024, stride=16, header=24;
const vertexShader=`
  uniform highp sampler2D commands;
  varying vec2 uv0;
  varying vec4 color;
  flat out int imageId;
  flat out float cutoff;
  flat out float intensity;
  vec4 readAt(int i){return texelFetch(commands,ivec2(i&1023,i>>10),0);}
  void main(){
    int quad=gl_VertexID/6, point=gl_VertexID%6;
    int at=quad*4;
    vec4 a=readAt(at), b=readAt(at+1), c=readAt(at+2), d=readAt(at+3);
    int h=int(d.w);
    mat4 mv=mat4(readAt(h),readAt(h+1),readAt(h+2),readAt(h+3));
    vec4 args=readAt(h+4);
    imageId=int(args.x);
    intensity=args.y;
    if(args.z<0.){
      // Original strip indices 1,3,2, 1,2,0. Each edge has two XYZ/UV pairs.
      // Top and bottom share U at each edge. V is constant along a strip.
      bool end=point==1||point==2||point==4;
      bool bottom=point==0||point==1||point==3;
      vec3 pos=end?(bottom?d.xyz:c.xyz):(bottom?b.xyz:a.xyz);
      uv0=vec2(end?b.w:a.w,bottom?args.w:c.w);
      color=readAt(h+5);
      cutoff=-1.;
      gl_Position=projectionMatrix*mv*vec4(pos,1.);
      return;
    }
    vec2 side=vec2(point==0||point==3||point==5?-1.:1.,point==0||point==1||point==3?-1.:1.);
    vec4 p=mv*vec4(a.xyz,1.);
    vec2 radius=b.zw;
    if(args.z==1.)radius*=length(mv[0].xyz);
    vec3 streak=mat3(mv)*vec3(a.w,b.xy);
    if(dot(streak.xy,streak.xy)>0.00077){
      p.xyz+=streak*(side.x+1.)*0.5;
      p.xy+=normalize(vec2(-streak.y,streak.x))*radius.x*side.y;
    }else{
      float co=cos(c.x),si=sin(c.x);
      vec2 offset=mat2(co,si,-si,co)*(side*radius);
      if(args.z==2.)p.xyz+=mat3(mv)*vec3(offset,0.);
      else p.xy+=offset;
    }
    vec2 grid=readAt(h+5).xy;
    vec2 corner=vec2(.5+.5*side.x,.5-.5*side.y);
    uv0=(vec2(mod(d.z,grid.x),floor(d.z/grid.x))+corner)/grid;
    cutoff=c.y;
    color=vec4(c.zw,d.xy);
    gl_Position=projectionMatrix*p;
  }
`;
const fragmentShader=`
  #define PREMULTIPLY_ADD
  ${effectOpacity.replace("uniform float effectAlpha;","flat in float intensity;\n#define effectAlpha intensity")}
  uniform sampler2D images[${slots}];
  varying vec2 uv0;
  varying vec4 color;
  flat in int imageId;
  flat in float cutoff;
  void main(){
    // Explicit gradients keep mip selection independent of the selected
    // sampler. WebGL2 requires constant sampler indices, including in loops.
    vec2 dx=dFdx(uv0),dy=dFdy(uv0);
    vec4 texel=vec4(0.);
    switch(imageId){
      ${Array.from({length:slots},(_,i)=>"case "+i+": texel=textureGrad(images["+i+"],uv0,dx,dy);break;").join("\n")}
    }
    vec4 result=texel*color;
    if(cutoff>=0.&&(texel.a<cutoff||min(texel.a,result.a)<1./255.))discard;
    #if BLEND == 3 || BLEND == 4
      result=vec4(result.rgb*result.a,0.);
    #endif
    gl_FragColor=fadeEffect(result);
  }
`;

type Batch={material:T.ShaderMaterial;images:T.Texture[];range:{start:number;count:number};used:number};
function batch(blend:number):Batch{
  const images:T.Texture[]=[];
  const material=new WorldMaterial({
    vertexShader,fragmentShader,defines:{BLEND:blend},
    uniforms:{images:{value:images},commands:{value:null}},
    transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide,
    blending:blend===2?T.NormalBlending:T.CustomBlending,
    blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
  });
  return {material,images,range:{start:0,count:0},used:0};
}

type Source={mesh:T.Mesh;geometry:T.BufferGeometry;proxy:T.BufferGeometry;ribbon:boolean};
export function gpuEffects(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,opaque?:(rows:RenderItem[])=>void){
  const list=renderer.renderLists.get(scene,0),sort=list.sort;
  const pools=new Map<number,Batch[]>(),taken=new Map<number,number>();
  const sources=new Map<T.Object3D,Source>(),live:Source[]=[];
  // The first proxy is registered with Three during projection, so Three
  // can release the shared VAO on dispose, even for an attribute-less draw.
  const view=new T.Matrix4();
  const maxWords=row*4*Math.min(renderer.capabilities.maxTextureSize,16384);
  let overflow=false;
  let floats=new Float32Array(0),table:T.DataTexture|undefined;
  let quads=0;
  const acquire=(blend:number)=>{
    const pool=pools.get(blend)??[];
    pools.set(blend,pool);
    const index=taken.get(blend)??0;
    taken.set(blend,index+1);
    const draw=pool[index]??=batch(blend);
    draw.used=0;
    draw.material.uniforms.commands.value=table;
    return draw;
  };
  function collect(node:T.Object3D){
    if(overflow||!(node instanceof T.Mesh)||!node.userData.effectStream)return;
    const m=node.material as T.ShaderMaterial;
    const {BLEND,MULTI,PLAN_PREVIEW}=m.defines;
    if(!m.transparent||MULTI||PLAN_PREVIEW||!(BLEND===2||BLEND===3||BLEND===4))return;
    const g=node.geometry as T.InstancedBufferGeometry;
    const count=node.userData.effectStream==="ribbon"?g.drawRange.count/6:g.instanceCount;
    if(!count)return;
    if((quads+count)*stride+(live.length+1)*header>maxWords){
      // No partial batches or truncated spell effects on oversized frames.
      finish();
      overflow=true;
      return;
    }
    let input=sources.get(node);
    if(!input){
      // Sorting uses the original bounding sphere. Do not upload the same
      // per-emitter vertices a second time during Three's projection pass.
      if(!g.boundingSphere)g.computeBoundingSphere();
      const proxy=new T.BufferGeometry();
      proxy.boundingSphere=g.boundingSphere;
      input={mesh:node,geometry:g,proxy,ribbon:node.userData.effectStream==="ribbon"};
      sources.set(node,input);
    }
    quads+=count;
    node.geometry=input.proxy;
    live.push(input);
  }
  function compact(rows:RenderItem[]){
    if(!quads)return;
    const words=quads*stride+live.length*header;
    if(words>floats.length){
      table?.dispose();
      // Keep upload capacity near the live prefix. A power-of-two step
      // almost doubles traffic when one more emitter crosses the boundary.
      const rows=Math.ceil(words/(row*4));
      const height=Math.min(maxWords/(row*4),rows+Math.ceil(rows/8));
      floats=new Float32Array(row*height*4);
      table=new T.DataTexture(floats,row,height,T.RGBAFormat,T.FloatType);
    }
    let written=0,offset=0,h=quads*stride;
    let run:Batch|undefined;
    taken.clear();
    for(let i=0;i<rows.length;i++){
      const item=rows[i],input=sources.get(item.object);
      if(!input||item.geometry!==input.proxy){
        rows[written++]=item;
        run=undefined;
        continue;
      }
      const m=item.material as T.ShaderMaterial,u=m.uniforms,flags=m.defines;
      const image: T.Texture=(input.ribbon?u.image:u.primary).value;
      const mode=flags.BLEND===3?4:Number(flags.BLEND);
      let slot=run?.images.indexOf(image)??-1;
      if(!run||run.material.defines.BLEND!==mode||slot<0&&run.used===slots){
        run=acquire(mode);
        run.range.start=offset/stride*6;
        run.range.count=0;
        item.geometry=live[0].proxy;
        item.material=run.material;
        item.group=run.range as unknown as RenderItem["group"];
        rows[written++]=item;
        slot=-1;
      }
      if(slot<0||slot>=run.used){
        slot=run.used++;
        run.images[slot]=image;
        if(!slot)for(let k=1;k<slots;k++)run.images[k]=image;
      }
      view.multiplyMatrices(camera.matrixWorldInverse,item.object.matrixWorld).toArray(floats,h);
      floats[h+16]=slot;

      floats[h+17]=u.effectAlpha.value;
      floats[h+18]=input.ribbon?-1:flags.FLAT?2:flags.SCALE_SIZE?1:0;
      const g=input.geometry as T.InstancedBufferGeometry;
      const buffer=(g.attributes[input.ribbon?"position":"center"] as T.InterleavedBufferAttribute).data.array;
      const count=input.ribbon?g.drawRange.count/6:g.instanceCount;
      if(input.ribbon){
        u.tint.value.toArray(floats,h+20);
        floats[h+19]=buffer[9];
        for(let j=0;j<count;j++){
          const i=j*10;
          for(let k=0;k<3;k++){
            floats[offset+k]=buffer[i+k];floats[offset+4+k]=buffer[i+5+k];
            floats[offset+8+k]=buffer[i+10+k];floats[offset+12+k]=buffer[i+15+k];
          }
          floats[offset+3]=buffer[i+3];floats[offset+7]=buffer[i+13];
          floats[offset+11]=buffer[i+4];floats[offset+15]=h/4;
          offset+=stride;
        }
      }else{
        floats[h+20]=u.grid.value[0];floats[h+21]=u.grid.value[1];
        // Multi-texture scrolling uses the original material path. Omit
        // its four unused floats and store the atlas cell next to tint.
        for(let j=0;j<count;j++){
          const i=j*19;
          for(let k=0;k<14;k++)floats[offset+k]=buffer[i+k];
          floats[offset+14]=buffer[i+18];
          floats[offset+15]=h/4;
          offset+=stride;
        }
      }
      run.range.count+=count*6;
      h+=header;
    }
    rows.length=written;
    table!.needsUpdate=true;
  }
  list.sort=(...args)=>{
    sort(...args);
    opaque?.(list.opaque);
    compact(list.transparent);
  };
  function finish(){
    for(const input of live)input.mesh.geometry=input.geometry;
    live.length=0;quads=0;overflow=false;
  }
  function dispose(){
    finish();
    list.sort=sort;
    for(const pool of pools.values())for(const item of pool)item.material.dispose();
    for(const input of sources.values())input.proxy.dispose();
    sources.clear();
    table?.dispose();
  }
  return {collect,finish,dispose};
}
