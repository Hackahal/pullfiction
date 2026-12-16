export const subjectStyle=`
#hud .unitCard.subjectUnit{
 position:absolute;bottom:clamp(8px,100vh - var(--bottom-timeline,74vh) + 4px,100vh - 208px);right:calc(50% + clamp(16px,5vw,110px));
 width:clamp(280px,23vw,354px);height:154px;min-width:min(238px,46vw);max-width:min(525px,96vw);
 min-height:138px;max-height:min(192px,80vh);container:subject / size;overflow:visible;
 display:grid;grid-template-rows:26px minmax(0,1fr) 24px 26px;gap:3px;background:transparent;
 padding:0;pointer-events:none;z-index:23;line-height:1;text-shadow:0 1px 2px #000b;font-variant-numeric:tabular-nums
}
#hud .subjectUnit.recipientFrame{right:auto;left:calc(50% + clamp(16px,5vw,110px));width:clamp(262px,21vw,322px);height:148px}
#hud .subjectUnit .windowResize,#hud .subjectUnit button,#hud .subjectCore{pointer-events:auto}
#hud .subjectUnit .windowResize.se{box-shadow:none}
#hud .subjectUnit:hover .windowResize.se{box-shadow:inset -2px -2px #b1c9d4ae}
#hud .subjectCore{display:flex;align-items:stretch;min-height:0;gap:3px;background:#0a1018dc;box-shadow:0 2px 8px #0005}
#hud .recipientFrame .subjectCore{flex-direction:row-reverse}
#hud .subjectUnit .subjectFace{position:relative;display:block;padding:0;aspect-ratio:1;flex:none;height:100%;
 background:radial-gradient(ellipse at 50% 70%,color-mix(in srgb,var(--unit) 32%,#0b1118),#0b1017)}
#hud .subjectFace:hover{filter:brightness(1.18)}
#hud .subjectPortrait{width:100%;height:100%;display:block}
#hud .subjectPortrait.live{transform:scaleY(-1)}
#hud .subjectFace.noArt:before{content:attr(data-initial);position:absolute;inset:0;display:grid;place-items:center;color:var(--unit);font-size:23px}
#hud .subjectMark{position:absolute;top:-7px;left:-6px;filter:drop-shadow(0 1px 2px black)}
#hud .subjectMark i.raidMark{width:23px;height:23px;display:block}
#hud .subjectUnit.fallen .subjectPortrait{filter:grayscale(1) brightness(.66)}
#hud .subjectInfo{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;padding:0 3px 3px 0}
#hud .recipientFrame .subjectInfo{padding:0 0 3px 3px}
#hud .subjectUnit .unitTop{display:flex;align-items:center;margin:0;height:25px;gap:1px}
#hud .subjectUnit .unitTop>.moveGrip{width:11px;height:22px;clip-path:inset(5px 1px);margin-right:1px}
#hud .subjectUnit .unitTop button{width:22px;height:23px;flex:none;color:#b1bfcc;padding:0;min-height:0}
#hud .subjectUnit .unitTop button svg{width:14px;height:14px}
#hud .subjectUnit .unitTop button:hover{color:white;background:#ffffff16}
#hud .subjectUnit .unitTop button[aria-pressed=true]{color:#87e8da}
#hud .subjectUnit .unitTop .subjectName{display:block;text-align:left;width:auto;min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;font-weight:650;color:var(--unit)}
#hud .subjectTag{font-size:9px;text-transform:uppercase;letter-spacing:1px;color:#aab8c5;margin-right:5px}
#hud .recipientFrame .subjectTag{color:#f2d89e;text-transform:none;font-size:10px;letter-spacing:0;line-height:11px}
#hud .recipientFrame .subjectTag small{display:block;color:#b1bfcc;font-size:10px;font-weight:500;pointer-events:none}
#hud .subjectUnit .subjectHealth{position:relative;isolation:isolate;overflow:hidden;width:100%;min-height:0;flex:1;padding:0 8px;
 display:flex;justify-content:space-between;font-weight:650;background:#1a222bd9;font-size:13px;text-shadow:0 1px 2px #000,0 0 4px #0008}
#hud .subjectHealth b{font-size:12px;color:#fff}
#hud .subjectHealth>i,#hud .subjectPower>i,#hud .subjectCast>i{position:absolute;inset:0;z-index:-1;transform-origin:left}
#hud .subjectHealth .subjectFill{background:color-mix(in srgb,var(--unit) 73%,#132231);transition:transform 95ms linear}
#hud .subjectHealth .subjectTrail{background:#eeb998a8;transition:transform .32s ease-out .13s}
#hud .subjectHealth .subjectShield{background:repeating-linear-gradient(120deg,#c5f8ffae 0 3px,#c5f8ff44 3px 6px);border-right:2px solid #e3feff}
#hud .subjectUnit .subjectPower{height:6px;position:relative;min-height:0;isolation:isolate;background:#222933;padding:0 5px}
#hud .subjectPower i{transition:transform 100ms linear}
#hud .subjectPower small{display:none}
#hud .subjectUnit.immediate .subjectInfo i{transition:none}
#hud .subjectAction{display:flex;gap:2px;min-width:0}
#hud .subjectAction .subjectCast,#hud .subjectDeath{isolation:isolate;position:relative;flex:1;min-width:0;gap:6px;
 justify-content:flex-start;background:#0a101ae8;padding:0 6px 0 0;overflow:hidden;text-shadow:0 1px 3px black}
#hud .subjectCast img,#hud .subjectCast .missingArt{height:24px;width:24px;flex:none}
#hud .subjectCast span{flex:1;text-align:left;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#hud .subjectCast small{font-weight:600;font-size:11px;color:#fff}
#hud .subjectCast>i{background:color-mix(in srgb,var(--unit) 60%,#1d3344)}
#hud .subjectCast.cut>i{background:#b54746}
#hud .subjectCast.recent{color:#c6d3db;background:#0a111ac7}
#hud .subjectTicks{position:absolute;inset:0;z-index:-1}
#hud .subjectTicks i{width:1px;position:absolute;top:0;bottom:0;background:#ffffff9c}
#hud .subjectTicks .possible{background:#fdba5c}
#hud .subjectAction .subjectRecipient{position:relative;width:28%;padding:0 5px;display:block;font-size:11px;color:var(--other);background:#0b111ad9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .subjectRecipient:after{content:"";position:absolute;bottom:0;height:2px;background:var(--other);left:0;width:var(--life)}
#hud .subjectUnit .subjectDeath{color:#ffb6ad;justify-content:center}
#hud .effectsRow{display:flex;gap:3px;align-items:center;min-width:0}
#hud .recipientFrame .effectsRow{justify-content:flex-end}
#hud .subjectEffect,#hud .subjectMore{width:25px;height:25px;min-height:0;position:relative;background:#0a111cdd;padding:0;flex:none;font-size:11px}
#hud .subjectUnit .subjectEffect{padding:0}
#hud .subjectEffect img,#hud .subjectEffect .missingArt{height:100%;width:100%;object-fit:cover}
#hud .subjectEffect:after{content:"";position:absolute;inset:0;background:conic-gradient(#02071195 var(--sweep),transparent 0)}
#hud .hostile .subjectEffect:after{box-shadow:inset 0 -2px #ff725e}
#hud .subjectEffect:hover{outline:1px solid #fff}
#hud .subjectEffect small,#hud .subjectEffect b{position:absolute;font-weight:700;font-size:10px;bottom:1px;left:0;right:0;z-index:1;text-shadow:0 1px 1px black,0 -1px 1px black,1px 0 1px black,-1px 0 1px black}
#hud .subjectEffect b{bottom:auto;top:0;right:1px;text-align:right;color:#ffe5a0}
#hud .subjectPopup{position:fixed;z-index:110;display:grid;gap:2px;padding:8px;width:min(290px,96vw);max-height:46vh;overflow:auto;background:#080e16f5;box-shadow:0 7px 25px #0007}
#hud .subjectPopup strong,#hud .subjectPopup>small{padding:4px 6px}
#hud .subjectPopup>small,#hud .subjectEvent small{color:#adbece;font-size:11px}
#hud .subjectPopup>button{justify-content:flex-start;padding:0 6px;min-height:28px}
#hud .subjectEvent img,#hud .subjectEvent .missingArt{width:20px;height:20px}
#hud .subjectEvent span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;flex:1;text-align:left}
#hud .subjectEvent b.loss{color:#ff968a}
#hud .subjectEvent b.gain{color:#87e3ae}
#hud .subjectEvent b.absorb{color:#9edbfc}
#hud .subjectAll{display:flex;gap:4px;flex-wrap:wrap}
#hud .subjectTag{white-space:nowrap;letter-spacing:.5px}
#hud .units .unitCard.subjectUnit.bossFrame:not(.undocked){position:relative;inset:auto;width:100%;min-width:0;padding:0;overflow:visible;container:subject / size}
#hud .bossFrame .subjectTag{display:none}
#hud .bossFrame.isTarget .subjectCore{box-shadow:inset 0 0 0 1px #96e5d5,0 2px 8px #0005}
#hud .units.council .unitCard.subjectUnit{height:124px;min-height:116px;grid-template-rows:21px minmax(0,1fr) 21px 21px;gap:2px}
#hud .council .effectsRow{gap:2px}
#hud .council .subjectEffect,#hud .council .subjectMore,#hud .council .subjectCast img,#hud .council .subjectCast .missingArt{height:21px;width:21px;min-height:0}
#hud .council .subjectUnit .unitTop{height:21px}
#hud .council .subjectAction button{min-height:0;font-size:11px;gap:3px}
@media(min-width:1250px){#hud .units.council{--columns:min(4,var(--boss-count))}}
@media(min-width:1580px){#hud .units.council{--columns:min(5,var(--boss-count))}}
@container subject (width < 300px){#hud .subjectTag{letter-spacing:0;text-transform:none;font-size:10px;margin-right:3px}}
@container subject (width < 223px){#hud .subjectUnit .subjectHealth{font-size:11px;padding-inline:4px}#hud .subjectHealth b{font-size:11px}#hud .recipientFrame .subjectTag{font-size:9px}}
@container subject (width < 276px){#hud .subjectUnit .unitTop .subjectName{font-size:12px}}
@container subject (height > 167px){#hud .subjectUnit .subjectPower{height:14px;justify-content:flex-end}#hud .subjectPower small{display:block;font-size:10px}}
@media(max-width:850px){#hud .unitCard.subjectUnit{right:calc(50% + 6px);width:46vw}#hud .unitCard.recipientFrame.subjectUnit{left:calc(50% + 6px);right:auto}}
@media(prefers-reduced-motion:reduce){#hud .subjectInfo i{transition:none!important}}
`;
