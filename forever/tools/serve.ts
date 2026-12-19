import {createServer} from "node:http";
import {readFileSync,existsSync} from "node:fs";
import {build} from "esbuild";
import {replayMatrices} from "./replay-matrices.ts";
import {importer} from "./run-import.ts";

export type Routes=Map<string,{type:string;body:Uint8Array;encoding?:"gzip"}>;
export const compile=(entry="src/view.ts")=>build({entryPoints:[entry],bundle:true,minify:true,write:false,
  platform:"browser",target:"es2023",plugins:entry==="src/view.ts"||entry==="src/combat-worker.ts"?[replayMatrices]:[]});
export function serve(routes:Routes,values:{port:string;dev?:boolean;watch?:boolean},
  validate=new Map<string,()=>string|undefined>(),query=""){
  // Serve only the prepared scene and authorized resources on loopback.
  const port = Number(values.port), host = "127.0.0.1";
  routes.set("/favicon.ico",{type:"image/x-icon",body:readFileSync("favicon.ico")});
  routes.set("/favicon.svg",{type:"image/svg+xml",body:readFileSync("favicon.svg")});
  const receive=routes.has("/library")?importer(routes,port):undefined;
  createServer(async (req, res) => {
    let url=(req.url ?? "").split("?",1)[0];
    if(url==="/import"&&receive&&req.method==="POST"&&req.headers.host===host+":"+port){
      await receive(req,res);return;
    }
    if(receive&&url==="/"&&!req.url?.includes("?"))url="/library";
    const route = routes.get(url);
    if (req.method !== "GET" || req.headers.host !== host + ":" + port || !route ||
        req.headers["sec-fetch-site"] === "cross-site") {
      res.writeHead(404).end();
      return;
    }
    if(query && url==="/" && !new URLSearchParams(req.url?.split("?")[1]).has("plan")){
      res.writeHead(302,{Location:"/"+query,"Cache-Control":"no-store"}).end();
      return;
    }
    const verifyChapter=validate.get(url);
    if (verifyChapter) {
      let failure:string|undefined;
      try { failure=verifyChapter(); }
      catch (error) { failure=String(error); }
      validate.delete(url);
      if (failure) {
        console.error(failure);
        validate.set(url,()=>failure);
        res.writeHead(422,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}).end(failure);
        return;
      }
    }
    if(url.startsWith("/tour/")&&!url.endsWith(".webp")&&!existsSync("private"+url+".gz")){
      res.writeHead(404).end();return;
    }
    let body:Uint8Array;
    try {body=route.body;}
    catch(error){
      console.error("Unavailable replay resource",url,error);
      res.writeHead(500).end();return;
    }
    if (values.dev || values.watch) {
      try {
        if (url==="/app.js") body=(await compile()).outputFiles[0].contents;
        if (url==="/combat-worker.js") body=(await compile("src/combat-worker.ts")).outputFiles[0].contents;
        if (url==="/chapter-worker.js") body=(await compile("src/chapter-worker.ts")).outputFiles[0].contents;
        if (url==="/comparison-worker.js") body=(await compile("src/comparison-worker.ts")).outputFiles[0].contents;
        if (url==="/") body=readFileSync("index.html");
        if (url==="/library") body=readFileSync("library.html");
        if (url==="/library.js") body=await (await import("./library.ts")).libraryBundle();
        if (url==="/library.css") body=(await import("./library.ts")).libraryCSS();
      } catch(error) {
        console.error(error);
        res.writeHead(500).end();
        return;
      }
    }
    res.writeHead(200, {
      ...(route.encoding?{"Content-Encoding":route.encoding}:{}),
      "Content-Type": route.type, "Cache-Control": url.startsWith("/tour/")||/^(image\/(png|jpeg|webp)|font\/woff2)$/.test(route.type)?"private,max-age=3600":"no-store", "Content-Length": body.length,
      "Cross-Origin-Resource-Policy": "same-origin", "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' "+(url==="/library"?"https://www.warcraftlogs.com https://forever.warcraftlogs.com":"https://nether.wowhead.com/tooltip/"),
    });
    res.end(body);
  }).listen(port, host, () => console.log(`http://${host}:${port}/${query}`));
}
