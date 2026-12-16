import { test } from "node:test";
import assert from "node:assert/strict";
import { wclAppearance } from "../src/wcl/wcl-appearance.ts";
import { browserQuery, BrowserLogs } from "../src/wcl/wcl-browser.ts";

const actor = {
  id: 2,
  name: "Alba Dawn",
  type: "Player",
  subType: "Mage",
  server: "North Star",
  gameID: 102,
};
const detail = {
  id: 2,
  name: "Alba Dawn",
  type: "Mage",
  server: "North Star",
  region: "EU",
  guid: 102,
};
const details = {
  data: { playerDetails: { tanks: [detail], healers: [], dps: [detail] } },
};
const profile = {
  name: "Alba Dawn",
  id: 5627,
  classID: 4,
  server: { name: "North Star", slug: "north-star", region: { slug: "eu" } },
  gameData: {
    id: 102,
    race: { id: 96 },
    gender: { type: "FEMALE" },
    character_class: { id: 8 },
    gear: ["unused"],
  },
};
const classes = [{ id: 4, name: "Mage" }];
const expected = { ...actor, profile: { source: "wcl", raceID: 96, sex: 1 } };

test("matched Forever profiles retain only explicit identity fields", () => {
  const pet = { ...actor, id: 3, type: "Pet" };
  const apply = wclAppearance([actor, pet], details)!;
  assert.deepEqual(apply([profile], classes), [expected, pet]);
  for (const [data, fields] of [
    [{ raceID: 2 }, { raceID: 2 }],
    [{ sex: 0 }, { sex: 0 }],
    [{ guild: { name: "  Blue Team  " } }, { guild: "Blue Team" }],
    [{ guildName: "Nightwatch" }, { guild: "Nightwatch" }],
    [{ gender: "Male" }, { sex: 0 }],
    [
      { race: 8, gender: 1 },
      { raceID: 8, sex: 1 },
    ],
    [{ raceID: 2, race: 4, gender: 0 }, { sex: 0 }],
  ])
    assert.deepEqual(apply([{ ...profile, gameData: data }], classes), [
      { ...actor, profile: { source: "wcl", ...fields } },
      pet,
    ]);
  for (const gameData of [
    null,
    [],
    {},
    { sex: "0" },
    { raceID: -1 },
    { raceId: "4" },
    { race: 999999 },
    { gender: "Avatar" },
    { guild: { id: 45 } },
    { guildName: "<bad>" },
    { sex: 0, gender: 1 },
    { race: { name: "Human" } },
    { gender: 2 },
  ]) {
    assert.deepEqual(apply([{ ...profile, gameData }], classes), [actor, pet]);
  }
});

test("rejects ambiguous or mismatched identities in all three report sources", () => {
  const apply = wclAppearance([actor], details)!;
  const server = profile.server;
  for (const candidates of [
    null,
    [],
    [profile, profile],
    [{ ...profile, name: "Alba" }],
    [{ ...profile, server: { ...server, region: { slug: "us" } } }],
    [{ ...profile, server: { ...server, name: "Other", slug: "other" } }],
    [{ ...profile, gameData: { ...profile.gameData, id: 3 } }],
    [
      {
        ...profile,
        gameData: { ...profile.gameData, character_class: { id: 3 } },
      },
    ],
    [{ ...profile, classID: 2 }],
  ])
    assert.deepEqual(apply(candidates, classes), [actor]);
  assert.deepEqual(apply([profile], [{ id: 4, name: "Hunter" }]), [actor]);
  assert.equal(
    wclAppearance([actor, { ...actor, id: 87 }], details),
    undefined,
  );
  assert.equal(
    wclAppearance([actor], {
      data: { playerDetails: { dps: [detail, detail] } },
    }),
    undefined,
  );
  for (const mismatch of [
    { guid: 7 },
    { type: "Druid" },
    { name: "A Dawn" },
    { region: "" },
    { server: "West" },
  ])
    assert.equal(
      wclAppearance([actor], {
        data: { playerDetails: { dps: [{ ...detail, ...mismatch }] } },
      }),
      undefined,
    );
});

const code = "AbCdEfGhIjKlMnOp";
function importer(
  profiles: () => Response,
  version = "forever",
  playerDetails: unknown = details,
) {
  let lookups = 0;
  const logs = new BrowserLogs(
    browserQuery(
      {
        accessToken: async () => "fixture",
        disconnect: () => assert.fail("disconnected"),
      },
      async (url, options) => {
        const { query, variables } = JSON.parse(String(options?.body));
        if (query.includes("rankedCharacters")) {
          lookups++;
          assert.equal(url, "https://forever.warcraftlogs.com/api/v2/user");
          assert.deepEqual(variables, { code });
          assert.match(query, /gameData\(forceUpdate:false\)/);
          assert.match(query, /classes\{id name\}/);
          return profiles();
        }
        const zone =
          version === "forever"
            ? { id: 2981, name: "Hyjal Summit" }
            : { id: 409, name: "Molten Core" };
        const report = query.includes("events(")
          ? { events: { data: [], nextPageTimestamp: null } }
          : query.includes("playerDetails(")
            ? { masterData: { actors: [actor] }, playerDetails }
            : {
                code,
                title: "Raid",
                fights: [
                  {
                    id: 1,
                    name: "Boss",
                    kill: true,
                    encounterID: 1,
                    startTime: 0,
                    endTime: 10,
                    gameZone: zone,
                  },
                ],
                masterData: { actors: [actor] },
              };
        return Response.json({ data: { reportData: { report } } });
      },
    ),
  );
  return { logs, lookups: () => lookups };
}
test("headers and complete replays optionally fetch cached Forever profile data using one request", async () => {
  for (const method of ["replayHeader", "replay"] as const) {
    const { logs, lookups } = importer(() =>
      Response.json({
        data: {
          profiles: { report: { rankedCharacters: [profile] } },
          gameData: { classes },
        },
      }),
    );
    const raw = await logs[method](code, 1, "forever");
    assert.equal(lookups(), 1);
    assert.deepEqual(raw.actors, [expected]);
    assert.deepEqual(raw.playerDetails, details);
  }
});
test("unsupported profile API, missing identities leave the replay available", async () => {
  for (const [version, players, expected] of [
    ["forever", details, 1],
    ["forever", {}, 0],
    [
      "forever",
      { data: { playerDetails: { dps: [{ ...detail, sex: 0, raceID: 1 }] } } },
      0,
    ],
  ] as const) {
    const { logs, lookups } = importer(
      () => Response.json({ errors: [{ message: "Unavailable" }] }),
      version,
      players,
    );
    assert.deepEqual((await logs.replay(code, 1, version)).actors, [actor]);
    assert.equal(lookups(), expected);
  }
});
test("a user cancellation during the optional request still aborts the import", async () => {
  const controller = new AbortController();
  const { logs } = importer(() => {
    controller.abort();
    return Response.json({ errors: [{ message: "Cancelled" }] });
  });
  await assert.rejects(
    logs.replayHeader(code, 1, "forever", undefined, {
      signal: controller.signal,
    }),
    /abort/i,
  );
});
