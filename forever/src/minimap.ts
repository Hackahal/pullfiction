import * as T from "three";
import type {combatStage} from "./game-graphics.ts";
import type {createRaidGPU} from "./webgpu-raid.ts";

export type MiniView={pixels:number;x:number;y:number;z:number;span:number};
export const miniSpan=90;
export function sameMini(a?:MiniView,b?:MiniView){
  return a===b||!!a&&!!b&&a.pixels===b.pixels&&a.span===b.span&&a.x===b.x&&a.y===b.y&&a.z===b.z;
}

// The terrain covers twice the panel on each axis. A camera pan only
// scrolls this cached image until the visible square reaches an edge.
export function miniFloor(view:MiniView,cached?:MiniView){
  const {pixels,x,y,z,span}=view;
  const keep=cached&&cached.pixels===pixels*2&&cached.span===span*2&&
    Math.max(Math.abs(x-cached.x),Math.abs(y-cached.y))<span*.5&&Math.abs(z-cached.z)<200;
  const floor=keep?cached:{pixels:pixels*2,x,y,z,span:span*2};
  return {floor,dx:(y-floor.y)/span,dy:(x-floor.x)/span};
}

// Keep combat animation, particles and actor placement on the main pass.
// Only a change of floor, framing, resolution or lighting requires a draw.
export function miniRenderer(canvas:OffscreenCanvas|HTMLCanvasElement,game:ReturnType<typeof combatStage>,
  renderer:T.WebGLRenderer,gpu?:Awaited<ReturnType<typeof createRaidGPU>>){
  const half=miniSpan/2;
  const camera=new T.OrthographicCamera(-half,half,half,-half,.1,1400);
  camera.up.set(1,0,0);
  const target=gpu?.mapTarget(canvas as OffscreenCanvas);
  const ink=target?undefined:canvas.getContext("2d") as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D;
  const viewport=new T.Vector4(),scissor=new T.Vector4();
  let prior:MiniView|undefined,mode="";
  function draw(view:MiniView|undefined,lighting:string){
    if(!view||sameMini(view,prior)&&mode===lighting)return;
    prior=view;mode=lighting;
    const {x,y,z,pixels}=view;
    if(camera.right!==view.span/2){
      camera.right=camera.top=view.span/2;camera.left=camera.bottom=-camera.right;
      camera.updateProjectionMatrix();
    }
    camera.position.set(x,y,z+600);camera.lookAt(x,y,z);camera.updateMatrixWorld();
    if(canvas.width!==pixels||canvas.height!==pixels)canvas.width=canvas.height=pixels;
    game.mapFloor(camera,scene=>{
      if(target){target.draw(scene,camera,pixels);return;}
      // Copy directly between canvases before the main pass clears the
      // drawing buffer. No pixel readback or change to the editor resolution.
      const source=renderer.domElement;
      const size=Math.min(source.width,source.height,pixels);
      const side=size/renderer.getPixelRatio(),test=renderer.getScissorTest();
      renderer.getViewport(viewport);renderer.getScissor(scissor);
      try{
        renderer.setViewport(0,0,side,side);renderer.setScissor(0,0,side,side);renderer.setScissorTest(true);
        renderer.render(scene,camera);
        ink!.drawImage(source,0,source.height-size,size,size,0,0,pixels,pixels);
      }finally{
        renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(test);
      }
    });
  }
  return {draw,dispose:()=>target?.dispose()};
}
