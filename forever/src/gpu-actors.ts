import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import type {RenderItem} from "three/src/renderers/webgl/WebGLRenderLists.js";
import {lighting} from "./lighting.ts";

// The actor's indexed vertex data stays resident across frames. Draw ID
// selects the current camera transform, bone palette and surface texture.
// Replay skinning is detached, so both bind matrices are identity.
const capacity=128,slots=12;
const vertexShader=`
  #define USE_SKINNING
  attribute vec4 skinIndex,skinWeight;
  attribute vec2 altUV;
  #include <skinning_pars_vertex>
  uniform highp sampler2D draws;
  uniform int drawBase;
  flat out vec4 meta;
  flat out vec4 shade;
  varying vec2 uv0;
  varying vec3 m2Normal;
  vec4 get(int column){return texelFetch(draws,ivec2(column,drawBase+gl_DrawID),0);}
  void main(){
    mat4 mv=mat4(get(0),get(1),get(2),get(3));
    mat3 nm=mat3(get(4).xyz,get(5).xyz,get(6).xyz);
    meta=get(7);
    shade=get(8);
    vec4 joints=skinIndex+meta.x;
    mat4 boneMatX=getBoneMatrix(joints.x);
    mat4 boneMatY=getBoneMatrix(joints.y);
    mat4 boneMatZ=getBoneMatrix(joints.z);
    mat4 boneMatW=getBoneMatrix(joints.w);
    vec3 transformed=position;
    #include <skinning_vertex>
    vec3 objectNormal=normal;
    #include <skinnormal_vertex>
    vec3 n=nm*objectNormal;
    n*=inversesqrt(max(dot(n,n),1e-20));
    m2Normal=n*mat3(viewMatrix);
    gl_Position=projectionMatrix*(mv*vec4(transformed,1.));
    uv0=meta.w>0.?altUV:uv;
  }
`;
const fragmentShader=`
  uniform bool fullbright;
  uniform vec3 ambient,diffuse,sunDirection;
  uniform sampler2D images[${slots}];
  flat in vec4 meta;
  flat in vec4 shade;
  varying vec3 m2Normal;
  varying vec2 uv0;
  void main(){
    vec2 dx=dFdx(uv0),dy=dFdy(uv0);
    int flags=int(meta.z);
    if((flags&2)!=0&&!gl_FrontFacing)discard;
    vec4 a=vec4(0.);
    switch(int(meta.y)){
      ${Array.from({length:slots},(_,i)=>"case "+i+":a=textureGrad(images["+i+"],uv0,dx,dy);break;").join("\n")}
    }
    if((flags&1)!=0&&a.a<.50196)discard;
    vec3 rgb=a.rgb*shade.rgb;
    if(!fullbright&&(flags&4)==0){
      vec3 n=m2Normal*inversesqrt(max(dot(m2Normal,m2Normal),1e-20));
      float mu=dot(n,sunDirection);
      float lobe=(4./17.)*(.375+mu*(2.+1.875*mu));
      rgb*=clamp(ambient+diffuse*lobe,0.,1.);
    }
    gl_FragColor=vec4(rgb,shade.w);
  }
`;

// Three's r187 WebGL multi-draw submission reads byte offsets and element
// counts from the BatchedMesh. There is no instance sorting here: retain
// exactly the order established by the original render list.
class ActorDraw extends T.Mesh<T.BufferGeometry,T.ShaderMaterial>{
  readonly isBatchedMesh=true;
  readonly _colorsTexture=null;
  readonly _multiDrawStarts=new Int32Array(capacity);
  readonly _multiDrawCounts=new Int32Array(capacity);
  _multiDrawCount=0;
  images:T.Texture[]=[];
  used=0;
  constructor(geometry:T.BufferGeometry){
    super(geometry,new WorldMaterial({
      defines:{BATCH_ACTOR:true},vertexShader,fragmentShader,side:T.DoubleSide,
      uniforms:{...lighting,bindMatrix:{value:new T.Matrix4()},bindMatrixInverse:{value:new T.Matrix4()},
        boneTexture:{value:null},draws:{value:null},drawBase:{value:0},images:{value:null}},
    }));
    this.material.uniforms.images.value=this.images;
  }
  dispose(){this.material.dispose();}
}

