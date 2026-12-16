import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveReportZones, resolveFightZone } from '../src/wcl/raids.mjs';
import { fullRunFight } from '../src/wcl/wcl-report.mjs';

const world = { id: 1, name: "Ahn'Qiraj: The Fallen Kingdom" };
const barrow = { id: 3052, name: 'The Barrow Deeps' };
const chapter = (id, encounterID, gameZone, name = '') => ({
  id, encounterID, gameZone, name, startTime: 30000 * id, endTime: 30000 * id + 10000,
});

test('Forever corrects the observed wrong world zone without discarding provenance', () => {
  const fights = [
    chapter(1, 0, barrow), chapter(2, 0, world), chapter(3, 0, world),
    chapter(4, 3491, world, 'Chillhowl'), chapter(5, 3491, world, 'Chillhowl'),
  ];
  const report = resolveReportZones({ gameVersion: 'forever', fights });
  assert.deepEqual(report.fights.map(f => f.zoneSource),
    [undefined, 'inferred', 'inferred', 'encounter', 'encounter']);
  assert.equal(report.fights[4].reportedZone, world);
  assert.equal(fights[4].gameZone, world);
  assert.equal(fullRunFight(report, 3052).chapters.length, 5);
  assert.deepEqual(resolveReportZones(report), report);
  for (const version of ['vanilla', 'sod']) {
    assert.equal(resolveReportZones({ gameVersion: version, fights }).fights, fights);
  }
});

test('Onyxia and whelps without zones end before the unrelated dungeon', () => {
  const report = resolveReportZones({ gameVersion: 'forever', fights: [
    chapter(1, 251084, null, 'Onyxia'), chapter(2, 0, null, 'Onyxia'),
    chapter(3, 0, null, 'Onyxian Whelp'), chapter(4, 0, null, 'Onyxian Whelp'),
    chapter(5, 10329, { id: 329, name: 'Stratholme' }),
  ] });
  assert.deepEqual(fullRunFight(report).chapters.map(f => f.id), [1,2,3,4]);
  assert.equal(report.fights[0].reportedZone, null);
  assert.equal(report.fights[3].zoneSource, 'inferred');
  assert.equal(report.fights[4].gameZone.id, 329);
});

test('Uncertain trash stays unassigned across raids, long gaps and unrecognized encounters', () => {
  for (const third of [chapter(3, 3337, world), chapter(50, 3491, world), chapter(3, 3488, null)]) {
    const report = resolveReportZones({ gameVersion: 'forever', fights: [
      chapter(1, 0, barrow), chapter(2, 0, world), third,
    ] });
    assert.equal(report.fights[1].gameZone, world);
  }
});

test('All 22 Forever boss IDs resolve independently of localized names', () => {
  for (const [map, ids] of [
    [2981, [3337,3338,3339,3340,3341,3342,3343,3344,3345,3346,3347,3348,3349]],
    [3052, [3483,3484,3485,3486,3487,3489,3490,3491]], [249, [251084]],
  ]) {
    for (const id of ids) {
      assert.equal(resolveFightZone(chapter(1, id, null), 'forever').gameZone.id, map);
    }
  }
});
