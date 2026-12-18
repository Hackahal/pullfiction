import * as T from "three";
import {transitionLayer,visibilityStep,type Fade} from "./object-fade.ts";

type Shape={xyz:T.BufferAttribute|T.InterleavedBufferAttribute;index:T.BufferAttribute;
  parts:{box:T.Box3;start:number;end:number;skip:number}[];faces:Uint32Array;section:Uint32Array};
const shapes=new WeakMap<T.BufferGeometry,Shape>();

// A room may share indices across walls, stairs and the floor. Join faces
// across UV seams, but only across a full edge and a gentle bend. The
// resulting sections stay fixed as the camera moves, even on welded meshes.
function sections(geo:T.BufferGeometry){
  const pos=geo.getAttribute("position"),index=geo.index!;
  function root(parent:Uint32Array,i:number){
    while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  }
  const weld=new Map<string,number>(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  const vertex=Uint32Array.from({length:pos.count},(_,i)=>{
    a.fromBufferAttribute(pos,i).multiplyScalar(1000).round();
    const key=a.x+","+a.y+","+a.z;
    if(!weld.has(key))weld.set(key,i);
    return weld.get(key)!;
  });
  const patches=Uint32Array.from({length:index.count/3},(_,i)=>i),connected=patches.slice();
  const owner=new Int32Array(pos.count).fill(-1);
  function attach(i:number,k:number){
    if(owner[i]<0)owner[i]=k;
    else connected[root(connected,k)]=root(connected,owner[i]);
  }
  const edges=new Map<number,number>(),normals=new Float32Array(index.count);
  const normal=new T.Vector3(),other=new T.Vector3();
  function join(i:number,j:number,k:number){
    const key=Math.min(i,j)*pos.count+Math.max(i,j),prior=edges.get(key);
    if(prior===undefined)edges.set(key,k);
    else if(normal.dot(other.fromArray(normals,prior))>.85)patches[root(patches,k/3)]=root(patches,prior/3);
  }
  for(const g of geo.groups)for(let k=g.start;k<g.start+g.count;k+=3){
    const i=vertex[index.getX(k)],j=vertex[index.getX(k+1)],l=vertex[index.getX(k+2)];
    T.Triangle.getNormal(a.fromBufferAttribute(pos,i),b.fromBufferAttribute(pos,j),c.fromBufferAttribute(pos,l),normal);
    normal.toArray(normals,k);
    attach(i,k/3);attach(j,k/3);attach(l,k/3);
    join(i,j,k);join(j,l,k);join(l,i,k);
  }
  // Keep compact, freestanding architecture together. A faceted column
  // or ornate arch would otherwise leave floating trim when it fades.
  const boxes=new Map<number,T.Box3>();
  for(let i=0;i<owner.length;i++)if(owner[i]>=0){
    const id=root(connected,owner[i]);
    if(!boxes.has(id))boxes.set(id,new T.Box3());
    boxes.get(id)!.expandByPoint(a.fromBufferAttribute(pos,i));
  }
  const compact=new Set<number>();
  for(const [id,box] of boxes){
    const size=box.getSize(a);
    if(size.length()<80&&size.z>Math.min(size.x,size.y)*.7)compact.add(id);
  }
  // A tall room can fit the same bounds as a tower. Keep a broad
  // horizontal deck independent even when welded to its walls.
  const decks=new Map<number,number>();
  for(const g of geo.groups)for(let k=g.start;k<g.start+g.count;k+=3){
    const id=root(connected,k/3);
    if(!compact.has(id)||Math.abs(normals[k+2])<.95)continue;
    const patch=root(patches,k/3),box=boxes.get(id)!;
    a.fromBufferAttribute(pos,index.getX(k));
    if(a.z>(box.min.z+box.max.z)*.5)continue;
    b.fromBufferAttribute(pos,index.getX(k+1)).sub(a);
    c.fromBufferAttribute(pos,index.getX(k+2)).sub(a);
    const area=(decks.get(patch)??0)+Math.abs(b.x*c.y-b.y*c.x)*.5;
    decks.set(patch,area);
    const size=box.getSize(a);
    if(area>Math.max(16,size.x*size.y*.65))compact.delete(id);
  }
  return patches.map((_,i)=>{
    const id=root(connected,i);
    return compact.has(id)?id:root(patches,i);
  });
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
  shape={xyz,index,faces,parts,section:building?sections(geo):new Uint32Array(index.count/3)};
  shapes.set(geo,shape);
  return shape;
}

type Subject={foot:T.Vector3;body:T.Vector3;head:T.Vector3;radius:number};
export function sceneBlockers(){
  const layer=transitionLayer(),side=new T.Vector3();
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
    count=0;eye.copy(camera.position);
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    bounds.makeEmpty().expandByPoint(eye);
  }
  function add(p:{x:number;y:number;z:number},height:number){
    const h=Math.max(.35,height),radius=Math.min(2,h*.17);
    sphere.center.set(p.x,p.y,p.z+h*.5);sphere.radius=Math.max(.75,h*.55);
    if(!frustum.intersectsSphere(sphere))return;
    const s=subjects[count]??={foot:new T.Vector3(),body:new T.Vector3(),head:new T.Vector3(),radius};
    s.radius=radius;
    count++;
    s.foot.set(p.x,p.y,p.z);
    s.body.set(p.x,p.y,p.z+Math.min(h*.62,Math.max(1.24,h*.44)));
    s.head.set(p.x,p.y,p.z+h*.83);
    bounds.expandByPoint(s.foot);bounds.expandByPoint(s.head);
    bounds.expandByPoint(a.copy(s.body).addScaledVector(side,radius));
    bounds.expandByPoint(a.copy(s.body).addScaledVector(side,-radius));
  }
  const seen=new Set<number>(),sample=new Set<number>();
  // Segment fractions are invariant under the placement transform.
  function trace(shape:Shape,from:T.Vector3,to:T.Vector3,save:Set<number>,minFraction=0){
    const {index,xyz,parts,section,faces}=shape;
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
        const k=faces[face],i=index.getX(k),id=section[k/3];
        if(save.has(id))continue;
        a.fromBufferAttribute(xyz,i);b.fromBufferAttribute(xyz,index.getX(k+1));c.fromBufferAttribute(xyz,index.getX(k+2));
        if(!ray.intersectTriangle(a,b,c,false,hit))continue;
        const d2=hit.distanceToSquared(from);
        if(d2<length*length&&d2>=minFraction*minFraction*length*length)save.add(id);
      }
    }
  }
  const from=new T.Vector3(),sight=new T.Line3(),nearest=new T.Vector3();
  type RayCache=Subject&{hits:Set<number>};
  function find(geo:T.BufferGeometry,inv:T.Matrix4,building:boolean,cache?:RayCache[]){
    const shape=geometry(geo,building);
    blocked.clear();protectedIDs.clear();
    localEye.copy(eye).applyMatrix4(inv);
    for(let i=0;i<count;i++){
      const s=subjects[i];
      // Bound the entire sample cone before visiting a prop's triangles.
      if(!building){
        sight.set(eye,s.body).closestPointToPoint(sphere.center,true,nearest);
        const reach=sphere.radius+s.radius+s.head.z-s.body.z;
        if(nearest.distanceToSquared(sphere.center)>reach*reach)continue;
      }
      // A building placement is immutable. Stationary players seen from
      // the same camera have exactly the same obstruction rays. Cache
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
      // Require coverage of two distinct points on this actor by the
      // same section. All samples converge at the actual lens. Ignore
      // intersections inside the actor and below waist-high scenery.
      seen.clear();
      const samples=s.radius>.6?6:4;
      for(let j=0;j<samples;j++){
        if(j===samples-1&&!seen.size)break;
        from.copy(j===1?s.head:s.body);
        if(j>=4)from.lerp(s.head,.6);
        if(j>=2)from.addScaledVector(side,j%2?-s.radius:s.radius);
        const dz=eye.z-from.z;
        let minFraction=s.radius/Math.max(.001,eye.distanceTo(from));
        const clearance=s.foot.z+1.15-from.z;
        if(clearance>0){
          if(dz<=clearance)continue;
          minFraction=Math.max(minFraction,clearance/dz);
        }
        sample.clear();
        trace(shape,from.applyMatrix4(inv),localEye,sample,minFraction);
        for(const id of sample){
          if(seen.has(id))hits.add(id);
          else seen.add(id);
        }
        if(!building&&hits.size)break;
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
        trace(shape,from,end,protectedIDs);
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
    // Keep small decorative placements even when seen directly overhead.
    if(sphere.radius<.85||!bounds.intersectsSphere(sphere)||!frustum.intersectsSphere(sphere))return false;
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
      const {section}=geometry(geo,true);
      ranges.set(id,parts=[]);
      for(const g of geo.groups){
        let part:T.BufferGeometry["groups"][number]|undefined;
        for(let i=g.start;i<g.start+g.count;i+=3){
          if(section[i/3]!==id)continue;
          if(part&&part.start+part.count===i)part.count+=3;
          else parts.push(part={start:i,count:3,materialIndex:g.materialIndex});
        }
      }
      return parts;
    }
    // A turn can change the frustum without changing which sections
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
        const fade=step(old,!!next?.has(id));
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
      const {section}=geometry(geo,true),groups=output.groups;
      output.groups=[];
      for(const g of groups){
        let visible=cuts.get(g);
        if(!visible){
          visible=[];
          let first=g.start;
          const stop=g.start+g.count;
          for(let i=g.start;i<stop;i+=3)if(hidden.has(section[i/3])){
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
