import * as T from "three";
import {inspectModel} from "./inspect-model.ts";
import {modelDraws,modelKey} from "./model-assets.ts";
import {readModel} from "./model.ts";
import {runURL} from "./run-url.ts";
import type {Scene} from "./scene.ts";
import {textureLoader} from "./texture.ts";

// Run inside an isolated editor frame. Only request the selected character's
// skin, equipped meshes and referenced texture layers. No world or HUD.
export async function libraryModel(query:URLSearchParams){
  const actor=Number(query.get("profileModel")),fight=Number(query.get("fight"));
  const text=document.createElement("div");
  document.body.replaceChildren(text);
  document.documentElement.style.cssText="color-scheme:dark;background:transparent!important;height:100%";
  document.body.style.cssText="margin:0;background:transparent!important;display:grid;place-items:center;height:100%;color:#c3d6da;font:13px system-ui";
  text.textContent="Loading character…";
  try{
    if(!Number.isSafeInteger(actor)||!Number.isSafeInteger(fight))throw Error("Invalid player.");
    const response=await fetch(runURL("/chapter/"+fight,"?"+query));
    if(!response.ok)throw Error("Recording unavailable.");
    const scene:Scene=await response.json();
    const base=scene.appearances.find(a=>a.id===actor)?.base;
    if(!base)throw Error("This pull has no character model.");
    const assets=new Map<string,Uint8Array>();
    async function read(key:string){
      const response=await fetch("/asset/"+encodeURIComponent(key));
      if(!response.ok)throw Error("An equipment asset is unavailable.");
      assets.set(key,new Uint8Array(await response.arrayBuffer()));
    }
    const parts=[base,...base.equipment??[]];
    await Promise.all([...new Set(parts.map(modelKey))].map(read));
    const textures=new Set<string>();
    for(const part of parts){
      const model=readModel(assets.get(modelKey(part))!);
      for(const draw of modelDraws(model,part))for(const key of draw.keys){
        const atlas=scene.atlases[key];
        if(atlas)for(const layer of atlas.layers)textures.add("read:id:"+layer.fileDataID);
        else textures.add(key);
      }
    }
    await Promise.all([...textures].map(read));
    const canvas=document.createElement("canvas");
    canvas.style.cssText="width:100%;height:100%;min-width:0;min-height:0;transform:scaleY(-1);cursor:grab;touch-action:none;position:absolute;inset:0";
    canvas.tabIndex=0;
    canvas.setAttribute("aria-label","Drag to rotate. Double-click to reset.");
    const gpu=new T.WebGLRenderer({alpha:true,antialias:true,premultipliedAlpha:false});
    const bytes=(key:string)=>assets.get(key)!;
    const mount=inspectModel(gpu,scene,bytes,textureLoader(bytes,scene.atlases),true);
    document.body.replaceChildren(canvas);
    const stop=mount(actor,canvas);
    window.addEventListener("pagehide",()=>{stop();gpu.dispose();},{once:true});
  }catch(e){
    text.textContent=e instanceof Error?e.message:"Character unavailable.";
    document.body.replaceChildren(text);
  }
}
