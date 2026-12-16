import type {Strategy,Point} from "./plan-document.ts";
import {outline,paintColor} from "./plan-ink.ts";

// North up, using the editor's footprints without sampling terrain height.
export function planPreview(doc:Strategy,step?:number){
  const show=step===undefined?undefined:doc.steps?.[step]?.layers;
  const marks=doc.layers.filter((_,i)=>!show||show.includes(i)).flatMap(l=>l.marks);
  if(!marks.length)return '<span class="noDrawing">No drawings</span>';
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  const paths=marks.slice(0,512).map(mark=>{
    const line=outline(mark,()=>mark.point[2]);
    const pts=line.points.filter((p):p is Point=>!!p);
    const stride=Math.max(1,Math.floor(pts.length/110));
    const points=pts.filter((_,i)=>i%stride===0||i===pts.length-1);
    for(const [x,y] of points){
      left=Math.min(left,-y);right=Math.max(right,-y);top=Math.min(top,-x);bottom=Math.max(bottom,-x);
    }
    return {mark,line,points};
  });
  const scale=Math.min(206/Math.max(3,right-left),106/Math.max(3,bottom-top));
  const xy=([x,y]:Point)=>[+(((-y-(right+left)/2)*scale)+120).toFixed(2),+(((-x-(top+bottom)/2)*scale)+68).toFixed(2)];
  const svg=paths.map(({mark,line,points})=>{
    if(!points.length)return "";
    const pts=points.map(xy),[x,y]=pts[0];
    const ink=paintColor(mark),c=/^#[0-9a-f]{6}$/i.test(ink)?ink:"#80e5d6";
    if(pts.length<2){
      const shape=mark.marker!=null?'<path d="M0 -5 5 0 0 5 -5 0Z"/>':'<circle r="3.6"/>';
      return '<g transform="translate('+x+' '+y+')" fill="'+c+'" stroke="#061419" stroke-width="1">'+shape+'</g>';
    }
    const dash=mark.dash==="dashed"?"5 3":mark.dash==="dotted"?"1 3":"none";
    const path='<path d="M'+pts.join(" ")+(line.closed?"Z":"")+'" stroke="'+c+'" stroke-width="1.6" stroke-dasharray="'+dash+'" fill="'+(line.closed&&mark.fill!=="clear"?c:"none")+'" fill-opacity=".19"/>';
    if(!line.head)return path;
    const [u,v]=pts.at(-1)!,[a,b]=pts.at(-2)!;
    return path+'<path transform="translate('+u+' '+v+') rotate('+Math.atan2(v-b,u-a)*180/Math.PI+')" d="M-7 -3 1 0 -7 3Z" fill="'+c+'"/>';
  }).join("");
  return '<svg viewBox="0 0 240 136" aria-label="2D plan overview" role="img" stroke-linecap="round" stroke-linejoin="round">'+svg+'</svg>';
}
