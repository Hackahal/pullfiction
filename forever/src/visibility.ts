import * as T from "three";
import {rangeOf} from "./draw-distance.ts";
import type { TerrainCover } from "./terrain-cover.ts";

// Large ADT batches span hundreds of yards. Keep material batching, but
// submit only the cells whose actual vertex bounds intersect the frustum.
// Preserve the original index buffer for collision and arbitrary seeking.
type Cull=(f:T.Frustum)=>boolean;
type Part = {start:number;count:number;box:T.Box3;visible:boolean};

// Leave space for animated bounds, overhanging geometry, and emitters
// whose origins are just outside the image. Never narrow the GPU frustum.
export function visibilityWindow(cover?:TerrainCover,room?:import("./room-cover.ts").RoomCover) {
  let revision=-1;
  const projection=new T.Matrix4(), current=new T.Frustum(), padded=new T.Frustum();
  const eye=new T.Vector3(),lastEye=new T.Vector3();
  let ready=false, enabled=false;
  let radius=Infinity,lastRange=0;
  const closest=new T.Vector3();
  const intersects=padded.intersectsBox.bind(padded),sphere=padded.intersectsSphere.bind(padded);
  padded.intersectsBox=(box)=>box.clampPoint(lastEye,closest).distanceToSquared(lastEye)<=radius*radius&&
    intersects(box)&&(!enabled||!cover!.hidden(box.min.x,box.min.y,box.max.x,box.max.y,box.max.z))&&!room?.box(box);
  padded.intersectsSphere=(s)=>s.center.distanceToSquared(lastEye)<=(radius+s.radius)**2&&sphere(s);
  return (camera:T.Camera)=>{
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    current.setFromProjectionMatrix(projection);
    // For any point p on the map, the signed distance to a plane can
    // change by at most |delta constant| + |p| * |delta normal|. Keep
    // at least half the 12-yard guard even when reusing the draw list.
    const margin=12;
    eye.setFromMatrixPosition(camera.matrixWorld);
    const range=rangeOf(camera);
    // Terrain cover projects rays from a single eye. The map uses parallel
    // rays and can also remove the entire hillside above a selected room.
    const useCover=!!cover?.enabled&&camera instanceof T.PerspectiveCamera;
    if (ready && Math.abs(lastRange-range)<margin/2 && revision===(room?.revision??0) && enabled===useCover && lastEye.distanceToSquared(eye)<25 && current.planes.every((p,i)=>{
      const old=padded.planes[i];
      return Math.abs(old.constant-margin-p.constant)+65536*old.normal.distanceTo(p.normal)<margin/2;
    })) return;
    revision=room?.revision??0;
    padded.copy(current);
    lastEye.copy(eye);
    lastRange=range;
    radius=range?range+margin:Infinity;
    enabled=useCover;
    if (enabled) cover!.update(eye);
    for (const plane of padded.planes) plane.constant+=margin;
    ready=true;
    return padded;
  };
}

function ranges(geo:T.BufferGeometry, matrix:T.Matrix4, length:number, byMaterial:boolean) {
  const pos=geo.getAttribute("position"), index=geo.index!, point=new T.Vector3();
  const parts:Part[]=[];
  for (let first=0;first<(byMaterial?geo.groups.length:index.count);) {
    const {start,count}=byMaterial?geo.groups[first]:{start:first,count:Math.min(length,index.count-first)};
    const box=new T.Box3();
    for(let i=start;i<start+count;i++) box.expandByPoint(point.fromBufferAttribute(pos,index.getX(i)));
    parts.push({start,count,box:box.applyMatrix4(matrix),visible:true});
    first+=byMaterial?1:length;
  }
  return parts;
}

