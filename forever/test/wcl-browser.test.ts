import { test } from "node:test";
import assert from "node:assert/strict";
import { BrowserLogs, browserQuery } from "../src/wcl/wcl-browser.ts";
const code = "bZX7VqdwpcmyrGzN";

const fight = (
  id: number,
  name: string,
  startTime: number,
  endTime: number,
  player: number,
) => ({
  id,
  name,
  encounterID: id,
  startTime,
  endTime,
  friendlyPlayers: [player],
  gameZone: { id: 409, name },
});
test("browser API authenticates only to the selected supported ruleset", async () => {
  let disconnected = false;
  const query = browserQuery(
    {
      accessToken: async () => "test-access",
      disconnect: () => {
        disconnected = true;
      },
    },
    async (url, options) => {
      assert.equal(url, "https://forever.warcraftlogs.com/api/v2/user");
      assert.equal(
        new Headers(options?.headers).get("authorization"),
        "Bearer test-access",
      );
      assert.equal(options?.redirect, "error");
      assert.equal(options?.credentials, "omit");
      return Response.json({ data: { reportData: { report: { code } } } });
    },
  );
  assert.equal((await query("query{}", {}, "forever")).code, code);
  await assert.rejects(query("query{}", {}, "evil.example"), /Forever/);
  assert.equal(disconnected, false);
  const denied = browserQuery(
    {
      accessToken: async () => "test",
      disconnect: () => {
        disconnected = true;
      },
    },
    async () => new Response(null, { status: 401 }),
  );
  await assert.rejects(denied("query{}", {}, "forever"), /401/);
  assert.equal(disconnected, true);
});

test("Forever report headers request the Forever host and retain the selected raid", async () => {
  const calls: string[] = [];
  const actors = [{ id: 1, name: "First Last", type: "Player", subType: "Mage" }];
  const query = browserQuery(
    { accessToken: async () => "test", disconnect() {} },
    async (url, init) => {
      calls.push(String(url));
      const { query } = JSON.parse(String(init?.body));
      const report = query.includes("playerDetails")
        ? { masterData: { actors, abilities: [] }, playerDetails: {} }
        : { code, title: "Raid", masterData: { actors }, fights: [
            fight(1, "Hyjal Summit", 0, 100, 1),
            fight(2, "Onyxia's Lair", 110, 150, 1),
          ] };
      return Response.json({ data: { reportData: { report } } });
    },
  );
  const header = await new BrowserLogs(query).replayHeader(code, "run", "forever", 2981);
  assert.deepEqual(calls, Array(2).fill("https://forever.warcraftlogs.com/api/v2/user"));
  assert.equal(header.gameVersion, "forever");
  assert.equal(header.report.gameVersion, "forever");
  assert.equal(header.fight.gameZone.name, "Hyjal Summit");
  assert.deepEqual(header.actors, actors);
});
