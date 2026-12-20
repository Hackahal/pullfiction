import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import {terrainMist} from "./gloom-mist.ts";
import { readWorld } from "./world.ts";
import { textureKey, type Scene, type Reader } from "./scene.ts";
import type { Textures } from "./texture.ts";
import { landscape } from "./terrain.ts";
import { readSkin } from "./skin.ts";
import { modelKey } from "./model-assets.ts";
import type { Placement } from "./placements.ts";

import { doodadMeshes, updateDoodads } from "./doodads.ts";
import { modelHull, obstructions } from "./obstruction.ts";
import type { WorldDoodad, WorldGeometry } from "./stage.ts";
import { scatter } from "./clutter.ts";
import { liquid, oceanBump, updateLiquid } from "./liquid.ts";
import {mapLayers} from "./tactical-layout.ts";
import {atmosphere} from "./atmosphere.ts";
import { sky, updateSky } from "./sky.ts";
import { clipBuilding, clipTile, visibilityWindow } from "./visibility.ts";
import { roomCover } from "./room-cover.ts";
import { terrainCover } from "./terrain-cover.ts";
import { lighting, vertexLight } from "./lighting.ts";
import {sceneBlockers} from "./scene-blockers.ts";
import {fissureVents,type Vent} from "./onyxia.ts";

export type WorldData = {world:WorldGeometry; emitters:number[]; terrainBlocks?:number; aliases?:Record<string,string>; blocks:[string,number][][]};

function transform({matrix:m,origin:[x,y,z]}:Pick<Placement,"matrix"|"origin">) {
  return new T.Matrix4().set(m[0],m[1],m[2],x, m[3],m[4],m[5],y, m[6],m[7],m[8],z, 0,0,0,1);
}

// Only event-dependent objects are tied to the chapter.
export function chapterObjects(scene: Scene, read: Reader, load: Textures) {
  const stage = new T.Group();
  for (const item of scene.objects) {
    const rig = readSkin(read(modelKey(item))).spawn({scale:1,world:true},load);
    if (!rig?.animateVisual(0,0,0,new T.Quaternion())) continue;
    rig.mesh.matrixAutoUpdate=false;
    rig.mesh.matrix.copy(transform(item.placement));
    stage.add(rig.mesh);
  }
  return stage;
}

export function landscapeStage({world}:WorldData, read:Reader, load:Textures,reference=false,compute?:"compute"|"compare") {
  const stage = new T.Group(), collision=reference?obstructions():undefined;
  const cullers:ReturnType<typeof clipTile>[]=[];
  const layers=mapLayers<T.Object3D>();
  const plants:WorldDoodad[]=[];
  const cover=terrainCover();
  // Use one local grid for all rendered tiles. A vertex shared by two
  // chunks must undergo the same float conversion and view transform.
  const land=world.terrain.filter(r=>r.textured);
  const center=land.length ? [
    (31.5-land.reduce((n,r)=>n+r.row,0)/land.length)*1600/3,
    (31.5-land.reduce((n,r)=>n+r.column,0)/land.length)*1600/3,0,
  ] : [0,0,0];
  const mist=terrainMist();
  const casters:import("./light-shadows.ts").StaticCaster[]=[];
  const edges=new Map<number,number>();
  for (const region of world.terrain) {
    const {key,textured}=region;
    if (!textured) continue;
    const tile=landscape(read(key),center,load,({cell,effects})=>{
      alignTerrain(cell,edges);
      cover.add(cell);
      if (world.clutter) plants.push(...scatter(region,cell,effects,world.clutter,!reference));
    },mist);
    for (const mesh of tile.children) if (mesh instanceof T.Mesh) {
      mesh.position.fromArray(center);
      mesh.updateMatrix();
      casters.push({geometry:mesh.geometry,index:mesh.geometry.index!,matrix:mesh.matrix});
      collision?.add(mesh.geometry,mesh.matrix);
    }
    cullers.push(clipTile(tile,compute));
    layers.add(tile);
    stage.add(tile);
  }
  return {stage,casters,collision,cullers,layers,plants,cover,center,mist};
}

