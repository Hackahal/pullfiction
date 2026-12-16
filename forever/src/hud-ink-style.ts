import {commonStyle} from "./plan-style.ts";
import type {DrawingStyle,Mark} from "./plan-document.ts";
import {inks,toolOf,hasFill,tracksUnit,type Drawing} from "./plan-ink.ts";

export function inkStyle(parent:HTMLElement,change:(patch:DrawingStyle)=>void){
  const panel=document.createElement("details");
  panel.className="inkStyle";
  panel.innerHTML=`
    <summary>Style <span></span></summary>
    <div><label>Color<input type="color" aria-label="Drawing color"></label>
    <label>Hex<input type="text" aria-label="Hex color" maxlength="7" placeholder="Mixed" spellcheck="false"></label>
    <label>Stroke · px<input type="number" step="any" min="1" max="8" aria-label="Stroke width" placeholder="Mixed"></label></div>
    <label>Fill<select aria-label="Drawing fill"><option value="" disabled>Mixed</option>
      <option value="solid">Tint</option><option value="hatch">Hachure</option><option value="cross">Cross-hatch</option><option value="clear">Outline only</option></select></label>`;
  parent.querySelector(".inkMeasures")!.after(panel);
  const summary=panel.querySelector("span")!,[picker,hex,stroke]=panel.querySelectorAll("input"),fill=panel.querySelector("select")!;
  function row<K extends "roughness"|"curved"|"dash"|"head">(key:K,label:string,choices:[NonNullable<DrawingStyle[K]>,string,string][]){
    const group=document.createElement("section");
    group.className="inkVariants";group.setAttribute("role","group");group.setAttribute("aria-label",label);
    const name=document.createElement("span");name.textContent=label;group.append(name);
    const buttons=choices.map(([value,tip,path])=>{
      const b=document.createElement("button");
      b.type="button";b.title=tip;b.setAttribute("aria-label",tip);
      b.innerHTML='<svg viewBox="0 0 30 20" aria-hidden="true"><path d="'+path+'"/></svg>';
      b.onclick=()=>change({[key]:value});
      group.append(b);return {value,b};
    });
    panel.append(group);
    return (styles:DrawingStyle[],fallback:NonNullable<DrawingStyle[K]>)=>{
      group.hidden=!styles.length;
      for(const {b,value} of buttons)b.setAttribute("aria-pressed",String(styles.length>0&&styles.every(s=>(s[key]??fallback)===value)));
    };
  }
  const sloppiness=row("roughness","Sloppiness",[
    [0,"Architect","M3 10H27"],
    [1,"Artist","M3 11Q12 7 27 10M4 10Q19 11 26 9"],
    [2,"Cartoonist","M3 12Q8 5 15 10T27 8M2 9Q12 13 16 8T28 11"]]);
  const edges=row("curved","Edges",[[false,"Sharp","M4 15V5H26"],[true,"Round","M4 15Q4 5 14 5H26"]]);
  const pattern=row("dash","Stroke",[[ "solid","Solid stroke","M3 10H27"],["dashed","Dashed stroke","M3 10H8M13 10H18M23 10H27"],["dotted","Dotted stroke","M3 10h.2M9 10h.2M15 10h.2M21 10h.2M27 10h.2"]]);
  const arrow=row("head","End",[[false,"No arrowhead","M3 10H27"],[true,"Arrowhead","M3 10H27M20 5L27 10L20 15"]]);
  let current={color:"",stroke:""};
  picker.onchange=()=>change({color:picker.value});
  hex.onchange=()=>{
    if(!/^#?[a-f\d]{6}$/i.test(hex.value)){hex.value=current.color;return;}
    change({color:"#"+hex.value.replace(/^#/,"").toLowerCase()});
  };
  stroke.onchange=()=>{
    if(!stroke.value||!stroke.validity.valid){stroke.value=current.stroke;return;}
    change({stroke:stroke.valueAsNumber});
  };
  fill.onchange=()=>change({fill:fill.value as Mark["fill"]});
  for(const el of [hex,stroke])el.onkeydown=e=>{
    if(e.key==="Escape")el.value=el===hex?current.color:current.stroke;
    if(e.key==="Enter"||e.key==="Escape"){e.preventDefault();el.blur();}
  };
  return (marks:Mark[],kind:Drawing|undefined,defaults:DrawingStyle)=>{
    panel.hidden=!marks.length&&!kind;
    if(panel.hidden)return;
    const closed=kind==="area"||kind==="cone"||kind==="ring";
    const style=marks.length?commonStyle(marks):{
      color:defaults.color??inks[defaults.ink??"mint"],stroke:defaults.stroke??3,
      fill:defaults.fill??(kind==="ring"?"solid":"hatch"),paths:1,closed:closed?1:0};
    const paths=marks.filter(toolOf);
    const applicable=(test:(t:Drawing)=>boolean):DrawingStyle[]=>marks.length?paths.filter(m=>test(toolOf(m)!)):kind&&test(kind)?[defaults]:[];
    const strokes=applicable(()=>true);
    const drawn=paths.filter(m=>!tracksUnit(m));
    sloppiness(marks.length?drawn:strokes,0);
    for(const option of fill.options)if(option.value==="hatch"||option.value==="cross")
      option.hidden=!!marks.length&&!drawn.some(hasFill);
    pattern(strokes,"solid");
    edges(applicable(t=>t!=="ring"&&t!=="cone"),false);
    arrow(applicable(t=>t==="arrow"||t==="route"),true);
    hex.value=style.color??"";
    picker.value=style.color??"#ffffff";
    picker.classList.toggle("mixed",!style.color);
    stroke.parentElement!.hidden=!style.paths;
    stroke.value=String(style.stroke??"");
    current={color:hex.value,stroke:stroke.value};
    fill.parentElement!.hidden=!style.closed;
    fill.value=style.fill??"";
    const detail=[!style.color?"Mixed colors":style.color.toUpperCase(),
      style.paths?(style.stroke===undefined?"Mixed width":style.stroke+" px"):"",
      style.closed?fill.selectedOptions[0].text:""];
    summary.textContent=detail.filter(Boolean).join(" · ");
    return style.color;
  };
}
