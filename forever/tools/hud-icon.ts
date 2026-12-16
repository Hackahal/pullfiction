import {crc32,deflateSync} from "node:zlib";
import {encodeIcon} from "../src/png.ts";
export function iconPNG(bytes:Uint8Array){return encodeIcon(bytes,crc32,data=>deflateSync(data,{level:3}));}
