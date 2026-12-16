// Turn one or more measured raid windows into a portable offline report.
// Also accept saved benchmark JSONL for repeated analysis without a GPU.
import {spawn} from "node:child_process"
import {readFileSync, writeFileSync} from "node:fs"
import {build} from "esbuild"
import {analyze,stages} from "../src/frame-profile.ts"

const [source,output="frames.html",selection="61",seconds="6",size="3008x1304"]=process.argv.slice(2)
if(!source||!output.endsWith(".html"))throw Error("Use npm run profile -- URL report.html [chapter IDs] [seconds] [window size]")
const live=/^http:\/\//.test(source)
const url=new URL(live?source:process.env.REPLAY_URL??"http://127.0.0.1:18168/")
if(url.protocol!=="http:"||!["localhost","127.0.0.1"].includes(url.hostname))throw Error("Use the local replay server URL")
const base=new URL("/",url)
for(const key of ["run","gpu","webgpu","shading","timeline"])if(url.searchParams.has(key))base.searchParams.set(key,url.searchParams.get(key))
async function measure(){
  url.searchParams.set("profile","1")
  if(!url.searchParams.has("repeat"))url.searchParams.set("repeat","1")
  const child=spawn(process.execPath,["tools/benchmark.mjs",url.href,selection,seconds,size],{windowsHide:true,stdio:["ignore","pipe","inherit"]})
  let text=""
  child.stdout.setEncoding("utf8")
  child.stdout.on("data",chunk=>{text+=chunk})
  await new Promise((resolve,reject)=>{
    child.on("error",reject)
    child.on("close",code=>code===0?resolve():reject(Error("Benchmark failed with exit code "+code)))
  })
  return text
}
const input=(live?await measure():readFileSync(source,"utf8")).trim()
const rows=input.startsWith("[")?null:input.split(/\r?\n/).map(line=>JSON.parse(line))
if(rows&&rows.some(r=>r.expectedChapters!==rows.length||r.profiles?.length!==r.passes))throw Error("Incomplete profile run")
const captures=rows?rows.flatMap(r=>r.profiles):JSON.parse(input)
if(!captures.length)throw Error("No measurements")
let worst=0,score=-1
for(const [i,c] of captures.entries()){
  if(!c.frames?.length)throw Error("Missing frame data")
  const a=analyze(c.frames,60)
  const hot=a.stats.filter(s=>s.key!=="gap"&&s.key!=="wait").slice(0,3)
  console.log(c.fight,c.pass,a.fps.toFixed(1)+" FPS",a.interval.p99.toFixed(1)+" ms P99",a.late+"/"+a.frames+" late",
    hot.map(s=>stages[s.key]+" "+s.mean.toFixed(2)+" ms").join(" | "))
  if(a.interval.mean>score){worst=i;score=a.interval.mean}
}
const bundle=await build({entryPoints:["src/profile-panel.ts"],bundle:true,format:"iife",globalName:"ReplayProfiler",minify:true,write:false})
const encode=value=>JSON.stringify(value).replaceAll("<","\\u003c")
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pull Fiction · Frame profiler</title>
<body style="background:#080d14"><script>${bundle.outputFiles[0].text.replaceAll("</script","<\\/script")}
ReplayProfiler.showProfile(${encode(captures)},${encode(base.href)},${worst})
</script></body></html>`
writeFileSync(output,html)
