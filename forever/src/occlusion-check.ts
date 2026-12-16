import * as T from "three";
import { ambientOcclusion } from "./occlusion.ts";

// Browser-only regression fixture. Use the same MSAA target, depth resolve
// and compositor as playback. A planar receiver cannot occlude itself.
export function checkOcclusion(renderer:T.WebGLRenderer) {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(42,1,.12,65536);
  const ao=ambientOcclusion(renderer);
  const material=new T.ShaderMaterial({
    vertexShader:"void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:"void main(){gl_FragColor=vec4(vec3(.8),1.);}",
  });
  const wall=new T.Mesh(new T.PlaneGeometry(200,200),material);
  wall.rotation.set(.45,.7,0);
  wall.position.z=-6;
  const box=new T.Mesh(new T.BoxGeometry(1,1,1),material);
  scene.add(wall,box);
  const gl=renderer.getContext();
  const results:string[]=[];
  try {
    for (const [w,h] of [[1280,720],[1279,719],[2998,1208]]) {
      renderer.setSize(w,h,false);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      const pixels=new Uint8Array(w*h*4);
      function read() {
        ao.draw(scene,camera);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        if (gl.getError()!==gl.NO_ERROR) throw Error("AO readback failed");
      }
      function count(x0:number,x1:number,y0:number,y1:number) {
        let dark=0;
        for(let y=Math.ceil(y0*h);y<y1*h;y++) for(let x=Math.ceil(x0*w);x<x1*w;x++)
          if (pixels[4*(y*w+x)]<201) dark++;
        return dark;
      }
      box.visible=false;
      read();
      const planar=count(.25,.75,.2,.8);
      box.visible=true;
      box.position.set(0,0,-5.5);
      read();
      const contact=count(.25,.75,.2,.8);
      box.position.z=-3;
      read();
      const detached=count(.25,.75,.2,.8);
      const pass=!planar && !detached && contact>100;
      results.push(w+"×"+h+" "+(pass?"PASS":"FAIL")+" · sloped plane "+planar+
        " · detached "+detached+" · contact "+contact+" shaded pixels");
    }
    return results.join("\n");
  } finally {
    wall.geometry.dispose();
    box.geometry.dispose();
    material.dispose();
    ao.dispose();
  }
}
