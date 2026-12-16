# Serving showcases

The guide library and homepage use the server's own recordings. Browsing other Warcraft Logs reports still requires the visitor's account.

## Release files

Keep the following **private**, outside any public file root. These directories are ignored by Git. Back them up alongside the matching game pack, roster and spell supplement.

- `private/showcases/` contains the compressed original fight exports, compiled responses, manifests and icons. Anara includes both the kill and the wipe with Singularity.
- `private/tour/` contains a small scene manifest and resource stream for each of the three homepage maps.

Start the normal replay server with the HUD and its matching asset options. It registers only the compiled responses and required assets. Never serve the source exports or the entire private directory. Do not copy these folders directly into a public static site.

Run `npm run check:showcases -- 18167` against the running server before release. It checks the source digests, selected recordings, chapter and inspection data, the extra wipe and all three compressed scene streams. It does not need a Warcraft Logs session.

## Rebuilding offline

From the forever directory, pass the same asset arguments as the replay server to `node tools/build-showcases.ts --rebuild` including pack, supplement, bodies, inspection and roster inputs. Existing source archives are sufficient. To recreate the two-pull Anara archive from the original private Vexillum recording, add `--anara=PATH`. Restart the server after rebuilding recordings.

Build the homepage with `node tools/home-scene.ts --pack PACK --supplement SUPPLEMENT --bodies ROSTER_DIRECTORY`. Here bodies is the directory containing the BLP files. Optionally add `--id 3349` to rebuild only one scene. Publish the .json.gz and .bin.gz files together and invalidate both cache entries together.

The exporter traces the same combat instants the homepage renders. It keeps the animation clips used by the sampled actors and preserves the original client texture files, including their full mip chains. The full editor continues to read the original game pack.
