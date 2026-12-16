import {shotTime} from "./tour-scenes.ts";
export type FlightInput={boss:number;q:number;time:number;x:number;y:number;width:number};

// A single outstanding draw keeps the worker on the newest pointer and
// scroll position. No render queue builds up on slower graphics cards.
export function liveFlight(stage:HTMLElement,signal:AbortSignal,queue:()=>void){
  const ink=stage.querySelector<SVGElement>(".planInk")!;
  function paintMarks(marks:{color:string;path:string;label?:string;at?:number[]}[]){
    while(ink.childElementCount>marks.length)ink.lastElementChild!.remove();
    marks.forEach(({color,path,label,at},i)=>{
      if(!ink.children[i])ink.insertAdjacentHTML("beforeend",'<g><path pathLength="1" stroke="currentColor" stroke-width="2.2"/><text text-anchor="middle" fill="currentColor"/></g>');
      const group=ink.children[i],text=group.lastElementChild!;
      group.setAttribute("color",color);
      group.firstElementChild!.setAttribute("d",path);
      group.firstElementChild!.setAttribute("fill",path.endsWith("Z")?"currentColor":"none");
      if(text.textContent!==(label??""))text.textContent=label??"";
      if(at){text.setAttribute("x",String(at[0]));text.setAttribute("y",String(at[1]));}
    });
  }
  type Surface={
    worker:Worker;canvas:HTMLCanvasElement;boss:number;
    busy:boolean;last?:FlightInput;frame?:{q:number;marks:Parameters<typeof paintMarks>[0]};
  };
  const views=new Map<number,Surface>(),failed=new Set<number>();
  let current:Surface|undefined,visible=true,switched=-Infinity;
  let pointerX=0,pointerY=0,x=0,y=0,orbit=0,drag:number|undefined,last=0;
  let motion=true,opening=0,wake=0;
  function dispose(view:Surface){
    view.worker.terminate();
    view.canvas.remove();
    views.delete(view.boss);
  }
  function error(boss:number,message:string){
    console.warn("Live preview unavailable",boss,message);
    failed.add(boss);
    const view=views.get(boss);
    if(view&&view!==current)dispose(view);
    queue();
  }
  // One live scene and one neighbour. The next canvas stays behind the
  // current frame until the worker has actually rendered its entrance.
  function draw(boss:number,q:number,now:number){
    let view=views.get(boss);
    if(failed.has(boss)||view?.busy)return view;
    try{
      if(!view){
        for(const other of views.values())if(other!==current)dispose(other);
        const canvas=document.createElement("canvas");
        canvas.dataset.boss=String(boss);
        ink.before(canvas);
        const worker=new Worker("/combat-worker.js?flight");
        const entry:Surface={boss,worker,canvas,busy:false};
        view=entry;
        views.set(boss,entry);
        worker.onerror=e=>{if(views.get(boss)===entry)error(boss,e.message);};
        worker.onmessage=({data})=>{
          if(views.get(boss)!==entry)return;
          if(data.error){error(boss,data.error);return;}
          entry.busy=false;
          entry.frame=data;
          if(boss===3337&&!opening)opening=performance.now();
          queue();
        };
      }
      const {canvas,worker,last:prior}=view;
      const width=Math.min(3840,Math.ceil(canvas.clientWidth*devicePixelRatio/16)*16);
      const intro=motion&&boss===3337?Math.max(0,1-q*5)*Math.max(0,1-(opening?now-opening:0)/4600)**2:0;
      const time=shotTime(boss,q,intro);
      if(intro>0&&opening&&prior?.time===time)queue();
      if(prior&&prior.q===q&&prior.time===time&&prior.x===x&&prior.y===y&&prior.width===width)return view;
      const input={boss,q,x,y,width,time};
      view.last=input;
      view.busy=true;
      if(!prior){
        const surface=canvas.transferControlToOffscreen();
        worker.postMessage({...input,canvas:surface},[surface]);
      }else worker.postMessage(input);
      return view;
    }catch(e){error(boss,String(e));}
  }
  function change(event:PointerEvent){
    if(!motion)return;
    if(drag!==undefined){
      orbit=clampOrbit(orbit+(event.clientX-drag)*.005,1.25);
      drag=event.clientX;
    }else if(event.pointerType==="mouse"){
      const b=stage.getBoundingClientRect();
      pointerX=((event.clientX-b.left)/b.width-.5)*.19;
      pointerY=((event.clientY-b.top)/b.height-.5)*2.1;
    }
    queue();
  }
  function release(){
    drag=undefined;orbit=0;stage.classList.remove("orbiting");queue();
  }
  function begin(event:PointerEvent){
    if(!current||!motion||(event.button!==0&&event.button!==2)||!event.isPrimary)return;
    if((event.target as Element).closest("a,button,article"))return;
    drag=event.clientX;stage.setPointerCapture(event.pointerId);
    stage.classList.add("orbiting");
  }
  stage.addEventListener("contextmenu",event=>{
    if(stage.classList.contains("live")&&motion&&!(event.target as Element).closest("a,button,article"))event.preventDefault();
  },{signal});
  stage.addEventListener("pointerdown",begin,{signal});
  stage.addEventListener("pointermove",change,{signal});
  stage.addEventListener("lostpointercapture",release,{signal});
  stage.addEventListener("pointerleave",()=>{pointerX=pointerY=0;queue();},{signal});
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)queue();});
  observer.observe(stage);
  document.addEventListener("visibilitychange",queue,{signal});
  signal.addEventListener("abort",()=>{observer.disconnect();clearTimeout(wake);for(const view of views.values())dispose(view);},{once:true});
  return (boss:number,q:number,still:boolean,now:number,nearby?:[number,number])=>{
    motion=!still;
    if(!visible||document.hidden)return current?.frame?.q??0;
    const gain=1-Math.exp(-Math.min(50,now-last)/95);
    last=now;
    const weight=still?0:1;
    const dx=weight*(pointerX+orbit)-x,dy=weight*pointerY-y;
    const moving=Math.abs(dx)>.0005||Math.abs(dy)>.006;
    x+=dx*(moving&&weight?gain:1);
    y+=dy*(moving&&weight?gain:1);
    const next=draw(boss,q,now);
    if(!next?.frame){
      if(current?.frame&&current.boss!==boss)draw(current.boss,current.frame.q,now);
      return current&&!failed.has(boss)?-1:0;
    }
    if(next!==current){
      // A warmed canvas can still be on the opposite end of the rail
      // after a jump. Let its first up-to-date draw arrive before swapping.
      if(next.busy&&Math.abs(next.frame.q-q)>.16)return -1;
      current?.canvas.classList.remove("front");
      next.canvas.classList.add("front");
      current=next;
      switched=now;
      clearTimeout(wake);
      wake=window.setTimeout(queue,660);
      stage.dataset.scene=String(boss);
      stage.classList.add("live");
    }
    paintMarks(next.frame.marks);
    if(nearby&&!still&&!views.has(nearby[0])&&now-switched>650)draw(...nearby,now);
    return next.frame.q;
  };
}

function clampOrbit(value:number,limit:number){return Math.max(-limit,Math.min(limit,value));}
