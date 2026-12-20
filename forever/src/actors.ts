import {WorldMaterial} from "./draw-distance.ts";
import type { CombatFrame } from "./combat-frame.ts";
import * as T from "three";
import { animationWindow, type Cue } from "./cues.ts";
import { playerClip, type MotionAt } from "./player-clip.ts";
import { deathClip, fallSequence } from "./life.ts";
import { creatureClip, creatureGaits } from "./creature-clip.ts";
import type { Unit } from "./log.ts";
import type { Positioned } from "./frame.ts";
import type { Scene, Reader } from "./scene.ts";
import { modelKey } from "./model-assets.ts";
import { readSkin } from "./skin.ts";
import type { Textures } from "./texture.ts";
import { spells, type ObserveEffect } from "./effects.ts";
import type { prepareFrame } from "./frame.ts";
import type { Equipment, Display } from "./appearance.ts";

type Skin = ReturnType<typeof readSkin>;
type Rig = NonNullable<ReturnType<Skin["spawn"]>>;
const keyOf = ({id, instance}: { id: number; instance: number }) => id + ":" + instance;

export type DrawnActor = {unit:Unit; display:Display; mesh:Rig["mesh"]; action?:number; tint?:number;
  attachment:Rig["attachment"];boundsHeight:number};
export function actors(scene: T.Scene, data: Scene, read: Reader, textures: Textures, motionAt: MotionAt,
                       positionAt?: ReturnType<typeof prepareFrame>["positionAt"], observe?:ObserveEffect, drawn?:(value:DrawnActor)=>void,gpuPose=false) {
  const strict=data.strict && !observe;
  // Every skin in this cache binds against the same chapter manifest.
  const resources = new Set(data.resources);
  const skins = new Map<string, Skin>();
  const probeSkins = new Map<string, Skin>();
  const rigs = new Map<string, Rig>();
  const sockets = new Map<string, Rig>();
  const catalog = new Map(data.appearances.map(a => [keyOf(a), a]));
  const cues = new Map<string, Cue[]>();
  const gaits = new Map<string,ReturnType<typeof creatureGaits>>();
  const effects = spells(scene,data,read,textures,skinFor,placementAt,observe);
  const units = new Map(data.units.map(u=>[keyOf(u),u]));
  const probes = new Map<string,Rig>();
  // Compile a single fixed set per scene. Include the channel origin and
  // destination fallback as well as each explicitly requested endpoint.
  const probeSlots = new Set<number>([15,19,21,22,34,35,36,38]);
  for (const beam of data.beams ?? []) probeSlots.add(beam.attachment);
  const ribbonSlots = new Map<string,Set<number>>();
  const trails = new Set(data.ribbonModels);
  for (const visual of data.visuals) {
    probeSlots.add(visual.attachment);
    if (visual.missile) probeSlots.add(visual.missile.attachment);
    if (visual.missile || !trails.has(visual.fileDataID)) continue;
    const key = keyOf(visual);
    const slots = ribbonSlots.get(key) ?? new Set<number>();
    slots.add(visual.attachment);
    ribbonSlots.set(key,slots);
  }
  const placements = new Map<string,Map<number,Map<number,T.Matrix4>>>();
  for (const cue of data.cues) {
    const key = keyOf(cue);
    const list = cues.get(key) ?? [];
    list.push(cue);
    cues.set(key, list);
  }
  // Compile gait crossings when opening the chapter, never on a draw or seek.
  for (const [key,unit] of units) {
    const appearance=catalog.get(key);
    if (appearance && unit.type!=="Player")
      gaits.set(key,creatureGaits(unit,cues.get(key),appearance));
  }
  const [ox, oy, oz] = data.origin;
  const currentCamera = new T.Quaternion(), probeCamera = new T.Quaternion();
  const rotation = new T.Quaternion();
  const local = new T.Matrix4(), orientation = new T.Matrix4();
  function skinFor(file: string, probe=false) {
    // Skin samplers share their current palette. A historical socket probe
    // during a draw must not change any still-to-be-read live sockets.
    const cache = probe ? probeSkins : skins;
    const skin = cache.get(file) ?? readSkin(read(file),probe ? probeSlots : undefined,resources);
    cache.set(file, skin);
    return skin;
  }
  function attach(id: string, host: Rig, part: Equipment, t: number, opacity?:number, tint?:number) {
    if (!host.attachment(part.attachment, local)) return false;
    let child = sockets.get(id);
    if (!child) {
      child = skinFor(modelKey(part)).spawn({ ...part, scale: 1 }, textures);
      if (!child) return false;
      child.mesh.matrixAutoUpdate = false;
      sockets.set(id, child);
      host.mesh.add(child.mesh);
    }
    child.setVisibility(opacity);
    child.setActorTint(tint);
    const mesh = child.mesh;
    mesh.matrix.copy(local).scale(mesh.scale);
    mesh.matrixWorldNeedsUpdate = true;
    rotation.setFromRotationMatrix(orientation.extractRotation(local)).invert().multiply(currentCamera);
    mesh.visible = child.animateVisual(0,t,t,rotation);
    return mesh.visible;
  }
  // Planned copies share decoded skins with the replay, but own their pose and
  // have no combat cues or particle attachments from the original unit.
  const planDisplays=new Map<number,Display>();
  for(const a of data.appearances)if(a.entry&&a.base?.alpha)planDisplays.set(a.entry,a.base);
  const copies=new Map<number,number>();
  function prop(p:import("./plan-studio.ts").Prop,t:number,camera:T.Camera){
    if("groundSpell" in p)return effects.planGround(p.groundSpell,p.point,p.elapsed,camera,p.untimed);
    const display=planDisplays.get(p.entry);
    if(!display)return;
    const slot=copies.get(p.entry)??0;
    copies.set(p.entry,slot+1);
    const key="plan:"+p.entry+":"+slot;
    let rig=rigs.get(key);
    if(!rig){
      rig=skinFor(modelKey(display)).spawn(display,textures);
      if(!rig)throw Error("Cannot place creature "+p.entry);
      rigs.set(key,rig);scene.add(rig.mesh);
    }
    const mesh=rig.mesh;
    mesh.position.set(p.point[0]-ox,p.point[1]-oy,p.point[2]-oz);
    mesh.rotation.z=p.angle;
    currentCamera.copy(mesh.quaternion).invert().multiply(camera.quaternion);
    rig.setVisibility(p.opacity);
    mesh.visible=rig.animate(0,t,t,currentCamera);
    const gear=display.equipment??[];
    for(const part of gear)if(part.weapon!=="ranged"||!gear.some(i=>i.weapon==="melee"))
      attach(key+":"+part.attachment+":"+part.displayID,rig,part,t,p.opacity);
  }
  let packet:CombatFrame|undefined;
  function begin(frame?:CombatFrame,playing=false) {
    packet=frame;
    copies.clear();
    placements.clear();
    effects.begin(frame,playing);
    for (const { mesh } of rigs.values()) mesh.visible = false;
    for (const { mesh } of sockets.values()) mesh.visible = false;
  }
  const formAt=(a:Scene["appearances"][number],ms:number)=>a.forms.find(f=>f.start<=ms&&ms<f.end);
  function fallDuration(unit:Unit,t:number){
    const appearance=catalog.get(keyOf(unit));
    if(!appearance)return;
    const form=formAt(appearance,t),display=form?form.display:appearance.base;
    return display?fallSequence(skinFor(modelKey(display)).sequences)?.duration:undefined;
  }
  function show(unit: Unit, pose: Positioned, camera: T.Camera, probe=false,profile?:import("./frame-profile.ts").Recorder) {
    const stream=probe?undefined:packet?.select(unit.id,unit.instance);
    if(!probe&&packet&&!stream)return;
    const key = keyOf(unit);
    const appearance = catalog.get(key);
    if (!appearance) {
      if (strict) throw Error("Missing appearance for "+key+" at "+pose.t+"ms");
      return;
    }
    const t = pose.t;
    const form=formAt(appearance,pose.deadSince??t),display=form?form.display:appearance.base;
    if (display?.alpha===0) return null; // Authored invisible trigger, never an unresolved actor.
    if (strict && (!display || display.fallbackRace || display.source==="estimate"))
      throw Error("Unconfirmed display for "+key+" at "+t+"ms");
    if (!display || !display.alpha) return;
    const instance = key + ":" + display.displayID;
    const bodies = probe ? probes : rigs;
    let rig = bodies.get(instance);
    if (!rig) {
      const file = modelKey(display);
      const skin = skinFor(file,probe);
      rig = skin.spawn(display, textures);
      if (!rig && strict) throw Error("Empty actor mesh "+file+" at "+t+"ms");
      if (!rig) return;
      bodies.set(instance, rig);
      if (!probe) scene.add(rig.mesh);
    }
    const tint=appearance.tints?.find(v=>v.start<=t && t<v.end)?.rgb;
    if (!probe && !packet?.writing) rig.setActorTint(tint);
    const { mesh, animate, sequences } = rig;
    mesh.position.set(pose.x-ox, pose.y-oy, pose.z-oz);
    mesh.rotation.z = pose.facing ?? Math.atan2(pose.vy, pose.vx);
    const relative = probe ? probeCamera : currentCamera;
    relative.copy(mesh.quaternion).invert().multiply(camera.quaternion);
    const attacks = cues.get(key) ?? [];
    const window = pose.deadSince===undefined ? animationWindow(attacks,t,sequences) : undefined;
    const origin = form?.start ?? appearance.forms.findLast(f => f.end<=t)?.end ??
      unit.track.stationary?.start ?? 0;
    const elapsed = t - origin;
    const motion=pose.motion;
    const death=pose.deadSince===undefined ? undefined : deathClip(sequences,t-pose.deadSince);
    const {matrices,restore,cameraDependent}=rig;
    const run=(...args:Parameters<typeof animate>)=>{
      const [id,ms]=args;
      if(gpuPose&&!probe){
        if(!args[4]&&!args[5]&&!args[6]){
          if(!stream)return rig.animateActor(id,ms,t,args[3]);
          if(stream.writing){
            const valid=rig.animateActor(id,ms,t,args[3]);
            stream.pose(unit.id,unit.instance,display.displayID,id,valid?rig.sockets:undefined);
            return valid;
          }
          if(!stream.pose(unit.id,unit.instance,display.displayID,id,rig.sockets))return false;
          return rig.animateActor(id,ms,t,args[3],!stream.rotated||!cameraDependent);
        }
        rig.clearVisual();
      }
      if(!stream)return animate(...args);
      if(stream.writing){
        const valid=animate(...args);
        stream.pose(unit.id,unit.instance,display.displayID,id,valid?matrices:undefined);
        return valid;
      }
      if(!stream.pose(unit.id,unit.instance,display.displayID,id,matrices))return false;
      // Only a camera change between submission and display can invalidate
      // billboard bones. Re-evaluate those rigs against the current view.
      if(!stream.rotated||!cameraDependent)return restore(id,ms,t);
      return animate(...args);
    };
    if (pose.deadSince!==undefined) {
      if (strict && death?.id!==1 && !sequences.some(s=>s.id===1 && !s.variation && s.duration>0))
        throw Error("Missing Death sequence on "+key+" at "+t+"ms");
      mesh.visible=!!death && run(death.id,death.elapsed,t,relative);
    } else if (pose.altitude&&sequences.some(s=>s.id===229)){
      const moving=Math.hypot(pose.vx,pose.vy)>1;
      mesh.visible=run(moving&&sequences.some(s=>s.id===234)?234:229,elapsed,t,relative);
    } else if (motion) {
      const clip = playerClip(unit,sequences,display.scale,attacks,motionAt,origin,motion,window,t);
      mesh.visible = run(clip.id,clip.elapsed,t,relative,motion.twist,clip.upper,clip.previous) ||
        (!strict && run(0,elapsed,t,relative,motion.twist));
    } else {
      const clip = creatureClip(pose.continuity==="held"?undefined:gaits.get(key),sequences,attacks,origin,window,t);
      mesh.visible = run(clip.id,clip.elapsed,t,relative,0,undefined,clip.previous);
    }
    if (strict && !mesh.visible) throw Error("Animation failed on "+key+" at "+t+"ms");
    if (!mesh.visible) return;
    if (probe) return display;
    if(packet?.writing){
      effects.show(key,rig,t,relative,unit.role==="Boss",stream);
      return display;
    }
    rig.setVisibility(pose.opacity);
    drawn?.({unit,display,mesh,tint,attachment:rig.attachment,boundsHeight:rig.boundsHeight,
      action:death?.id ?? (window && t<window.end ? window.id : undefined)});
    // Keep the drawn weapon between shots. A wand and a sword may share
    // a socket, so the socket alone cannot identify its child mesh.
    profile?.mark("actors");
    const equipment = display.equipment ?? [];
    const ranged = equipment.some(item => item.weapon === "ranged") &&
      (window?.ranged || !equipment.some(item => item.weapon === "melee"));
    for (const item of equipment) {
      if (item.weapon && (item.weapon==="ranged") !== !!ranged) continue;
      const shown=attach(instance + ":item:" + item.attachment + ":" + item.displayID, rig, item, t,pose.opacity,tint);
      if (strict && !shown) throw Error("Equipment "+item.fileDataID+" on "+key+" failed at "+t+"ms");
    }
    profile?.mark("equipment");
    effects.show(key,rig,t,relative,unit.role==="Boss",stream);
    profile?.mark("attached");
    return display;
  }

  // Both trail edges and missile endpoints can land between render frames.
  // Reconstruct the animated socket from the event clock, even after a seek.
  const neutral = new T.Camera();
  function placementAt(key:string,slot:number,t:number,out:T.Matrix4,ground=false) {
    const cached = !ground && placements.get(key)?.get(t)?.get(slot);
    if (cached) {
      out.copy(cached);
      return true;
    }
    const unit=units.get(key);
    if (!unit || !positionAt) return false;
    const pose=positionAt(unit,t);
    if (!pose || pose.kind==="unknown") return false;
    if (ground) {
      // Ground anchors use the sampled floor, independent of display, scale
      // and animation. Invisible trigger NPCs can still have position data.
      out.makeRotationZ(pose.facing ?? Math.atan2(pose.vy,pose.vx));
      out.setPosition(pose.x-ox,pose.y-oy,pose.z-oz);
      return true;
    }
    const display=show(unit,pose,neutral,true);
    if (!display) return false;
    const rig=probes.get(key+":"+display.displayID)!;
    if (slot===-1) out.identity();
    else if (!rig.attachment(slot,out)) return false;
    rig.mesh.updateMatrix();
    out.premultiply(rig.mesh.matrix);
    // Paired left/right ribbons share the same historical edge times.
    // Capture siblings while the probe's palette still holds this pose.
    const slots = ribbonSlots.get(key);
    if (slots && slots.size > 1 && slots.has(slot)) {
      const times = placements.get(key) ?? new Map<number,Map<number,T.Matrix4>>();
      const row = new Map([[slot,out.clone()]]);
      for (const id of slots) {
        if (id===slot) continue;
        const matrix = new T.Matrix4();
        if (id===-1 || rig.attachment(id,matrix)) row.set(id,matrix.premultiply(rig.mesh.matrix));
      }
      times.set(t,row);
      placements.set(key,times);
    }
    return true;
  }
  function finish(t:number,camera:T.Camera,hidden=false,tactical?:import("./tactical-effects.ts").MapEffects) {
    effects.finish(t,camera,hidden,tactical);
    packet?.end();
    packet=undefined;
  }
  function programs(){
    const templates=effects.programs();
    // A summon's first translucent frame uses a different GL program from
    // the same creature at full opacity. Retain one per shader permutation.
    const seen=new Set<string>(),variants=new Set<string>();
    for(const a of data.appearances){
      for(const d of [a.base,...a.forms.map(f=>f.display)]){
        if(!d?.alpha)continue;
        for(const part of [d,...d.equipment??[]]){
          const file=modelKey(part);
          const key=file+":"+part.displayID;
          if(seen.has(key))continue;
          seen.add(key);
          const rig=skinFor(file).spawn({...part,scale:1},textures);
          if(!rig)continue;
          const materials:T.ShaderMaterial[]=[];
          for(const mat of rig.mesh.material){
            const key=JSON.stringify(mat.defines)+":"+mat.side;
            if(variants.has(key))continue;
            variants.add(key);
            materials.push(mat);
            if(!mat.transparent){
              const fading=new WorldMaterial({vertexShader:mat.vertexShader,fragmentShader:mat.fragmentShader,
                defines:mat.defines,uniforms:mat.uniforms,side:mat.side,transparent:true,forceSinglePass:true});
              materials.push(fading);
            }
          }
          if(materials.length){
            rig.mesh.material=materials;
            templates.add(rig.mesh);
          }
        }
      }
    }
    return templates;
  }
  return { begin, prop, show, finish, fallDuration, programs, activeEffects:effects.activeEffects, estimatedGround:effects.estimatedGround };
}
