/** A single packed WMO group, still in its native model coordinates. */
export type WorldGroup = {
  rootFlags: number;
  groupFlags: number;
  ambient: number; // MOHD packed BGRA
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array[];
  colors: Uint8Array[]; // Separate BGRA layers, including lighting and blend masks.
  points?: {x:number;y:number;z:number;rgb:number;start:number;end:number;power:number;cone?:[number,number,number,number,number]}[];
  localLight?: Uint8Array; // RGB, in vertex order, separate from both MOCV layers.
  indices: Uint16Array;
  cameraIndices: Uint16Array;
  faceFlags?: Uint8Array;
  batches: { start: number; count: number; material: number; flags: number }[];
  materials: { flags: number; shader: number; blend: number; textures: string[]; raw: Uint32Array }[];
};

function check(valid: boolean, what: string): asserts valid {
  if (!valid) throw Error(`Invalid WMO ${what}`);
}

function chunks(bytes: Uint8Array, start = 0) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const table = new Map<string, Uint8Array[]>();
  while (start < bytes.length) {
    check(bytes.length - start >= 8, "chunk header");
    const tag = String.fromCharCode(bytes[start+3], bytes[start+2], bytes[start+1], bytes[start]);
    const size = view.getUint32(start + 4, true);
    start += 8;
    check(size <= bytes.length - start, tag);
    const list = table.get(tag) ?? [];
    list.push(bytes.subarray(start, start + size));
    table.set(tag, list);
    start += size;
  }
  const all = (tag: string) => table.get(tag) ?? [];
  function one(tag: string, stride: number) {
    const list = all(tag);
    check(list.length === 1 && list[0].length % stride === 0, tag);
    return list[0];
  }
  return { all, one };
}

const view = (a: Uint8Array) => new DataView(a.buffer, a.byteOffset, a.byteLength);
function floats(bytes: Uint8Array) {
  const data = view(bytes);
  const values = new Float32Array(bytes.length / 4);
  for (let i = 0; i < values.length; i++) {
    values[i] = data.getFloat32(i * 4, true);
    check(Number.isFinite(values[i]), "vertex attribute");
  }
  return values;
}

// Forever WMO lights and geometry share model space. Evaluate the linked
// static points and spots once, before the instance transform. The diffuse
// response, cone convention and attenuation are estimates. The atmospheric pass shadows the strongest fixed lights.
function roomLights(defs:DataView, refs:DataView, p:Float32Array, n:Float32Array, points:NonNullable<WorldGroup["points"]>) {
  const result=new Uint8ClampedArray(p.length);
  for(let i=0;i<refs.byteLength;i+=2){
    const offset=refs.getUint16(i,true)*184;
    check(offset+184<=defs.byteLength,"light index");
    const type=defs.getUint32(offset,true);
    check(type===0||type===1,"unsupported linked light type");
    const f=(k:number)=>defs.getFloat32(offset+k,true);
    const x=f(20),y=f(24),z=f(28),start=f(44),end=f(48),power=f(52);
    check([x,y,z,start,end,power].every(Number.isFinite) && start>=0 && end>start && power>=0,"point light");
    const rgb=defs.getUint32(offset+16,true);
    let dx=0,dy=0,dz=0,inner=0,outer=0;
    if(type===1){
      // Local +Z, rotated X then Y then Z. Angles in radians.
      const rx=f(32),ry=f(36),rz=f(40);
      check([rx,ry,rz].every(Number.isFinite)&&f(128)>=0&&f(128)<f(132)&&f(132)<=Math.PI,"spot cone");
      const u=Math.sin(ry)*Math.cos(rx),v=-Math.sin(rx);
      dx=u*Math.cos(rz)-v*Math.sin(rz);
      dy=u*Math.sin(rz)+v*Math.cos(rz);
      dz=Math.cos(ry)*Math.cos(rx);
      inner=Math.cos(f(128));outer=Math.cos(f(132));
    }
    if(power>0)points.push({x,y,z,rgb,start,end,power,cone:type===1?[dx,dy,dz,inner,outer]:undefined});
    for(let j=0;j<p.length;j+=3){
      const a=x-p[j],b=y-p[j+1],c=z-p[j+2],d2=a*a+b*b+c*c;
      if(d2>=end*end)continue;
      const d=Math.sqrt(d2);
      const cosine=d===0 ? 1 : Math.max(0,(a*n[j]+b*n[j+1]+c*n[j+2])/d);
      const cone=type===1&&d>0 ? Math.max(0,Math.min(1,(-(dx*a+dy*b+dz*c)/d-outer)/(inner-outer))) : 1;
      const weight=power*cosine*cone*Math.min(1,(end-d)/(end-start));
      result[j]+=weight*((rgb>>16)&255);
      result[j+1]+=weight*((rgb>>8)&255);
      result[j+2]+=weight*(rgb&255);
    }
  }
  return new Uint8Array(result.buffer);
}

