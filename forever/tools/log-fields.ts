/** Counts occurrences, not the number of times a consumer reads them.
 * The example, if available, is an absolute log timestamp in milliseconds. */
export type FieldRow={path:string;present:number;read:number;example?:number};
const object=(v:unknown):v is Record<string,unknown>=>v!==null && typeof v==="object";

// Each field name gets a stable bit within its parent schema. A million
// events with the same shape share all paths and counter definitions.
class Field {
  path:string;
  slot:number;
  children?:Map<string,Field>;
  element?:Field;
  present=0;
  read=0;
  example?:number;
  constructor(path:string,slot=0) {
    this.path=path;
    this.slot=slot;
  }
  child(key:string,array:boolean):Field {
    if (array) return this.element ??= new Field(this.path+"[]");
    const children=this.children ??= new Map();
    let field=children.get(key);
    if (!field) {
      field=new Field(this.path+"."+key,children.size);
      children.set(key,field);
    }
    return field;
  }
}

// Most event objects fit in one word. Array elements use their individual
// indices even though the report groups them under one [] path.
class Access implements ProxyHandler<object> {
  schema:Field;
  proxy:object;
  bits=0;
  overflow?:number[];
  nested?:Record<string,Access>;
  constructor(source:object,schema:Field) {
    this.schema=schema;
    this.proxy=new Proxy(source,this);
  }
  get(target:object,key:string|symbol,receiver:unknown):unknown {
    const value=Reflect.get(target,key,receiver);
    if (typeof key!=="string" || value==null || !Object.hasOwn(target,key)) return value;
    const array=Array.isArray(target);
    if (array && key==="length") return value;
    const field=this.schema.child(key,array);
    const i=array ? Number(key) : field.slot;
    if (i<32) this.bits|=1<<i;
    else (this.overflow ??= [])[i>>>5]|=1<<i;
    if (!object(value)) return value;
    const nested=this.nested ??= Object.create(null);
    return (nested[key] ??= new Access(value,field)).proxy;
  }
  seen(i:number) {
    return !!((i<32 ? this.bits : this.overflow?.[i>>>5] ?? 0) & (1<<i));
  }
}

/** Wrap only the chapter's events. Call summary after the production pass,
 * then release both the instrumented input and this function's result.
 * Reflective key enumeration and presence checks never trigger get. */
export function logFields(raw:unknown):{instrumented:unknown;summary:()=>FieldRow[]} {
  if (!object(raw) || !Array.isArray(raw.events)) throw Error("Missing log events for field audit");
  const events:unknown[]=raw.events;
  const types=new Map<string,Field>(), roots:Access[]=[];
  const instrumented={...raw,events:events.map((event,i)=>{
    if (!object(event)) return event;
    const type=typeof event.type==="string" && event.type || "(missing)";
    let schema=types.get(type);
    if (!schema) { schema=new Field(type); types.set(type,schema); }
    const root=new Access(event,schema);
    roots[i]=root;
    return root.proxy;
  })};
  function summary() {
    const fields:Field[]=[];
    function inspect(source:Record<string,unknown>,schema:Field,access:Access|undefined,time?:number) {
      const array=Array.isArray(source);
      for (const key of Object.keys(source)) {
        const value=source[key];
        if (value==null) continue;
        const field=schema.child(key,array);
        if (!field.present++) fields.push(field);
        if (access?.seen(array ? Number(key) : field.slot)) field.read++;
        else if (time!==undefined && (field.example===undefined || time<field.example)) field.example=time;
        if (object(value)) inspect(value,field,access?.nested?.[key],time);
      }
    }
    // Visit the original JSON, never the observing proxies. Count fields
    // even when an entire nested branch was skipped by the application.
    for (let i=0;i<events.length;i++) {
      const event=events[i];
      if (object(event)) inspect(event,roots[i].schema,roots[i],
        typeof event.timestamp==="number" && Number.isSafeInteger(event.timestamp) ? event.timestamp : undefined);
    }
    return fields.map(field=>{
      const {path,present,read,example}=field;
      field.present=field.read=0;
      field.example=undefined;
      return {path,present,read,...(example!==undefined && {example})};
    }).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  }
  return {instrumented,summary};
}
