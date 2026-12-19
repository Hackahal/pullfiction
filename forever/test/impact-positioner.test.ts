import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { spells } from "../src/effects.ts";
import type { Scene } from "../src/scene.ts";
import { readPull } from "../src/log.ts";
import { readVisuals } from "../src/spell-visuals.ts";

function fixture(spell=1309636) {
  const source={product:"wowf",buildKey:"c92e92629e8cc3b3e5c28db0b6429cc4"};
  const hit={timestamp:1100,type:"damage",sourceID:1,targetID:2,targetInstance:3,abilityGameID:spell,hitType:1};
  const event={start:"Impact",end:"One-Shot",target:"Target",kit:11,delay:0,maxDelay:0};
  const part={id:5,effect:7,attachment:-1,positioner:9,scale:1,delay:0,flags:4,offset:[0,0,1],rotation:[0,0,0]};
  const entry=(EntryType:number,Style:number)=>({EntryType,Style,CurveID:0,ParamA:0,ParamB:0,
    SrcType:0,SrcValType:1,SrcVal:34,DstType:-1,DstValType:0,DstVal:0});
  const pos=entry(0,11),rot=entry(1,16),scale={...entry(2,1),SrcType:-1,SrcValType:0,SrcVal:0};
  const state={Flags:0,PosEntryID:1,RotEntryID:2,ScaleEntryID:3,NextStateID:0,TransformMatrixID:0,EndLife:100,EndLifePercent:0};
  const tables={
    Positioner:{rows:{9:{FirstStateID:4,Flags:0,StartLife:0,StartLifePercent:0}}},
    PositionerState:{rows:{4:state}},PositionerStateEntry:{rows:{1:pos,2:rot,3:scale}}};
  const kit={authored:{Flags:[0x100000,0]},effects:[part]};
  const catalog={source,spells:{[spell]:{speed:0,visuals:[{id:12,difficulty:0,conditions:[]}]}},
    visuals:{12:{events:[event,{...event,target:"Caster"}]}},kits:{11:kit},
    effects:{7:{fileDataID:166831,assetFormat:"m2",type:0,alpha:1,speed:0,scale:1}},referenceDefinitions:{tables}};
  const selector={effect:2,a:6,b:0};
  function play(...events:unknown[]) {
    const raw={gameVersion:"forever",fight:{id:1,startTime:1000,endTime:5000},
      actors:[{id:1,type:"Player"},{id:2,type:"NPC",gameID:33}],events:events.length?events:[hit]};
    return readVisuals(raw,readPull(raw),catalog,()=>1167,{motion:{...source,targets:{[spell]:[selector]}}});
  }
  return {hit,kit,part,event,selector,pos,rot,scale,state,source,play};
}

test("a direct impact follows the exact victim instance with the authored root offset and clip",()=>{
  for (const id of [1309636,401955]) {
    const {hit,play}=fixture(id);
    const list=play({...hit,type:"cast",timestamp:1099},hit,{...hit,targetInstance:4});
    assert.deepEqual(list.map(v=>[v.id,v.instance,v.spell,v.start,v.end,v.attachment,v.positioned,
      v.offset,v.scaleRange,v.rotation,v.plantedAt]),[3,4].map(n=>[2,n,id,100,1267,-1,true,[0,0,1],[1,1],undefined,undefined]));
  }
});

test("no caster mirror, self hit, tick, miss, non-damage or unknown source",()=>{
  const {hit,play}=fixture();
  assert.deepEqual(play({...hit,type:"cast"},{...hit,type:"heal"},{...hit,type:"applybuff"},
    {...hit,hitType:7},{...hit,tick:true},{...hit,fake:true},{...hit,isFake:true},{...hit,targetID:-1},{...hit,targetID:1},{...hit,sourceID:-1}),[]);
});

test("require the matched static tracks and direct enemy selector",()=>{
  for(const change of [
    {selector:{a:1,effect:35}}, {selector:{a:22,b:15}}, {rot:{Style:12}}, {rot:{SrcVal:19}},
    {pos:{SrcVal:19},rot:{SrcVal:19},part:{offset:[0,0,0]}}, {pos:{CurveID:2}}, {pos:{ParamA:1}},
    {state:{NextStateID:7}}, {state:{Flags:256}}, {state:{TransformMatrixID:6}}, {scale:{SrcType:0}},
    {part:{flags:0}}, {part:{scale:2}}, {kit:{authored:{Flags:[0,0]}}}, {pos:{DstType:0}},
    {part:{rotation:[0,1,0]}}, {part:{offset:[1,0,1]}}, {source:{buildKey:"f".repeat(32)}}, {event:{start:"Cast"}}
  ]){
    const f=fixture();
    for(const [key,value] of Object.entries(change)) Object.assign(f[key as keyof typeof f],value);
    assert.deepEqual(f.play(),[],JSON.stringify(change));
  }
});

test("the moving victim supplies only translation for both live and sampled placements",()=>{
  const visuals=fixture().play();
  const data={visuals,ribbonModels:[],particleModels:[],effectMeshes:[166831]} as unknown as Scene;
  const scene=new T.Scene(),host=new T.Group(),camera=new T.Camera();
  scene.add(host);
  const skin={spawn:()=>({mesh:new T.Mesh(),animateVisual:()=>true})} as unknown as ReturnType<Parameters<typeof spells>[4]>;
  const effects=spells(scene,data,()=>{throw Error("no asset")},()=>new T.Texture(),()=>skin,
    (key,slot,t,out)=>{
      assert.equal(key,"2:3");
      assert.equal(slot,-1);
      host.updateMatrix();
      out.copy(host.matrix);
      return true;
    });
  const rig={mesh:host} as unknown as Parameters<typeof effects.show>[1];
  function sample(t:number,heading:number,size:number,tactical:boolean) {
    effects.begin();
    host.position.set(t/100,2,3);
    host.rotation.z=heading;
    host.scale.setScalar(size);
    if (tactical) effects.finish(t,camera,false,{players:true} as Parameters<typeof effects.finish>[3]);
    else effects.show("2:3",rig,t,camera.quaternion,false);
    scene.updateMatrixWorld(true);
    const found:T.Matrix4[]=[];
    scene.traverseVisible(node=>{if(node.userData.kit===11)found.push(node.matrixWorld.clone())});
    assert.equal(found.length,1);
    const expected=new T.Matrix4().makeTranslation(t/100,2,4);
    for(const [i,n] of found[0].elements.entries()) assert.ok(Math.abs(n-expected.elements[i])<1e-6);
    return found[0].elements;
  }
  for(const tactical of [false,true]){
    const first=sample(310,2.94,1,tactical);
    sample(520,-1.7,5,tactical);
    assert.deepEqual(sample(310,2.94,1,tactical),first);
  }
});
