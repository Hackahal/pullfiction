import type {FogBox} from "./environment.ts";
import {Matrix4,Quaternion,Vector3, type PerspectiveCamera} from "three";
import {daylightChroma,daylightPalette,lighting} from "./lighting.ts";
import {graphics} from "./graphics.ts";
import type {Visual} from "./spell-visuals.ts";

export type Lamp={position:Vector3;color:Vector3;radius:number;ground?:number;start?:number;baked?:boolean;spot?:{direction:Vector3;inner:number;outer:number}};
export const limit=12;
// Spell spill is a secondary accent. Preserve the authored particle, beam
// and room intensities, even when many casts land on the same target.
export const spellSpill=.24;
export const shadowBase=3+2*limit;
export const fixedLimit=3;
export const movingBase=shadowBase+4;
export const coneBase=movingBase+4*(1+6*fixedLimit)+3;
export const solarRow=coneBase+2*limit;
export const fogBase=solarRow+2,fogLimit=6;
export const gridBase=fogBase+fogLimit*4;
const surfaceBase=gridBase+8;
export const tuningBase=surfaceBase+2;
export const airBase=tuningBase+2,paletteRow=airBase+5,probeBase=paletteRow+1;
export const volumeRows=probeBase+1+16*16;
export const fogReach=420; // longest segment evaluated by the sky shaders


// Pack camera-relative lights once per rendered frame, independent of the
// number of materials. Positive depth matches the interpolated sight vector.
export class Atmosphere {
  value=new Float32Array(volumeRows*4);
  private haze=new Vector3();
  outdoor?:{ambient:Vector3;direct:Vector3;sky?:Vector3;weight:number;clear:number};
  air?:Float32Array;
  grading=0;
  enabled=false;
  private origin=new Vector3();
  private pool:Lamp[]=[];
  readonly focus=new Vector3();
  readonly fixed:Lamp[]=[];
  private floor=0;
  private count=0;
  private eye=new Vector3();
  private selected=Array.from({length:limit},()=>({
    position:new Vector3(),color:new Vector3(),radius:0,score:0,ground:0,room:undefined as Lamp|undefined
  }));

  begin(enabled:boolean,origin:readonly number[],floor=origin[2]){
    this.enabled=enabled;
    this.air=undefined;
    this.grading=0;
    this.outdoor=undefined;
    if(!enabled)this.previousCamera=undefined;
    this.origin.fromArray(origin);
    this.floor=floor;
    this.count=0;
    this.fixed.length=0;
    this.value[3]=0;
    this.value.fill(0,solarRow*4);
  }

  private local=new Matrix4();
  private rotation=new Quaternion();
  private relative=new Vector3();
  private nearby:{fog:FogBox;distance:number}[]=[];
  fog(camera:PerspectiveCamera,boxes:readonly FogBox[]){
    if(!this.enabled)return;
    this.value.fill(0,fogBase*4);
    const nearby=this.nearby;
    nearby.length=0;
    for(const fog of boxes){
      // Rank by the closest point on the oriented box. Circumscribed
      // spheres let distant, wide layers displace the local mist.
      this.rotation.fromArray(fog.rotation).normalize().invert();
      const p=this.relative.fromArray(fog.position).sub(camera.position).applyQuaternion(this.rotation);
      const [x,y,z]=fog.extent;
      const distance=Math.hypot(Math.max(0,Math.abs(p.x)-x),Math.max(0,Math.abs(p.y)-y),Math.max(0,Math.abs(p.z)-z));
      if(distance<Math.max(fogReach,camera.far)&&fog.density>0)nearby.push({fog,distance});
    }
    // When inside several layers prefer localized volumes over broad ones.
    nearby.sort((a,b)=>a.distance-b.distance||Math.hypot(...a.fog.extent)-Math.hypot(...b.fog.extent));
    for(let i=0;i<Math.min(nearby.length,fogLimit);i++){
      const {fog}=nearby[i],at=(fogBase+i*4)*4;
      this.rotation.fromArray(fog.rotation).normalize().invert();
      const p=this.relative.fromArray(fog.position).negate().add(camera.position).applyQuaternion(this.rotation);
      const e=this.local.makeRotationFromQuaternion(this.rotation).multiply(camera.matrixWorld).elements;
      for(let j=0;j<3;j++){
        const s=1/fog.extent[j],k=at+j*4;
        this.value[k]=e[j]*s;this.value[k+1]=e[j+4]*s;this.value[k+2]=-e[j+8]*s;
        this.value[k+3]=p.getComponent(j)*s;
      }
      this.value.set(fog.color,at+12);this.value[at+15]=fog.density;
    }
  }

