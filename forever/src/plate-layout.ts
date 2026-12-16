export type LabelAnchor={id:number;x:number;y:number;width:number;height:number;rank:number;hold?:{x:number;y:number}};
export type PlateBox=LabelAnchor&{left:number;top:number};
export type Obstacle=Pick<PlateBox,"left"|"top"|"width"|"height">;
type Offset={dx:number;dy:number};
const shifts=[[0,0],[0,-1],[0,1],[-.55,-1],[.55,-1],[-.55,1],[.55,1],[-1,0],[1,0],
  [0,-2],[0,2],[-1,-1],[1,-1],[-1,1],[1,1],[-.55,-2],[.55,-2],[-.55,2],[.55,2],[0,-3]];
/** Offset text only. Favor a previous legal offset over hopping back and
 * forth at a boundary. A crowded label yields to a more important subject. */
export function arrangePlates(items:LabelAnchor[],width:number,height:number,prior:Map<number,Offset>,obstacles:readonly Obstacle[]=[]){
  const boxes:PlateBox[]=[];
  items.sort((a,b)=>a.rank-b.rank||a.id-b.id);
  for(const item of items){
    const {id,x,y,width:w,height:h}=item;
    const old=prior.get(id);
    const originX=Math.round(x-w/2),originY=Math.round(y-h);
    let winner:PlateBox|undefined,score=Infinity;
    function consider(x0:number,y0:number){
      const left=Math.round(Math.max(4,Math.min(width-w-4,x0)));
      const top=Math.round(Math.max(45,Math.min(height-h-4,y0)));
      const ox=left-originX,oy=top-originY;
      const penalty=old&&(ox||oy)?Math.min(420,((ox-old.dx)**2+(oy-old.dy)**2)*2):0;
      const hold=item.hold;
      const miss=hold&&(hold.x<left||hold.x>left+w||hold.y<top||hold.y>top+h);
      const cost=ox*ox+oy*oy+penalty+(miss?30000:0);
      if(cost>=score)return;
      for(const b of obstacles)if(left<b.left+b.width+4&&b.left<left+w+4&&top<b.top+b.height+4&&b.top<top+h+4)return;
      for(const b of boxes)if(left<b.left+b.width+3&&b.left<left+w+3&&top<b.top+b.height+2&&b.top<top+h+2)return;
      score=cost;winner={...item,left,top};
    }
    if(item.hold&&old)consider(originX+old.dx,originY+old.dy);
    for(const [dx,dy] of shifts){
      consider(originX+dx*(w+5),originY+dy*(h+4));
      if(!score)break;
    }
    // When the subject is partially covered, hug the closest free edge.
    if(score>0)for(const b of obstacles){
      if(originX>b.left+b.width+4||originX+w<b.left-4||originY>b.top+b.height+4||originY+h<b.top-4)continue;
      const limit=item.rank<3?175:70;
      for(const side of [b.left-w-5,b.left+b.width+5])if(Math.abs(side-originX)<limit)consider(side,originY);
      for(const side of [b.top-h-5,b.top+b.height+5])if(Math.abs(side-originY)<limit)consider(originX,side);
    }
    if(!winner){prior.delete(id);continue;}
    boxes.push(winner);
    prior.set(id,{dx:winner.left-originX,dy:winner.top-originY});
  }
  return boxes;
}
