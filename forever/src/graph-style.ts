export const graphStyle=`
#hud .combatGraph{width:min(1220px,74vw);min-width:min(455px,95vw);left:13%;height:clamp(245px,34vh,395px);
  top:max(64px,calc(var(--dock-edge,80vh) - 35vh));font-size:12px;--veil:#0a1018e6;--graph:#76ddcc}
#hud .combatGraph.csWide{inset:50px 8px auto 8px!important;width:calc(100vw - 16px)!important;
  height:calc(100vh - 60px)!important;translate:none!important;z-index:90}
#hud .combatGraph .head{height:39px}
#hud .combatGraph .head>.push{display:none}
#hud .combatGraph .toolGlyph svg{color:var(--graph)}
#hud .combatGraph select{font:inherit;background-color:#ffffff0b;height:27px;min-height:0;padding:0 6px;max-width:175px}
#hud .combatGraph .cgControls{display:flex;align-items:center;gap:6px;flex:1;min-width:0;margin-left:10px}
#hud .combatGraph .cgControls select:first-child{flex:none}
#hud .combatGraph .cgControls select:last-of-type{min-width:64px;width:18cqw;text-overflow:ellipsis}
#hud .combatGraph .head .cgScope{width:auto;min-width:0;max-width:20cqw;overflow:hidden;padding:0 6px;text-overflow:ellipsis;display:block}
#hud .combatGraph .cgScope:disabled,#hud .combatGraph .cgLegend button:disabled{opacity:1;color:#c0ccd8}
#hud .combatGraph .cgIcon{min-height:0;width:26px;height:26px;flex:none;color:#b5c5d2}
#hud .combatGraph .cgIcon[aria-pressed=true]{color:var(--a);background:#8ff6df16}
#hud .combatGraph .cgIcon svg{fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
#hud .combatGraph .toolBody{position:relative;display:grid;grid-template-columns:minmax(0,1fr) clamp(265px,30cqw,430px);grid-template-rows:minmax(0,1fr)}
#hud .cgChart{min-width:0;display:grid;grid-template-rows:42px minmax(0,1fr) 24px;row-gap:0}
#hud .cgSummary,#hud .cgNumbers,#hud .cgModes,#hud .cgFoot,#hud .cgLegend{display:flex;align-items:center;gap:5px}
#hud .cgSummary{padding:0 12px}
#hud .cgNumbers{flex:1;margin-right:8px;align-items:baseline;color:var(--dim);font-size:11px;white-space:nowrap;overflow:hidden}
#hud .cgNumbers b{font-size:15px;font-weight:600;color:var(--ink)}
#hud .cgNumbers b+b,#hud .cgNumbers span+b{margin-left:9px;color:var(--graph)}
#hud .cgModes{gap:0;background:#ffffff08}
#hud .cgModes button{font-size:11px;color:#b5c1d0;min-height:26px;padding:0 9px}
#hud .cgModes button[aria-pressed=true]{color:var(--graph);background:color-mix(in srgb,var(--graph) 12%,transparent);box-shadow:inset 0 -2px var(--graph)}
#hud .cgPlot{position:relative;margin:5px 15px 25px 48px;cursor:crosshair;touch-action:none;min-height:0}
#hud .cgPlot canvas{position:absolute;left:-46px;top:-4px;width:calc(100% + 52px);height:calc(100% + 25px);pointer-events:none}
#hud .cgNeedle,#hud .cgHover,#hud .cgDrag{position:absolute;top:0;bottom:0;left:0;width:1px;pointer-events:none;background:var(--a)}
#hud .cgNeedle:before{content:"";position:absolute;left:-4px;width:9px;height:8px;background:inherit;clip-path:polygon(0 0,100% 0,100% 45%,50% 100%,0 45%)}
#hud .cgHover{background:#ffffffa8}
#hud .cgDrag{background:#a6f2ec29;border-inline:1px solid var(--a)}
#hud .cgEmpty{position:absolute;inset:40% 0 auto;text-align:center;color:var(--dim);pointer-events:none}
#hud .cgFoot{justify-content:space-between;font-size:11px;color:#a8b8c5;padding:0 14px}
#hud .cgHint{font:inherit;color:#91a2b3}
#hud .cgSide{display:flex;flex-direction:column;background:#080e165e;box-shadow:inset 1px 0 #ffffff0f;--amount:56px;--rate:49px}
#hud .cgLegend{height:33px;padding:0 13px 0 7px;flex:none;gap:0}
#hud .cgLegend button{min-height:22px;padding:0 5px}
#hud .cgLegend small{width:var(--amount);text-align:right;color:var(--dim);font-size:11px}
#hud .cgLegend small:last-child{width:var(--rate)}
#hud .cgList{overflow:auto;scrollbar-width:thin;scrollbar-color:#56606e #10141b;scrollbar-gutter:stable;flex:1;overscroll-behavior:contain}
#hud .cgRow{display:flex;height:29px;align-items:center;position:relative;isolation:isolate;color:var(--series);box-shadow:inset 0 -1px #ffffff08}
#hud .cgRow:before{content:"";position:absolute;inset:1px 0 1px 0;width:var(--share);z-index:-1;background:var(--series);opacity:.12}
#hud .cgRow.cgDim{opacity:.64}
#hud .cgRow.cgDim:hover{opacity:1}
#hud .cgRow button{height:100%;min-height:0;color:inherit;padding:0;border-radius:0}
#hud .cgRow .cgCheck{width:27px;flex:none}
#hud .cgCheck:before{content:"";display:block;width:10px;height:10px;border:1px solid var(--series);border-radius:2px}
#hud .cgCheck[aria-pressed=true]:before{background:var(--series);box-shadow:inset 0 0 0 2px #17202f}
#hud .cgRow .cgDetail{flex:1;min-width:0;justify-content:flex-start;gap:0;padding-right:6px}
#hud .cgDetail img,#hud .cgEvent img{height:20px;width:20px;margin-right:6px}
#hud .cgDetail span:not(.missingArt){flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .cgDetail small,#hud .cgDetail b{color:#dbe4ec;font-size:11px;text-align:right;width:var(--amount);flex:none}
#hud .cgDetail b{width:var(--rate);font-weight:600}
#hud .cgTip{position:absolute;z-index:5;pointer-events:none;max-width:min(320px,90%);max-height:98%;overflow:hidden;
  color:#c6d4df;padding:8px 11px;background:#070c14f7;box-shadow:0 5px 20px #0007;font-size:12px;line-height:1.5}
#hud .cgTip b{color:#eff5fc}
#hud .cgEvent{display:flex;align-items:center;margin-top:5px;padding-top:5px;border-top:1px solid #ffffff24}
@container review (max-width:880px){
  #hud .combatGraph .toolBody{grid-template-columns:minmax(0,1fr) 225px}
  #hud .cgSide{--amount:45px;--rate:40px}
  #hud .cgNumbers b{font-size:12px}
  #hud .cgSummary{padding:0 5px}
  #hud .cgModes button{padding:0 6px}
  #hud .combatGraph .head>b{display:none}
}
@container review (max-width:710px){
  #hud .combatGraph .toolBody{grid-template-columns:minmax(0,1fr) 180px}
  #hud .cgNumbers span,#hud .cgNumbers b:not(:first-child),#hud .cgHint,#hud .cgLegend small:first-of-type,#hud .cgDetail small{display:none}
  #hud .combatGraph .head .toolGlyph{display:none}
  #hud .combatGraph .cgControls{margin-left:0;gap:2px}
  #hud .combatGraph .cgIcon{width:22px}
  #hud .cgNumbers{margin-right:0}
  #hud .cgChart .cgSummary select{padding:0 2px}
}
@container review (max-width:545px){
  #hud .cgNumbers{display:none}
  #hud .cgSummary{justify-content:center}
  #hud .combatGraph .toolBody{grid-template-columns:minmax(0,1fr) 150px}
}
`;
