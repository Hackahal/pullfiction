// Compile the same entry points as the loopback server without a report,
// client install, private credentials or a pre-existing generated bundle.
import {compile} from "./serve.ts";
import {libraryBundle,libraryCSS} from "./library.ts";
import {build} from "esbuild";

console.log("library", (await libraryBundle()).length, "bytes JS,", libraryCSS().length, "bytes CSS");
for(const name of ["view","game-worker","chapter-worker","combat-worker","comparison-worker"]){
  const result=await compile("src/"+name+".ts");
  console.log(name,result.outputFiles[0].contents.length,"bytes");
}
await build({entryPoints:["tools/ranking-window.mjs"],bundle:true,format:"esm",write:false,
  target:"es2023",platform:"browser",define:{RANKING_CONFIG:"{}"}});
console.log("WCL callback compiled");
