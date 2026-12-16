// The only message leaving the library is to a dedicated local worker.
// Use transferable UTF-8 bytes so there is no second copy of a whole run.
export function importInBrowser(raw:unknown,run:boolean,signal:AbortSignal,append?:string){
  signal.throwIfAborted();
  const body=new TextEncoder().encode(JSON.stringify(raw));
  return new Promise<string>((resolve,reject)=>{
    const worker=new Worker("/prepare.js");
    const stop=()=>{worker.terminate();signal.removeEventListener("abort",cancel);};
    const cancel=()=>{stop();reject(signal.reason);};
    signal.addEventListener("abort",cancel,{once:true});
    worker.onmessage=({data})=>{
      stop();
      if(data.error)reject(Error(data.error));
      else resolve(data.url);
    };
    worker.onerror=e=>{stop();reject(Error(e.message||"Unable to start local replay preparation."));};
    worker.postMessage({body,kind:run?"forever-run":"forever-pull",append},[body.buffer]);
  });
}
