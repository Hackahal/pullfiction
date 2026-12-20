import {paletteRow,airBase,coneBase,fixedLimit,fogBase,fogLimit,fogReach,gridBase,limit,solarRow,tuningBase} from "./atmosphere.ts";

// Slice zero contains clear air. A power distribution concentrates samples
// around the raid while preserving a long range for the sky.
export const slices=64,gridWidth=160,gridHeight=90,glWidth=128,glHeight=72;
const last=slices-1;
export const solarAnisotropy=.64;
export const sliceDistance=(z:number)=>fogReach*Math.pow(z/last,2.5);
export const distanceSlice=(r:number)=>last*Math.pow(Math.min(1,r/fogReach),.4);

export const atlasGL=`
  const vec2 tileSize=vec2(${glWidth}.,${glHeight}.);
  vec2 atlasUV(vec2 uv,float z){
    vec2 tile=vec2(mod(z,8.),floor(z/8.));
    return (tile+clamp(uv,.5/tileSize,vec2(1.)-.5/tileSize))/8.;
  }
  vec4 sampleGrid(sampler2D tex,vec2 uv,float z){
    return mix(textureLod(tex,atlasUV(uv,floor(z)),0.),
               textureLod(tex,atlasUV(uv,min(63.,floor(z)+1.)),0.),fract(z));
  }`;

export function fogShader(gpu:boolean){
  return gpu?`
    @group(0) @binding(8) var atmosphereGrid:texture_3d<f32>;
    @group(0) @binding(9) var gridFilter:sampler;
    fn worldFog(ray:vec3f,reach:f32)->vec4f{
      let uv=ray.xy*volume[${gridBase}].xy*(.5/max(.001,ray.z))+vec2f(.5);
      let z=${last}.*pow(clamp(reach/${fogReach}.,0.,1.),.4);
      return textureSampleLevel(atmosphereGrid,gridFilter,vec3f(uv,(z+.5)/${slices}.),0.);
    }`:`
    uniform highp sampler2D atmosphereGrid;
    ${atlasGL}
    vec4 worldFog(vec3 ray,float reach){
      vec2 uv=ray.xy*volume[${gridBase}].xy*(.5/max(.001,ray.z))+vec2(.5);
      float z=${last}.*pow(clamp(reach/${fogReach}.,0.,1.),.4);
      return sampleGrid(atmosphereGrid,uv,z);
    }`;
}

export function applyFog(gpu:boolean,solid:boolean,ray:string,reach:string,rgb:string,neutral:string){
  // Compress only bright forward scatter before compositing into the
  // display-referred scene. Leave the authored fog tint intact at night.
  const source=solid?`layer.xyz/(1.+compression)`:neutral+"*layer.w";
  return `if(volume[0].w>0.){
    ${gpu?"let":"vec4"} layer=worldFog(${ray},${reach});
    ${solid?`${gpu?"let":"float"} compression=max(layer.x,max(layer.y,layer.z))*
      min(1.,length(volume[${solarRow}].xyz))*.55;`:""}
    ${rgb}=${rgb}*(1.-layer.w)+${source};
  }`;
}

