import * as T from "three";
import {transitionLayer,visibilityStep,type Fade} from "./object-fade.ts";

type Shape={xyz:T.BufferAttribute|T.InterleavedBufferAttribute;index:T.BufferAttribute;
  parts:{box:T.Box3;start:number;end:number;skip:number}[];faces:Uint32Array;island:Uint32Array};
const shapes=new WeakMap<T.BufferGeometry,Shape>();

// A WMO group can contain the entire room. Identify connected objects
// across texture seams. Where a single welded shell spans the environment,
// retain the original independent mesh islands instead of removing the room.
function islands(geo:T.BufferGeometry){
  const pos=geo.getAttribute("position"),index=geo.index!;
  const parent=Uint32Array.from({length:pos.count},(_,i)=>i);
  function root(i:number){
    while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  }
  for(const g of geo.groups)for(let k=g.start;k<g.start+g.count;k+=3){
    const a=root(index.getX(k));
    parent[root(index.getX(k+1))]=a;parent[root(index.getX(k+2))]=a;
  }
  const native=parent.map((_,i)=>root(i)),weld=new Map<string,number>(),point=new T.Vector3();
  for(let i=0;i<pos.count;i++){
    point.fromBufferAttribute(pos,i).multiplyScalar(1000).round();
    const key=point.x+","+point.y+","+point.z;
    const other=weld.get(key);
    if(other===undefined)weld.set(key,i);else parent[root(i)]=root(other);
  }
  const boxes=new Map<number,T.Box3>();
  for(let i=0;i<pos.count;i++){
    const id=root(i);
    if(!boxes.has(id))boxes.set(id,new T.Box3());
    boxes.get(id)!.expandByPoint(point.fromBufferAttribute(pos,i));
  }
  const split=new Set<number>();
  for(const [id,b] of boxes)if(b.getSize(point).length()>125)split.add(id);
  return parent.map((_,i)=>split.has(root(i))?native[i]:root(i));
}

function geometry(geo:T.BufferGeometry,building:boolean){
  let shape=shapes.get(geo);
  if(shape)return shape;
  const xyz=geo.getAttribute("position"),index=geo.index!,point=new T.Vector3();
  const parts:Shape["parts"]=[],faces=new Uint32Array(index.count/3);
  // Build once over drawable faces only. Keep the client's index order
  // intact and partition a separate list of triangle offsets in place.
  let n=0;
  for(const g of geo.groups)for(let k=g.start;k<g.start+g.count;k+=3)faces[n++]=k;
  const centers=new Float32Array(index.count);
  for(let i=0;i<n;i++){
    const k=faces[i];
    for(let j=k;j<k+3;j++){
      point.fromBufferAttribute(xyz,index.getX(j));
      centers[k]+=point.x/3;centers[k+1]+=point.y/3;centers[k+2]+=point.z/3;
    }
  }
  function split(start:number,end:number,level:number){
    const box=new T.Box3(),node={box,start,end,skip:0};
    parts.push(node);
    if(end-start<=10||level>24){
      for(let i=start;i<end;i++)for(let j=faces[i];j<faces[i]+3;j++)
        box.expandByPoint(point.fromBufferAttribute(xyz,index.getX(j)));
    }else{
      for(let i=start;i<end;i++)box.expandByPoint(point.fromArray(centers,faces[i]));
      const size=box.getSize(point);
      const axis=size.x>size.y&&size.x>size.z?0:size.y>size.z?1:2;
      const pivot=box.getCenter(point).getComponent(axis);
      let mid=start;
      for(let i=start;i<end;i++)if(centers[faces[i]+axis]<pivot){
        const face=faces[i];faces[i]=faces[mid];faces[mid++]=face;
      }
      if(mid===start||mid===end)mid=(start+end)>>1;
      node.end=start;
      box.copy(split(start,mid,level+1)).union(split(mid,end,level+1));
    }
    node.skip=parts.length;
    return box;
  }
  if(n)split(0,n,0);
  shape={xyz,index,faces,parts,island:building?islands(geo):new Uint32Array(xyz.count)};
  shapes.set(geo,shape);
  return shape;
}

