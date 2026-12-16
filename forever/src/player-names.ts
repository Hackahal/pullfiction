import {WorldMaterial} from "./draw-distance.ts";
import * as T from "three";
import type {DrawnActor} from "./actors.ts";

type Glyph=[number,number,number,number,number,number,number];
export type NameFont={pitch:number;width:number;height:number;alpha:string;glyphs:Record<string,Glyph>;kern:Record<string,number>};
export type NameSeat={anchor:T.Vector3;pitch:number;half:number;top:number;bottom:number};
export const namePitch=(height:number)=>height>4?height/4*1.5*.2:.2;

// Match benilla-app/src/nameplates.rs build_name_mesh. Rows share one
// pitch, each centered on its ink bounds rather than its advance width.
export function nameQuads(font:NameFont,name:string,guild?:string){
  const lines=guild?[name,"<"+guild+">"]:[name];
  const quads:{x:number;y:number;w:number;h:number;u:number;v:number}[]=[];
  let half=0,top=0,bottom=Infinity;
  for(let i=0;i<lines.length;i++){
    const text=Array.from(lines[i].normalize("NFC"));
    let pen=0,left=Infinity,right=-Infinity;
    const start=quads.length;
    for(let j=0;j<text.length;j++){
      const ch=text[j],g=font.glyphs[ch]??font.glyphs["?"];
      if(!g)throw Error("Missing UNIT_NAME_FONT glyph "+ch);
      const [u,v,w,h,bearing,ascent,step]=g;
      if(w&&h){
        const x=pen+bearing,y=(lines.length-i)*font.pitch+ascent;
        left=Math.min(left,x);right=Math.max(right,x+w);
        top=Math.max(top,y);bottom=Math.min(bottom,y-h);
        quads.push({x,y,w,h,u,v});
      }
      pen+=step+(font.kern[ch+(text[j+1]??"")]??0);
    }
    half=Math.max(half,(right-left)/2);
    for(let j=start;j<quads.length;j++)quads[j].x-=(left+right)/2;
  }
  return {quads,half:half/font.pitch,top:top/font.pitch,bottom:bottom/font.pitch};
}

type NameActor=Pick<DrawnActor,"attachment"|"boundsHeight">&{
  mesh:Pick<T.Object3D,"scale"|"quaternion"|"position">;unit:Pick<DrawnActor["unit"],"id"|"type">
};
export function nameSeat(actor:NameActor,matrix:T.Matrix4,out:T.Vector3){
  const {mesh}=actor;
  // This callback runs before another copy of the same model can overwrite
  // the skin sampler. Combat geometry is local to the chapter origin.
  if(actor.attachment(18,matrix)){
    out.setFromMatrixPosition(matrix).multiply(mesh.scale).applyQuaternion(mesh.quaternion).add(mesh.position);
  }else{
    out.copy(mesh.position);
    out.z+=1.25*actor.boundsHeight*mesh.scale.z;
  }
  return namePitch(out.z-mesh.position.z);
}

function localSheet():NameFont{
  // esbuild resolves the local cache when it bundles the replay. Other
  // entry points (including a standalone plan) don't need a client font.
  try{return require("../private/unit-font.json") as NameFont;}
  catch{throw Error("Missing Forever unit font. Run tools/unit-font.py with the local client before opening a replay.");}
}

// One depth-tested batch, with layout and UVs built just once per chapter.
// Only attachment positions and world pitch change during playback.
const coverage=new WeakMap<NameFont,Uint8Array<ArrayBuffer>>();
export function playerNames(combat:T.Scene,actors:readonly {id:number;name:string;guild?:string}[],font=localSheet()){
  let data=coverage.get(font);
  if(!data){
    data=Uint8Array.from(atob(font.alpha),v=>v.charCodeAt(0));
    coverage.set(font,data);
  }
  const atlas=new T.DataTexture(data,font.width,font.height,T.RedFormat);
  atlas.magFilter=atlas.minFilter=T.LinearFilter;atlas.needsUpdate=true;
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  const ranges=new Map<number,{start:number;end:number;seat:NameSeat}>();
  for(const {id,name,guild} of actors){
    const start=positions.length/3;
    const {quads,half,top,bottom}=nameQuads(font,name,guild);
    for(const {x,y,w,h,u,v} of quads){
      const offset=positions.length/3;
      for(const [a,b] of [[0,0],[0,h],[w,h],[w,0]]){
        positions.push((x+a)/font.pitch,(y-b)/font.pitch,0);
        uv.push((u+a)/font.width,(v+b)/font.height);
      }
      indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
    }
    ranges.set(id,{start,end:positions.length/3,seat:{anchor:new T.Vector3(),pitch:0,half,top,bottom}});
  }
  const geo=new T.BufferGeometry();
  const anchors=new T.BufferAttribute(new Float32Array(positions.length/3*4),4).setUsage(T.DynamicDrawUsage);
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setAttribute("seat",anchors);geo.setIndex(indices);
  const material=new WorldMaterial({
    transparent:true,depthWrite:false,depthTest:true,toneMapped:false,
    uniforms:{sheet:{value:atlas}},
    vertexShader:`
      attribute vec4 seat;
      varying vec2 coord;
      void main(){
        coord=uv;
        vec4 p=modelViewMatrix*vec4(seat.xyz,1.);
        p.xy+=position.xy*seat.w;
        gl_Position=projectionMatrix*p;
      }`,
    // Benilla's unflagged group colour, RING_PARTY. Replays have no
    // observer PvP flags. Supply authored bytes directly to the world pass.
    fragmentShader:`
      uniform sampler2D sheet;
      varying vec2 coord;
      void main(){
        gl_FragColor=vec4(170./255.,170./255.,1.,texture2D(sheet,coord).r);
      }`
  });
  const mesh=new T.Mesh(geo,material);
  mesh.name="Player names";mesh.frustumCulled=false;mesh.renderOrder=10000;
  combat.add(mesh);
  const matrix=new T.Matrix4(),seats=new Map<number,NameSeat>();
  let selected=0;
  function begin(active:boolean,friendly:boolean,target:number){
    seats.clear();selected=target;
    mesh.visible=active&&friendly;
    if(mesh.visible){anchors.array.fill(0);anchors.needsUpdate=true;}
  }
  function add(actor:NameActor){
    const id=actor.unit.id;
    if(!mesh.visible||actor.unit.type!=="Player"||id===selected)return;
    const range=ranges.get(id);
    if(!range)return;
    const {start,end,seat}=range;
    seat.pitch=nameSeat(actor,matrix,seat.anchor);
    const {x,y,z}=seat.anchor;
    for(let i=start;i<end;i++)anchors.setXYZW(i,x,y,z,seat.pitch);
    seat.anchor.add(combat.position);seats.set(id,seat);
  }
  return {begin,add,seats};
}
