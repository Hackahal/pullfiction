import test from "node:test";
import assert from "node:assert/strict";
import { fieldReport } from "../tools/field-report.ts";
import { fieldAudit } from "../tools/field-audit.ts";
import { modelFields } from "../tools/model-fields.ts";
import { modelView } from "../src/field-view.ts";

test("report escapes log keys and distinguishes an unrelated record from an omitted field",()=>{
  const html=fieldReport({summary:{build:"1",chapters:1,report:{records:1}},
    binary:{fields:[],problems:[],models:0},events:[{path:"test</td><script>1</script>",present:4,read:1}],
    catalogs:[{path:"omitted",present:5,read:0,reached:1},{path:"other",present:8,read:0,reached:0}]});
  assert.equal(html.includes("<script>1</script>"),false);
  assert.match(html,/data-state="Partial"/);
  assert.match(html,/data-state="Unread"/);
  assert.match(html,/data-state="Unreached"/);
});

test("client field coverage distinguishes unused rules on a used spell from unrelated catalog records",()=>{
  const audit=fieldAudit();
  const catalog=audit.watch("client",{spells:{
    50:{durationMs:10000,flags:[1,0],visual:{rotation:1,offset:false}},
    51:{durationMs:4000,flags:[0],visual:{rotation:1,offset:true}},
    52:{durationMs:4000,flags:[0],visual:{rotation:0,offset:true}},
  }});
  Object.keys(catalog.spells);
  const a=catalog.spells[50];
  assert.equal(a,catalog.spells[50]);
  assert.equal(a.durationMs,10000);
  assert.equal(a.flags[1],0);
  assert.equal(catalog.spells[51].visual.offset,true);
  const rows=audit.summarize();
  const field=(suffix:string)=>rows.find(r=>r.path==="client.spells{}."+suffix)!;
  assert.deepEqual(field("durationMs"),{path:"client.spells{}.durationMs",present:3,reached:2,read:1,exampleID:51});
  assert.equal(field("flags[]").read,1);
  assert.equal(field("flags[]").reached,3);
  assert.equal(field("visual.rotation").read,0);
  assert.equal(field("visual.offset").read,1);
  assert.deepEqual(audit.summarize(),rows);
});

test("model decoder coverage distinguishes sequence timing from unused flags and local lights",()=>{
  const bytes=Buffer.alloc(1024);
  bytes.write("MD20");
  bytes.writeUInt32LE(256,4);
  bytes.write("PFM1",0x144);
  bytes.writeUInt32LE(1,0x148);
  for (const [at,base] of [[0x1c,340],[0x34,408],[0x4c,516],[0x11c,560]]) {
    bytes.writeUInt32LE(1,at);
    bytes.writeUInt32LE(base,at+4);
  }
  bytes.writeUInt32LE(350,348);
  bytes.writeUInt32LE(1,356);
  bytes.writeInt16LE(-1,416);
  const {fields,error}=modelFields(77,bytes);
  assert.equal(error,undefined);
  const field=(name:string)=>fields.find(r=>r.path==="PFM1."+name)!;
  assert.equal(field("sequences[].end").read,1);
  assert.equal(field("sequences[].flags").read,0);
  assert.equal(field("lights[]").read,0);
  assert.equal(field("lights[]").example,77);
  assert.equal(modelView(bytes).constructor,DataView);
});
