export const castStyle=`
#hud .playerStrip{--names:182px;--line:#ffffff10;--accent:var(--a);--veil:#0a1018e6;
  width:min(1220px,74vw);min-width:min(410px,95vw);left:13%;height:clamp(191px,35vh,372px);
  top:max(64px,calc(var(--dock-edge,80vh) - 36vh));font-size:12px}
#hud .playerStrip.csFocused .csName{display:flex;align-items:center;color:#e1e9ee;font-size:12px;gap:7px;padding:0 9px}
#hud .playerStrip.csFocused .csName::before{display:none}
#hud .playerStrip .csName img{width:21px;height:21px;border-radius:2px;flex:none}
#hud .playerStrip .csName small{margin-left:auto;color:var(--dim);font-weight:400}
#hud .playerStrip .csScope:disabled{opacity:1}
#hud .playerStrip.csWide{inset:50px 8px auto 8px!important;width:calc(100vw - 16px)!important;
  height:calc(100vh - 60px)!important;translate:none!important;z-index:90}
#hud .playerStrip .head{height:39px}
#hud .playerStrip .head>.push{display:none}
#hud .playerStrip .toolBody{position:relative}
#hud .playerStrip .toolBody :where(button){min-height:0;padding:0;gap:6px;border-radius:2px}
#hud .playerStrip .csControls{display:flex;align-items:center;gap:5px;height:100%;flex:1}
#hud .playerStrip svg{stroke:currentColor;fill:none;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
#hud .playerStrip .csSpacer{flex:1;height:100%}
#hud .playerStrip .csControls button{width:27px;height:27px;min-height:0;padding:0;color:#c3ccd7}
#hud .playerStrip .csControls button:hover{color:white}
#hud .playerStrip .csControls button:disabled{opacity:.3;cursor:default}
#hud .playerStrip .csControls input{min-height:0;height:25px;padding:0}
#hud .playerStrip .csSearch{display:flex;align-items:center;gap:7px;margin-left:12px;background:#ffffff0b;
  border-radius:3px;padding:0 8px;color:#96a4b4;height:27px;width:clamp(138px,22cqw,248px);cursor:text}
#hud .playerStrip .csSearch:focus-within{box-shadow:inset 0 0 0 1px #8bf7ed77}
#hud .playerStrip .csSearch svg{width:14px}
#hud .playerStrip input{font:inherit;width:100%;outline:none;border:none;background:none;cursor:text;color:white;color-scheme:dark}
#hud .playerStrip input::placeholder{color:#a5afbe}
#hud .playerStrip select{font:inherit;background-color:#ffffff0b;height:27px;min-height:0;padding:0 6px}
#hud .playerStrip .csTime{font:12px Consolas,monospace;color:var(--accent);margin-right:8px}
#hud .playerStrip .csRule{height:17px;width:1px;background:#ffffff20;margin:0 4px}
#hud .playerStrip .csLine{display:grid;grid-template-columns:var(--names) minmax(0,1fr);height:31px;box-shadow:inset 0 -1px var(--line)}
#hud .playerStrip .csRuler{height:26px;background:#ffffff07;color:#aeb9c9;flex:none;padding-right:var(--scroll,0px)}
#hud .playerStrip .csScope,#hud .playerStrip .csName{justify-content:flex-start;border-radius:0;padding:0 12px;font-weight:600;box-shadow:inset -1px 0 var(--line)}
#hud .playerStrip .csScope span,#hud .playerStrip .csName span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .playerStrip .csScope small{margin-left:auto;font-size:11px;color:#92a0b2}
#hud .playerStrip .csScope:disabled{cursor:default;background:none;color:#b5c0d0}
#hud .playerStrip .csScope:not(:disabled){color:var(--accent)}
#hud .playerStrip .csScope svg{width:13px;margin-left:auto}
#hud .playerStrip .csName{color:var(--class);gap:9px}
#hud .playerStrip .csName::before{content:"";width:3px;height:15px;flex:none;border-radius:1px;background:var(--class)}
#hud .playerStrip .csBody{contain:layout paint;overflow:auto;scrollbar-color:#56606e #10141b;scrollbar-width:thin;overscroll-behavior:contain}
#hud .playerStrip .csBody .csLine:hover{background:#ffffff08}
#hud .playerStrip .csTrack{position:relative;overflow:hidden;contain:layout paint;cursor:crosshair}
#hud .playerStrip .csTrack.csTicks{touch-action:none;cursor:ew-resize}
#hud .playerStrip .csRoll{position:absolute;height:100%;left:0;top:0;background:linear-gradient(to right,#ffffff12 1px,transparent 1px) left top/var(--sec) 100%}
#hud .playerStrip .csTicks .csRoll{background:linear-gradient(to right,#ffffff30 1px,transparent 1px) left bottom/calc(var(--sec) / 4) 4px repeat-x}
#hud .playerStrip .csTick{position:absolute;padding-left:6px;top:4px;bottom:0;box-shadow:inset 1px 0 #ffffff31;font-size:11px}
#hud .playerStrip .csNeedle{position:absolute;top:0;bottom:0;left:var(--names);width:1px;background:var(--accent);box-shadow:0 0 6px #74f9ee55;pointer-events:none}
#hud .playerStrip .csNeedle:before{content:"";position:absolute;left:-5px;width:11px;height:9px;background:var(--accent);clip-path:polygon(0 0,100% 0,100% 45%,50% 100%,0 45%)}
#hud .playerStrip .csClip{position:absolute;overflow:hidden;justify-content:flex-start;background:color-mix(in srgb,var(--class) 29%,#151b24);
  color:#fff;box-shadow:inset 0 -2px var(--class);text-align:left;white-space:nowrap;font-size:11px;font-weight:600;border-radius:2px;gap:5px}
#hud .playerStrip .csClip.channel{background-image:repeating-linear-gradient(115deg,#ffffff0d 0 4px,transparent 4px 8px)}
#hud .playerStrip .csClip.instant{background:none;box-shadow:none}
#hud .playerStrip .csClip.unknown{box-shadow:none;border-bottom:1px dashed #d1d8e0}
#hud .playerStrip .csClip.stopped{box-shadow:inset 0 -2px #ff7373;background-color:#62343c}
#hud .playerStrip .csClip img{display:block;flex:none;height:100%;aspect-ratio:1;object-fit:cover}
#hud .playerStrip .csClip span{overflow:hidden;text-overflow:ellipsis;padding-right:4px}
#hud .playerStrip .csClip:hover,#hud .playerStrip .csClip:focus-visible{outline:1px solid white;outline-offset:-1px;filter:brightness(1.25)}
#hud .playerStrip .csEmpty{padding:21px;text-align:center;color:#b2bdcc}
#hud .gameTooltip{position:fixed;pointer-events:none;z-index:250;color:#dddfe6;white-space:pre-line;
  padding:9px 12px;background:#070c14f7;box-shadow:0 4px 18px #0009;font-size:12px;line-height:1.55;
  max-width:min(340px,94vw);overflow-wrap:anywhere}
#hud .gameTooltip b{color:#ffdc95;font-weight:600;font-size:13px}
#hud .gameTooltip .whBody{border-top:1px solid #ffffff20;margin-top:6px;padding-top:6px;
  line-height:1.4;color:#edf1f8}
#hud .whBody :is(.gold,.set){color:#ffda8b}
#hud .whBody .set{margin-top:5px}
#hud .whBody .effect{color:#88e795}
#hud .whBody :is(.bonus,.muted){color:#a7b3c5}
#hud .gameTooltip .whSource{font-size:10px;letter-spacing:.04em;white-space:pre;color:#91a5bd;margin-top:6px}
@container review (max-width:730px){#hud .playerStrip .csLine{--names:124px}#hud .playerStrip .csNeedle{--names:124px}#hud .playerStrip .csTime,#hud .playerStrip .csRule{display:none}#hud .playerStrip .csSearch{margin-left:3px}}
@container review (max-width:590px){#hud .playerStrip .csControls{gap:1px;padding:0 4px}#hud .playerStrip .head>.toolGlyph,#hud .playerStrip .csControls select{display:none}#hud .playerStrip .csSearch{width:110px}}
#hud .playerStrip .csControls .csReturn{font-size:19px;color:var(--accent)}

#hud .buffStripTool{--aura:#67d8b7}
#hud .debuffStripTool{--aura:#ff958b}
#hud .playerStrip:is(.buffStripTool,.debuffStripTool){height:clamp(182px,30vh,356px)}
#hud .playerStrip:is(.buffStripTool,.debuffStripTool) .toolGlyph svg{color:var(--aura)}
#hud .playerStrip .csControls .asChoose{display:flex;align-items:center;gap:7px;margin-left:8px;
  padding:0 7px 0 3px;width:clamp(140px,22cqw,248px);background:#ffffff0c;color:var(--aura)}
#hud .playerStrip .asChoose span,#hud .playerStrip .asPicker span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-align:left;text-overflow:ellipsis}
#hud .playerStrip .asChoose img,#hud .playerStrip .asPicker img{width:21px;height:21px;border-radius:2px}
#hud .playerStrip .asChoose:is(:hover,[aria-expanded=true]){background:#ffffff18}
#hud .playerStrip .asChoose:not([hidden])+.csSearch{margin-left:2px;width:clamp(105px,15cqw,174px)}
#hud .playerStrip .asPicker{position:absolute;z-index:5;top:36px;width:min(320px,96%);max-height:calc(100% - 41px);
  display:flex;flex-direction:column;gap:4px;background:#0c141efa;padding:7px;box-shadow:0 8px 26px #0009}
#hud .playerStrip .asPicker input{flex:none;padding:5px 8px;background:#ffffff0f;height:29px;min-height:0}
#hud .playerStrip .asPicker input:focus{box-shadow:inset 0 -1px var(--aura)}
#hud .playerStrip .asPicker>div{overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
#hud .playerStrip .asPicker button{width:100%;height:30px;gap:8px;justify-content:flex-start;padding:0 6px}
#hud .playerStrip .asPicker small{color:#b4c3ce;font-variant-numeric:tabular-nums}
#hud .playerStrip .asPicker button[aria-pressed=true]{color:var(--aura);background:#ffffff0d;box-shadow:inset 2px 0 var(--aura)}
#hud .playerStrip .csName small{font-variant-numeric:tabular-nums;flex:none}
#hud .playerStrip .csName:has(small){min-width:0}
#hud .playerStrip .csClip.asBar{color:#f3fafa;background:color-mix(in srgb,var(--aura) 36%,#101821);
  box-shadow:inset 0 -2px color-mix(in srgb,var(--aura) 80%,transparent);font-variant-numeric:tabular-nums}
#hud .playerStrip .asBar.asOpen{border-right:2px dashed var(--aura)}
#hud .playerStrip .asBar.asDispel{box-shadow:inset -3px 0 #fce1a4,inset 0 -2px var(--aura)}
#hud .playerStrip .asBar span{padding-left:6px;line-height:24px}
#hud .playerStrip .asBar .asStack{position:absolute;top:0;bottom:0;box-shadow:inset 1px 0 #ffffff35;padding:0;text-align:center}
#hud .playerStrip .asStack:before{content:"";position:absolute;inset:0;background:var(--aura);opacity:var(--depth);z-index:-1}
#hud .playerStrip .asBar:has(.asStack){isolation:isolate}
#hud .playerStrip .asRefresh{position:absolute;top:0;height:7px;transform:translateX(-50%);width:5px;background:#fffc;clip-path:polygon(0 0,100% 0,50% 100%)}
@container review (max-width:870px){
  #hud .playerStrip .asChoose:not([hidden])+.csSearch{display:none}
}
@container review (max-width:590px){
  #hud .playerStrip:is(.buffStripTool,.debuffStripTool) .head>b{font-size:0}
  #hud .playerStrip:is(.buffStripTool,.debuffStripTool) .head>b:before{font-size:12px}
  #hud .buffStripTool .head>b:before{content:"Buffs"}
  #hud .debuffStripTool .head>b:before{content:"Debuffs"}
  #hud .playerStrip .csControls .asChoose{margin-left:1px;width:120px}
  #hud .playerStrip .csControls button:not(.asChoose){width:23px}
  #hud .playerStrip .csName{gap:4px;padding:0 5px}
  #hud .playerStrip.csFocused .csName{gap:4px;padding:0 5px}
}
`;
