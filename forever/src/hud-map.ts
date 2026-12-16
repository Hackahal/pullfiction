import type {Vector3} from "three";
import type {tacticalView} from "./hud-tactical.ts";
import {miniFloor,miniSpan,type MiniView} from "./minimap.ts";

type Tactical=ReturnType<typeof tacticalView>;

// Keep the game surface separate from the HUD ink. The renderer owns the
// lower canvas for the whole chapter, including while the panel is hidden.
export function tacticalMap(canvas:HTMLCanvasElement,world:HTMLCanvasElement,tactical:Tactical,select:(id:number)=>void,redraw:()=>void){
  let size=0,logical=0;
  const observer=new ResizeObserver(([entry])=>{
    size=Math.round(entry.contentRect.width);
    if(size)redraw();
  });
  observer.observe(canvas);
  const ink=canvas.getContext("2d")!;
  canvas.onclick=e=>{
    if(!size)return;
    const id=tactical.pick(e.offsetX*logical/size,e.offsetY*logical/size);
    if(id){e.stopPropagation();select(id);}
  };
  let bounds:ReturnType<Tactical["fitRaid"]>,last=-Infinity,cached:MiniView|undefined;
  let offsetX=NaN,offsetY=NaN;
  function draw(rows:Parameters<Tactical["draw"]>[0],focus:Vector3,selected:number,pinned:number,t:number,followRaid:boolean,destination?:Vector3):MiniView|undefined{
    if(!size)return;
    // Scale the same overlay to the panel. Keep its icons legible when
    // docked on a laptop and avoid oversized portraits when stretched.
    logical=Math.max(370,Math.min(720,Math.round(size*1.85)));
    const pixels=Math.round(size*Math.min(devicePixelRatio,2));
    if(canvas.width!==pixels||canvas.height!==pixels)canvas.width=canvas.height=pixels;
    // Fit once, then hold the view steady through ordinary raid movement.
    // A seek or a moving fight which leaves the frame gets a fresh fit.
    if(!followRaid||destination)bounds=undefined;
    else if(!bounds||t<last||t-last>600||Math.max(Math.abs(focus.x-bounds.x),Math.abs(focus.y-bounds.y))>bounds.span*.45)
      bounds=tactical.fitRaid(rows,size,size);
    last=t;
    const center=bounds?focus.clone().set(bounds.x,bounds.y,focus.z):focus;
    const span=bounds?.span??miniSpan;
    tactical.draw(rows,center,selected,t,pinned,0,{ink,logical,pixels,span});
    const scale=logical/span,mid=logical/2;
    ink.save();
    if(destination){
      const dx=focus.y-destination.y,dy=focus.x-destination.x;
      const yards=Math.hypot(dx,dy);
      if(yards>6){
        ink.save();ink.translate(mid,mid);ink.rotate(Math.atan2(dy,dx));
        ink.globalAlpha=Math.min(1,(yards-6)/12);
        const reach=Math.min(yards*scale,logical*.39);
        ink.strokeStyle=ink.fillStyle="#87e8da";
        ink.lineWidth=3;ink.setLineDash([5,6]);
        ink.beginPath();ink.moveTo(0,0);ink.lineTo(reach-10,0);ink.stroke();
        ink.beginPath();ink.moveTo(reach,0);ink.lineTo(reach-16,-8);
        ink.lineTo(reach-12,0);ink.lineTo(reach-16,8);ink.fill();ink.restore();
      }
    }
    ink.setTransform(pixels/size,0,0,pixels/size,0,0);
    ink.fillStyle="#f1d8a4";ink.textAlign="center";ink.font="bold 11px system-ui";
    ink.fillText("N",size/2,16);
    const yards=span>200?50:span<70?10:20;
    const end=10+yards*size/span;
    ink.strokeStyle="#dae4d5";ink.lineWidth=1;
    ink.beginPath();ink.moveTo(10,size-12);ink.lineTo(10,size-9);
    ink.lineTo(end,size-9);ink.lineTo(end,size-12);ink.stroke();
    ink.fillStyle="#dae4d5";ink.font="10px system-ui";ink.textAlign="left";
    ink.fillText(yards+" yd",end+5,size-7);
    ink.restore();
    const {floor,dx,dy}=miniFloor({pixels,x:center.x,y:center.y,z:center.z,span},cached);
    cached=floor;
    if(dx!==offsetX||dy!==offsetY){
      world.style.transform="translate("+((dx-.5)*50)+"%,"+((dy-.5)*50)+"%)";
      offsetX=dx;offsetY=dy;
    }
    return floor;
  }
  return Object.assign(draw,{dispose(){observer.disconnect();canvas.onclick=null;}});
}
