const onyxia = {"map": 249, "name": "Onyxia's Lair", "short": "Onyxia", "directory": "OnyxiaLairInstance", "aliases": ["Onyxia"], "spawn": [30.8916, -54.079, -5.02784]};
const forever = [
  {map:2981, name:'Hyjal Summit', short:'Hyjal', directory:'2981', aliases:[], rulesets:['forever'], players:20, zone:3002, spawn:null},
  {map:3052, name:'The Barrow Deeps', short:'Barrow', directory:'3052', aliases:['Barrow Deeps'], rulesets:['forever'], players:10, zone:3003, spawn:null},
  {...onyxia, rulesets:['forever'], players:40, zone:3001},
];
export function raidsForVersion(version) {
  return !version || version === 'forever' ? forever : [];
}
export function raidByMap(map,version) { return raidsForVersion(version).find(r => r.map === Number(map)); }
const normalize = name => String(name ?? '').toLowerCase().replaceAll('’', "'").trim();
export function raidForZone(zone,version) {
  // WCL gameZone ids are not guaranteed to be client Map.dbc ids; resolve the
  // canonical zone name first and accept map ids only when a name is absent.
  if (zone?.name) return raidsForVersion(version).find(r => [r.name,...r.aliases].some(n => normalize(n) === normalize(zone.name)));
  return raidByMap(zone?.id,version) ?? (version === 'forever'
    ? forever.find(r=>r.zone===Number(zone?.id)) : undefined);
}
// Warcraft Logs encounter IDs, distinct from client NPC and zone IDs.
const foreverEncounterMaps = new Map([
  ...[3337,3338,3339,3340,3341,3342,3343,3344,3345,3346,3347,3348,3349].map(id => [id, 2981]),
  ...[3483,3484,3485,3486,3487,3489,3490,3491].map(id => [id, 3052]),
  [251084, 249],
]);
function withZone(fight, raid, zoneSource) {
  return {
    ...fight, zoneSource, reportedZone: fight.gameZone ?? null,
    gameZone: { id: raid.map, name: raid.name },
  };
}
export function resolveFightZone(fight, version) {
  if (version !== 'forever' || fight.completeRaid) return fight;
  const map = foreverEncounterMaps.get(fight.encounterID);
  if (!map || raidForZone(fight.gameZone, version)?.map === map) return fight;
  return withZone(fight, raidByMap(map, version), 'encounter');
}
// Some Forever reports label entire stretches of a raid as world map 1
// (Ahn'Qiraj: The Fallen Kingdom), or omit the instance entirely. Keep the
// original zone and infer only within a continuous, unambiguous raid segment.
export function resolveReportZones(report) {
  if (report.gameVersion !== 'forever') return report;
  const fights = report.fights.map(f => resolveFightZone(f, report.gameVersion));
  const chapters = fights.filter(f => !f.completeRaid).sort((a,b) => a.startTime - b.startTime);
  const ambiguous = f => !f.encounterID && (!f.gameZone ||
    (!f.gameZone.id && !f.gameZone.name) ||
    (f.gameZone.id === 1 && normalize(f.gameZone.name) === "ahn'qiraj: the fallen kingdom"));
  const continuous = (a,b) => b.startTime - a.endTime <= 600000;
  const inferred = new Map();
  for (let i = 0; i < chapters.length;) {
    const first = i++;
    if (!ambiguous(chapters[first])) continue;
    while (i < chapters.length && ambiguous(chapters[i]) && continuous(chapters[i-1], chapters[i])) i++;
    const before = chapters[first-1], after = chapters[i];
    if (!before || !continuous(before, chapters[first])) continue;
    const raid = raidForZone(before.gameZone, 'forever');
    if (!raid) continue;
    const bracketed = after && continuous(chapters[i-1], after) &&
      raidForZone(after.gameZone, 'forever')?.map === raid.map;
    const group = chapters.slice(first,i);
    // Onyxia has a single boss. Some logs end in whelp cleanup immediately
    // before the next dungeon, with no second raid encounter to bracket it.
    const whelps = before.encounterID === 251084 &&
      group.every(f => /^(Onyxia|Onyxian Whelp)$/i.test(f.name));
    if (bracketed || whelps)
      for (const f of group) inferred.set(f, withZone(f, raid, 'inferred'));
  }
  return { ...report, fights: fights.map(f => inferred.get(f) ?? f) };
}
export function reportRaids(report) {
  const maps = new Set((report?.fights ?? []).filter(f => !f.completeRaid).map(f => raidForZone(f.gameZone,report?.gameVersion)?.map));
  return raidsForVersion(report?.gameVersion).filter(r => maps.has(r.map));
}
export function requireRaid(zone,version) {
  const raid = raidForZone(zone,version);
  if (!raid) throw new Error(`Unsupported raid: ${zone?.name ?? 'unknown zone'}. Choose a supported raid instance for this game version.`);
  return raid;
}
