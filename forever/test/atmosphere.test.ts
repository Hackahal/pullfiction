import assert from "node:assert/strict";
import test from "node:test";
import {FogBudget} from "../src/webgpu-froxels.ts";
import {Float32BufferAttribute,ShaderMaterial,Texture,BoxGeometry,Matrix4,MeshBasicMaterial,PerspectiveCamera,Vector3} from "three";
import {Irradiance} from "../src/probes.ts";
import {LightShadows} from "../src/light-shadows.ts";
import {lightTextures} from "../src/light-color.ts";
import {daylightChroma,daylightPalette,lighting,outdoorExposure} from "../src/lighting.ts";
import {Atmosphere,atmosphere,gridBase,shadowBase,spellSpill} from "../src/atmosphere.ts";
import {distanceSlice,sliceDistance,slices,solarAnisotropy} from "../src/froxels.ts";
import type {Visual} from "../src/spell-visuals.ts";

test("fog adapts to sustained GPU pressure and waits for stable recovery",()=>{
  const budget=new FogBudget(),compact=()=>budget.compact(2148,1208);
  assert.equal(budget.compact(1280,720),true);
  assert.equal(compact(),false);
  for(const ms of [70,12,15,15,15,15,15,NaN])budget.sample(ms);
  assert.equal(compact(),false);
  budget.sample(15);
  assert.equal(compact(),true);
  for(const ms of [5,11,...Array(23).fill(9)])budget.sample(ms);
  assert.equal(compact(),true);
  budget.sample(9);
  assert.equal(compact(),false);
});

const cast:Visual={id:1,instance:1,spell:1,fileDataID:1,kit:1,start:100,end:1100,
  scale:1,attachment:0,loop:false};
const tint=new Vector3(1,.5,.25);
const camera=new PerspectiveCamera(60,1,.1,240);
camera.position.set(1234,-566,90);
camera.updateMatrixWorld();

test("outdoor exposure keeps the authored light hues and reserves headroom for sunlight",()=>{
  const ambient=new Vector3(.47,.38,.59),direct=new Vector3(.89,.71,.45);
  const sun=new Vector3(1,1,1);
  assert.equal(daylightChroma(ambient,ambient),0);
  assert.ok(daylightChroma(ambient,direct)>.25);
  assert.equal(daylightChroma(new Vector3(1,0,0),new Vector3(0,0,1)),.38);
  for(const height of [.35,.58,.98]){
    const a=ambient.clone(),d=direct.clone();
    assert.equal(outdoorExposure(a,d,sun,height),1);
    const lit=a.clone().addScaledVector(d,height);
    assert.ok(lit.x>lit.y&&lit.y>lit.z&&lit.x<=1.00001);
    assert.ok(a.z>a.x&&a.x>a.y);
    assert.ok(d.clone().normalize().distanceTo(direct.clone().normalize())<1e-6);
  }
  const a=ambient.clone(),d=direct.clone();
  assert.equal(outdoorExposure(a,d,new Vector3(),.5),0);
  assert.deepEqual([a,d],[ambient,direct]);
});

test("clear daylight separates warm sun from cool air only where the profile supports it",()=>{
  const a=new Vector3(.47,.38,.59),sun=new Vector3(.89,.71,.45),sky=new Vector3(.6,.33,.56);
  const haze=new Vector3();
  assert.ok(daylightPalette(a,sun,sky,1,1,haze)>.7);
  assert.ok(haze.x>a.x&&haze.y<a.y&&haze.z>haze.y);
  for(const [w,clear] of [[0,1],[1,0]]){
    assert.equal(daylightPalette(a,sun,sky,w,clear,haze),0);
    assert.deepEqual(haze,a);
  }
  assert.equal(daylightPalette(a,a,sky,1,1,haze),0);
});

test("changing environments clears daylight exposure and retains original scattering colours",()=>{
  const v=new Atmosphere();
  v.begin(true,[0,0,0]);
  v.outdoor={ambient:new Vector3(.3,.4,.6),direct:new Vector3(.75,.5,.25),weight:1,clear:1};
  v.pack(camera,[]);
  assert.deepEqual([...v.value.slice(8,11)],[.75,.5,.25]);
  const offset=gridBase*4+10;
  assert.deepEqual([...v.value.slice(offset,offset+2)],[1,1]);
  v.begin(true,[0,0,0]);
  v.pack(camera,[]);
  assert.deepEqual([...v.value.slice(offset,offset+2)],[0,0]);
});

