# Forever production release

Use Node 24 from the `forever` folder. Install the application and pinned Wrangler with `npm ci` and `npm ci --prefix ../tools/release`. Configure only the public PKCE client ID in `VITE_WCL_CLIENT_ID`. Never bundle client secrets, private logs, or a Wrangler configuration directory.

## Merges to main

[Deploy Forever](../.github/workflows/deploy-forever.yml) runs on pushes to `main` in Hackahal/pullfiction, including merge commits. The build job has read-only repository access. It runs checks and downloads just the public build inputs pinned in `tools/hosted-release.ts`. The publish job downloads only this run's static site, uses the locked Wrangler release, checks that the commit is still current, then deploys to the existing Worker. GitHub Actions never needs a local game installation or private WCL exports.

Configure the GitHub environment `production` for selected branches with one branch rule for `main` and no tags. Set the environment variable `CLOUDFLARE_ACCOUNT_ID` and the environment secret `CLOUDFLARE_API_TOKEN`. Use the external CI token scoped to the `pullfiction-forever` Worker. Keep the token out of repository secrets, workflow files and PR builds. Protect main and review changes to workflow files, Wrangler configuration, release tools and lockfiles. Anyone able to change the workflow on main can change how it uses the token.

To reproduce the hosted build in a clean checkout, run `npm ci --ignore-scripts` and `npm run build:production` from `forever`. The output is `dist/site`. The production hostnames and the separate game-data deployment are managed outside GitHub. After deployment, run `node tools/check-deployment.ts dist --apex` to check the published bytes and showcases.

## Static routing and rollback

No one-time setup is needed. Keep the existing Worker, custom domain, deployment token and session key. The main-only workflow ships the script and static site together and checks for a nonempty root `404.html` before publishing. The game asset host and apex redirect stay independent.

