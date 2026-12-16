import test from "node:test";
import assert from "node:assert/strict";
import {newLayer,readStrategy,type Strategy} from "../src/plan-document.ts";
import {commitPhase,discardUnused,linkPhase,type PhaseBook} from "../src/plan-phases.ts";
import {activeWindow,resolveTiming,trimRule,type Evidence,type Rule} from "../src/plan-timing.ts";
import {handout} from "../src/plan-handout.ts";
import {phaseBands,phaseChannels} from "../src/hud-phase-track.ts";
import {replacePhaseRows} from "../src/hud-channels.ts";

function plan(){
  const book:Strategy&PhaseBook={version:3,name:"Example",map:2981,encounter:3346,
    layers:[newLayer("Tanks"),newLayer("Raid")],phases:[]};
  const rule:Rule={title:"Boss health",trigger:{kind:"health",entry:90,from:30,to:15},lead:500};
  book.layers[0].rule=commitPhase(book,{name:"Burn"},rule);
  book.layers[1].rule=linkPhase(book.phases[0],{...rule,lead:0,tail:250});
  return book;
}
function pull(t:number,end=true){
  return {scene:{duration:9000,units:[{id:2,type:"NPC",entry:90}]},
    stats:{bosses:[{id:2,hp:[[0,40,100],[t,30,100],...(end?[[5000,15,100]]:[])]}]}} as unknown as Evidence;
}
const reload=(doc:Strategy)=>readStrategy(JSON.stringify(doc),2981,3346);
test("linked phases move across attempts, preserve independent trims and refuse edits through a lock",()=>{
  const doc=plan(),[first,last]=doc.layers;
  const spans=(r:Rule,t:number)=>resolveTiming(r,pull(t)).windows.map(w=>[w.start,w.end]);
  assert.deepEqual(spans(first.rule,1000),[[500,5000]]);
  assert.deepEqual(spans(last.rule,2000),[[2000,5250]]);
  assert.equal(doc.phases[0].rule.lead,undefined);
  first.rule=trimRule(first.rule,resolveTiming(first.rule,pull(2000)).windows,"start",-500);
  last.locked=true;
  const change={previous:"Burn",name:"Execute"};
  assert.throws(()=>commitPhase(doc,change,first.rule),/Unlock Raid/);
  assert.throws(()=>commitPhase(doc,{name:"burn"},first.rule),/taken/);
  assert.equal(discardUnused(doc,"Burn"),false);
  last.locked=false;
  commitPhase(doc,change,{...first.rule,trigger:{kind:"health",entry:90,from:30,to:0}});
  const tracks=reload(doc).layers.map(l=>l.rule);
  assert.deepEqual(tracks.map(r=>r.phase),["Execute","Execute"]);
  assert.deepEqual(spans(tracks[0],2000),[[1000,9000]]);
  assert.deepEqual(spans(tracks[1],2000),[[2000,9000]]);
  delete first.rule.phase;delete last.rule.phase;
  assert.equal(discardUnused(doc,"Execute"),true);
  assert.deepEqual(spans(first.rule,2000),[[1000,9000]]);
});
test("phase imports reject an orphan, inconsistent copies and recursive or pull-fixed definitions",()=>{
  const doc=plan();
  assert.throws(()=>reload({...doc,phases:[]}),/phase link/);
  assert.throws(()=>reload({...doc,phases:[...doc.phases,...doc.phases]}),/duplicate phase/);
  doc.phases[0].rule={...doc.layers[0].rule};
  assert.throws(()=>reload(doc),/Invalid or duplicate phase/);
  doc.phases[0].rule={title:"Fixed",trigger:{kind:"fixed",start:0,end:1}};
  assert.throws(()=>reload(doc),/Invalid or duplicate phase/);
  doc.phases[0].rule={title:"Wrong",trigger:{kind:"health",entry:92,from:70,to:20}};
  assert.throws(()=>reload(doc),/inconsistent/);
});
test("selected handouts carry used definitions only and redact linked names in both places",()=>{
  const doc=plan();
  commitPhase(doc,{previous:"Burn",name:"Aria burst"},doc.layers[0].rule);
  commitPhase(doc,{name:"Private"},doc.layers[0].rule);
  doc.steps=[{title:"Explain",layers:[1],instruction:"",cue:1}];
  const out=handout(doc,new Set([0]),true,["Aria"]);
  assert.doesNotMatch(out.raw,/Private|Aria/);
  assert.equal(out.doc.phases?.length,1);
  assert.equal(out.doc.phases?.[0].name,"Raider 1 burst");
  assert.equal(out.doc.layers[0].rule.phase,"Raider 1 burst");
  assert.equal(out.doc.layers[0].rule.tail,250);
});
test("a pinned phase reloads boundaries per pull and drops unrelated encounter rows",()=>{
  const doc=plan();
  const first=phaseChannels(doc.phases,pull(1000),3346),second=phaseChannels(doc.phases,pull(2500,false),3346);
  assert.deepEqual(replacePhaseRows(first,phaseChannels(doc.phases,pull(2000),3347)),[]);
  const marks=replacePhaseRows(first,second)[0].marks!;
  assert.deepEqual(marks.items.map(i=>[i.t,i.end,i.open]),[[2500,9000,true]]);
  assert.equal(first[0].marks!.items[0].t,1000);
  const win=resolveTiming(marks.phase!,pull(2500,false)).windows;
  for(const ms of [9000,2499,2500,0,3200])assert.equal(activeWindow(win,ms,9000),ms>=2500);
});
test("phase bands merge concurrent bearers but keep adjacent occurrences separate",()=>{
  const items=[[0,12],[4,10],[9,17],[17,22]].map(([t,end])=>({name:"Spread",note:"",t,end,open:end===17}));
  assert.deepEqual(phaseBands(items).map(b=>[b.t,b.end,b.count,b.open]),[[0,17,3,true],[17,22,1,false]]);
});
