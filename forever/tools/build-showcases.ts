import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {gunzipSync,gzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {selectedKill,selectedKills} from "../src/guide-examples.ts";
import {prepare} from "./run-import.ts";

// Offline maintenance command. Never expose a write route or the source reports.
const folder="private/showcases";
mkdirSync(folder,{recursive:true});
const input=process.argv.find(a=>a.startsWith("--archive="))?.slice(10);
if(input){
  const buffer=readFileSync(input);
  let p=0;
  while(p<buffer.length){
    const end=buffer.indexOf(10,p);
    if(end<0||end>p+24)throw Error("Invalid archive header");
    const [id,n]=buffer.subarray(p,end).toString().split(" ").map(Number);
    const kill=selectedKills.get(id);
    if(!kill||n<=0||!Number.isSafeInteger(n)||end+n>=buffer.length)throw Error("Invalid recording");
    const data=buffer.subarray(end+1,end+1+n);
    p=end+1+n;
    const raw=JSON.parse(gunzipSync(data,{maxOutputLength:64*1024*1024}).toString());
    const f=raw.fight;
    if(raw.report.code!==kill.code||!f.kill||f.id!==kill.fight||f.endTime-f.startTime!==kill.duration||f.encounterID!==id||!raw.events.length)
      throw Error("Unexpected recording "+id);
    writeFileSync(folder+"/"+id+".json.gz",data);
  }
}
// The last Anara lesson takes place on a wipe. Extract only that attempt
// and the kill from the private server recording so both share actor IDs.
const report=process.argv.find(a=>a.startsWith("--anara="))?.slice(8);
const pair=folder+"/3341-run.json.gz";
if(report){
  const raw=JSON.parse(readFileSync(report,"utf8"));
  const chapters=raw.fight.chapters.filter((c:{id:number})=>c.id===39||c.id===41);
  if(raw.report.code!==selectedKills.get(3341)!.code||chapters.length!==2||
    chapters.some((c:{encounterID:number})=>c.encounterID!==3341))throw Error("Expected Anara attempts");
  raw.fight={...raw.fight,chapters,startTime:chapters[0].startTime,endTime:chapters[1].endTime};
  raw.events=raw.events.filter((e:{fight:number})=>e.fight===39||e.fight===41);
  writeFileSync(pair,gzipSync(JSON.stringify(raw)));
}
for(const [id,kill] of selectedKills){
  const file=id===3341?pair:folder+"/"+id+".json.gz",dir=folder+"/"+id;
  if(!existsSync(file))throw Error("Missing archive "+file);
  const source=readFileSync(file);
  const digest=createHash("sha256").update(source).digest("hex");
  const index=dir+"/index.json";
  if(existsSync(index)&&JSON.parse(readFileSync(index,"utf8")).digest===digest&&!process.argv.includes("--rebuild"))continue;
  const body=new Uint8Array(gunzipSync(source));
  const result=await prepare({kind:id===3341?"forever-run":"forever-pull",body,archive:true,shared:new Set(["/world/249","/world/2981","/world/3052"])},AbortSignal.timeout(120000));
  const routes=result.routes;
  const raid=JSON.parse(Buffer.from(routes.get("/raid.json")!.body).toString());
  if(!selectedKill(id,raid))throw Error("Wrong showcase "+id);
  const resources=new Set<string>();
  let map:number|undefined;
  for(const chapter of raid.chapters){
    const res=routes.get("/chapter/"+chapter.id)!;
    const scene=JSON.parse((res.encoding?gunzipSync(res.body):Buffer.from(res.body)).toString());
    map=scene.map;
    for(const key of scene.resources)resources.add(key);
  }
  mkdirSync(dir,{recursive:true});
  const paths:string[]=[];
  for(const [path,r] of routes){
    if(path.startsWith("/icon/")){
      const name="private/showcases/"+path.slice(6);
      if(!existsSync(name))writeFileSync(name,r.body);
    }else{
      writeFileSync(dir+"/"+paths.length+".gz",r.encoding?r.body:gzipSync(r.body,{level:5}));
    }
    paths.push(path);
  }
  writeFileSync(index,JSON.stringify({digest,paths,resources:[...resources],map,recording:raid.recording,fight:kill.fight}));
  console.log("Prepared",id,raid.chapters.length,"chapters");
}