Keep the exact `run_worker_first` array **and** the [static 404 fallback](https://developers.cloudflare.com/workers/static-assets/routing/static-site-generation/). [An array alone](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/) still allows unmatched paths to invoke the script. Static serving now handles missing GET/HEAD requests with HTTP 404 and unsupported methods with 405. The session path invokes the Worker for all methods. Query strings on that path also reach it and fail its exact URL check with 404. Replay and callback queries on `/` still load the app.

Run `node tools/check-routing.mjs` with both dependency sets installed, or add `--hosted` after a production build to check the actual site. The local test on port 18232 substitutes a distinctive response for every script invocation. Run `node --test test/wcl-session.test.mjs` for the real handler with simulated WCL responses.

Before merging, note the current Worker version. After publication check a replay link, a missing JS file (404), GET on the session path (403), and session restore, sign-in, renewal and disconnect. Compare script invocations by path in Cloudflare with the previous day, without exporting cookies or callback URLs. If necessary restore the previous Worker version with its assets and revert the routing change through main before the next release. This restores the previous miss traffic. Leave the key in place.

## Warcraft Logs sessions

The app Worker handles same-origin POSTs to `/api/wcl/session`. It exchanges the public PKCE grant, restores or renews access, and clears the browser cookie on disconnect. The browser queries WCL directly with the access token in memory. The session is sealed in an authenticated, host-only Secure HttpOnly cookie for at most 30 days. A random version marker in local storage coordinates tabs and skips anonymous restores. It grants no access. Disconnect clears this browser's session. It does not revoke the authorization at WCL or invalidate copies of a stolen cookie.

Set `WCL_SESSION_KEY` once on the existing `pullfiction-forever` Worker using `wrangler secret put WCL_SESSION_KEY -c wrangler.jsonc` with 32 random bytes encoded in base64 on stdin. Keep it exclusively in Cloudflare. Deployments inherit it. Rotating it invalidates existing cookies. Keep the public client ID in `worker/wcl.mjs` aligned with the hosted release. Only the production hostname uses this endpoint. Local development and static previews keep the tab-only flow.

## Prepare a new game release locally

Prepare the Forever client and [showcases](SHOWCASES.md) locally first. Use an empty release directory outside the source tree on the same filesystem as its output. Supply the matching client build's generated tables. Everything passed as a lookup table is public in this build. The compiled showcase chapters include player names, combat events and positions. Only use recordings intended for publication.

```sh
npm run build:assets -- --out "$OUT" --pack "$PACK" --supplement "$SUPPLEMENT" \
  --references src/forever-npcs.json --observations "$OBSERVATIONS" \
  --transforms "$TRANSFORMS" --details "$DETAILS" --races "$RACES" \
  --bodies "$BODIES" --motion "$MOTION" --shapeshift "$SHAPESHIFT" --inspection "$INSPECTION"
npm run build:site -- --out "$OUT"
npm run check
npm test
npm run check:bundles
npm run check:static -- "$OUT"
```

For app-only updates, reuse the existing pack and start at `build:site`. For game data, compiled showcase or tour changes, build a fresh directory. The Chrome test uses the local Bandalar fixture and a clean browser profile. It checks all showcase datasets, a browser import, the landing page and the editor after a reload.

### Editor startup benchmark

Use the local static build with its matching game packs. Run each command on the same idle GPU for both builds, alternating their order. Supply a showcase encounter ID or a local Forever raid export. Keep exports outside the repository.

```sh
npm run check:static -- "$OUT" 18233 3337
npm run check:static -- "$OUT" 18233 /path/to/raid.json.gz
```

Each command opens an isolated 1600 × 900 Chrome window in headless mode. Raid reconstruction runs before timing with caching disabled, then the import service worker unregisters. The first navigation starts cold and the reload reuses the browser cache. Check the GPU name and compare asset requests and MB separately for each navigation. Append `--network` to simulate a shared 100 Mbit/s budget and 50 ms request latency for game packs during editor startup. By default the local server adds no delay.

Phase timestamps and `interactive` are milliseconds since navigation. The latter waits for the HUD, enabled playback, removal of the loading state and two animation frames. The test then zooms and starts playback, checking the render worker’s camera position and the HUD playhead. `camera` and `playback` are separate response times. `longTasks` sums observed main-thread tasks of at least 50 ms through these checks. Map preparation and model reads can overlap.

### Startup data and compatibility

The site can still read older releases. A new `build:assets` and matching release pin enable the smaller downloads and early terrain preparation. The exporter places terrain and its textures first, groups small equipment into 256 KiB packs and creates alternate large actor models with the same mesh and full-precision samples for movement, death and the player actions in the showcase library. The complete files remain available for imports, effects and chapters with additional animations. When adding an actor pose outside combat cues, include it in `actorPoses` so clients with older data fall back to complete models.

Static map, equipment, icon and actor chunks use Zstandard. The manifest, showcase JSON, tours and older releases use gzip. SHA-256 verification precedes decoding. Texture block lanes are grouped for compression and restored before upload. Identical map files share bytes. Sparse actor models recover their original offsets in the render and simulation workers.

The browser keeps a 128 MiB decoded cache with up to 64 MiB reserved for the last map. On devices reporting at least 8 GiB via deviceMemory the budget increases to 256 MiB with up to 224 MiB for that map. Browser eviction and service worker restarts can still require decoding those blocks again.

## Publish a new game release

Each game has its own hostname and storage origin. Workers Static Assets serves the website and game data without storage bindings or paid add-ons. Only the app deployment needs the session handler. The browser service worker downloads hashed game data on demand and verifies the compressed bytes. New imports are reconstructed on the device. Private replays are readable for two hours and expired entries are removed on later saves. The local replay budget is six runs and 384 MiB. Plans stay in the browser. Account sync and community storage require separate infrastructure.

```sh
CF=../tools/release/node_modules/wrangler/bin/wrangler.js
node "$CF" login --scopes account:read user:read workers_scripts:write workers_routes:write zone:read
node "$CF" deploy --dry-run -c "$OUT/data.json"
node "$CF" deploy -c "$OUT/data.json"
```

Keep the previous release's immutable files in the asset deployment while existing browsers and rollback versions need them. Update the reviewed release hash in `tools/hosted-release.ts` to the value printed by `build:site` once the assets are available on `forever-assets.pullfiction.com`. This is the only game data change needed for a compatible app build.

Only publish the apex redirect on initial cutover or a change of destination. Record the current version of each existing deployment before replacing it. The 302 keeps future changes of the default game possible. The registered WCL callback is `https://pullfiction.com/`. The redirect forwards its query to the Forever popup where the original state and PKCE verifier are required. If the default game changes, give each client its own registered callback before retargeting the apex.

```sh
node "$CF" deployments list -c "$OUT/apex.json"
node "$CF" deploy -c "$OUT/apex.json"
node tools/check-deployment.ts dist --apex
```

Verify a showcase and an authorized report in the browser. If the apex needs to be restored, use the saved version of `pullfiction` in Cloudflare's deployment history. The old asset hostname is independent of both releases.
