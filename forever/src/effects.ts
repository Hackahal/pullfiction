import { embeddedArrowMeshes } from "./embedded-arrow.ts";
import {lightTextures} from "./light-color.ts";
import {atmosphere} from "./atmosphere.ts";
import type { CombatFrame } from "./combat-frame.ts";
import {tacticalEffects} from "./tactical-effects.ts";
import * as T from "three";
import { readParticles, type ParticleHistory, type ParticleSpace } from "./particles.ts";
import { readRibbons } from "./ribbons.ts";
import type { readSkin } from "./skin.ts";
import { modelKey } from "./model-assets.ts";
import type { Textures } from "./texture.ts";
import type { Visual } from "./spell-visuals.ts";
import { attachmentScale } from "./effect-scale.ts";
import { attachmentWeight, effectTime } from "./effect-clock.ts";
import { beams } from "./beams.ts";
import {groundKits,kitLifetime,previewElapsed} from "./plan-studio.ts";
import { areaFlight, missilePath, rollingPath, rollingAnimation, orbPath, type Path } from "./projectile-path.ts";
import {breathPatch} from "./onyxia.ts";
import { stageGround } from "./stage.ts";
import { groundSurfaces } from "./ground-surface.ts";
import type { Reader, Scene } from "./scene.ts";

// Diagnostic probes are optional. Normal playback never collects per-part statistics.
export type ObserveEffect = (v:Visual | NonNullable<Scene["beams"]>[number],
  part:"mesh"|"particle"|"ribbon"|"beam"|"socket"|"placement", index:number)=>void;
const localMatrix=new T.Matrix4(), localAngles=new T.Euler();
// Creature-display missiles need the display's replaceable texture and
// world lighting. Ordinary spell models keep their own material lighting.
function spellSurface(part:Visual) {
  return {scale:1,alpha:255*(part.alpha??1),textures:part.creatureTextures,world:!!part.creatureTextures};
}
const conforms=(v:Visual)=>v.plantedAt!==undefined&&!!v.ground&&
  (v.fileDataID===329520||v.kit===264774||v.kit===263433||v.kit===276368);
export function applyLocal(v:Visual, matrix:T.Matrix4,hostScale=1,feet=0) {
  // A scaled base socket can sit just below the floor. Keep the caster's
  // facing and any positive lift, then apply authored offsets in yards.
  if (v.clampToFeet) matrix.elements[14]=Math.max(feet,matrix.elements[14]);
  if (!v.offset && !v.rotation) return;
  // Positioned root hits inherit translation only. Historical ribbon
  // edges, particle births and tactical views receive a full world pose.
  if (v.positioned && v.attachment===-1) matrix.copy(localMatrix.identity().copyPosition(matrix));
  const r=v.rotation;
  if (r) {
    // Nythus's animated mouth points up. The authored 60° pitch brings
    // this forward-emitting jet down toward the tank. Apply it in socket
    // space for both the live effect and historical particle births.
    const pitch=v.kit===279241&&v.attachment===17 ? r[1] : -r[1];
    localMatrix.makeRotationFromEuler(localAngles.set(-r[2],pitch,r[0],"ZYX"));
  } else localMatrix.identity();
  if (v.offset) {
    // Socket positioners use world yards. Do not multiply the shield's
    // vertical offset by the dragon's fivefold display scale.
    const s=v.positioned?hostScale*matrix.getMaxScaleOnAxis():1;
    localMatrix.setPosition(v.offset[0]/s,v.offset[1]/s,v.offset[2]/s);
  }
  matrix.multiply(localMatrix);
}

type Skin = ReturnType<typeof readSkin>;
type Rig = ReturnType<Skin["spawn"]>;
type Emitter = ReturnType<typeof readParticles>;
type Ribbon = ReturnType<typeof readRibbons>;
type Socket = {opacity?:{value:number}[]; group:T.Group; rig:Rig; skeleton?:T.Skeleton; cloud?:ReturnType<Emitter["spawn"]>; trail?:ReturnType<typeof trailFor>;
  conform?:(matrix:T.Matrix4)=>void};
type Placement = (key:string,slot:number,t:number,out:T.Matrix4,ground?:boolean)=>boolean;
type Entry = { visual: Visual; stop:number; seed:number;
  slots?:Socket[]; owner?:number; tint?:T.Vector3|null };
