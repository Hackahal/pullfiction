import { chunks, type TerrainChunk, type Tile, type WorldDoodad } from "./stage.ts";

type Slot = {file:number; weight:number; scale:[number,number]; yaw:[number,number]};
export type GroundEffects = Record<number,{density:number;slots:(Slot|null)[]}>;
export const basePatches=16;

// Same noise table and two-pass scatter as benilla-formats/ground_effects.rs.
// Keep one stream per world chunk so placement is independent of camera and seek.
const noise=new DataView(Uint8Array.from([
    0x8e, 0x14, 0x27, 0x99, 0xfd, 0xaa, 0xc7, 0x08, 0xd5, 0xe6, 0x3e, 0x1f, 0xf6, 0xbb, 0x55, 0xda,
    0x75, 0xa0, 0x4a, 0x6a, 0xe8, 0xbd, 0x97, 0xff, 0xde, 0x9b, 0xbc, 0x9f, 0x81, 0x8a, 0xa1, 0x46,
    0x6e, 0x0b, 0xe3, 0x63, 0x76, 0x7a, 0x6c, 0x5d, 0x88, 0xd3, 0x69, 0xca, 0xc3, 0x47, 0xb9, 0x25,
    0x83, 0xab, 0xa2, 0x3f, 0xa6, 0x41, 0x7c, 0xba, 0xe5, 0xac, 0x95, 0x01, 0x7e, 0xcf, 0x09, 0xc1,
    0xd9, 0x62, 0x70, 0x71, 0x8d, 0xdb, 0x05, 0x02, 0x24, 0x87, 0xef, 0x54, 0xc6, 0xd4, 0x37, 0x30,
    0xd0, 0x1b, 0xcb, 0x7b, 0xb8, 0xe4, 0xd8, 0xec, 0x49, 0xce, 0xad, 0xdc, 0x13, 0xa9, 0x94, 0xc4,
    0x8f, 0x39, 0xae, 0x0d, 0x18, 0x52, 0xdd, 0x0e, 0x78, 0xfa, 0xf5, 0x85, 0x58, 0xd2, 0xaf, 0x6d,
    0xa4, 0xb2, 0x53, 0x3b, 0x51, 0xa5, 0x50, 0xbe, 0xfc, 0x2d, 0xf4, 0x11, 0x48, 0x98, 0x16, 0xf1,
    0x86, 0xdf, 0x3d, 0x66, 0x5e, 0x44, 0x2e, 0x2f, 0x36, 0x07, 0x6b, 0x17, 0x8b, 0x29, 0x4c, 0xb6,
    0xe2, 0x89, 0x5f, 0xe7, 0xcd, 0xa7, 0x21, 0xe1, 0x4d, 0xc9, 0x65, 0xed, 0xfe, 0xee, 0x9c, 0x23,
    0x33, 0x7d, 0xb7, 0x04, 0x9e, 0x9a, 0x2a, 0x40, 0xb3, 0x10, 0x5b, 0xf3, 0x82, 0x77, 0x1c, 0x92,
    0x20, 0x4e, 0x1e, 0x57, 0x22, 0x72, 0x06, 0x8c, 0x67, 0x2c, 0x73, 0xfb, 0x59, 0xc2, 0x0a, 0xbf,
    0x79, 0x5c, 0xf9, 0x0c, 0x28, 0x1a, 0x12, 0x68, 0x74, 0x34, 0x19, 0x42, 0xb1, 0xc0, 0x84, 0xf8,
    0x38, 0xf0, 0x15, 0x9d, 0x60, 0xf2, 0x3a, 0x6f, 0xb4, 0x90, 0xeb, 0x91, 0x1d, 0x7f, 0x35, 0x61,
    0x5a, 0x32, 0x03, 0x56, 0xa3, 0xc5, 0x2b, 0x93, 0x80, 0x0f, 0x4b, 0x43, 0xf7, 0xa8, 0xe0, 0x3c,
    0x96, 0xd1, 0x64, 0x26, 0xd7, 0x45, 0xcc, 0x4f, 0xc8, 0xb0, 0xe9, 0xb5, 0x00, 0xd6, 0x31, 0xea,
]).buffer);
function lane(byte:number, sub:number, wrap:number) {
  const offset=(byte&255)-sub;
  return offset<0 ? offset+wrap : offset;
}
function rotate(n:number,k:number) { return n<<k | n>>>(32-k); }
function randomizer(source:number) {
  let seed=((source%47)<<26)|((source%53)<<18)|((source%59)<<10)|((source%61)<<2);
  return ()=>{
    const a=lane(seed,28,244), b=lane(seed>>>8,24,236);
    const c=lane(seed>>>16,12,212), d=lane(seed>>>24,4,188);
    seed=a|(b<<8)|(c<<16)|(d<<24);
    const delta=noise.getUint32(a,true)^rotate(noise.getUint32(d,true),1)
      ^rotate(noise.getUint32(c,true),2)^rotate(noise.getUint32(b,true),3);
    return source=(source+delta)>>>0;
  };
}

