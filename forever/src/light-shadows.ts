import {Irradiance} from "./probes.ts";
import {graphics} from "./graphics.ts";
import {ActorShadows} from "./actor-shadows.ts";
import * as T from "three";
import {atmosphere,shadowBase,probeBase} from "./atmosphere.ts";
import {lighting} from "./lighting.ts";

export const sunSize=2048,sunDepth=320;
export const depthAtlas={value:null as T.DepthTexture|null};
export type StaticCaster={geometry:T.BufferGeometry;index:T.BufferAttribute;matrix:T.Matrix4;materials?:T.Material[]};
export const shadowFrames=new WeakMap<T.Object3D,LightShadows>();

// Keep source indices independent of camera culling and cutaway fades.
// Project static geometry once per light-space cell. An integral texel shift
// between cells keeps the penumbra stable while orbiting or following a boss.
const span=256,cell=span/16;
const point=new T.Vector3(),matrix=new T.Matrix4(),frustum=new T.Frustum(),bounds=new T.Sphere();
function project(world:StaticCaster[],vp:T.Matrix4){
  frustum.setFromProjectionMatrix(vp);
  const visible:StaticCaster[]=[];
  let vertices=0,indices=0;
  for(const src of world){
    const g=src.geometry;
    if(!g.boundingSphere)g.computeBoundingSphere();
    if(!frustum.intersectsSphere(bounds.copy(g.boundingSphere!).applyMatrix4(src.matrix)))continue;
    visible.push(src);
    vertices+=g.attributes.position.count;
    indices+=src.index.count;
  }
  const position=new T.BufferAttribute(new Float32Array(vertices*3),3);
  const colors=new T.Uint8BufferAttribute(new Uint8Array(vertices*4),4,true);
  const index=new Uint32Array(indices);
  // Reserve one contiguous range per cutout texture. Keep all triangles
  // in the same index buffer for local light views and batch opaque ones.
  const masks=new Map<T.Texture,number[]>();
  let base=0,cursor=0;
  for(const src of visible){
    const g=src.geometry,source=g.attributes.position;
    matrix.multiplyMatrices(vp,src.matrix);
    for(let i=0;i<source.count;i++){
      point.fromBufferAttribute(source,i).applyMatrix4(matrix);
      position.setXYZ(base+i,point.x,point.y,point.z);
      const t=g.attributes.tint;
      if(t)colors.setXYZW(base+i,t.getX(i),t.getY(i),t.getZ(i),1);
      else colors.setXYZW(base+i,.65,.65,.65,0);
    }
    const add=(start:number,count:number)=>{
      for(let j=start;j<start+count;j++)index[cursor++]=base+src.index.array[j];
    };
    if(src.materials){
      for(const group of g.groups){
        const m=src.materials[group.materialIndex??0];
        if(!m?.depthWrite||m.transparent)continue;
        const map=m instanceof T.ShaderMaterial&&m.defines.BLEND===1?m.uniforms.primary?.value:null;
        if(map instanceof T.Texture&&g.attributes.uv){
          let list=masks.get(map);
          if(!list)masks.set(map,list=[]);
          for(let j=group.start;j<group.start+group.count;j++)list.push(base+src.index.array[j]);
        }else add(group.start,group.count);
      }
    }else add(0,src.index.count);
    base+=source.count;
  }
  const geometry=new T.BufferGeometry();
  if(masks.size){
    const uv=new T.BufferAttribute(new Float32Array(vertices*2),2);
    base=0;
    for(const {geometry:g} of visible){
      const attr=g.attributes.uv;
      if(attr)for(let i=0;i<attr.count;i++)uv.setXY(base+i,attr.getX(i),attr.getY(i));
      base+=g.attributes.position.count;
    }
    geometry.setAttribute("uv",uv);
    geometry.addGroup(0,cursor,0);
    const textures=[...masks.keys()];
    geometry.userData.cutouts=textures;
    for(const list of masks.values()){
      index.set(list,cursor);
      geometry.addGroup(cursor,list.length,geometry.groups.length);
      cursor+=list.length;
    }
  }
  geometry.setAttribute("probeTint",colors);
  geometry.setAttribute("position",position);
  geometry.setIndex(new T.BufferAttribute(index.subarray(0,cursor),1));
  return geometry;
}

