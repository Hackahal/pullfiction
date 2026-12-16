import type { FieldRow } from "./log-fields.ts";
type Reading={present:number;read:number;reached:number;exampleID?:number};
const object=(o:unknown):o is Record<string,unknown>=>o!==null && typeof o==="object";
const numberKey=/^-?\d+$/;

// Instrument actual JSON inputs. The denominator comes from a second full
// walk of the original objects, so the walker cannot give itself credit.
export function fieldAudit() {
  const sources=new Map<string,unknown>();
  const seen=new WeakMap<object,Set<string>>(), proxies=new WeakMap<object,object>();
  function wrap<T>(v:T):T {
    if (!object(v)) return v;
    const existing=proxies.get(v);
    if (existing) return existing as T;
    const fields=new Set<string>();
    seen.set(v,fields);
    const proxy=new Proxy(v,{get(target,k,receiver) {
      const value=Reflect.get(target,k,receiver);
      if (typeof k!=="string" || !Object.hasOwn(target,k) || Array.isArray(target) && k==="length") return value;
      fields.add(k);
      return wrap(value);
    }});
    proxies.set(v,proxy);
    return proxy;
  }
  function watch<T>(name:string,v:T):T {
    if (sources.has(name)) throw Error("Duplicate catalog "+name);
    sources.set(name,v);
    return wrap(v);
  }
  function summarize() {
    const counters=new Map<string,Reading>();
    function visit(v:unknown,path:string,reached:boolean,example?:number) {
      if (!object(v)) return;
      const fields=seen.get(v), arr=Array.isArray(v);
      for (const k of Object.keys(v)) {
        const child=v[k];
        if (child==null) continue;
        const numeric=!arr && numberKey.test(k);
        const next=path+(arr?"[]":numeric?"{}":"."+k);
        const row=counters.get(next) ?? {present:0,read:0,reached:0};
        if (!row.present++) counters.set(next,row);
        const used=!!fields?.has(k);
        const sample=numeric?Number(k):example;
        // A catalog can contain millions of unrelated spell IDs. Expose all
        // of them in 'present' but keep unrelated subtrees outside the gate.
        const inScope=numeric ? used : reached;
        if (inScope) row.reached++;
        if (used) row.read++;
        else if (inScope && sample!==undefined) row.exampleID ??= sample;
        visit(child,next,inScope,sample);
      }
    }
    for (const [name,value] of sources) visit(value,name,true);
    return [...counters].map(([path,r])=>({path,...r})).sort((a,b)=>a.path.localeCompare(b.path));
  }
  return {watch,summarize};
}

export function mergeFields(out:Map<string,FieldRow>,fields:FieldRow[]) {
  for (const f of fields) {
    const row=out.get(f.path);
    if (!row) out.set(f.path,{...f});
    else {
      row.present+=f.present;
      row.read+=f.read;
      if (f.example!==undefined && (row.example===undefined || row.example>f.example)) row.example=f.example;
    }
  }
}
