import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,type Strategy} from "../src/plan-document.ts";
import {addDraft,baseKey,chooseDefault,currentDraft,details,draftKey,facts,listDrafts,orderPlans,organize,planSearch,saveDraft} from "../src/plan-catalog.ts";
import {planPreview} from "../src/plan-preview.ts";
import {isRaid,raidIndex,readRaid,saveRaid,sectionKey,type RaidPlan} from "../src/raid-plans.ts";
import {planSession} from "../src/plan-session.ts";
import {shareCopy,encodePlan,decodePlan} from "../src/plan-links.ts";

function storage(){
  const m=new Map<string,string>();
  return {get length(){return m.size;},getItem:(k:string)=>m.get(k)??null,key:(i:number)=>[...m.keys()][i]??null,
    setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};
}
const room={map:2981,encounter:3337,name:"Bandalar"},base=baseKey(room);
function plan():Strategy{
  const layer=newLayer("Drop zones");
  layer.marks.push({start:0,end:0,point:[0,0,0],note:"Spread out",radius:10,privateNotes:{text:"Officer notes",comments:[]}});
  return {version:3,name:"Plan 2",map:room.map,encounter:room.encounter,layers:[layer,newLayer("Treants")]};
}
test("a legacy plan stays undated until changed and organization never counts as editing",()=>{
  const store=storage(),raw=JSON.stringify(plan());
  store.setItem(base,raw);
  saveDraft(store,base,raw,10);
  assert.deepEqual(details(store,base),{});
  saveDraft(store,base,raw.replace("Plan 2","Plan 3"),20);
  organize(store,base,{pinned:true,opened:25,collections:["Raid night"]});
  assert.equal(details(store,base).edited,20);
  assert.equal(details(store,base).created,undefined);
  const fresh=storage();
  saveDraft(fresh,base,raw,30);
  saveDraft(fresh,base,raw,40);
  assert.deepEqual(details(fresh,base),{created:30,edited:30});
});
test("duplicate plans are independent, explicit editor links override defaults and trash is protected",()=>{
  const store=storage(),doc=plan();
  assert.equal(addDraft(store,doc,base),base);
  const second=addDraft(store,{...doc,name:"Copy"},base);
  chooseDefault(store,base,second);
  assert.equal(draftKey(store,base),second);
  assert.equal(draftKey(store,base,base),base);
  assert.equal(JSON.parse(store.getItem(base)!).name,"Plan 2");
  organize(store,second,{trash:1});
  assert.equal(draftKey(store,base),base);
  organize(store,base,{trash:2});
  const size=store.length;
  assert.equal(currentDraft(store,base),undefined);
  assert.ok(![base,second].includes(draftKey(store,base)));
  assert.equal(store.length,size);
  organize(store,second,{trash:undefined});
  assert.equal(draftKey(store,base),second);
});
test("catalog reads personal copies only and ranks by drawing count",()=>{
  const store=storage(),doc=plan();
  store.setItem(base+".backup",JSON.stringify(doc));
  const rows=()=>listDrafts(store,[room],()=>"editedGuide").rows;
  assert.equal(rows().length,0);
  store.setItem("editedGuide",JSON.stringify(doc));
  addDraft(store,{...doc,layers:[newLayer("Empty")]},base);
  const sorted=rows().sort((a,b)=>orderPlans(a,b,"elements"));
  assert.deepEqual(sorted.map(r=>r.key),["editedGuide",base]);
  assert.ok(sorted[0].guide);
});
test("the search combines exact counts with bosses, drawing text, and private notes",()=>{
  const info=facts(plan());
  for(const query of ["Plan 2","2 layers bandalar","treants spread","officer","1 element 0 steps 0 triggers"])
    assert.equal(planSearch(query)(info,room.name),true,query);
  assert.equal(planSearch("2 layers")({...info,layers:12},room.name),false);
  assert.equal(planSearch("0 elements")(info,room.name),false);
});
test("preview renders only selected layer geometry and never inserts plan text as markup",()=>{
  const doc=plan();
  doc.steps=[{title:"Adds",instruction:"Stack",layers:[1]}];
  doc.layers[0].marks[0].note="<script>test</script>";
  const svg=planPreview(doc);
  assert.match(svg,/<svg/);
  assert.doesNotMatch(svg,/script|NaN|Infinity/);
  assert.match(planPreview(doc,0),/No drawings/);
});
test("link snapshots work without steps and keep unreferenced layers while stripping private data",async()=>{
  const doc=plan();
  const copy=await decodePlan(await encodePlan(shareCopy(doc)));
  assert.ok("layers" in copy);
  assert.equal(copy.layers.length,2);
  assert.equal(copy.layers[0].marks[0].privateNotes,undefined);
  assert.equal(copy.layers[0].marks[0].radius,10);
  assert.ok(doc.layers[0].marks[0].privateNotes);
  await assert.rejects(decodePlan("!"));
});
const raidPlan=():RaidPlan=>({kind:"raid",name:"Thursday",version:1,raid:3002,sections:[plan(),{...plan(),encounter:3338}]});
test("raid sections are independent from each other and from personal encounter drafts",async()=>{
  const store=storage(),raid=raidPlan();
  addDraft(store,raid.sections[0],base);
  const key=saveRaid(store,raid);
  const row=raidIndex(store)[0];
  assert.deepEqual(row.bosses,[3337,3338]);
  assert.equal(listDrafts(store,[room],()=>"guide").rows.length,1);
  saveDraft(store,sectionKey(key,3337),JSON.stringify({...plan(),name:"Ranged"}),1234);
  assert.equal(details(store,key).edited,1234);
  assert.equal(JSON.parse(store.getItem(base)!).name,"Plan 2");
  const book=readRaid(store,row);
  assert.deepEqual(book.sections.map(s=>s.name),["Ranged","Plan 2"]);
  const copy=await decodePlan(await encodePlan(shareCopy(book)));
  assert.ok(isRaid(copy));
  assert.equal(copy.sections.length,2);
  assert.equal(copy.sections[1].layers[0].marks[0].privateNotes,undefined);
  assert.throws(()=>saveRaid(store,{...book,sections:[plan(),plan()]}),/Duplicate/);
  organize(store,key,{trash:1});
  assert.equal(raidIndex(store).length,0);
  assert.equal(raidIndex(store,true).length,1);
});
test("raid plans activate only covered bosses, remember hides on repulls, and turn off cleanly",()=>{
  const session=planSession(new URLSearchParams());
  session.useBook("Thursday");
  assert.equal(session.get(base,true,true),"mine");
  assert.equal(session.get("trash",false,false),"off");
  session.set(base,"off");
  assert.equal(session.get(base,true,true),"off");
  assert.equal(session.get("second",true,true),"mine");
  session.useBook("Friday");
  assert.equal(session.get(base,true,true),"mine");
  session.guides(true);
  assert.equal(session.book,undefined);
  assert.equal(session.get(base,true,true),"guide");
  session.useBook();
  assert.equal(session.get(base,true,true),"off");
});
test("storage failures during raid creation leave no partial sections",()=>{
  const store=storage(),write=store.setItem;
  store.setItem=(k,v)=>{if(k.endsWith(".3338"))throw Error("No space");write(k,v);};
  assert.throws(()=>saveRaid(store,raidPlan()),/No space/);
  assert.equal(store.length,0);
});