  private beamPoint=new Vector3();
  beam(from:Vector3,to:Vector3,tint:Vector3,age:number,remaining:number){
    const energy=.52*Math.min(1,age/60,remaining/90);
    const count=Math.min(4,Math.ceil(from.distanceTo(to)/7));
    for(let i=0;i<count;i++){
      this.add(this.beamPoint.lerpVectors(from,to,(i+.5)/count),tint,energy,6);
    }
  }

  spell(v:Visual,t:number,p:Vector3,tint:Vector3){
    if(!this.enabled||v.missile?.ranged||v.roll?.dust||v.orb?.shadow)return;
    const ground=v.plantedAt!==undefined;
    const duration=v.end-v.start;
    const fade=Math.min(1,(t-v.start)/Math.min(100,duration*.3),(v.end-t)/Math.min(220,duration*.4));
    const energy=fade*(v.alpha??1)*(ground?1.1:v.missile||v.orb?1:duration>3000 ? .28 : .68);
    this.add(p,tint,energy,ground?10:v.missile||v.orb?7:5,ground?1.2:0,ground&&duration>1000?Math.min(1,duration/3000):0);
  }

  private add(p:Vector3,tint:Vector3,energy:number,radius:number,lift=0,ground=0){
    if(!(energy>0)||!this.enabled)return;
    const lamp=this.pool[this.count]??={position:new Vector3(),color:new Vector3(),radius:0};
    this.count++;
    lamp.position.copy(p).add(this.origin);
    lamp.position.z+=lift;
    lamp.ground=ground;
    lamp.radius=radius*1.12;
    // Preserve hue in overlapping effects by suppressing near-white fringes.
    lamp.color.copy(tint).multiply(tint).multiplyScalar(energy);
  }

  private previousView=new Matrix4();
  private previousCamera?:PerspectiveCamera;
  private previousTime=-1;
  private previousPosition=new Vector3();
  private previousSun=new Vector3();
  private previousScale=new Vector3();
  private temporalFrame=0;

  // Reproject local scattering, never the already integrated ray. Build the
  // relative transform in double precision before truncating to GPU floats.
  private grid(camera:PerspectiveCamera,t:number){
    const base=gridBase*4,a=this.value,proj=camera.projectionMatrix.elements;
    const dt=t-this.previousTime,sun=lighting.sunDirection.value;
    const relative=this.local.multiplyMatrices(this.previousView,camera.matrixWorld);
    const valid=camera===this.previousCamera&&dt>0&&dt<=150&&relative.elements[10]>.9&&
      this.previousPosition.distanceToSquared(camera.position)<100&&this.previousSun.dot(sun)>.999;
    if(!valid)this.temporalFrame=0;
    else this.temporalFrame=(this.temporalFrame+1)%64;
    a[base]=proj[0];a[base+1]=proj[5];
    const stability=Math.min(1,Math.max(0,(relative.elements[10]-.9)*10));
    a[base+2]=valid?Math.min(.88,Math.exp(-dt/115))*stability:0;
    a[base+3]=this.temporalFrame;
    camera.position.toArray(a,base+4);a[base+7]=t*.001;
    this.previousScale.toArray(a,base+8);
    a[base+10]=this.outdoor?.weight??0;
    a[base+11]=(this.outdoor?.clear??0)*a[base+10];
    lighting.fog.value.toArray(a,base+12);
    relative.scale(this.relative.set(1,1,-1)).toArray(a,base+16);
    this.previousScale.set(proj[0],proj[5],0);
    this.previousView.copy(camera.matrixWorldInverse);
    this.previousPosition.copy(camera.position);
    this.previousSun.copy(sun);
    this.previousTime=t;
    this.previousCamera=camera;
  }

