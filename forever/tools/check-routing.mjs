import {request} from "node:http";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {join, resolve} from "node:path";

process.env.WRANGLER_SEND_METRICS = "false";
const {unstable_dev} = createRequire(new URL("../../tools/release/package.json", import.meta.url))("wrangler");
const config = JSON.parse(readFileSync("wrangler.jsonc"));
const page = readFileSync("404.html", "utf8");
mkdirSync("dist", {recursive:true});
const dir = mkdtempSync(resolve("dist/routing-"));
let server;
try {
  // CI uses tiny fixtures. Pass --hosted to exercise the production build.
  if (process.argv.includes("--hosted")) {
    config.assets.directory = resolve(config.assets.directory);
  } else {
    config.assets.directory = join(dir, "site");
    mkdirSync(config.assets.directory);
    for (const [file, body] of Object.entries({
      "index.html":"home", "replay-cache.js":"// service worker", "404.html":page,
      "favicon.svg":readFileSync("favicon.svg"), "favicon.ico":readFileSync("favicon.ico"),
    })) writeFileSync(join(config.assets.directory, file), body);
  }

  // A real handler can also return 404. Mark every invocation unambiguously.
  const probe = join(dir, "worker/probe.mjs");
  mkdirSync(join(dir, "worker"));
  writeFileSync(probe, 'export default {fetch(){return new Response(null,{status:418})}}');
  const path = join(dir, "config.json");
  writeFileSync(path, JSON.stringify({...config, main:probe, secrets:undefined}));
  server = await unstable_dev(probe, {
    config:path, local:true, ip:"127.0.0.1", port:18232, inspect:false, persist:false,
    experimental:{disableExperimentalWarning:true, disableDevRegistry:true, watch:false},
  });
  // Raw HTTP lets us omit Fetch Metadata entirely for scanner requests.
  async function check(url, method, status, headers = {}) {
    const response = await new Promise((ok, fail) => {
      request("http://127.0.0.1:18232"+url, {method, headers}, ok).on("error", fail).end();
    });
    let body = "";
    response.setEncoding("utf8");
    for await (const chunk of response) body += chunk;
    assert.equal(response.statusCode, status, method+" "+url+" returned "+response.statusCode);
    if (method === "HEAD") assert.equal(body, "");
    else if (status === 404) assert.equal(body, page);
    else if (status === 200) assert.ok(body.length);
  }
  await check("/", "GET", 200);
  await check("/?run=example&fight=1", "GET", 200);
  await check("/favicon.svg", "GET", 200);
  await check("/favicon.ico", "GET", 200);
  await check("/replay-cache.js", "GET", 200);
  await check("/replay-cache.js", "HEAD", 200);
  for (const url of ["/missing.js", "/.env", "/wp-admin/install.php", "/api/other",
    "/api/wcl/session/", "/api/wcl/session-extra", "/api/wcl/Session"]) {
    await check(url, "GET", 404);
    await check(url, "HEAD", 404);
    await check(url, "POST", 405);
  }

  await check("/missing", "GET", 404, {"Sec-Fetch-Mode":"navigate"});
  await check("/missing", "GET", 404, {"Sec-Fetch-Mode":"cors"});
  await check("/api/unknown", "OPTIONS", 405);
  for (const method of ["GET","POST","OPTIONS"]) await check("/api/wcl/session", method, 418);
  await check("/api/wcl/session?invalid", "POST", 418);
  console.log("Static assets, misses and session dispatch passed");
} finally {
  await server?.stop();
  rmSync(dir, {recursive:true, force:true});
}
