import assert from "node:assert/strict";
import test from "node:test";
import {Texture} from "three";
import {sprites} from "../src/particle-sprites.ts";
import {program} from "../src/webgpu-shaders.ts";

function sprite(modern:number, blend=4, txac=0) {
  const keys=modern&0x10000000 ? ["base","second","third"] : ["base"];
  const {mesh}=sprites({
    keys, modern, blend, flags:modern&0xffff, txac, columns:1, rows:1, zoom:[1,1],
  },()=>new Texture(),1);
  const {material}=mesh;
  return {gl:material.fragmentShader, gpu:program(material).code, defines:material.defines};
}

test("combined additive sprites apply modulation and coverage once in linear light",()=>{
  // Constant gray tails, scrolling heads and independent RGB/alpha flags.
  for(const [flags,txac,gain,alpha] of [[0x70840031,0,4,4],[0x10820001,0x303,2,2],[0x50820001,0,4,2]]) {
    const {gl,gpu,defines}=sprite(flags,4,txac);
    assert.equal(defines.THREE_COLORS,gain===4);
    assert.equal(defines.ALPHA_SCALE,alpha.toFixed(1));
    assert.match(gl,/#if defined\(MULTI\) && BLEND == 4\s+if \(volume\[0\]\.w > 0\.\)/);
    assert.match(gl,/#ifdef THREE_COLORS\s+const float gain = 4\.;\s+#else\s+const float gain = 2\.;/);
    assert.ok(gl.includes("pow(max(result.rgb / gain, vec3(0.)), vec3(2.2))"));
    assert.ok(gl.includes("sqrt(linearRGB * gain * clamp(result.a, 0., 1.))"));
    assert.ok(gpu.includes("if(volume[0].w>0.)"));
    assert.ok(gpu.includes("let gain="+gain+".;"));
    assert.ok(gpu.includes("other.a*"+alpha.toFixed(1)));
    assert.ok(gpu.includes("pow(max(rgb/gain,vec3f(0.)),vec3f(2.2))"));
    assert.ok(gpu.includes("sqrt(linearRGB*gain*saturate(alpha))"));
    assert.ok(gpu.includes("else{rgb*=alpha;}"));
    assert.match(gpu,/if\(t\.a<i\.d\.x[^}]+discard;\}[\s\S]*sqrt\(linearRGB/);
  }
});

test("single-layer sparks and other combined blends keep their original equations",()=>{
  const single=sprite(0x60840021);
  assert.equal(single.defines.MULTI,false);
  assert.ok(single.gpu.includes("rgb*=alpha;alpha=0.;"));
  assert.ok(!single.gpu.includes("sqrt(linearRGB"));
  for(const blend of [0,1,2,3,5,6,7]) {
    const {gpu,defines}=sprite(0x70840031,blend);
    assert.equal(defines.BLEND,blend);
    assert.ok(!gpu.includes("sqrt(linearRGB"));
  }
});