export class LightShadows {
  private field=new Irradiance();
  private center=new T.Vector3();
  private direction=new T.Vector3();
  readonly moving=new ActorShadows();
  private sun=new T.OrthographicCamera(-span/2,span/2,span/2,-span/2,.1,sunDepth+.1);
  private vp=new T.Matrix4();
  private orientation=new T.Matrix3();
  private scene=new T.Scene();
  private camera=new T.Camera();
  private material=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false});
  private target?:T.WebGLRenderTarget;
  private rendered?:T.BufferGeometry;
  private masked=new Map<T.Texture,T.MeshBasicMaterial>();
  geometry?:T.BufferGeometry;

  prepare(camera:T.PerspectiveCamera,world:StaticCaster[]){
    const sun=this.sun,dir=lighting.sunDirection.value;
    const changed=!this.geometry||!dir.equals(this.direction);
    if(changed){
      this.direction.copy(dir);
      sun.up.set(0,0,1);
      sun.position.copy(dir);
      sun.lookAt(0,0,0);
      sun.updateMatrixWorld();
      this.orientation.setFromMatrix4(sun.matrixWorldInverse);
    }
    point.copy(atmosphere.focus).applyMatrix3(this.orientation);
    point.divideScalar(cell).round().multiplyScalar(cell);
    if(changed||!this.geometry||!point.equals(this.center)){
      this.center.copy(point);
      sun.position.copy(point).applyQuaternion(sun.quaternion).addScaledVector(dir,sunDepth/2);
      sun.updateMatrixWorld();
      this.vp.multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse);
      this.geometry?.dispose();
      this.geometry=project(world,this.vp);
      this.field.bake(this.geometry,matrix.copy(this.vp).invert(),dir,atmosphere.focus);
    }
    this.field.center.toArray(atmosphere.value,probeBase*4);
    atmosphere.value[probeBase*4+3]=graphics.bounce/100;
    atmosphere.value.set(this.field.data,(probeBase+1)*4);
    // Camera-space sight has positive depth, unlike Three's eye coordinates.
    matrix.multiplyMatrices(this.vp,camera.matrixWorld).scale(point.set(1,1,-1));
    matrix.toArray(atmosphere.value,shadowBase*4);
    this.moving.prepare(camera,this.vp,this.geometry);
  }

  drawGL(renderer:T.WebGLRenderer){
    this.moving.drawGL(renderer);
    const geometry=this.geometry!;
    if(!this.target){
      const texture=new T.DepthTexture(2*sunSize,sunSize);
      texture.compareFunction=T.LessEqualCompare;
      texture.minFilter=texture.magFilter=T.LinearFilter;
      this.target=new T.WebGLRenderTarget(2*sunSize,sunSize,{depthTexture:texture,generateMipmaps:false});
    }
    depthAtlas.value=this.target.depthTexture;
    if(this.rendered===geometry)return;
    const prev=renderer.getRenderTarget(),clear=renderer.autoClear;
    try{
      renderer.autoClear=false;
      renderer.setRenderTarget(this.target);
      renderer.clear(false,true,false);
      this.scene.clear();
      if(geometry.index!.count){
        const masks:T.Texture[]|undefined=geometry.userData.cutouts;
        const materials=masks?[this.material,...masks.map(map=>{
          let m=this.masked.get(map);
          if(!m){
            m=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false,map,alphaTest:.50196});
            this.masked.set(map,m);
          }
          return m;
        })]:this.material;
        const mesh=new T.Mesh(geometry,materials);
        mesh.frustumCulled=false;
        this.scene.add(mesh);
        // Right tile covers the central quarter at four times the density.
        for(let tile=0;tile<2;tile++){
          this.target.viewport.set(tile*sunSize,0,sunSize,sunSize);
          renderer.setRenderTarget(this.target);
          mesh.scale.set(tile?4:1,tile?4:1,1);
          renderer.render(this.scene,this.camera);
        }
      }
      this.rendered=geometry;
    }finally{
      renderer.setRenderTarget(prev);renderer.autoClear=clear;
    }
  }
  dispose(){
    this.moving.dispose();
    this.target?.dispose();
    this.geometry?.dispose();
    for(const m of this.masked.values())m.dispose();
    this.material.dispose();
  }
}
