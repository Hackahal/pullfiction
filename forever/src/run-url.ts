// Only scene-specific requests depend on the imported pull. Game assets
// and world geometry come from the same immutable client pack.
function runID(search:string){
  const id=new URLSearchParams(search).get("run");
  if(id!==null&&!/^[a-f0-9]{32}$/.test(id))throw Error("Invalid imported replay link.");
  return id;
}

export function runURL(path:string,search=location.search){
  const id=runID(search);
  return id?"/run/"+id+path:path;
}

export function keepRun(url:string,search=location.search){
  const id=runID(search);
  return id?url+(url.includes("?")?"&":"?")+"run="+id:url;
}