type Schedule = Map<number,Entry[]>;
type History = {frame:number; particles?:ParticleHistory; trail?:Map<number,T.Matrix4|null>};
const actorKey = (part:{id:number;instance:number}) => part.id+":"+part.instance;

// Clamp only the host lookup. Particle age, strip ticks and the model
// clock continue uninterrupted, including fractional samples on a seek.
function socketTime(v:Visual,t:number) {
  const gap=v.impactGap;
  return gap && t>gap.hit && t<gap.death ? gap.hit : t;
}

// Historical particle and ribbon births and the tactical map use world
// matrices. Sample the actor origin at the same clock as its socket.
const originAt=new T.Matrix4();
function sampleSocket(place:Placement,key:string,v:Visual,t:number,out:T.Matrix4) {
  t=socketTime(v,t);
  if (!place(key,v.attachment,t,out)) return false;
  const feet=v.clampToFeet && place(key,-1,t,originAt,true) ? originAt.elements[14] : -Infinity;
  applyLocal(v,out,1,feet);
  return true;
}

// Three updates the entire child hierarchy even when a group is hidden.
// Pooled effect matrices are rebuilt whenever a visible slot is drawn.
class EffectGroup extends T.Group {
  override updateMatrixWorld(force?:boolean) {
    if (this.visible) super.updateMatrixWorld(force);
  }
}

// Committed edges are sampled at the ribbon's own rate. Cache only the
// lifetime of this instance, independent of render FPS and playback order.
function trailFor(def:Ribbon,textures:Textures,placementAt:Placement,part:Visual,observe?:ObserveEffect) {
  const strip=def.spawn(textures,part.alpha,part.clock);
  const inverse=new T.Matrix4(), up=new T.Vector3(), scale=new T.Vector3();
  function draw(group:T.Group,part:Visual,t:number,state:History,path?:Path) {
    const samples=state.trail ??= new Map<number,T.Matrix4|null>();
    for (const at of samples.keys()) if (at<t-def.tailMs || at>t) samples.delete(at);
    inverse.copy(group.matrix);
    if (!path && !(group.parent instanceof T.Scene)) {
      const host=group.parent!;
      host.updateMatrix();
      inverse.premultiply(host.matrix);
    }
    inverse.invert();
    up.setFromMatrixColumn(inverse,2);
    const key=actorKey(part);
    function history(at:number,out:T.Matrix4) {
      if (path) {
        path(at,out).scale(scale.setScalar(part.scale)).premultiply(inverse);
        return true;
      }
      let matrix=samples.get(at);
      if (matrix===undefined) {
        matrix=new T.Matrix4();
        if (!sampleSocket(placementAt,key,part,at,matrix)) matrix=null;
        samples.set(at,matrix);
      }
      if (!matrix) return false;
      const factor=attachmentScale(part,matrix.elements);
      out.multiplyMatrices(inverse,matrix).scale(scale.setScalar(factor));
      return true;
    }
    return strip.sample(t-part.start,t,part.end-part.start,part.animation,history,up,
      observe && (index=>observe(part,"ribbon",index)));
  }
  return {mesh:strip.mesh,draw};
}

