// Report-only abilities (including triggered effects) can have an exact
// icon filename even when they have no entry in the local spell catalogue.
// Never copy the gameplay properties of another rank with a similar name.
export function reportSpellArt(abilities:unknown,listfile:string){
  const files=new Map<string,number>();
  for(const match of listfile.matchAll(/^(\d+);interface[\\/]icons[\\/]([^\r\n/\\]+)\.blp\r?$/gim)){
    const key=match[2].toLowerCase(),id=Number(match[1]);
    files.set(key,files.has(key)&&files.get(key)!==id?0:id);
  }
  const spells=new Map<number,{name:string;iconFile?:number}>();
  if(Array.isArray(abilities))for(const a of abilities){
    if(!a||!Number.isSafeInteger(a.gameID)||a.gameID<=0||typeof a.name!=="string"||!a.name.trim())continue;
    const icon=typeof a.icon==="string"?a.icon.toLowerCase().replace(/\.(jpg|png|blp)$/,""):"";
    spells.set(a.gameID,{name:a.name,iconFile:files.get(icon)||undefined});
  }
  return spells;
}
