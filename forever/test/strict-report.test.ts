import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { strictReport } from "../tools/strict-report.ts";

const name='Test </script><script>unexpected()</script> & "Ice"';
const fixture={
  summary:{build:"1.60",tested:1,skipped:[],frames:2,abilities:1,verified:0,withIssues:1,
    records:4,unhandled:0,integrityIssues:1,report:{records:4,unassigned:0,ambiguous:0},
    scheduled:3,submitted:2,complete:1},
  results:[{fight:7,title:"Raid",bySpell:{55:{name,expectedRows:1,scheduled:3,submitted:2,complete:1,
    observed:2,components:3,notes:{},issues:[
      {actor:"PrivateActor",stage:"Cast",count:14,reason:"missing beam host",firstMs:2134,file:71,clip:0}
    ]}}}],
  integrity:{7:{actors:[{actor:"PrivateActor",at:0,reason:"no position samples"}],animations:[],
    resources:[],events:{rows:[{type:"cast",count:4,role:"cast release",at:1100,spell:55}]}}},
};
const script=(html:string)=>html.match(/<script>([\s\S]*)<\/script>/)![1];

test("the two-path CLI writes an independent HTML file and preserves the source audit",()=>{
  const dir=mkdtempSync(join(tmpdir(),"strict-report-"));
  try {
    const input=join(dir,"input audit.json"),output=join(dir,"coverage report.html");
    const json="\uFEFF"+JSON.stringify(fixture);
    writeFileSync(input,json);
    execFileSync(process.execPath,[fileURLToPath(new URL("../tools/strict-report.ts",import.meta.url)),input,output]);
    assert.equal(readFileSync(input,"utf8"),json);
    assert.equal(readFileSync(output,"utf8"),strictReport(fixture));
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("offline report CSP pins both inline blocks and excludes private actor data",()=>{
  const html=strictReport(fixture);
  assert.equal(html.match(/<script>/g)?.length,1);
  assert.doesNotMatch(html,/PrivateActor|unsafe-inline|innerHTML|<script src/);
  assert.match(html,/default-src 'none'/);
  for (const body of [script(html),html.match(/<style>([\s\S]*)<\/style>/)![1]]) {
    const hash=createHash("sha256").update(body).digest("base64");
    assert.ok(html.includes("'sha256-"+hash+"'"));
  }
  assert.throws(()=>strictReport({}),/strict replay audit/);
});

test("generated program prioritizes counts, filters, and shows ledger examples as text",()=>{
  class Element {
    value="";textContent="";children:Element[]=[];
    click=()=>{};oninput=()=>{};onchange=()=>{};
    append(...nodes:Element[]){this.children.push(...nodes);}
    replaceChildren(...nodes:Element[]){this.children=nodes;}
    add(n:Element){this.append(n);}
    setAttribute(){}
    addEventListener(_:string,fn:()=>void){this.click=fn;}
  }
  const tabs=[new Element(),new Element(),new Element()];
  const nodes:Record<string,Element>={};
  const document={querySelectorAll:()=>tabs,createElement:()=>new Element(),
    getElementById:(id:string)=>nodes[id]??=new Element()};
  runInNewContext(script(strictReport(fixture)),{document,Option:Element},{timeout:2000});
  const rows=()=>nodes.body.children.map(row=>row.children.map(c=>c.textContent));
  assert.deepEqual(rows()[0],["14","Spell",name,"missing beam host","#7  Raid","0:02.134"]);
  nodes.search.value="55 beam";nodes.search.oninput();
  assert.equal(rows().length,1);
  nodes.search.value="";nodes.fight.value="9";nodes.fight.onchange();
  assert.equal(rows().length,0);
  nodes.fight.value="7";tabs[2].click();
  assert.deepEqual(rows()[0],["4","Classified","cast","cast release","#7  Raid","0:01.100"]);
});