export function spells(scene:T.Scene, data:Scene, read:Reader, textures:Textures,
                       skinFor:(key:string)=>Skin, placementAt:Placement, observe?:ObserveEffect) {
  const resources = new Set(data.resources);
  const strict=!!data.strict && !observe;
  const skins = new Set(data.effectMeshes);
  const embedded = embeddedArrowMeshes(data);
  function failed(v:Visual,t:number,what:string) {
    throw Error("Spell "+v.spell+" · kit "+v.kit+" · model "+v.fileDataID+" · "+what+" at "+t+"ms");
  }
  const emitters = new Map<number,Emitter>();
  const ribbons = new Map<number,Ribbon>();
  for (const id of data.particleModels) emitters.set(id,readParticles(read(modelKey({fileDataID:id})),resources));
  for (const id of data.ribbonModels) ribbons.set(id,readRibbons(read(modelKey({fileDataID:id}))));
  // Bucket active intervals once. Long auras and short casts are equally
  // cheap to jump to, with a separate tail interval for the last particles.
  const attached=new Map<string,Schedule>(), missiles:Schedule=new Map();
  const gaps:Schedule=new Map();
  for (const [index,visual] of data.visuals.entries()) {
    const key=actorKey(visual);
    const world=visual.orb || visual.roll || visual.missile || visual.plantedAt!==undefined;
    const schedule=world ? missiles : attached.get(key) ?? new Map<number,Entry[]>();
    if (!world) attached.set(key,schedule);
    const tail=Math.max(emitters.get(visual.fileDataID)?.tailMs ?? 0,
      ribbons.get(visual.fileDataID)?.tailMs ?? 0);
    // A fully blended-out attachment has no visible particle tail.
    const stop=visual.clock?.blend ? Math.min(visual.end+tail,visual.start+visual.clock.blend.duration) : visual.end+tail;
    const entry={visual,stop,seed:Math.imul(visual.start+index+1, 0x9e3779b1)};
    for(let second=Math.floor(visual.start/1000);second*1000<stop;second++) {
      const row=schedule.get(second) ?? [];
      row.push(entry);
      schedule.set(second,row);
      const gap=visual.impactGap;
      if (gap && second*1000<gap.death && (second+1)*1000>gap.hit) {
        const detached=gaps.get(second) ?? [];
        detached.push(entry);
        gaps.set(second,detached);
      }
    }
  }
  const groundLibrary=new Map([...groundKits(data.visuals)].map(([spell,kit])=>[spell,{kit,lifetime:kitLifetime(kit)}]));
  const planCopies=new Map<number,Entry[][]>(),planSlots=new Map<number,number>();
  const activeEffects=new Set<number>();
  const estimatedGround=new Set<number>();
  let height:ReturnType<typeof stageGround>|undefined;
  const bindGround=groundSurfaces(data.origin,(x,y)=>(height ??= stageGround(data.floor))(x,y));
  const textureTint=lightTextures(read);
  const tints=new Map<number,Map<number,T.Vector3|undefined>>();
  function luminous(v:Visual){
    const model=emitters.get(v.fileDataID);
    if(!model)return;
    const sequence=v.animation??0;
    let colors=tints.get(v.fileDataID);
    if(!colors)tints.set(v.fileDataID,colors=new Map());
    if(!colors.has(sequence))colors.set(sequence,model.lightColor(sequence,textureTint));
    return colors.get(sequence);
  }
  const drawBeams=beams(scene,data.beams ?? [],textures,placementAt,observe && (b=>observe(b,"beam",0)),strict,textureTint);
  const pool=new Map<string,Socket[]>();
  // Invisible phases can free a slot for another event in the same frame.
  // Keep the draw order and reuse criteria independent of simulation state.
  const histories=new Map<Entry,History>();
  // Bone tracks driven exclusively by the global clock can share a pose
  // across copies of a spell. Billboards still depend on the exact camera
  // in model space. Material clocks and ground textures remain per copy.
  type Palette={frame:number; time:number; clip:number; ms:number; rotation:T.Quaternion; skeleton:T.Skeleton};
  const palettes=new Map<number,Palette>();
  let frame=0;
  const used:Socket[]=[];
  const transform=new T.Matrix4(), orientation=new T.Matrix4(), rotation=new T.Quaternion();
  const scale=new T.Vector3();
  // Only new world-space births need a historical pose. Simultaneous
  // emitters share the same socket lookup, including after a seek.
  const current=new T.Matrix4(), inverse=new T.Matrix4();
  const births=new Map<number,T.Matrix4|null>(), scratch:T.Matrix4[]=[];
  const flightPose=new T.Matrix4();
  function particleSpace(group:T.Group,part:Visual,path?:Path):ParticleSpace {
    current.copy(group.matrix);
    if (!path && !(group.parent instanceof T.Scene)) {
      const host=group.parent!;
      host.updateMatrix();
      current.premultiply(host.matrix);
    }
    inverse.copy(current).invert();
    births.clear();
    // Fractional crossings are generally unique. Keep the shared cache
    // for tick poses without retaining a matrix per particle on a seek.
    const flight=part.missile && path ? (time:number)=>path(time,flightPose).scale(scale.setScalar(part.scale)) : undefined;
    return {current,inverse,flight,at(time) {
      let matrix=births.get(time);
      if (matrix===undefined) {
        matrix=scratch[births.size] ??= new T.Matrix4();
        if (path) {
          // Evaluate the launch path at the exact birth clock. Translating
          // back from the render frame makes cached births frame-dependent.
          path(time,matrix).scale(scale.setScalar(part.scale));
        } else if (sampleSocket(placementAt,actorKey(part),part,time,matrix)) {
          matrix.scale(scale.setScalar(attachmentScale(part,matrix.elements)));
        } else matrix=null;
        births.set(time,matrix);
      }
      return matrix ?? undefined;
    }};
  }
  let packet:CombatFrame|undefined;
  let playing=false;
  const eye=new T.Quaternion();
  function begin(frameData?:CombatFrame,advancing=false) {
    playing=advancing;
    packet=frameData;
    for (const [item,state] of histories) if (state.frame!==frame) histories.delete(item);
    frame++;
    planSlots.clear();activeEffects.clear();
    estimatedGround.clear();
    for(const slot of used) slot.group.visible=false;
    used.length=0;
  }
  // Compile each distinct combat program before the first cast. Keep these
  // templates outside the live pool so creation order, ownership, replay
  // clocks and transparent sorting of the actual effects are unchanged.
  function programs(){
    const templates=new T.Group();
    const seen=new Set<string>();
    for(const part of data.visuals){
      const id=part.fileDataID;
      const ground=conforms(part);
      const key=id+":"+ground+":"+((part.alpha??1)<1)+":"+(part.creatureTextures??[]);
      if(seen.has(key))continue;
      seen.add(key);
      if(skins.has(id)){
        const rig=skinFor(modelKey(part)).spawn(spellSurface(part),textures);
        if(rig){
          if(ground)bindGround(rig.mesh.geometry,rig.mesh.material);
          templates.add(rig.mesh);
        }
      }
      const cloud=emitters.get(id)?.spawn(textures,part.alpha,part.clock);
      if(cloud)templates.add(cloud.mesh);
      const strip=ribbons.get(id)?.spawn(textures,part.alpha,part.clock);
      if(strip)templates.add(strip.mesh);
    }
    return templates;
  }
  const source=new T.Vector3();
  function draw(parent:T.Object3D,entry:Entry,t:number,camera:T.Quaternion,path?:Path,planned=false,liveSocket=false,stream?:CombatFrame) {
    const visible=drawParts(parent,entry,t,camera,path,planned,liveSocket,stream);
    if(visible&&atmosphere.enabled&&!stream?.writing&&!planned){
      const v=entry.visual;
      if(entry.tint===undefined)entry.tint=luminous(v)??null;
      const tint=entry.tint;
      if(tint){
        source.setFromMatrixPosition(transform);
        if(parent!==scene)source.multiply(parent.scale).applyQuaternion(parent.quaternion).add(parent.position);
        atmosphere.spell(v,t,source,tint);
      }
    }
    return visible;
  }
  function drawParts(parent:T.Object3D,entry:Entry,t:number,camera:T.Quaternion,path?:Path,planned=false,liveSocket=false,stream?:CombatFrame) {
    const part=entry.visual, id=part.fileDataID;

    const clip=part.animation ?? 0;
    const billboard=emitters.get(id)?.cameraDependent(clip);
    // A speculative worker frame may use a different eye or never be
    // displayed. Keep the entire mixed sprite batch and its birth history
    // on the presentation side, preserving mesh order and packet alignment.
    if(billboard){
      if(stream?.writing)return false;
      stream=undefined;
    }
    if(stream?.writing&&!emitters.has(id)&&!ribbons.has(id))return false;
    // Keep material opacity and local animation time isolated across pooled
    // instances. One file can be used by several different visual kits.
    // Keep terrain projections separate from socket uses of the same mesh.
    const ground=conforms(part);
    // Cache the pool, never its active item. A form change can reparent
    // an attachment, and seeking may change which slot becomes free first.
    if(!entry.slots||entry.owner!==parent.id){
      // A standalone shot needs a full rig even after reusing the same file.
      const key=parent.id+":"+id+":"+(part.alpha ?? 1)+":"+(part.clock?.kit ?? 0)+
        (part.creatureTextures?":skin:"+part.creatureTextures:"")+(ground?":ground":"")+(planned?":plan":"")+(embedded.has(part)?":trail":"");
      let group=pool.get(key);
      if(!group)pool.set(key,group=[]);
      entry.slots=group;
      entry.owner=parent.id;
    }
    const slots=entry.slots;
    let item=slots.find(s=>!s.group.visible);
    if (!item) {
      const rig=skins.has(id) && !embedded.has(part) ? skinFor(modelKey(part)).spawn(spellSurface(part),textures) : undefined;
      const cloud=emitters.get(id)?.spawn(textures,part.alpha,part.clock);
      const ribbon=ribbons.get(id);
      const trail=ribbon && trailFor(ribbon,textures,placementAt,part,observe);
      const group=new EffectGroup();
      const opacity:Socket["opacity"]=part.clock?.blend ? [] : undefined;
      if (rig) group.add(rig.mesh);
      if (cloud) group.add(cloud.mesh);
      if (trail) group.add(trail.mesh);
      // The socket owns the only transform. All parts below it have an
      // identity local matrix, including the scale-one spell skin. Share
      // the live world matrix without recomposing every sprite and strip.
      group.traverse(node=>{
        if(node===group)return;
        if (opacity && node!==rig?.mesh && node instanceof T.Mesh && node.material.uniforms?.effectAlpha)
          opacity.push(node.material.uniforms.effectAlpha);
        node.matrixAutoUpdate=false;
        node.matrixWorldAutoUpdate=false;
        node.matrixWorld=group.matrixWorld;
      });
      // Never change a replay material when a plan reuses its spell kit.
      if(planned)group.traverse(child=>{
        if(!(child instanceof T.Mesh))return;
        for(const mat of Array.isArray(child.material)?child.material:[child.material]){
          if(mat instanceof T.ShaderMaterial)mat.defines={...mat.defines,PLAN_PREVIEW:true};
        }
      });
      group.matrixAutoUpdate=false;
      const conform=ground && rig ? bindGround(rig.mesh.geometry,rig.mesh.material) : undefined;
      item={group,rig,opacity,skeleton:rig?.mesh.skeleton,cloud,trail,conform};
      parent.add(group);
      slots.push(item);
    }
    const {rig,cloud,group,trail}=item;
    group.userData.spell=part.spell;
    group.userData.kit=part.kit;
    used.push(item);
    const elapsed=t-part.start;
    // The main draw also consumes worker-produced sprites. Update before the
    // stream fast path, using absolute age so pooled slots survive seeks.
    if (part.clock?.blend && item.opacity) {
      const weight=attachmentWeight(part.clock.blend,elapsed);
      rig?.setVisibility(weight);
      for (const uniform of item.opacity) uniform.value=(part.alpha ?? 1)*weight;
    }
    const factor=attachmentScale(part,transform.elements,parent.scale.x);
    rig?.billboard?.(transform,camera,factor);
    group.matrix.copy(transform).scale(scale.setScalar(factor));
    if(!stream?.writing)item.conform?.(group.matrix);
    group.matrixWorldNeedsUpdate=true;
    if (rig && !stream?.writing) {
      rig.mesh.visible=false;
      if (t<part.end) {
        rotation.setFromRotationMatrix(orientation.extractRotation(transform)).invert().multiply(camera);
        const rolling=part.roll&&!part.roll.dust ? rollingAnimation(part,elapsed) : undefined;
        const clip=rolling?.clip ?? part.animation ?? 0, ms=rolling?.ms ?? effectTime(part.clock,elapsed);
        const now=rolling?.now ?? t, shared=palettes.get(id);
        if (shared && shared.frame===frame && shared.time===now &&
            (rig.globalBones || shared.clip===clip && shared.ms===ms) &&
            (rig.cameraDependent===false || shared.rotation.equals(rotation))) {
          rig.mesh.skeleton=shared.skeleton;
          rig.mesh.visible=rig.animateMaterials(clip,ms,now);
        } else {
          rig.mesh.skeleton=item.skeleton!;
          rig.mesh.visible=rig.animateVisual(clip,ms,now,rotation);
          if (rig.mesh.visible) {
            const palette=shared ?? {frame,time:now,clip,ms,rotation:new T.Quaternion(),skeleton:rig.mesh.skeleton};
            palette.frame=frame;
            palette.clip=clip;
            palette.ms=ms;
            palette.time=now;
            palette.rotation.copy(rotation);
            palette.skeleton=rig.mesh.skeleton;
            palettes.set(id,palette);
          }
        }
      }
    }
    if (!stream?.writing && strict && t<part.end && ((rig && !rig.mesh.visible) || (!rig && !cloud && !trail)))
      failed(part,t,"missing geometry or clip "+(part.animation ?? 0));
    if (observe && rig?.mesh.visible) {
      const {geometry,material}=rig.mesh;
      for (const g of geometry.groups) if (g.count && material[g.materialIndex ?? 0]?.visible)
        observe(part,"mesh",rig.batchIndices[g.materialIndex ?? 0]);
    }
    if (!cloud && !trail) return group.visible=!!rig?.mesh.visible;
    const unchanged=!stream||!(liveSocket||rig?.billboard)||stream.placement(group.matrix);
    if(stream&&!stream.writing){
      const emitting=cloud&&stream.stream(entry.seed,cloud.mesh);
      const trailing=trail&&stream.stream(entry.seed,trail.mesh,true);
      if(unchanged)return group.visible=!!(emitting || trailing || rig?.mesh.visible);
    }
    let history=histories.get(entry);
    if (!history) {
      history={frame};
      histories.set(entry,history);
    }
    history.frame=frame;
    const space=billboard || cloud?.world(clip) ? particleSpace(group,part,path) : undefined;
    if(billboard && space){
      // Attached calls receive the actor-relative camera. Birth matrices
      // already include the actor's historical facing and the socket.
      space.camera=path ? camera : eye.multiplyQuaternions(parent.quaternion,camera);
      space.playing=playing;
    }
    const emitting=cloud?.sample(elapsed,t,entry.seed,part.end-part.start,clip,history.particles ??= [],space,
      observe && (index=>observe(part,"particle",index)));
    const trailing=trail?.draw(group,part,t,history,path);
    if(stream?.writing){
      if(cloud)stream.stream(entry.seed,cloud.mesh);
      if(trail)stream.stream(entry.seed,trail.mesh,true);
    }
    return group.visible=!!(emitting || trailing || rig?.mesh.visible);
  }
  function show(key:string,host:NonNullable<Rig>,t:number,relative:T.Quaternion,boss:boolean,stream=packet) {
    const list=attached.get(key)?.get(Math.floor(t/1000));
    if (!list) return;
    for (const item of list) {
      const v=item.visual;
      if (t<v.start || t>=item.stop) continue;
      if (v.attachment===-1) transform.identity();
      else if (!host.attachment(v.attachment,transform)) {
        if (strict && t<v.end) failed(v,t,"missing socket "+v.attachment);
        observe?.(v,"socket",v.attachment);
        continue;
      }
      applyLocal(v,transform,host.mesh.scale.x);
      // The live group is a child of the actor. Undo its facing here so
      // the live edge agrees with the world-aligned historical samples.
      if (v.positioned && v.attachment===-1)
        transform.premultiply(orientation.makeRotationFromQuaternion(host.mesh.quaternion).transpose());
      if (draw(host.mesh,item,t,relative,undefined,false,host.cameraDependent&&v.attachment!==-1,stream) && boss) activeEffects.add(v.spell);
    }
  }
  const paths=new WeakMap<Entry,Path|null>();
  const tracked=new Set(data.units?.filter(u=>u.track.samples.length>1).map(actorKey));
  function planGround(spell:number,point:number[],elapsed:number,camera:T.Camera,untimed=false){
    const preview=groundLibrary.get(spell);
    if(!preview)return;
    const {kit,lifetime}=preview;
    const slot=planSlots.get(spell)??0;
    planSlots.set(spell,slot+1);
    let list=planCopies.get(spell);
    if(!list){list=[];planCopies.set(spell,list);}
    const entries=list[slot]??=kit.map((visual,i)=>({visual,stop:visual.end,seed:Math.imul(i+1,0x9e3779b1)}));
    // An Always layer has no release to restart the preview. Keep its
    // art visible even when the editor opens late in a long fight.
    const time=kit[0].plantedAt!+previewElapsed(elapsed,lifetime,untimed);
    const [ox,oy,oz]=data.origin;
    for(const entry of entries){
      const v=entry.visual;
      if(time<v.start||time>=entry.stop)continue;
      const path:Path=(_,out)=>{
        out.makeTranslation(point[0]-ox,point[1]-oy,point[2]-oz);
        applyLocal(v,out);return out;
      };
      path(time,transform);
      draw(scene,entry,time,camera.quaternion,path,true);
    }
  }
  let filter:ReturnType<typeof tacticalEffects>|undefined;
  function finish(t:number,camera:T.Camera,hidden=false,tactical?:import("./tactical-effects.ts").MapEffects) {
    const map=tactical&&!tactical.players?(filter??=tacticalEffects(data,tactical.mechanics)):undefined;
    // Beam batches retain their previous draw range until sampled again.
    if(!packet?.writing)drawBeams(hidden?-Infinity:t,camera,map?.beam);
    if(hidden)return;
    // The host is absent on this open interval. Draw only the impact
    // in world space with its original seed and the verified hit socket.
    if(!tactical)for(const entry of gaps.get(Math.floor(t/1000))??[]){
      const v=entry.visual;
      if(socketTime(v,t)===t || t>=entry.stop)continue;
      const stream=packet?.select(v.id,v.instance);
      if(packet&&!stream)continue;
      if(!sampleSocket(placementAt,actorKey(v),v,t,transform))continue;
      draw(scene,entry,t,camera.quaternion,undefined,false,false,stream);
    }
    // The map replaces bodies with portraits. Sample the same animated
    // sockets as projectile launches, without submitting the bodies.
    if(tactical)for(const [key,schedule] of attached){
      for(const entry of schedule.get(Math.floor(t/1000))??[]){
        const v=entry.visual;
        if(t<v.start||t>=entry.stop||map&&!map.show(v))continue;
        if(!sampleSocket(placementAt,key,v,t,transform))continue;
        const path:Path=(ms,out)=>{
          if(!sampleSocket(placementAt,key,v,ms,out))out.copy(transform);
          return out;
        };
        draw(scene,entry,t,camera.quaternion,path);
      }
    }
    for (const item of missiles.get(Math.floor(t/1000)) ?? []) {
      const v=item.visual, target=v.missile!;
      if (t<v.start || t>=item.stop || map&&!map.show(v)) continue;
      const stream=packet?.select(item.seed);
      if(packet&&!stream)continue;
      let path=paths.get(item);
      if (path===undefined) {
        if (v.travel) {
          height ??= stageGround(data.floor);
          path=areaFlight(v.travel,data.origin,height);
        } else if (v.orb) {
          height ??= stageGround(data.floor);
          path=orbPath(v,placementAt,data.origin,height);
        } else if (v.roll) {
          height ??= stageGround(data.floor);
          path=rollingPath(v,data.origin,height);
        } else if (v.plantedAt!==undefined) {
          const base=new T.Matrix4();
          const dragon=v.kit===267634&&data.units.find(u=>u.entry===10184&&u.id===v.id&&u.instance===v.instance);
          const fire=dragon&&breathPatch(v,data.cues,dragon);
          const point=v.ground?.point||fire||undefined;
          let placed=false;
          if (point) {
            if (strict && v.ground?.point?.estimated) failed(v,t,"estimated "+v.ground.point.method);
            height ??= stageGround(data.floor);
            const z=height(point.x,point.y);
            if (z!==undefined) {
              const [x0,y0,z0]=data.origin;
              base.makeTranslation(point.x-x0,point.y-y0,z-z0);
              placed=true;
            }
          } else placed=placementAt(actorKey(v),-1,v.plantedAt,base,!!v.ground);
          if (placed) {
            if(!fire)applyLocal(v,base);
            path=(_t,out)=>out.copy(base);
          } else path=null;
        } else if (target.point) {
          if (strict && target.point.estimated) failed(v,t,"estimated "+target.point.method);
          height ??= stageGround(data.floor);
          path=missilePath(v,placementAt,false,strict,{origin:data.origin,height});
        } else path=missilePath(v,placementAt,tracked.has(actorKey(target)),strict);
        paths.set(item,path);
      }
      if (!path) {
        if (strict) failed(v,t,"unknown world placement");
        observe?.(v,"placement",v.attachment);
        continue;
      }
      path(t,transform);
      if (draw(scene,item,t,camera.quaternion,path,false,false,stream) && v.ground?.point) {
        activeEffects.add(v.spell);
        if (v.ground.point.estimated) estimatedGround.add(v.spell);
      }
    }
  }
  return {begin,show,finish,programs,planGround,activeEffects,estimatedGround};
}
