// A long raid can exceed the JS string limit before it reaches fetch. Keep
// metadata readable and compress bounded event arrays independently.
export async function packRun<T extends {events:unknown[]}>(raw:T,signal:AbortSignal){
  const {events,...metadata}=raw;
  const eventPages:string[]=[];
  for(let i=0;i<events.length;i+=10000){
    signal.throwIfAborted();
    const page=new Blob([JSON.stringify(events.slice(i,i+10000))]);
    const compressed=page.stream().pipeThrough(new CompressionStream("gzip"));
    const bytes=new Uint8Array(await new Response(compressed).arrayBuffer());
    let binary="";
    for(let n=0;n<bytes.length;n+=8192)binary+=String.fromCharCode(...bytes.subarray(n,n+8192));
    eventPages.push(btoa(binary));
  }
  return {...metadata,eventPages};
}
