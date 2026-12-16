// World-space collision triangles from a single client floor group. Independent
// of the visual mesh, whose leaves, roots and effects may also cover the point.
export type Floor = {
  area: string;
  vertices: [number, number, number][];
  indices: number[];
};

export function ground({ vertices, indices }: Floor) {
  const cells = new Map<number, number[]>();
  const cell = (yard: number) => Math.floor(yard / 8);
  const key = (i: number, j: number) => i * 65536 + j;
  for (let k = 0; k < indices.length; k += 3) {
    const a = vertices[indices[k]], b = vertices[indices[k+1]], c = vertices[indices[k+2]];
    const x0 = cell(Math.min(a[0], b[0], c[0])), x1 = cell(Math.max(a[0], b[0], c[0]));
    const y0 = cell(Math.min(a[1], b[1], c[1])), y1 = cell(Math.max(a[1], b[1], c[1]));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 65536) throw Error("Oversized floor triangle");
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      const bin = key(i, j);
      if (!cells.has(bin)) cells.set(bin, []);
      cells.get(bin)!.push(k);
    }
  }
  return (x: number, y: number): number | undefined => {
    const candidates = cells.get(key(cell(x), cell(y)));
    if (!candidates) return;
    let height: number | undefined;
    for (const k of candidates) {
      const a = vertices[indices[k]], b = vertices[indices[k+1]], c = vertices[indices[k+2]];
      const bx = b[0]-a[0], by = b[1]-a[1], cx = c[0]-a[0], cy = c[1]-a[1];
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-8) continue;
      const u = ((x-a[0]) * cy - (y-a[1]) * cx) / det;
      const v = ((y-a[1]) * bx - (x-a[0]) * by) / det;
      if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
      const z = a[2] + u * (b[2]-a[2]) + v * (c[2]-a[2]);
      // Stacked walkable surfaces need more evidence than a single XY.
      if (height !== undefined && Math.abs(z-height) > 0.05) return;
      height = z;
    }
    return height;
  };
}
