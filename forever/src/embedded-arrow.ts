import type { Scene } from "./scene.ts";
import type { Visual } from "./spell-visuals.ts";

// In 71346 missile set 9810, 165592 already contains every triangle of
// 137240 with identical UVs, translated to its rear ribbon anchor. The
// InFlight bones leave both shafts fixed. Keep the plain model's trail
// but don't draw its shaft ahead of the complete projectile's glowing tip.
export function embeddedArrowMeshes(data: Pick<Scene,"version"|"visuals"|"effectMeshes"|"ribbonModels">) {
  const embedded = new Set<Visual>();
  if (data.version !== "1.60.1.71346" || !data.effectMeshes.includes(165592) ||
      !data.effectMeshes.includes(137240) || !data.ribbonModels.includes(137240)) return embedded;

  const complete = new Set<string>();
  const arrows: Visual[] = [];
  const flight = (v: Visual) => [v.spell,v.id,v.instance,v.missile!.id,v.missile!.instance,v.start,v.end].join(":");
  for (const v of data.visuals) {
    const m = v.missile;
    if (!m || m.id === undefined || !m.ranged || m.motion || m.index !== undefined || m.speed !== 40 ||
        v.attachment !== -1 || m.attachment !== 34 || v.animation !== 144 ||
        v.scale !== 1 || (v.alpha ?? 1) !== 1) continue;
    if (v.kit === 11618 && v.fileDataID === 165592) complete.add(flight(v));
    if (v.kit === 30183 && v.fileDataID === 137240) arrows.push(v);
  }
  for (const arrow of arrows) if (complete.has(flight(arrow))) embedded.add(arrow);
  return embedded;
}
