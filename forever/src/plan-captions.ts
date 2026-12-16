export type Box={x:number;y:number;w:number;h:number};
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
// A caption moves independently of its world anchor. Try short vertical
// leaders first. Only move sideways if those would cover another instruction.
export function positionCaption(anchor:Box,occupied:Box[],width:number,height:number){
  const {x,y,w,h}=anchor;
  const dx=w/2+17,dy=h/2+17;
  let best=Infinity,bx=x,by=y-dy;
  const visible=x>=0&&x<=width&&y>=0&&y<=height;
  if(visible){
    let blocked=true;
    function consider(cx:number,cy:number){
      let cost=Math.hypot(cx-x,cy-y),hit=false;
      if(cx-w/2<2||cx+w/2>width-2||cy-h/2<2||cy+h/2>height-2)return;
      if(cost>=best)return;
      for(const target of occupied){
        const ox=(w+target.w)/2+5-Math.abs(cx-target.x);
        if(ox<=0)continue;
        const oy=(h+target.h)/2+5-Math.abs(cy-target.y);
        if(oy>0){cost+=100+ox*oy;hit=true;}
      }
      if(cost<best){best=cost;bx=cx;by=cy;blocked=hit;}
    }
    for(let step=0;step<4;step++){
      const u=dx+step*21,v=dy+step*21;
      for(const [a,b] of [[0,-v],[0,v],[-u,0],[u,0],[-u,-v],[u,-v],[-u,v],[u,v]]){
        consider(x+a,y+b);
        if(best===dy)break;
      }
      if(best<dy+21*(step+1))break;
    }
    // At small sizes a whole cluster of nearby candidates can be under
    // a frame. Try its edges before accepting an obscured instruction.
    if(blocked)for(const panel of occupied){
      if(panel.w<100||panel.h<30)continue;
      const u=(panel.w+w)/2+6,v=(panel.h+h)/2+6;
      if(Math.abs(x-panel.x)>u||Math.abs(y-panel.y)>v)continue;
      const cx=clamp(x,w/2+2,width-w/2-2),cy=clamp(y,h/2+2,height-h/2-2);
      consider(cx,panel.y-v);consider(cx,panel.y+v);
      consider(panel.x-u,cy);consider(panel.x+u,cy);
    }
  }
  const box={x:bx,y:by,w,h};
  if(visible)occupied.push(box);
  return {...box,tipX:clamp(x,bx-w/2+3,bx+w/2-3),tipY:clamp(y,by-h/2+3,by+h/2-3)};
}
