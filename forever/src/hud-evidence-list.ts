import type {RecordEvent} from "./evidence.ts";

export function node<K extends keyof HTMLElementTagNameMap>(tag:K,cls="",label=""){
  const el=document.createElement(tag);el.className=cls;el.textContent=label;return el;
}
export function action(label:string,fn:()=>void,cls=""){
  const b=node("button",cls,label);b.onclick=fn;return b;
}
export function choice(title:string,options:[string,string][],value:string,fn:(val:string)=>void){
  const el=node("select");el.setAttribute("aria-label",title);
  for(const [k,v] of options)el.add(new Option(v,k));
  el.value=value;el.onchange=()=>fn(el.value);return el;
}

// Keep the scroll height exact. Only attach visible rows and a short overscan,
// even for a long boss pull. Retain DOM focus when scrolling a row into view.
export function eventList<T=RecordEvent>(render:(event:T)=>HTMLElement,height=42){
  const box=node("div","evScroll evList"),pad=node("div","evPad");
  box.tabIndex=0;box.append(pad);
  let rows:T[]=[],first=-1,last=-1,live:number|undefined;
  const visible=new Map<number,HTMLElement>();
  const mark=(el:HTMLElement,i:number)=>{
    el.classList.toggle("liveEdge",i===live);
    el.classList.toggle("upcoming",live!==undefined&&i>live);
  };
  function paint(){
    if(!box.clientHeight)return;
    const lo=Math.max(0,Math.floor(box.scrollTop/height)-3);
    const hi=Math.min(rows.length,Math.ceil((box.scrollTop+box.clientHeight)/height)+3);
    if(first===lo&&last===hi)return;
    first=lo;last=hi;
    for(const [i,el] of visible)if(i<lo||i>=hi){el.remove();visible.delete(i);}
    for(let i=hi-1;i>=lo;i--){
      if(visible.has(i))continue;
      const el=render(rows[i]);el.style.top=i*height+"px";el.style.height=height+"px";
      if(live!==undefined)mark(el,i);
      visible.set(i,el);pad.insertBefore(el,visible.get(i+1)??null);
    }
  }
  box.onscroll=paint;
  function center(){
    if(live!==undefined)box.scrollTop=Math.max(0,(live+1)*height-Math.max(height,box.clientHeight*.65));
    paint();
  }
  const observer=new ResizeObserver(center);
  observer.observe(box);
  return {box,follow(index?:number){
    if(index===live)return;
    live=index;
    visible.forEach(mark);
    center();
  },forEachVisible:(fn:(item:T,el:HTMLElement)=>void)=>visible.forEach((el,i)=>fn(rows[i],el)),dispose:()=>observer.disconnect(),set(items:T[],at=0,empty="No matching events in this period",scrollTop?:number){
    live=undefined;
    rows=items;first=last=-1;visible.clear();pad.replaceChildren();
    pad.style.height=items.length*height+"px";
    if(!rows.length)pad.append(node("p","evEmpty",empty));
    box.scrollTop=scrollTop??Math.max(0,at*height-box.clientHeight/2);paint();
  }};
}

export function histogram(start:number,end:number,samples:[number,number][],seek:(ms:number)=>void,
  format:(ms:number)=>string,unit:string){
  const box=node("div","evChart"),bars=node("div","evBars"),readout=node("span");
  const count=Math.max(1,Math.min(96,Math.ceil((end-start)/1000)));
  const bins=Array<number>(count).fill(0);
  const step=Math.max(1,end+1-start)/count;
  for(const [t,n] of samples)bins[Math.min(count-1,Math.floor((t-start)/step))]+=n;
  const peak=Math.max(1,...bins);
  for(const n of bins){
    const bar=node("i");bar.style.height=n?Math.max(3,100*n/peak)+"%":"0";bars.append(bar);
  }
  const key=node("div","evLine");
  key.append(node("span","",format(start)),readout,node("span","",format(end)));
  box.append(bars,key);
  const index=(e:MouseEvent)=>Math.min(count-1,Math.max(0,Math.floor((e.clientX-bars.getBoundingClientRect().left)*count/bars.clientWidth)));
  let prior:Element|undefined;
  const reset=()=>{prior?.classList.remove("active");readout.textContent=unit+" · "+(step/1000).toFixed(1)+"s bins";};
  reset();bars.onpointerleave=reset;
  bars.onpointermove=e=>{
    const i=index(e);prior?.classList.remove("active");prior=bars.children[i];prior.classList.add("active");
    readout.textContent=format(Math.ceil(start+i*step))+" · "+bins[i].toLocaleString();
  };
  bars.onclick=e=>seek(Math.ceil(start+index(e)*step));
  bars.title="Click to seek to this interval";
  return box;
}