export function readWorld(read: (key: string) => Uint8Array, root: string, group: number): WorldGroup {
  check(root.startsWith("world:") && root.endsWith(".wmo"), "root key");
  const file = chunks(read(root));
  const format = file.one("PFW1", 4);
  check(format.length === 4 && view(format).getUint32(0, true) === 1, "PFW1 version");
  const header = view(file.one("MOHD", 64));
  check(header.byteLength === 64, "MOHD");
  check(Number.isInteger(group) && group >= 0 && group < header.getUint32(4, true), "group index");
  const strings = file.one("MOTX", 1);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  function texture(offset: number) {
    const end = strings.indexOf(0, offset);
    check(end >= offset, "MOTX reference");
    return decoder.decode(strings.subarray(offset, end));
  }
  const table = view(file.one("MOMT", 64));
  check(table.byteLength / 64 === header.getUint32(0, true), "material count");
  const materials = Array.from({ length: table.byteLength / 64 }, (_, i) => {
    const raw = new Uint32Array(16);
    for (let j = 0; j < raw.length; j++) raw[j] = table.getUint32(i * 64 + j * 4, true);
    const textures = [raw[3], raw[6], raw[9]].map(texture);
    return { flags: raw[0], shader: raw[1], blend: raw[2], textures, raw };
  });

  const key = `${root.slice(0, -4)}_${String(group).padStart(3, "0")}.wmo`;
  const body = chunks(read(key)).one("MOGP", 1);
  check(body.length >= 68, "MOGP header");
  const geometry = chunks(body, 68);
  const positions = floats(geometry.one("MOVT", 12));
  const vertices = positions.length / 3;
  const normals = floats(geometry.one("MONR", 12));
  check(normals.length === positions.length, "normal count");
  const points:NonNullable<WorldGroup["points"]>=[];
  const localLight=geometry.all("MNLR")[0]?.length
    ? roomLights(view(file.one("MNLD",184)),view(geometry.one("MNLR",2)),positions,normals,points)
    : undefined;
  const uvs = geometry.all("MOTV").map(layer => {
    check(layer.length === 8 * vertices, "UV count");
    return floats(layer);
  });
  const colors = geometry.all("MOCV").map(layer => {
    check(layer.length === 4 * vertices, "color count");
    return new Uint8Array(layer);
  });
  const triangles = view(geometry.one("MOVI", 6));
  const indices = new Uint16Array(triangles.byteLength / 2);
  for (let i = 0; i < indices.length; i++) {
    indices[i] = triangles.getUint16(i * 2, true);
    check(indices[i] < vertices, "vertex index");
  }
  const faces=geometry.all("MOPY").length ? geometry.one("MOPY",2) : undefined;
  if (faces) check(faces.length*3===indices.length*2,"face count");
  // Benilla's camera query excludes NOCAMCOLLIDE, not the walking DETAIL flag.
  const cameraIndices = faces ? indices.filter((_,i)=>!(faces[2*Math.floor(i/3)]&2)) : indices;
  const faceFlags = faces?.filter((_,i)=>!(i&1));
  // Collision-only groups can have an index buffer but no draw batches.
  const draws = view(geometry.all("MOBA").length ? geometry.one("MOBA", 24) : new Uint8Array());
  const batches = Array.from({ length: draws.byteLength / 24 }, (_, i) => {
    const p = i * 24;
    const flags = draws.getUint8(p + 22);
    const material = flags & 2 ? draws.getUint16(p + 10, true) : draws.getUint8(p + 23);
    const start = draws.getUint32(p + 12, true);
    const count = draws.getUint16(p + 16, true);
    check(material < materials.length && start % 3 === 0 && start + count <= indices.length, "batch");
    return { start, count, material, flags };
  });
  return {
    rootFlags: header.getUint16(60, true), groupFlags: view(body).getUint32(8, true),
    ambient: header.getUint32(28, true), positions, normals, uvs, colors, localLight, points, indices, cameraIndices, faceFlags, batches, materials,
  };
}
