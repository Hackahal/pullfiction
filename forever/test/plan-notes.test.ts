import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,type Mark,type Strategy} from "../src/plan-document.ts";
import {copyMarks} from "../src/plan-selection.ts";
import {handout} from "../src/plan-handout.ts";
import {noteIndex,storeNotes,type PlanComment} from "../src/plan-notes.ts";

function plan(){
  const layer=newLayer("Spread");
  layer.marks.push({note:"Stack at blue",point:[1,3,7],start:0,end:0,marker:1});
  const doc:Strategy={version:3,name:"Raid",encounter:3349,map:2981,layers:[layer],
    steps:[{title:"Rally",instruction:"Wait for the call",layers:[0]}]};
  return {doc,layer,mark:layer.marks[0]};
}
const comment:PlanComment={at:1796078230123,text:"Move before the second wave?",author:"Reviewer"};
test("backups round-trip notes and authors, handouts exclude them in both name modes",()=>{
  const {doc,mark}=plan();
  storeNotes(mark,"Sensitive\nsecond line",[comment,{...comment,resolved:true}]);
  const raw=JSON.stringify(doc),copy=readStrategy(raw,2981,3349);
  assert.deepEqual(copy,doc);
  for(const redact of [false,true]){
    const hand=handout(doc,new Set([0]),redact);
    assert.doesNotMatch(hand.raw,/privateNotes|Sensitive|Reviewer|wave|1796078230123|resolved/);
    assert.equal(hand.doc.layers[0].marks[0].note,mark.note);
    assert.equal(JSON.stringify(doc),raw);
  }
  storeNotes(mark," ",[]);assert.ok(!Object.hasOwn(mark,"privateNotes"));
});
test("notes search includes hidden and locked layers, separates open comments and retains identity",()=>{
  const {doc,layer,mark}=plan();
  const locked=newLayer("Soaks");locked.locked=true;locked.visible=false;
  const slot:Mark={note:"",token:"Slot",assignment:{who:{kind:"slot",name:"Tank 1"}},point:[4,8,2],start:0,end:0};
  locked.marks.push(slot);doc.layers.push(locked);
  storeNotes(slot,"Review",[comment]);storeNotes(mark,"Call first",[{...comment,resolved:true}]);
  assert.deepEqual(noteIndex(doc.layers).map(r=>r.open),[1,0]);
  assert.equal(noteIndex(doc.layers,"reviewER",true)[0].mark,slot);
  assert.equal(noteIndex(doc.layers,"tank 1")[0].mark,slot);
  assert.equal(noteIndex(doc.layers,"CALL")[0].mark,mark);
  assert.equal(noteIndex(doc.layers,"spread",true).length,0);
  assert.equal(noteIndex(doc.layers,"soaks")[0].layer,locked);
  layer.marks.reverse();
  assert.equal(noteIndex(doc.layers,"wave").length,2);
});
test("cloning drawings keeps raid instructions, never carries discussion into a new assignment",()=>{
  const {doc,mark,layer}=plan();
  storeNotes(mark,"check placement",[comment]);
  for(const dest of [undefined,{layer,span:[10,20] as const}]){
    const copy=copyMarks(doc.layers,[{layer,mark}],()=>7,[2,3],dest)![0];
    assert.equal(copy.note,mark.note);assert.equal(copy.privateNotes,undefined);
    assert.equal(mark.privateNotes!.comments.length,1);
  }
});
test("malformed notes or timestamps cannot replace a working strategy",()=>{
  const {doc,mark}=plan();
  for(const c of [{...comment,at:1e16},{...comment,at:-1},{...comment,text:" "},{...comment,text:"a".repeat(801)},
    {...comment,author:""},{...comment,resolved:"yes"}]){
    Object.assign(mark,{privateNotes:{text:"test",comments:[c]}});
    assert.throws(()=>readStrategy(JSON.stringify(doc),2981,3349),/Invalid layer/);
  }
  assert.throws(()=>storeNotes(mark,"x".repeat(2001),[]));
  assert.throws(()=>storeNotes(mark,"",Array(101).fill(comment)));
});
