import {defaults,graphics,normalizeGraphics,options,setGraphics,type Graphics,type Option} from "./graphics.ts";
import {defaultRange} from "./draw-distance.ts";

const storage="forever.graphics.v1";
type Profile={mode:string;distance:number;values:Graphics};
const profiles:Record<string,Profile>={
  Low:{mode:"classic",distance:200,values:{...defaults,vegetation:50}},
  Medium:{mode:"occlusion",distance:defaultRange,values:{...defaults,vegetation:150}},
  High:{mode:"atmosphere",distance:defaultRange,values:defaults},
  Ultra:{mode:"atmosphere",distance:600,values:defaults}
};
const choices:[Option,string,Record<number,string>][]=[
  ["vegetation","Ground cover",{0:"Off",50:"Sparse",100:"Normal",200:"Dense",300:"Lush"}],
  ["shadows","World shadows",{0:"Off",50:"Light",100:"Full"}],
  ["actors","Character shadows",{0:"Off",50:"Light",100:"Full"}],
  ["fog","Volumetric fog",{0:"Off",60:"Light",100:"Natural",150:"Thick"}],
  ["shafts","Sunshafts",{0:"Off",60:"Subtle",100:"Natural",175:"Strong"}],
  ["spells","Spell lighting",{0:"Off",100:"Subtle",175:"Bright",250:"Intense"}],
  ["bloom","Bloom",{0:"Off",50:"Soft",100:"Natural",150:"Bright"}],
  ["colour","Colour",{75:"Soft",100:"Natural",125:"Vivid",150:"Rich"}]
];

export function graphicsMenu(panel:HTMLElement,mode:HTMLSelectElement,distance:HTMLSelectElement,
  redraw:()=>void,signal:AbortSignal){
  const read=(key:string)=>{try{return JSON.parse(localStorage.getItem(key)??"null");}catch{return null;}};
  const save=(key:string,value:unknown)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
  setGraphics(normalizeGraphics(read(storage)));
  const current=():Profile=>({mode:mode.value,distance:Number(distance.value),values:graphics});
  const match=()=>Object.keys(profiles).find(name=>{
    const p=profiles[name];
    return p.mode===mode.value&&p.distance===Number(distance.value)&&options.every(k=>p.values[k]===graphics[k]);
  })??"Custom";
  const saved=read(storage+".custom");
  let custom:Profile=saved&&[...mode.options].some(o=>o.value===saved.mode)&&
    [...distance.options].some(o=>Number(o.value)===saved.distance)?
    {mode:saved.mode,distance:saved.distance,values:normalizeGraphics(saved.values)}:current();
  const head=panel.querySelector<HTMLElement>(".menuHead")!;
  const quick=panel.querySelector<HTMLSelectElement>('select[aria-label="Lighting"]');
  const controls=[...panel.children].filter(el=>el!==head&&el!==distance.parentElement&&el!==quick?.parentElement);
  panel.classList.add("gameSettings");
  panel.setAttribute("aria-label","Game settings");
  panel.setAttribute("role","region");
  head.classList.add("head");
  head.insertAdjacentHTML("beforeend",'<button aria-label="Close settings"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>');
  panel.insertAdjacentHTML("beforeend",`
    <div class="gameTabs">${["Graphics","Interface"].map(t=>`<button>${t}</button>`).join("")}</div>
    <div class="gamePage">
      <h3>Quality</h3>
      <div class="quality">${[...Object.keys(profiles),"Custom"].map(t=>`<button>${t}</button>`).join("")}</div>
      <h3>World</h3>
      <div class="worldOptions"></div>
      <div class="effectsOptions"><h3>Effects</h3></div>
      <p class="modeNote">Choose High or Ultra for lighting and fog.</p>
    </div>
    <div class="gamePage" hidden><div class="cameraOptions"></div></div>
    <div class="gameActions"><button>Reset graphics</button><button>Done</button></div>`);
  const pages=panel.querySelectorAll<HTMLElement>(".gamePage");
  const tabs=panel.querySelectorAll<HTMLButtonElement>(".gameTabs button");
  const presets=panel.querySelectorAll<HTMLButtonElement>(".quality button");
  const effects=panel.querySelector<HTMLElement>(".effectsOptions")!;
  const note=panel.querySelector<HTMLElement>(".modeNote")!;
  const [reset,done]=panel.querySelectorAll<HTMLButtonElement>(".gameActions button");
  const close=()=>{panel.hidden=true;};
  done.onclick=head.querySelector("button")!.onclick=close;
  panel.querySelector(".worldOptions")!.append(distance.parentElement!);
  // Presets drive the original HUD lighting selector.
  if(quick)quick.parentElement!.hidden=true;
  pages[1].append(...controls);
  const selects=choices.map(([key,name,labels],i)=>{
    const label=document.createElement("label"),select=document.createElement("select");
    label.append(name,select);
    select.setAttribute("aria-label",name);
    for(const [value,text] of Object.entries(labels))select.add(new Option(text,value));
    select.onchange=()=>adjust(key,Number(select.value));
    panel.querySelector(i===0?".worldOptions":".effectsOptions")!.append(label);
    return select;
  });
  function sync(){
    const active=mode.value==="atmosphere",preset=match();
    if(quick)quick.value=mode.value;
    for(const button of presets)button.setAttribute("aria-pressed",String(button.textContent===preset));
    effects.hidden=!active;
    note.hidden=active;
    selects.forEach((select,i)=>{
      const [key,,labels]=choices[i],value=graphics[key];
      if(select.length>Object.keys(labels).length)select.remove(select.length-1);
      if(!labels[value])select.add(new Option("Custom · "+value+"%",String(value)));
      select.disabled=key==="shafts"&&!graphics.fog;
      select.value=String(value);
    });
    if(preset==="Custom"){custom=current();save(storage+".custom",custom);}
  }
  function adjust(key:Option,value:number){
    setGraphics(normalizeGraphics({...graphics,[key]:value}));
    save(storage,graphics);sync();redraw();
  }
  function apply(profile:Profile){
    setGraphics(profile.values);
    save(storage,graphics);
    mode.value=profile.mode;
    distance.value=String(profile.distance);
    mode.dispatchEvent(new Event("change"));
    distance.dispatchEvent(new Event("change"));
  }
  for(const button of presets)button.onclick=()=>apply(profiles[button.textContent!]??custom);
  distance.addEventListener("change",sync,{signal});
  mode.addEventListener("change",sync,{signal});
  reset.onclick=()=>apply(profiles.High);
  function show(index:number){
    tabs.forEach((tab,i)=>tab.setAttribute("aria-pressed",String(index===i)));
    pages.forEach((page,i)=>page.hidden=index!==i);
    reset.hidden=index===1;
  }
  tabs.forEach((tab,i)=>tab.onclick=()=>show(i));
  panel.addEventListener("keydown",event=>{
    if(event.key==="Escape"){event.preventDefault();close();}
  },{signal});
  sync();show(0);
}
