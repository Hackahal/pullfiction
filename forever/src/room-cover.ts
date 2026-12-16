import * as T from "three";

// A tile is covered only when its whole footprint lies inside a solid
// silhouette. Never infer coverage from a few samples or a previous frame.
const width=48,height=28,n=width*height;
type Building=T.Mesh<T.BufferGeometry,T.ShaderMaterial[]>;
type Shell={bounds:T.Box3;mesh:Building;points:Float64Array;edges:Int32Array;links:Int32Array;
  facing:Int8Array;scale:number};

function shell(mesh:Building):Shell|undefined{
  const geo=mesh.geometry,index=geo.index!,pos=geo.getAttribute("position");
  if(!geo.boundingBox)geo.computeBoundingBox();
  const bounds=geo.boundingBox!.clone().applyMatrix4(mesh.matrix);
  // Probe room-sized solids only. Tiny decorations and zone-spanning
  // backdrops cost more to rasterize than they can usually reject.
  const size=bounds.getSize(new T.Vector3()),extent=size.lengthSq();
  if(extent<80**2||extent>1000**2)return;
  // Only test solid rooms around the eye. Several nearby exterior props
  // can otherwise cost thousands of face tests without hiding any terrain.
  // A standalone wall or floor has no interior, so give it a short reach.
  bounds.expandByScalar(Math.min(size.x,size.y,size.z)<1?50:2);
  // Weld only bit-identical positions within this placement. Shared edges
  // cancel only when the two projected triangles have opposite edge order.
  const positions=new Map<string,number>(),ids=new Int32Array(pos.count);
  for(let i=0;i<pos.count;i++){
    const key=pos.getX(i)+","+pos.getY(i)+","+pos.getZ(i);
    if(!positions.has(key))positions.set(key,i);
    ids[i]=positions.get(key)!;
  }
  const pending=new Map<number,number>(),links=new Int32Array(index.count).fill(-1);
  const edges=new Int32Array(index.count);
  for(let i=0;i<index.count;i+=3){
    for(let k=0;k<3;k++){
      const e=i+k,a=ids[index.getX(e)],b=ids[index.getX(i+(k+1)%3)];
      edges[e]=a;
      const back=b*pos.count+a,other=pending.get(back);
      if(other===undefined)pending.set(a*pos.count+b,e);
      else{links[e]=other;links[other]=e;pending.delete(back);}
    }
  }
  return {bounds,mesh,edges,links,points:new Float64Array(pos.count*3),
    facing:new Int8Array(index.count/3),scale:mesh.matrix.determinant()<0?-1:1};
}