// Both backends inject the same incident light and extinction per yard.
// Closely spaced transparent effects sample the same field as opaque geometry.
export function injection(gpu:boolean){
  const f=gpu?"let":"float",v=gpu?"let":"vec3",q=gpu?"let":"vec4";
  const v2=gpu?"vec2f":"vec2",v3=gpu?"vec3f":"vec3",v4=gpu?"vec4f":"vec4";
  const sum=gpu?"var":"vec3",acc=gpu?"var":"float",idx=gpu?"var":"int";
  return `
    ${gpu?"fn sliceRange(z:f32)->f32":"float sliceRange(float z)"}{
      return ${fogReach}.*pow(max(z,0.)/${last}.,2.5);
    }
    ${gpu?"fn inject(uv:vec2f,z:f32)->vec4f":"vec4 inject(vec2 uv,float z)"}{
      if(z<.5){return ${v4}(0.);}
      ${q} grid=volume[${gridBase}];
      ${q} eye=volume[${gridBase+1}];
      ${v} ray=normalize(${v3}((uv*2.-${v2}(1.))/grid.xy,1.));
      ${f} jitter=fract(52.982*fract(dot(uv,${v2}(417.37,289.13)))+z*.754878+grid.w*.618034);
      ${f} start=sliceRange(z-1.);
      ${f} span=sliceRange(z)-start;
      ${f} r=start+span*(.12+.76*jitter);
      ${v} p=ray*r;
      ${v} world=eye.xyz+${v3}(dot(volume[${coneBase-3}].xyz,p),dot(volume[${coneBase-2}].xyz,p),dot(volume[${coneBase-1}].xyz,p));
      // World-anchored, slowly advected layers stay fixed when paused.
      ${q} settingsFog=volume[${tuningBase+1}];
      ${v} drift=world*.105+eye.w*settingsFog.w*${v3}(.043,-.021,.009);
      ${f} noise=1.+.21*sin(drift.x+sin(drift.y*1.7))*cos(drift.y+drift.z*.83)
        +.095*sin(dot(drift,${v3}(2.3,-1.7,1.6))+sin(drift.z*2.7));
      ${f} height=volume[1].w+dot(p,volume[0].xyz);
      ${f} low=exp(-max(0.,height)/18.);
      ${q} coeff=volume[${airBase+4}];
      ${f} endFog=volume[${airBase+1}].w;
      ${f} startFog=volume[${airBase}].w;
      ${f} distanceFog=smoothstep(startFog,max(startFog+1.,endFog),r)*step(1.,endFog);
      ${f} floorHeight=volume[${airBase+3}].w;
      ${f} layerHeight=mix(height,world.z-floorHeight,step(.001,abs(floorHeight)));
      ${f} strata=exp(-abs(layerHeight-1.6)*clamp(.24+coeff.y,.08,.8));
      ${f} layerDensity=strata*min(.004,.00085*volume[${gridBase+2}].z+max(0.,coeff.x));
      ${f} air=(.00046+.00145*low+layerDensity+distanceFog*clamp(.002+coeff.z,.001,.009))
        *noise*settingsFog.x*(1.-smoothstep(100.,280.,r));
      ${sum} tint=${v3}(0.);
      ${acc} total=0.;
      ${acc} strongest=0.;
      for(${idx} i=0;i<${fogLimit};i++){
        ${gpu?"let":"int"} k=${fogBase}+i*4;
        ${q} medium=volume[k+3];
        if(medium.w<=0.){break;}
        ${q} point4=${v4}(p,1.);
        ${v} localP=${v3}(dot(volume[k],point4),dot(volume[k+1],point4),dot(volume[k+2],point4));
        ${v} edge=abs(localP);
        ${f} w=medium.w*exp(-5.*max(0.,localP.z))*(1.-smoothstep(.72,1.,max(edge.x,edge.y)))
          *(1.-smoothstep(.82,1.,edge.z));
        strongest=max(strongest,w);
        total+=w;
        tint+=medium.xyz*w;
      }
      // Never sum the opacity of overlapping map volumes.
      ${f} mist=noise*settingsFog.x*settingsFog.y*min(strongest,mix(.0012,.0048,smoothstep(70.,215.,r)));
      ${f} extinction=air+mist;
      ${q} sun=volume[${solarRow}];
      ${v} direct=volume[2].xyz;
      ${v} ambient=volume[${solarRow+1}].xyz;
      ${f} mu=clamp(dot(ray,volume[1].xyz),-1.,1.);
      ${acc} visible=1.;
      if(dot(sun.xyz,sun.xyz)>0.&&r<165.){
        // A slice spans several yards near the canopy. Integrate across
        // it instead of letting one branch shadow the entire interval.
        ${v} stepRay=ray*(span/3.);
        ${v} first=ray*start+stepRay*jitter;
        visible=(sunVisibility(first,.025)+sunVisibility(first+stepRay,.025)
          +sunVisibility(first+stepRay*2.,.025))*(actorVisibility(p,0,.022)/3.);
      }
      ${v} albedo=tint/max(total,.000001);
      // Use the shadow field as a proxy for reduced sky fill under cover.
      // No solar emitter leaves the map's ambient response untouched.
      ${f} fill=mix(.38,1.,visible);
      // With no distance fog authored, keep the horizon colour out of
      // nearby air. Local map volumes and sun scattering remain active.
      ${f} clearAir=volume[${gridBase+2}].w*(1.-smoothstep(45.,160.,r));
      ${v} airTint=mix(mix(volume[${gridBase+3}].xyz,volume[${airBase+3}].xyz,strata*.65),ambient*.32,clearAir);
      ${q} palette=volume[${paletteRow}];
      ${f} depthFade=smoothstep(20.,88.,r);
      ${v} skyHaze=palette.xyz*(.23+1.12*depthFade);
      ${v} shadedAir=mix(mix(airTint,ambient,.58*(1.-visible)*volume[${gridBase+2}].z),
        skyHaze,palette.w*(1.-smoothstep(105.,230.,r)));
      // The phase term below already supplies direct sunlight. Avoid
      // counting it again as uniform fill in clear daylight profiles.
      ${f} skyVisibility=mix(fill,.84,palette.w*depthFade);
      ${sum} light=air*(shadedAir*(.73*skyVisibility)+.055*direct*visible)
        +mist*albedo*(mix(ambient,palette.xyz,palette.w*depthFade)*skyVisibility*(1.-.48*clearAir)+direct*((.16+.26*visible)*(1.-clearAir)));
      // Henyey-Greenstein, relative to isotropic scattering. The phase
      // depends on view direction, but only lit cells can form a beam.
      ${f} g=clamp(${solarAnisotropy}+.08*(1.-coeff.w),.48,.76);
      ${f} phase=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
      ${v} medium=air*${v3}(1.)+mist*albedo;
      ${v} solar=sun.xyz*mix(volume[${airBase+2}].xyz,${v3}(1.),.24)*clamp(volume[${airBase+2}].w,0.,2.);
      // Outside the forward lobe, let sky scattering dominate the air
      // between the viewer and the trees. Preserve the solar peak.
      ${f} forward=mix(1.,.18+.82*smoothstep(.35,.94,mu),palette.w);
      light+=solar*medium*(visible*phase*forward*settingsFog.z*(1.12+.35*sun.w)*(1.-smoothstep(45.,105.,r)));
      ${acc} groundMist=0.;
      for(${idx} j=0;j<${limit};j++){
        if(${gpu?"f32":"float"}(j)>=volume[2].w){break;}
        ${q} bulb=volume[3+j*2];
        ${q} energy=volume[4+j*2];
        ${v} delta=p-bulb.xyz;
        ${f} dist2=dot(delta,delta);
        if(dist2>=bulb.w*bulb.w){continue;}
        ${f} dist=sqrt(dist2);
        ${q} cone=volume[${coneBase}+j*2];
        ${q} settings=volume[${coneBase+1}+j*2];
        ${acc} attenuation=1.-dist2/(bulb.w*bulb.w);
        if(energy.w>.5){
          attenuation=min(1.,(bulb.w-dist)/max(.001,bulb.w-settings.y));
          if(cone.w<=1.){attenuation*=smoothstep(settings.x,cone.w,dot(delta,cone.xyz)/max(.001,dist));}
          if(j<${fixedLimit}){attenuation*=actorVisibility(p,1+6*j+cubeSide(delta),.035);}
        }
        // Use the authored duration and colour of sustained, planted
        // effects. Keep their illuminated mist close to the spell plane.
        if(settings.w>0.){
          ${f} altitude=dot(delta,volume[0].xyz)+.55;
          ${f} veil=exp(-altitude*altitude*1.4)*attenuation*attenuation*settings.w*
            settingsFog.x*settingsFog.y*smoothstep(.72,1.22,noise);
          ${f} power=max(energy.x,max(energy.y,energy.z));
          groundMist=max(groundMist,.022*veil*min(power,.45));
          light+=energy.xyz*(.052*veil);
        }
        light+=energy.xyz*(attenuation*attenuation*extinction*mix(2.2,1.6,energy.w));
      }
      // Reproject the unintegrated medium, with a tighter history bound
      // for transient emitters and moving shadow edges.
      ${q} cell=${v4}(light,extinction+groundMist);
      if(grid.z<=0.){return cell;}
      ${v} old=(${gpu?"mat4x4f":"mat4"}(volume[${gridBase+4}],volume[${gridBase+5}],volume[${gridBase+6}],volume[${gridBase+7}])*${v4}(p,1.)).xyz;
      if(old.z>=-.01){return cell;}
      ${gpu?"let":"vec2"} prevUV=old.xy*volume[${gridBase+2}].xy*(-.5/old.z)+${v2}(.5);
      ${f} prevZ=${last}.*pow(length(old)/${fogReach}.,.4)+.5;
      if(any(${gpu?"abs(prevUV-vec2f(.5))>vec2f(.5)":"greaterThan(abs(prevUV-vec2(.5)),vec2(.5))"})||prevZ>${last}.){return cell;}
      ${q} prior=${gpu?"textureSampleLevel(history,linearFilter,vec3f(prevUV,(prevZ+.5)/64.),0.)":"sampleGrid(history,prevUV,prevZ)/scaleCell"};
      ${v} change=abs(prior.xyz-light);
      // Compare against the complete extinction, including planted spells.
      // Reuse stable cells more heavily, reject displaced edges quickly.
      ${f} diff=max(change.x,max(change.y,change.z))+abs(prior.w-cell.w);
      ${f} confidence=1./(1.+diff*(250.+min(1800.,diff*600000.)));
      return mix(cell,prior,grid.z*confidence);
    }`;
}
