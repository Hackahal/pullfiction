import * as T from "three";
import { modelKey } from "./model-assets.ts";
import { readParticles } from "./particles.ts";
import type { Scene, Reader } from "./scene.ts";
import { readSkin } from "./skin.ts";
import type { WorldDoodad } from "./stage.ts";
import type { Textures } from "./texture.ts";
import {rangeOf} from "./draw-distance.ts";
import {graphics} from "./graphics.ts";
import { visibilityWindow } from "./visibility.ts";
import type {SceneBlockers} from "./scene-blockers.ts";
import type {Fade} from "./object-fade.ts";
import type { TerrainCover } from "./terrain-cover.ts";

type Skin = ReturnType<typeof readSkin>;
type Rig = NonNullable<ReturnType<Skin["spawn"]>>;
type Particles = ReturnType<typeof readParticles>;
type Cloud = ReturnType<Particles["spawn"]>;
type Batch = {
  rig:Rig; geometry:T.InstancedBufferGeometry; transforms:T.InstancedBufferAttribute;
  table?:T.DataTexture;
  inverse?:T.Quaternion; poses:Float64Array; bounds:Float64Array;
  compute?:boolean; boxes?:Float32Array; patches?:Uint8Array;
  hidden?:Map<number,Fade>; visible:Uint32Array; count:number; first:number; end:number;
};
// The CPU continues to own individual camera fade decisions. The GPU
// compacts the remaining opaque placements from immutable bounding spheres.
export const placementBounds=new WeakMap<T.BufferGeometry,Pick<Batch,"bounds"|"hidden"|"visible"|"count"|"compute"|"boxes"|"patches">>();
type Emitter = {pose:T.Matrix4; sphere:T.Sphere; seed:number; particles:Particles; cloud?:Cloud;batch?:Batch;id:number;patch?:number};
type List = {batch:Batch; fading?:boolean; ids:number[]; sphere:T.Sphere; frame:number; start:number};
type Cell = {sphere:T.Sphere; fading?:boolean; lists:List[]; emitters:Emitter[]};

const updates = new WeakMap<T.Group,(t:number,camera:T.Camera)=>void>();

function batchFor(rig:Rig, count:number, inverse?:T.Quaternion,gpu=false):Batch {
  const mesh = rig.mesh, original = mesh.geometry;
  // Retain Three's native skeleton upload. The geometry is instanced, the
  // bones and animated material tracks are shared by all copies of this M2.
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(original.index);
  for (const [name,attribute] of Object.entries(original.attributes)) geometry.setAttribute(name,attribute);
  for (const g of original.groups) geometry.addGroup(g.start,g.count,g.materialIndex);
  // Large repeated props keep their matrices in GPU memory. Reorder a
  // single integer per placement instead of rewriting four vec4 attributes.
  // Leave small batches on attributes to avoid texture and shader overhead.
  const visible=new Uint32Array(count).fill(0xffffffff);
  const height=Math.ceil(count/256);
  const compute=gpu&&count>=32&&height<=2048&&mesh.material.every(m=>!m.transparent&&m.depthTest&&m.depthWrite);
  const table=(compute||count>=512||gpu&&!inverse&&mesh.material.every(m=>m.depthTest))&&height<=2048?
    new T.DataTexture(new Float32Array(height*4096),1024,height,T.RGBAFormat,T.FloatType):undefined;
  const transforms=table?new T.InstancedBufferAttribute(visible,1):
    new T.InstancedBufferAttribute(new Float32Array(count*16),16);
  transforms.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute(table?"placementID":"placement",transforms);
  geometry.instanceCount=0;
  mesh.geometry=geometry;
  mesh.visible=false;
  mesh.boundingSphere=new T.Sphere();
  for (const material of mesh.material) {
    material.defines.DOODAD_INSTANCES=1;
    if(table){
      material.defines.PLACEMENT_TABLE=1;
      material.uniforms.placementTable={value:table};
    }
  }
  return {rig,geometry,transforms,inverse,compute,poses:new Float64Array(count*16),bounds:new Float64Array(count*4),
    visible,table,count:0,first:count,end:0};
}

