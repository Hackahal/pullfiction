import type {Scene} from "./scene.ts";
type Point={x:number;y:number};

// The stage selector has already resolved stacked floors from the walkable
// surfaces under the raid. Empty planning rooms retain only those surfaces.
type Surface=Scene["floor"]&{level?:number};
type Stage=Pick<Scene,"groups"|"terrain">&{floor:Surface&{fallback?:Surface[]}};
export function mapInterior(scene:Stage){
  if(scene.terrain.length)return;
  const floor=scene.floor;
  const rooms=new Set(scene.groups.map(g=>g.placement.instance+":"+g.group));
  for(const {area} of [floor,...(floor.fallback??[])]){
    if(area==="terrain")return;
    if(/^\d+:\d+$/.test(area))rooms.add(area);
  }
  return rooms.size?rooms:undefined;
}

// Several floors can share a single building group. Leave headroom for
// stairs and the highest adjoining landing, independent of pan and zoom.
export function mapCeiling(floor:Stage["floor"]){
  let level=floor.level;
  for(const part of floor.fallback??[])if(part.level!==undefined)
    level=Math.max(level??-Infinity,part.level);
  return level===undefined?undefined:level+12;
}

// Keep the cached frustum result intact for the next 3D frame.
export function mapLayers<T extends {visible:boolean}>(){
  const layers=new Map<T,string>(),hidden:T[]=[];
  return {
    add:(object:T,room="terrain")=>layers.set(object,room),
    draw(interior:ReadonlySet<string>|undefined,render:()=>void){
      if(!interior)return render();
      for(const [object,room] of layers)if(object.visible&&!interior.has(room)){
        hidden.push(object);object.visible=false;
      }
      try{render();}
      finally{for(const object of hidden)object.visible=true;hidden.length=0;}
    }
  };
}

// The same order governs painting and pointer picking. Never displace
// a stacked unit from its combat position to make room for an icon.
export function mapRank(u:{enemy:boolean;boss:boolean;player:boolean;selected:boolean;finding:boolean;marked:boolean;dead:boolean}){
  return (u.boss?30:u.enemy?20:u.player?10:0)+(u.selected?5:u.finding?4:u.marked?3:u.dead?0:1);
}

// Keep the bars tied to portrait size even when a spell or unit has a long name.
export function mapPlate(radius:number,health:boolean,cast:boolean,compact:boolean){
  const width=Math.round(radius*2)+8;
  const hpHeight=health?3:0,castHeight=cast?5:0;
  const castY=hpHeight+(health&&cast?2:0);
  const bars=castY+castHeight;
  return {width,hpHeight,castHeight,castY,bars,height:bars+(compact?0:16+(cast?16:0))};
}

// Some prepared busts (especially ground-level creatures) sit entirely
// outside the center of the circular mask. Reframe those once on decode.
export function portraitCrop(bytes:Uint8ClampedArray,size:number){
  let l=size,t=size,r=-1,b=-1;
  for(let i=0;i<size*size;i++)if(bytes[i*4+3]){
    const x=i%size,y=Math.floor(i/size);
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  if(r<0||Math.max(Math.abs(l+r+1-size),Math.abs(t+b+1-size))<size*.45)return;
  const side=Math.ceil(Math.max(size*.5,Math.min(size,Math.max(r-l+1,b-t+1),Math.min(r-l+1,b-t+1)*1.8)));
  return {size:side,x:Math.round((side-l-r-1)/2),y:Math.round((side-t-b-1)/2)};
}

// X points north. A yard must always have the same size on either axis.
export function fitMap(points:Point[],width:number,height:number){
  if(!points.length)return;
  let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity;
  for(const p of points){
    left=Math.min(left,p.y);right=Math.max(right,p.y);
    top=Math.max(top,p.x);bottom=Math.min(bottom,p.x);
  }
  const aspect=Math.max(1,width/Math.max(1,height));
  return {x:(top+bottom)/2,y:(right+left)/2,
    span:Math.min(800,Math.max(48,(top-bottom+10)*1.17,(right-left+14)*1.17/aspect))};
}

export function gridStep(scale:number){
  return [1,2,5,10,20,50,100,200].find(n=>n*scale>=38)??200;
}