type Location={bank:T.BatchedMesh;start:number};
export function gpuActors(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera){
  if(!renderer.extensions.has("WEBGL_multi_draw"))return;
  const banks:T.BatchedMesh[]=[],draws:ActorDraw[]=[];
  const locations=new WeakMap<T.BufferGeometry,Location>();
  // Many short runs are separated by unsupported materials. Retain their
  // ordering while sharing a dense command texture and a single upload.
  const pages:T.DataTexture[]=[],pageSize=512;
  const invisible=new T.MeshBasicMaterial({visible:false});
  const mv=new T.Matrix4(),nm=new T.Matrix3();
  function collect(node:T.SkinnedMesh){
    const g=node.geometry;
    if(locations.has(g)||!g.index||!g.attributes.altUV||!g.attributes.skinWeight)return;
    const vertices=g.attributes.position.count,indices=g.index.count;
    let bank=banks.at(-1);
    if(!bank||bank.unusedVertexCount<vertices||bank.unusedIndexCount<indices){
      bank=new T.BatchedMesh(1,Math.max(65535,vertices),Math.max(262144,indices),invisible);
      bank.frustumCulled=false;
      bank.boundingSphere=new T.Sphere();
      banks.push(bank);
      // The invisible bank registers its buffers during Three's projection
      // pass. Only the sorted draw commands below render its geometry.
      scene.add(bank);
    }
    const start=bank.getGeometryRangeAt(bank.addGeometry(g)).indexStart;
    locations.set(g,{bank,start});
  }
  function compact(rows:RenderItem[]){
    let written=0,used=0,run:ActorDraw|undefined,page=0,next=0;
    let dst!:Float32Array;
    for(let i=0;i<rows.length;i++){
      const item=rows[i],m=item.material as T.ShaderMaterial,o=item.object as T.SkinnedMesh;
      const loc=item.geometry&&locations.get(item.geometry);
      const group=item.group as unknown as {start:number;count:number}|null;
      const f=m.defines;
      const bones=loc&&o.skeleton?.boneTexture;
      if(!loc||!group||!bones||!m.depthWrite||!m.depthTest||f?.OP!==0||f.EDGE_FADE||
        f.GROUND_CONFORM||f.PLAN_PREVIEW||f.GRASS_COVERAGE||f.SKY_UV||
        f.SECOND_UV!==-1||!f.M2_SURFACE||f.BLEND!==0&&f.BLEND!==1||
        m.side===T.BackSide||o.matrixWorld.determinant()<0){
        rows[written++]=item;
        run=undefined;
        continue;
      }
      const u=m.uniforms,image=u.primary.value as T.Texture;
      const g=loc.bank.geometry;
      let slot=run?.images.indexOf(image)??-1;
      if(next===pageSize){page++;next=0;run=undefined;}
      if(!next){
        const table=pages[page]??=new T.DataTexture(new Float32Array(36*pageSize),9,pageSize,T.RGBAFormat,T.FloatType);
        table.needsUpdate=true;
        dst=table.image.data as Float32Array;
      }
      if(!run||run.geometry!==g||run.material.uniforms.boneTexture.value!==bones||
          run._multiDrawCount===capacity||slot<0&&run.used===slots){
        run=draws[used++]??=new ActorDraw(g);
        run.geometry=g;
        run.material.uniforms.boneTexture.value=bones;
        run._multiDrawCount=run.used=0;
        run.material.uniforms.draws.value=pages[page];
        run.material.uniforms.drawBase.value=next;
        item.object=run;item.geometry=g;item.material=run.material;item.group=null;
        rows[written++]=item;
        slot=-1;
      }
      if(slot<0||slot>=run.used){
        slot=run.used++;
        run.images[slot]=image;
        if(!slot)for(let k=1;k<slots;k++)run.images[k]=image;
      }
      const j=run._multiDrawCount++,at=next++*36;
      run._multiDrawStarts[j]=(loc.start+group.start)*g.index!.array.BYTES_PER_ELEMENT;
      run._multiDrawCounts[j]=group.count;
      mv.multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld).toArray(dst,at);
      const n=nm.getNormalMatrix(mv).elements;
      for(let k=0;k<3;k++){
        dst[at+16+4*k]=n[k*3];dst[at+17+4*k]=n[k*3+1];dst[at+18+4*k]=n[k*3+2];
      }
      dst[at+28]=u.jointOffset.value;dst[at+29]=slot;
      dst[at+30]=Number(f.BLEND)+(m.side===T.FrontSide?2:0)+(f.M2_UNLIT?4:0);
      dst[at+31]=f.BASE_UV===1?1:0;
      u.tint.value.toArray(dst,at+32);
      dst[at+35]=u.opacity.value*u.effectAlpha.value*u.objectOpacity.value;
    }
    rows.length=written;
  }
  function dispose(){
    for(const bank of banks){bank.removeFromParent();bank.dispose();}
    invisible.dispose();
    for(const page of pages)page.dispose();
    for(const draw of draws)draw.dispose();
  }
  return {collect,compact,dispose};
}