// Subtract in double precision before storing the rebased vegetation.
function uploadPlacements(batch:Batch,base:T.Vector3){
  if(!batch.table)return;
  const dst=batch.table.image.data as Float32Array,src=batch.poses;
  dst.set(src);
  for(let i=12;i<src.length;i+=16){
    dst[i]=src[i]-base.x;dst[i+1]=src[i+1]-base.y;dst[i+2]=src[i+2]-base.z;
  }
  batch.table.needsUpdate=true;
}

function transform({origin:[x,y,z],matrix:m}: WorldDoodad, [ox,oy,oz]:Scene["origin"], out=new T.Matrix4()) {
  return out.set(m[0],m[1],m[2],x-ox, m[3],m[4],m[5],y-oy, m[6],m[7],m[8],z-oz, 0,0,0,1);
}

// An interior cell needs no individual frustum tests. Cells crossing a
// plane still test each actual sphere, preserving the visible draw order.
function classify(frustum:T.Frustum, sphere:T.Sphere,eye:T.Vector3,range:number) {
  const d2=eye.distanceToSquared(sphere.center);
  if(d2>(range+sphere.radius)**2)return -1;
  let inside=range>sphere.radius&&d2<=(range-sphere.radius)**2;
  for (const plane of frustum.planes) {
    const distance=plane.distanceToPoint(sphere.center);
    if (distance < -sphere.radius) return -1;
    if (distance < sphere.radius) inside=false;
  }
  return inside ? 1 : 0;
}

function contains(ball:T.Sphere,sphere:T.Sphere) {
  const room=ball.radius-sphere.radius;
  return room>0 && ball.center.distanceToSquared(sphere.center)<room*room;
}

function pack(list:List, cell:T.Sphere, frame:number, base:T.Vector3, scratch:T.Sphere, boundary?:T.Frustum) {
  const {batch,ids}=list;
  const {poses,bounds,visible}=batch, values=batch.transforms.array;
  const ball=batch.rig.mesh.boundingSphere!;
  // Keep the exact sorting sphere, skipping the whole run when already
  // inside it. A full run staying at the same offset needs no packing.
  const expand=!contains(ball,cell);
  const thin=batch.patches&&graphics.vegetation<300;
  if (!boundary&&!batch.hidden?.size&&!thin) {
    const same=list.frame===frame-1 && list.start===batch.count;
    list.frame=frame;
    list.start=batch.count;
    if (same && !expand) {
      batch.count+=ids.length;
      return;
    }
  }
  for (const id of ids) {
    if(thin&&batch.patches![id]>=graphics.vegetation*.16)continue;
    if(batch.hidden?.has(id))continue;
    if (boundary || expand) {
      scratch.center.fromArray(bounds,id*4);
      scratch.radius=bounds[id*4+3];
      if (boundary && !boundary.intersectsSphere(scratch)) continue;
      if (expand && !contains(ball,scratch)) ball.union(scratch);
    }
    const index=batch.count++;
    if (visible[index]===id) continue;
    visible[index]=id;
    batch.first=Math.min(batch.first,index);
    batch.end=index+1;
    if(batch.table)continue;
    const dst=index*16, src=id*16;
    values[dst]=poses[src]; values[dst+1]=poses[src+1]; values[dst+2]=poses[src+2];
    values[dst+4]=poses[src+4]; values[dst+5]=poses[src+5]; values[dst+6]=poses[src+6];
    values[dst+8]=poses[src+8]; values[dst+9]=poses[src+9]; values[dst+10]=poses[src+10];
    // Keep the original doubles until after subtracting the camera origin.
    values[dst+12]=poses[src+12]-base.x;
    values[dst+13]=poses[src+13]-base.y;
    values[dst+14]=poses[src+14]-base.z;
    values[dst+15]=1;
  }
}

function commit(b:Batch,base:T.Vector3) {
  const mesh=b.rig.mesh, attr=b.transforms;
  b.geometry.instanceCount=b.count;
  if (!b.count) { mesh.visible=false; return; }
  mesh.boundingSphere!.center.sub(base);
  if (b.end) {
    // An undrawn batch may still have a pending range from a prior frame.
    let first=b.first*attr.itemSize, end=b.end*attr.itemSize;
    for (const r of attr.updateRanges) {
      first=Math.min(first,r.start);
      end=Math.max(end,r.start+r.count);
    }
    attr.clearUpdateRanges();
    attr.addUpdateRange(first,end-first);
    attr.needsUpdate=true;
    b.first=b.visible.length;
    b.end=0;
  }
}

