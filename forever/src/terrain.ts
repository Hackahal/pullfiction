import {terrainMist,maxViewers} from "./gloom-mist.ts";
import {WorldMaterial} from "./draw-distance.ts";
import {terrainDaylight,tuningBase} from "./atmosphere.ts";
import * as T from "three";
import { chunks, terrainChunks } from "./stage.ts";
import { textureKey } from "./scene.ts";
import type { Textures } from "./texture.ts";
import { lighting, vertexLight } from "./lighting.ts";

// Packed ADTs normalize both big and 4-bit alpha to 64x64 byte RLE.
export function readAlpha(bytes: Uint8Array) {
  const values = new Uint8Array(4096);
  decodeAlpha(bytes,values,0,1);
  return values;
}

// Decode directly into the interleaved channel of the final mask.
function decodeAlpha(bytes:Uint8Array,values:Uint8Array,channel:number,stride:number){
  let p = 0, out = 0;
  while (out < 4096) {
    const control = bytes[p++], run = control & 127;
    const size = control & 128 ? 1 : run;
    if (!run || out + run > 4096 || p + size > bytes.length)
      throw Error("Invalid ADT layer alpha run");
    const end=out+run;
    if(control&128){
      const value=bytes[p++];
      if(value)while(out<end)values[channel+stride*out++]=value;
      else out=end;
    }else while(out<end)values[channel+stride*out++]=bytes[p++];
  }
}

// A 4-bit expansion of a byte mask can still pass every RLE check.
// Validate the joint weight budget before rendering a negative base layer.
export function checkCoverage(masks:Uint8Array[]) {
  if(masks.length===1){
    const m=masks[0];
    for(let i=0;i<4096*4;i+=4)if(m[i]+m[i+1]+m[i+2]+m[i+3]>255)
      throw Error("ADT layer weights exceed 255 at texel "+i/4);
    return;
  }
  for (let i=0;i<4096*4;i+=4) {
    let sum=0;
    for (const mask of masks) sum+=mask[i]+mask[i+1]+mask[i+2]+mask[i+3];
    if (sum>255) throw Error("ADT layer weights exceed 255 at texel "+i/4);
  }
}

function layers(data: Uint8Array, names: string[]) {
  const parts = new Map([...chunks(data,128)].map(({tag,body})=>[tag,body]));
  const table = parts.get("MCLY"), maps = parts.get("MCAL");
  if (!table?.length) return;
  if (table.length % 16 || table.length > 9*16) throw Error("Invalid ADT splat layers");
  const records = new DataView(table.buffer,table.byteOffset,table.byteLength);
  const keys:string[] = [];
  const effects:number[] = [];
  const masks = Array.from({length:Math.ceil((table.length/16-1)/4)},()=>new Uint8Array(4096*4));
  for (let p = 0; p < table.length; p += 16) {
    keys.push(textureKey(names[records.getUint32(p,true)] ?? ""));
    effects.push(records.getUint32(p+12,true));
    if (!p) continue;
    const flags = records.getUint32(p+4,true);
    if (!(flags & 0x100)) continue;
    const start = records.getUint32(p+8,true);
    const end = p+16<table.length ? records.getUint32(p+24,true) : maps?.length;
    if (!maps || end===undefined || start>=end || end>maps.length) throw Error("Invalid ADT mask range");
    const payload = maps.subarray(start,end);
    const channel=p/16-1, mask=masks[channel>>2];
    if(flags&0x200)decodeAlpha(payload,mask,channel&3,4);
    else{
      if(payload.length!==4096)throw Error("Invalid ADT mask length");
      for(let i=0;i<4096;i++)mask[i*4+(channel&3)]=payload[i];
    }
  }
  if (keys.length>2) checkCoverage(masks);
  const bgra = parts.get("MCCV");
  if (bgra && bgra.length !== 145*4) throw Error("Invalid ADT tint");
  const tint = new Float32Array(145*3).fill(1);
  if (bgra) for (let i=0;i<145;i++) for (let c=0;c<3;c++)
    tint[i*3+c] = bgra[i*4+2-c]*2/255;
  const normal=parts.get("MCNR"), shadow=parts.get("MCSH");
  if (normal && normal.length<435) throw Error("Truncated terrain normals");
  if (shadow?.length && shadow.length!==512) throw Error("Invalid ADT shadow mask");
  return {keys, effects, masks, tint, normal, shadow};
}

export function terrainLayers(bytes: Uint8Array) {
  const names = [...chunks(bytes)].find(s=>s.tag==="MTEX");
  if (!names) throw Error("Missing ADT texture names");
  const paths = new TextDecoder().decode(names.body).split("\0");
  return terrainChunks(bytes).flatMap(cell=>{
    if (!cell.indices.length) return [];
    const surface = layers(cell.data,paths);
    return surface ? [{cell,...surface}] : [];
  });
}

