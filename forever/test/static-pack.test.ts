import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {gunzipSync} from "node:zlib";
import {packWriter,digest} from "../tools/static-pack.ts";
import {checkIndex,unpack} from "../src/static-pack.ts";
import {normalizeCallback,registeredCallback} from "../src/wcl/production-callback.ts";
import {decodeInputs} from "../tools/hosted-release.ts";

test("a modified hosted release fails before decompression or compilation",()=>{
  assert.throws(()=>decodeInputs(Buffer.from("invalid")),/checksum mismatch/);
});

test("static game pack verifies the index, shared offsets and multi-file entries",t=>{
  const dir=mkdtempSync(join(tmpdir(),"pf-pack-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const writer=packWriter(dir,{build:{product:"wowf",version:"1",buildKey:"test"},revision:"a".repeat(64)});
  const files={a:"a",b:"bcd",c:"123456789",d:"abc"};
  for(const [key,value] of Object.entries(files))writer.put(key,Buffer.from(value),4);
  assert.throws(()=>writer.put("a",Buffer.from("other")));
  const read=(name:string)=>{
    const bytes=readFileSync(join(dir,name));
    assert.equal(digest(bytes)+".bin",name);
    return gunzipSync(bytes);
  };
  const index=checkIndex(JSON.parse(read(writer.finish().path).toString()));
  assert.equal(index.entries.c.length,3);
  assert.equal(index.entries.b[0][1],1);
  for(const [key,value] of Object.entries(files)){
    const parts=index.entries[key];
    assert.equal(Buffer.from(unpack(parts,parts.map(([i])=>read(index.chunks[i][0]+".bin")))).toString(),value);
  }
  assert.throws(()=>checkIndex({...index,revision:"bad"}));
  assert.throws(()=>checkIndex({...index,edition:"classic"} as any));
  assert.throws(()=>unpack([[0,1,1]],[new Uint8Array(1)]));
  assert.throws(()=>unpack([[0,0,1]],[]));
});

test("only the production Forever root maps to the original Warcraft Logs callback",()=>{
  const origin="https://forever.pullfiction.com";
  const query="?code=test%2B1&state=pf-rank-test";
  assert.equal(registeredCallback(origin),"https://pullfiction.com/");
  assert.equal(normalizeCallback(new URL(origin+"/"+query)).href,registeredCallback(origin)+query);
  for(const url of [origin+"/other",origin+"/#other",origin+".invalid/","http://127.0.0.1:8096/"]){
    assert.equal(normalizeCallback(new URL(url)).href,url);
  }
});