export function arena(info:WorldData, read: Reader, load: Textures, msaa=false,reference=false,compute?:"compute"|"compare",
    land=landscapeStage(info,read,load,reference,compute)) {
  const {world,emitters}=info;
  const {stage,casters,collision,cullers,layers,plants,cover,center,mist}=land;
  const room=roomCover();
  const blockers=sceneBlockers();
  const structures:(ReturnType<typeof blockers.building>&{mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial[]>;clip:ReturnType<typeof clipBuilding>})[]=[];
  const cutDepth={value:0},cutPoint=new T.Vector3();
  const origin:Scene["origin"]=[0,0,0];
  const banks=new Map<string,T.Mesh>();
  const buildings=new Map<string,ReturnType<typeof building>>();
  const localRooms=new Set<string>();
  const lamps:import("./atmosphere.ts").Lamp[]=[];
  for(const {position,color,start,end,power} of world.environment?.points??[]){
    lamps.push({position:new T.Vector3(...position),radius:end,start,
      color:new T.Vector3(color>>16&255,color>>8&255,color&255).multiplyScalar(power/255)});
  }
  const vents:Vent[]=[];
  for (const {placement,group,wet} of world.groups) {
    const id=placement.root+":"+group;
    // The entrance tunnel shares the lava material with the brood chamber.
    const chamber=world.map===249&&group===7;
    const template=buildings.get(id) ?? building(placement,group,read,load,cutDepth,chamber?vents:undefined);
    buildings.set(id,template);
    if(template.localRoom)localRooms.add(placement.instance+":"+group);
    const matrix=transform(placement);
    for(const {x,y,z,rgb,start,end,power,cone} of template.points){
      const position=new T.Vector3(x,y,z).applyMatrix4(matrix);
      const color=new T.Vector3(rgb>>16&255,rgb>>8&255,rgb&255).multiplyScalar(Math.min(1,power)/255);
      lamps.push({position,color,radius:end*matrix.getMaxScaleOnAxis(),
        baked:true,start:start*matrix.getMaxScaleOnAxis(),
        spot:cone?{direction:new T.Vector3().fromArray(cone).transformDirection(matrix),inner:cone[3],outer:cone[4]}:undefined});
    }
    collision?.add(template.hull,matrix);
    if (template.mesh.geometry.groups.length) {
      const mesh=template.mesh.clone();
      casters.push({geometry:mesh.geometry,index:mesh.geometry.index!,matrix,materials:mesh.material});
      layers.add(mesh,placement.instance+":"+group);
      mesh.matrixAutoUpdate=false;
      mesh.matrix.copy(matrix);
      if(wet)banks.set(placement.instance+":"+group,mesh);
      const clip=clipBuilding(mesh,!!compute);
      if(reference)cullers.push(clip);
      if(!reference)structures.push({...blockers.building(template.mesh.geometry,matrix),mesh,clip});
      stage.add(mesh);
    }
  }
  const hulls=new Map<number,ReturnType<typeof modelHull>>();
  if(collision)for (const item of world.doodads) {
    const id=item.fileDataID;
    if (!hulls.has(id)) hulls.set(id,modelHull(read(modelKey(item))));
    const hull=hulls.get(id);
    if (hull) collision.add(hull,transform(item));
  }
  const emitterIDs=new Set(emitters);
  const props=doodadMeshes(world.doodads,origin,read,load,emitterIDs,undefined,cover,reference?undefined:blockers,room,compute,casters);
  const grass=doodadMeshes(plants,origin,read,load,emitterIDs,{msaa},cover,undefined,room,compute);
  grass.name="Ground clutter";
  const bump=info.aliases?.[oceanBump] || info.blocks.some(block=>block.some(([key])=>key===oceanBump)) ? load(oceanBump,3) : undefined;
  const water=liquid(world,read,load,layers.add,banks,bump), heavens=sky(world.map,read,load);
  stage.add(props,grass,water,heavens);
  cullers.push(clipTile(water,compute));
  stage.updateMatrixWorld(true);
  const changed=visibilityWindow(cover),outside=visibilityWindow(cover,room);
  const refresh=(node:T.Object3D)=>node.updateWorldMatrix(false,false);
  // WebGPU normally uses its own visibility pass. Only weld the CPU
  // occluder shells if the selected backend actually requests them.
  let prior:T.Frustum|undefined,roomEnabled=false,roomBuilt=false;
  function setRoomCover(value:boolean){
    if(value&&!roomBuilt){
      for(const {mesh} of structures)room.add(mesh);
      roomBuilt=true;
    }
    roomEnabled=value;
  }
  if(!compute)setRoomCover(true);
  // A chapter can use just one floor of a mixed indoor/outdoor building.
  // Only opt out of daylight if the entire loaded structure is locally lit.
  function enclosed(rooms?:ReadonlySet<string>){
    const diagnostics=world.diagnostics;
    if(!diagnostics || diagnostics.missingRoots.length || diagnostics.missingGroups.length)return false;
    return !!rooms?.size && localRooms.size===world.groups.length && [...rooms].every(id=>localRooms.has(id));
  }
  function update(t:number,camera:T.PerspectiveCamera,profile?:import("./frame-profile.ts").Recorder,inside=false) {
    // Resolve camera fades first. Only remaining opaque groups are allowed
    // to occlude terrain and static placements for this exact camera.
    const frustum=changed(camera);
    if(frustum)prior=frustum;
    let geometryChanged=!!frustum;
    for(const item of structures){
      item.clip.restore();
      if(frustum)item.clip(frustum);
      if(!item.mesh.visible)continue;
      const dirty=item.update(item.mesh);
      if(dirty&&!frustum&&prior)item.clip(prior);
      if(dirty||frustum)item.filter(item.mesh.geometry);
      if(dirty)geometryChanged=true;
    }
    room.update(camera,cover.enabled&&roomEnabled,geometryChanged);
    if(room.active)for(const item of structures)item.clip.occlude(room);
    const exterior=outside(camera);
    if(exterior)for(const test of cullers)test(exterior);
    profile?.mark("cull");
    updateDoodads(props,t,camera);
    profile?.mark("props");
    updateDoodads(grass,t,camera);
    profile?.mark("grass");
    updateLiquid(water,t);
    updateSky(heavens,t,camera,inside);
    atmosphere.fog(camera,world.environment?.fogs??[]);
    props.traverseVisible(refresh);
    grass.traverseVisible(refresh);
    heavens.updateMatrixWorld();
  }
  // Share the tile buffers. Going back to the perspective camera invalidates
  // the visibility window and restores its own draw ranges.
  function overhead(renderer:T.WebGLRenderer,camera:T.OrthographicCamera,t:number,draw?:(stage:T.Group)=>void,interior?:Set<string>,ceiling?:number){
    room.update(undefined,false);
    const frustum=changed(camera);
    for(const item of structures){item.clip.restore();if(frustum)item.clip(frustum);}
    const exterior=outside(camera);
    if(exterior)for(const test of cullers)test(exterior);
    updateLiquid(water,t);
    props.visible=grass.visible=heavens.visible=false;
    // Clip only building fragments. The actual camera must still see
    // projectiles above the ceiling and use the original depth for picking.
    if(ceiling!==undefined)cutDepth.value=cutPoint.set(0,0,ceiling).project(camera).z*.5+.5;
    const previous=atmosphere.value[3];
    atmosphere.value[3]=0;
    try{layers.draw(interior,()=>{if(draw)draw(stage);else renderer.render(stage,camera);});}
    finally{atmosphere.value[3]=previous;cutDepth.value=0;props.visible=grass.visible=heavens.visible=true;}
  }
  return {stage,casters,lamps,enclosed,update,blockers,room,props,mist,center,vents,setRoomCover,clip:collision?.clip,cover,overhead};
}