// Batch equal material stacks per tile. The array slice is a cell's complete
// alpha map, so tile batching never bleeds weights across a cell boundary.
export function landscape(bytes: Uint8Array, origin: readonly number[], load: Textures,
                          visit?:(layer:ReturnType<typeof terrainLayers>[number])=>void,mist=terrainMist()) {
  const tile = new T.Group();
  const batches = new Map<string,ReturnType<typeof terrainLayers>>();
  for (const layer of terrainLayers(bytes)) {
    visit?.(layer);
    const id=layer.keys.join(",");
    const batch=batches.get(id);
    if (batch) batch.push(layer);
    else batches.set(id,[layer]);
  }
  for (const cells of batches.values()) {
    const {keys,masks}=cells[0], n=cells.length;
    const geometry=new T.BufferGeometry();
    const positions=new Float32Array(n*145*3), colors=new Float32Array(n*145*3);
    const normals=new Int8Array(n*145*3);
    const shade=cells.some(c=>c.shadow?.length) ? new Uint8Array(4096*n) : undefined;
    const uvw=new Float32Array(n*145*3);
    const indices=new Uint16Array(cells.reduce((s,l)=>s+l.cell.indices.length,0));
    const weights=masks.map(()=>new Uint8Array(4096*4*n));
    let out=0;
    for (let i=0;i<n;i++) {
      const {cell,tint,masks,normal,shadow}=cells[i], start=145*i;
      colors.set(tint,start*3);
      if (normal) normals.set(normal.subarray(0,435),start*3);
      else for(let j=0;j<145;j++) normals[(start+j)*3+2]=127;
      if (shade && shadow?.length) for(let j=0;j<4096;j++)
        shade[i*4096+j]=(shadow[j>>3]&(1<<(j&7))) ? 255 : 0;
      for (let j=0;j<145;j++) {
        const p=(j+start)*3;
        for (let k=0;k<3;k++) positions[p+k]=cell.vertices[j][k]-origin[k];
        uvw[p]=cell.uv[2*j];
        uvw[p+1]=cell.uv[2*j+1];
        uvw[p+2]=i;
      }
      for (const index of cell.indices) indices[out++]=index+start;
      for (let k=0;k<weights.length;k++) weights[k].set(masks[k],i*4096*4);
    }
    geometry.setAttribute("position",new T.BufferAttribute(positions,3));
    geometry.setAttribute("normal",new T.BufferAttribute(normals,3,true));
    geometry.setAttribute("uvw",new T.BufferAttribute(uvw,3));
    geometry.setAttribute("tint",new T.BufferAttribute(colors,3));
    geometry.setIndex(new T.BufferAttribute(indices,1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const baked=shade && new T.DataArrayTexture(shade,64,64,n);
    if (baked) {
      baked.format=T.RedFormat;
      baked.magFilter=baked.minFilter=T.LinearFilter;
      baked.needsUpdate=true;
    }
    const material=new WorldMaterial({
      defines:{BAKED_MASK:!!baked,TERRAIN_DETAIL:1},
      uniforms:{
        ...lighting, shade:{value:baked ?? null},mistInfo:mist.mistInfo,mistPlayers:mist.mistPlayers,
        layers:{value:keys.map(key=>load(key,3))},
        weights:{value:weights.map(data=>{
          const map=new T.DataArrayTexture(data,64,64,n);
          map.magFilter=map.minFilter=T.LinearFilter;
          map.needsUpdate=true;
          return map;
        })},
      },
      vertexShader:`
        ${vertexLight}
        uniform vec4 mistInfo;
        uniform vec4 mistPlayers[${maxViewers}];
        varying vec3 veil;
        attribute vec3 tint;
        attribute vec3 uvw;
        varying vec3 colorScale;
        varying vec3 coord;
        void main(){
          colorScale = fullbright ? tint : tint*directLight(normal);
          coord = uvw;
          float d2=1600.;
          for(int j=0;j<int(mistInfo.x);++j){
            vec3 delta=position-mistPlayers[j].xyz;
            d2=min(d2,dot(delta,delta));
          }
          veil=vec3(position.xy,sqrt(d2));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader:`
        #ifdef BAKED_MASK
          uniform bool fullbright;
          uniform highp sampler2DArray shade;
        #endif
        varying vec3 colorScale;
        varying vec3 coord;
        uniform vec4 mistInfo;
        varying vec3 veil;
        uniform sampler2D layers[${keys.length}];
        ${weights.length ? "uniform highp sampler2DArray weights["+weights.length+"];" : ""}
        void main(){
          ${weights.map((_,i)=>"vec4 a"+i+" = texture(weights["+i+"],coord);").join("\n")}
          vec2 uv0 = coord.xy*8.;
          // Forever stores absolute layer weights. The base owns the remainder.
          vec3 base = texture2D(layers[0],uv0).rgb;
          vec3 rgb = base;
          ${keys.slice(1).map((_,i)=>"rgb+=(texture2D(layers["+(i+1)+"],uv0).rgb-base)*a"+
            (i>>2)+"."+"rgba"[i&3]+";").join("\n")}
          #ifdef BAKED_MASK
            if(!fullbright) rgb*=1.-0.3*texture(shade,coord).r;
          #endif
          #ifdef TERRAIN_DETAIL
            vec3 grain=texture2D(layers[0],uv0*3.93).rgb;
            vec3 local=texture2D(layers[0],uv0*3.93,2.4).rgb;
            rgb*=1.+clamp(dot(grain-local,vec3(.3,.55,.15)),-.18,.18)*.75*volume[${tuningBase-1}].w*volume[0].w;
          #endif
          ${terrainDaylight(false)}
          if(mistInfo.x>=0.){
            vec2 p=veil.xy;
            float t=mistInfo.y;
            float wisps=sin(dot(p,vec2(.21,.17))+t*.38+sin(p.y*.38-t*.26))
                       *cos(dot(p,vec2(-.15,.22))-t*.21)+.35*sin(p.x*.62+p.y*.46+t*.52);
            float edge=smoothstep(mistInfo.z-3.,mistInfo.z+4.,veil.z+wisps*.95);
            float light=dot(rgb,vec3(.3,.55,.15));
            vec3 haze=vec3(.16,.23,.27)+vec3(light*.42+wisps*.043);
            rgb=mix(rgb,haze,edge*.76);
          }
          gl_FragColor = vec4(rgb,1.);
        }`,
    });
    tile.add(new T.Mesh(geometry,material));
  }
  return tile;
}
