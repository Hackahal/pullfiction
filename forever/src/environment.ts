import {chunks,type WorldGeometry} from "./stage.ts";

type XYZ=[number,number,number];
export type FogBox={id:number;position:XYZ;rotation:[number,number,number,number];extent:XYZ;color:XYZ;density:number};
export type Environment={fogs:FogBox[];points:{position:XYZ;color:number;start:number;end:number;power:number}[]};
export function environmentKey(world:WorldGeometry,suffix:"fogs"|"lgt"){
  const directory=world.terrain[0]?.key.split("/").at(-2)??String(world.map);
  return "world:world/maps/"+directory+"/"+directory+"_"+suffix+".wdt";
}
const view=(bytes:Uint8Array)=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
function number(data:DataView,i:number){
  const n=data.getFloat32(i,true);
  if(!Number.isFinite(n))throw Error("Non-finite WDT environment value");
  return n;
}
const xyz=(d:DataView,i:number):XYZ=>[number(d,i),number(d,i+4),number(d,i+8)];

// MPHD references separate _fogs and _lgt satellites. VFEX is repeated,
// and order is not a reliable join key. Keep their game-space coordinates.
export function readEnvironment(fog?:Uint8Array,light?:Uint8Array):Environment {
  const result:Environment={fogs:[],points:[]};
  const sizes=new Map<number,XYZ>();
  if(fog){
    const records=[...chunks(fog)];
    for(const {tag,body} of records)if(tag==="VFEX"&&body.length===96){
      const d=view(body);
      sizes.set(d.getUint32(68,true),xyz(d,4));
    }
    for(const {tag,body} of records)if(tag==="VFOG"){
      if(body.length%104)throw Error("Unsupported VFOG stride");
      const d=view(body);
      for(let i=0;i<body.length;i+=104){
        const id=d.getUint32(i+100,true),extent=sizes.get(id);
        // Forever's paired extension triples vary with the footprint and
        // height of each layer. Treat them as local half extents.
        if(!extent||extent.some(n=>n<=0))continue;
        result.fogs.push({id,extent,position:xyz(d,i+28),color:xyz(d,i),density:number(d,i+12),
          rotation:[...xyz(d,i+44),number(d,i+56)]});
      }
    }
  }
  if(light)for(const {tag,body} of chunks(light))if(tag==="MPL3"){
    if(body.length%56)throw Error("Unsupported MPL3 stride");
    const d=view(body);
    for(let i=0;i<body.length;i+=56){
      const end=number(d,i+24),power=number(d,i+28);
      if(end>0&&power>0)result.points.push({position:xyz(d,i+8),color:d.getUint32(i+4,true),
        start:number(d,i+20),end,power});
    }
  }
  return result;
}