// Immutable world-space ranges retain the source index order through camera fades.
export type WorldRange={box:T.Box3;index:T.BufferAttribute;start:number;count:number;parts:Part[];terrain:boolean;parent?:WorldRange};
export const worldRanges=new WeakMap<T.BufferGeometry,Map<number,WorldRange>>();
export const residentIndices=new WeakMap<T.BufferGeometry,T.BufferAttribute>();
// A camera fade carves a set of exact subranges out of a material.
// Keep the original cells and cache only the two clipped boundary runs.
const clippedRanges=new WeakMap<WorldRange,Map<number,WorldRange>>();
export function worldRange(geo:T.BufferGeometry,start:number,count:number){
  const ranges=worldRanges.get(geo);
  if(!ranges)return;
  const whole=ranges.get(start);
  if(whole?.count===count)return whole;
  const end=start+count;
  for(const src of ranges.values()){
    if(start<src.start||end>src.start+src.count||!count)continue;
    let cuts=clippedRanges.get(src);
    if(!cuts)clippedRanges.set(src,cuts=new Map());
    const key=(start-src.start)*(src.count+1)+count;
    let cut=cuts.get(key);
    if(!cut){
      const parts:Part[]=[],box=new T.Box3();
      for(const p of src.parts){
        const lo=Math.max(start,p.start),hi=Math.min(end,p.start+p.count);
        if(lo>=hi)continue;
        parts.push(lo===p.start&&hi-lo===p.count?p:{...p,start:lo,count:hi-lo});
        box.union(p.box);
      }
      cut={index:src.index,start,count,box,parts,terrain:false,parent:src};
      cuts.set(key,cut);
    }
    return cut;
  }
}
export function clipIndices(mesh:T.Mesh, triangles=256,backend?:"compute"|"compare"):Cull {
  const geo=mesh.geometry, index=geo.index!, pos=geo.getAttribute("position");
  if (!geo.boundingBox) geo.computeBoundingBox();
  const box=geo.boundingBox!.clone().applyMatrix4(mesh.matrix);
  mesh.frustumCulled=false;
  // The ordered runs let the GPU compact terrain and water without changing blending order.
  if(backend)residentIndices.set(geo,index);
  if(index.count<=triangles*3){
    if(backend&&index.count)worldRanges.set(geo,new Map([[0,{index,box,start:0,count:index.count,terrain:geo.hasAttribute("uvw"),
      parts:[{box,start:0,count:index.count,visible:true}]}]]));
    return f=>mesh.visible=f.intersectsBox(box);
  }
  // Terrain indices are in cell order. Holes can shorten a cell, so
  // boundaries follow the vertex block rather than the triangle count.
  const parts:Part[]=[];
  if (geo.hasAttribute("uvw")) {
    const v=new T.Vector3();
    for(let start=0;start<index.count;){
      const cell=Math.floor(index.getX(start)/145), b=new T.Box3();
      for (let i=cell*145;i<cell*145+145;i++) b.expandByPoint(v.fromBufferAttribute(pos,i));
      let end=start;
      while(end<index.count && index.getX(end)<(cell+1)*145) end+=3;
      parts.push({start,count:end-start,box:b.applyMatrix4(mesh.matrix),visible:true});
      start=end;
    }
  } else parts.push(...ranges(geo,mesh.matrix,triangles*3,false));
  if(backend){
    worldRanges.set(geo,new Map([[0,{index,box,start:0,count:index.count,parts,terrain:geo.hasAttribute("uvw")}]]));
    if(backend==="compute")return f=>mesh.visible=f.intersectsBox(box);
  }
  const original=index.array, draw=new T.BufferAttribute(original.slice(),1).setUsage(T.DynamicDrawUsage);
  geo.setIndex(draw);
  geo.setDrawRange(0,index.count);
  return f=>{
    if (!f.intersectsBox(box)) return mesh.visible=false;
    let dirty=false;
    for (const p of parts) {
      const shown=f.intersectsBox(p.box);
      if (shown!==p.visible) { dirty=true;p.visible=shown; }
    }
    if (dirty) {
      let count=0;
      for (const p of parts) if (p.visible) {
        draw.array.set(original.subarray(p.start,p.start+p.count),count);
        count+=p.count;
      }
      geo.setDrawRange(0,count);
      if (count) {
        draw.clearUpdateRanges();
        draw.addUpdateRange(0,count);
        draw.needsUpdate=true;
      }
    }
    return mesh.visible=geo.drawRange.count>0;
  };
}

