// The report pane, comparison pane and editor may need the same pull. Each
// view owns its subscription. Closing the last one cancels the underlying read.
export function sharedLoad<T,P>(){
  type Listener=(p:P)=>void;
  type Task={active:Set<Listener>;cancel:AbortController;promise:Promise<T>};
  const loading=new Map<string,Task>();
  return function load(key:string,signal:AbortSignal,start:(cancel:AbortSignal,publish:Listener)=>Promise<T>,progress?:Listener){
    if(signal.aborted)return Promise.reject<T>(signal.reason);
    let task=loading.get(key);
    if(!task){
      const cancel=new AbortController(),active=new Set<Listener>();
      const promise=Promise.resolve().then(()=>{
        cancel.signal.throwIfAborted();
        return start(cancel.signal,p=>{for(const receive of active)receive(p);});
      }).finally(()=>{if(loading.get(key)?.cancel===cancel)loading.delete(key);});
      task={active,cancel,promise};loading.set(key,task);
    }
    const job=task,listener:Listener=p=>progress?.(p);
    return new Promise<T>((resolve,reject)=>{
      function leave(){
        signal.removeEventListener("abort",aborted);
        job.active.delete(listener);
      }
      function aborted(){
        leave();reject(signal.reason);
        if(!job.active.size){
          if(loading.get(key)===job)loading.delete(key);
          job.cancel.abort();
        }
      }
      job.active.add(listener);signal.addEventListener("abort",aborted,{once:true});
      job.promise.then(v=>{leave();resolve(v);},e=>{leave();reject(e);});
    });
  };
}
