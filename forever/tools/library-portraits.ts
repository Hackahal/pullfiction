import type {openPack} from "./pack.ts";
import {portrait} from "./portrait.ts";
import {gzipSync} from "node:zlib";
import {mkdirSync,writeFileSync} from "node:fs";

// The display IDs below come from the Forever NPC catalog and the observed
// actors in these fights. No game textures or renders are checked in.
const subjects:Record<number,[number,number,number,number]>={
  // display, zoom, vertical adjustment, viewing angle
  3337:[136071,2.35,-.044,-.46],3338:[140148,1.5,.1,.65],3339:[136165,2.18,-.045,.43],
  3340:[140324,1.95,.11,-.54],3341:[136065,2.36,-.11,-.38],3342:[138023,2.24,-.042,.48],
  3343:[136167,2.26,-.04,-.39],3344:[137771,1.5,.044,.45],3345:[138177,1.45,.16,-.5],
  3346:[136184,2.08,.16,.45],3347:[136168,2.35,-.057,-.55],3348:[137726,2.3,-.08,.4],
  3349:[136172,2.19,-.054,-.35],3491:[141938,1.52,.11,-.31],3486:[145087,1.61,.12,.32],
  251084:[8570,1.3,.05,.92]
};
export function preparePortraits(pack:ReturnType<typeof openPack>){
  const c=JSON.parse(pack.read("catalog:creatures").toString("utf8"));
  const atlas:Record<string,string>={};
  for(const [id,[displayID,zoom,rise,angle]] of Object.entries(subjects)){
    const d=c.displays[displayID],extra=c.extras[d?.extraDisplayID],model=c.models[d?.modelID];
    if(!model)continue;
    const fileDataID=extra?.race===4?extra.sex?120590:120791:model.fileDataID;
    if(!pack.has("model:id:"+fileDataID))continue;
    try{
      const pixels=portrait({...d,displayID,fileDataID,bakeFileDataID:extra?.bakeFileDataID??0},pack.read,{size:112,zoom,rise,angle});
      atlas[id]=gzipSync(Buffer.from(pixels,"base64")).toString("base64");
    }catch(error){console.warn("Could not render library artwork for encounter",id,String(error));}
  }
  mkdirSync("private",{recursive:true});
  writeFileSync("private/raid-art.json",JSON.stringify(atlas));
}
