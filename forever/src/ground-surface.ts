import * as T from "three";

type Height = (x:number,y:number) => number | undefined;
const size = 17, middle = (size-1)/2;

// A two-triangle projection only samples the four corner heights. Refine
// the rigid, flat mask face in place on the spawned geometry. Leave the
// source buffers, other groups and the animated mist above the face alone.
function refineMask(g:T.BufferGeometry,materials:readonly T.ShaderMaterial[]) {
  for (const group of g.groups) {
    const index=g.index;
    if (!index) return;
    if (group.count!==6 || !materials[group.materialIndex??0]?.uniforms.firstUV) continue;
    const [a,b,c,d,e,f]=index.array.slice(group.start,group.start+6);
    const p=g.getAttribute("position"), bone=g.getAttribute("skinIndex"),weight=g.getAttribute("skinWeight");
    if (!bone || !weight || c!==d || f!==a || ![a,b,c,e].every(i=>Math.abs(p.getZ(i))<.001 &&
        bone.getX(i)===bone.getX(a) && weight.getX(i)===1)) continue;
    const start=p.count;
    for (const [name,attr] of Object.entries(g.attributes)) {
      const n=attr.itemSize, src=attr.array;
      const out=new (src.constructor as T.TypedArrayConstructor)(src.length+size*size*n);
      out.set(src);
      for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
        const u=i/(size-1),v=j/(size-1);
        for (let k=0;k<n;k++) out[(start+j*size+i)*n+k]=
          (1-v)*((1-u)*src[a*n+k]+u*src[b*n+k])+v*((1-u)*src[e*n+k]+u*src[c*n+k]);
      }
      g.setAttribute(name,new T.BufferAttribute(out,n,attr.normalized));
    }
    const indices=Array.from(index.array);
    group.start=indices.length;
    for (let j=0;j<size-1;j++) for (let i=0;i<size-1;i++) {
      const k=start+j*size+i;
      indices.push(k,k+1,k+size+1,k+size+1,k+size,k);
    }
    group.count=indices.length-group.start;
    g.setIndex(indices);
  }
}

/** One cache per chapter. The same planted effect can change animation
 * phase, move between pool slots or be revisited after a seek. */
export function groundSurfaces(origin:readonly number[], height:Height) {
  const samples = new Map<string,Uint16Array>();
  function grid(matrix:T.Matrix4, diameter:number) {
    const m=matrix.elements, key=diameter+":"+m.join(",");
    const cached=samples.get(key);
    if (cached) return cached;
    const values=new Uint16Array(size*size);
    const x=origin[0]+m[12], y=origin[1]+m[13];
    const center=height(x,y);
    // The verified patch is upright. Keep unsupported orientations and
    // holes at their authored elevation instead of extending a nearby floor.
    if (center!==undefined && m[10]>0 && !m[2] && !m[6] && !m[8] && !m[9]) {
      const step=diameter/(size-1);
      for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
        if (i===middle && j===middle) continue;
        const u=(i-middle)*step, v=(j-middle)*step;
        const z=height(x+m[0]*u+m[4]*v,y+m[1]*u+m[5]*v);
        if (z!==undefined) values[j*size+i]=T.DataUtils.toHalfFloat((z-center)/m[10]);
      }
    }
    samples.set(key,values);
    return values;
  }
  return function bind(geometry:T.BufferGeometry, materials:readonly T.ShaderMaterial[]) {
    refineMask(geometry,materials);
    const position=geometry.getAttribute("position");
    let radius=0;
    for (let i=0;i<position.count;i++)
      radius=Math.max(radius,Math.abs(position.getX(i)),Math.abs(position.getY(i)));
    if (!(radius>0)) return;
    const diameter=2*radius;
    const pixels=new Uint16Array(size*size);
    const texture=new T.DataTexture(pixels,size,size,T.RedFormat,T.HalfFloatType);
    texture.minFilter=texture.magFilter=T.LinearFilter;
    for (const material of materials) {
      material.defines.GROUND_CONFORM=true;
      material.uniforms.groundOffsets={value:texture};
      material.uniforms.groundDiameter={value:diameter};
      material.polygonOffset=true;
      material.polygonOffsetUnits=-4;
      if (material.uniforms.firstUV) material.polygonOffsetFactor=-1;
    }
    const last=new T.Matrix4();
    let ready=false;
    return (matrix:T.Matrix4) => {
      if (ready && last.equals(matrix)) return;
      pixels.set(grid(matrix,diameter));
      texture.needsUpdate=true;
      last.copy(matrix);
      ready=true;
    };
  };
}