test("spell lights follow chapter space, fade, and reset on seek or Classic mode",()=>{
  const volume=new Atmosphere(),p=new Vector3(1,-2,3);
  function frame(t:number){
    volume.begin(true,[1234,-566,50],55);
    volume.spell(cast,t,p,tint);
    volume.pack(camera,[]);
    return volume.value;
  }
  const a=frame(600);
  assert.equal(a[7],35);
  assert.equal(a[11],1);
  assert.deepEqual([...a.slice(12,16)],[1,-2,37,Math.fround(5*1.12)]);
  assert.ok(Math.abs(a[16]-.68*spellSpill)<1e-6);
  assert.ok(frame(1090)[16]<.04);
  assert.equal(frame(1100)[11],0);
  assert.equal(frame(99)[11],0);
  assert.equal(frame(600)[11],1);
  volume.begin(false,[0,0,0]);
  assert.equal(a[3],0);
});

test("bounded light selection merges duplicate parts and retains the brightest visible sources",()=>{
  const volume=new Atmosphere();
  volume.begin(true,camera.position.toArray());
  for(let i=20;i>=1;i--){
    const p=new Vector3(0,0,-3*i);
    volume.spell(cast,600,p,tint);
    volume.spell(cast,600,p,tint);
  }
  volume.spell(cast,600,new Vector3(0,0,12),tint);
  volume.pack(camera,[]);
  assert.equal(volume.value[11],12);
  for(let i=0;i<12;i++)assert.equal(volume.value[14+8*i],3*(i+1));
});

test("beams illuminate the segment and room points remain in world space",()=>{
  const volume=new Atmosphere();
  volume.begin(true,camera.position.toArray());
  volume.beam(new Vector3(-7,0,-20),new Vector3(7,0,-20),tint,100,100);
  volume.pack(camera,[{position:new Vector3(1234,-566,50),radius:8,color:tint}]);
  const a=volume.value;
  assert.equal(a[11],3);
  assert.deepEqual([a[20],a[28]],[-3.5,3.5]);
  assert.deepEqual([...a.slice(12,20)],[0,0,40,8,1,.5,.25,1]);
});

test("texture light retains colored edges, ignores transparent padding and caches the result",()=>{
  const header=148+1024,blp=Buffer.alloc(header+16);
  blp.write("BLP2");
  blp.writeUInt32LE(1,4);blp[8]=3;blp[9]=8;
  blp.writeUInt32LE(2,12);blp.writeUInt32LE(2,16);
  blp.writeUInt32LE(header,20);blp.writeUInt32LE(16,84);
  blp.set([255,0,0,255,255,255,255,255,0,255,0,0,0,0,255,0],header);
  let reads=0;
  const color=lightTextures(()=>{reads++;return blp;});
  const blue=color("bolt");
  assert.ok(blue.z===1&&blue.x<.12&&blue.y===blue.x);
  assert.equal(blue,color("bolt"));
  assert.equal(reads,1);
});

test("sun depth uses original static geometry and stays aligned through camera motion and casts",()=>{
  const shadows=new LightShadows(),g=new BoxGeometry(4,4,4);
  const position=new Vector3(1234,-566,50);
  const world=[{geometry:g,index:g.index!,matrix:new Matrix4().makeTranslation(position.x,position.y,position.z)}];
  const eye=camera.clone(),prior=lighting.sunDirection.value.clone();
  lighting.sunDirection.value.set(1,1,1).normalize();
  try{
    function frame(){
      atmosphere.pack(eye,[],position);
      shadows.prepare(eye,world);
      const sight=position.clone().applyMatrix4(eye.matrixWorldInverse);
      sight.z*=-1;
      return sight.applyMatrix4(new Matrix4().fromArray(atmosphere.value,shadowBase*4));
    }
    atmosphere.begin(true,position.toArray());
    g.setDrawRange(0,0);
    const first=frame(),cache=shadows.geometry!;
    assert.equal(cache.index!.count,36);
    cache.computeBoundingSphere();
    assert.ok(cache.boundingSphere!.center.distanceTo(first)<1e-5);
    atmosphere.spell(cast,600,new Vector3(1,0,0),tint);
    eye.position.x+=10;eye.lookAt(position);eye.updateMatrixWorld();
    assert.ok(frame().distanceTo(first)<1e-5);
    assert.equal(shadows.geometry,cache);
    lighting.sunDirection.value.set(0,1,1).normalize();
    frame();
    assert.notEqual(shadows.geometry,cache);
    const transparent=new MeshBasicMaterial({transparent:true});
    const empty=new LightShadows();
    empty.prepare(eye,[{...world[0],materials:g.groups.map(()=>transparent)}]);
    assert.equal(empty.geometry!.index!.count,0);
    empty.dispose();transparent.dispose();
  }finally{
    lighting.sunDirection.value.copy(prior);
    atmosphere.begin(false,[0,0,0]);
    shadows.dispose();g.dispose();
  }
});

