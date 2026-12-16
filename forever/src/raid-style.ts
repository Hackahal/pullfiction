export const raidStyle=`
#hud:not(.planning){--raid-width:clamp(260px,20vw,346px)}
#hud:not(.planning) .raidDock .group:not(.undocked,[hidden]){height:min(100%,calc(var(--raid-rows) * 66px + 34px))}
#hud .raidDock .group{resize:none}
#hud .raidDock .group.undocked{max-height:calc(100vh - 60px);max-width:85vw}
#hud .raidDock .group.undocked .roster{max-height:none}
#hud .raidDock .group .roster{grid-auto-rows:minmax(43px,1fr)}
@container raid (width < 238px){#hud .raidDock .group .roster{grid-template-columns:minmax(0,1fr)}}
@container raid (238px <= width < 510px){#hud .raidDock .group .roster{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container raid (510px <= width < 680px){#hud .raidDock .group .roster{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container raid (width >= 680px){#hud .raidDock .group .roster{grid-template-columns:repeat(4,minmax(0,1fr))}}
#hud .raidDock .roster button{
 position:relative;display:flex;align-items:center;justify-content:start;padding:0 4px calc(var(--aura-size,21px) + 2px);gap:3px;
 background:#151b23;color:#fff;text-shadow:none;font-variant-numeric:tabular-nums;
 --health:color-mix(in srgb,var(--c) 39%,#151b23)
}
#hud .raidDock .roster.showPower button{padding-bottom:calc(var(--aura-size,21px) + 5px)}
#hud .raidDock .roster.showCast button{padding-bottom:calc(var(--aura-size,21px) + 21px)}
#hud .roster .raidFill,#hud .roster .raidTrail{
 position:absolute;inset:0;transform-origin:left;transform:scaleX(0);pointer-events:none
}
#hud .roster .raidFill{background:var(--tint,var(--health));transition:transform .14s linear;z-index:-1}
#hud .roster .raidTrail{background:#81594e;transition:transform .34s ease-out .13s;z-index:-2}
#hud .roster button.instant :is(.raidFill,.raidTrail),#hud:not(.running) .roster .raidFill{transition:none}
#hud .raidDock .roster button.dead{background:#1b1b22;color:#ada9b2}
#hud .raidDock .roster button.dead small{color:#f4aaa4}
#hud .raidDock .roster button.critical{background:#44252a}
#hud .raidDock .roster button.critical small{color:#ffb5a9}
#hud .raidDock .roster button:hover{--health:color-mix(in srgb,var(--c) 46%,#212b36)}
#hud .raidDock .roster button.dead:hover{background:#292831}
#hud .raidDock .roster button.pick{outline:1px solid #e6fffa;outline-offset:-1px}
#hud .roster [data-dispel="Magic"]{--tint:#235ba1;--edge:#74c6ff}
#hud .roster [data-dispel="Curse"]{--tint:#7841a2;--edge:#d197ff}
#hud .roster [data-dispel="Disease"]{--tint:#85532c;--edge:#e8aa69}
#hud .roster [data-dispel="Poison"]{--tint:#206940;--edge:#69ef8e}
#hud .roster button[data-dispel]:not(.dead){background:color-mix(in srgb,var(--tint) 32%,#10141c)}
#hud .roster button[data-dispel]:not(.dead) .raidRole svg{color:var(--c)}
#hud .roster button[data-dispel]:not(.dead) .raidRole{background:#121923}
#hud .roster button[data-dispel]:hover .raidFill{background:color-mix(in srgb,var(--tint) 86%,white)}
#hud .roster .raidName{min-width:0;flex:1 1 0;text-align:left;letter-spacing:0}
#hud .roster .raidRole,#hud .roster .raidFlag{display:grid;place-items:center;width:14px;height:15px;flex:none;font:600 11px "Segoe UI"}
#hud .roster .raidRole svg{width:13px;height:13px;display:block;fill:currentColor;color:#e3eaf1}
#hud .roster .raidFlag .raidMark{width:15px;height:15px;display:block}
#hud .roster button.dead .raidRole{opacity:.55}
#hud .roster button>small{width:30px;text-align:right}
#hud .roster .raidDeficit{flex:none;margin:0}
#hud .roster .raidStatus{position:absolute;inset:auto 0 2px;height:var(--aura-size,21px);padding:0 4px;display:grid;grid-template-columns:minmax(max-content,1fr) max-content minmax(max-content,1fr);column-gap:2px;align-items:center}
#hud .roster.showPower .raidStatus{bottom:5px}
#hud .roster.showCast .raidStatus{bottom:20px}
#hud .roster .raidStatus>i{display:flex;gap:2px;align-items:center}
#hud .roster .raidStatus .debuffs{justify-content:center}
#hud .roster .raidStatus .cooldowns{justify-content:flex-end;--edge:#ffcb6a}
#hud .roster .raidEffect{
 position:relative;display:block;width:var(--aura-size,21px);height:var(--aura-size,21px);flex:none;
 background:#0c1321;cursor:pointer;isolation:isolate
}
#hud .roster .raidEffect img{display:block;width:100%;height:100%;object-fit:cover}
#hud .roster .cooldowns .raidEffect img{height:calc(100% - 2px)}
#hud .roster .cooldowns .raidEffect:after{content:"";position:absolute;inset:auto var(--elapsed,0%) 0 0;height:2px;background:var(--edge);pointer-events:none}
#hud .roster .raidEffect[data-dispel]{outline:1px solid var(--edge)}
#hud .roster .raidEffect:hover{outline:1px solid white;z-index:2}
#hud .roster .raidEffect b,#hud .roster .raidEffect em{
 position:absolute;z-index:1;pointer-events:none;font:700 11px/12px "Segoe UI";color:white;text-shadow:none
}
#hud .roster .raidEffect b:not(:empty){top:-2px;right:-1px;color:#ffe9ac;background:#0a1019;padding-inline:1px}
#hud .roster .raidEffect em:not(:empty){left:0;right:0;bottom:2px;background:#060b14bd}
#hud .roster .raidEffect b:not(:empty)+em{right:auto;text-align:left;font-size:9px;line-height:9px;padding-inline:1px}
#hud .roster .raidShield{height:2px;opacity:.86}
#hud .roster .raidShield.stale{opacity:.42}
#hud .roster .raidPower:before{transition:transform .12s linear}
#hud .roster button.instant .raidPower:before{transition:none}
#hud .roster .raidCast{will-change:auto;background:#111720}
#hud .roster.showCast .raidCast{pointer-events:auto;background:#151b23}
#hud .roster.showCast .raidCast i{background:#82633e}
#hud .roster button.dead .raidStatus,#hud .roster button.dead .raidCast{display:none}
@media(prefers-reduced-motion:reduce){
 #hud .roster .raidTrail,#hud .roster .raidFill,#hud .roster .raidPower:before{transition:none}
}
`;
