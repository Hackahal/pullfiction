import type {Plugin} from "esbuild";
import {readFileSync} from "node:fs";

// Three r187 builds its matrices from integer array literals. Repeatedly
// creating and animating rigs in a long-lived browser degrades the speed of
// the shared matrix operations. Use fixed double precision from allocation,
// including matrices that Three creates internally. Neither Three's math
// nor the Float32 conversion at GPU upload changes.
export const replayMatrices:Plugin={
  name:"replay-matrices",
  setup(build){
    build.onLoad({filter:/[/\\]three[/\\]build[/\\]three\.core\.js$/},({path})=>{
      const source=readFileSync(path,"utf8");
      const seen=new Set<number>();
      const contents=source.replace(/this\.elements\s*=\s*\[([01,\s]+)\];/g,(match,body:string)=>{
        const values=body.split(",").filter(v=>v.trim()).map(Number);
        const n=Math.sqrt(values.length);
        if(![2,3,4].includes(n)||!values.every((v,i)=>v===Number(i%(n+1)===0)))return match;
        if(seen.has(n))throw Error("Duplicate Three matrix initializer");
        seen.add(n);
        return "this.elements = new Float64Array(["+body+"]);";
      });
      if(seen.size!==3)throw Error("Review replay matrix storage against the installed Three version");
      return {contents,loader:"js"};
    });
  }
};