/** Load once per world. Instances arrive filtered to the active WMO sets,
 * with ADT duplicates removed and transforms already in game world axes. */
export function doodadMeshes(objects:readonly WorldDoodad[], origin:Scene["origin"], read:Reader, load:Textures,
                            particleModels:ReadonlySet<number>=new Set(),
                            vegetation?:{msaa:boolean},cover?:TerrainCover,blockers?:SceneBlockers,room?:import("./room-cover.ts").RoomCover,compute?:"compute"|"compare",
                            casters?:import("./light-shadows.ts").StaticCaster[]) {
  const stage = new T.Group(), cells = new Map<string,Cell>(), batches:Batch[]=[];
  const size=vegetation ? 36 : 128;
  const base=new T.Vector3(), scratch=new T.Sphere(), pose=new T.Matrix4();
  const files = new Map<number,WorldDoodad[]>();
  for (const object of objects) {
    const list = files.get(object.fileDataID) ?? [];
    list.push(object);
    files.set(object.fileDataID,list);
  }
  for (const [file,list] of files) {
    const bytes = read(modelKey({fileDataID:file}));
    const data = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u = (p:number)=>data.getUint32(p,true), f = (p:number)=>data.getFloat32(p,true);
    const skin = readSkin(bytes);
    const fx = particleModels.has(file) ? readParticles(bytes) : undefined;
    // PFM1 keeps the client visual bounds, including animated displacement.
    const center = new T.Vector3((f(0xb4)+f(0xc0))/2,(f(0xb8)+f(0xc4))/2,(f(0xbc)+f(0xc8))/2);
    const bounds = new T.Sphere(center,f(0xcc));
    if (![...center.toArray(),bounds.radius].every(Number.isFinite)) throw Error("Invalid doodad bounds");
    let billboard=false;
    for (let i=0; i<u(0x34); i++) if (u(u(0x38)+108*i+4)&8) billboard=true;
    const copies = new Map<string,WorldDoodad[]>();
    // A billboard's bone is camera-relative in model space. Differently
    // rotated copies need separate palettes, even for the same animation.
    if (!billboard) copies.set("",list);
    else for (const object of list) {
      const key=object.matrix.join(","), same=copies.get(key) ?? [];
      same.push(object);
      copies.set(key,same);
    }
    for (const group of copies.values()) {
      const rig = skin.spawn({scale:1},load);
      const inverse = billboard ? new T.Quaternion().setFromRotationMatrix(
        new T.Matrix4().extractRotation(transform(group[0],origin))).invert() : undefined;
      const batch = rig && batchFor(rig,group.length,inverse,!!compute);
      let localBox:T.Box3|undefined;
      const worldBox=new T.Box3();
      if (batch) {
        stage.add(batch.rig.mesh);
        batches.push(batch);
        if(compute&&batch.table&&batch.rig.mesh.material.every(m=>m.depthTest))placementBounds.set(batch.geometry,batch);
        // Some client radii exclude the extremities of the actual mesh.
        batch.geometry.computeBoundingSphere();
        bounds.union(batch.geometry.boundingSphere!);
        if(compute&&batch.table&&!vegetation&&!rig.cameraDependent){
          // Include bind vertices, client extents and authored clip boxes.
          batch.geometry.computeBoundingBox();
          localBox=batch.geometry.boundingBox!.clone();
          const point=new T.Vector3();
          function include(at:number){
            localBox!.expandByPoint(point.set(f(at),f(at+4),f(at+8)));
            localBox!.expandByPoint(point.set(f(at+12),f(at+16),f(at+20)));
          }
          include(0xb4);
          const records=u(0x20);
          for(let k=0;k<u(0x1c);k++)include(records+k*68+36);
          batch.boxes=new Float32Array(group.length*8);
        }
        if(vegetation)batch.patches=Uint8Array.from(group,p=>p.patch??0);
        if (vegetation) for (const mat of rig.mesh.material) {
          if (vegetation.msaa && mat.defines.BLEND===1) {
            mat.alphaToCoverage=true;
            mat.defines.GRASS_COVERAGE=1;
          }
        }
      }
      if (!batch && !fx?.count) continue;
      for (let id=0;id<group.length;id++) {
        const object=group[id];
        const sphere=scratch.copy(bounds).applyMatrix4(transform(object,origin,pose));
        const {x,y,z}=sphere.center;
        // Cull whole cells before compacting the visible copies of each
        // model. Include each true sphere, even for overhanging tree limbs.
        const cell = Math.floor(x/size)+":"+Math.floor(y/size)+":"+Math.floor(z/size);
        const bin:Cell = cells.get(cell) ?? {sphere:new T.Sphere(),lists:[],emitters:[]};
        if (batch) {
          if(casters&&!billboard&&sphere.radius>.35&&batch.geometry.index){
            casters.push({geometry:batch.geometry,index:batch.geometry.index,matrix:pose.clone(),materials:batch.rig.mesh.material});
          }
          pose.toArray(batch.poses,id*16);
          if(localBox&&batch.boxes){
            worldBox.copy(localBox).applyMatrix4(pose).expandByScalar(.35);
            worldBox.min.toArray(batch.boxes,id*8);worldBox.max.toArray(batch.boxes,id*8+4);
          }
          sphere.center.toArray(batch.bounds,id*4);
          batch.bounds[id*4+3]=sphere.radius;
          let list=bin.lists.at(-1);
          if (list?.batch!==batch) bin.lists.push(list={batch,ids:[],sphere:new T.Sphere(),frame:-1,start:0});
          list.sphere.union(sphere);
          list.ids.push(id);
        }
        if (fx?.count) bin.emitters.push({pose:pose.clone(),sphere:sphere.clone(),batch:batch||undefined,id,
          particles:fx,patch:object.patch,seed:object.instance ^ Math.imul(object.index,0x9e3779b1)});
        bin.sphere.union(sphere);
        cells.set(cell,bin);
      }
      if(batch)uploadPlacements(batch,base);
    }
  }

  const emitters: Emitter[]=[];
  const relative=new T.Quaternion(), orientation = new T.Quaternion(), eye=new T.Vector3();
  const changed=visibilityWindow(cover,room);
  let range=Infinity;
  // Orbiting and looking around usually touch the same small region. Keep
  // cell order stable for alpha blending, and give the cache a 32 yd guard.
  const nearby:Cell[]=[],centerEye=new T.Vector3();
  let cachedRange=0;
  function shortlist(){
    if(cachedRange&&Math.abs(range-cachedRange)+eye.distanceTo(centerEye)<32)return;
    cachedRange=range;
    centerEye.copy(eye);
    nearby.length=0;
    for(const cell of cells.values()){
      const s=cell.sphere;
      if(cell.fading||s.center.distanceToSquared(eye)<=(range+32+s.radius)**2)nearby.push(cell);
    }
  }
  let frame=0;
  function collect(frustum:T.Frustum) {
    frame++;
    if (vegetation) {
      if (base.distanceToSquared(eye)>128**2) {
        frame++; // No run can reuse its previous local origin.
        base.copy(eye).round();
        for (const b of batches) {
          uploadPlacements(b,base);
          b.rig.mesh.position.copy(base);
          b.visible.fill(0xffffffff);
        }
      }
    }
    for (const b of batches) {
      b.count=0;
      b.rig.mesh.boundingSphere!.makeEmpty();
    }
    for (const item of emitters) item.cloud!.mesh.visible=false;
    emitters.length=0;
    for (const cell of nearby) {
      const state=classify(frustum,cell.sphere,eye,range);
      if (state<0) continue;
      if (cover?.enabled && !cell.emitters.length) {
        const {center:{x,y,z},radius:r}=cell.sphere;
        if (cover.hidden(x-r,y-r,x+r,y+r,z+r)) continue;
      }
      // Only solid geometry is eligible here. An emitter can outlive
      // its parent and its cloud can cross a doorway before the origin.
      const {center,radius}=cell.sphere;
      if(room?.active&&!cell.emitters.length&&room.hidden(center.x,center.y,center.z,radius+2))continue;
      for (const list of cell.lists){
        if(!state&&eye.distanceToSquared(list.sphere.center)>(range+list.sphere.radius)**2)continue;
        if(!vegetation&&room?.active){
          const {center:c,radius:r}=list.sphere;
          if(room.hidden(c.x,c.y,c.z,r+2))continue;
        }
        if(list.batch.compute&&compute==="compute"){
          // Static transforms stay on the GPU. Only nominate placements in
          // cells that passed the world's broad phase, once per camera change.
          const b=list.batch;
          if(b.patches&&graphics.vegetation<300){
            for(const id of list.ids)if(b.patches[id]<graphics.vegetation*.16)b.visible[b.count++]=id;
          }else{
            b.visible.set(list.ids,b.count);
            b.count+=list.ids.length;
          }
          continue;
        }
        pack(list,cell.sphere,frame,base,scratch,state ? undefined : frustum);
      }
      for (const item of cell.emitters) {
        if(item.patch!==undefined&&item.patch>=graphics.vegetation*.16)continue;
        if(item.batch?.hidden?.has(item.id))continue;
        if (!state && !frustum.intersectsSphere(item.sphere)) continue;
        if (!item.cloud) {
          item.cloud=item.particles.spawn(load);
          item.cloud.mesh.matrixAutoUpdate=false;
          item.cloud.mesh.matrix.copy(item.pose);
          stage.add(item.cloud.mesh);
        }
        emitters.push(item);
      }
    }
    for (const b of batches){
      if(b.compute&&compute==="compute"){
        b.geometry.instanceCount=b.count;
        b.rig.mesh.visible=!!b.count;
        b.rig.mesh.boundingSphere!.set(scratch.center.setScalar(0),Infinity);
      }else commit(b,base);
    }
  }
  let prior:T.Frustum|undefined;
  function occlude(){
    if(!blockers)return false;
    let dirty=false;
    // Each cell sphere encloses every copy, including overhanging meshes.
    // Far cells only need to advance their existing fade-outs.
    for(const cell of nearby){
      const near=eye.distanceToSquared(cell.sphere.center)<=(range+cell.sphere.radius)**2&&blockers.overlaps(cell.sphere);
      if(!near&&!cell.fading)continue;
      cell.fading=false;
      for(const list of cell.lists){
        const overlaps=near&&blockers.overlaps(list.sphere);
        if(!overlaps&&!list.fading)continue;
        list.fading=false;
        const {batch,ids}=list;
        const {geometry,poses,bounds}=batch;
        for(const i of ids){
          const hide=overlaps&&blockers.prop(geometry,poses,bounds,i);
          const old=batch.hidden?.get(i);
          if(!hide&&!old)continue;
          const fade=blockers.step(old,hide);
          if(fade){
            (batch.hidden??=new Map()).set(i,fade);
            list.fading=cell.fading=true;
          }
          else batch.hidden!.delete(i);
          if(!!old!==!!fade)dirty=true;
        }
      }
    }
    return dirty;
  }
  let density=graphics.vegetation;
  updates.set(stage,(t,camera)=>{
    camera.updateWorldMatrix(true,false);
    eye.setFromMatrixPosition(camera.matrixWorld);
    orientation.setFromRotationMatrix(camera.matrixWorld);
    const limit=rangeOf(camera)||Infinity;
    range=limit+12;
    shortlist();
    const frustum=changed(camera);
    if(frustum)prior=frustum;
    const dirty=occlude()||!!vegetation&&density!==graphics.vegetation;
    density=graphics.vegetation;
    if(dirty)frame++;
    if ((frustum||dirty)&&prior)collect(prior);
    for (const item of emitters){
      const s=item.sphere;
      if(eye.distanceToSquared(s.center)>(limit+s.radius)**2)item.cloud!.mesh.visible=false;
      else item.cloud!.sample(t,t,item.seed);
    }
    for (const b of batches) if (b.count||b.hidden?.size) {
      if (b.inverse) relative.multiplyQuaternions(b.inverse,orientation);
      else relative.identity();
      const visible=b.rig.animateVisual(0,t,t,relative);
      b.rig.mesh.visible=!!b.count&&visible;
      if(visible&&blockers&&b.hidden)for(const [id,fade] of b.hidden)if(fade.opacity>0){
        blockers.layer.placement(b.rig.mesh,fade.opacity,b.poses,id);
      }
    }
  });
  return stage;
}

export function updateDoodads(group:T.Group,t:number,camera:T.Camera) {
  updates.get(group)?.(t,camera);
}
