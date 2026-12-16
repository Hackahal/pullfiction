import * as T from "three";
import type {RoomCover} from "./room-cover.ts";

// Particle origins alone are unsafe. Bound the live GPU prefix including
// the whole streak and the rotated card, respecting screen-aligned size.
// This is separate from Three's sorting sphere, which must stay unchanged.
export function spriteVisibility(){
  const center=new T.Vector3(),frustum=new T.Frustum(),pv=new T.Matrix4(),ball=new T.Sphere();
  function begin(camera:T.Camera){
    pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
  }
  function visible(mesh:T.Mesh,room?:RoomCover){
    const geometry=mesh.geometry as T.InstancedBufferGeometry;
    const attr=geometry.getAttribute("center") as T.InterleavedBufferAttribute;
    const count=geometry.instanceCount;
    if(!attr||!Number.isFinite(count))return true;
    const data=attr.data.array,stride=attr.data.stride;
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity,size=0;
    for(let i=0;i<count*stride;i+=stride){
      const x=data[i],y=data[i+1],z=data[i+2];
      x0=Math.min(x0,x,x+data[i+3]);x1=Math.max(x1,x,x+data[i+3]);
      y0=Math.min(y0,y,y+data[i+4]);y1=Math.max(y1,y,y+data[i+4]);
      z0=Math.min(z0,z,z+data[i+5]);z1=Math.max(z1,z,z+data[i+5]);
      size=Math.max(size,data[i+6]**2+data[i+7]**2);
    }
    const m=mesh.matrixWorld;
    center.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2).applyMatrix4(m);
    // Frobenius norm also covers nonuniformly scaled or sheared sockets.
    const a=m.elements;
    const scale=Math.sqrt(a[0]**2+a[1]**2+a[2]**2+a[4]**2+a[5]**2+a[6]**2+a[8]**2+a[9]**2+a[10]**2);
    const radius=.1+.5*Math.sqrt((x1-x0)**2+(y1-y0)**2+(z1-z0)**2)*scale+Math.sqrt(size)*Math.max(1,scale);
    if(!Number.isFinite(radius))return true;
    return frustum.intersectsSphere(ball.set(center,radius))&&
      !room?.hidden(center.x,center.y,center.z,radius);
  }
  return {begin,visible};
}
