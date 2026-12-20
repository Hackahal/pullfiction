import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { actors } from "../src/actors.ts";
import { bindActorTints } from "../src/actor-tints.ts";
import type { Appearance } from "../src/appearance.ts";
import { readPull } from "../src/log.ts";
import type { Scene } from "../src/scene.ts";
import { readSkin } from "../src/skin.ts";
import { readActorTints, readVisuals } from "../src/spell-visuals.ts";
import { spellAudit } from "../tools/spell-audit.ts";
import { worldModel } from "./world-model.ts";

const rgb=0xff1117;
function catalog() {
  const visual=(kit:number)=>({authored:{StateKit:kit},hasMissile:false,
    events:["Caster","Target"].map(target=>({target,kit,start:"Aura Start",end:"Aura End",
      delay:0,maxDelay:0,authored:{}}))});
  const spell=(id:number,durationMs=-1)=>({durationMs,visuals:[{id,difficulty:0,conditions:[0,0,0,0]}]});
  const kit=()=>({effects:[] as object[],proceduralEffects:[{type:1,values:[rgb,0,2,0]}]});
  return {source:{product:"wowf",buildKey:"a".repeat(32)},
    spells:{10:spell(1),11:spell(1),12:spell(2,100)},visuals:{1:visual(3),2:visual(4)},kits:{3:kit(),4:kit()}};
}
const buff=(t:number,abilityGameID=10,type="applybuff",instance=1)=>({
  timestamp:1000+t,type,abilityGameID,sourceID:1,targetID:1,sourceInstance:instance,targetInstance:instance});
function replay(events:object[],spells=catalog()) {
  const raw={gameVersion:"forever",fight:{id:5,startTime:1000,endTime:2000},
    actors:[{id:1,type:"NPC",gameID:50},{id:2,type:"Player"}],events};
  const copy=structuredClone(raw);
  const pull=readPull(raw), tints=readActorTints(raw,pull,spells);
  const visuals=readVisuals(raw,pull,spells,()=>{throw Error("unexpected model");});
  assert.deepEqual(visuals,[]);
  assert.deepEqual(raw,copy);
  const appearances:Appearance[]=pull.units.map(({id,instance,entry})=>({id,instance,entry,forms:[],
    base:{entry,displayID:1,fileDataID:2,modelID:3,textures:[],scale:1,alpha:255,source:"catalog",
      extraDisplayID:0,bakeFileDataID:0}}));
  bindActorTints(appearances,tints);
  return {appearances,tints,units:pull.units};
}

test("mirrors and duplicate applies share one tint through the last independent removal",()=>{
  const result=replay([buff(600,10,"removebuff"),buff(100),buff(100),buff(100,11),buff(200,12)]);
  assert.deepEqual(result.tints.map(v=>[v.spell,v.start,v.end]),[[10,100,600],[11,100,1000],[12,200,300]]);
  assert.deepEqual(result.appearances[0].tints,[{start:100,end:1000,rgb}]);
});

test("newer color wins and falls back on expiry, explicit removal or a replaced application",()=>{
  const spells=catalog(), gray=0x626262;
  // Greater Stoneshield's packed gray and mode, alongside the Enrage mode.
  spells.kits[4].proceduralEffects[0].values=[gray,0,0,0];
  const {appearances,tints}=replay([buff(0),buff(20,12),buff(40,12),buff(170,12),
    buff(202,12,"removebuff"),buff(220,12),buff(250),buff(290,10,"removebuff"),
    buff(500,12),buff(500),buff(520,10,"removebuff"),buff(550,12,"instakill")],spells);
  assert.deepEqual(tints.slice(0,3).map(v=>[v.spell,v.start,v.end]),[[10,0,250],[12,20,40],[12,40,140]]);
  assert.deepEqual(appearances[0].tints?.map(v=>[v.start,v.end,v.rgb]),[
    [0,20,rgb],[20,140,gray],[140,170,rgb],[170,202,gray],[202,220,rgb],
    [220,250,gray],[250,290,rgb],[290,320,gray],[500,520,rgb],[520,550,gray]]);
});

