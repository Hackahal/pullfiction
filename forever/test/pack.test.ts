import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { gzipSync } from "node:zlib";
import { openPack } from "../tools/pack.ts";

function fixture(t: TestContext) {
  const path = mkdtempSync(join(tmpdir(), "forever-pack-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  mkdirSync(join(path, "chunks"));
  const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  const chunks: Record<string, { bytes: number; rawBytes: number }> = {};
  const parts = ["xabc", "ydef"].map(text => {
    const data = gzipSync(text);
    const chunk = hash(data);
    chunks[chunk] = { bytes: data.length, rawBytes: text.length };
    writeFileSync(join(path, "chunks", chunk + ".bin.gz"), data);
    return { chunk, offset: 1, length: 3 };
  });
  const file = { parts, bytes: 6, sha256: hash(Buffer.from("abcdef")) };
  const manifest = {
    schema: 1, status: "ready", revision: "a".repeat(64), chunks,
    build: { product: "wowf", version: "1.60.1.71346", buildKey: "b".repeat(32) },
    files: { "map:2981": file },
  };
  const open = () => {
    writeFileSync(join(path, "manifest.json"), JSON.stringify(manifest));
    return openPack(path);
  };
  return { path, manifest, file, open };
}

test("reads exact slices in order without sharing mutable bytes", t => {
  const { open, manifest } = fixture(t);
  const { build, revision, read } = open();
  assert.deepEqual(build, manifest.build);
  assert.equal(revision, manifest.revision);
  read("map:2981").fill(0);
  assert.deepEqual(read("map:2981"), Buffer.from("abcdef"));
  assert.throws(() => read("constructor"), /Missing/);
  manifest.build.product = "wow_classic_era";
  assert.throws(open, /wowf/);
});

test("rejects malformed ranges and mismatched resource metadata", t => {
  const { open, file } = fixture(t);
  const read = () => open().read("map:2981");
  file.bytes++;
  assert.throws(read, /File size/);
  file.bytes--;
  file.sha256 = "0".repeat(64);
  assert.throws(read, /File SHA/);
  file.parts[1].offset++;
  assert.throws(read, /chunk reference/);
  file.parts[1].offset--;
  file.parts[1].chunk = "../escape";
  assert.throws(read, /chunk reference/);
});

test("checks stored size, compressed bytes and decompressed size on demand", t => {
  const { path, open, file, manifest } = fixture(t);
  const id = file.parts[0].chunk;
  const meta = manifest.chunks[id];
  const read = () => open().read("map:2981");
  meta.rawBytes++;
  assert.throws(read, /Decoded chunk size/);
  meta.rawBytes--;
  meta.bytes++;
  assert.throws(read, /Chunk size/);
  meta.bytes--;
  const pack = open();
  writeFileSync(join(path, "chunks", id + ".bin.gz"), Buffer.alloc(meta.bytes));
  assert.throws(() => pack.read("map:2981"), /Chunk SHA/);
});
