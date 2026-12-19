export const layerStyle=`
#hud.planning{
  --paper:#0d141bea;--edge:#b4d7ed24;--low:#b5c3d0;
  --soft:#d9ecff0d;--focus:#87e8da;--studio-gap:16px;--studio-top:58px;
  --tools-width:122px;--stack-width:clamp(314px,25vw,366px);--studio-left:calc(2 * var(--studio-gap) + var(--tools-width));
}
#hud.planning :is(.layerPanel,.planPopover,.planTools,.studioRail,.studioLibrary,.studioFly,.layerToast,.linkPanel,.drawingTool,.exactClip,.timingEditor,.selectionMenu){
  background:var(--paper);
  box-shadow:0 5px 22px #0005,0 1px 2px #0003
}
#hud.planning :is(.layerPanel,.planPopover,.layerToast,.layerContext,.linkButton) svg{
  stroke:currentColor;stroke-width:1.75;fill:none;stroke-linecap:round;stroke-linejoin:round;pointer-events:none;width:16px;height:16px
}
#hud.planning :is(.layerPanel,.planPopover) svg.dots{stroke-width:4}
#hud.planning :is(.layerPanel,.planPopover,.planTools,.studioRail,.studioLibrary,.studioFly,.layerToast,.linkPanel,.drawingTool,.exactClip,.timingEditor,.selectionMenu) :is(button,input,select){letter-spacing:normal;border-radius:0}
#hud.planning :is(.layerPanel,.planPopover) :is(b,strong){font-family:inherit;color:inherit;letter-spacing:normal;font-weight:600}
#hud.planning .layerPanel:not(.raised){z-index:54}
#hud.planning .layerPanel{position:absolute;top:var(--studio-top);right:var(--studio-gap);
 width:var(--stack-width);max-width:calc(100vw - 20px);max-height:calc(var(--dock-edge,100vh - 12px) - var(--studio-top) - 6px);
 display:flex;flex-direction:column;overflow:hidden;font-size:13px;animation:lift .16s ease-out}
#hud.planning.detached .layerPanel{max-height:calc(100vh - var(--studio-top) - var(--studio-gap))}
#hud.planning .layerPanel .head{padding:9px 10px 9px;border-bottom:1px solid var(--edge);gap:5px;height:auto;flex:none}
#hud.planning .layerPanel .head b{font-size:15px;font-weight:600;letter-spacing:-.3px}
#hud.planning .layerPanel .head button{flex:none;color:var(--low)}
#hud.planning .layerPanel .head .moveGrip{width:12px}
#hud.planning .layerPanel .head button svg{color:inherit}
#hud.planning .layerTotal{color:var(--low);font-size:12px;padding:2px 6px;background:none;}
#hud.planning .layerPanel .head .newLayer,#hud.planning .planPopover .primary{background:var(--a);color:#082522;gap:4px;width:auto;font-weight:650;padding:0 10px}
#hud.planning .layerPanel .head .newLayer:hover,#hud.planning .planPopover .primary:hover{background:#aaf6eb}
#hud.planning .layerPanel .head .newLayer svg{stroke-width:2.2}
#hud.planning .layerPanel .openLayers,#hud.planning .layerPanel.collapsed>:not(.openLayers){display:none}
#hud.planning .layerPanel.collapsed{width:auto;}
#hud.planning .layerPanel.collapsed .openLayers{display:flex;padding:5px 11px;height:37px;gap:7px}
#hud.planning .layerPanel .openLayers b{color:var(--a)}
#hud.planning .layerList{padding:3px 0 4px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#b4d7dc45 transparent;min-height:61px}
#hud.planning .layerEntry{position:relative}
#hud.planning .layerEntry+.layerEntry{margin-top:0;border-top:1px solid #d5faff0c}
#hud.planning .layerLine{border:0;display:flex;align-items:center;gap:1px;min-height:56px;padding:5px 10px 5px 14px;transition:background .12s,border .14s}
#hud.planning .layerLine:is(:hover,.inkHover),#hud.planning .layerEntry.inkHover .layerLine{background:var(--soft)}
#hud.planning .layerLine.editing{background:#80edd719;box-shadow:inset 2px 0 var(--a)}
#hud.planning .layerIndex{flex:none;color:#b9c9d7;background:#dcecff15;width:26px;height:26px;display:grid;place-items:center;font-size:12px;font-weight:650;min-height:0;padding:0}
#hud.planning .layerLine>.layerIndex{cursor:grab;position:relative;touch-action:none;margin-right:8px}
#hud.planning .layerLine>.layerIndex svg{display:none;position:absolute;color:var(--low)}
#hud.planning .layerLine>.layerIndex:hover{color:transparent}
#hud.planning .layerLine>.layerIndex:hover svg{display:block}
#hud.planning .layerLine.editing>.layerIndex:hover svg{color:#082522}
#hud.planning :is(.layerLine.editing,.layerRow.active,.layerContext) .layerIndex{background:var(--a);color:#0a302d}
#hud.planning .layerLine.editing>.layerIndex:hover{color:transparent}
#hud.planning .layerBody{min-width:0;flex:1}
#hud.planning .layerLine button{padding:0;min-height:22px;gap:4px;min-width:0}
#hud.planning .layerLine .layerPick{width:100%;display:flex;justify-content:start;text-align:left;font-size:13px;letter-spacing:-.1px;color:#f2f6fa;font-weight:600}
#hud.planning .layerLine .layerPick:hover{color:var(--a);background:none}
#hud.planning .layerLine.editing .layerPick{color:#a7f8e9}
#hud.planning :is(.layerPick,.layerWhen,.itemPick,.layerContext,.moveChoice)>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud.planning .layerDetails{display:flex;align-items:center;gap:6px;min-width:0}
#hud.planning .layerDetails button{font-weight:450;font-size:11.5px;color:var(--low);}
#hud.planning .layerDetails button svg{width:12px;height:12px;transition:transform .13s}
#hud.planning .layerDetails .layerItems{gap:0;flex:none}
#hud.planning .layerDetails .layerItems:disabled{opacity:1;color:#9eb0c0}
#hud.planning .layerDetails .layerItems[aria-expanded=true] svg{transform:rotate(90deg)}
#hud.planning .layerDetails .layerWhen{padding:0 3px}
#hud.planning .layerLine:is([data-state=now],[data-state=preview]) .layerWhen{color:#94edc9}
#hud.planning .layerLine:is([data-state=hidden],[data-state=missing]) .layerWhen{color:#ffcb8f}
#hud.planning .layerLine:is([data-state=hidden],[data-state=excluded]) .layerPick{color:#96a7b6}
#hud.planning .layerLine :is(.layerEye,.layerMore,.layerLock){width:29px;height:32px;flex:none;color:#b0c1ce}
#hud.planning .layerLine .layerEye[aria-pressed=true]{color:#e2eef5}
#hud.planning .layerLine .layerEye[aria-pressed=false],#hud.planning .layerLine .layerLock{color:#ffcb8f}
#hud.planning .layerLine :is(.layerMore,.layerItems,.layerWhen,.layerEye):not(:disabled):hover{color:white;background:#e4ffff16}
#hud.planning .layerEntry.reordering{opacity:.55}
#hud.planning .layerEntry:is(.dropBefore,.dropAfter):before{content:"";position:absolute;inset:-2px 8px auto;height:2px;background:var(--a);}
#hud.planning .layerEntry.dropAfter:before{top:auto;bottom:-2px}
#hud.planning .layerChildren{margin:4px 5px 6px 23px;border-left:1px solid var(--edge);padding-left:12px}
#hud.planning .layerChild{display:flex}
#hud.planning .itemPick{flex:1;min-width:0;justify-content:flex-start;gap:8px;padding:0 8px;font-weight:450;color:#dfe9f3}
#hud.planning .itemPick[aria-pressed=true]{background:#9dfbe315;color:var(--a)}
#hud.planning .itemPick svg{color:var(--tone)}
#hud.planning .itemPick :is(img,i){width:17px;height:17px;flex:none}
#hud.planning .itemPick small{margin-left:auto;color:var(--low)}
#hud.planning .itemNotes{width:29px;padding:0}
#hud.planning .onlyLayer{display:flex;align-items:center;gap:6px;background:#87e8da19;color:var(--a);font-size:12px;padding:3px 9px;margin:0 9px 5px;}
#hud.planning .onlyLayer button{margin-left:auto}
#hud.planning .layerStart{margin:4px 10px 8px;padding:10px;background:var(--soft)}
#hud.planning .layerStart p{margin:0 0 9px;color:var(--low);font-size:12px;overflow-wrap:anywhere}
#hud.planning .layerStart p b{color:#edf4fc}
#hud.planning .startTools{display:flex;align-items:center;gap:5px}
#hud.planning .startTools button{flex:auto;gap:5px;padding:0 5px;font-weight:550;background:#fff1}
#hud.planning .startTools button:hover{background:#87e8da26;color:var(--a)}
#hud.planning .layerFoot{border-top:1px solid var(--edge);display:flex;align-items:center;gap:3px;padding:4px 8px;flex:none}
#hud.planning .layerFoot button{color:var(--low);padding:0;width:28px;flex:none}
#hud.planning .layerFoot button.findObjects{width:auto;padding-inline:5px}
#hud.planning .layerFoot small{font-size:11.5px;line-height:1.2;color:#96d6c6;margin-left:6px;overflow-wrap:anywhere}
#hud.planning .layerToast,#hud.planning .planPopover{position:absolute;z-index:205;font-size:13px}
#hud.planning .layerToast{display:flex;align-items:center;gap:8px;top:116px;left:50%;transform:translateX(-50%);padding:7px 12px;max-width:88vw;overflow-wrap:anywhere}
#hud.planning .layerToast :is(button,svg){color:var(--a)}
#hud.planning .planPopover{width:min(310px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;padding:10px;overscroll-behavior:contain;scrollbar-width:thin;background:#0d141bf5}
#hud.planning .planPopover .popTitle{display:flex;align-items:center;justify-content:space-between;font-size:14px;min-height:30px;gap:5px;margin:0 0 6px 6px;overflow-wrap:anywhere}
#hud.planning .popTitle .dismiss{font-size:19px;color:var(--low);width:29px;flex:none}
#hud.planning .planPopover p{margin:8px 6px 12px;color:var(--low);font-size:12.5px;line-height:1.42;overflow-wrap:anywhere}
#hud.planning .layerGuide p{display:flex;gap:10px;margin-bottom:16px}
#hud.planning .layerGuide svg{color:var(--a);margin-top:2px}
#hud.planning .planPopover[data-kind=actions]{width:min(256px,calc(100vw - 16px))}
#hud.planning .layerCommands button,#hud.planning .moveChoices button,#hud.planning .newDestination{justify-content:flex-start;gap:11px;width:100%;min-height:34px;font-size:13px;font-weight:500}
#hud.planning .layerCommands svg{color:var(--low)}
#hud.planning .layerCommands hr{height:1px;border:0;background:var(--edge);margin:5px}
#hud.planning .planPopover :is(.danger,.destructive,.destructive svg){color:#ffa29d}
#hud.planning .planPopover .danger{background:#e64d4e;color:white}
#hud.planning .planPopover .danger:hover{background:#fc6365}
#hud.planning .layerButtons{display:flex;justify-content:end;gap:8px;margin:14px 0 0}
#hud.planning .layerButtons button{min-height:33px;padding:0 12px}
#hud.planning .layerForm input[type=text]{box-sizing:border-box;width:100%;font:inherit;font-size:14px;color:#fff;user-select:text;background:#0a10197a;border:1px solid var(--edge);padding:9px 11px}
#hud.planning .layerForm label{display:flex;align-items:center;font-size:12px;gap:5px;padding:6px 0;accent-color:var(--a)}
#hud.planning .moveChoices{max-height:45vh;overflow:auto;scrollbar-width:thin}
#hud.planning .moveChoices .moveChoice{padding:7px;text-align:left}
#hud.planning .moveChoices .moveChoice span:nth-child(2){flex:1}
#hud.planning .moveChoices .moveChoice :is(b,small){display:block;overflow:hidden;text-overflow:ellipsis}
#hud.planning .moveChoices .moveChoice small{font-weight:400;color:var(--low)}
#hud.planning .newDestination{color:var(--a);margin-top:6px;border-top:1px solid var(--edge)}

#hud.planning .studioRail{display:flex;flex-direction:column;left:var(--studio-gap);top:var(--studio-top);width:var(--tools-width);padding:0 6px 6px;max-height:calc(100vh - var(--studio-top) - var(--studio-gap));gap:2px;scrollbar-width:none}
#hud.planning .studioRail .moveGrip{height:16px}
#hud.planning .studioRail hr{width:calc(100% - 12px);height:1px;margin-block:4px;background:var(--edge)}
#hud.planning .studioRail .selectionTools{display:flex;width:100%;gap:2px;align-items:center}
#hud.planning .studioRail .railTool{position:relative;width:100%;flex:none;padding:0 8px;display:flex;justify-content:start;gap:9px;height:clamp(30px,calc((100vh - 398px)/12),39px);min-height:0;font-size:12px;font-weight:550;color:#dce7f0}
#hud.planning .selectionTools .railTool{width:auto;flex:1}
#hud.planning .selectionTools .selectBox{width:28px;padding:0;color:var(--low)}
#hud.planning .studioRail button[aria-pressed=true]{background:#76dbcf30;box-shadow:inset 3px 0 var(--a);color:var(--a)}
#hud.planning .studioRail button:not([aria-pressed=true]):hover{background:#d9ecff19;color:#fff}
#hud.planning .studioRail .railTool.hasVariants:after{width:5px;height:5px;border:solid currentColor;border-width:1.6px 1.6px 0 0;transform:rotate(45deg);right:9px;bottom:auto}
#hud.planning .studioRail .selectionTools .railTool svg{fill:currentColor;stroke-width:1.3}
#hud.planning .studioRail>button:first-of-type svg{fill:none;stroke-width:1.75}
#hud.planning .studioRail .studioColors{width:100%;height:34px;margin-top:3px;display:flex;align-items:center;justify-content:space-around;gap:6px;border-top:1px solid var(--edge);padding-top:5px}
#hud.planning .studioRail .studioColors input[type=color]{position:static;width:22px;height:22px;border:1px solid #ffffff44;overflow:hidden}
#hud.planning .studioColors button{position:static;width:30px;font-size:18px;height:28px}
#hud.planning .studioFly{padding:6px}
#hud.planning .studioFly button{min-height:35px}
#hud.planning .studioFly kbd{font:inherit;color:var(--low);font-weight:400;margin-left:auto}
#hud.planning .studioLibrary:not(.undocked){left:var(--studio-left);right:auto;top:calc(var(--studio-top) + 60px);height:clamp(210px,calc(var(--dock-edge,100vh) - 140px),510px);width:284px}
#hud.planning .studioFoot{flex-wrap:wrap}
#hud.planning .studioDestination{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud.planning .planTools{height:auto;min-height:46px;padding:5px 8px;gap:3px;flex-wrap:nowrap;max-width:calc(100vw - var(--studio-left) - 12px);scrollbar-width:thin}
#hud.planning .planTools:not(.undocked){top:var(--studio-top);left:var(--studio-left);transform:none;max-width:calc(100vw - var(--studio-left) - var(--stack-width) - 2 * var(--studio-gap))}
#hud.planning .planTools .layerContext{align-items:center}
#hud.planning .planTools .editLayer{padding:0 8px 0 5px;gap:6px}
#hud.planning .planTools .layerContext .layerIndex{width:21px;height:21px;font-size:11.5px}
#hud.planning .planTools .editingLabel{color:var(--low);font-weight:450}
#hud.planning .planTools .layerContext .when:before{display:none}
#hud.planning .planTools .when svg{height:14px;width:14px}
#hud.planning .planTools .movePicked{color:var(--a);background:#87e8da14;padding:0 9px}
#hud.planning .planTools .instruction:not([hidden]){display:block;min-width:0;max-width:21vw;font-size:12px;flex-shrink:8}
#hud.planning .planTools>button{flex:none}
#hud.planning .planTools .pickMenu.studioSymbol{background:var(--soft)}
#hud.planning .planTools .studioAction{white-space:nowrap}
#hud.planning .planTools .studioSymbol.files{color:#d7e5ef}
#hud.planning .planTools>input:not(.studioFacing){min-width:90px;flex-shrink:1}
#hud.planning .transport .layers .layerHead .railTitle{padding:0 7px;gap:6px}
#hud.planning .layers .layerTitle .trackName{color:#edf4fa;padding:0 3px;text-align:left;justify-content:start;font-size:12px;min-height:21px;display:block;width:100%;overflow:hidden;text-overflow:ellipsis}
#hud.planning .layerRow.active .layerTitle .trackName{color:#aff7ea}
#hud.planning .layers .railTitle .layerIndex{width:23px;height:23px;font-size:12px}
#hud.planning .layerRow .linkButton svg{width:16px;height:16px}
#hud.planning .layers .layerRow.emptyLayer .clips .ruleSpan:not(.preview){background:none;border:1px dashed #91a1b853;box-shadow:none;color:#a6b8c5;}
#hud.planning .layers .layerRow.emptyLayer.active .clips .ruleSpan:not(.preview){border-color:#86d3cb75}
#hud.planning.clean>*:not(.reveal){display:none}
@media(max-width:1280px),(max-height:740px){
 #hud.planning{--studio-gap:10px;--studio-top:52px;--tools-width:120px;--stack-width:312px}
 #hud.planning .studioRail .railTool{gap:7px;padding:0 6px}
 #hud.planning .planTools .studioAction{display:none}
 #hud.planning .planTools .layerContext .activeName{max-width:94px}
 #hud.planning .planTools .layerContext .when{max-width:95px}
}
@media(max-width:1250px){
 #hud.planning .planTools .instruction:not([hidden]){display:none}
 #hud.planning .planTools.placingAsset .instruction:not([hidden]){display:block}
 #hud.planning .planTools .pickMenu.studioSymbol{font-size:0;min-width:26px;padding-inline:5px;gap:0}
 #hud.planning .planTools.hasSelection .layerContext .when{display:none}
}
@media(max-width:1150px){
 #hud.planning .planTools .editingLabel{display:none}
 #hud.planning .planTools.hasSelection:not(.undocked){flex-wrap:wrap;justify-content:start}
}
@media(max-width:970px),(max-height:660px){
 #hud.planning{--tools-width:48px;--studio-gap:9px;--stack-width:296px}
 #hud.planning .studioRail{padding-inline:4px}
 #hud.planning .studioRail .railTool{padding:0;justify-content:center;height:32px}
 #hud.planning .studioRail .railTool span{display:none}
 #hud.planning .studioRail .railTool.hasVariants:after{right:2px;width:3px;height:3px}
 #hud.planning .studioRail .selectionTools{flex-direction:column}
 #hud.planning .studioRail .selectionTools .railTool{width:100%;flex:none}
 #hud.planning .studioRail .studioColors{height:auto;flex-direction:column;gap:4px}
 #hud.planning .planTools:not(.undocked){flex-wrap:wrap}
 #hud.planning .planTools .instruction:not([hidden]){display:none}
}
@media(max-width:760px),(max-height:540px){
 #hud.planning .layerPanel{top:calc(var(--studio-top) + var(--control-height,46px) + 8px);max-height:calc(100vh - var(--studio-top) - 96px);max-width:calc(100vw - 18px);width:min(360px,100vw - var(--studio-left) - 9px)}
 #hud.planning.detached .layerPanel{max-height:calc(100vh - var(--studio-top) - 70px)}
 #hud.planning .planTools:not(.undocked){max-width:calc(100vw - var(--studio-left) - var(--studio-gap))}
 #hud.planning:not(:has(.drawingTool.undocked)) .layerPanel.collapsed:not(.undocked){top:min(calc(var(--studio-top) + var(--control-height,46px) + var(--drawing-height,0px) + 8px),calc(var(--dock-edge,100vh) - 42px))}
 #hud.planning .planTools .moveGrip{display:none}
 #hud.planning .planTools .layerContext .when{max-width:86px}
 #hud.planning .planTools .layerContext .activeName{max-width:25vw}
 #hud.planning .studioLibrary:not(.undocked){max-width:calc(100vw - var(--studio-left) - 10px);min-width:0}
}
@media(prefers-reduced-motion:reduce){#hud.planning :is(.layerPanel,.layerLine,.planTools,.studioRail,.studioLibrary,.studioFly,.layerToast,.planPopover){animation:none;transition:none}}
#hud.planning .layerSchedule{padding:9px 13px 10px;border-top:1px solid var(--edge);background:#0002;flex:none}
#hud.planning .scheduleHeading{display:flex;align-items:center;gap:5px;font-size:12px;color:var(--low);min-height:23px;margin-bottom:6px}
#hud.planning .scheduleHeading svg{width:14px;height:14px}
#hud.planning .scheduleHeading b{color:#f3f6fa;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#hud.planning .scheduleHeading button{color:var(--low);padding:0 3px;min-height:23px;font-size:11.5px;font-weight:450}
#hud.planning .scheduleModes{display:flex;gap:2px}
#hud.planning .scheduleModes button{background:#dcecff0b;font-size:12px;font-weight:550;min-height:31px;flex:auto;padding:0 6px;gap:5px;color:#d4dfe8}
#hud.planning .scheduleModes button svg{width:14px;height:14px}
#hud.planning .scheduleModes button:hover{background:#ffffff1a;color:white}
#hud.planning .scheduleModes button[aria-pressed=true]{color:var(--a);box-shadow:inset 0 -2px var(--a);background:#82e8da1c}
#hud.planning .layerSchedule.preview .scheduleModes button[aria-pressed=true]{color:#a7d6ff;box-shadow:inset 0 -2px currentColor;background:#82b5e81c}
#hud.planning .scheduleSummary .eventName{margin-top:7px;min-height:22px;display:flex;justify-content:space-between;align-items:center;padding:0;width:100%;font-size:12.5px;text-align:left}
#hud.planning .scheduleSummary .eventName span{white-space:normal;overflow-wrap:anywhere}
#hud.planning .scheduleSummary .eventName small{color:var(--a);font-size:12px}
#hud.planning .scheduleHint{font-size:12px;color:var(--low);margin:7px 0 0;line-height:1.4}
#hud.planning .scheduleSummary button:not([hidden])+.scheduleHint{margin-top:2px}
#hud.planning .scheduleJumps{display:flex;align-items:center;gap:2px;margin:6px 0 -2px}
#hud.planning .scheduleJumps>span{font-size:11px;color:var(--low);white-space:nowrap}
#hud.planning .scheduleJumps button{padding:0 5px;flex:none;font-size:17px;min-height:27px}
#hud.planning .scheduleJumps :is(.momentTimes,.momentTrigger){color:#e6f4fb;font-size:12px;font-weight:550;letter-spacing:-.1px;background:#dcecff0d}
#hud.planning .scheduleJumps .momentTimes{flex:auto}
#hud.planning .scheduleJumps .momentTimes.live{color:var(--a)}
#hud.planning .scheduleJumps .momentTrigger{color:#ffd799}
#hud.planning .scheduleJumps button:hover{background:#eefaff26}
#hud.planning .layerRow .clips .eventPin{position:absolute;top:0;width:16px;min-height:0;height:15px;z-index:2;transform:translateX(-50%);padding:0;background:transparent;overflow:visible;color:#ffd596}
#hud.planning .layerRow .clips .eventPin:after{content:"";position:absolute;width:7px;height:7px;transform:rotate(45deg);background:currentColor;box-shadow:0 0 0 1px #161c23b3}
#hud.planning .layerRow .clips .eventPin:before{content:"";position:absolute;top:6px;left:8px;width:1px;height:34px;background:#ffd69777;pointer-events:none}
#hud.planning .layerRow .clips .eventPin:is(:hover,:focus-visible):after{width:9px;height:9px;background:#fff2c9}
#hud.planning .layerRow .clips .eventPin:is(:hover,:focus-visible):before{background:#ffde9a}
#hud.planning .layerRow:not(.active,.timingPreview,:hover) .eventPin{opacity:.72}
#hud.planning .layerRow .clips .eventPin:focus-visible{outline:2px solid #ffd596}
#hud.planning :is(.layerLine.preview .layerWhen,.layerContext.preview .when,.timingPreview .timing){color:#a7d6ff}
#hud.planning .linkSample{margin-left:auto;color:var(--a);flex:none;font-size:11.5px}
#hud.planning .planTools:not(.hasSelection) .studioAction{display:none}
#hud.planning .planTools .layerContext{min-width:0;flex:0 1 auto}
#hud.planning .planTools .layerContext :is(.editLayer,.when){min-width:0;flex:0 1 auto}
#hud.planning .planTools .layerContext .activeName{min-width:40px}
#hud.planning .planTools .layerContext .when{flex-shrink:2}
#hud.planning .planTools .when span{min-width:0}
#hud.planning .planTools .layerContext .editingLabel{flex:none}
#hud.planning .planTools .instruction:empty{display:none}
#hud.planning .planTools:has(.instruction:empty) .studioAction{display:block}
#hud.planning .planTools .layerContext .when:empty{display:none}
#hud.planning .layerRow .railTitle .timing{overflow:hidden;text-overflow:ellipsis}
#hud.planning .planTools.hasSelection .studioAction{display:none}
#hud.planning .planTools.hasSelection .layerContext .when{max-width:118px}
#hud.planning .planTools.hasSelection .routeMode{display:none}
#hud.planning .planTools.hasSelection .layerContext .activeName{max-width:120px}
#hud.planning .planTools.hasSelection .layerContext .editingLabel{display:none}
#hud.planning .planTools.hasSelection{row-gap:5px}
#hud.planning .drawingTool.smoke:not(.undocked){top:calc(var(--studio-top) + var(--control-height,46px) + 10px);max-width:calc(100vw - var(--studio-left) - 2 * var(--studio-gap) - var(--stack-width));left:var(--studio-left);transform:none}
#hud.planning .studioLibrary:not(.undocked){top:calc(var(--studio-top) + 104px);max-height:calc(100vh - var(--studio-top) - 115px)}
@media(max-height:740px){
 #hud.planning .layerStart{padding:5px;margin:1px 8px 6px}
 #hud.planning .layerStart p{display:none}
 #hud.planning .layerSchedule{padding:6px 10px}
 #hud.planning .layerLine{min-height:49px;padding-block:2px}
 #hud.planning .layerFoot{padding-block:1px}
 #hud.planning .layerPanel .head{padding-block:6px}
}
@media(max-height:665px){
 #hud.planning .layerPanel{overflow:auto;overscroll-behavior:contain}
 #hud.planning .layerList{min-height:103px}
}
@media(max-width:760px),(max-height:540px){
 #hud.planning .drawingTool.smoke:not(.undocked){max-width:calc(100vw - var(--studio-left) - 10px);top:calc(var(--studio-top) + var(--control-height,46px) + 8px)}
 #hud.planning.detached .layerPanel{max-height:calc(100vh - var(--studio-top) - 94px)}
 #hud.planning .layerPanel{overflow:auto}
 #hud.planning .layerList{min-height:105px}
 #hud.planning .planTools .pickMenu.studioSymbol{font-size:0;padding:0;gap:0;min-width:28px}
 #hud.planning .planTools .pickMenu.studioSymbol svg{width:16px}
}
#hud.planning .planViews{display:flex;align-items:stretch;flex:none;border-bottom:1px solid var(--edge)}
#hud.planning .planViews button{flex:1 0 auto;padding:0 6px;min-height:36px;font-weight:550;color:var(--low);gap:5px}
#hud.planning .planViews button[aria-pressed=true]{color:var(--a);box-shadow:inset 0 -2px var(--a);background:#87ebda0d}
#hud.planning .planViews .layerTotal{color:inherit;padding:0;font:500 11px "Segoe UI";opacity:.9}
#hud.planning .eventView{display:flex;flex-direction:column;min-height:0;gap:0;overflow:auto;overscroll-behavior:contain}
#hud.planning .eventSearch{position:relative;display:flex;margin:10px 12px 5px}
#hud.planning :is(.eventSearch input,.filterLayers){height:32px;min-width:0;width:100%;padding:0 10px;background:#a5c6e20f;border:1px solid var(--edge);font-size:13px;font-weight:400}
#hud.planning .eventSearch input{padding-right:29px}
#hud.planning .eventSearch input::-webkit-search-cancel-button{display:none}
#hud.planning .eventSearch .clearSearch{position:absolute;right:0;top:0;width:30px;font-size:16px}
#hud.planning .filterLayers{width:calc(100% - 24px);margin:10px 12px 2px;flex:none}
#hud.planning :is(.eventSearch input,.filterLayers)::placeholder{color:#a7b5c3}
#hud.planning .wholeFight{margin:0 6px;padding:0 10px;justify-content:start;min-height:32px;gap:9px;color:#c1ced7;font-size:12px}
#hud.planning .wholeFight[aria-pressed=true]{color:var(--a)}
#hud.planning .wholeFight[aria-pressed=true]::after{content:"✓";margin-left:auto}
#hud.planning :is(.fightEvents,.eventChoices){overflow:auto;scrollbar-width:thin;scrollbar-color:#b4d7dc45 transparent;overscroll-behavior:contain;min-height:86px}
#hud.planning .fightEvents{border-top:1px solid var(--edge);margin-top:5px}
#hud.planning .fightEvent{display:flex;width:100%;align-items:center;text-align:left;gap:10px;justify-content:flex-start;padding:7px 14px;min-height:52px;color:#eef6fa}
#hud.planning .fightEvent:hover{background:#e2f4ff10}
#hud.planning .fightEvent[aria-pressed=true]{box-shadow:inset 2px 0 var(--a);background:#85ebd91c;color:#a8f3e7}
#hud.planning .fightEvent .eventTime{flex:none;min-width:33px;color:#b9c9d6;font-variant-numeric:tabular-nums;font-weight:450;font-size:12px}
#hud.planning .fightEvent:is(.upcoming,[aria-pressed=true]) .eventTime{color:var(--a)}
#hud.planning :is(.fightEvent,.eventHeading,.fightPoint) :is(img,.eventSymbol,.missingArt){width:27px;height:27px;box-shadow:0 0 0 1px #e8f4ff21;flex:none;border-radius:0}
#hud.planning :is(.fightEvent,.eventHeading,.fightPoint) :is(.eventSymbol,.missingArt){display:grid;place-items:center;background:#2c3846;color:#ffcf80;font-size:12px;font-style:normal}
#hud.planning .eventText{display:flex;flex-direction:column;min-width:0;gap:2px;flex:1}
#hud.planning :is(.eventText,.eventHeading) b{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:17px}
#hud.planning .eventText small{font-size:11.5px;color:var(--low);font-weight:400;line-height:15px}
#hud.planning .eventPlanned{color:var(--a);font-size:14px}
#hud.planning .eventAdd{color:#aec1cf;font-size:17px;font-weight:350}
#hud.planning :is(.eventEmpty,.eventHelp,.noLayers p){line-height:1.45;color:#c1d0dd;font-size:12px;padding:12px 14px;margin:0}
#hud.planning .eventHelp{border-top:1px solid var(--edge)}
#hud.planning .eventIntent{border-top:1px solid #82ebd977;flex:none;padding:10px 12px;background:#0002}
#hud.planning .eventHeading{display:flex;align-items:center;gap:6px;margin-bottom:8px}
#hud.planning .eventHeading img{width:20px;height:20px}
#hud.planning .eventHeading button{padding:0 5px;color:var(--low);font-size:17px;min-height:25px;flex:none}
#hud.planning .eventHeading .goEvent{font-size:12px;color:#ffd48d}
#hud.planning .eventIntent .scheduleModes button{width:50%}
#hud.planning .eventIntent .startTools{margin:7px 0 0}
#hud.planning .eventSpan{display:flex;flex-wrap:wrap;align-items:center;column-gap:7px;color:var(--low);font-size:11.5px;line-height:17px;margin:7px 0 3px}
#hud.planning .eventSpan button{padding:0 2px;min-height:22px;font-size:12px;color:var(--a);font-variant-numeric:tabular-nums}
#hud.planning .eventSaved{display:flex;gap:4px}
#hud.planning .eventSaved button{padding:1px 5px;font-size:12px;gap:7px;min-width:0}
#hud.planning .eventSaved button:first-child{flex:1;justify-content:flex-start}
#hud.planning .eventSaved button:last-child{flex:none;color:var(--a)}
#hud.planning .eventSaved button[aria-pressed=true]{background:#82e8da14}
#hud.planning .eventSaved button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud.planning .eventSaved .layerIndex{width:21px;height:21px;color:var(--a)}
#hud.planning .layerPanel:not([data-view=now]) .soloLayer{display:none}
#hud.planning .soloLayer[aria-pressed=true]{color:var(--a)}
#hud.planning .overlapNav{border-bottom:1px solid var(--edge);display:flex;gap:3px;align-items:center;padding:5px 10px 5px 15px;flex:none;font-size:12px;color:var(--low)}
#hud.planning .overlapNav b{font:600 14px "Segoe UI";font-variant-numeric:tabular-nums;color:var(--a)}
#hud.planning .overlapNav button{padding:0;width:25px}
#hud.planning .noLayers{display:flex;padding:5px 10px 5px 0;align-items:center;justify-content:space-between}
#hud.planning .noLayers button{flex:none;color:var(--a);font-size:12px}
#hud:not(.planning) .planEventRow,#hud.planning :is(.transport.compact,.transport[hidden]) .planEventRow{display:none}
#hud.planning .transport .planEventRow{display:flex;height:31px;border-top:1px solid var(--line);background:#a5c6e207}
#hud.planning .transport:not(.compact):has(.planEventRow:not([hidden])) .scrub{--depth:calc(var(--rows,0px) + var(--layer-height,0px) + 31px)}
#hud.planning .planEventRow .railTitle{padding:0 4px;justify-content:space-between}
#hud.planning .planEventRow .railTitle button{padding:0 5px;color:#d4dfe8;font-size:12px;font-weight:550;min-height:25px;gap:6px}
#hud.planning .planEventRow .railTitle button svg{width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:1.75}
#hud.planning .planEventRow .railTitle .allEvents{font-size:11px;color:var(--low)}
#hud.planning .fightEventTrack{position:relative;flex:1;overflow:hidden;isolation:isolate}
#hud.planning .fightPoint{position:absolute;padding:0;min-height:24px;width:24px;top:3px;transform:translateX(-50%);background:transparent}
#hud.planning .fightPoint :is(img,.eventSymbol,.missingArt){height:20px;width:20px;pointer-events:none}
#hud.planning .fightPoint.planned{box-shadow:inset 0 -2px var(--a)}
#hud.planning .fightPoint:is(:hover,:focus-visible,[aria-pressed=true]){background:var(--a);box-shadow:0 0 0 1px var(--a)}
#hud.planning .fightPoint b{position:absolute;bottom:-1px;right:-1px;padding:0 2px;min-width:11px;text-align:center;background:#111b26;color:#e2e8ef;font:650 10px "Segoe UI"}
#hud.planning .intentSpan{position:absolute;inset-block:0;border-inline:1px solid var(--a);background:#82e8da40;pointer-events:none}
#hud.planning .eventChoices{max-height:min(350px,60vh);margin:0 -4px}
@media(max-height:790px){
 #hud.planning .fightEvent{min-height:44px;padding-block:5px}
 #hud.planning .eventIntent{padding-block:7px}
 #hud.planning .planViews button{min-height:31px}
 #hud.planning .eventSearch{margin-block:6px 3px}
 #hud.planning .eventHeading{margin-bottom:5px}
}
#hud.planning .eventSearch{align-items:center;gap:7px;flex:none}
#hud.planning .eventField{flex:1;min-width:0;position:relative}
#hud.planning :is(.eventSearch input,.filterLayers){color:#f1f7fa;caret-color:var(--a)}
#hud.planning .eventSearch .eventOrder{color:#c9d5de;gap:5px;font-weight:500;font-size:12px;padding:0 6px;min-height:32px}
#hud.planning .eventSearch .eventOrder[aria-pressed=true]{color:var(--a);background:#82e8da14}
#hud.planning .eventSearch .eventOrder svg{width:14px;height:14px}
#hud.planning .mechanic{position:relative}
#hud.planning .mechanic:has(button[aria-pressed=true]){background:#83dfcf0d;box-shadow:inset 2px 0 var(--a)}
#hud.planning .mechanicHead{display:flex;align-items:center;gap:5px;padding:0 12px;min-height:51px}
#hud.planning .mechanicName{display:flex;align-items:center;text-align:left;justify-content:flex-start;gap:10px;padding:6px 2px;min-width:0;flex:1}
#hud.planning .mechanicName:is(:hover,:focus-visible){color:var(--a);background:none}
#hud.planning .mechanicName :is(img,.missingArt,.eventSymbol){width:27px;height:27px;border-radius:0;box-shadow:0 0 0 1px #e8f4ff21}
#hud.planning .mechanicName :is(.missingArt,.eventSymbol){flex:none;display:grid;place-items:center;background:#2c3846;color:#ffcf80;font-size:13px;font-style:normal}
#hud.planning .mechanicName b{white-space:normal;overflow-wrap:anywhere;line-height:16px}
#hud.planning .castTimes{display:flex;align-items:center;gap:3px}
#hud.planning .castTimes button{background:#dcecff0b;font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;min-height:28px;min-width:41px;padding:0 5px;color:#d4e4ee;position:relative}
#hud.planning .castTimes .expandCasts{min-width:30px;background:none;color:var(--low);font-size:11.5px}
#hud.planning .castTimes button:hover{background:#c9e6ff20;color:white}
#hud.planning .castTimes .castTime.planned{color:#98f1df;box-shadow:inset 0 -2px #8ae8d8a6}
#hud.planning .castTimes .castTime[aria-pressed=true]{color:#082522;background:var(--a);font-weight:650}
#hud.planning .mechanic.expanded .castTimes{flex-wrap:wrap;padding:0 12px 10px 49px}
#hud.planning .eventSection{padding:10px 14px 5px;color:#a8b7c3;border-top:1px solid var(--edge);font-size:12px;font-weight:550}
#hud.planning .eventIntent .owners{max-height:87px;overflow:auto;scrollbar-width:thin}
#hud.planning .eventIntent .separateLayer{margin:5px 0;color:#d4e0ea;font-size:12px}
#hud.planning .eventSpan.sharedScope span{color:#f8d8a7}
#hud.planning .layerPanel[data-view=events] .head .newLayer{background:#b6d2e80d;color:#cedde7}
#hud.planning .layerPanel[data-view=events] .head .newLayer:hover{background:#b6d2e824;color:#fff}
#hud.planning .layers.draftFirst .layerRow:first-child:not(.draftLayer),#hud.planning .layerRow.outsideNow,#hud.planning.planNow .layers .recordedTargets{display:none}
#hud.planning .layers .layerRow.draftLayer .railTitle{color:var(--a);background:#85ebd915}
#hud.planning .draftLayer .layerIndex{color:var(--a);border:1px dashed #85ebd999}
#hud.planning .draftLayer .ruleSpan.preview{background:#85ebd926;border:1px dashed var(--a);border-radius:0;color:#a3f6e8}
#hud.planning .draftLayer .timing{color:var(--low)}
#hud.planning .nowDetail{display:none}
#hud.planning .layerPanel[data-view=now] .nowDetail{display:flex;flex-wrap:wrap;column-gap:6px;color:#c1d3df;font-size:12px;line-height:17px}
#hud.planning .nowPeriod{font-variant-numeric:tabular-nums;color:#91e7d8}
#hud.planning .layerPanel[data-view=now] .layerLine{padding-block:7px}
#hud.planning .layerPanel[data-view=now] .layerLine .layerPick span{white-space:normal;overflow-wrap:anywhere}
#hud.planning .layerPanel[data-view=now] .layerLine .layerWhen{color:var(--low);font-size:0}
#hud.planning .layerPanel[data-view=now] .layerLine .layerWhen span{display:none}
#hud.planning .layerPanel[data-view=now] .layerLine .layerWhen:after{content:"Timing";font-size:11.5px}
#hud.planning .layerPanel[data-view=now] .layerLine[data-state=hidden] .layerWhen:after{content:"Hidden · Show";color:#fad1aa}
#hud.planning .layerPanel[data-view=now] .layerLine[data-state=excluded] .layerWhen:after{content:"Excluded";color:#fad1aa}
#hud.planning .layerPanel[data-view=now] .layerLine .soloLayer{font-size:12px;min-width:36px;color:#c9d7e3;min-height:28px;background:#dcecff0b}
#hud.planning .layerPanel[data-view=now] .layerLine .soloLayer:is(:hover,[aria-pressed=true]){color:var(--a);background:#82e8da1c}
#hud.planning .layerPanel[data-view=now] .layerLine>.layerIndex{cursor:default}
#hud.planning .layerPanel[data-view=now] .layerLine>.layerIndex svg{display:none}
#hud.planning .layerPanel[data-view=now] .layerLine>.layerIndex:hover{color:#b9c9d7}
#hud.planning .layerPanel[data-view=now] .layerLine.editing>.layerIndex:hover{color:#082522}
#hud.planning.planNow:not(.presenting) .flag .planBadge{display:none}
#hud.planning.planNow:not(.presenting) .flag:not(.condensed,.slotDot)::before{
 content:attr(data-layer);white-space:nowrap;overflow-wrap:normal;word-break:normal;position:absolute;top:-7px;right:-7px;min-width:17px;box-sizing:border-box;padding:0 3px;height:17px;
 display:grid;place-items:center;font:700 11.5px "Segoe UI";line-height:1;background:#c4d5e0;color:#0a1f2c;box-shadow:0 0 0 1.5px #06141c;pointer-events:none;z-index:2
}
#hud.planning.planNow:not(.presenting) .flag.noCaption:not(:focus-visible){
 opacity:1;overflow:visible;padding:0;width:23px;max-width:23px;height:18px;min-height:0;
 font-size:0;background:transparent;color:transparent;box-shadow:none;outline:0
}
#hud.planning.planNow:not(.presenting) .flag:is(.ownerActive,.pickedMark)::before{background:var(--a)}
#hud.planning.planNow:not(.presenting,.studioPan,.drawing,.boxMode,.forming,.studioErase,.actualOnly,:has(.planTools.placingAsset)) .flag:not(.fixedMark,.sharedAnchor,.slotDot,.condensed)::before{pointer-events:auto}
@media(max-height:790px){
 #hud.planning .mechanicHead{min-height:45px}
 #hud.planning .mechanicName{padding-block:4px}
 #hud.planning .eventIntent .eventSpan{margin-block:4px 3px}
 #hud.planning .eventIntent .startTools{margin-top:5px}
}
#hud.planning.planNow:not(.presenting) .flag.noCaption:not(:focus-visible)::before{
 top:50%;right:50%;transform:translate(50%,-50%);white-space:nowrap;overflow-wrap:normal;min-width:max-content;padding:0 6px
}
#hud.planning .eventView.hasIntent .fightEvents{min-height:48px}
#hud.planning .eventView .eventHeading button:last-child{min-width:28px}
#hud.planning .layerPanel[data-view=now] .layerEntry .layerLine{padding:5px 8px 5px 12px}
#hud.planning .layerPanel[data-view=now] .layerEntry .layerLine .layerPick{min-height:20px}
#hud.planning .layerPanel[data-view=now] .layerEntry .layerLine .layerDetails button{min-height:20px}
@media(max-height:705px),(max-width:760px) and (max-height:800px){
 #hud.planning .eventView.hasIntent :is(.eventSearch,.wholeFight,.fightEvents){display:none}
 #hud.planning .eventView.hasIntent{min-height:min-content;overflow:visible;flex:none}
 #hud.planning .layerPanel:has(.eventView.hasIntent:not([hidden])) .layerFoot{display:none}
 #hud.planning .eventView .eventHeading button:last-child{font-size:0}
 #hud.planning .eventView .eventHeading button:last-child:before{content:"Back";font-size:12px}
 #hud.planning .layerPanel:not(.collapsed){max-height:calc(100vh - var(--studio-top) - 8px);overflow:auto}
 #hud.planning:not(.detached) .layerPanel:not(.collapsed){max-height:max(295px,calc(var(--dock-edge,100vh) - var(--studio-top) - 6px))}
 #hud.planning .layerPanel .head{padding:5px 8px}
 #hud.planning .layerPanel .head b{font-size:14px}
 #hud.planning .layerPanel .head button{min-height:27px}
 #hud.planning .layerPanel .eventIntent{border-top:0}
 #hud.planning .eventIntent .scheduleModes button{min-height:28px}
 #hud.planning .layerFoot{padding-block:0}
 #hud.planning .eventHelp{padding-block:8px}
 #hud.planning .studioRail .railTool{height:clamp(26px,calc((100vh - 217px) / 13),32px)}
 #hud.planning .studioRail hr{margin-block:2px}
 #hud.planning .studioRail .moveGrip{flex:none}
}
@media(max-width:699px){
 #hud.planning .bar{padding:0 6px;gap:0;justify-content:space-between}
 #hud.planning .bar .modes{position:relative;left:auto;transform:none;flex:none}
 #hud.planning .bar .modes button{min-width:31px;padding-inline:5px}
 #hud.planning .bar :is(.rule,.brand,.moveGrip){display:none}
 #hud.planning .bar .chapter{min-width:30px;flex:1}
 #hud.planning .bar .chapter b{font-size:12px}
 #hud.planning .bar .cameraActions{gap:0}
 #hud.planning .bar :is(.studioActors,.studioMap,.options,.cameraActions button,button){padding-inline:6px;min-width:26px;font-size:11.5px}
 #hud.planning .bar .studioActors{gap:3px}
 #hud.planning .studioRail{max-height:calc(var(--dock-edge,100vh) - var(--studio-top) - 3px);overflow-x:hidden}
 #hud.planning .studioRail .railTool{height:28px}
 #hud.planning .studioRail hr{margin-block:2px}
 #hud.planning .studioRail .studioColors{flex-direction:row;flex-wrap:wrap;gap:2px}
 #hud.planning .studioRail .studioColors input[type=color]{height:18px;width:18px}
 #hud.planning .studioRail .studioColors button{height:21px}
 #hud.planning:not(.detached) .transport{--rail:145px;padding-inline:8px}
 #hud.planning .transport .planEventRow .railTitle{padding:0}
 #hud.planning .transport .planEventRow .railTitle button{padding-inline:2px;font-size:11px;gap:3px}
 #hud.planning .transport .planEventRow .railTitle button svg{display:none}
 #hud.planning .transport .trackActions button{padding-inline:4px;font-size:11px}
 #hud.planning .transport .trackActions{gap:0;padding:0}
 #hud.planning .transport .layers .layerHead .railTitle{gap:3px;padding:0 3px}
 #hud.planning .transport .layers .layerHead .layerIndex{width:20px;height:20px;font-size:11px}
 #hud.planning .transport .layers .layerHead .railTitle .timing{gap:3px}
 #hud.planning .transport .timeRow{height:29px}
 #hud.planning .transport .runClock{font-size:10px}
 #hud.planning .layerPanel{max-height:calc(var(--dock-edge,100vh) - var(--studio-top) - var(--control-height,46px) - 14px)}
 #hud.planning:not(.detached) .layerPanel:not(.collapsed){max-height:max(283px,calc(var(--dock-edge,100vh) - var(--studio-top) - var(--control-height,46px) - 14px))}
 #hud.planning .layerPanel.collapsed .openLayers{height:31px}
 #hud.planning .layerPanel .head .moveGrip{display:none}
 #hud.planning .layerPanel:not(.collapsed) .layerList{min-height:60px}
}
@media(max-width:490px){
 #hud.planning .bar :is(.push,.studioActors:before){display:none}
 #hud.planning .bar .cameraActions button{padding-inline:3px}
 #hud.planning .bar .chapter{font-size:11.5px}
 #hud.planning .bar button{font-size:11px;white-space:nowrap}
 #hud.planning .bar .modes button{min-width:29px}
 #hud.planning .planTools .layerContext .activeName{max-width:23vw}
 #hud.planning .planTools.hasSelection .layerContext .activeName{max-width:28vw}
 #hud.planning .layerPanel:not(.undocked){max-width:calc(100vw - var(--studio-left) - 9px)}
 #hud.planning .planViews button{font-size:12px}
}
#hud.planning :is(.layerLine,.layerRow).inkHover .layerIndex{outline:1px solid #defbff;outline-offset:1px}
#hud.planning:not(.presenting) .flag.inkHover:not(.noCaption,.sharedAnchor,.slotDot){outline:2px solid #defbff;outline-offset:2px}
#hud.planning.planNow:not(.presenting) .flag.inkHover:not(.condensed,.slotDot)::before{background:white;outline:2px solid #defbff;outline-offset:1px}
#hud.planning :is(.fightPoint,.castTime,.fightEvent).inkHover{outline:2px solid #defbff;outline-offset:-1px}
`;
