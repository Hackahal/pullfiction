import * as T from "three";

// Draw just the selected rig (including its animated equipment) into a
// depth mask. Reuse its real skin and alpha tests for the silhouette.
export function selectionOutline(renderer:T.WebGLRenderer){
  const depth=new T.DepthTexture(1,1,T.UnsignedIntType);
  const target=new T.WebGLRenderTarget(1,1,{depthTexture:depth,format:T.RedFormat});
  const size=new T.Vector2(),region=new T.Vector4(),tint=new T.Color(),origin=new T.Vector3();
  const uniforms={mask:{value:depth},screen:{value:size},region:{value:region},tint:{value:tint},
    worldDepth:{value:null as T.DepthTexture|null},composited:{value:false},widthPx:{value:2}};
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      uniform vec4 region;
      void main(){
        gl_Position=vec4(mix(region.xy,region.zw,position.xy+.5)*2.-1.,0.,1.);
      }`,
    fragmentShader:`
      uniform highp sampler2D mask,worldDepth;
      uniform vec3 tint;
      uniform vec2 screen;
      uniform bool composited;
      uniform float widthPx;
      void main(){
        vec2 uv=gl_FragCoord.xy/screen;
        if(texture2D(mask,uv).r<1.)discard;
        float z=1.,hits=0.;
        for(int i=0;i<12;i++){
          float a=float(i)*.523598776;
          vec2 offset=vec2(cos(a),sin(a))*widthPx/screen;
          float d=texture2D(mask,uv+offset).r;
          z=min(z,d);
          if(d<1.)hits+=1.;
        }
        if(z>=1.)discard;
        if(composited && z>texture2D(worldDepth,uv).r+.000001)discard;
        gl_FragDepth=z;
        gl_FragColor=vec4(tint,smoothstep(0.,4.,hits)*.98);
      }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(1,1),material);
  quad.frustumCulled=false;
  const flat=new T.OrthographicCamera();
  function draw(mesh:T.SkinnedMesh,camera:T.PerspectiveCamera,color:string,height:number,worldDepth?:T.DepthTexture){
    renderer.getDrawingBufferSize(size);
    const {x:w,y:h}=size;
    // A generous projected region keeps the edge pass cheap at raid zoom.
    origin.setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    const distance=-origin.z,radius=Math.max(4,height*2.5);
    if(distance+radius<=camera.near)return;
    const px=camera.projectionMatrix.elements[5]*h*.5;
    const centerX=w/2+origin.x*px/distance,centerY=h/2+origin.y*px/distance;
    const r=distance<=radius?Infinity:radius*(px+Math.max(Math.abs(centerX-w/2),Math.abs(centerY-h/2)))/(distance-radius)+8;
    const left=isFinite(r)?Math.max(0,Math.floor(centerX-r)):0,right=isFinite(r)?Math.min(w,Math.ceil(centerX+r)):w;
    const bottom=isFinite(r)?Math.max(0,Math.floor(centerY-r)):0,top=isFinite(r)?Math.min(h,Math.ceil(centerY+r)):h;
    if(left>=right||top<=bottom)return;
    region.set(left/w,bottom/h,right/w,top/h);
    target.setSize(w,h);
    target.scissor.set(Math.max(0,left-8),Math.max(0,bottom-8),right-left+16,top-bottom+16);
    target.scissorTest=true;
    tint.set(color).convertLinearToSRGB();
    uniforms.widthPx.value=Math.max(1.7,renderer.getPixelRatio()*1.85);
    uniforms.worldDepth.value=worldDepth??null;
    uniforms.composited.value=!!worldDepth;
    material.depthTest=!worldDepth;
    const auto=renderer.autoClear,reset=renderer.info.autoReset,prior=renderer.getRenderTarget();
    try{
      renderer.info.autoReset=false;renderer.autoClear=true;
      renderer.setRenderTarget(target);renderer.render(mesh,camera);
      renderer.setRenderTarget(prior);renderer.autoClear=false;
      renderer.render(quad,flat);
    }finally{
      renderer.setRenderTarget(prior);renderer.autoClear=auto;renderer.info.autoReset=reset;
    }
  }
  return {draw,prepare:()=>renderer.compileAsync(quad,flat,new T.Scene()),dispose(){quad.geometry.dispose();material.dispose();target.dispose();}};
}
