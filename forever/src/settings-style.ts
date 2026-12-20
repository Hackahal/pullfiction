export const settingsStyle=`
#hud .gameSettings{
  --veil:#080e15ed;
  display:flex;flex-direction:column;gap:0;box-sizing:border-box;padding:0;
  width:min(390px,calc(100vw - 24px));max-height:calc(100dvh - 60px);
  background:var(--veil);box-shadow:0 8px 36px #0005;
}
#hud .gameSettings .menuHead{flex:none;height:36px;margin:0;padding:0 4px;gap:5px;font-size:13px;background:#a0e9df0c}
#hud .gameSettings .menuHead button{margin-left:auto;justify-content:center;color:var(--dim)}
#hud .gameTabs,#hud .quality,#hud .gameActions{display:flex;flex:none}
#hud .gameSettings .gameTabs{padding:0 8px;border-bottom:1px solid #ffffff14}
#hud .gameSettings :is(.gameTabs,.quality) button{justify-content:center;flex:1;padding:0 3px;color:var(--dim)}
#hud .gameSettings .gameTabs button{min-height:36px;border-bottom:2px solid transparent}
#hud .gameSettings .gameTabs button[aria-pressed=true]{color:var(--a);border-color:var(--a)}
#hud .gamePage{overflow:auto;overscroll-behavior:contain;scrollbar-color:#50616d transparent;scrollbar-width:thin;padding:0 16px 12px;flex:auto;min-height:0}
#hud .gameSettings .quality{gap:2px}
#hud .gameSettings .quality button{background:#ffffff09;min-height:32px}
#hud .gameSettings .quality button[aria-pressed=true]{color:var(--a);background:#87e8da20;box-shadow:inset 0 -2px var(--a)}
#hud .gameSettings button:hover,#hud .gameSettings select:hover{color:var(--ink);background-color:#ffffff18}
#hud .gamePage h3{display:flex;align-items:center;gap:10px;font-size:11px;font-weight:700;color:var(--a);margin:16px 0 6px;letter-spacing:1.15px;text-transform:uppercase}
#hud .gamePage h3:after{content:"";flex:1;height:1px;background:#ffffff12}
#hud .gamePage label{gap:9px;min-height:36px;padding:0}
#hud .gamePage select{box-sizing:border-box;width:48%;padding:0 9px;background:#ffffff0b}
#hud .gamePage select option{background:#15202b}
#hud .gamePage :disabled{opacity:.52}
#hud .gamePage .cameraOptions{margin-top:10px}
#hud .gamePage>button{width:100%;min-height:36px;padding:0 4px;border-bottom:1px solid #ffffff0d}
#hud .gamePage small,#hud .gamePage p{display:block;color:var(--dim);font-size:12px;margin:12px 0;line-height:1.55}
#hud .gameSettings .gameActions{border-top:1px solid #ffffff14;padding:10px 16px;gap:12px}
#hud .gameSettings .gameActions button{justify-content:center;background:#ffffff0b;padding:0 14px}
#hud .gameSettings .gameActions button:last-child{margin-left:auto;min-width:90px;background:var(--a);color:#082129}
#hud .gameSettings .gameActions button:hover{filter:brightness(1.15)}
@media(max-height:680px){#hud .gamePage label{min-height:33px}#hud .gamePage h3{margin:10px 0 5px}}
@media(max-width:400px){#hud .gamePage{padding-inline:10px}#hud .gameSettings .quality button{font-size:11px}}
`;