// Each ADT header rounds its own origin to float32. Reconstruct the
// common 1/256 tile lattice only inside header roundoff. Preserve real
// height discontinuities and non-grid geometry.
export function alignTerrain(cell:import("./stage.ts").TerrainChunk,edges:Map<number,number>) {
  for (const p of cell.vertices) {
    const a=Math.round(p[0]*.48), b=Math.round(p[1]*.48);
    if (Math.abs(p[0]-a/.48)>.005 || Math.abs(p[1]-b/.48)>.005) continue;
    p[0]=a/.48;
    p[1]=b/.48;
    if (a%16 && b%16) continue;
    const key=a*65536+b,prior=edges.get(key);
    if (prior===undefined) edges.set(key,p[2]);
    else if (Math.abs(p[2]-prior)<.0002) p[2]=prior;
  }
}

function building(placement:Placement, group:number, read:Reader, load:Textures,cutDepth:{value:number},vents?:Vent[]) {
  const world = readWorld(read, placement.root, group);
  if(vents)vents.push(...fissureVents(world,placement));
  const texture = (path: string) => load(textureKey(path), 3);
  const geometry = new T.BufferGeometry();
  geometry.setIndex(new T.BufferAttribute(world.indices, 1));
  geometry.setAttribute("position", new T.BufferAttribute(world.positions, 3));
  geometry.setAttribute("normal", new T.BufferAttribute(world.normals,3));
  geometry.setAttribute("uv", new T.BufferAttribute(world.uvs[0], 2));
  if(world.colors[0]) geometry.setAttribute("bake",new T.BufferAttribute(world.colors[0],4,true));
  if(world.localLight) geometry.setAttribute("roomLight",new T.BufferAttribute(world.localLight,3,true));
  const hull=new T.BufferGeometry();
  hull.setAttribute("position",geometry.getAttribute("position"));
  hull.setIndex(new T.BufferAttribute(world.cameraIndices,1));
  geometry.computeBoundingSphere();
  const materials: T.ShaderMaterial[] = [];
  for (const batch of world.batches) {
    const { flags, shader, blend, textures } = world.materials[batch.material];
    if (blend > 3)
      throw Error(`Unsupported WMO shader ${shader}, blend ${blend}`);
    // Preserve diffuse when an optional layer is absent. 16 and 22 still
    // require dedicated material handling beyond the diffuse pass.
    const layered = !!textures[1] && [6,7,8,9,13].includes(shader);
    const env = !!textures[1] && (shader===5 || shader===7 && !!textures[2]);
    if (layered && (!world.colors[1] || !world.uvs[1]))
      throw Error("Missing secondary texture coordinates or mask");
    if (layered && !geometry.hasAttribute("mask")) {
      geometry.setAttribute("layerUV", new T.BufferAttribute(world.uvs[1], 2));
      geometry.setAttribute("mask", new T.BufferAttribute(world.colors[1], 4, true));
    }
    const material = new WorldMaterial({
      defines: { MATERIAL: shader, BLEND: blend, LAYERED: layered, REFLECTIVE: env,
        BAKED: !!world.colors[0], INTERIOR: !(world.groupFlags&0x48), LOCAL_LIGHTS: !!world.localLight,
        UNLIT: !!(flags&1) },
      side: flags & 4 ? T.DoubleSide : T.FrontSide,
      transparent: blend >= 2,
      blending: blend === 3 ? T.AdditiveBlending : T.NormalBlending,
      depthWrite: blend < 2,
      uniforms: {
        ...lighting,
        objectOpacity:{value:1},cutDepth,
        primary: { value: texture(textures[0]) },
        secondary: { value: layered || env ? texture(textures[1]) : null },
        reflection: { value: env && shader===7 ? texture(textures[2]) : null },
      },
      vertexShader: `
        ${vertexLight}
        varying vec3 primaryLight;
        #ifdef LOCAL_LIGHTS
          attribute vec3 roomLight;
        #endif
        #ifdef BAKED
          attribute vec4 bake;
        #endif
        varying vec2 uv0;
        #ifdef LAYERED
          attribute vec2 layerUV;
          attribute vec4 mask;
          varying vec3 layer;
        #endif
        #ifdef REFLECTIVE
          varying vec2 envUV;
        #endif
        void main() {
          uv0 = uv;
          primaryLight=vec3(1.);
          #ifndef UNLIT
            if (!fullbright) {
              vec3 n=normalize(mat3(modelMatrix)*normal);
              primaryLight=directLight(n);
              #ifdef LOCAL_LIGHTS
                // In linked rooms MOCV is supplemental. Approximate indirect
                // light with the zone ambient, without indoor sunlight.
                #ifdef INTERIOR
                  primaryLight=ambient;
                #endif
                primaryLight=min(vec3(1.),primaryLight+roomLight);
              #endif
              #ifdef BAKED
                // First MOCV is BGRA illumination. An opaque white layer on
                // outdoor geometry can be a placeholder for a second mask.
                #if defined(INTERIOR) && !defined(LOCAL_LIGHTS)
                  primaryLight=min(vec3(1.),bake.bgr*(1.+4.*bake.a));
                #else
                  if (any(lessThan(bake.rgb,vec3(.99999))))
                    primaryLight=min(vec3(1.),primaryLight+bake.bgr);
                #endif
              #endif
            }
          #endif
          #ifdef REFLECTIVE
            vec3 p = (modelViewMatrix * vec4(position,1.)).xyz;
            envUV = reflect(normalize(p), normalize(normalMatrix * normal)).xy;
          #endif
          #ifdef LAYERED
            layer = vec3(layerUV, mask.a);
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform float objectOpacity;
        uniform float cutDepth;
        varying vec3 primaryLight;
        uniform sampler2D primary;
        varying vec2 uv0;
        uniform sampler2D secondary;
        #ifdef REFLECTIVE
          varying vec2 envUV;
          uniform sampler2D reflection;
        #endif
        #ifdef LAYERED
          varying vec3 layer;
        #endif
        void main() {
          vec4 a = texture2D(primary, uv0);
          #ifdef LAYERED
            vec4 b = texture2D(secondary,layer.xy);
            #if MATERIAL == 6
              a.rgb = mix(a.rgb,b.rgb,b.a*(1.-layer.z));
            #elif MATERIAL == 9
              a.rgb += b.rgb * b.a * layer.z;
            #else
              vec4 surface = mix(b,a,layer.z);
              a.rgb = surface.rgb;
              #if defined(REFLECTIVE) && MATERIAL == 7
                a.rgb += surface.rgb * surface.a * texture2D(reflection,envUV).rgb;
              #endif
            #endif
          #elif defined(REFLECTIVE) && MATERIAL == 5
            a.rgb += a.rgb * a.a * texture2D(secondary,envUV).rgb;
          #endif
          #if MATERIAL == 4 || MATERIAL == 5 || MATERIAL == 13
            a.a = 1.;
          #endif
          #if BLEND == 1
            if (a.a < 0.5) discard;
          #endif
          #if BLEND < 2
            a.a = 1.;
          #endif
          if(gl_FragCoord.z<cutDepth) discard;
          gl_FragColor = vec4(a.rgb*primaryLight,a.a*objectOpacity);
        }`,
    });
    geometry.addGroup(batch.start, batch.count, materials.length);
    materials.push(material);
  }
  // Require Indoor explicitly, excluding Outdoor and ExteriorLit just as
  // the WMO material does. A bake alone does not establish linked lighting.
  const localRoom=!!(world.groupFlags&0x2000) && !(world.groupFlags&0x48) && !!world.localLight;
  return {mesh:new T.Mesh(geometry, materials), hull,points:world.points??[],localRoom};
}
