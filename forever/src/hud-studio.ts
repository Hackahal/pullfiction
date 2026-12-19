import {planRoles,roleSymbol} from "./plan-roles.ts";
import {action,node,choice} from "./hud-evidence-list.ts";
import {animations,encounterAssets,type Asset} from "./plan-studio.ts";
import {validMark,type Mark,type Shape} from "./plan-document.ts";
import {toolOf,type Drawing} from "./plan-ink.ts";
import type {Evidence,Rule} from "./plan-timing.ts";
import {raidMark} from "./hud-markers.ts";
import {markerNames} from "./world-markers.ts";
import {gameIcon} from "./hud-unit.ts";
import {classes} from "./hud-data.ts";
import {dimension} from "./plan-footprints.ts";

type StudioOps={
  now:()=>number;selection:()=>Mark[];select:(box:boolean)=>void;group:()=>void;
  change:()=>void;start:(kind:Drawing,rectangle?:boolean,primitive?:Shape["primitive"])=>void;drawColor:(color:string)=>void;
  place:(parts:Partial<Mark>[],suggestion?:Rule,drop?:PointerEvent)=>void;
  placementChanged:()=>void;destination:()=>string;choosingEvent:()=>boolean;
  message:(text:string)=>void;redraw:()=>void;effectsChanged:()=>void;room?:number[];
};
const paths={
  select:"M5 3l15 10-7 1-4 7z",box:"M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4M4 11v2m16-2v2M11 4h2m-2 16h2",
  hand:"M7 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7q0 6-6 6h-1q-3 0-5-3l-4-6q1-3 4 0",
  ellipse:"M2 12a10 7 0 1 0 20 0a10 7 0 1 0-20 0",
  diamond:"M12 2 22 12 12 22 2 12Z",
  eraser:"M3 13 13 3Q14 2 15 3L21 9Q22 10 21 11L11 21H8L3 16Q2 14 3 13Z M7 9 16 16M10 21H22",
  position:"M12 22Q4 14 4 9a8 8 0 0 1 16 0q0 5-8 13z M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  ring:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0",cone:"M12 21 2 7Q12-1 22 7Z M8 15Q12 12 16 15",rect:"M3 5h18v14H3Z",
  area:"M3 8l9-5 9 7-5 10H5Z M5 13l9-8M6 19 18 8M12 20l8-8",arrow:"M4 20L20 4M8 4H20V16",route:"M4 20 20 4",
  freehand:"M10 14L19 3q4-1 2 3l-9 10M10 14q-4-1-5 4l-3 3q11 0 10-5z",
  text:"M4 7V4h16v3m-8-3v16m-4 0h8",markers:"M12 2l3 7 7 .5-5 5 1.5 7-6.5-4-6.5 4 1.5-7-5-5L9 9Z",
  players:"M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 8 0 0 1 16 0Z",
  encounter:"M12 2l9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10",
  saved:"M6 3h12v18l-6-4-6 4Z",objects:"M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"
};
const controls={
  undo:"M9 5l-6 6 6 6M4 11h10a6 6 0 0 1 6 6v2",
  redo:"M15 5l6 6-6 6m5-6H10a6 6 0 0 0-6 6v2",
  remove:"M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15m-9 4v7m4-7v7",
  files:"M3 19V5h7l2 3h9v3M3 19l3-8h16l-3 8z",
  add:"M3 7l9-5 9 5-9 5zM3 12l9 5m-9 0 9 5m6-9v8m-4-4h8",
  duplicatePicked:"M8 8h13v13H8zM4 16H3V3h13v1",
  transformPicked:"M3 3h4v4H3zm14 0h4v4h-4zM3 17h4v4H3zm14 0h4v4h-4zM7 5h10M7 19h10M5 7v10M19 7v10",
  group:"M3 3h18v18H3zM7 7h6v6H7zM11 13v4h6v-6h-4",
  ungroup:"M7 3H3v4m14-4h4v4M3 17v4h4m10 0h4v-4M7 7h6v6H7zM11 13v4h6v-6h-4",
  fx:"M10 3l2.4 6.6L19 12l-6.6 2.4L10 21l-2.4-6.6L1 12l6.6-2.4zM19 2v6m-3-3h6m-3 12v4m-2-2h4",
  clock:"M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 7v5l3 2",
  link:"M10 14l4-4M8 10l-3 3a4 4 0 0 0 6 6l3-3m2-2 3-3a4 4 0 0 0-6-6l-3 3",
  menu:"M4 6h16M4 12h16M4 18h16M9 4v4m6 2v4m-6 2v4",
};
type Tool=keyof typeof paths;
export function glyph(key:Tool|keyof typeof controls){
  const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");
  icon.setAttribute("viewBox","0 0 24 24");icon.setAttribute("aria-hidden","true");
  icon.innerHTML='<path d="'+(key in paths?paths[key as Tool]:controls[key as keyof typeof controls])+'"/>';return icon;
}
export function planBadge(){
  const badge=node("span","planBadge");badge.append(glyph("objects"));return badge;
}
function symbol(b:HTMLButtonElement,key:Parameters<typeof glyph>[0],label:string,tip=label){
  b.classList.add("studioSymbol");b.replaceChildren(glyph(key));
  b.setAttribute("aria-label",label);b.dataset.tip=tip;
}
export function studioTools(root:HTMLElement,tools:HTMLElement,e:Evidence&{scene:import("./scene.ts").Scene},signal:AbortSignal,o:StudioOps){
  const rail=node("div","studioRail smoke"),fly=node("div","studioFly smoke"),library=node("section","studioLibrary smoke");
  rail.setAttribute("role","toolbar");rail.setAttribute("aria-label","Planning tools");rail.setAttribute("aria-orientation","vertical");
  root.append(rail,fly,library);fly.hidden=library.hidden=true;
  const old=(name:string)=>tools.querySelector<HTMLButtonElement>("."+name)!;
  for(const key of ["add","undo","redo","files","transformPicked","duplicatePicked","remove"] as const){
    const b=old(key);
    symbol(b,key,b.textContent!.replace(" ▾","").replace("＋ ","Add "),b.title||undefined);
  }
  symbol(old("pickMenu"),"menu","Selection actions");
  let effects=true;
  const fx=action("",()=>{
    effects=!effects;fx.setAttribute("aria-pressed",String(effects));o.effectsChanged();
  });
  symbol(fx,"fx","Planned effects","Planned effects\nToggle teal previews. Markers and recorded mechanics stay visible.");
  fx.setAttribute("aria-pressed","true");fx.hidden=!e.scene.visuals?.some(v=>v.ground?.point);old("files").before(fx);
  const title=node("span","studioAction","Select");
  old("add").after(title);
  const names:Record<Tool,string>={select:"Select",eraser:"Eraser",box:"Marquee",hand:"Hand",position:"Position",ellipse:"Ellipse",ring:"Range circle",rect:"Rectangle",diamond:"Diamond",area:"Area",cone:"Cone",arrow:"Arrow",route:"Line",freehand:"Draw",text:"Text",markers:"Markers",players:"Players",encounter:"Encounter",saved:"My assets",objects:"Objects"};
  const help:Partial<Record<Tool,string>>={
    hand:"Drag to pan. WASD moves the camera with any tool selected.",
    select:"Shift-click to add or remove. Shift-drag to lock an axis. Alt-drag to duplicate.",
    eraser:"Drag across drawings to remove them. Escape cancels. Undo restores the whole stroke.",
    ring:"Drag across the circle. Hold Alt to draw from the center.",
    arrow:"Drag for a straight arrow. Click to add bends, then double-click or press Enter. Shift snaps the direction.",
    freehand:"Drag to sketch. Resize with the corner handles. Hold Shift to keep proportions.",
    cone:"Drag to aim and set the length. Drag the diamond to adjust the angle.",
    ellipse:"Drag across the ellipse. Hold Shift for a circle or Alt to draw from the center.",
    diamond:"Drag between corners. Hold Shift to keep equal proportions.",
    rect:"Drag between corners. Shift makes a square. Alt draws from the center.",
    area:"Click to add corners. Click the first point or press Enter to close the polygon.",
    route:"Drag for a straight route or click to add waypoints. Double-click or press Enter to finish."
  };
  let tool:Tool="select";
  const buttons=new Map<string,HTMLButtonElement>(),shortcuts=new Map<string,()=>void>();
  function activate(key:Tool){
    tool=key;title.textContent=names[key];
    root.classList.toggle("studioPan",key==="hand");
    root.classList.toggle("studioErase",key==="eraser");
    for(const [k,b] of buttons){
      const on=k===key||!!b.dataset.variants?.split(" ").includes(key);
      b.setAttribute("aria-pressed",String(on));
      if(b.dataset.variants){
        b.firstElementChild!.replaceWith(glyph(on?key:k as Tool));
        b.querySelector("span")!.textContent=on?names[key]:b.dataset.label!;
      }
    }
  }
  let flyOrigin:HTMLButtonElement|undefined;
  function closeFly(restore=false){
    if(!flyOrigin)return false;
    fly.hidden=true;
    flyOrigin.setAttribute("aria-expanded","false");
    if(restore)flyOrigin.focus({preventScroll:true});
    flyOrigin=undefined;
    return true;
  }
  function use(key:Tool){
    closeFly();
    if(key==="encounter"||key==="players"||key==="markers"||key==="saved"){
      if(!library.hidden&&tab===key){library.hidden=true;return;}
      library.hidden=false;search.value="";browse(key);library.dispatchEvent(new Event("revealTool"));return;
    }
    library.hidden=true;
    if(key==="objects"){old("objects").click();return;}
    if(key==="position"||key==="text"){
      o.place([{note:key==="text"?"Instruction":"Stack here",radius:0}]);
    }else if(key==="hand"||key==="select"||key==="box"||key==="eraser")o.select(key==="box");
    else {if(key==="rect")o.start("area",true);
      else if(key==="diamond"||key==="ellipse")o.start("area",true,key);
      else o.start(key);
      return;}
    activate(key);o.redraw();
  }
  type ToolKey=[Tool,string?,string?];
  function add([id,letter,digit]:ToolKey,label=names[id],variants?:ToolKey[]){
    const pick=()=>use(id);
    const b=action("",()=>{if(variants)open();else pick();},"railTool");
    b.append(glyph(id),node("span","",label));
    buttons.set(id,b);rail.append(b);
    const keys=[letter,digit].filter(Boolean);
    b.dataset.tip=[label+(keys.length?"  ·  "+keys.join(" / "):""),help[id],variants?.map(([k])=>names[k]).join(" · ")].filter(Boolean).join("\n");
    b.setAttribute("aria-label",label);
    if(keys.length)b.setAttribute("aria-keyshortcuts",keys.join(" "));
    function shortcut([tool,letter,digit]:ToolKey){
      if(letter)shortcuts.set("Key"+letter,()=>use(tool));
      if(digit)shortcuts.set("Digit"+digit,()=>use(tool));
    }
    shortcut([id,letter,digit]);
    if(!variants)return;
    for(const key of variants)shortcut(key);
    b.dataset.label=label;
    b.dataset.variants=variants.map(([k])=>k).join(" ");
    b.classList.add("hasVariants");b.setAttribute("aria-haspopup","true");b.setAttribute("aria-expanded","false");
    function open(){
      closeFly();flyOrigin=b;b.setAttribute("aria-expanded","true");
      fly.replaceChildren();fly.hidden=false;
      for(const [option,letter,digit] of variants!){
        const el=action(names[option],()=>{use(option);b.focus({preventScroll:true});});
        el.prepend(glyph(option));el.append(node("kbd","",letter??digit??""));fly.append(el);
      }
      const r=b.getBoundingClientRect();
      fly.style.left=Math.max(6,Math.min(innerWidth-fly.offsetWidth-6,r.right+8))+"px";
      fly.style.top=Math.max(6,Math.min(innerHeight-fly.offsetHeight-6,r.top))+"px";
      fly.querySelector("button")?.focus({preventScroll:true});
    }
    b.oncontextmenu=ev=>{ev.preventDefault();open();};
  }
  add(["select","V","1"]);add(["hand","H"]);rail.append(node("hr"));
  // Keep WASD available to the camera even before flight starts.
  add(["position"]);add(["arrow",undefined,"5"]);
  add(["ring"],"Shapes",[["ring"],["cone"],["rect","R","2"],["ellipse","O","4"],["diamond",undefined,"3"],["area"],["route","L","6"]]);
  add(["freehand","P","7"]);add(["text","T","8"]);add(["eraser","E","0"]);rail.append(node("hr"));
  add(["markers"]);add(["players"]);add(["encounter"],"Mechanics");add(["saved"],"Saved");
  shortcuts.set("KeyM",()=>use("box"));
  const select=buttons.get("select")!;
  const box=action("",()=>use("box"),"selectBox");
  symbol(box,"box","Marquee","Marquee · M\nDrag to select several objects");
  buttons.set("box",box);
  const primary=node("div","selectionTools");select.before(primary);primary.append(select,box);
  const swatches=node("div","studioColors"),fg=node("input"),bg=node("input");
  for(const [input,name,color] of [[fg,"Foreground","#87e8da"],[bg,"Background","#ff8379"]] as const){
    input.type="color";input.title=name+" color";input.setAttribute("aria-label",input.title);input.value=color;swatches.append(input);
  }
  fg.onchange=()=>o.drawColor(fg.value);
  const swap=()=>{[fg.value,bg.value]=[bg.value,fg.value];o.drawColor(fg.value);};
  const exchange=action("⇄",swap);exchange.title="Swap colors · X";swatches.append(exchange);rail.append(swatches);shortcuts.set("KeyX",swap);
  const group=action("Group",o.group,"studioGroup");group.title="Group or ungroup · Ctrl G";
  const motion=choice("Animation",animations.map(v=>[v,v]),"Appear",v=>{
    for(const mark of o.selection())mark.motion=v as Mark["motion"];
    o.change();
  });
  motion.className="studioMotion";motion.title="Animation during each occurrence";
  const mixed=new Option("Mixed","");mixed.hidden=mixed.disabled=true;motion.prepend(mixed);
  const facing=node("input","studioFacing");facing.type="range";facing.min="0";facing.max="360";facing.title="Facing";facing.setAttribute("aria-label","Creature facing");
  facing.oninput=()=>{for(const m of o.selection())if(m.creature)m.facing=Number(facing.value);o.redraw();};
  facing.onchange=o.change;
  old("remove").before(group,motion,facing);
  const head=node("div","head"),close=action("×",()=>library.hidden=true,"close");
  close.setAttribute("aria-label","Close asset library");
  head.append(node("b","","Assets"),node("span","push"),close);
  const tabs=node("div","studioTabs"),search=node("input"),list=node("div","studioList"),foot=node("div","studioFoot");
  search.type="search";search.placeholder="Search this encounter";search.setAttribute("aria-label","Search plan assets");
  library.append(head,tabs,search,list,foot);
  const categories=[["encounter","Fight"],["players","Raid"],["markers","Marks"],["saved","Saved"]] as const;
  type Tab=typeof categories[number][0];
  let tab:Tab="encounter",assets:ReturnType<typeof encounterAssets>|undefined;
  const auto=node("input");auto.type="checkbox";auto.autocomplete="off";
  const autoLabel=node("label","","Auto-link");autoLabel.prepend(auto,glyph("link"));
  autoLabel.dataset.tip="Auto-link to mechanic\nCreate a new timed layer for assets with a chain. Leave off to use the active layer.";
  const destination=node("span","studioDestination");
  const timingHints:(()=>void)[]=[];
  function showPlacement(){
    auto.disabled=o.choosingEvent();
    destination.textContent=auto.checked&&!auto.disabled&&tab==="encounter"?"New linked layer":"To "+o.destination();
    destination.title=destination.textContent;
    for(const update of timingHints)update();
  }
  const storage="forever.studio.assets.v1";
  type Saved={name:string;marks:Mark[]};
  function saved():Saved[]{
    const rows=JSON.parse(localStorage.getItem(storage)??"[]");
    if(!Array.isArray(rows)||!rows.every(r=>typeof r?.name==="string"&&Array.isArray(r.marks)&&r.marks.length&&r.marks.every(validMark)))throw Error("Invalid saved asset");
    return rows;
  }
  function saveAsset(){
    const marks=structuredClone(o.selection());
    if(!marks.length)return;
    for(const m of marks){delete m.privateNotes;delete m.anchor;delete m.assignment;delete m.group;}
    try{
      const items=saved(),name=marks[0].note||"Selection "+(items.length+1);
      items.push({name,marks});localStorage.setItem(storage,JSON.stringify(items));search.value="";browse("saved");
    }catch{o.message("Could not save this asset in this browser");}
  }
  const store=action("Save selection",saveAsset);
  for(const [key,name] of categories){
    const b=action("",()=>{search.value="";browse(key);});
    symbol(b,key,name,names[key]);tabs.append(b);
  }
  function paint(){
    list.replaceChildren();foot.replaceChildren();
    timingHints.length=0;
    const q=search.value.trim().toLowerCase();
    let count=0;
    function section(name:string,rows:(Asset&{parts?:Mark[]})[]){
      const matches=rows.filter(a=>(a.name+" "+a.detail+" "+(a.spell??"")).toLowerCase().includes(q));
      if(!matches.length)return;
      count+=matches.length;
      const label=node("div","assetSection",name);label.append(node("span","",String(matches.length)));list.append(label);
      const tiles=tab==="markers"||tab==="encounter"&&name!=="Creatures";
      const container=node("div",tiles?"studioTiles":"studioRows");list.append(container);
      for(const a of matches){
        function place(drop?:PointerEvent){
          o.place(a.parts??[a.mark],a.rule,drop);
          if(!drop)activate(tab);
        }
        let dragged=false;
        const b=action("",()=>{if(!dragged)place();dragged=false;},"studioAsset"),caption=node("span");
        const art=node("i");
        if(a.spell)art.append(gameIcon(e.stats.combat,a.spell));
        else if(a.mark.marker)art.append(raidMark(a.mark.marker));
        else if(a.portrait){
          const c=node("canvas");c.width=c.height=80;
          c.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(atob(a.portrait),v=>v.charCodeAt(0)),80,80),0,0);art.append(c);
        }else if(a.mark.token){
          art.append(roleSymbol(a.mark.token)??a.name.slice(0,2));
          art.style.color=classes[a.mark.token]??"var(--a)";
        }
        else art.append(glyph(a.mark.anchor?.kind==="density"?"ring":a.mark.groundSpell?"fx":a.mark.creature?"encounter":"saved"));
        const area=a.area;
        const size=area?dimension(area):"";
        const details=[a.name,a.detail,size&&size+" · "+(area?.source??"Client"),a.mark.groundSpell&&!size?"Radius unavailable · Set manually":""].filter(Boolean);
        b.append(art);
        if(!tiles){
          caption.append(node("b","",a.name),node("small","",a.detail));b.append(caption);
        }else if(area){
          const badge=node("small","assetSize",String(+area.radii[0].toFixed(1))+" yd");
          badge.prepend(glyph(area.angle?"cone":"ring"));b.append(badge);
        }
        if(a.rule&&!o.room){
          const tag=node("em");tag.append(glyph("link"));b.append(tag);
          timingHints.push(()=>{
            tag.hidden=!auto.checked||auto.disabled;
            b.setAttribute("aria-label",[...details,auto.checked&&!auto.disabled?"New linked layer":"Active layer"].join(" · "));
            b.dataset.tip=[...details,...(auto.checked&&!auto.disabled?["New linked layer",a.preview]:["Active layer · Link later from the timeline"])].join("\n");
          });
        }else{
          b.setAttribute("aria-label",[...details,"Active layer"].join(" · "));
          b.dataset.tip=[...details,"Active layer"].join("\n");
        }
        b.onpointerdown=ev=>{
          if(ev.button)return;
          dragged=false;b.setPointerCapture(ev.pointerId);
          let ghost:HTMLElement|undefined;
          b.onpointermove=p=>{
            if(!ghost&&Math.hypot(p.clientX-ev.clientX,p.clientY-ev.clientY)>5){
              ghost=node("div","assetGhost smoke",a.name);root.append(ghost);
            }
            if(ghost)ghost.style.transform="translate("+(p.clientX+10)+"px,"+(p.clientY+12)+"px)";
          };
          b.onpointerup=p=>{
            if(!ghost)return;
            ghost.remove();ghost=undefined;
            dragged=true;
            if(document.elementFromPoint(p.clientX,p.clientY)?.matches("canvas:not(.planArt)")&&
               !document.elementFromPoint(p.clientX,p.clientY)?.closest(".studioLibrary,.map,.transport"))place(p);
          };
          b.onlostpointercapture=()=>{ghost?.remove();b.onpointermove=b.onpointerup=null;};
        };
        container.append(b);
      }
    }
    if(tab==="encounter"&&assets){
      section("Ground effects",assets.effects);
      section("Casts",assets.mechanics.filter(a=>a.rule?.trigger.kind==="cast"||a.rule?.trigger.kind==="channel"));
      section("Creatures",assets.units);
      section("Raid effects",assets.mechanics.filter(a=>a.detail.startsWith("Raid ")));
      section("Other abilities",assets.mechanics.filter(a=>!a.detail.startsWith("Raid ")&&a.rule?.trigger.kind!=="cast"&&a.rule?.trigger.kind!=="channel"));
      if(!o.room&&(assets.mechanics.some(a=>a.rule)||assets.effects.some(a=>a.rule))){
        foot.append(autoLabel,destination);showPlacement();
      }
    }else if(tab==="players"){
      section("Range checks",[{name:"Raid density",detail:"10 yd · Color by nearby players",
        mark:{note:"Raid density",anchor:{kind:"density"},radius:10}}]);
      section("Roles",planRoles.map(name=>({name,detail:"Role token",mark:{note:name,token:name}})));
      section("Players",e.stats.actors.map(p=>({name:p.name,detail:p.role,mark:{note:p.name,token:p.role}})));
      foot.append(action("Formation",()=>old("arrange").click()));
      if(!old("fromRaid").hidden)foot.append(action("Copy raid",()=>old("fromRaid").click()));
    }else if(tab==="markers"){
      if(e.raid.raidMarks)section("Raid markers",markerNames.map((name,i)=>({name,detail:"Ground marker",mark:{marker:i+1,note:name}})));
      const copy=root.querySelector<HTMLButtonElement>(".copyWorld");
      if(copy)foot.append(action("Copy world markers",()=>{old("marks").click();if(!copy.disabled)copy.click();else o.message("No markers at this moment");copy.parentElement!.hidden=true;}));
    }else{
      try{
        const items=saved();
        section("My assets",items.map(s=>({name:s.name,detail:s.marks.length===1?"1 object":s.marks.length+" objects",mark:s.marks[0],parts:s.marks})));
      }catch{o.message("Saved assets could not be read");}
      foot.append(store);
    }
    if(!foot.contains(destination)){foot.append(destination);showPlacement();}
    if(!count)list.append(node("small","studioEmpty",q?"No matches":tab==="saved"?"Select objects on the canvas to save them here.":"No assets available for this encounter."));
    list.scrollTop=0;
  }
  function browse(key:Tab){
    tab=key;
    if(tab==="encounter")assets=encounterAssets(e,o.room,o.now());
    categories.forEach(([k],i)=>tabs.children[i].setAttribute("aria-pressed",String(tab===k)));
    search.placeholder=tab==="encounter"?"Find a mechanic or creature":"Search "+names[tab].toLowerCase();
    paint();
  }
  search.oninput=paint;
  auto.onchange=()=>{showPlacement();o.placementChanged();};
  function selection(marks:Mark[],box:boolean){
    activate(box?"box":"select");
    const m=marks[0];
    store.disabled=!m;group.hidden=marks.length<2&&!m?.group;
    const grouped=!!m?.group&&marks.every(p=>p.group===m.group);
    symbol(group,grouped?"ungroup":"group",grouped?"Ungroup":"Group",group.title);
    motion.hidden=!m;facing.hidden=marks.length!==1||!m?.creature;
    if(m){
      title.textContent=marks.length>1?marks.length+" selected":m.creature?"Creature":m.marker?"Marker":m.stamp?"Ability":m.token?"Player":m.shape?.primitive?names[m.shape.primitive]:m.shape?.kind==="route"&&m.head!==false?"Arrow":names[toolOf(m)??"text"];
      motion.value=marks.every(x=>(x.motion??"Appear")===(m.motion??"Appear"))?m.motion??"Appear":"";
      facing.value=String(m.facing??0);
      for(const opt of motion.options)opt.disabled=!opt.value||
        (opt.value==="Draw on"||opt.value==="Move along path")&&marks.some(x=>!["arrow","route","freehand"].includes(toolOf(x)??""))||
        (opt.value==="Grow"||opt.value==="Shrink")&&marks.some(x=>!toolOf(x));
    }
  }
  selection([],false);
  window.addEventListener("pointerdown",ev=>{if(!fly.contains(ev.target as Node))closeFly();},{signal,capture:true});
  window.addEventListener("keydown",ev=>{
    if(tools.hidden||ev.defaultPrevented||ev.repeat||root.matches(".clean,.presenting,.movingDrawing")||
      (ev.target as Element)?.closest?.("input,textarea,select,[contenteditable=true]"))return;
    const control=ev.ctrlKey||ev.metaKey;
    const fn=control?ev.code==="KeyG"?o.group:undefined:ev.altKey||ev.shiftKey?undefined:shortcuts.get(ev.code);
    if(ev.key==="Escape"&&(!library.hidden||tool!=="select")){
      if(tool!=="select")use("select");
      else library.hidden=true;
    }else if(fn)fn();else return;
    ev.stopImmediatePropagation();ev.preventDefault();
  },{signal,capture:true});
  return {selection,use,destination:showPlacement,resumeErase(){activate("eraser");},drawing(kind?:Drawing,rectangle=false,primitive?:Shape["primitive"]){activate(primitive??(rectangle?"rect":kind??"select"));},
    dismissChooser(){return closeFly(true);},
    reset(){auto.checked=false;library.hidden=true;closeFly();activate("select");},
    get autoLink(){return !o.room&&auto.checked&&!auto.disabled;},get effects(){return effects;},get hand(){return tool==="hand";},get erasing(){return tool==="eraser";}};
}
