export type TimeView={left:number;span:number};

export function timeView(left:number,span:number,total:number,minimum=1000):TimeView{
  span=Math.min(total,Math.max(minimum,span));
  return {left:Math.max(0,Math.min(total-span,left)),span};
}
export function zoomAt(view:TimeView,fraction:number,span:number,total:number,minimum=1000){
  const next=timeView(0,span,total,minimum);
  return timeView(view.left+(view.span-next.span)*Math.min(1,Math.max(0,fraction)),next.span,total,minimum);
}
export function resizeOverview(view:TimeView,edge:"left"|"right",delta:number,total:number){
  const right=view.left+view.span;
  if(edge==="left"){
    const left=Math.max(0,Math.min(right-Math.min(1000,total),view.left+delta));
    return timeView(left,right-left,total);
  }
  return timeView(view.left,Math.min(total-view.left,view.span+delta),total);
}
export function followTime(view:TimeView,time:number,total:number){
  if(time<view.left||time>view.left+view.span)return timeView(time-view.span*.25,view.span,total);
  return timeView(Math.max(view.left,time-view.span*.70),view.span,total);
}
export function snapBoundary(time:number,points:readonly number[],radius:number){
  let nearest=time,distance=Infinity;
  for(const point of points){
    const d=Math.abs(point-time);
    if(d<=radius&&d<distance){nearest=point;distance=d;}
  }
  return nearest;
}
export function wheelScale(e:Pick<WheelEvent,"deltaY"|"deltaMode">){
  const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?400:1);
  return Math.exp(Math.min(.24,Math.max(-.24,dy*.00155)));
}

// Interpolate time and span together. When zooming around the pointer,
// every intermediate view therefore keeps the same moment under it.
export function animateView(current:()=>TimeView,draw:(view:TimeView)=>void){
  let frame=0,goal:TimeView|undefined;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  function cancel(){cancelAnimationFrame(frame);frame=0;goal=undefined;}
  return {
    cancel,get goal(){return goal;},
    to(next:TimeView){
      const initial=current();
      cancel();
      if(reduced.matches){draw(next);return;}
      const start=performance.now();
      goal=next;
      const tick=(now:number)=>{
        const ratio=initial.span/next.span;
        const duration=Math.min(340,170+Math.abs(Math.log(ratio))*36);
        const remaining=Math.max(0,1-(now-start)/duration)**3;
        if(!remaining){goal=undefined;frame=0;draw(next);return;}
        const span=next.span*ratio**remaining;
        const weight=Math.abs(ratio-1)<1e-6?remaining:(span-next.span)/(initial.span-next.span);
        draw({left:next.left+(initial.left-next.left)*weight,span});
        frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
    },
  };
}
