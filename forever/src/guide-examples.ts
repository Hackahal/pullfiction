import type {Layer} from "./plan-document.ts";
import type {Chapter,Raid} from "./raid.ts";

// Full-run playback never changes reports. Individual boss cards may use
// a selected kill. Only the report and fight are stable across imports.
export const selectedKills=new Map([[3337,{
  guild:"ONSLAUGHT",code:"XAdtWzRcnHvx2MmF",fight:4,duration:127505,
  recording:"728cbb060b0934490380913b775a26401a1f5933fa12e175398fce40e8af22af",
}],[3344,{
  guild:"Exorsus",code:"tZCPXrV8cmJY7bfx",fight:7,duration:163990,
  recording:"d9a01c506dc91f8cd1500cf13c062298b1594fa8b288447b0cf504fad1a8c10f",
}],[3339,{
  guild:"Eternal",code:"qAmN9Ltn4xJv2CZy",fight:12,duration:261490,
  recording:"d250ce8a8327910411ed7b728a14053c0bdb6bf8557b6447ee8b98071e74cce2",
}],[3340,{
  guild:"Eternal",code:"qAmN9Ltn4xJv2CZy",fight:16,duration:222705,
  recording:"d250ce8a8327910411ed7b728a14053c0bdb6bf8557b6447ee8b98071e74cce2",
}],[3338,{
  guild:"Duality",code:"dXcQ8j7yV2JmCgPw",fight:11,duration:169293,
  recording:"52c4687c600f14bebe8ce5f33e9c02a4f7a02ac98c46e316866d4c453e51039a",
}],[3345,{
  guild:"Numen",code:"a8KBRpwvfVPdCzQY",fight:13,duration:144620,
  recording:"9853ef49b69241014c7d524a3052f551ca8d588c360c3db2bb6bf025f5ed615f",
}],[3346,{
  guild:"Exorsus",code:"tZCPXrV8cmJY7bfx",fight:39,duration:183839,
  recording:"d9a01c506dc91f8cd1500cf13c062298b1594fa8b288447b0cf504fad1a8c10f",
}],
[3341,{
  guild:"Vexillum",code:"GxCpwQB94D8jnatZ",fight:41,duration:131308,
  recording:"e55e4c23d65d17257ff8432c37ab791b000387a4387448f0ab25ce0a027fffbe",
}],
[3342,{
  guild:"Vexillum",code:"GxCpwQB94D8jnatZ",fight:48,duration:286948,
  recording:"e55e4c23d65d17257ff8432c37ab791b000387a4387448f0ab25ce0a027fffbe",
}],
[3343,{
  guild:"BAZOOKA",code:"AJKx9dCL1GcmHFVv",fight:50,duration:181648,
  recording:"fc61eac71a8e1a10b3c32cc10bc4955f3a2702e7c004132c37f92a66a965a496",
}],
[3347,{
  guild:"Vexillum",code:"GxCpwQB94D8jnatZ",fight:62,duration:323223,
  recording:"e55e4c23d65d17257ff8432c37ab791b000387a4387448f0ab25ce0a027fffbe",
}],
[3348,{
  guild:"Exorsus",code:"NmBCKcr8XP32qApL",fight:33,duration:242511,
  recording:"73823ecdb8db6f966b73aff6ab1c4a6478644c13bdcc516200b41333eca572b5",
}],
[3349,{
  guild:"bipolar",code:"9RBJdkMmXQzLxf12",fight:63,duration:384556,
  recording:"c6a47e00f09bc95fb8340e9736ab64e92f99942961adef3e0e76c0147af6d835",
}],
[3483,{
  guild:"cartel",code:"NBtw86cVTyCJdzqj",fight:27,duration:109534,
  recording:"6806c9ac9413a26417703270e3460eebf402c1bae33c5e4abc0e92b0bb71565f",
}],
[3486,{
  guild:"Rename",code:"hGb327PxKAYdQW8D",fight:9,duration:238574,
  recording:"883c2f615aba7f5b4406466fc96061b319f012737961429bcab6fab8a5bc6d9f",
}],
[3489,{
  guild:"GUBBARNA",code:"VpBwR9gKfqNnaWd8",fight:8,duration:140100,
  recording:"dcbc7c9d4b03e0840f489f31f18a5f7da05462caf4e30fb282f0d811f66bdeaf",
}],
[3491,{
  guild:"Numen",code:"WHbpw2cq1YPmVRtQ",fight:24,duration:97663,
  recording:"c87bb9a62868186b7edc64582286a400aa2ad3220b9f1b4c3a2acfeb5e664d30",
}],
[3485,{
  guild:"II High",code:"6X4RnzNwgMWQ2VvC",fight:37,duration:227095,
  recording:"b46f30889c79aa4fbdb0539726293d78f859922c4eb24d12a8c31dc1f5fed6dc",
}],
[3490,{
  guild:"unemployed",code:"8T7mAkfxJWhrgnPd",fight:26,duration:317051,
  recording:"2dc19ecde32a8afe8bc8df160ed8a93bf6492274d197f210228fe80e06b08a03",
}],
[3484,{
  guild:"Numen",code:"WHbpw2cq1YPmVRtQ",fight:29,duration:144477,
  recording:"c87bb9a62868186b7edc64582286a400aa2ad3220b9f1b4c3a2acfeb5e664d30",
}],
[3487,{
  guild:"Revoked Access",code:"hyd6tXGfHqzKJk4b",fight:50,duration:180775,
  recording:"1c3e42b19f970bd6f4683debed6d6f82ebce2c0ec63e402afcb668404e1d7499",
}],
[251084,{
  guild:"bipolar",code:"9RBJdkMmXQzLxf12",fight:1,duration:368410,
  recording:"c6a47e00f09bc95fb8340e9736ab64e92f99942961adef3e0e76c0147af6d835",
}]]);
export function selectedKill(id:number,raid:Raid){
  const kill=selectedKills.get(id);
  if(kill&&raid.recording===kill.recording&&raid.chapters.some(c=>c.id===kill.fight&&
    c.encounterID===id&&c.kind==="Kill"&&!c.pending&&!c.reason))return kill;
}
export function selectedGuideURL(id:number,mode:"live"|"highlight"|"walkthrough"|number){
  if(!selectedKills.has(id))return;
  return "/#showcases/"+id+"/"+mode;
}
// The same report can contain several showcased kills. Keep the fight
// number in the identifier so each has an independent editor timeline.
export function showcaseRun(id:number){
  const kill=selectedKills.get(id);
  if(!kill)throw Error("Unknown showcase");
  return kill.recording.slice(0,24)+kill.fight.toString(16).padStart(8,"0");
}