export function roomCover(){
  const shells:Shell[]=[],matrix=new T.Matrix4(),projection=new T.Matrix4();
  const depth=new Float32Array(n),cross=new Int32Array(n),border=new Uint8Array(n);
  const eye=new T.Vector3(),p=new T.Vector3();
  let active=false,closest=Infinity,revision=0,xScale=0,yScale=0;
  function add(mesh:Building){
    const item=shell(mesh);
    if(item)shells.push(item);
  }
  // Rasterize boundary segments with padding for pixel and matrix roundoff.
  // Winding at the row center applies across the entire tile only where
  // no silhouette edge (including a hole) touches it.
  function edge(x:number,y:number,u:number,v:number){
    const sign=y<v?1:-1;
    if(sign<0){let a=x;x=u;u=a;a=y;y=v;v=a;}
    const slope=y===v?0:(u-x)/(v-y);
    const first=Math.max(0,Math.floor(y-.06)),end=Math.min(height,Math.ceil(v+.06));
    for(let j=first;j<end;j++){
      const row=j*width;
      if(j+.5>=y&&j+.5<v){
        const column=Math.max(0,Math.ceil(x+(j+.5-y)*slope-.5));
        if(column<width)cross[row+column]+=sign;
      }
      const a=y===v?x:x+Math.max(0,j-.06-y)*slope;
      const b=y===v?u:x+Math.min(v-y,j+1.06-y)*slope;
      const last=Math.min(width-1,Math.floor(Math.max(a,b)+.06));
      for(let k=Math.max(0,Math.floor(Math.min(a,b)-.06));k<=last;k++)border[row+k]=1;
    }
  }
  function project(s:Shell,near:number){
    const {mesh,edges,points,facing}=s;
    const pos=mesh.geometry.getAttribute("position");
    matrix.multiplyMatrices(projection,mesh.matrix);
    const m=matrix.elements;
    for(let j=0,i=0;j<pos.count;j++,i+=3){
      const x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j);
      const w=m[3]*x+m[7]*y+m[11]*z+m[15];
      points[i+2]=w;
      if(w<=near)continue;
      points[i]=width*.5*(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/w);
      points[i+1]=height*.5*(1+(m[1]*x+m[5]*y+m[9]*z+m[13])/w);
    }
    facing.fill(0);
    for(const g of mesh.geometry.groups){
      let far=0;
      const material=mesh.material[g.materialIndex??0];
      if(g.count<6||!material.visible||material.transparent||!material.depthWrite||material.defines.BLEND!==0)continue;
      let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
      for(let e=g.start;e<g.start+g.count;e+=3){
        const a=edges[e]*3,b=edges[e+1]*3,c=edges[e+2]*3;
        const f=Math.max(points[a+2],points[b+2],points[c+2]);
        if(f>330||Math.min(points[a+2],points[b+2],points[c+2])<=near)continue;
        const area=(points[b]-points[a])*(points[c+1]-points[a+1])-(points[c]-points[a])*(points[b+1]-points[a+1]);
        if(Math.abs(area)<1e-5||material.side!==T.DoubleSide&&area*s.scale<=0)continue;
        minX=Math.min(minX,points[a],points[b],points[c]);
        minY=Math.min(minY,points[a+1],points[b+1],points[c+1]);
        maxX=Math.max(maxX,points[a],points[b],points[c]);
        maxY=Math.max(maxY,points[a+1],points[b+1],points[c+1]);
        facing[e/3]=area>0?1:-1;
        far=Math.max(far,f);
      }
      if(Math.min(width,maxX)-Math.max(0,minX)>=1&&Math.min(height,maxY)-Math.max(0,minY)>=1)raster(s,g.start,g.start+g.count,far);
    }
  }
  // Separate material batches so the silhouette of a column or trim
  // cannot invalidate coverage of a continuous floor behind it.
  function raster(s:Shell,start:number,end:number,far:number){
    const {edges,links,points,facing}=s;
    cross.fill(0);border.fill(0);
    for(let i=start/3;i<end/3;i++){
      const side=facing[i];
      if(!side)continue;
      for(let k=0;k<3;k++){
        const e=i*3+k;
        if(links[e]>=start&&links[e]<end&&facing[Math.floor(links[e]/3)]===side)continue;
        let a=edges[e]*3,b=edges[i*3+(k+1)%3]*3;
        if(side<0){const t=a;a=b;b=t;}
        edge(points[a],points[a+1],points[b],points[b+1]);
      }
    }
    for(let row=0;row<n;row+=width){
      let winding=0;
      for(let j=row;j<row+width;j++){
        winding+=cross[j];
        if(!winding||border[j])continue;
        depth[j]=Math.min(depth[j],far+2);
        closest=Math.min(closest,depth[j]);
        active=true;
      }
    }
  }
  const previous=new T.Matrix4(),lens=new T.Matrix4();
  // Back off after low-coverage outdoor views. While idle every object
  // goes through the normal draw path. Never reuse an earlier depth mask.
  let ready=false,skip=0;
  const lastProbe=new T.Vector3(),forward=new T.Vector3(),lastForward=new T.Vector3();
  function update(camera:T.PerspectiveCamera|undefined,enabled:boolean,dirty=false){
    if(ready&&enabled&&camera&&!dirty&&previous.equals(camera.matrixWorldInverse)&&lens.equals(camera.projectionMatrix))return;
    ready=false;
    if(active)revision++;
    active=false;closest=Infinity;
    if(!enabled||!camera){skip=0;return;}
    eye.setFromMatrixPosition(camera.matrixWorld);
    forward.setFromMatrixColumn(camera.matrixWorld,2);
    if(skip>0&&eye.distanceToSquared(lastProbe)<24**2&&lastForward.dot(forward)>.9&&
        lens.equals(camera.projectionMatrix)){skip--;return;}
    lastProbe.copy(eye);lastForward.copy(forward);skip=0;
    previous.copy(camera.matrixWorldInverse);lens.copy(camera.projectionMatrix);ready=true;
    depth.fill(Infinity);
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const m=projection.elements;
    xScale=Math.hypot(m[0],m[4],m[8]);yScale=Math.hypot(m[1],m[5],m[9]);
    for(const s of shells)if(s.mesh.visible&&s.bounds.containsPoint(eye))
      project(s,camera.near+.25);
    let covered=0;
    for(let i=0;i<n;i++)if(depth[i]<Infinity)covered++;
    if(covered<n/5){active=false;skip=15;}
    if(active)revision++;
  }
  function hidden(x:number,y:number,z:number,r:number){
    if(!active)return false;
    const m=projection.elements,w=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(w-r<=closest)return false;
    const a=m[0]*x+m[4]*y+m[8]*z+m[12],b=m[1]*x+m[5]*y+m[9]*z+m[13];
    const rx=r*xScale,ry=r*yScale;
    const l=Math.max(0,Math.floor(width*.5*(1+(a-rx)/(a<rx?w-r:w+r))));
    const u=Math.min(width-1,Math.floor(width*.5*(1+(a+rx)/(a>-rx?w-r:w+r))));
    const first=Math.max(0,Math.floor(height*.5*(1+(b-ry)/(b<ry?w-r:w+r))));
    const last=Math.min(height-1,Math.floor(height*.5*(1+(b+ry)/(b>-ry?w-r:w+r))));
    if(l>u||first>last)return false;
    for(let j=first;j<=last;j++)for(let i=l;i<=u;i++)if(depth[j*width+i]>=w-r)return false;
    return true;
  }
  function box(b:T.Box3){
    if(!active)return false;
    b.getCenter(p);
    return hidden(p.x,p.y,p.z,b.min.distanceTo(p)+.1);
  }
  return {add,update,hidden,box,get revision(){return revision;},get active(){return active;}};
}
export type RoomCover=ReturnType<typeof roomCover>;
