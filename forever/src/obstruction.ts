import * as T from "three";

// Static collision only. Compact per-model hulls are shared by all placements.
// These meshes are ray targets and never attached to the draw scene.
export function modelHull(bytes:Uint8Array) {
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const count=d.getUint32(236,true), tri=d.getUint32(240,true);
  const n=d.getUint32(244,true), pos=d.getUint32(248,true);
  if (!count || !n) return;
  if (count%3 || tri+count*2>d.byteLength || pos+n*12>d.byteLength)
    throw Error("Invalid model collision hull");
  const vertices=new Float32Array(n*3);
  const indices=new Uint16Array(count);
  for (let i=0;i<vertices.length;i++) vertices[i]=d.getFloat32(pos+i*4,true);
  for (let i=0;i<count;i++) {
    indices[i]=d.getUint16(tri+i*2,true);
    if (indices[i]>=n) throw Error("Invalid model hull index");
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.BufferAttribute(vertices,3));
  geo.setIndex(new T.BufferAttribute(indices,1));
  return geo;
}

// ADT and WMO index buffers retain spatial locality. Bound short consecutive
// runs in local space, once per geometry, without duplicating any triangles.
const run=32*3;
function ranges(geometry:T.BufferGeometry) {
  const index=geometry.index!, position=geometry.getAttribute("position");
  const {start,count}=geometry.drawRange, first=Math.max(0,start);
  const end=Math.min(index.count,start+count);
  const bounds=new Float64Array(6*Math.ceil(Math.max(0,end-first)/run));
  const box=new T.Box3(), point=new T.Vector3();
  for(let i=first,p=0;i<end;i+=run,p+=6) {
    box.makeEmpty();
    const stop=Math.min(end,i+run);
    for(let j=i;j<stop;j++) box.expandByPoint(point.fromBufferAttribute(position,index.getX(j)));
    box.min.toArray(bounds,p);
    box.max.toArray(bounds,p+3);
  }
  return {index,position,first,end,bounds};
}

type Hull={
  parts:ReturnType<typeof ranges>; matrix:T.Matrix4; inverse:T.Matrix4;
  box:T.Box3; visited:number;
};

export function obstructions() {
  const ray=new T.Ray(), local=new T.Ray(), dir=ray.direction;
  const segment=new T.Box3(), point=new T.Vector3();
  const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3();
  const bins=new Map<number,Hull[]>(), shared=new WeakMap<T.BufferGeometry,Hull["parts"]>();
  const grid=(v:number)=>Math.floor(v/64);
  let frame=0, cached=false;
  function add(geometry:T.BufferGeometry, matrix?:T.Matrix4) {
    if (!geometry.index?.count) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const world=matrix?.clone() ?? new T.Matrix4();
    const box=geometry.boundingBox!.clone().applyMatrix4(world), {min,max}=box;
    if ((grid(max.x)-grid(min.x)+1)*(grid(max.y)-grid(min.y)+1)>65536)
      throw Error("Invalid collision area");
    const parts=shared.get(geometry) ?? ranges(geometry);
    shared.set(geometry,parts);
    const hull:Hull={parts,matrix:world,inverse:world.clone().invert(),box,visited:0};
    for (let x=grid(min.x);x<=grid(max.x);x++) for(let y=grid(min.y);y<=grid(max.y);y++) {
      const key=x*65536+y, bin=bins.get(key);
      if (bin) bin.push(hull); else bins.set(key,[hull]);
    }
    cached=false;
  }
  function nearest(hull:Hull,far:number,near:number) {
    if (!ray.intersectsBox(hull.box)) return far;
    local.copy(ray).applyMatrix4(hull.inverse);
    const limit=ray.at(far,point).applyMatrix4(hull.inverse);
    segment.makeEmpty().expandByPoint(local.origin).expandByPoint(limit).expandByScalar(1e-8);
    const {min,max}=segment, {index,position,first,end,bounds}=hull.parts;
    for(let p=0,i=first;p<bounds.length;p+=6,i+=run) {
      if (max.x<bounds[p] || max.y<bounds[p+1] || max.z<bounds[p+2] ||
          min.x>bounds[p+3] || min.y>bounds[p+4] || min.z>bounds[p+5]) continue;
      const stop=Math.min(end,i+run);
      for(let j=i;j<stop;j+=3) {
        a.fromBufferAttribute(position,index.getX(j));
        b.fromBufferAttribute(position,index.getX(j+1));
        c.fromBufferAttribute(position,index.getX(j+2));
        if (!local.intersectTriangle(a,b,c,false,point)) continue;
        const distance=ray.origin.distanceTo(point.applyMatrix4(hull.matrix));
        if (distance>=near && distance<far) far=distance;
      }
    }
    return far;
  }
  const lastAim=new T.Vector3(), lastEye=new T.Vector3(), lastResult=new T.Vector3();
  function trace(aim:T.Vector3,eye:T.Vector3,far:number,near:number) {
    ray.origin.copy(aim);
    dir.subVectors(eye,aim).normalize();
    frame++;
    for (let x=grid(Math.min(aim.x,eye.x));x<=grid(Math.max(aim.x,eye.x));x++)
      for (let y=grid(Math.min(aim.y,eye.y));y<=grid(Math.max(aim.y,eye.y));y++) {
        const bin=bins.get(x*65536+y);
        if (!bin) continue;
        for (const hull of bin) {
          if (hull.visited===frame) continue;
          hull.visited=frame;
          far=nearest(hull,far,near);
        }
      }
    return far;
  }
  function crosses(a:T.Vector3,b:T.Vector3) {
    const distance=a.distanceTo(b);
    return distance>1e-7 && trace(a,b,distance,1e-8)<distance;
  }
  function clip(aim:T.Vector3,eye:T.Vector3,out:T.Vector3) {
    if (cached && lastAim.equals(aim) && lastEye.equals(eye)) return out.copy(lastResult);
    cached=true;
    lastAim.copy(aim); lastEye.copy(eye);
    const distance=aim.distanceTo(eye);
    if (!distance) return out.copy(lastResult.copy(eye));
    const far=trace(aim,eye,distance+0.4,0.05);
    lastResult.copy(aim).addScaledVector(dir,Math.max(0.05,far-0.4));
    return out.copy(lastResult);
  }
  return {add,clip,crosses};
}
