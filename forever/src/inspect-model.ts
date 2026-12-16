import * as T from "three";
import {readSkin} from "./skin.ts";
import {modelKey} from "./model-assets.ts";
import type {Reader,Scene} from "./scene.ts";
import type {Textures} from "./texture.ts";

type Portrait={instance:number;mirror:boolean;compact:boolean};
type Surface=Portrait&{visible:boolean};
export type InspectModel=(id:number,canvas:HTMLCanvasElement,portrait?:Portrait)=>()=>void;

// Keep portrait compositing on the GPU. Reading the main render target back
// (even via a PBO) can drain all queued raid draws when the driver maps it.
// Share one scratch canvas across pulls, faces and the inspect window.
const studios=new WeakMap<T.WebGLRenderer,T.WebGLRenderer>();
function studio(owner:T.WebGLRenderer){
  let gpu=studios.get(owner);
  if(!gpu){
    gpu=new T.WebGLRenderer({alpha:true,antialias:true,premultipliedAlpha:false});
    gpu.debug.onShaderError=owner.debug.onShaderError;
    studios.set(owner,gpu);
  }
  return gpu;
}

// Inspect the base appearance even during a shapeshift, death or replay seek.
// The portrait owns its skeletons and materials. Replay textures are shared.
export function inspectModel(renderer:T.WebGLRenderer,data:Scene,read:Reader,textures:Textures,dedicated=false):InspectModel{
  // The boss overview and target may show the same actor. Share a pose,
  // render and canvas copy for every copy with the same facing.
  const pool=new Map<string,{surfaces:Map<HTMLCanvasElement,Surface>;dispose:()=>void}>();
  const watched=new Map<Element,Surface>();
  const visibility=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const surface=watched.get(entry.target);
      if(surface)surface.visible=entry.isIntersecting;
    }
  });
  return (id,canvas,portrait)=>{
    if(!portrait)return startModel(id,canvas);
    const key=[id,portrait.instance,portrait.mirror].join("/");
    const surface={...portrait,visible:true};
    let entry=pool.get(key);
    if(!entry){
      const surfaces=new Map([[canvas,surface]]);
      entry={surfaces,dispose:startModel(id,canvas,portrait,surfaces)};
      pool.set(key,entry);
    }else entry.surfaces.set(canvas,surface);
    watched.set(canvas,surface);visibility.observe(canvas);
    return ()=>{
      watched.delete(canvas);visibility.unobserve(canvas);
      entry.surfaces.delete(canvas);
      if(!entry.surfaces.size){pool.delete(key);entry.dispose();}
    };
  };
  function startModel(id:number,canvas:HTMLCanvasElement,portrait?:Portrait,surfaces?:Map<HTMLCanvasElement,Surface>){
    const unit=data.units.find(u=>u.id===id&&(portrait?u.instance===portrait.instance:u.type==="Player"));
    const base=unit&&data.appearances.find(a=>a.id===id&&a.instance===unit.instance)?.base;
    if(!base)throw Error("No replay model for this player");
    const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,100);
    camera.up.set(0,0,1);
    const gpu=dedicated?renderer:studio(renderer);
    let raf=0,stopped=false,observer:ResizeObserver|undefined;
    function dispose(){
      stopped=true;cancelAnimationFrame(raf);observer?.disconnect();
      canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onpointercancel=null;
      canvas.ondblclick=canvas.onwheel=canvas.onkeydown=null;
      gpu.renderLists.dispose();
      scene.traverse(m=>{
        if(!(m instanceof T.SkinnedMesh))return;
        m.skeleton.dispose();m.geometry.dispose();
        for(const mat of Array.isArray(m.material)?m.material:[m.material])mat.dispose();
      });
      scene.clear();
    }
    try{
      const rig=readSkin(read(modelKey(base))).spawn(base,textures);
      if(!rig)throw Error("Character mesh unavailable");
      const mesh=rig.mesh;
      scene.add(mesh);
      const parts=base.equipment??[],melee=parts.some(p=>p.weapon==="melee");
      const accessories=parts.filter(p=>portrait?!p.weapon:p.weapon!=="ranged"||!melee).map(part=>{
        const child=readSkin(read(modelKey(part))).spawn({...part,scale:1},textures);
        if(!child)throw Error("Equipment mesh unavailable");
        child.mesh.matrixAutoUpdate=false;mesh.add(child.mesh);
        return {part,child};
      });
      scene.traverse(obj=>{
        if(!(obj instanceof T.SkinnedMesh))return;
        for(const m of obj.material as T.ShaderMaterial[]){
          // Local portrait light stays consistent across the in-world day cycle.
          m.uniforms.fullbright={value:false};
          m.uniforms.sunDirection={value:new T.Vector3(.85,-.35,.65).normalize()};
          m.uniforms.ambient={value:new T.Vector3(.55,.57,.64)};
          m.uniforms.diffuse={value:new T.Vector3(.83,.79,.69)};
        }
      });
      const relative=new T.Quaternion(),orientation=new T.Matrix4(),rotation=new T.Quaternion();
      const initialYaw=portrait?(portrait.mirror?-.4:.4):-.28;
      let yaw=initialYaw,zoom=1;
      function pose(elapsed:number){
        mesh.rotation.z=yaw;
        relative.copy(mesh.quaternion).invert().multiply(camera.quaternion);
        if(!rig!.animate(0,elapsed,elapsed,relative))throw Error("Standing animation unavailable");
        for(const {part,child} of accessories){
          const m=child.mesh.matrix;
          if(!rig!.attachment(part.attachment,m))throw Error("Equipment attachment unavailable");
          child.mesh.matrixWorldNeedsUpdate=true;
          rotation.setFromRotationMatrix(orientation.extractRotation(m)).invert().multiply(relative);
          if(!child.animate(0,elapsed,elapsed,rotation))throw Error("Equipment pose unavailable");
        }
        scene.updateMatrixWorld(true);
      }
      camera.position.set(12,0,0);camera.lookAt(0,0,0);
      const start=performance.now(),initialPose=400;
      pose(initialPose);
      // Only count vertices used by visible geosets. Unused hairstyles and
      // alternative bodies in the same model can have very different bounds.
      const bounds=new T.Box3(),point=new T.Vector3();
      scene.traverse(m=>{
        if(!(m instanceof T.SkinnedMesh))return;
        const g=m.geometry,index=g.index!,seen=new Set<number>();
        for(const group of g.groups){
          if(!m.material[group.materialIndex??0].visible)continue;
          for(let i=group.start;i<group.start+group.count;i++){
            const v=index.getX(i);if(seen.has(v))continue;
            seen.add(v);m.getVertexPosition(v,point).applyMatrix4(m.matrixWorld);
            bounds.expandByPoint(point);
          }
        }
      });
      if(bounds.isEmpty())throw Error("Character bounds unavailable");
      const height=bounds.max.z-bounds.min.z;
      const helm=portrait&&rig.attachment(11,new T.Matrix4());
      const head=helm&&new T.Vector3().setFromMatrixPosition(helm).applyMatrix4(mesh.matrixWorld);
      if(portrait){
        camera.position.x=Math.max(12,bounds.max.x+5);
        camera.far=Math.max(100,camera.position.x-bounds.min.x+5);
      }
      // The camera looks along -X. Frame the opening pose once in Y/Z and
      // rotate around the character's origin, even if a staff swings out of view.
      const left=bounds.min.y,right=bounds.max.y;
      let w=0,h=0,fit=true,next=0;
      function fitCamera(w:number,h:number){
        if(portrait){
          const anchored=head&&head.z>bounds.min.z+height*.4;
          const player=unit!.type==="Player";
          const half=height*(anchored?(player ? .21 : .17):(player ? .245 : .36));
          camera.top=half;camera.bottom=-half;camera.right=half*w/h;camera.left=-camera.right;
          camera.position.y=anchored?head.y:0;
          camera.position.z=anchored?head.z-.28*half:bounds.max.z-half*.88;
          camera.updateProjectionMatrix();
          return;
        }
        const half=Math.max(height*.56,(right-left)*.54*h/w)/zoom;
        camera.top=half;camera.bottom=-half;camera.right=half*w/h;camera.left=-camera.right;
        camera.position.y=T.MathUtils.clamp(0,right-camera.right*.94,left+camera.right*.94);
        if(zoom>1)camera.position.y=0;
        camera.position.z=bounds.min.z+half*.87+height*Math.max(0,zoom-1)*.52;
        camera.updateProjectionMatrix();
      }
      function copy(surface:HTMLCanvasElement){
        if(surface.width!==w||surface.height!==h){
          surface.width=w;surface.height=h;
        }
        if(surfaces&&!surface.classList.contains("live"))surface.classList.add("live");
        const ctx=surface.getContext("2d")!;
        // CSS expects bottom-up pixels, just like the original render target.
        ctx.setTransform(1,0,0,-1,0,h);
        ctx.globalCompositeOperation="copy";
        ctx.drawImage(gpu.domElement,0,0);
      }
      function render(now:number){
        raf=0;
        if(stopped)return;
        if(!fit&&now<next-1){schedule();return;}
        if(fit){
          const ratio=Math.min(2,window.devicePixelRatio);
          w=portrait?144:Math.round(canvas.clientWidth*ratio);
          h=portrait?144:Math.round(canvas.clientHeight*ratio);
          if(!w||!h)return;
          fitCamera(w,h);fit=false;
        }
        let fps=surfaces?0:60;
        if(surfaces)for(const item of surfaces.values())if(item.visible)fps=Math.max(fps,item.compact?15:24);
        if(!fps){schedule();return;}
        const interval=1000/fps;
        next=Math.max(next+interval,now+interval-1);
        pose(initialPose+Math.max(0,now-start));
        if(gpu.domElement.width!==w||gpu.domElement.height!==h)gpu.setSize(w,h,false);
        gpu.render(scene,camera);
        if(surfaces){
          for(const [surface,options] of surfaces)if(options.visible)copy(surface);
        }else copy(canvas);
        schedule();
      }
      function schedule(){if(!raf&&!stopped)raf=requestAnimationFrame(render);}
      function adjust(){fit=true;next=0;schedule();}
      if(portrait){
        schedule();
        return dispose;
      }
      let anchor=0;
      canvas.onpointerdown=e=>{
        if(e.button)return;
        canvas.setPointerCapture(e.pointerId);anchor=e.clientX-yaw*90;
      };
      canvas.onpointermove=e=>{
        if(canvas.hasPointerCapture(e.pointerId))yaw=(e.clientX-anchor)/90;
      };
      function reset(){yaw=initialYaw;zoom=1;adjust();}
      canvas.ondblclick=reset;
      canvas.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.75,2.4);adjust();};
      canvas.onkeydown=e=>{
        if(e.key==="Home")reset();
        else if(e.key==="ArrowLeft"||e.key==="ArrowRight")yaw+=e.key==="ArrowLeft"?-.22:.22;
        else return;
        e.preventDefault();e.stopPropagation();
      };
      observer=new ResizeObserver(adjust);observer.observe(canvas);
      schedule();
      return dispose;
    }catch(error){dispose();throw error;}
  };
}
