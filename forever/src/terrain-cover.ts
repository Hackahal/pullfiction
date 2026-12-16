import type { Vector3 } from "three";
import type { TerrainChunk } from "./stage.ts";

const width=1600/48;
const pad=8;
const key=(x:number,y:number)=>x*4096+y;
const index=(x:number)=>Math.floor(x/width);
type Range={low:number; high:number};
type Patch={left:number;right:number;bottom:number;top:number;floor:number};

// A continuous height field separates its upper and lower half-spaces.
// Check the entire bundle of rays from a guarded eye to a guarded box.
// At the lowest elevation of a complete patch, all rays must still be
// inside its XY footprint. Each must then have crossed the opaque terrain.
// Empty tiles, holes, a camera inside the terrain or uncertain bounds
// leave the geometry in the draw list.
export function terrainCover(cells=new Map<number,Range>()) {
  const patches:Patch[]=[];
  let x=0,y=0,z=0;
  function add(cell:TerrainChunk) {
    if (cell.indices.length!==8*8*12) return;
    const [u,v]=cell.vertices[0], a=Math.round(u/width), b=Math.round(v/width);
    if (Math.abs(u-a*width)>.005 || Math.abs(v-b*width)>.005) return;
    let low=Infinity,high=-Infinity;
    for (const p of cell.vertices) {
      low=Math.min(low,p[2]);
      high=Math.max(high,p[2]);
    }
    cells.set(key(a-1,b-1),{low,high});
  }
  let valid=false;
  function update(eye:Vector3) {
    if (valid && x===eye.x && y===eye.y && z===eye.z) return;
    valid=true;
    patches.length=0;
    x=eye.x;y=eye.y;z=eye.z;
    let a=index(x-pad),b=index(x+pad),c=index(y-pad),d=index(y+pad);
    let min=Infinity;
    for (let i=a;i<=b;i++) for (let j=c;j<=d;j++) {
      const cell=cells.get(key(i,j));
      if (!cell || cell.high>=z-pad) return;
      min=Math.min(min,cell.low);
    }
    // Keep nested patches. A smaller high plateau can occlude more
    // than a broad region that extends down a cliff.
    const initial=min;
    // A cliff on one edge of the first ring must not lower the entire
    // horizon. Grow four overlapping solid rectangles from the eye. Each
    // is a separate proof of coverage, never bridge a hole between them.
    const bottom=c,top=d,left=a,right=b;
    patches.push({left:a*width+pad,right:(b+1)*width-pad,bottom:c*width+pad,top:(d+1)*width-pad,floor:min-2});
    function extend(axis:number,line:number,lo:number,hi:number) {
      let next=min;
      for (let k=lo;k<=hi;k++) {
        const cell=cells.get(axis ? key(k,line) : key(line,k));
        if (!cell || cell.low<initial-100) return false;
        next=Math.min(next,cell.low);
      }
      min=next;
      return true;
    }
    for (const dx of [-1,1]) for(const dy of [-1,1]){
      a=left;b=right;c=bottom;d=top;min=initial;
      for(let r=0;r<8;r++){
        const old=b-a+d-c;
        if(extend(0,dx<0?a-1:b+1,c,d)){
          if(dx<0)a--;else b++;
        }
        if(extend(1,dy<0?c-1:d+1,a,b)){
          if(dy<0)c--;else d++;
        }
        if(old===b-a+d-c)break;
        patches.push({left:a*width+pad,right:(b+1)*width-pad,bottom:c*width+pad,top:(d+1)*width-pad,floor:min-2});
      }
    }
    a=left;b=right;c=bottom;d=top;min=initial;
    for (let r=0;r<32;r++) {
      const size=b-a+d-c;
      if (extend(0,a-1,c,d)) a--;
      if (extend(0,b+1,c,d)) b++;
      if (extend(1,c-1,a,b)) c--;
      if (extend(1,d+1,a,b)) d++;
      if (size===b-a+d-c) break;
      if (r<3 || r%4===3) patches.push({
        left:a*width+pad,right:(b+1)*width-pad,bottom:c*width+pad,top:(d+1)*width-pad,floor:min-2,
      });
    }
  }
  function hidden(x0:number,y0:number,x1:number,y1:number,z1:number) {
    if (!patches.length || z1+pad>=patches[0].floor) return false;
    for (let i=patches.length-1;i>=0;i--) {
      const p=patches[i];
      if (z1+pad>=p.floor) continue;
      const f=(z+pad-p.floor)/(z-z1);
      if (x+(x0-x)*f>p.left && x+(x1-x)*f<p.right &&
          y+(y0-y)*f>p.bottom && y+(y1-y)*f<p.top) return true;
    }
    return false;
  }
  const rangeAt=(x:number,y:number)=>cells.get(key(index(x),index(y)));
  return {add,update,hidden,rangeAt,enabled:true,cells};
}
export type TerrainCover=ReturnType<typeof terrainCover>;