type Subject={foot:T.Vector3;body:T.Vector3;head:T.Vector3;radius:number};
export function sceneBlockers(){
  const layer=transitionLayer(),side=new T.Vector3(),forward=new T.Vector3();
  let time=0,snap=true,animating=false;
  function step(old:Fade|undefined,blocked:boolean){
    const fade=visibilityStep(old,blocked,time,snap);
    if(fade&&(!blocked||fade.progress>0))animating=true;
    return fade;
  }
  const eye=new T.Vector3(),bounds=new T.Box3(),frustum=new T.Frustum(),vp=new T.Matrix4();
  const subjects:Subject[]=[],a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  const ray=new T.Ray(),hit=new T.Vector3(),localEye=new T.Vector3(),end=new T.Vector3();
  const segment=new T.Box3(),sphere=new T.Sphere(),inverse=new T.Matrix4();
  const protectedIDs=new Set<number>(),blocked=new Set<number>();
  let count=0;
  function reset(camera:T.PerspectiveCamera,now=0,immediate=true){
    time=now;snap=immediate;animating=false;layer.reset();
    side.setFromMatrixColumn(camera.matrixWorld,0).normalize();
    forward.set(-side.y,side.x,0).normalize();
    count=0;eye.copy(camera.position);
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    bounds.makeEmpty().expandByPoint(eye);
  }
  function add(p:{x:number;y:number;z:number},height:number,radius=0){
    const h=Math.max(.35,height);
    sphere.center.set(p.x,p.y,p.z+h*.5);sphere.radius=Math.max(.75,h*.55);
    if(!frustum.intersectsSphere(sphere))return;
    const s=subjects[count]??={foot:new T.Vector3(),body:new T.Vector3(),head:new T.Vector3(),radius};
    s.radius=radius;
    count++;
    s.foot.set(p.x,p.y,p.z);
    s.body.set(p.x,p.y,p.z+h*.44);
    s.head.set(p.x,p.y,p.z+h*.83);
    bounds.expandByPoint(s.foot);bounds.expandByPoint(s.head);
    if(radius){
      bounds.expandByPoint(a.copy(s.body).addScalar(radius));
      bounds.expandByPoint(a.copy(s.body).addScalar(-radius));
      bounds.expandByPoint(a.copy(eye).addScalar(radius*.5));
      bounds.expandByPoint(a.copy(eye).addScalar(-radius*.5));
    }
  }
  function trace(shape:Shape,from:T.Vector3,to:T.Vector3,save:Set<number>,support=false){
    const {index,xyz,parts,island,faces}=shape;
    ray.origin.copy(from);
    ray.direction.subVectors(to,from);
    const length=ray.direction.length();
    if(length<.001)return;
    ray.direction.divideScalar(length);
    segment.makeEmpty().expandByPoint(from).expandByPoint(to);
    for(let node=0;node<parts.length;){
      const part=parts[node++];
      if(!segment.intersectsBox(part.box)||!ray.intersectsBox(part.box)){node=part.skip;continue;}
      for(let face=part.start;face<part.end;face++){
        const k=faces[face],i=index.getX(k),id=island[i];
        if(save.has(id)||(!support&&protectedIDs.has(id)))continue;
        a.fromBufferAttribute(xyz,i);b.fromBufferAttribute(xyz,index.getX(k+1));c.fromBufferAttribute(xyz,index.getX(k+2));
        if(!ray.intersectTriangle(a,b,c,false,hit))continue;
        if(hit.distanceToSquared(from)<length*length)save.add(id);
      }
    }
  }
  const from=new T.Vector3(),shift=new T.Vector3();
  type RayCache=Subject&{hits:Set<number>};
  function find(geo:T.BufferGeometry,inv:T.Matrix4,building:boolean,cache?:RayCache[]){
    const shape=geometry(geo,building);
    blocked.clear();protectedIDs.clear();
    localEye.copy(eye).applyMatrix4(inv);
    for(let i=0;i<count;i++){
      const s=subjects[i];
      // A building placement is immutable. Stationary players seen from
      // the same camera have exactly the same six obstruction rays. Cache
      // their independent hits before applying this frame's floor protection.
      let hits=blocked;
      if(cache){
        let prior=cache[i];
        if(prior&&prior.radius===s.radius&&prior.head.equals(s.head)&&prior.body.equals(s.body)){
          for(const id of prior.hits)blocked.add(id);
          continue;
        }
        prior??=cache[i]={head:new T.Vector3(),body:new T.Vector3(),foot:new T.Vector3(),radius:0,hits:new Set()};
        prior.head.copy(s.head);prior.body.copy(s.body);prior.radius=s.radius;
        hits=prior.hits;hits.clear();
      }
      trace(shape,from.copy(s.body).applyMatrix4(inv),localEye,hits);
      if(!building&&blocked.size)break;
      trace(shape,from.copy(s.head).applyMatrix4(inv),localEye,hits);
      if(!building&&blocked.size)break;
      if(s.radius){
        // A corridor rather than rays converging to a pinhole at the
        // lens. This anticipates a pillar entering from either side.
        for(let j=0;j<4;j++){
          shift.copy(j<2?side:forward).multiplyScalar(j%2?-1:1);
          from.copy(s.body).addScaledVector(shift,s.radius).applyMatrix4(inv);
          end.copy(eye).addScaledVector(shift,s.radius*.5).applyMatrix4(inv);
          trace(shape,from,end,hits);
          if(!building&&blocked.size)break;
        }
      }
      if(cache)for(const id of hits)blocked.add(id);
      if(!building&&blocked.size)break;
    }
    // Never hide a surface supporting a unit, even if it obstructs another.
    if(blocked.size){
      for(let i=0;i<count;i++){
        const foot=subjects[i].foot;
        from.copy(foot);from.z+=.38;from.applyMatrix4(inv);
        end.copy(foot);end.z-=.55;end.applyMatrix4(inv);
        trace(shape,from,end,protectedIDs,true);
      }
      for(const id of protectedIDs)blocked.delete(id);
    }
    return blocked;
  }
  function overlaps(cell:T.Sphere){
    return count>0&&bounds.intersectsSphere(cell)&&frustum.intersectsSphere(cell);
  }
  function prop(geo:T.BufferGeometry,poses:Float64Array,balls:Float64Array,id:number){
    if(!count)return false;
    sphere.center.fromArray(balls,id*4);sphere.radius=balls[id*4+3];
    if(!bounds.intersectsSphere(sphere)||!frustum.intersectsSphere(sphere))return false;
    inverse.fromArray(poses,id*16).invert();
    return !!find(geo,inverse,false).size;
  }
  function building(geo:T.BufferGeometry,matrix:T.Matrix4){
    if(!geo.boundingBox)geo.computeBoundingBox();
    const box=geo.boundingBox!.clone().applyMatrix4(matrix),inv=matrix.clone().invert();
    const hidden=new Map<number,Fade>();
    const ranges=new Map<number,T.BufferGeometry["groups"]>();
    function draws(id:number){
      let parts=ranges.get(id);
      if(parts)return parts;
      const {island,index}=geometry(geo,true);
      ranges.set(id,parts=[]);
      for(const g of geo.groups){
        let part:T.BufferGeometry["groups"][number]|undefined;
        for(let i=g.start;i<g.start+g.count;i+=3){
          if(island[index.getX(i)]!==id)continue;
          if(part&&part.start+part.count===i)part.count+=3;
          else parts.push(part={start:i,count:3,materialIndex:g.materialIndex});
        }
      }
      return parts;
    }
    // A turn can change the frustum without changing which islands
    // are fading. Reuse the ordered cuts for each immutable source group.
    type Groups=T.BufferGeometry["groups"];
    const cuts=new Map<Groups[number],Groups>();
    const cache:RayCache[]=[],lastEye=new T.Vector3(),lastSide=new T.Vector3();
    function update(mesh?:T.Mesh<T.BufferGeometry,T.ShaderMaterial[]>){
      if(!eye.equals(lastEye)||!side.equals(lastSide)){
        cache.length=0;lastEye.copy(eye);lastSide.copy(side);
      }
      const next=count&&box.intersectsBox(bounds)?find(geo,inv,true,cache):undefined;
      let dirty=false;
      if(next)for(const id of next)if(!hidden.has(id)){
        hidden.set(id,step(undefined,true)!);dirty=true;
      }
      for(const [id,old] of hidden){
        const fade=protectedIDs.has(id)&&next?undefined:step(old,!!next?.has(id));
        if(!fade){hidden.delete(id);dirty=true;continue;}
        hidden.set(id,fade);
        if(mesh&&fade.opacity>0)layer.show(mesh,fade.opacity).geometry.groups=draws(id);
      }
      if(dirty)cuts.clear();
      return dirty;
    }
    // Coalesce consecutive visible triangles. Neither the immutable
    // vertex/index buffers nor another placement's draw list changes.
    function filter(output:T.BufferGeometry){
      if(!hidden.size)return;
      const {island,index}=geometry(geo,true),groups=output.groups;
      output.groups=[];
      for(const g of groups){
        let visible=cuts.get(g);
        if(!visible){
          visible=[];
          let first=g.start;
          const stop=g.start+g.count;
          for(let i=g.start;i<stop;i+=3)if(hidden.has(island[index.getX(i)])){
            if(i>first)visible.push({start:first,count:i-first,materialIndex:g.materialIndex});
            first=i+3;
          }
          if(stop>first)visible.push(first===g.start?g:{start:first,count:stop-first,materialIndex:g.materialIndex});
          cuts.set(g,visible);
        }
        for(const part of visible)output.groups.push(part);
      }
    }
    return {update,filter};
  }
  return {reset,add,overlaps,prop,building,step,layer,get animating(){return animating;},get active(){return count>0;}};
}
export type SceneBlockers=ReturnType<typeof sceneBlockers>;
