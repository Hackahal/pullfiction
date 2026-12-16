// Convert the JSON lines from benchmark.mjs to CSV. Treat the two passes
// separately. An average across short trash pulls can hide a slow boss.
import {readFileSync} from 'node:fs'

const [input,limit]=process.argv.slice(2)
if(!input||limit!==undefined&&!(Number(limit)>0))throw Error('Usage: node tools/benchmark-report.mjs FILE.jsonl [minimum fps]')
const rows=readFileSync(input,'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
const passes=new Map()
if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Duplicate chapters')
if(rows.some(r=>r.expectedChapters!==undefined&&r.expectedChapters!==rows.length))
  throw Error('Incomplete raid sweep')
if(rows.some(r=>!!r.pace!==!!rows[0].pace))throw Error('Mixed timing modes')
function read(text,re){
  const found=re.exec(text)
  if(!found)throw Error('Missing benchmark metric '+re)
  return Number(found[1])
}
console.log('fight,kind,title,start_ms,pass,seconds,frames,fps,p50_ms,p95_ms,p99_ms,over_50ms,worst_ms,worst_at_ms,actors_ms,map_ms,hud_ms,submit_ms,gpu_ms,over_60fps_budget')
for(const {id,fight,title,kind,ms,result,pace,passes:expected} of rows){
  if(id!==fight)throw Error('Unexpected chapter '+fight)
  const parts=result.split(/\n(?=Warm · )/)
  if((expected!==undefined&&expected!==parts.length)||parts.length>2||!parts[0].startsWith('Cold · '))
    throw Error('Missing or invalid timing passes for chapter '+id)
  for(const s of parts){
    const pass=s.startsWith('Cold · ')?'first':'repeat'
    const fps=read(s,/([\d.]+) fps/),p99=read(s,/P99 ([\d.]+) ms/)
    const measured=passes.get(pass)??[]
    measured.push({id,fps,p99})
    passes.set(pass,measured)
    // Keep titles quoted and prevent formulas on spreadsheet import.
    const name=title.replace(/^([\s=+@-])/,"'$1").replaceAll('"','""')
    console.log([id,kind,'"'+name+'"',ms,pass,read(s,/([\d.]+) s ·/),read(s,/(\d+) frames/),fps,
      read(s,/P50 ([\d.]+)/),read(s,/P95 ([\d.]+)/),p99,read(s,/(\d+) over 50/),
      read(s,/Slowest interval ([\d.]+)/),read(s,/Slowest interval [\d.]+ ms at (\d+)/),
      ...(pace?['','','','','',read(s,/(\d+) over 16\.667/)]:[
        read(s,/Actors ([\d.]+)/),read(s,/Map ([\d.]+)/),read(s,/HUD ([\d.]+)/),read(s,/Submit ([\d.]+)/),
        s.match(/Submit [\d.]+ ms · GPU ([\d.]+) ms/)?.[1]??'',''])].join(','))
  }
}
for(const [pass,values] of passes){
  if(values.length!==rows.length)throw Error('Missing '+pass+' samples')
  const target=Number(limit??60),slow=values.filter(x=>x.fps<target),late=values.filter(x=>x.p99>1000/target)
  const worst=values.reduce((a,b)=>a.fps<b.fps?a:b)
  console.error(`${pass} · ${values.length} chapters · ${slow.length} below ${target} FPS · ${late.length} over the P99 budget · slowest #${worst.id} at ${worst.fps} FPS`)
  if(limit&&(slow.length||late.length))process.exitCode=1
}
