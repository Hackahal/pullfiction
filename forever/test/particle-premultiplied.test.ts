import assert from "node:assert/strict";
import test from "node:test";
import {OneFactor,OneMinusSrcAlphaFactor,Texture} from "three";
import {sprites} from "../src/particle-sprites.ts";
import {program} from "../src/webgpu-shaders.ts";

function sprite(modern:number, blend=7, txac=0){
  const keys=modern&0x10000000 ? ["base","second","third"] : ["base"];
  const {mesh}=sprites({keys,modern,blend,txac,flags:modern&0xffff,columns:1,rows:1,zoom:[1,1]},
    ()=>new Texture(),1);
  return {material:mesh.material,gpu:program(mesh.material).code};
}

test("combined blend 7 decodes before gain, retaining independent source coverage",()=>{
  // Arcane Orb, Runic Tempest, then independent RGB/alpha gain flags.
  for(const [flags,txac,gain,alpha] of [
    [0x70830021,0,4,4], [0x708b0231,0,4,4], [0x50821421,0,4,2], [0x30820001,0x303,2,4],
  ]){
    const {material,gpu}=sprite(flags,7,txac);
    assert.equal(material.blendSrc,OneFactor);
    assert.equal(material.blendDst,OneMinusSrcAlphaFactor);
    assert.equal(material.defines.THREE_COLORS,gain===4);
    assert.equal(material.defines.ALPHA_SCALE,alpha.toFixed(1));
    const gl=material.fragmentShader.split("#elif defined(MULTI) && BLEND == 7")[1].split("#elif")[0];
    assert.match(gl,/if \(volume\[0\].w > 0\.\)/);
    assert.match(gl,/#ifdef THREE_COLORS\s+const float gain = 4\.;\s+#else\s+const float gain = 2\.;/);
    assert.ok(gl.includes("pow(max(result.rgb / gain, vec3(0.)), vec3(2.2))"));
    assert.ok(gl.includes("vec4(sqrt(decoded * gain), clamp(result.a, 0., 1.))"));
    assert.ok(gpu.includes("let gain="+gain+".;"));
    assert.ok(gpu.includes("other.a*"+alpha.toFixed(1)));
    assert.match(gpu,/if\(t\.a<i\.d\.x[^}]+discard;\}\s+if\(volume\[0\].w>0\.\)/);
    assert.ok(gpu.includes("pow(max(rgb/gain,vec3f(0.)),vec3f(2.2))"));
    assert.match(gpu,/rgb=sqrt\(decoded\*gain\);\s+alpha=saturate\(alpha\);/);
    assert.ok(!gpu.includes("rgb*=alpha"));
    assert.ok(gpu.includes("rgb*=intensity;"));
    assert.ok(gpu.includes("lit*=lit"));
  }
});

test("only combined blend 7 gets the independent linear gain path",()=>{
  const single=sprite(0x60840021);
  assert.equal(single.material.defines.MULTI,false);
  assert.ok(!single.gpu.includes("sqrt(decoded*gain)"));
  for(const blend of [0,1,2,3,4,5,6]){
    const {gpu}=sprite(0x70831221,blend);
    assert.ok(!gpu.includes("sqrt(decoded*gain)"));
    if(blend===4)assert.ok(gpu.includes("sqrt(linearRGB*gain*saturate(alpha))"));
  }
});
