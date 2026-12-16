type Point = [number, number, number];
export type Placement = {
  instance: number;
  root: string;
  origin: Point;
  rotation: Point; // MODF angles in degrees, in file order.
  scale: number;
  doodadSet?: number; // MODF-selected MODS range, in addition to the base set.
  matrix: readonly number[]; // Row-major 3×3, including uniform scale.
  bounds: [Point, Point];
};

const tileWidth = 1600 / 3;
const center = 32 * tileWidth;
const radians = Math.PI / 180;

// Raw group MOVT -> world axes. At zero MODF rotation, both horizontal axes
// point opposite world XY. Apply local roll, pitch, then the world yaw.
export function matrix([pitch, yaw, roll]: Point, scale: number) {
  const cx = Math.cos(roll * radians), sx = Math.sin(roll * radians);
  const cy = Math.cos(pitch * radians), sy = Math.sin(pitch * radians);
  const cz = -Math.cos(yaw * radians), sz = -Math.sin(yaw * radians);
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ].map(n => n * scale);
}

export function localToWorld({ origin, matrix: m }: Placement, point: ArrayLike<number>): Point {
  const x = point[0], y = point[1], z = point[2];
  return [
    origin[0] + m[0] * x + m[1] * y + m[2] * z,
    origin[1] + m[3] * x + m[4] * y + m[5] * z,
    origin[2] + m[6] * x + m[7] * y + m[8] * z,
  ];
}

function root(names: Uint8Array, start: number) {
  const end = names.indexOf(0, start);
  if (end < 0 || (start > 0 && names[start - 1] !== 0)) throw Error("Invalid MWMO name offset");
  const path = new TextDecoder().decode(names.subarray(start, end)).replaceAll("\\", "/").toLowerCase();
  if (!/^__classic\/[1-9]\d*\.wmo$/.test(path)) throw Error("Invalid pack WMO alias");
  return "world:" + path;
}

function vector(records: DataView, p: number): Point {
  const v: Point = [records.getFloat32(p, true), records.getFloat32(p + 4, true), records.getFloat32(p + 8, true)];
  if (!v.every(Number.isFinite)) throw Error("Non-finite MODF vector");
  return v;
}

/** Global maps have one MWMO path, no name index and a MODF already in world coordinates. */
export function globalPlacement(fields: Map<string, Uint8Array>): Placement | undefined {
  const head = fields.get("MPHD");
  if (!head || !(head[0]&1)) return;
  const names = fields.get("MWMO"), row = fields.get("MODF");
  if (!names?.length || row?.length !== 64) throw Error("Invalid WDT global placement");
  const data = new DataView(row.buffer,row.byteOffset,row.byteLength);
  const rotation = vector(data,20);
  return {
    instance:data.getUint32(4,true), root:root(names,0), doodadSet:data.getUint16(58,true),
    origin:vector(data,8), rotation, scale:1, matrix:matrix(rotation,1),
    bounds:[vector(data,32),vector(data,44)],
  };
}

/** Only the containing ADT is read. A shared WMO can occur in multiple tiles with the same instance. */
export function placements(read: (key: string) => Uint8Array, directory: string, x: number, y: number): Placement[] {
  const column = Math.floor(32 - y / tileWidth), row = Math.floor(32 - x / tileWidth);
  if (!/^[a-z0-9_]+$/i.test(directory) ||
      ![column, row].every(i => Number.isInteger(i) && i >= 0 && i < 64))
    throw Error("Invalid ADT directory or world coordinates");
  const dir = directory.toLowerCase();
  const bytes = read(`world:world/maps/${dir}/${dir}_${column}_${row}.adt`);
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = new Map<string, Uint8Array>();
  for (let p = 0; p < bytes.length;) {
    if (p + 8 > bytes.length) throw Error("Truncated ADT header");
    const tag = String.fromCharCode(bytes[p+3], bytes[p+2], bytes[p+1], bytes[p]);
    const end = p + 8 + data.getUint32(p + 4, true);
    if (end > bytes.length) throw Error("Truncated ADT chunk");
    if (tag === "MWMO" || tag === "MWID" || tag === "MODF") {
      if (chunks.has(tag)) throw Error("Duplicate ADT placement chunk");
      chunks.set(tag, bytes.subarray(p + 8, end));
    }
    p = end;
  }
  const names = chunks.get("MWMO"), table = chunks.get("MWID"), rows = chunks.get("MODF");
  if (!rows?.length) return [];
  if (!names || !table || table.length % 4 || rows.length % 64) throw Error("Invalid MODF tables");
  const ids = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const records = new DataView(rows.buffer, rows.byteOffset, rows.byteLength);
  const world = ([u, h, v]: Point): Point => [center - v, center - u, h];
  const result: Placement[] = [];
  for (let p = 0; p < rows.length; p += 64) {
    const index = records.getUint32(p, true);
    if (index >= table.length / 4) throw Error("Invalid MODF name index");
    const start = ids.getUint32(index * 4, true);
    const rotation = vector(records,p + 20);
    const scale = records.getUint16(p + 56, true) & 4 ? records.getUint16(p + 62, true) / 1024 : 1;
    if (scale === 0) throw Error("Invalid MODF scale");
    const a = world(vector(records,p + 32)), b = world(vector(records,p + 44));
    result.push({
      instance: records.getUint32(p + 4, true), root: root(names,start),
      doodadSet: records.getUint16(p + 58, true),
      origin: world(vector(records,p + 8)), rotation, scale, matrix: matrix(rotation, scale),
      bounds: [[b[0], b[1], a[2]], [a[0], a[1], b[2]]],
    });
  }
  return result;
}
