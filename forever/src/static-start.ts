declare const EDITOR_TEMPLATE:string;
async function start(){
  const q=new URLSearchParams(location.search);
  const auth=q.has("forever-rankings")||q.has("code")||q.has("error")&&q.has("state");
  const editor=["plan","fight","run","loadingRun","studio"].some(p=>q.has(p));
  if(auth){
    document.body.innerHTML='<main><p>Connecting to Warcraft Logs…</p><button hidden>Continue to Warcraft Logs</button></main>';
  }else if(editor){
    const page=new DOMParser().parseFromString(EDITOR_TEMPLATE,"text/html");
    document.head.replaceChildren(...page.head.childNodes);
    document.body.replaceWith(page.body);
  }else{
    const css=document.createElement("link");css.rel="stylesheet";css.href="/library.css";document.head.append(css);
  }
  if(!("serviceWorker" in navigator))throw Error("Enable service workers in this browser to open Pull Fiction.");
  const sw=navigator.serviceWorker;
  await sw.register("/replay-cache.js",{updateViaCache:"none"});
  if(!sw.controller){
    await new Promise<void>((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error("Unable to start the game data cache. Reload to retry.")),15000);
      const ready=()=>{clearTimeout(timer);sw.removeEventListener("controllerchange",ready);ok();};
      sw.addEventListener("controllerchange",ready);
      if(sw.controller)ready();
    });
  }
  // Overlap index verification with loading and compiling the editor.
  if(editor&&!auth&&q.has("run"))sw.controller?.postMessage("prepare-index");
  const script=document.createElement("script");
  script.src=auth?"/connect.js":editor?"/app.js":"/library.js";
  if(!editor||auth)script.type="module";
  script.onerror=()=>{document.body.textContent="Pull Fiction could not start. Reload to retry.";};
  document.body.append(script);
}
start().catch(e=>{document.body.textContent=e.message;});
