import * as T from "three";
import {actorDepth} from "./actor-shadows.ts";
import {atmosphere,fogReach,volumeRows} from "./atmosphere.ts";
import {depthAtlas} from "./light-shadows.ts";
import {atlasGL,glWidth,glHeight,injection} from "./froxels.ts";
import {shadowShader} from "./shadow-shader.ts";

export const atmosphereGrid={value:null as T.Texture|null};

// WebGL2 has no compute pass. Pack consecutive slices into an 8x8 atlas
// and integrate in two blocks: prefixes within a row, then completed rows.
export function glFroxels(renderer:T.WebGLRenderer){
  const half=renderer.extensions.has("EXT_color_buffer_float")||renderer.extensions.has("EXT_color_buffer_half_float");
  const target=()=>new T.WebGLRenderTarget(glWidth*8,glHeight*8,{
    type:half?T.HalfFloatType:T.UnsignedByteType,depthBuffer:false,generateMipmaps:false
  });
  const history=[target(),target()],rows=target(),grid=target();
  const camera=new T.Camera(),geometry=new T.PlaneGeometry(2,2);
  const input={value:history[0].texture};
  const material=(body:string)=>new T.ShaderMaterial({
    uniforms:{history:input,volume:atmosphere,lightAtlas:depthAtlas,actorAtlas:actorDepth},
    vertexShader:"void main(){gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:`
      uniform highp sampler2D history;
      uniform vec4 volume[${volumeRows}];
      ${atlasGL}
      const float scaleCell=${half?"1.":"64."};
      ${body}`,
    depthWrite:false,depthTest:false
  });
  // Store raw coefficients separately from the integrated results to
  // avoid feeding foreground lighting back into the next frame.
  const fill=material(`
    ${shadowShader(false,true)}
    ${injection(false)}
    void main(){
      vec2 p=gl_FragCoord.xy/tileSize;
      gl_FragColor=inject(fract(p),dot(floor(p),vec2(1.,8.)))*scaleCell;
    }`);
  const prefix=material(`
    float distanceAt(float z){return ${fogReach}.*pow(z/63.,2.5);}
    void main(){
      vec2 p=gl_FragCoord.xy/tileSize;
      float first=floor(p.y)*8.;
      vec2 d=.5/tileSize;
      vec4 total=vec4(0.);
      for(int i=0;i<8;i++){
        if(float(i)>floor(p.x))break;
        float z=first+float(i);
        if(z<.5)continue;
        // Clamp each tap inside its tile to avoid leaking between slices.
        vec4 cell=(textureLod(history,atlasUV(fract(p)+d,z),0.)
          +textureLod(history,atlasUV(fract(p)-d,z),0.)
          +textureLod(history,atlasUV(fract(p)+vec2(d.x,-d.y),z),0.)
          +textureLod(history,atlasUV(fract(p)+vec2(-d.x,d.y),z),0.))*(.25/scaleCell);
        float opacity=1.-exp(-cell.w*(distanceAt(z)-distanceAt(z-1.)));
        total+=(1.-total.w)*vec4(cell.xyz*(opacity/max(cell.w,1e-8)),opacity);
      }
      gl_FragColor=total;
    }`);
  const finish=material(`
    void main(){
      vec2 p=gl_FragCoord.xy/tileSize;
      vec4 total=vec4(0.);
      for(int i=0;i<7;i++){
        if(float(i)>=floor(p.y))break;
        total+=(1.-total.w)*textureLod(history,atlasUV(fract(p),float(i)*8.+7.),0.);
      }
      gl_FragColor=total+(1.-total.w)*texelFetch(history,ivec2(gl_FragCoord.xy),0);
    }`);
  const quad=new T.Mesh(geometry,fill);
  quad.frustumCulled=false;
  let index=0;
  function pass(m:T.ShaderMaterial,src:T.WebGLRenderTarget,dst:T.WebGLRenderTarget){
    input.value=src.texture;
    quad.material=m;
    renderer.setRenderTarget(dst);
    renderer.render(quad,camera);
  }
  function render(){
    const prev=renderer.getRenderTarget();
    try{
      pass(fill,history[index],history[1-index]);
      index=1-index;
      pass(prefix,history[index],rows);
      pass(finish,rows,grid);
      atmosphereGrid.value=grid.texture;
    }finally{renderer.setRenderTarget(prev);}
  }
  function dispose(){
    if(atmosphereGrid.value===grid.texture)atmosphereGrid.value=null;
    for(const item of [...history,rows,grid,fill,prefix,finish,geometry])item.dispose();
  }
  return {render,dispose};
}
