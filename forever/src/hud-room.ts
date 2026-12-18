import {keepRun} from "./run-url.ts";
import type {PlanArena} from "./plan-arena.ts";
import type {StageView} from "./hud-presentation.ts";
import type {Scene} from "./scene.ts";
import type {HudData} from "./hud-data.ts";
import type {replayHud} from "./hud.ts";
import {hudStyle} from "./hud-style.ts";
import {iconTooltips} from "./hud-tooltip.ts";
import {planLayer} from "./hud-plan.ts";
import {workspace} from "./hud-workspace.ts";
import {tacticalView} from "./hud-tactical.ts";
import {PerspectiveCamera} from "three";

export function planRoomHud(canvas:HTMLCanvasElement,scene:Scene,room:PlanArena,redraw:()=>void,signal:AbortSignal,stage:StageView):Omit<ReturnType<typeof replayHud>,"prepareReview"|"subject"|"playerNames"|"outline"|"mapView"|"carryMap"|"prepareMap"|"miniCanvas">{
  const style=document.createElement("style");style.textContent=hudStyle;document.head.append(style);
  const root=document.createElement("div");root.id="hud";root.className="detached planning";
  root.innerHTML=`
    <div class="bar"><a class="brand" data-library-back href="/#plans" style="text-decoration:none;color:inherit">PULL FICTION</a><i class="rule"></i>
      <strong></strong><span class="kind">Plan</span><span class="push"></span>
      <button class="attach">Return to replay</button><button class="projection">2D map</button>
      <button class="homeView">Reset camera</button><button class="options">Settings</button>
    </div>
    <div class="settings smoke" hidden><button class="layout">Reset layout</button></div>
    <div class="planTools smoke"></div>
    <div class="transport smoke">
      <div class="head"><b>Plan layers</b><span class="push"></span><button class="before" aria-label="Previous layer">‹</button><button class="after" aria-label="Next layer">›</button></div>
      <div class="layers"></div>
    </div>`;
  document.body.append(root);document.body.classList.add("replay-ui");
  iconTooltips(root,signal);
  const find=(s:string)=>root.querySelector<HTMLElement>("."+s)!;
  root.querySelector("strong")!.textContent=room.name;
  const stats:HudData={actors:[],bosses:[],bossHP:[],combat:{units:{},names:{},spells:room.spells}};
  const camera=new PerspectiveCamera();
  let overhead=false;
  const plan=planLayer(root,canvas,scene,{initial:0,chapters:[],raidMarks:true},()=>redraw(),()=>undefined,signal,stats,()=>[],room);
  const tactical=tacticalView(root,scene,stats,new Map(),{
    follow(){},redraw,click:e=>{plan.place(e,tactical.camera,0);},
  });
  plan.presentation({...stage,tactical,redraw,overhead:()=>overhead,following:()=>-1,
    project:on=>{overhead=on;tactical.enable(on);root.classList.toggle("overhead",on);}});
  const positions=workspace(root,signal);
  plan.enable(true);
  plan.startGuide();
  find("options").onclick=()=>{find("settings").hidden=!find("settings").hidden;positions.alignMenu();};
  find("layout").onclick=()=>{positions.reset();find("settings").hidden=true;};
  find("homeView").onclick=()=>{tactical.home();document.getElementById("reset")!.click();};
  find("projection").onclick=()=>{
    overhead=!overhead;tactical.enable(overhead);
    find("projection").textContent=overhead?"3D view":"2D map";
    root.classList.toggle("overhead",overhead);redraw();
  };
  const query=new URLSearchParams(location.search);
  const guide=Number(query.get("guide"))===room.encounter;
  if(guide){
    find("kind").textContent="Guide copy";
    const brand=root.querySelector<HTMLAnchorElement>(".brand")!;
    brand.href="/#showcases";brand.textContent="All guides";brand.removeAttribute("data-library-back");
  }
  const back=Number(query.get("return"));
  find("attach").hidden=!Number.isSafeInteger(back)||back<=0;
  find("attach").onclick=()=>location.assign(keepRun("/?fight="+back+"&ms="+(Number(query.get("ms"))||0)+(guide?"&guide="+room.encounter+"&reviewFight="+back+"&workspace=plan":"")));
  find("before").onclick=()=>plan.step(-1);
  find("after").onclick=()=>plan.step(1);
  let startX=0,startY=0;
  canvas.addEventListener("pointerdown",e=>{startX=e.clientX;startY=e.clientY;},{signal});
  canvas.addEventListener("pointerup",e=>{
    if(!e.button&&Math.hypot(startX-e.clientX,startY-e.clientY)<4)plan.place(e,camera,0);
  },{signal});
  return {
    settings:find("settings"),
    get props(){return plan.props;},get hand(){return plan.hand;},get bareArena(){return true;},
    playState(){},get overhead(){return overhead?tactical.camera:undefined;},
    planning:true,get flightAllowed(){return plan.cameraAllowed;},
    get panMap(){return overhead?tactical.pan:undefined;},mapPlayerSpells:false,
    update(t,rows,cam,focus){
      camera.matrixWorld.copy(cam.matrixWorld);camera.projectionMatrix.copy(cam.projectionMatrix);
      camera.matrixWorldInverse.copy(cam.matrixWorldInverse);camera.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      if(overhead)tactical.draw(rows,focus,0,0);
      plan.update(0,overhead?tactical.camera:camera);
    },
    dispose(){tactical.dispose();root.remove();style.remove();document.body.classList.remove("replay-ui");}
  };
}
