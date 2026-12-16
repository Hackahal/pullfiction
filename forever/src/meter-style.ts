export const meterStyle=`
#hud .panel.meter{
 --cols:60px 51px 48px;--indent:6px;--pad:6px;
 resize:none;width:clamp(335px,23vw,398px);min-width:min(264px,90vw);min-height:118px;
 max-width:90vw;max-height:calc(100vh - 60px);height:306px;
 background:#080e15c9;container:score / size;font-variant-numeric:tabular-nums
}
#hud .panel.meter:not(.undocked){height:min(clamp(224px,40vh,470px),var(--meter-height,360px))}
#hud .meter .head{height:34px;padding:0 3px 0 7px;gap:4px}
#hud .meter .head select{height:26px;cursor:pointer;background-color:transparent;text-overflow:ellipsis}
#hud .meter .head .metric{font-size:13px;font-weight:650}
#hud .meter .head .scope{width:88px;font-size:12px;color:#c3d0db}
#hud .meter.isLive .head .scope{color:var(--a)}
#hud .meter .head .addMeter{color:#bacbd7;font-size:18px;font-weight:400}
#hud .meter .head :is(select,button):hover{background-color:#ffffff12;color:white}
#hud .meterLabels,#hud .meter .total{
 display:grid;grid-template-columns:minmax(0,1fr) var(--cols);text-align:right;align-items:center;
 gap:0;padding:0 calc(var(--indent) + var(--pad) + 10px) 0 calc(var(--indent) + var(--pad));
 font:600 11px "Segoe UI";font-variant-numeric:tabular-nums;color:#afbfcb
}
#hud .meterLabels{height:23px;background:#03091059}
#hud .meterTime{text-align:left;display:flex;align-items:center;gap:6px}
#hud .meter.isLive .meterTime:before{content:"";width:5px;height:5px;border-radius:50%;background:var(--a);animation:meterBeat 1.6s ease-in-out infinite alternate}
@keyframes meterBeat{from{opacity:.42}to{opacity:1}}
#hud .meter .standings{
 display:block;height:calc(100% - 87px);padding:0 6px;scrollbar-gutter:stable;
 overflow-x:hidden;position:relative;overscroll-behavior:contain
}
#hud .meterTable{position:relative;--pitch:27px}
#hud .meterEmpty{height:100%;display:grid;place-content:center;color:#b8c5cf;font-size:12px}
#hud .meter .meterEntry{
 position:absolute;inset:0 0 auto;height:calc(var(--pitch) - 2px);display:flex;
 color:#f6f9fc;background:#111a24;isolation:isolate
}
#hud .meter .meterEntry:before{
 background:color-mix(in srgb,var(--c) 39%,#111a24);transition:none;transform-origin:left;
 transform:scaleX(var(--fill));pointer-events:none
}
#hud .meter .meterEntry:after{
 content:"";position:absolute;inset:0 auto 0 0;width:2px;background:var(--c);pointer-events:none
}
#hud .meter.meterMotion .meterEntry{transition:transform 300ms cubic-bezier(.22,.82,.22,1)}
#hud .meter.meterMotion .meterEntry:before{transition:transform 190ms cubic-bezier(.22,.65,.31,1)}
#hud .meterGain{position:absolute;inset:0;pointer-events:none;opacity:0;background:var(--c);transform:scaleX(var(--fill));transform-origin:left}
#hud .meter .meterEntry:is(:hover,:focus-within){z-index:3}
#hud .meter .meterEntry.isSelected{outline:1px solid #c5fff6;outline-offset:-1px;z-index:2}
#hud .meter .meterEntry button{
 min-height:0;height:100%;padding:0;gap:5px;background:none;color:inherit;text-shadow:none;
 font:600 12px "Segoe UI";font-variant-numeric:tabular-nums
}
#hud .meter .meterEntry button:hover{background:#ffffff12}
#hud .meter .meterEntry .meterPerson{padding:0 3px 0 5px;flex:1;min-width:0}
#hud .meter .meterEntry .meterPerson span{flex:1;min-width:0}
#hud .meter .meterEntry em{flex:none;width:17px;font:500 11px "Segoe UI";color:#ffffffae;text-align:center}
#hud .meter .raidRole{display:grid;place-items:center;flex:none;width:13px;font:500 11px "Segoe UI"}
#hud .meter .raidRole svg{height:13px;width:13px;fill:currentColor;color:#e4ecf1}
#hud .meter .meterEntry .amount{
 display:grid;grid-template-columns:var(--cols);align-items:center;gap:0;flex:none;
 padding-right:var(--pad);text-align:right
}
#hud .meter .amount span{text-align:right;font-size:11.5px}
#hud .meter .amount b{font-weight:650}
#hud .meter .amount .meterRate{color:#e3edf3}
#hud .meter .amount .meterShare{font-weight:500;color:#d0dbe2}
#hud .meter .total{height:30px;min-height:30px;color:#e7edf2;font-size:12px}
#hud .meter .total .push{display:none}
#hud .meter .total span:first-child{text-align:left}
#hud .meter .total b{min-width:0;width:auto;font-weight:650}
#hud .meter .total .per{width:auto;color:#b1e6e1;display:block}
#hud .meter.counts{--cols:60px 48px}
#hud .meter.counts :is(.meterRate,.per){display:none}
@container score (height < 222px){
 #hud .meter .head{height:30px}
 #hud .meter .meterLabels{height:19px}
 #hud .meter .total{height:24px;min-height:24px}
 #hud .meter .standings{height:calc(100% - 73px)}
 #hud .meterTable{--pitch:22px}
 #hud .meter .meterEntry button{font-size:11.5px}
}
@container score (width < 311px){
 #hud .meter:not(.counts) :is(.meterLabels,.amount,.total){--cols:56px 49px}
 #hud .meter:not(.counts) .meterShare{display:none}
 #hud .meter .head .scope{width:75px}
 #hud .meter .head .metric{font-size:12px}
}
@container score (width >= 420px){
 #hud .meter :is(.meterLabels,.amount,.total){--pad:10px}
 #hud .meter:not(.counts) :is(.meterLabels,.amount,.total){--cols:74px 64px 60px}
 #hud .meter .meterEntry button,#hud .meter .amount span{font-size:13px}
}
#hud .meterPreview{
 position:fixed;pointer-events:none;z-index:115;display:grid;gap:3px;padding:10px 12px;width:min(255px,94vw);
 background:#080e16f5;font-size:12px;font-variant-numeric:tabular-nums;animation:meterIn .14s ease-out
}
#hud .meterPreview .previewHeading,#hud .meterPreview .previewItem,#hud .meterPreview button{display:flex;align-items:center;gap:6px;justify-content:space-between}
#hud .meterPreview strong{color:color-mix(in srgb,var(--c,white) 67%,white)}
#hud .meterPreview .previewItem span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .meterPreview img,#hud .meterPreview .missingArt{width:19px;height:19px;flex:none}
#hud .meterPreview small{font-size:11px;color:#a6bbc9}
#hud .meterPreview .previewLabel{padding-top:6px;font-weight:600}
#hud .meterPreview .previewItem small{width:33px;text-align:right}
#hud .meterPreview .previewHint{padding-top:6px;color:var(--a)}
#hud .meterPreview.deathMenu{pointer-events:auto;max-height:60vh;overflow:auto}
#hud .meterPreview button{padding-inline:3px}
@keyframes meterIn{from{opacity:0;transform:translateY(4px)}}
@media(prefers-reduced-motion:reduce){
 #hud .meter .meterEntry,#hud .meter .meterEntry:before{transition:none!important}
 #hud .meterPreview,#hud .meter.isLive .meterTime:before{animation:none}
}
`;
