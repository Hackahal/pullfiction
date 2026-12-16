// The tooltip service uses Classic Plus (16) for Forever. Keep this explicit:
// the same ID can have different effects in the other versions of the game.
export type Lookup={kind:"item"|"spell";id:number};
export type Line={text:string;tone:"stat"|"muted"|"bonus"|"gold"|"set"|"effect"};
export type Reference={name:string;lines:Line[];aura:Line[]};

export function lookup(item?:string,spell?:string):Lookup|undefined{
  const raw=item||spell;
  if(!raw||!/^[1-9]\d{0,8}$/.test(raw))return;
  return {kind:item?"item":"spell",id:Number(raw)};
}

const entities:Record<string,string>={amp:"&",nbsp:" ",quot:'"',apos:"'",lt:"<",gt:">",ndash:"–",mdash:"—",rsquo:"’",hellip:"…"};
function decode(s:string){
  return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi,(original,key:string)=>{
    if(!key.startsWith("#"))return Object.hasOwn(entities,key)?entities[key]:original;
    const code=key[1]==="x"?parseInt(key.slice(2),16):Number(key.slice(1));
    return code>=32&&code<=0x10ffff?String.fromCodePoint(code):"";
  });
}

// Read presentation lines only. Never insert remote HTML, styles, images or links.
// Set members are variant-specific and the unconfigured tooltip always reports
// its own equipped count. Only the replay can establish which pieces were worn.
function lines(html:unknown,name:string,item:boolean,aura=false){
  const result:Line[]=[];
  if(typeof html!=="string"||html.length>65536)return result;
  const text=html.replace(/<!--[\s\S]*?-->/g,"")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,"")
    .replace(/<div\b[^>]*class=["'][^"']*\b(?:indent|whtt-sellprice)\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,"\n")
    .replace(/<th\b[^>]*>/gi,"   ·   ")
    .replace(/<\/?(?:table|tr|div|br|p|li)\b[^>]*>/gi,"\n")
    .replace(/<[^>]*>/g,"");
  for(const raw of text.split("\n")){
    let s=decode(raw).replace(/\s+/g," ").trim();
    if(s.startsWith(name+" · "))s=s.slice(name.length+3);
    if(!s||s===name||/^(?:· |Level \d+$|Binds |Durability |Sell Price:|Talent$|Item Level \d+$)/i.test(s))continue;
    if(aura&&/\bremaining\.?$/i.test(s))continue;
    const set=item&&/ \(\d+\/\d+\)$/.test(s);
    if(set)s=s.replace(/ \(\d+\/\d+\)$/,"");
    const tone:Line["tone"]=set?"set":/^\(\d+\) Set\s*:/.test(s)?"bonus":
      /^(Equip:|Use:|Chance on hit:)/i.test(s)?"effect":/^(?:Classes:|Requires |Unique|Cooldown:)/.test(s)?"muted":
      item||/^(?:\d|Instant|Channeled|Melee Range|Passive)/.test(s)?"stat":"gold";
    result.push({text:s.replace(/^(\(\d+\)) Set\s*:\s*/,"$1 "),tone});
  }
  return result;
}

export function parseReference(data:unknown,kind:Lookup["kind"]):Reference|undefined{
  if(!data||typeof data!=="object"||!("name" in data)||typeof data.name!=="string"||!data.name||!("tooltip" in data))return;
  const name=decode(data.name);
  const base=lines(data.tooltip,name,kind==="item");
  const aura=kind==="spell"&&"buff" in data?lines(data.buff,name,false,true):[];
  if(base.length||aura.length)return {name,lines:base,aura};
}

export const tipKey=(q:Lookup)=>q.kind+"/"+q.id;
export function referenceCache(request:typeof fetch=fetch,now=Date.now){
  type Entry={expires:number;value:Promise<Reference|undefined>};
  const cache=new Map<string,Entry>();
  function get(q:Lookup){
    const key=tipKey(q);
    const hit=cache.get(key);
    if(hit&&hit.expires>now())return hit.value;
    // The only request data is a numeric game ID and the game version/locale.
    const read=async()=>{
      try{
        const r=await request("https://nether.wowhead.com/tooltip/"+key+"?dataEnv=16&locale=0",{
          credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",signal:AbortSignal.timeout(4500)
        });
        if(r.ok)return parseReference(await r.json(),q.kind);
      }catch{ /* Local details stay on screen if the reference is unavailable. */ }
    };
    const entry:Entry={expires:Infinity,value:read()};
    cache.delete(key);
    if(cache.size>=384)cache.delete(cache.keys().next().value!);
    cache.set(key,entry);
    void entry.value.then(v=>{entry.expires=now()+(v?3600000:60000);});
    return entry.value;
  }
  return {get,has:(q:Lookup)=>(cache.get(tipKey(q))?.expires??0)>now()};
}
