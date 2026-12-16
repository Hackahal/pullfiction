export const studioStyle=`
#hud:not(.planning) :is(.studioActors,.studioMap,.studioRail,.studioLibrary,.studioFly),
#hud.planning .bar :is(.team,.miniMap,.journal,.meters,.toolbox,.comparePlan),
#hud.planning:not(.presenting) .plateLayer,
#hud.planning :is(.enemyPlates,.friendlyPlates,.unitLocator,.raidDock,.subjects,.unitCard,.units,.boss,.meter,.group,.map,.extraPanel,.investigation,.notebook,.toolPicker,.toolMenu,.deathRecap,.deathNumbers),
#hud.planning.bareArena .recordedBeacon{display:none!important}
#hud.planning .bar :is(.studioActors,.studioMap){font-size:12px;padding:0 12px}
#hud.planning .bar .studioActors:before{content:"";height:6px;width:6px;border-radius:50%;background:currentColor;opacity:.5}
#hud.planning .bar .studioActors[aria-pressed=true]:before{opacity:1}
#hud :is(.studioRail,.studioFly,.studioLibrary,.assetGhost){position:absolute;z-index:61;background:#0d141bea;box-shadow:0 5px 22px #0005,0 1px 2px #0003;animation:lift .16s ease-out}
#hud .studioRail{left:16px;top:76px;width:46px;display:flex;flex-direction:column;align-items:center;padding:0 4px 6px;gap:1px;max-height:calc(100vh - 92px);overflow-y:auto;scrollbar-width:none}
#hud .studioRail .moveGrip{width:24px;height:17px;transform:rotate(90deg)}
#hud .studioRail>button{width:36px;height:34px;min-height:28px;padding:0;position:relative;cursor:pointer;color:#dbe4ec}
#hud .studioRail>button[aria-pressed=true]{background:#76dbcf26;color:var(--a);box-shadow:inset 2px 0 var(--a)}
#hud .studioRail>button.hasVariants:after{content:"";position:absolute;bottom:4px;right:4px;border:2.5px solid transparent;border-bottom-color:#b1bfcc;border-right-color:#b1bfcc}
#hud .studioRail hr{border:0;background:#ffffff20;height:1px;width:27px;margin:4px 0;flex:none}
#hud :is(.studioRail,.studioFly,.studioAsset,.studioSymbol,.studioFoot) svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
#hud.planning .planTools .studioSymbol{width:30px;height:29px;min-width:30px;padding:0}
#hud.planning .planTools .studioSymbol svg{width:16px;height:16px}
#hud.planning .planTools .studioSymbol[aria-pressed=true]{color:var(--a);background:#87e8da18}
#hud.planning .planTools .studioSymbol.remove:hover{color:#ff948b;background:#ff83791a}
#hud.planning .planTools .studioSymbol:disabled{opacity:.35}
#hud .studioRail>button:first-of-type svg{fill:currentColor;stroke-width:1}
#hud .studioColors{position:relative;height:39px;width:35px;flex:none;margin-top:5px}
#hud .studioRail .studioColors input[type=color]{appearance:none;box-sizing:border-box;min-width:0;max-width:21px;position:absolute;right:0;bottom:3px;width:21px;height:21px;padding:0;border:2px solid #131c22;background:transparent;cursor:pointer}
#hud .studioColors input::-webkit-color-swatch-wrapper{padding:0}
#hud .studioColors input::-webkit-color-swatch{border:0}
#hud .studioRail .studioColors input[type=color]:first-child{top:3px;left:0;z-index:1}
#hud .studioRail .studioColors button{position:absolute;right:-2px;top:-3px;padding:0;width:16px;min-height:17px;height:17px}
#hud .studioFly{padding:5px;min-width:144px;z-index:180}
#hud .studioFly button{width:100%;justify-content:start;gap:12px}
#hud .studioLibrary{top:106px;right:16px;display:flex;flex-direction:column;width:268px;height:min(488px,calc(var(--dock-edge,80vh) - 122px));min-height:min(245px,50vh);max-height:85vh;min-width:min(238px,90vw);max-width:90vw;overflow:hidden;resize:both}
#hud .studioLibrary .head{height:34px;display:flex;align-items:center;padding:0 5px;gap:6px;background:#d8f6ff08;flex:none}
#hud .studioLibrary .head .close{font-size:19px}
#hud .studioTabs{display:flex;padding:5px 8px;gap:2px}
#hud .studioTabs button{flex:1;padding:0 4px;font-size:12px;color:#a6b3be}
#hud .studioTabs button[aria-pressed=true]{background:#87e8da14;color:var(--a);box-shadow:inset 0 -2px var(--a)}
#hud .studioLibrary input[type=search]{margin:2px 10px 6px;padding:7px 9px;border:none;color:white;background:#dafeff0d;font:12px "Segoe UI";color-scheme:dark}
#hud .studioList{overflow:auto;scrollbar-width:thin;scrollbar-color:#ffffff30 transparent;flex:1;overscroll-behavior:contain;padding:0 6px 6px}
#hud .assetSection{display:flex;justify-content:space-between;font-size:11px;color:#99b2bf;font-weight:600;padding:7px 6px}
#hud .studioList .studioAsset{padding:4px 6px;gap:10px;width:100%;justify-content:flex-start;text-align:left;cursor:grab;touch-action:none}
#hud .studioAsset>i{background:#ffffff09;display:grid;place-items:center;font:600 12px "Segoe UI";width:31px;height:31px;flex:none}
#hud .studioAsset>i :is(img,canvas,.raidMark){width:31px;height:31px}
#hud .studioAsset>span{min-width:0;flex:1}
#hud .studioAsset :is(b,small){display:block;font:600 12px/1.45 "Segoe UI";white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .studioAsset small{font-weight:400;font-size:11px;color:#a7bac5}
#hud .studioTiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(45px,1fr));gap:5px;padding:0 4px 4px}
#hud .studioTiles .studioAsset{padding:0;gap:0;position:relative;display:grid;place-items:stretch;aspect-ratio:1;height:auto;min-width:0;background:#ffffff0b;transition:box-shadow .12s,transform .12s;overflow:visible}
#hud .studioTiles .studioAsset:hover,#hud .studioTiles .studioAsset:focus-visible{box-shadow:0 0 0 2px var(--a);transform:translateY(-1px);z-index:1}
#hud .studioTiles .studioAsset>i{width:100%;height:100%;background:none;overflow:hidden}
#hud .studioTiles .studioAsset>i :is(img,.raidMark){width:100%;height:100%;object-fit:cover}
#hud .studioTiles .assetSize{position:absolute;inset:auto 0 0;display:flex;align-items:center;justify-content:center;gap:3px;height:15px;background:#071119e8;color:#adfff2;font-size:10px;font-weight:650;font-variant-numeric:tabular-nums}
#hud .studioTiles .assetSize svg{width:10px;height:10px;stroke-width:2.5}
#hud .studioTiles .studioAsset em{position:absolute;right:0;top:0;width:15px;height:15px;display:grid;place-items:center;background:#08121be8;color:var(--a);border-radius:0 0 0 3px}
#hud .studioTiles .studioAsset em svg{width:12px;height:12px;stroke-width:2.4}
#hud .studioFoot label svg{width:14px;height:14px;color:var(--a)}
#hud .flag.marked.symbolOnly{padding:2px;gap:0;min-width:0;overflow:visible}
#hud .flag.planSpell{overflow:visible;--plan-badge:#8fffea}
#hud .flag .planBadge{display:grid;place-items:center;position:absolute;top:-6px;right:-6px;width:17px;height:17px;border-radius:4px;background:var(--plan-badge);box-shadow:0 0 0 1.5px #06141c;pointer-events:none;z-index:1}
#hud .flag .planBadge svg{width:80%;height:80%;stroke:#0b1d22;stroke-width:2.5;stroke-linejoin:round;fill:none}
#hud .flag.sharedAnchor .planBadge{width:12px;height:12px}
#hud .studioFoot{display:flex;align-items:center;padding:5px 8px;gap:4px;background:#e6faff06}
#hud .studioFoot label{display:flex;align-items:center;gap:6px;font-size:12px;padding:5px 2px;cursor:pointer;white-space:nowrap}
#hud .studioFoot label:has(:checked){color:var(--a)}
#hud .studioFoot input[type=checkbox]{accent-color:var(--a);width:14px;height:14px;cursor:pointer;margin:0}
#hud .studioFoot .studioDestination{margin-left:auto;font-size:11px;color:#a7bac5;padding-right:5px}
#hud .studioTiles .studioAsset em[hidden]{display:none}
#hud .studioEmpty{display:block;color:#a6b3be;padding:15px 8px}
#hud .assetGhost{pointer-events:none;left:0;top:0;padding:7px 12px;animation:none;color:var(--a)}
#hud .planTools :is(.objects,.pick,.place,.arrow,.moreDraw,.marks,.arrange,.fromRaid){display:none!important}
#hud.planning .planTools{background:#0d141be8;max-width:calc(100vw - 106px);gap:4px;z-index:64;scrollbar-width:thin;padding:3px 6px}
#hud .planTools .studioAction{font-weight:600;color:var(--a);font-size:12px;padding:0 7px;border-left:1px solid #ffffff24}
#hud .planTools .pickMenu{min-width:22px;padding:0}
#hud .planTools .studioFacing{width:88px;padding:0;accent-color:var(--a)}
#hud .planTools .studioMotion{max-width:130px;padding:0 4px;background:#def6ff0b}
#hud .planTools .instruction{max-width:26vw;overflow:hidden;text-overflow:ellipsis}
#hud.planning .planTools.placingAsset .instruction:not([hidden]){display:block;color:var(--a);font-size:12px;min-width:0}
#hud.planning .drawingTool.smoke{display:flex;align-items:center;gap:7px;width:max-content;max-width:calc(100vw - 100px);left:50%;top:99px;transform:translateX(-50%);height:auto;padding:3px 6px;resize:none;overflow:visible;z-index:65;background:#0d141be8}
#hud.planning .drawingTool .drawingChoices{display:none}
#hud.planning .drawingTool.smoke .head{background:none;white-space:nowrap}
#hud.planning .drawingTool.smoke .head b,#hud.planning .inkStyle:not([open]) summary span{display:none}
#hud.planning.overhead:not(.detached) .drawingTool.smoke{top:99px}
#hud.planning .drawingTool .inkStyle summary{padding:5px 9px;box-shadow:none}
#hud.planning .studioRail .studioColors{width:35px;overflow:hidden}
#hud.planning .drawingTool.smoke .inkControls output{white-space:nowrap;min-width:0}
#hud.planning .drawingTool.smoke :is(.inkControls,.inkFinish,.inkStyle,.inkMeasures){margin:0;gap:6px}
#hud.planning .drawingTool.smoke .inkMeasures label{white-space:nowrap;display:flex;align-items:center;gap:5px}
#hud.planning .drawingTool.smoke .inkMeasures input{width:58px;margin:0;font-size:12px}
#hud.planning .drawingTool.smoke small{display:none}
#hud.planning .drawingTool.smoke .inkStyle[open]{position:absolute;top:100%;right:0;background:#111b23;padding:10px;width:228px}
#hud.planning.overhead .mapTools:not(.undocked){top:auto;bottom:calc(100vh - var(--dock-edge,75vh) + 10px);left:50%;transform:translateX(-50%)}
#hud.studioPan :is(.flag,.drawingGrips){pointer-events:none!important}
body:has(> #hud.studioPan)>canvas,#hud.studioPan .tactical{cursor:grab}
#hud .drawingGrips button.closeArea{cursor:pointer}
#hud .drawingGrips button.closeArea:after{background:var(--a);box-shadow:0 0 0 2px #09202b,0 0 0 4px var(--a);transition:transform .12s}
#hud .drawingGrips button.closeArea:hover:after{transform:scale(1.3)}
@media(max-height:790px){#hud .studioRail{top:51px;max-height:calc(100vh - 58px)}#hud .studioRail>button{height:clamp(28px,calc((100vh - 182px)/17),34px)}}
@media(max-height:650px){#hud .studioRail{display:grid;grid-template-columns:repeat(2,36px);width:81px;justify-items:center}#hud .studioRail :is(.moveGrip,hr,.studioColors){grid-column:1/-1}#hud .studioRail hr{width:62px}}
@media(max-width:850px){#hud.planning .drawingTool.smoke{flex-wrap:wrap;justify-content:center}#hud .planTools .studioAction{display:none}}

#hud .inkVariants{display:flex;align-items:center;gap:4px;margin-top:8px}
#hud .inkVariants span{margin-right:auto}
#hud .inkVariants button{display:grid;place-items:center;width:34px;height:29px;padding:3px;background:#ffffff0b}
#hud .inkVariants button:hover{background:#ffffff20}
#hud .inkVariants button[aria-pressed=true]{color:var(--a);background:#78dfcd29;box-shadow:inset 0 0 0 1px #78dfcd66}
#hud .inkVariants svg{width:26px;height:18px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#hud.planning .drawingTool.smoke .inkStyle[open]{max-height:calc(100vh - 170px);overflow:auto}
#hud.studioErase .erasePreview{opacity:.18!important}
#hud.studioErase .flag,.studioErase~canvas{cursor:crosshair}
/* Keep the destination visible across tool changes and horizontal scrolling. */
#hud.planning .planTools{padding:4px 7px;height:42px;gap:3px;box-shadow:0 6px 22px #0004;background:#0a1219ea}
#hud.planning .layerContext{display:flex;align-items:center;gap:1px;background:#a4ded911;flex:none}
#hud.planning .layerContext label{position:relative;display:flex;align-items:center;gap:8px;cursor:pointer;padding:0 9px;color:#eff8fa;font-weight:600;min-height:30px}
#hud.planning .layerContext label:after{content:"";width:5px;height:5px;border:solid #a8b8c2;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}
#hud.planning .layerContext label:hover,#hud.planning .layerContext label:focus-within{background:#ffffff13}
#hud.planning .planTools .layerContext select{display:block;position:absolute;inset:0;width:100%;height:100%;max-width:none;cursor:pointer;opacity:0}
#hud.planning .layerContext span{max-width:clamp(82px,10vw,180px);overflow:hidden;text-overflow:ellipsis}
#hud .layerContext .when{gap:5px;font-weight:500;max-width:clamp(95px,12vw,200px);padding:0 8px;color:var(--a);border-left:1px solid #ffffff16}
#hud .layerContext .when img{width:17px;height:17px;flex:none}
#hud .layerContext .when:before{content:"";width:9px;height:9px;border-radius:50%;border:1.5px solid currentColor;background:linear-gradient(currentColor,currentColor) center 2px/1px 3px no-repeat,linear-gradient(30deg,transparent 45%,currentColor 45% 62%,transparent 62%) 5px 4px/3px 3px no-repeat;flex:none}
#hud .layerContext .when:has(img,i):before{display:none}
#hud .layerContext.unavailable :is(.when,label){color:#ffd090;opacity:1}
#hud.planning .planTools .instruction:not([hidden]){font-size:12px;color:#b5c3cb;padding:0 5px}
#hud.planning .planTools .studioAction{margin-left:3px;padding:0 8px}
#hud.planning .planTools .studioMotion{max-width:104px}
#hud.planning .planTools>input:not(.studioFacing){width:clamp(110px,11vw,200px)}
#hud.planning .drawingTool.smoke{top:99px;background:#0a1219e6;box-shadow:0 5px 16px #0003}
#hud.planning .drawingTool.smoke .inkControls output:empty{display:none}
#hud.planning .drawingTool.smoke .inkControls output{color:var(--a);font-size:12px}
#hud.planning .drawingTool.smoke .inkMeasures input{font-variant-numeric:tabular-nums}
#hud.planning .drawingTool.smoke .close{min-width:28px}
#hud.planning .studioRail{background:#0b141ce6;scrollbar-width:thin;scrollbar-color:#b4d7dc45 transparent}
#hud.planning .studioRail>button{flex-shrink:0}
#hud.planning .studioRail>button[aria-pressed=true]{background:#76dbcf30;box-shadow:inset 3px 0 var(--a)}
#hud.planning .studioRail>button:active svg{transform:scale(.88)}
#hud .inkReadout{position:fixed;z-index:90;pointer-events:none;background:#071219ef;color:#c3fff4;padding:5px 9px;max-width:226px;font:600 12px/1.35 "Segoe UI";font-variant-numeric:tabular-nums;box-shadow:0 2px 6px #0005}
#hud .inkReadout.invalid{color:#ffd090}
#hud.planning .drawingGrips button:after{transition:transform .12s,background .12s}
#hud.planning .drawingGrips button:hover:after{scale:1.28}
body:has(> #hud.planning.overInk)>canvas,#hud.planning.overInk .tactical{cursor:grab!important}
body:has(> #hud.planning.drawing)>canvas,#hud.planning.drawing .tactical{cursor:crosshair!important}
body:has(> #hud.planning.movingDrawing)>canvas,#hud.planning.movingDrawing .tactical{cursor:grabbing!important}
#hud.planning.boxMode .flag{pointer-events:none}
#hud.planning:not(.detached) .transport{--rail:clamp(208px,21cqw,272px);--track-limit:max(50px,calc(34vh - var(--plan-space,120px)));background:#0a1119df;box-shadow:0 8px 26px #0005}
#hud.planning:not(.detached) .transport .layers{max-height:var(--plan-space,141px);overflow-y:auto;scrollbar-width:thin;overscroll-behavior:contain}
#hud.planning .transport.customPlanHeight .layers{height:var(--plan-space)}
#hud.planning .transport.compact .layers{display:none}
body:has(> #hud.planning)>#stats[data-plan-input]:after{content:attr(data-plan-input);display:block;color:#9cebdd;margin-top:5px}
#hud.planning:not(.detached) .layerHead{height:44px}
#hud.planning .layerRow .railTitle{background:#dce7f407;box-shadow:inset 2px 0 transparent}
#hud.planning .layerRow:is(.inkHover,:hover) .railTitle{background:#cee1ef15}
#hud.planning .layerRow.active .railTitle{background:#85ebd922;box-shadow:inset 3px 0 var(--a)}
#hud.planning .layerRow.active .layerTitle input{color:#d5fff9}
#hud.planning .layerRow:not(.active) .timing{color:#aabdc8}
#hud.planning .layerRow .layerTitle input:read-only{cursor:pointer;caret-color:transparent;text-overflow:ellipsis}
#hud.planning .layerRow .layerTitle input:not(:read-only){background:#050a1099;outline:1px solid var(--a)}
#hud.planning .layerRow:not(.active) .ruleSpan:not(.preview,.withOffsets){background:#647f9233;box-shadow:inset 2px 0 #86a7b3;color:#cae0e7}
#hud.planning .layerRow:is(.inkHover,:hover) .ruleSpan:not(.preview){background-color:#528d9466;color:white}
#hud.planning .layerRow.active .ruleSpan:not(.preview){background-color:#3a918666}
#hud.planning .layerRow .ruleSpan{transition:background-color .12s,color .12s}
#hud.planning .layerRow .timing.unresolved{color:#ffc383}
#hud.planning.detached .transport:not(.undocked){left:72px;max-height:min(38vh,374px)}
#hud.planning .studioLibrary:not(.undocked){min-height:min(200px,30vh);height:clamp(160px,calc(var(--dock-edge,74vh) - 117px),488px)}
@media(max-height:790px){
 #hud.planning .studioRail{left:10px;top:50px;max-height:calc(100vh - 60px)}
 #hud.planning .studioRail>button{height:clamp(27px,calc((100vh - 170px)/18),33px);min-height:26px}
 #hud.planning .studioRail hr{margin-block:2px}
 #hud.planning:not(.detached) .transport .toolbar{height:39px}
 #hud.planning:not(.detached) .transport .runRow{height:24px}
 #hud.planning:not(.detached) .transport .timeRow{height:30px}
}
@media(max-height:650px){#hud.planning.detached .transport:not(.undocked){left:105px;max-width:calc(100vw - 114px)}}
@media(max-width:1080px){
 #hud.planning .planTools:not(.undocked){left:70px;transform:none;max-width:calc(100vw - 84px)}
 #hud.planning .planTools .studioAction{display:none}
 #hud.planning .layerContext .when{max-width:90px}
}
#hud.planning .planTools .pickMenu.studioSymbol{width:auto;padding-inline:7px;gap:6px;color:#bfced9}
#hud.planning .planTools .pickMenu[aria-expanded=true]{color:var(--a);background:#87e8da18}
#hud.planning .planTools .pickMenu svg{width:14px}
#hud.planning .selectionMenu{width:248px;max-height:calc(100vh - 106px);overflow-y:auto;scrollbar-width:thin}
body:has(> #hud.planning)>#stats:not(.undocked){right:12px;top:51px;z-index:49;max-width:min(310px,27vw);white-space:pre-wrap;overflow-wrap:anywhere}
#hud.planning .selectionMenu,#hud.planning .anchorMenu{z-index:100}
#hud.planning .anchorMenu{z-index:101}
#hud .markProperties{display:flex;align-items:center;flex-wrap:wrap;gap:4px;padding-bottom:8px;margin-bottom:4px;border-bottom:1px solid #ffffff20}
#hud .markProperties button,#hud .markProperties select{flex:auto;justify-content:center;min-height:30px;background:#d7eaff0b}
#hud .markProperties label{display:flex;width:100%;align-items:center;padding-left:9px;gap:10px;font-size:12px;color:#bdcbd5}
#hud .markProperties :is(.studioFacing,.studioMotion){flex:1;min-width:0;max-width:100%;accent-color:var(--a)}
#hud .markProperties .privateNote svg{fill:none;stroke:currentColor;stroke-width:1.6}
#hud .markProperties .hasNotes{color:var(--a)}
#hud.planning .inkCaption{position:fixed;z-index:88;width:min(226px,92vw);height:34px;background:#08151bf5;color:white;padding:6px 10px;font:600 14px "Segoe UI";outline:1.5px solid var(--a);border:0;box-shadow:0 6px 20px #0006}
#hud.planning .drawingTool.smoke:has(.inkMeasures:not([hidden])) output{display:none}
#hud.planning .drawingTool.undocked.flipStyle .inkStyle[open]{top:auto;bottom:100%}
#hud.planning .flag{animation:none}
@media(prefers-reduced-motion:reduce){#hud.planning :is(.studioRail,.studioLibrary,.drawingTool,.layerObjects,.planTools,.flag,.layers,.ruleSpan){animation:none;transition:none}}
`;