test("explicit non-caster pairing holds the recipient color without tinting its caster",()=>{
  const spells=catalog();
  spells.visuals[2].events[1].target="Target (Not Caster)";
  spells.kits[4].proceduralEffects[0].values=[0xff0000,0,0,0];
  const pet=(t:number,type="applybuff")=>({...buff(t,12,type),targetID:2});
  const result=replay([buff(1,10,"cast"),pet(20),pet(75,"refreshbuff"),pet(150,"removebuff")],spells);
  assert.equal(result.appearances.find(a=>a.id===1)?.tints,undefined);
  assert.deepEqual(result.appearances.find(a=>a.id===2)?.tints,[{start:20,end:150,rgb:0xff0000}]);
});

test("black is a valid color and late refreshes cannot revive an expired or dead actor",()=>{
  const spells=catalog();
  spells.kits[4].proceduralEffects[0].values=[0,0,2,0];
  const {appearances}=replay([buff(5,12),buff(108,12,"refreshbuff"),buff(300,12),
    {...buff(315,12,"death"),isFeign:true},buff(340,12,"death"),buff(350,12,"refreshbuff")],spells);
  assert.deepEqual(appearances[0].tints,[{start:5,end:105,rgb:0},{start:300,end:340,rgb:0}]);
});

test("another visual and kit use their own duration, refresh, reset and instance",()=>{
  const {appearances}=replay([buff(10,12),buff(70,12,"refreshbuff"),buff(100,12,"applybuff",2),
    buff(120,12,"death",2),buff(130,12,"refreshbuff",2),buff(200,12),buff(235,12,"removebuff"),
    buff(310),buff(400,10,"summon"),buff(470),buff(505,10,"despawn")]);
  assert.deepEqual(appearances.map(a=>a.tints?.map(v=>[v.start,v.end])),
    [[[10,170],[200,235],[310,400],[470,505]],[[100,120]]]);
});

test("casts, unconfirmed recipients, debuffs and unsupported procedures cannot tint actors",()=>{
  const {tints}=replay([buff(10,10,"cast"),{...buff(15),targetInstance:2},{...buff(20),targetID:2},
    buff(25,10,"applydebuff"),buff(30,10,"refreshbuff"),{...buff(40),fake:true},{...buff(50),fight:4}]);
  assert.deepEqual(tints,[]);
  for (const change of [
    (s:ReturnType<typeof catalog>)=>s.kits[3].proceduralEffects[0].type=2,
    s=>s.kits[3].proceduralEffects[0].values[0]=0x1000000,
    s=>s.kits[3].proceduralEffects[0].values[0]=-1,
    s=>s.kits[3].proceduralEffects[0].values[0]=0.5,
    s=>s.kits[3].proceduralEffects[0].values[1]=0.5,
    s=>s.kits[3].proceduralEffects[0].values[3]=1,
    s=>s.kits[3].proceduralEffects[0].values[2]=1,
    s=>s.kits[3].proceduralEffects.push(s.kits[3].proceduralEffects[0]),
    s=>s.kits[3].effects.push({}),
    s=>s.visuals[1].events[0].delay=50,
    s=>s.visuals[1].events[0].end="One-Shot",
    s=>s.visuals[1].events.pop(),
    s=>s.visuals[1].authored.StateKit=4,
    s=>s.spells[10].visuals[0].conditions[0]=1,
  ] as ((s:ReturnType<typeof catalog>)=>unknown)[]) {
    const s=catalog();
    change(s);
    assert.deepEqual(replay([buff(1)],s).tints,[]);
  }
});

test("actor draws seek in either direction without changing a sibling rig, opacity or old scenes",()=>{
  const spells=catalog();
  spells.kits[4].proceduralEffects[0].values=[0x124fab,0,0,0];
  const {units,appearances}=replay([buff(100),buff(500,10,"removebuff"),buff(200,10,"cast",2),buff(250,12)],spells);
  const data={units,appearances,origin:[0,0,0],visuals:[],cues:[],ribbonModels:[],particleModels:[],
    effectMeshes:[]} as unknown as Scene;
  const camera=new T.Camera(), bytes=worldModel(), texture=new T.Texture();
  const colors:number[][]=[];
  const renderer=actors(new T.Scene(),data,()=>bytes,()=>texture,()=>undefined,undefined,undefined,({mesh})=>{
    const u=mesh.material[0].uniforms;
    assert.equal(u.effectAlpha.value,.5);
    colors.push(u.tint.value.toArray());
  });
  const red=[1,17/255,23/255],white=[1,1,1];
  for (const t of [100,250,350,499,500,349,200,99,100]) {
    renderer.begin();
    for (const unit of units) renderer.show(unit,{kind:"observed",x:0,y:0,z:0,facing:0,t,vx:0,vy:0,opacity:.5},camera);
    renderer.finish(t,camera);
    assert.deepEqual(colors.splice(0),[t>=250 && t<350 ? [18/255,79/255,171/255] : t>=100 && t<500 ? red : white,white]);
  }
});