export const showcase={code:"GxCpwQB94D8jnatZ",guild:"Vexillum",first:3337};
export const highlights=new Map<number,[number,string]>([
  [3337,[1250381,"Roots & Wrath"]],[3344,[1258974,"Putrefaction"]],
  [3339,[1313330,"Arcane Bloom"]],[3340,[1272606,"Rain of Arrows"]],
  [3338,[1315307,"Beseech the Mists"]],[3345,[1298627,"Reeking Miasma"]],
  [3346,[1286298,"Soul Rip"]],[3341,[1271351,"Lunar Mark"]],
  [3342,[270765,"Druid of the Claw"]],[3343,[1288961,"Multi-Shot"]],
  [3347,[275929,"Treants"]],[3348,[1315237,"Breath of Decay"]],
  [3349,[1327369,"Wild Spirit"]],
  [3483,[1293569,"Merciless Flood"]],
  [3486,[1302496,"Totemic Resurgence"]],
  [3489,[1308207,"Fixate"]],
  [3491,[1302882,"Frigid Squall"]],
  [3485,[1292397,"Out With a Bang"]],
  [3490,[1305053,"Shadow Barrage"]],
  [3484,[1322304,"Crystal Breaker"]],
  [3487,[1296945,"Inexorable Advance"]],
  [251084,[1297517,"Deep Breath"]],
]);
function triggerID(layer:Layer){
  const t=layer.rule.trigger;
  return "spell" in t?t.spell:"entry" in t?t.entry:undefined;
}
export function featuredLayer(boss:number,layers:Layer[]){
  const cue=highlights.get(boss)?.[0];
  return cue===undefined?undefined:layers.find(l=>l.visible&&triggerID(l)===cue);
}
export function guidePull(report:{code:string;chapters:Chapter[]},boss:number,layer?:Layer){
  const pulls=report.chapters.filter(c=>c.encounterID===boss&&!c.pending&&!c.reason&&c.duration>0);
  // Anara dies before Singularity on this run. The third wipe records it.
  if(report.code===showcase.code&&boss===3341&&layer&&triggerID(layer)===1293989)
    return pulls.find(c=>c.id===39&&c.kind==="Wipe");
  return pulls.find(c=>c.kind==="Kill");
}