  pack(camera:PerspectiveCamera,lamps:readonly Lamp[],focus=this.origin,t=0){
    if(!this.enabled)return;
    this.focus.copy(focus);
    this.grid(camera,t);
    const a=this.value,m=camera.matrixWorldInverse,e=m.elements;
    a[0]=e[8];a[1]=e[9];a[2]=-e[10];a[3]=1;
    this.eye.copy(lighting.sunDirection.value).transformDirection(m).toArray(a,4);
    a[6]*=-1;
    a[7]=camera.position.z-this.floor;
    (this.outdoor?.direct??lighting.diffuse.value).toArray(a,8);
    (this.outdoor?.ambient??lighting.ambient.value).toArray(a,(solarRow+1)*4);
    lighting.ambient.value.toArray(a,surfaceBase*4);
    a[surfaceBase*4+3]=this.outdoor?this.outdoor.weight*daylightChroma(this.outdoor.ambient,this.outdoor.direct):0;
    lighting.diffuse.value.toArray(a,(surfaceBase+1)*4);
    const g=graphics,k=tuningBase*4;
    a[k]=g.shadows/100;a[k+1]=g.actors/100;a[k+2]=g.softness/100;a[k+3]=g.colour/100;
    a[k+4]=g.fog/100;a[k+5]=g.mist/100;a[k+6]=g.shafts*g.sunlight/10000;a[k+7]=g.drift/100;
    if(this.outdoor){
      const {ambient,direct,sky,weight,clear}=this.outdoor;
      a[paletteRow*4+3]=daylightPalette(ambient,direct,sky??ambient,weight,clear,this.haze);
      this.haze.toArray(a,paletteRow*4);
    }
    if(this.air)a.set(this.air,airBase*4);
    else a[airBase*4+11]=1;
    a[(surfaceBase+1)*4+3]=graphics.detail/100;
    const slope=1/camera.projectionMatrix.elements[5];
    let n=0,reserved=0;
    const list=this.selected;
    for(let i=-lamps.length;i<this.count;i++){
      if(i===0)reserved=Math.min(n,fixedLimit);
      const lamp=i<0?lamps[-1-i]:this.pool[i],r=lamp.radius,c=lamp.color;
      const p=this.eye.copy(lamp.position).applyMatrix4(m);
      p.z*=-1;
      if(p.z < -r||p.z>camera.far+r||Math.abs(p.y)>p.z*slope+r*1.5||
        Math.abs(p.x)>p.z*slope*camera.aspect+r*(1+slope*camera.aspect))continue;
      // Static points already contribute to baked room lighting.
      const peak=Math.max(c.x,c.y,c.z);
      const chroma=peak-Math.min(c.x,c.y,c.z);
      const score=(peak+.6*chroma)*r*(i<0 ? .25 : 1)/(12+p.length());

      // Keep the strongest stationary lights in the first slots even when
      // dozens of short-lived casts overlap the same room.
      if(peak<=0||n===limit&&score<=list[n-1].score)continue;
      // Co-located kits often use several models for a single burst.
      let k=reserved;
      while(k<n){
        const other=list[k],d2=other.position.distanceToSquared(p);
        if(d2<.16||d2<4&&other.color.dot(c)>.88*Math.sqrt(other.color.lengthSq()*c.lengthSq()))break;
        k++;
      }
      if(k<n&&list[k].score>=score)continue;
      if(k===limit)k--;
      else if(k===n)n++;
      const item=list[k];
      while(k>reserved&&list[k-1].score<score){list[k]=list[k-1];k--;}
      list[k]=item;
      item.position.copy(p);item.color.copy(c);item.radius=r;item.score=score;item.ground=lamp.ground??0;item.room=i<0?lamp:undefined;
    }
    this.fixed.length=0;
    a[11]=n;
    for(let i=0;i<n;i++){
      const l=list[i],offset=12+8*i;
      l.position.toArray(a,offset);a[offset+3]=l.radius;
      const strength=l.room?graphics.lamps/100:spellSpill*(graphics.spells/100);
      a[offset+4]=l.color.x*strength;
      a[offset+5]=l.color.y*strength;
      a[offset+6]=l.color.z*strength;
      a[offset+7]=l.room?1:0;
      if(l.room&&i<fixedLimit)this.fixed.push(l.room);
      const spot=l.room?.spot,cone=(coneBase+i*2)*4;
      a[cone+7]=l.ground;
      a[cone+5]=l.room?.start??0;
      a[cone+6]=l.room?.baked?1:0;
      if(spot){
        this.eye.copy(spot.direction).transformDirection(m).toArray(a,cone);
        a[cone+2]*=-1;
        a[cone+3]=spot.inner;
        a[cone+4]=spot.outer;
      }else a[cone+3]=2;
    }
  }
}
export const atmosphere=new Atmosphere();

