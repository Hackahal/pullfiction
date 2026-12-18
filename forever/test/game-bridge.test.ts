import test from "node:test";
import assert from "node:assert/strict";
import {gameBridge,type GameInput,type GameRequest,type GameReply,type GameChapter} from "../src/game-bridge.ts";

function fixture(){
  const sent:GameRequest[]=[],errors:Error[]=[],times:number[]=[];
  let receive!:(data:GameReply)=>void;
  class Mock {
    onmessage!:(e:{data:GameReply})=>void;
    constructor(){receive=data=>this.onmessage({data});}
    postMessage(data:GameRequest){sent.push(data);}
    terminate(){}
  }
  const canvas={dataset:{},transferControlToOffscreen:()=>({})} as unknown as HTMLCanvasElement;
  const bridge=gameBridge(canvas,e=>errors.push(e),new Mock() as unknown as Worker);
  const config={data:{resources:["model"]}} as unknown as GameChapter;
  const open=()=>bridge.open(config,new Map([["model",new Uint8Array(1)]]),f=>times.push(f.time));
  const frame=(id:number,revision:number,time:number)=>receive({
    op:"frame",id,revision,time,sequence:1,ended:false,heights:[],seats:new Map()
  });
  return {sent,errors,times,receive,open,frame};
}
const view:GameInput={
  width:800,height:600,ratio:1,mode:"classic",renderDistance:240,rotation:[0,0,0,1],eye:[0,0,10],aim:[0,0,0],
  offset:[0,0,10],near:.12,follow:0,subject:0,props:[],bare:false,travel:false,rate:1,end:10000,measure:false
};

test("a late HUD delivery cannot undo a seek, resume or chapter swap",()=>{
  const {sent,times,frame,open}=fixture();
  const first=open();
  first.view(view,0,true);
  frame(1,1,16);
  first.pause();
  first.view(view,800,false);
  frame(1,1,32);
  frame(1,3,800);
  first.view(view,800,true);
  frame(1,3,800);
  first.dispose();
  const second=open();
  second.view(view,0,true);
  frame(1,4,816);
  frame(2,1,17);
  assert.deepEqual(times,[16,800,17]);
  assert.equal(sent.filter(s=>s.op==="ack").length,3);
  assert.deepEqual(sent.flatMap(s=>s.op==="open"?[s.chapter.assets.size]:[]),[1,0]);
});

test("a tracking camera sends input changes without echoing every simulated step",()=>{
  const {sent,open}=fixture();
  const player=open();
  player.view(view,0,true);
  player.view({...view,aim:[1,0,0],eye:[1,0,10]},undefined,true);
  player.view({...view,subject:23},undefined,true);
  player.view({...view,subject:23,rate:2},undefined,true);
  player.view({...view,subject:23,rate:2,offset:[0,1,10]},undefined,true);
  player.view(view,0,true);
  assert.equal(sent.filter(s=>s.op==="view").length,5);
});

test("changing render distance reaches the worker even with a stationary camera",()=>{
  const {sent,open}=fixture();
  const player=open();
  player.view(view,0,true);
  const extended={...view,renderDistance:600};
  player.view(extended,undefined,true);
  player.view(extended,undefined,true);
  assert.deepEqual(sent.flatMap(s=>s.op==="view"?[s.input.renderDistance]:[]),[240,600]);
});

test("motion events bypass the HUD mailbox while pose updates do not echo back",()=>{
  const {sent,open}=fixture();
  const player=open();
  const initial={...view,cameraEpoch:3,automatic:"fly" as const,follow:-1};
  player.view(initial,0,true);
  player.motion({kind:"keys",codes:["KeyW"]});
  player.motion({kind:"look",dx:3,dy:4},42);
  const event=sent.at(-1);
  assert.ok(event?.op==="motion");
  assert.equal(event.at,performance.timeOrigin+42);
  player.view({...initial,eye:[5,0,10],aim:[5,0,0],rotation:[.1,0,0,1]},undefined,true);
  player.view({...initial,cameraEpoch:4},undefined,true);
  assert.deepEqual(sent.slice(-4).map(s=>s.op),["view","motion","motion","view"]);
});

test("renderer startup errors reject preparation and reach the editor",async()=>{
  const {errors,receive,open}=fixture();
  const player=open();
  const warming=player.prepare();
  receive({op:"error",message:"bad shader"});
  await assert.rejects(warming,/bad shader/);
  assert.equal(errors.length,1);
});
