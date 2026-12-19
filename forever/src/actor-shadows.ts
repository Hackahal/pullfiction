import * as T from "three";
import {atmosphere,fixedLimit,movingBase} from "./atmosphere.ts";
import {lighting} from "./lighting.ts";

// One close sun view plus six faces per fixed local light. Spell lights
// never allocate a view. Keep the larger static sun map cached separately.
export const actorSize=1536,faceSize=actorSize/6,actorHeight=actorSize+faceSize*fixedLimit;
export const actorDepth={value:null as T.DepthTexture|null};
const axes=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const point=new T.Vector3(),matrix=new T.Matrix4(),frustum=new T.Frustum();

export class ActorShadows {
  private proxies=new Map<T.SkinnedMesh,T.SkinnedMesh>();
  // WebGPU uses the source rig's frame palette, including off-camera
  // casters. WebGL keeps its independent skeleton for Three's bone texture.
  readonly sources=new WeakMap<T.SkinnedMesh,T.Skeleton>();
  private active:T.SkinnedMesh[]=[];
  private spheres:T.Sphere[]=[];
  private material=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false});
  private scene=new T.Scene();
  private camera=new T.Camera();
  private target?:T.WebGLRenderTarget;
  private sun=new T.OrthographicCamera(-40,40,40,-40,.1,160.1);
  private bulb=new T.PerspectiveCamera(90,1,.16,20);
  private eye=new T.Matrix4();
  private origin=new T.Vector3();
  private scenery?:T.Mesh;
  views=Array.from({length:1+6*fixedLimit},(_,i)=>({
    x:i?(i-1)%6*faceSize:0,y:i?actorSize+Math.floor((i-1)/6)*faceSize:0,
    size:i?faceSize:actorSize,vp:new T.Matrix4(),casters:[] as T.SkinnedMesh[]
  }));
  count=0;

  add(mesh:T.SkinnedMesh){
    const materials=mesh.material as T.ShaderMaterial[];
    if(materials[0]?.uniforms.effectAlpha?.value<.4)return;
    let out=this.proxies.get(mesh);
    if(!out){
      const g=mesh.geometry,copy=new T.BufferGeometry(),indices:number[]=[];
      for(const name of ["position","skinIndex","skinWeight"])copy.setAttribute(name,g.attributes[name]);
      for(const group of g.groups){
        const m=materials[group.materialIndex??0];
        if(!m||Number(m.defines.BLEND)>1||!m.depthWrite)continue;
        for(let i=group.start;i<group.start+group.count;i++)indices.push(g.index!.array[i]);
      }
      copy.setIndex(indices);
      copy.computeBoundingSphere();
      copy.boundingSphere!.radius*=1.5;
      out=new T.SkinnedMesh(copy,this.material);
      out.frustumCulled=out.matrixAutoUpdate=false;
      out.bindMode=T.DetachedBindMode;
      // Share the evaluated bones without touching the main GL palette atlas.
      out.bind(new T.Skeleton(mesh.skeleton.bones,mesh.skeleton.boneInverses),new T.Matrix4());
      this.proxies.set(mesh,out);
    }
    if(!out.geometry.index!.count)return;
    this.sources.set(out,mesh.skeleton);
    out.matrixWorld.copy(mesh.matrixWorld);
    this.active.push(out);
  }

  private view(camera:T.Camera){
    const view=this.views[this.count];
    view.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    matrix.multiplyMatrices(view.vp,this.eye).toArray(atmosphere.value,(movingBase+4*this.count)*4);
    frustum.setFromProjectionMatrix(view.vp);
    view.casters.length=0;
    for(let i=0;i<this.active.length;i++){
      if(frustum.intersectsSphere(this.spheres[i]))view.casters.push(this.active[i]);
    }
    this.count++;
  }

  prepare(camera:T.PerspectiveCamera,staticVP:T.Matrix4,geometry:T.BufferGeometry){
    this.count=0;
    this.origin.copy(atmosphere.focus);
    const shift=(m:T.Matrix4)=>{
      m.elements[12]-=this.origin.x;m.elements[13]-=this.origin.y;m.elements[14]-=this.origin.z;
    };
    for(let i=0;i<this.active.length;i++){
      const mesh=this.active[i];
      shift(mesh.matrixWorld);
      (this.spheres[i]??=new T.Sphere()).copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
    }
    this.eye.copy(camera.matrixWorld).scale(point.set(1,1,-1));
    shift(this.eye);
    const e=this.eye.elements;
    for(let i=0;i<3;i++){
      const base=(movingBase+4*this.views.length+i)*4;
      atmosphere.value[base]=e[i];atmosphere.value[base+1]=e[4+i];atmosphere.value[base+2]=e[8+i];
    }
    const sun=this.sun;
    sun.up.set(0,0,1);
    sun.position.copy(lighting.sunDirection.value).multiplyScalar(80);
    sun.lookAt(0,0,0);sun.updateMatrixWorld();
    this.view(sun);
    const bulb=this.bulb;
    for(const light of atmosphere.fixed){
      bulb.far=Math.max(20,light.radius);bulb.updateProjectionMatrix();
      bulb.position.copy(light.position).sub(this.origin);
      for(const [x,y,z] of axes){
        bulb.up.set(0,z?1:0,z?0:1);
        bulb.lookAt(point.set(x,y,z).add(bulb.position));bulb.updateMatrixWorld();
        this.view(bulb);
      }
    }
    // Static geometry is already in the cached sun projection. Recover
    // focus-relative positions for the light cube views.
    if(this.scenery?.geometry!==geometry){
      this.scenery=new T.Mesh(geometry,this.material);
      this.scenery.frustumCulled=this.scenery.matrixAutoUpdate=false;
    }
    this.scenery.matrixWorld.copy(staticVP).invert();
    shift(this.scenery.matrixWorld);
    this.active.length=0;
  }
  get world(){return this.scenery!;}

  drawGL(renderer:T.WebGLRenderer){
    if(!this.target){
      const texture=new T.DepthTexture(actorSize,actorHeight);
      texture.compareFunction=T.LessEqualCompare;
      texture.magFilter=texture.minFilter=T.LinearFilter;
      this.target=new T.WebGLRenderTarget(actorSize,actorHeight,{depthTexture:texture,generateMipmaps:false});
      this.scene.matrixWorldAutoUpdate=false;
    }
    actorDepth.value=this.target.depthTexture;
    const prev=renderer.getRenderTarget(),clear=renderer.autoClear;
    renderer.autoClear=false;
    try{
      renderer.setRenderTarget(this.target);renderer.clear(false,true,false);
      for(let i=0;i<this.count;i++){
        const {x,y,size,vp,casters}=this.views[i];
        this.target.viewport.set(x,y,size,size);
        renderer.setRenderTarget(this.target);
        this.camera.projectionMatrix.copy(vp);
        this.scene.children.length=0;
        this.scene.children.push(...casters);
        if(i&&this.world.geometry.index!.count)this.scene.children.push(this.world);
        if(this.scene.children.length)renderer.render(this.scene,this.camera);
      }
    }finally{
      renderer.setRenderTarget(prev);renderer.autoClear=clear;
    }
  }
  dispose(){
    this.target?.dispose();this.material.dispose();
    for(const mesh of this.proxies.values()){
      mesh.skeleton.dispose();mesh.geometry.dispose();
    }
    this.proxies.clear();
  }
}
