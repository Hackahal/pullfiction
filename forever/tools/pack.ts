import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

type Part = { chunk: string; offset: number; length: number };
type Manifest = {
  schema: number;
  status: string;
  build: { product: "wowf"; version: string; buildKey: string };
  revision: string;
  files: Record<string, { bytes: number; sha256: string; parts: Part[] }>;
  chunks: Record<string, { bytes: number; rawBytes: number }>;
};

const digest = /^[a-f0-9]{64}$/;
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const size = (n: number) => Number.isSafeInteger(n) && n > 0;

/** Verify files lazily. Several actors typically share many small BLPs packed
 * in a handful of chunks. Bound the extraction cache independently of file count. */
export function openPack(path: string) {
  const manifest: Manifest = JSON.parse(readFileSync(join(path, "manifest.json"), "utf8"));
  const { build, revision, chunks, files } = manifest;
  if (manifest.schema !== 1 || manifest.status !== "ready" || build?.product !== "wowf" ||
      typeof build.version !== "string" || !build.version ||
      typeof build.buildKey !== "string" || !/^[a-f0-9]{32}$/.test(build.buildKey) ||
      typeof revision !== "string" || !digest.test(revision) ||
      !chunks || typeof chunks !== "object" || Array.isArray(chunks) ||
      !files || typeof files !== "object" || Array.isArray(files))
    throw Error("Expected a ready wowf pack");

  const recent = new Map<string, Buffer>();
  let retained = 0;
  function chunk(hash: string): Buffer {
    const stored = recent.get(hash);
    if (stored) {
      recent.delete(hash);
      recent.set(hash, stored);
      return stored;
    }
    const meta = chunks[hash];
    const file = join(path, "chunks", hash + ".bin.gz");
    if (statSync(file).size !== meta.bytes) throw Error("Chunk size mismatch");
    const packed = readFileSync(file);
    if (sha256(packed) !== hash) throw Error("Chunk SHA-256 mismatch");
    const data = gunzipSync(packed, { maxOutputLength: meta.rawBytes });
    if (data.length !== meta.rawBytes) throw Error("Decoded chunk size mismatch");
    recent.set(hash, data);
    retained += data.length;
    while (retained > 192 * 1024 * 1024) {
      const first = recent.keys().next().value!;
      retained -= recent.get(first)!.length;
      recent.delete(first);
    }
    return data;
  }

  function read(key: string): Buffer {
    const file = Object.hasOwn(files, key) && files[key];
    if (!file) throw Error(`Missing pack resource: ${key}`);
    if (!size(file.bytes) || !digest.test(file.sha256) || !Array.isArray(file.parts))
      throw Error("Invalid file metadata");
    let total = 0;
    for (const { chunk: hash, offset, length } of file.parts) {
      const meta = chunks[hash];
      if (typeof hash !== "string" || !digest.test(hash) || !meta ||
          !size(meta.bytes) || !size(meta.rawBytes) || !Number.isSafeInteger(offset) ||
          offset < 0 || !size(length) || length > meta.rawBytes - offset)
        throw Error("Invalid chunk reference");
      total += length;
    }
    if (total !== file.bytes) throw Error("File size mismatch");
    const output = Buffer.alloc(total);
    let cursor = 0;
    for (const { chunk: hash, offset, length } of file.parts)
      cursor += chunk(hash).copy(output, cursor, offset, offset + length);
    if (sha256(output) !== file.sha256) throw Error("File SHA-256 mismatch");
    return output;
  }
  return { build, revision, read, has: (key: string) => Object.hasOwn(files, key),
    release() { recent.clear(); retained = 0; } };
}
