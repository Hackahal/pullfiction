// Run against an already running local replay. Each chapter uses the real
// editor and its built-in benchmark, including the normal next-pull prefetch.
import {createServer,get} from 'node:http'
import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {playlist} from '../src/raid.ts'

const [url,selection='all',duration='5',size='3008x1304']=process.argv.slice(2)
if(!url)throw Error('Use npm run benchmark -- http://127.0.0.1:PORT/ [all|kills|id,id] [seconds] [window size]')
const {origin,hostname,searchParams:query}=new URL(url)
if(hostname!=='127.0.0.1'&&hostname!=='localhost')throw Error('Only local replay servers are supported')
// A running --watch server reloads TypeScript but may itself predate a
// change to the bundler. Opt in to the current checkout's editor build.
const webgpu=query.get('webgpu')==='1',compare=query.get('compareWebGPU')==='1'
if(compare&&!webgpu)throw Error('compareWebGPU=1 requires webgpu=1')
const interactive=query.has('interactive')
query.delete('interactive')
const bundle=query.has('buildLocal')?(await (await import('./serve.ts')).compile()).outputFiles[0].contents:null
const combatBundle=bundle?(await (await import('./serve.ts')).compile('src/combat-worker.ts')).outputFiles[0].contents:null
query.delete('buildLocal')
const run=query.get('run')
if(run&&!/^[a-f0-9]{32}$/.test(run))throw Error('Invalid run')
if(!/^\d+x\d+$/.test(size)||!(+duration>=1&&+duration<=120))throw Error('Invalid window or duration')
const raid=await fetch(origin+(run?'/run/'+run:'')+'/raid.json').then(r=>r.json())
const {items}=playlist(raid.chapters)
const fights=items.filter(c=>selection==='all'||(selection==='kills'?c.kind==='Kill':selection.split(',').includes(String(c.id))))
const queue=fights.map(c=>{
  const ms=Math.min(Math.max(0,c.duration-Number(duration)*1000),query.has('ms')?Number(query.get('ms')):Math.round(c.duration*.4))
  return {id:c.id,kind:c.kind,title:c.title,ms,at:c.at+ms}
})
if(!queue.length||!queue.every(c=>Number.isFinite(c.ms)&&c.ms>=0))throw Error('No matching playable fights or invalid time')
query.set('fight',String(queue[0].id))
query.set('ms',String(queue[0].ms))
const inspect=query.has('testInspector')
const drag=query.has('testDrag')
if(!inspect&&!drag)query.set('bench',duration)
if(drag&&queue.length!==1)throw Error('Use one fight per testDrag run')
const expectedChapters=queue.length
const passes=query.get('compareMini')==='1'?5:query.get('repeat')==='1'?2:1
const pace=query.get('pace')==='1'
const profiling=query.get('profile')==='1'
if(profiling){
  if(pace)throw Error('Use profile=1 without pace=1')
  query.set('trace','1')
  query.set('exportProfile','1')
}
if(pace&&query.get('trace')==='1')throw Error('Use either pace=1 or trace=1')
const endpoint='/results/'+randomUUID()
const reporter=`
let sent=false
const captures=[]
window.addEventListener('replay-profile',e=>captures.push(e.detail))
async function send(row){
  if(sent)return
  sent=true
  const next=await fetch('${endpoint}',{method:'POST',body:JSON.stringify(row)}).then(r=>r.json())
  if(!next)return
  const bar=document.getElementById('raidSeek')
  bar.value=String(next.at)
  // visit() pauses the old editor and can publish its final stats again.
  // Arm the observer only after the next mount has reset them.
  bar.dispatchEvent(new Event('change'))
}
window.addEventListener('error',e=>{if(e.message)send({error:e.message})})
window.addEventListener('unhandledrejection',e=>send({error:String(e.reason)}))
const statusNode=document.getElementById('status')
new MutationObserver(()=>{
  if(statusNode.classList.contains('failed'))send({error:statusNode.textContent})
}).observe(statusNode,{attributes:true,childList:true})
if(${inspect}){
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const check=async()=>{
    const surface=document.querySelector('canvas')
    if(!surface.dataset.gpu)return setTimeout(check,100)
    await wait(350)
    document.querySelector('#hud .options').click()
    const button=document.querySelector('#hud .inspectVisibility')
    if(!button?.getClientRects().length)throw Error('Missing visibility control')
    button.click()
    const panel=document.querySelector('#visibilityInspector')
    if(!panel)throw Error('Inspector did not open')
    const output=panel.querySelector('output')
    for(let i=0;i<80&&output.textContent.includes('Capturing');i++)await wait(100)
    if(!output.textContent.includes('scene draws'))throw Error('Missing visibility capture')
    panel.querySelector('[data-align]').click()
    await wait(100)
    const before=panel.querySelector('em').textContent
    for(const code of ['KeyW','KeyS','KeyA','KeyD']){
      window.dispatchEvent(new KeyboardEvent('keydown',{code,bubbles:true,cancelable:true}))
      await wait(150)
      window.dispatchEvent(new KeyboardEvent('keyup',{code,bubbles:true,cancelable:true}))
      await wait(80)
      if(before===panel.querySelector('em').textContent)throw Error('Observer failed to move with '+code)
      panel.querySelector('[data-align]').click()
      await wait(70)
    }
    panel.querySelector('[data-reference]').click()
    await wait(150)
    panel.querySelector('[data-reference]').click()
    await wait(150)
    panel.querySelector('[data-exit]').click()
    await wait(200)
    if(panel.isConnected||!document.querySelector('#hud .options').getClientRects().length)throw Error('Inspector did not close')
    send({result:output.textContent,renderer:surface.dataset.gpu,fight:Number(document.getElementById('chapters').value)})
  }
  check()
}
const stats=document.getElementById('stats')
if(${drag}){
  // Synthetic input measures the app's input path after browser dispatch.
  // It cannot measure hardware latency or browser-side event coalescing.
  const check=async()=>{
    const surface=document.querySelector('canvas')
    if(!surface.dataset.gpu)return setTimeout(check,100)
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
    await wait(350)
    if(stats.hidden)document.getElementById('measure').click()
    if(${query.get('testDrag')==='play'})document.getElementById('play').click()
    await wait(800)
    const captured=surface.setPointerCapture
    surface.setPointerCapture=()=>{} // a synthetic pointer has no physical device to capture
    surface.dispatchEvent(new PointerEvent('pointerdown',{button:2,buttons:2,pointerId:1,pointerType:'mouse',clientX:500,bubbles:true}))
    surface.setPointerCapture=captured
    let x=500,last=performance.now()
    const gaps=[]
    const moves=setInterval(()=>{
      const now=performance.now()
      gaps.push(now-last);last=now
      x+=2
      document.dispatchEvent(new PointerEvent('pointerrawupdate',{pointerType:'mouse',buttons:2,clientX:x,bubbles:true}))
      document.dispatchEvent(new MouseEvent('mousemove',{buttons:2,clientX:x,bubbles:true}))
    },8)
    await wait(${Number(duration)*1000})
    clearInterval(moves)
    document.dispatchEvent(new PointerEvent('pointerup',{button:2,pointerId:1,pointerType:'mouse',clientX:x,bubbles:true}))
    window.dispatchEvent(new MouseEvent('mouseup',{button:2}))
    const result=stats.querySelector('canvas')?.getAttribute('aria-label')
    if(!result||!result.includes('Scene ')||result.includes('Scene idle')||result.includes('camera —'))throw Error('No camera samples: '+result)
    gaps.sort((a,b)=>a-b)
    const inputP99=gaps[Math.ceil(gaps.length*.99)-1],inputPeak=gaps.at(-1)
    send({result,inputP99,inputPeak,moves:(x-500)/2,renderer:surface.dataset.gpu,fight:Number(document.getElementById('chapters').value)})
  }
  check()
}
if(!${inspect||drag})new MutationObserver(()=>{
  const s=stats.textContent
  if(!s.includes('Slowest interval'))sent=false
  if(s.split('Slowest interval').length<${passes+1})return
  const surface=document.querySelector('canvas')
  if(surface.dataset.gpu){
    send({result:s,profiles:captures.length?captures.splice(0):undefined,renderer:surface.dataset.gpu,viewport:[surface.width,surface.height],fight:Number(document.getElementById('chapters').value)})
    return
  }
  const gl=surface.getContext('webgl2')
  const dbg=gl.getExtension('WEBGL_debug_renderer_info')
  send({result:s,renderer:dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):'Unknown',
    viewport:[gl.drawingBufferWidth,gl.drawingBufferHeight],fight:Number(document.getElementById('chapters').value)})
}).observe(stats,{childList:true})
`
const html=await fetch(origin+'/?'+query).then(r=>r.text())
const anchor='<script src="/app.js">'
if(!html.includes(anchor))throw Error('Replay editor unavailable')
const dir=mkdtempSync(join(tmpdir(),'pull-fiction-'))
let timer,child,done=false
function quit(code){
  if(done)return
  done=true
  clearTimeout(timer)
  child?.kill()
  server.close()
  server.closeAllConnections()
  setTimeout(()=>{
    try{rmSync(dir,{recursive:true,force:true,maxRetries:5})}catch(e){console.error(e.message)}
    process.exit(code)
  },600)
}
function reset(){
  clearTimeout(timer)
  timer=setTimeout(()=>{console.error('Timeout',queue[0]);quit(1)},90000+Number(duration)*2500)
}
const server=createServer(async(req,res)=>{
  try{
    if(req.headers.host!=='127.0.0.1:'+server.address().port||req.headers['sec-fetch-site']==='cross-site')return res.writeHead(404).end()
    if(req.url===endpoint&&req.method==='POST'){
      let body=''
      for await(const part of req)body+=part
      const record=JSON.parse(body),fight=queue.shift()
      if(!fight||record.fight!==fight.id||record.error)throw Error(record.error||'Unexpected current fight')
      if(webgpu&&!record.renderer?.startsWith('WebGPU '))throw Error('Expected a WebGPU frame on '+fight.id)
      if((compare||query.get('compareVisibility')==='1')&&!/Compared [1-9]\d* frames · Max changed \d+ · Max >24 \d+ · Worst RGB MAE [\d.]+/.test(record.result))
        throw Error('Missing GPU readback samples on '+fight.id)
      if(profiling&&(record.profiles?.length!==passes||record.profiles.some(p=>p.fight!==fight.id||!p.frames.length)))
        throw Error('Missing profiler samples on '+fight.id)
      if(Number(query.get('stallUI'))>0){
        const moving=query.has('testCamera')
        const frames=Number(record.result.match(moving?/· (\d+) moving camera frames during/:/· (\d+) worker draws during/)?.[1]??0)
        if(frames<(moving?2:1))throw Error('Insufficient '+(moving?'moving camera frames':'renderer submissions')+' during UI stall on '+fight.id+' ('+frames+')')
      }
      console.log(JSON.stringify({...fight,...record,expectedChapters,passes,pace}))
      res.end(JSON.stringify(queue[0]??null))
      if(!queue.length)setTimeout(()=>quit(0),100)
      else reset()
      return
    }
    if(req.method!=='GET'||!req.url.startsWith('/'))return res.writeHead(404).end()
    if(bundle&&(req.url==='/app.js'||req.url.split('?')[0]==='/combat-worker.js')){
      res.writeHead(200,{'Content-Type':'text/javascript'})
      res.end(req.url==='/app.js'?bundle:combatBundle)
      return
    }
    if(req.url.startsWith('/?')){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      res.end(html.replace(anchor,'<script>'+reporter+'</script>'+anchor))
      return
    }
    const request=get(origin+req.url,{headers:{'accept-encoding':'gzip'}},r=>{
      res.writeHead(r.statusCode,r.headers)
      r.pipe(res)
    })
    request.on('error',()=>res.writeHead(502).end())
    res.on('close',()=>request.destroy())
  }catch(e){console.error(e.message);res.end('null');quit(1)}
}).listen(0,'127.0.0.1',()=>{
  const chrome=process.env.CHROME??(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome')
  reset()
  const address='http://127.0.0.1:'+server.address().port+'/?'+query
  if(interactive){
    console.error('Open in a foreground browser to measure playback. The test server closes after the last result.')
    console.error(address)
    return
  }
  child=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--enable-gpu',
    '--disable-background-networking','--disable-extensions','--disable-features=CalculateNativeWinOcclusion',
    '--window-size='+size.replace('x',','),'--user-data-dir='+dir,'--disable-frame-rate-limit','--disable-gpu-vsync',
    address],{windowsHide:true,stdio:'ignore'})
  child.on('error',e=>{console.error(e.message);quit(1)})
  child.on('exit',()=>quit(1))
})
process.on('SIGINT',()=>quit(130))
