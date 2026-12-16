import * as T from "three";
import type {RenderItem} from "three/src/renderers/webgl/WebGLRenderLists.js";

type Region={start:number;count:number};
function region(item:RenderItem){
  return (item.group as unknown as Region|null)??item.geometry!.drawRange;
}
type Entry={
  object:T.Object3D;material:T.Material;geometry:T.BufferGeometry;transform:T.Matrix4;
  start:number;count:number;version:number;
  hidden:boolean;query?:WebGLQuery;
};

// A fixed shot can reuse GPU visibility, but actors, spell geometry and
// camera fades must never become occluders for a later replay instant.
// Only the unbroken opaque terrain / building prefix supplies depth.
export function gpuVisibility(renderer:T.WebGLRenderer,camera:T.Camera){
  const gl=renderer.getContext() as WebGL2RenderingContext;
  const target=gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
  const previous=new T.Matrix4(),projection=new T.Matrix4();
  const active:Entry[]=[];
  let stable=0,cursor=0,w=0,h=0;
  const viewport=new T.Vector4(),current=new T.Vector4();
  let previousTarget:T.WebGLRenderTarget|null=null;
  function clear(){
    for(const entry of active)if(entry.query)gl.deleteQuery(entry.query);
    stable=cursor=active.length=0;
  }
  function probe(item:RenderItem,entry:Entry,query:WebGLQuery){
    entry.query=query;
    // The test uses the same program, vertex transforms, depth function,
    // alpha test and MSAA target. It cannot change depth or color.
    const object=Object.create(item.object) as T.Object3D;
    const m=item.material;
    object.onBeforeRender=()=>{
      m.colorWrite=m.depthWrite=false;
      gl.beginQuery(target,query);
    };
    object.onAfterRender=()=>{
      gl.endQuery(target);
      m.colorWrite=m.depthWrite=true;
    };
    return {...item,object};
  }
  function compact(rows:RenderItem[]){
    const dest=renderer.getRenderTarget();
    if(renderer.getScissorTest()){clear();return;}
    renderer.getCurrentViewport(current);
    if(!current.equals(viewport)||!previous.equals(camera.matrixWorldInverse)||!projection.equals(camera.projectionMatrix)||
       dest!==previousTarget||w!==gl.drawingBufferWidth||h!==gl.drawingBufferHeight){
      clear();
      viewport.copy(current);
      previous.copy(camera.matrixWorldInverse);projection.copy(camera.projectionMatrix);
      previousTarget=dest;w=gl.drawingBufferWidth;h=gl.drawingBufferHeight;
      return;
    }
    let from=0;
    while(from<rows.length&&!rows[from].material.depthWrite)from++;
    let end=from;
    for(;end<rows.length;end++){
      const item=rows[end],g=item.geometry!,m=item.material;
      if(!g||!m.depthWrite||!m.colorWrite||!m.depthTest||m.depthFunc!==T.LessEqualDepth||
        !(g.hasAttribute("uvw")||(m as T.ShaderMaterial).defines?.MATERIAL!==undefined))break;
      const r=region(item),old=active[end-from],version=g.index?.version??0;
      if(!stable)active.push({object:item.object,transform:item.object.matrixWorld.clone(),geometry:g,material:m,start:r.start,count:r.count,version,hidden:false});
      else if(!old||old.object!==item.object||old.material!==m||old.geometry!==g||
        !old.transform.equals(item.object.matrixWorld)||old.start!==r.start||old.count!==r.count||old.version!==version){clear();return;}
    }
    if(end-from!==active.length){clear();return;}
    if(++stable<3||!active.length)return;
    for(const entry of active)if(entry.query&&gl.getQueryParameter(entry.query,gl.QUERY_RESULT_AVAILABLE)){
      // WebGL implementations return either a boolean or a GLuint.
      const result=gl.getQueryParameter(entry.query,gl.QUERY_RESULT);
      entry.hidden=result===false||result===0;
      gl.deleteQuery(entry.query);
      entry.query=undefined;
    }
    // Amortize queries across frames. No readback waits. Any untested or
    // inconclusive entry stays visible, including the first frame of a pan.
    const probes:RenderItem[]=[];
    for(let n=0;cursor<active.length&&n<24;cursor++,n++){
      const query=gl.createQuery();
      if(query)probes.push(probe(rows[from+cursor],active[cursor],query));
    }
    let out=from;
    for(let i=from;i<end;i++)if(!active[i-from].hidden)rows[out++]=rows[i];
    if(probes.length)rows.splice(out,end-out,...probes);
    else if(out!==end)rows.splice(out,end-out);
  }
  return {compact,dispose:clear};
}
