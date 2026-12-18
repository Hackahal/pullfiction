import * as T from "three";

// Bake only the enclosing WMO group. Other rooms can overlap in XY, and
// including them would make upper floors cast reflections on lower pools.
// Each texel stores eighths of a yard above the water plane (255/8 max).
// The 60-yard margin covers the longest reflection ray on each side.
export function shoreline(mesh:T.Mesh,water:T.Mesh){
  const bounds=new T.Box3().setFromObject(water);
  const span=bounds.getSize(new T.Vector3());
  const size=512, width=Math.max(128,Math.max(span.x,span.y)+120);
  const center=bounds.getCenter(new T.Vector3()),scale=size/width;
  const heights=new Uint8Array(size*size);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  const matrix=new T.Matrix4().makeScale(scale,scale,8);
  matrix.setPosition(size/2-center.x*scale,size/2-center.y*scale,-center.z*8);
  matrix.multiply(mesh.matrix);
  const geometry:T.BufferGeometry=mesh.geometry, index=geometry.index!;
  const position=geometry.getAttribute("position");
  for(let i=0;i<index.count;i+=3){
    a.fromBufferAttribute(position,index.getX(i)).applyMatrix4(matrix);
    b.fromBufferAttribute(position,index.getX(i+1)).applyMatrix4(matrix);
    c.fromBufferAttribute(position,index.getX(i+2)).applyMatrix4(matrix);
    // Discard submerged faces and distant ceilings.
    if(Math.max(a.z,b.z,c.z)<=0 || Math.min(a.z,b.z,c.z)>240)continue;
    const left=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)));
    const right=Math.min(size-1,Math.floor(Math.max(a.x,b.x,c.x)));
    const top=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)));
    const bottom=Math.min(size-1,Math.floor(Math.max(a.y,b.y,c.y)));
    if(left>right || top>bottom)continue;
    b.sub(a);c.sub(a);
    const det=b.x*c.y-b.y*c.x;
    if(Math.abs(det)<1e-6)continue;
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const u=((x-a.x)*c.y-(y-a.y)*c.x)/det;
      const v=((y-a.y)*b.x-(x-a.x)*b.y)/det;
      if(u<0 || v<0 || u+v>1)continue;
      const p=y*size+x;
      heights[p]=Math.min(255,Math.max(heights[p],a.z+b.z*u+c.z*v));
    }
  }
  const map=new T.DataTexture(heights,size,size,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  const region=new T.Vector4(center.x-width/2,center.y-width/2,center.z,1/width);
  return {map,region};
}
