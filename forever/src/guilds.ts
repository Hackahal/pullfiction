type Row=Record<string,unknown>;
const row=(x:unknown):x is Row=>!!x&&typeof x==="object"&&!Array.isArray(x);
const text=(x:unknown)=>typeof x==="string"?x.trim().normalize("NFC"):"";
function guild(x:Row){
  const name=text(x.guildName)||text(row(x.guild)?x.guild.name:x.guild);
  return name&&name.length<=64&&!/[<>\u0000-\u001f]/.test(name)?name:undefined;
}

// Resolve once per report. A report's owning guild isn't evidence that a
// particular character is a member. Outside rosters require a realm, region,
// full character name and class match, and always yield to recorded data.
export function guildIndex(raw:unknown,roster?:unknown){
  const result=new Map<number,string>();
  if(!row(raw)||!Array.isArray(raw.actors))return result;
  const data=row(raw.playerDetails)&&raw.playerDetails.data;
  const groups=row(data)&&row(data.playerDetails)?Object.values(data.playerDetails):[];
  const details=groups.filter(Array.isArray).flat().filter(row);
  const external=new Map<string,Set<string>>();
  const key=(a:Row,region:unknown)=>[region,a.server,a.name,a.subType].map(v=>text(v).toLowerCase()).join("\n");
  if(roster!==undefined){
    if(!Array.isArray(roster))throw Error("Expected an array of guild roster entries");
    for(const entry of roster){
      if(!row(entry)||!guild(entry)||![entry.region,entry.server,entry.name,entry.subType].every(text))
        throw Error("Incomplete guild roster entry");
      const k=key(entry,entry.region);
      if(!external.has(k))external.set(k,new Set());
      external.get(k)!.add(guild(entry)!);
    }
  }
  for(const a of raw.actors){
    if(!row(a)||a.type!=="Player"||typeof a.id!=="number")continue;
    const matches=details.filter(d=>d.id===a.id&&(!d.guid||d.guid===a.gameID)&&(!d.name||text(d.name)===text(a.name)));
    const recorded=new Set([a,...matches].map(guild).filter((g):g is string=>!!g));
    if(recorded.size>1)continue;
    let value=recorded.values().next().value;
    if(!value&&row(a.profile)&&a.profile.source==="wcl")value=guild(a.profile);
    if(!value&&external.size){
      const regions=new Set([a,...matches].map(d=>text(d.region).toLowerCase()).filter(Boolean));
      if(regions.size===1){
        const found=external.get(key(a,regions.values().next().value));
        if(found?.size===1)value=found.values().next().value;
      }
    }
    if(value)result.set(a.id,value);
  }
  return result;
}