export function clipBuilding(mesh:T.Mesh,compute=false) {
  // WMO placements share vertex buffers, never a mutable list of draws.
  const src=mesh.geometry;
  if (!src.boundingBox) src.computeBoundingBox();
  const box=src.boundingBox!.clone().applyMatrix4(mesh.matrix);
  mesh.frustumCulled=false;
  const parts=ranges(src,mesh.matrix,0,true);
  const geo=new T.BufferGeometry();
  geo.setIndex(src.index);
  for(const [name,value] of Object.entries(src.attributes)) geo.setAttribute(name,value);
  geo.boundingSphere=src.boundingSphere;
  mesh.geometry=geo;
  if(compute){
    const groups=new Map<number,WorldRange>(),index=src.index!,pos=src.getAttribute("position");
    const point=new T.Vector3();
    for(const part of parts){
      const {start,count}=part;
      const span=part.box.getSize(point).length();
      if(count<384&&span<35){
        groups.set(start,{index,start,count,box:part.box,parts:[part],terrain:false});
        continue;
      }
      // Preserve source order and triangle boundaries even for blended surfaces.
      // A single material can cover several disconnected towers or the
      // full canopy of a tree. Retain small runs on sprawling geometry.
      const target=span>150?2:span>60?6:span>=35?16:64;
      const runs:Part[]=[],stride=3*Math.max(target,Math.ceil(count/(3*256)));
      for(let i=start;i<start+count;i+=stride){
        const box=new T.Box3(),end=Math.min(start+count,i+stride);
        for(let k=i;k<end;k++)box.expandByPoint(point.fromBufferAttribute(pos,index.getX(k)).applyMatrix4(mesh.matrix));
        runs.push({start:i,count:end-i,box,visible:true});
      }
      groups.set(start,{index,start,count,box:part.box,parts:runs,terrain:false});
    }
    if(groups.size)worldRanges.set(geo,groups);
  }
  const clip=(f:T.Frustum)=>{
    if (!f.intersectsBox(box)) return mesh.visible=false;
    geo.groups.length=0;
    for(let i=0;i<parts.length;i++) if (f.intersectsBox(parts[i].box)) geo.groups.push(src.groups[i]);
    return mesh.visible=geo.groups.length>0;
  };
  // Do not feed the clipped list back to the silhouette builder. It must
  // always see the current frustum and blocker state without last frame's cuts.
  let saved:typeof geo.groups|undefined;
  const subset:typeof geo.groups=[];
  function restore(){
    if(saved){geo.groups=saved;saved=undefined;}
  }
  function occlude(room:import("./room-cover.ts").RoomCover){
    if(!mesh.visible)return;
    subset.length=0;
    for(const g of geo.groups){
      const p=parts[g.materialIndex??0];
      if(!p||g.start<p.start||g.start+g.count>p.start+p.count||!room.box(p.box))subset.push(g);
    }
    if(subset.length!==geo.groups.length){
      saved=geo.groups;geo.groups=subset;
    }
  }
  return Object.assign(clip,{occlude,restore});
}

// A tile outside the frustum is pruned before Three visits its materials.
export function clipTile(tile:T.Group,backend?:"compute"|"compare"):Cull {
  const box=new T.Box3(), children:Cull[]=[];
  for (const child of tile.children) if (child instanceof T.Mesh) {
    children.push(clipIndices(child,256,backend));
    box.union(child.geometry.boundingBox!.clone().applyMatrix4(child.matrix));
  }
  return f=>{
    if (box.isEmpty() || !f.intersectsBox(box)) return tile.visible=false;
    let shown=false;
    for (const test of children) if (test(f)) shown=true;
    return tile.visible=shown;
  };
}
