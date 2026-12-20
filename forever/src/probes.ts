import * as T from "three";

// Coarse static radiance field around the play area. A voxel stores coverage
// and terrain vertex tint. Trace a hemisphere from each receiver, then trace
// from the first hit toward the sun for single-bounce diffuse light.
const size=80,depth=40,plane=size*size,spacing=2;
const directions=Array.from({length:32},(_,i)=>{
  const z=(i+.5)/16-1,r=Math.sqrt(1-z*z);
  return new T.Vector3(r*Math.cos(i*2.39996),r*Math.sin(i*2.39996),z);
});
export class Irradiance {
  readonly data=new Float32Array(16*16*4);
  readonly center=new T.Vector3();
  private occupancy=new Uint8Array(plane*depth);
  private tint=new Float32Array(plane*depth*3);
  private ground=new Float32Array(plane);

  bake(g:T.BufferGeometry,inverse:T.Matrix4,sun:T.Vector3,focus:T.Vector3){
    const center=this.center.copy(focus).divideScalar(8).round().multiplyScalar(8);
    const occ=this.occupancy,tint=this.tint,floor=this.ground;
    occ.fill(0);floor.fill(-1);
    const p=new T.Vector3(),attr=g.attributes.position;
    const source=g.attributes.probeTint;
    const limit=g.groups[0]?.count??g.index!.count;
    // Ignore alpha-tested canopy cards for solid voxel occupancy.
    const visited=new Uint8Array(attr.count);
    for(let i=0;i<limit;i++){
      const j=g.index!.getX(i);
      if(visited[j])continue;
      visited[j]=1;
      p.fromBufferAttribute(attr,j).applyMatrix4(inverse).sub(center).divideScalar(spacing);
      const x=Math.floor(p.x+40),y=Math.floor(p.y+40),z=Math.floor(p.z+16);
      if(x<0||y<0||z<0||x>=size||y>=size||z>=depth)continue;
      const k=x+size*y,at=k+plane*z;
      if(occ[at])continue;
      occ[at]=1;
      if(source.getW(j)>0)floor[k]=Math.max(floor[k],z);
      tint[at*3]=source.getX(j);tint[at*3+1]=source.getY(j);tint[at*3+2]=source.getZ(j);
    }
    function hit(x:number,y:number,z:number,d:T.Vector3,len:number){
      for(let t=1;t<=len;t++){
        const a=Math.floor(x+t*d.x),b=Math.floor(y+t*d.y),c=Math.floor(z+t*d.z);
        if(a<0||b<0||c<0||a>=size||b>=size||c>=depth)break;
        const at=a+size*b+plane*c;
        if(occ[at])return at;
      }
      return -1;
    }
    this.data.fill(0);
    for(let i=0;i<256;i++){
      const x=10.5+(i%16)*4,y=10.5+(i>>4)*4,k=i*4;
      const z=floor[Math.floor(x)+size*Math.floor(y)];
      for(const d of directions){
        const h=hit(x,y,(z<0?16:z)+2.25,d,10);
        if(h<0){if(d.z>0)this.data[k+3]+=1/16;continue;}
        if(hit(h%size+.5,Math.floor(h/size)%size+.5,Math.floor(h/plane)+.5,sun,20)>=0)continue;
        for(let c=0;c<3;c++)this.data[k+c]+=tint[h*3+c]/16;
      }
    }
  }
}