test("fixed light slots survive culled casts and overlapping spell bursts",()=>{
  const volume=new Atmosphere();
  volume.begin(true,camera.position.toArray());
  volume.spell(cast,600,new Vector3(0,0,20),tint);
  for(let i=0;i<20;i++)volume.spell(cast,600,new Vector3(0,0,-5-3*i),tint);
  const lamps=[0,1,2].map(i=>({position:new Vector3(1234,-566,85-3*i),radius:3,color:new Vector3(.1,.05,0)}));
  volume.pack(camera,lamps);
  assert.deepEqual(volume.fixed,lamps);
  assert.equal(volume.value[11],12);
  for(let j=0;j<12;j++)assert.equal(volume.value[19+j*8],Number(j<3));
});

test("froxel endpoints and the inverse lookup agree through the full view range",()=>{
  assert.equal(sliceDistance(0),0);
  assert.equal(sliceDistance(slices-1),420);
  assert.equal(distanceSlice(1000),slices-1);
  for(let z=1;z<slices;z++){
    assert.ok(sliceDistance(z)>sliceDistance(z-1));
    assert.ok(Math.abs(distanceSlice(sliceDistance(z))-z)<1e-6);
  }
});

test("reproject in relative space and drop history on pause, seek, camera cut or mode change",()=>{
  const prior=lighting.sunDirection.value.clone(),a=new Atmosphere(),eye=camera.clone();
  const focus=new Vector3(1234,-566,50);
  function frame(t:number){
    a.begin(true,focus.toArray());
    eye.updateMatrixWorld();
    a.pack(eye,[],focus,t);
    return a.value[gridBase*4+2];
  }
  try{
    lighting.sunDirection.value.set(1,1,1).normalize();
    assert.equal(frame(1000),0);
    eye.position.x+=1;
    assert.ok(frame(1016)>.7);
    const m=new Matrix4().fromArray(a.value,(gridBase+4)*4);
    assert.deepEqual(new Vector3(-1,0,40).applyMatrix4(m).toArray(),[0,0,-40]);
    assert.equal(frame(1016),0);
    assert.equal(frame(900),0);
    assert.equal(frame(3000),0);
    eye.position.z+=30;
    assert.equal(frame(3016),0);
    a.begin(false,focus.toArray());
    assert.equal(frame(3032),0);
  }finally{lighting.sunDirection.value.copy(prior);}
});

test("leaf cutouts retain UVs and batch into a single shadow draw per texture",()=>{
  const shadows=new LightShadows(),g=new BoxGeometry(),map=new Texture();
  const leaf=new ShaderMaterial({defines:{BLEND:1},uniforms:{primary:{value:map}}});
  const solid=new MeshBasicMaterial(),prior=lighting.sunDirection.value.clone();
  try{
    lighting.sunDirection.value.set(1,1,1).normalize();
    atmosphere.begin(true,[0,0,0]);atmosphere.pack(camera,[]);
    shadows.prepare(camera,[{geometry:g,index:g.index!,matrix:new Matrix4(),
      materials:[solid,leaf,solid,leaf,solid,leaf]}]);
    const depth=shadows.geometry!;
    assert.deepEqual(depth.groups.map(g=>g.count),[18,18]);
    assert.equal(depth.userData.cutouts[0],map);
    assert.deepEqual(depth.attributes.uv.array,g.attributes.uv.array);
  }finally{
    lighting.sunDirection.value.copy(prior);
    atmosphere.begin(false,[0,0,0]);
    shadows.dispose();solid.dispose();leaf.dispose();map.dispose();g.dispose();
  }
});

test("static probes resolve sky occlusion and clear when the source geometry changes",()=>{
  const geometry=new BoxGeometry(60,60,10,30,30,5),field=new Irradiance();
  geometry.clearGroups();
  geometry.translate(0,0,10);
  const pos=geometry.attributes.position;
  geometry.setAttribute("probeTint",new Float32BufferAttribute(new Float32Array(pos.count*4),4));
  const bake=()=>field.bake(geometry,new Matrix4(),new Vector3(0,0,1),new Vector3());
  bake();
  const middle=4*(8*16+8);
  assert.ok(field.data[middle+3]<.5);
  geometry.setIndex([]);
  bake();
  assert.deepEqual([...field.data.slice(middle,middle+4)],[0,0,0,1]);
  geometry.dispose();
});

test("solar scattering peaks toward the sun but remains visible from the side",()=>{
  const g=solarAnisotropy;
  const phase=(mu:number)=>(1-g*g)/Math.pow(1+g*g-2*g*mu,1.5);
  assert.ok(phase(1)>phase(.8)&&phase(.8)>phase(0)&&phase(0)>phase(-1));
  assert.ok(phase(0)>.3&&phase(1)<16);
});
