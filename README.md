# Pull Fiction

Replay WoW Forever combat logs in 3D, inspect the events behind a pull, and draw plans for an encounter or an entire raid.

## Development

The application lives in [forever](forever/README.md). Node.js 24 and npm are enough for the browser checks. Run these commands from the repository root.

```sh
cd forever
npm ci
npm run check
npm test
npm run check:bundles
```

For playback, use a matching client pack and a local report. Follow [local setup](forever/README.md#local-development) for the replay server, [WCL setup](forever/README.md#raid-browser-and-warcraft-logs) for sign-in and [showcase setup](forever/SHOWCASES.md) for the local demo recordings. Keep the same host and port to access your browser's saved plans.

See [Forever production releases](forever/STATIC.md) for the Cloudflare build, live checks and domain cutover.

## Source map

- [Browser](forever/src/library.ts) and [WCL adapter](forever/src/wcl) handle discovery and report imports.
- [Editor](forever/src/view.ts) and [workers](forever/src/game-worker.ts) run the replay and its tools.
- [Replay service](forever/tools/replay.ts) prepares chapters and serves the editor over loopback.
- [Asset preparation](scripts/prepare-hosted-assets.py) reads the installed Forever client using Python 3.12+, CascLib and local definitions. Run with `--help` for inputs. The [pack reader](forever/tools/pack.ts) verifies the resulting chunks.
- [Encounter evidence](docs/FOREVER-ENCOUNTERS.md) and [Hyjal comparisons](docs/HYJAL-REPLAY-AUDIT.md) document observations and uncertainties.

Game files, generated assets, private reports and credentials stay outside source control. The code is dual licensed under [MIT](LICENSE-MIT) or [Apache 2.0](LICENSE-APACHE). Retained format definitions and upstream notices are in [third_party](third_party).
