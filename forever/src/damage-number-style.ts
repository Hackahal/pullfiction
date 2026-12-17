export const damageNumberStyle=`
#hud .hitLayer{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2;contain:strict}
#hud:is(.planning,.overhead,.presenting) .hitLayer,#hud.planning .toggleNumbers{display:none}
#hud .hitFloat{position:absolute;left:0;top:0;display:flex;align-items:center;gap:.12em;white-space:nowrap;will-change:transform,opacity}
#hud .hitFloat[hidden]{display:none}
#hud .hitFloat img{width:.9em;height:.9em;box-shadow:0 0 0 1px #000,0 1px 3px #000}
#hud :is(.hitFloat,.dnPreview) b,#hud .hitFloat small{font:900 1em/1 "Arial Black","Arial",sans-serif;font-variant-numeric:tabular-nums;letter-spacing:-.055em;paint-order:stroke fill;-webkit-text-stroke:.135em #160f09;text-shadow:0 .085em .02em #000,0 0 .19em #000b}
#hud .hitFloat small{color:#fff7d9;font-size:.57em;align-self:flex-start;letter-spacing:0;-webkit-text-stroke:2px #100f0e}
#hud :is(.hitFloat.hit,.dnPreview .hit){color:#ffe34b}
#hud :is(.hitFloat.white,.hitFloat.miss){color:#fffdf0}
#hud :is(.hitFloat.critical.hit,.dnPreview .critical){color:#ffbf26}
#hud :is(.hitFloat.taken,.dnPreview .taken){color:#ff6860}
#hud :is(.hitFloat.heal,.dnPreview .heal){color:#75ff72}
#hud .hitFloat.critical b{transform:scaleY(1.09)}
#hud .numbersTool{top:68px;left:clamp(12px,19vw,300px);width:min(336px,96vw);height:min(526px,calc(100vh - 82px));--veil:#090f16e8}
#hud .numbersTool :is(.dnTop,.dnRow,.dnPreview){display:flex;align-items:center;gap:4px}
#hud .dnTop{padding:7px 12px 0}
#hud .dnTop .dnToggle{gap:9px;padding:0 3px}
#hud .dnToggle:before{content:"";width:26px;height:14px;border-radius:12px;background:radial-gradient(circle at 7px,#c3cdd5 4px,transparent 5px),#49525e}
#hud .dnToggle[aria-pressed=true]:before{background:radial-gradient(circle at 19px,#0b2827 4px,transparent 5px),var(--a)}
#hud .dnTop .dnReset{margin-left:auto;color:var(--dim);padding:0 6px}
#hud .dnBody{padding:6px 13px 15px;overflow:auto;scrollbar-width:thin;display:flex;flex-direction:column;gap:9px}
#hud .dnBody>*{flex:none}
#hud .dnPreview{background:linear-gradient(110deg,#172528,#283131 52%,#20212a);min-height:44px;justify-content:space-evenly;overflow:hidden;container-type:inline-size}
#hud .dnPreview b{font-size:min(1em,7cqw)}
#hud .dnPreview b.critical{font-size:min(1.24em,8cqw)}
#hud .dnGroup{display:grid;gap:5px}
#hud .dnGroup strong,#hud .dnScope label{font-size:11px;color:#b9c9d6;font-weight:600}
#hud .dnScope label{display:grid;gap:5px;flex:1;min-width:0}
#hud .dnScope select,#hud .dnBody input:not([type=range]){min-width:0;width:100%;height:30px;background:#a4bcde11;border:0;border-bottom:1px solid #b1c8e02a;color:#f2f6fa;padding:0 7px;font:600 12px "Segoe UI",sans-serif}
#hud .dnScope optgroup{background:#121920;color:#c7dce5}
#hud .dnBody button{background:#c9e6ff0b;color:var(--dim);min-height:30px;padding:0 6px}
#hud .dnBody button:hover{background:#e8f4ff1b;color:white}
#hud .dnRow .dnFlag{flex:1;gap:5px}
#hud .dnBody button[aria-pressed=true]{color:var(--a);background:#72e8d618;box-shadow:inset 0 -2px var(--a)}
#hud .dnFlag.damage{--a:#ffe08c}
#hud .dnFlag.taken{--a:#ff968a}
#hud .dnFlag.heals{--a:#89eb95}
#hud .dnRow .dnMin{display:flex;gap:7px;align-items:center;white-space:nowrap;color:var(--dim);font-size:12px;margin-left:8px}
#hud .dnMin input[type=number]{max-width:92px}
#hud .dnHint,#hud .dnStatus{font-size:11px;color:var(--dim)}
#hud .dnStatus{color:#f3c584}
#hud .dnBody input[type=range]{accent-color:var(--a);flex:1;margin:4px 10px;height:18px}
#hud .dnRow output,#hud .dnRow>span{font-size:12px;color:#c7d6df}
#hud .dnDetails{background:#a4bcde0b}
#hud .dnDetails summary{padding:8px 10px;cursor:pointer;font-size:12px;color:#d9e8ef}
#hud .dnDetails[open]{padding-bottom:5px}
#hud .dnDetails .dnRow{padding-inline:6px}
#hud .dnList{max-height:160px;overflow:auto;scrollbar-width:thin;padding:5px 6px 0}
#hud .dnList .dnSpell{width:100%;gap:8px;text-align:left;background:transparent;justify-content:flex-start}
#hud .dnSpell img{width:21px;height:21px}
#hud .dnSpell span{overflow:hidden;text-overflow:ellipsis}
#hud .dnSpell small{margin-left:auto;font-weight:400}
@container review (max-width:300px){#hud .dnBody{padding-inline:7px}#hud .dnBody button{font-size:11px;padding-inline:3px}}
`;