test("equipment follows its own body through a form swap and backward seek",()=>{
  const {units,appearances}=replay([buff(30),buff(175,10,"removebuff")]);
  const look=appearances[0], base=look.base!;
  base.equipment=[{displayID:77,fileDataID:12,objectTexture:3,attachment:0}];
  look.forms.push({spell:99,start:70,end:100,entry:60,display:{...base,displayID:22}});
  const body=worldModel(), gear=worldModel();
  // One attachment on bone zero and its lookup table.
  body.writeUInt32LE(1,0x104); body.writeUInt32LE(1100,0x108);
  body.writeUInt32LE(1,0x10c); body.writeUInt32LE(1148,0x110);
  const data={units,appearances,origin:[0,0,0],visuals:[],cues:[],ribbonModels:[],particleModels:[],
    effectMeshes:[]} as unknown as Scene;
  const camera=new T.Camera(), stage=new T.Scene(), texture=new T.Texture();
  const renderer=actors(stage,data,key=>key==="model:id:12" ? gear : body,()=>texture,()=>undefined);
  for (const t of [50,80,105,175,60,10]) {
    renderer.begin();
    const shown=renderer.show(units[0],{kind:"observed",x:0,y:0,z:0,facing:0,t,vx:0,vy:0},camera);
    renderer.finish(t,camera);
    assert.equal(shown?.displayID,t===80 ? 22 : 1);
    const colors:number[][]=[];
    stage.traverseVisible(node=>{
      if (node instanceof T.SkinnedMesh) colors.push(node.material[0].uniforms.tint.value.toArray());
    });
    const expected=t>=30 && t<175 ? [1,17/255,23/255] : [1,1,1];
    assert.deepEqual(colors,[expected,expected]);
  }
});

test("strict probes verify the colored actor and reject a dropped appearance track",()=>{
  const spells=catalog();
  spells.kits[4].proceduralEffects[0].values=[0x626262,0,0,0];
  const events=[buff(105),buff(110,12),buff(200,10,"removebuff")];
  const {units,appearances,tints}=replay(events,spells);
  units[0].track={breaks:[],samples:[0,250,500].map(t=>({x:1,y:1,t,facing:0}))};
  const data={units,appearances,origin:[0,0,0],visuals:[],cues:[],ribbonModels:[],particleModels:[],
    effectMeshes:[],fight:5,duration:1000,atlases:{},
    floor:{area:"floor",vertices:[[0,0,0],[4,0,0],[0,4,0]],indices:[0,1,2]}} as unknown as Scene;
  const raw={fight:{id:5,startTime:1000,endTime:2000},events};
  const audit=()=>spellAudit({}).run(raw,data,()=>worldModel(),
    [{spell:10,stage:"Aura Start",kit:3,part:0,expected:1,kind:"procedure",at:105}],[],
    ()=>{throw Error("unexpected model");},tints);
  assert.equal(audit().verified,2);
  delete appearances[0].tints;
  assert.equal(audit().withIssues,2);
});

test("a tint multiplies the sampled color once, including after a worker pose restore",()=>{
  // Bind the fixture's animated XYZ translation as an RGB track as well.
  const b=worldModel(), joint=b.readUInt32LE(0x38), profile=b.readUInt32LE(0x50);
  b.writeUInt32LE(1,0x54); b.writeUInt32LE(1100,0x58);
  b.copy(b,1100,joint+12,joint+40);
  b.writeInt16LE(0,b.readUInt32LE(profile+36)+8);
  const values=b.readUInt32LE(1124);
  b.writeFloatLE(1,values+4);
  const skin=readSkin(b),spawn=()=>skin.spawn({scale:1,displayID:1},()=>new T.Texture())!;
  const rig=spawn(),other=spawn();
  for (const c of [rgb,rgb,undefined,rgb]) {
    rig.setActorTint(c);
    assert.ok(rig.restore(0,500,500));
    assert.ok(other.animateMaterials(0,250,250));
    assert.deepEqual(rig.mesh.material[0].uniforms.tint.value.toArray(),[.5,c ? .5*17/255 : .5,0]);
    assert.deepEqual(other.mesh.material[0].uniforms.tint.value.toArray(),[.25,.75,0]);
  }
});