// The terrain texture is still unlit here. Estimate the amount of green
// ground cover before the sun turns yellow-green pixels into brown ones.
// Preserve the original material hue by adding a neutral diffuse component.
export function terrainDaylight(gpu:boolean){
  const v=gpu?"vec3f":"vec3",f=gpu?"let":"float",q=gpu?"let":"vec3";
  const tint=gpu?"i.b.rgb":"colorScale";
  return `
    ${f} leaf=smoothstep(.01,.19,(rgb.g-rgb.r)/max(.04,rgb.g));
    ${q} lightingRGB=${tint};
    ${f} brightness=dot(lightingRGB,${v}(.2126,.7152,.0722));
    rgb*=mix(lightingRGB,${v}(brightness),leaf*volume[${paletteRow}].w*.84);
  `;
}

// Direct surface lighting is evaluated at full resolution. Scattering and
// extinction are integrated in the froxel pass and sampled after range fade.
export function volumeShader(gpu:boolean,d:Record<string,unknown>,solid:boolean){
  const receives=solid&&!d.UNLIT&&!d.M2_UNLIT&&
    (d.BATCH_ACTOR||d.MATERIAL!==undefined||d.OP!==undefined||d.BAKED_MASK!==undefined||d.PATH!==undefined);
  const f=gpu?"let":"float",v=gpu?"let":"vec3",vec=gpu?"vec3f":"vec3";
  const sum=gpu?"var":"vec3",idx=gpu?"var":"int";
  if(!receives)return "";
  const p=gpu?"i.sight":"sight",rgb=gpu?"lit":"gl_FragColor.rgb";
  // Actor materials already interpolate the skinned world normal. Convert
  // it to the same positive-depth eye space as sight and the light vectors.
  // Leave instanced foliage on its two-sided geometric lighting path.
  const actor=d.BATCH_ACTOR||d.M2_SURFACE&&!d.DOODAD_INSTANCES;
  const normal=actor?`
      ${v} skinnedV=(${gpu?"linear(u.view)*i.b.xyz":"mat3(viewMatrix)*m2Normal"})*${vec}(1.,1.,-1.);
      ${v} normalV=skinnedV/sqrt(max(dot(skinnedV,skinnedV),1e-20));
      ${f} muSun=dot(normalV,volume[1].xyz);
      ${f} sunFacing=max(0.,(4./17.)*(.375+muSun*(2.+1.875*muSun)));`:`
      ${v} normalV=face*(-sign(dot(face,ray))/sqrt(max(dot(face,face),1e-24)));
      ${f} sunFacing=max(0.,dot(normalV,volume[1].xyz));`;
  return `
    if(volume[0].w>0. && r>.001){
      ${v} ray=${p}/r;
      ${normal}
      // Offset along the surface normal to keep grazing light from
      // sampling the receiver itself through the filter footprint.
      ${f} sunLit=sunVisibility(${p}+normalV*(.16*(1.-sunFacing)),.075);
      ${f} actorLit=actorVisibility(${p}+normalV*.04,0,.035);
      ${gpu?"var":"float"} blocked=0.;
      ${sum} irradiance=${vec}(0.);
      for(${idx} j=0;j<${limit};j++){
        if(${gpu?"f32":"float"}(j)>=volume[2].w){break;}
        ${gpu?"let":"vec4"} bulb=volume[3+j*2];
        ${gpu?"let":"vec4"} energy=volume[4+j*2];
        ${v} delta=bulb.xyz-${p};
        ${f} dist2=dot(delta,delta);
        if(dist2>=bulb.w*bulb.w){continue;}
        ${gpu?"let":"vec4"} spot=volume[${coneBase}+2*j];
        ${f} outerCos=volume[${coneBase+1}+2*j].x;
        ${f} start=volume[${coneBase+1}+2*j].y;
        ${f} falloff=mix(max(0.,1.-dist2/(bulb.w*bulb.w)),
          clamp((bulb.w-sqrt(dist2))/max(.001,bulb.w-start),0.,1.),energy.w);
        ${f} facing=max(0.,dot(normalV,delta)/sqrt(dist2+.12));
        ${f} soft=falloff*falloff*(3.-2.*falloff);
        ${gpu?"var":"float"} cone=1.;
        if(spot.w<=1.){cone=smoothstep(outerCos,spot.w,dot(-delta,spot.xyz)/max(.001,sqrt(dist2)));}
        ${gpu?"var":"float"} visibility=1.;
        if(j<${fixedLimit}&&energy.w>.5&&falloff>0.){
          visibility=actorVisibility(${p}+normalV*.04,1+j*6+cubeSide(-delta),.045);
          ${d.LOCAL_LIGHTS?`if(volume[${coneBase+1}+2*j].z>0.){blocked=max(blocked,(1.-visibility)*cone*falloff*falloff*max(energy.x,max(energy.y,energy.z)));}`:""}
        }
        irradiance+=energy.xyz*(visibility*cone*mix(soft*soft,falloff*falloff,energy.w)*(.24+.76*facing)${d.LOCAL_LIGHTS?`*(1.-volume[${coneBase+1}+2*j].z)`:""});
      }
      ${d.BATCH_ACTOR?"if((int(meta.z)&4)==0)":""}{
        ${f} peakLight=max(irradiance.x,max(irradiance.y,irradiance.z));
        ${f} shade=(.6+.4*actorLit)*(1.-(1.-sunLit)*(.16+.38*sunFacing));
        ${v} skyFill=volume[${surfaceBase}].xyz;
        ${v} sunPart=volume[${surfaceBase+1}].xyz*sunFacing;
        ${v} worldDelta=volume[${gridBase+1}].xyz-volume[${probeBase}].xyz+
          ${vec}(dot(${p},volume[${coneBase-3}].xyz),dot(${p},volume[${coneBase-2}].xyz),dot(${p},volume[${coneBase-1}].xyz));
        ${v} cell=clamp(worldDelta/8.+${vec}(7.5),${vec}(0.),${vec}(14.999));
        ${gpu?"let":"int"} ix=${probeBase+1}+${gpu?"i32":"int"}(cell.x)+16*${gpu?"i32":"int"}(cell.y);
        ${gpu?"let":"vec4"} field=mix(mix(volume[ix],volume[ix+1],fract(cell.x)),
          mix(volume[ix+16],volume[ix+17],fract(cell.x)),fract(cell.y));
        ${f} influence=(1.-smoothstep(42.,60.,max(abs(worldDelta.x),abs(worldDelta.y))))*
          (1.-smoothstep(6.,24.,abs(worldDelta.z)))*volume[${probeBase}].w;
        ${f} up=dot(normalV,volume[0].xyz);
        ${v} hemisphere=mix(volume[${airBase+1}].xyz,volume[${airBase}].xyz,clamp(1.+up,0.,1.));
        ${v} hemiRatio=clamp(hemisphere/max(${vec}(.01),volume[${solarRow+1}].xyz),${vec}(.45),${vec}(1.65));
        ${f} split=volume[${paletteRow}].w;
        ${v} skyRatio=clamp(volume[${paletteRow}].xyz/max(${vec}(.01),volume[${solarRow+1}].xyz),${vec}(.65),${vec}(1.35));
        ${v} skyLight=skyFill*mix(${vec}(1.),skyRatio*skyRatio*.80,split)*mix(hemiRatio,${vec}(1.),max(0.,up))*(.84+.16*up)*
          max(.45,1.-.38*(1.-field.w)*influence);
        ${f} visibility=sunLit*actorLit;
        ${v} bounce=field.rgb*volume[${surfaceBase+1}].xyz*(.047*(1.-.55*split)*influence*(1.-.65*up));
        // Preserve the diffuse hue while allowing sunlit stone and grass
        // to rise above display white before the final shoulder.
        // Apply the authored sun tint once to linear radiance. Squaring
        // the tint again disproportionately suppresses foliage midtones.
        ${f} solarPeak=max(sunPart.x,max(sunPart.y,sunPart.z));
        // Keep clear-sky material values below the highlight shoulder.
        // Leave emissive spell cores and local lamps in their own range.
        ${v} directTint=mix(${vec}(solarPeak),sunPart,.58*split);
        ${v} incident=skyLight*skyLight+bounce+sunPart*(directTint+skyLight*.24)*(visibility*mix(2.66,1.56,split));
        ${v} response=sqrt(max(incident,${vec}(0.)))/clamp(skyFill+sunPart,${vec}(.08),${vec}(1.));
        ${d.DOODAD_INSTANCES&&d.BLEND===1?`${f} through=max(0.,-dot(normalV,volume[1].xyz));
        ${v} foliage=volume[${surfaceBase+1}].xyz*(visibility*(.12+.48*through)*(.6+.4*abs(up)));`:""}
        ${v} shadow=mix(${vec}(shade),min(${vec}(2.1),response${d.DOODAD_INSTANCES&&d.BLEND===1?"+foliage":""}),${d.INTERIOR?"0.":`volume[${gridBase+2}].z`});
        ${v} baseLit=${rgb}*shadow*(1.-.55*min(1.,blocked));
        ${v} shaded=baseLit*mix(${vec}(1.),${vec}(.73)+min(baseLit,${vec}(1.))*.39,${d.INTERIOR?"0.":"split"});
        ${f} luma=dot(shaded,${vec}(.2126,.7152,.0722));
        ${f} chroma=${d.INTERIOR?"0.":`volume[${surfaceBase}].w`}*(1.-smoothstep(.42,.88,max(shaded.x,max(shaded.y,shaded.z))));
        ${v} surfaceTint=max(${vec}(0.),${vec}(luma)+(shaded-${vec}(luma))*((1.+chroma)*volume[${tuningBase}].w));
        ${v} spill=(${vec}(.10)+${rgb}*.79)*(irradiance/(1.+peakLight*1.65));
        ${rgb}=sqrt(surfaceTint*surfaceTint+spill*(surfaceTint+${vec}(.12)));
      }
    }`;
}
