import {comparisonFile,type Destination} from "./comparison-file.ts";
import type {Combat} from "./hud-combat.ts";
import type {RecordEvent} from "./evidence.ts";

export type Request={file:File;destination:Destination}|{id:number;spells:Combat["spells"]}|"next";
let index:ReturnType<typeof comparisonFile>|undefined;
let records:RecordEvent[]=[],cursor=0;

self.onmessage=async({data}:MessageEvent<Request>)=>{
  try{
    if(data==="next"){
      const batch=records.slice(cursor,cursor+384);
      cursor+=batch.length;
      const done=cursor===records.length;
      self.postMessage({batch,done});
      if(done)records=[];
    }else if("file" in data){
      const input=JSON.parse(await data.file.text());
      index=comparisonFile(input,data.destination);
      self.postMessage({ref:index.ref});
    }else{
      const sample=index!.read(data.id,data.spells);
      records=sample.data.events;cursor=0;
      sample.data.events=[];
      self.postMessage({sample});
    }
  }catch(e){
    self.postMessage({error:e instanceof SyntaxError?"Unreadable JSON file":e instanceof Error?e.message:"Cannot read comparison"});
  }
};
