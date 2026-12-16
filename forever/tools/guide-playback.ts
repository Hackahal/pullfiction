import type {Scene,Reader} from "../src/scene.ts";
import type {Raid} from "../src/raid.ts";
import type {TeachingStep} from "../src/plan-steps.ts";
import type {Layer} from "../src/plan-document.ts";
import type {Window} from "../src/plan-timing.ts";
import type {recordedDrawings} from "../src/plan-recording.ts";
import type {anchorResolver} from "../src/plan-anchor.ts";
import {windFields} from "../src/stillwind.ts";
import {clipContains} from "../src/plan-selection.ts";
import {probeSpells,type Probe} from "./probe-spells.ts";

// A cast may create a different spell, or a creature instead of an effect.
// Check the selected loop, never an unrelated occurrence elsewhere in the pull.
// The remaining triggers are evidenced by the encounter renderer,
// spawned creatures or tracked plan marks. Keep them explicit so a
// new spell cannot silently pass with an unreviewed empty kit list.
export const guideKits:Record<number,number[]>={
  1285990:[], // Howling Wind uses the logged emitter and heading.
  1293400:[],1302496:[], // Summon Tears and Totemic Resurgence use add layers.
  1294270:[],1292465:[],1298674:[],1292832:[], // Fire, Ravish, Vulnerability, Assimilate
  1271351:[251826],1270650:[251347,251345,251343,251346],1293989:[264590],1288388:[265204],1271352:[251894],
  1289916:[264504],1286043:[264509],1288961:[261114],1288850:[264748,264774],
  1280468:[730],1280634:[345],1289129:[261348],1289238:[81],
  1315237:[279242,279241],1271000:[66],1270643:[279256],1270648:[279273],
  1268815:[287244],1268826:[287244],1269868:[250925],1327369:[287228],
  1269603:[251057],1269150:[287244],
  1293537:[264291],1293569:[264295],1293599:[264318],1305867:[274038],
  1292375:[263494],1292376:[263494],1302131:[124],1301177:[270706],
  1292396:[263449,263443,263445],1292989:[263822,263823],
  18435:[4451],18392:[4449],22686:[4031],
  1308207:[274615],1292328:[263377],
  1295651:[265997],1297966:[268074],1302987:[275605],1302882:[152475],
  1322304:[273203,277888],1292753:[263679],1304518:[272735],1305127:[272735],
  1292397:[263433],1292407:[263433],1295752:[266164],1296945:[268019],
  1305053:[276368],1302770:[271763,274934],1304936:[272951],1297517:[267634],
};

export function verifyGuideClip(id:number,scene:Scene,raid:Raid,layers:Layer[],step:TeachingStep,
  resolved:Map<Layer,Window[]>,draw:ReturnType<typeof recordedDrawings>,locate:ReturnType<typeof anchorResolver>,
  [start,end]:[number,number],read?:Reader){
  const issues:string[]=[],checks:Probe[]=[],expected=new Set<number>(),entries=new Set<number>();
  const label=id+" · "+step.title+" · ";
  for(const index of step.layers){
    const layer=layers[index],windows=resolved.get(layer)!,t=layer.rule.trigger;
    if("spell" in t){
      if(t.spell===1296945)entries.add(265728);
      if(t.spell===1285990&&!windFields(scene).some(f=>f.start<end&&f.end>start))
        issues.push(label+"missing wind field");
      const kits=guideKits[t.spell];
      if(!kits)issues.push(label+"unreviewed spell "+t.spell);
      else for(const kit of kits)expected.add(kit);
    }
    if(t.kind==="add")entries.add(t.entry);
    for(const mark of layer.marks){
      if(mark.anchor?.kind==="boss")entries.add(mark.anchor.entry);
      if(!mark.anchor&&(!mark.replay||mark.replay==="example"))continue;
      let found=false;
      for(const w of windows){
        const a=Math.max(start,w.start),b=Math.min(end,w.end);
        for(let ms=a;ms<b;ms+=125){
          if(!clipContains(w,ms,scene.duration))continue;
          found=mark.anchor?locate.current(mark.anchor,ms,layer,windows).some(p=>!!p.point):
            draw(mark,layer,windows,ms).length>0;
          if(found)break;
        }
        if(found)break;
      }
      if(!found)issues.push(label+"empty "+layer.name+" / "+(mark.replay??mark.anchor?.kind));
    }
  }
  const actors=new Set<string>(),missing=new Set(entries);
  const c=raid.chapters.find(c=>c.id===scene.fight)!;
  for(const u of scene.units){
    if(u.type!=="NPC"||!entries.has(u.entry))continue;
    const life=raid.engagements?.find(m=>m.id===u.id&&m.instance===u.instance&&m.fight===scene.fight);
    const a=life?Math.max(start,life.start-c.start):start;
    const b=life?Math.min(end,life.end-c.start):end;
    if(a>=b)continue;
    missing.delete(u.entry);
    const model=scene.appearances.find(m=>m.id===u.id&&m.instance===u.instance)?.base;
    if(!model?.alpha){issues.push(label+"missing model "+u.entry+" #"+u.instance);continue;}
    const actor=u.id+":"+u.instance;
    actors.add(actor);
    checks.push({start:a,end:b,actor,need:new Set(["actor:0"]),seen:new Set()});
  }
  for(const entry of missing)issues.push(label+"no active NPC "+entry);
  for(const kit of expected){
    const parts=scene.visuals.filter(v=>v.kit===kit&&v.start<end&&v.end>start);
    if(!parts.length)issues.push(label+"missing kit "+kit);
    for(const effect of parts){
      const file=effect.fileDataID;
      if(![scene.effectMeshes,scene.particleModels,scene.ribbonModels].some(files=>files.includes(file)))
        issues.push(label+"unbound kit "+kit+" / "+file);
      // Clip 159 shuts down a looping emitter. It can stop emitting
      // immediately. Require a draw from the preceding live attachment
      // and still validate the asset binding for its shutdown above.
      if(effect.animation===159&&parts.some(v=>v.end===effect.start&&v.id===effect.id&&
        v.instance===effect.instance&&v.fileDataID===file&&v.attachment===effect.attachment&&v.loop))continue;
      checks.push({start:Math.max(start,effect.start),end:Math.min(end,effect.end),effect,
        need:new Set(["draw:0"]),seen:new Set()});
    }
  }
  if(read&&checks.length){
    probeSpells(scene,read,checks,{start:c.start,engagements:raid.engagements});
    for(const p of checks)if(!p.seen.size)issues.push(label+(p.failure??"no draw")+" "+
      (p.actor??(p.effect&&"kit" in p.effect?p.effect.kit+"/"+p.effect.fileDataID+" "+p.start+"–"+p.end+" ms":"effect")));
  }
  console.log("  "+step.title+" · "+start+"–"+end+" ms · "+actors.size+" actors · "+expected.size+" required kits");
  return issues;
}
