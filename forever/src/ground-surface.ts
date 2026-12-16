import * as T from "three";

type Height = (x:number,y:number) => number | undefined;
const size = 17, middle = (size-1)/2;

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
