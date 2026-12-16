import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const sample="80.0 fps · 3.0 s · P50 11.0 ms · P95 13.0 ms · P99 15.0 ms · 0 over 50 ms · 900 draws\n240 frames · 2 over 16.667 ms · Slowest interval 21.3 ms at 71250 ms";
const record={id:61,fight:61,title:"Council",kind:"Wipe",ms:70000,pace:true,passes:2,expectedChapters:1,
  result:"Cold · "+sample+"\nWarm · "+sample};

function report(row:typeof record){
  const dir=mkdtempSync(join(tmpdir(),"replay-fps-"));
  try{
    const path=join(dir,"input.jsonl");
    writeFileSync(path,JSON.stringify(row));
    return spawnSync(process.execPath,["tools/benchmark-report.mjs",path,"60"],{encoding:"utf8",windowsHide:true});
  }finally{rmSync(dir,{recursive:true,force:true});}
}

test("a high average cannot hide a slow first pass, slow repeat or incomplete sweep",()=>{
  const ok=report(record);
  assert.equal(ok.status,0,ok.stderr);
  const csv=ok.stdout.trim().split(/\r?\n/);
  assert.equal(csv.length,3);
  assert.equal(csv[1].split(",").length,csv[0].split(",").length);
  assert.match(csv[2],/,repeat,3,240,80,11,13,15,0,21.3,71250,,,,,,2$/);
  const first=report({...record,result:record.result.replace("15.0 ms","31.0 ms")});
  assert.equal(first.status,1);
  assert.match(first.stderr,/first .*1 over the P99 budget/);
  const repeat=report({...record,result:record.result.replace("Warm · 80","Warm · 58")});
  assert.equal(repeat.status,1);
  assert.match(repeat.stderr,/repeat .*1 below 60 FPS/);
  assert.match(report({...record,expectedChapters:2}).stderr,/Incomplete raid sweep/);
  assert.match(report({...record,result:"Cold · "+sample}).stderr,/Missing or invalid timing passes/);
});