// A cell has four actual triangles. Bilinear interpolation misses the raised
// or sunken centre vertex and would leave the plants floating or buried.
export function fanPoint(v:TerrainChunk["vertices"], i:number, x:number, y:number):WorldDoodad["origin"] {
  const [u,w,a,b] = x+y<=1
    ? y<=x ? [1-x-y,x-y,i,i+1] : [y-x,1-x-y,i+17,i]
    : y>=x ? [x+y-1,y-x,i+18,i+17] : [x-y,x+y-1,i+1,i+18];
  const coord=(axis:number)=>(1-u-w)*v[i+9][axis]+u*v[a][axis]+w*v[b][axis];
  return [coord(0),coord(1),coord(2)];
}

// MPTX stores two additional bits in the same 8×8 order as the header.
export function predominantLayer(data:Uint8Array, high:Uint8Array|undefined, k:number) {
  const byte=k>>2, shift=(k&3)*2;
  const low=(data[64+byte]>>shift)&3;
  return high ? low | (((high[byte]>>shift)&3)<<2) : low;
}

export function scatter(tile:Pick<Tile,"column"|"row">, cell:TerrainChunk, ids:number[], catalog:GroundEffects, dense=false) {
  const out:WorldDoodad[]=[];
  if (!ids.some(id=>catalog[id]?.slots.some(Boolean))) return out;
  // For 5+ layers the MCNK header alone aliases layers 4–7 to 0–3.
  let high:Uint8Array|undefined;
  if (ids.length>4) for (const {tag,body} of chunks(cell.data,128)) {
    if (tag!=="MPTX") continue;
    if (body.length!==16 || high) throw Error("Invalid MPTX mask");
    high=body;
  }
  const instance=((tile.row*16+cell.row)<<16)|(tile.column*16+cell.column);
  const next=randomizer(instance);
  const unit=()=>{
    const n=next(), f=1-(n&0x7fffff)/8388608;
    return (1+(n>>>31 ? f : -f))/2;
  };
  const sample=([lo,hi]:[number,number])=>lo+(hi-lo)*unit();
  const picks=Array.from({length:basePatches},()=> (next()&7) | ((next()&7)<<3));
  if(dense){
    // Keep the original stream intact. Sample half a chunk of additional
    // patches without replacement, before applying the same terrain masks.
    const extra=randomizer((instance^0x6a09e667)>>>0);
    const unused=Array.from({length:64},(_,k)=>k).filter(k=>!picks.includes(k));
    for(let i=0;i<32;i++){
      const j=extra()%unused.length;
      picks.push(unused[j]);
      unused[j]=unused[unused.length-1];
      unused.pop();
    }
  }
  for (const [index,k] of picks.entries()) {
    if (cell.data[80+(k>>3)] & (1<<(k&7))) continue;
    const i=17*(k>>3)+(k&7);
    if (!cell.indices.includes(i+9)) continue;
    const layer=predominantLayer(cell.data,high,k);
    const effect=catalog[ids[layer]];
    if (!effect || !effect.slots.some(Boolean)) continue;
    const {slots,density}=effect;
    const equal=slots.every(s=>s?.weight===slots[0]?.weight);
    const total=slots.reduce((n,s)=>n+(s?.weight??0),0);
    for(let n=0;n<(density||8);n++) {
      const x=unit(), y=unit();
      let slot=slots[(n+index)&3];
      // The Forever tables also contain non-uniform variant weights.
      if (!equal && total) {
        let roll=next()/4294967296*total;
        slot=slots.find(s=>(roll-=s?.weight??0)<0) ?? null;
      }
      if (!slot) continue;
      const scale=sample(slot.scale), yaw=sample(slot.yaw)*Math.PI/180;
      const a=scale*Math.cos(yaw), b=scale*Math.sin(yaw);
      out.push({fileDataID:slot.file, source:"clutter", patch:index, origin:fanPoint(cell.vertices,i,x,y),
        matrix:[a,-b,0,b,a,0,0,0,scale], instance, index:out.length, color:0xffffffff});
    }
  }
  return out;
}
