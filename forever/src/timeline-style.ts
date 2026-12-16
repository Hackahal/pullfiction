export const timelineStyle=`
#hud .transport{padding:0 12px 9px;--rail:192px;--line:#c5e1ef17;--veil:#080e15e0}
#hud .transport .toolbar{height:44px;gap:6px;position:relative}
#hud .transport .timelineZoom{display:flex;align-items:center;gap:2px}
#hud .transport .timelineZoom button{padding:0 8px;min-height:26px;font-size:12px;color:#c5d0dc}
#hud .transport .timelineZoom :is(.zoomIn,.zoomOut){font-size:17px}
#hud .transport .zoomScale{cursor:pointer;width:clamp(65px,8cqw,136px);accent-color:var(--a);height:4px;padding:0}
#hud .transport .timelineZoom button[aria-pressed=true],#hud .transport .range[aria-pressed=true]{color:var(--a);background:#77e7d51a}
#hud .transport .toolbar .range{padding:0 8px;font-size:12px;min-height:26px;font-variant-numeric:tabular-nums}
#hud .transport .runRow{background:#01060952;margin:0;height:29px;box-shadow:0 1px var(--line)}
#hud .transport .runClock{font:11.5px Consolas,monospace;color:#abbbc6;justify-content:center;min-height:26px;padding:0}
#hud .transport .overviewWrap{margin:0;overflow:hidden;background:#5d718011}
#hud .transport .viewport{background:#e2fff915;box-shadow:inset 0 0 0 1px #e6fffbba,0 0 0 5000px #05090d26}
#hud .transport .viewport:before,#hud .transport .viewport:after{content:"";position:absolute;top:3px;bottom:3px;width:3px;background:#d7fffa;border-radius:1px;left:-2px}
#hud .transport .viewport:after{left:auto;right:-2px}
#hud .transport .needle{background:var(--a);box-shadow:0 0 4px #000}
#hud .transport .timeRow{height:34px;background:#b8d2ea05;align-items:stretch}
#hud .transport .trackActions{padding:0 6px 0 2px;gap:4px;justify-content:space-between}
#hud .transport .trackActions button{height:26px;min-height:26px;max-width:none;padding:0 7px;letter-spacing:0;font:600 12px "Segoe UI";color:#c6d1d8;background:none}
#hud .transport .trackActions .reference{overflow:hidden;text-overflow:ellipsis;display:block;text-align:left;white-space:nowrap;min-width:0}
#hud .transport .trackActions .autoScroll{font-size:11px;gap:5px;flex-shrink:0}
#hud .transport .autoScroll:before{content:"";width:6px;height:6px;border-radius:50%;background:#738594}
#hud .transport .trackActions .autoScroll[aria-pressed=true]{color:var(--a)}
#hud .transport .autoScroll[aria-pressed=true]:before{background:currentColor}
#hud .transport .trackActions button:hover,#hud .transport .timelineZoom button:hover{background:#b3d5ee14;color:#fff}
#hud .transport .scrub{height:100%;cursor:crosshair;--depth:calc(var(--rows,0px) + var(--layer-height,0px))}
#hud .transport .scrub canvas{height:26px;margin-top:4px}
#hud .transport .scrub :is(.playhead,.window,.ghostTime){position:absolute;top:0;bottom:calc(-1 * var(--depth));pointer-events:none}
#hud .transport .playhead{z-index:7;box-shadow:0 0 3px #010507}
#hud .transport .scrub .playhead:before{left:-5px;width:11px;height:12px;clip-path:polygon(0 0,100% 0,100% 58%,50% 100%,0 58%);pointer-events:auto;cursor:ew-resize}
#hud .transport .scrub .ghostTime{left:0;width:1px;background:#fff7;z-index:6}
#hud .transport .window{background:#71dfcd16;border-color:#76dfd1a1;z-index:5}
#hud .transport .window i{position:absolute;top:0;left:-6px;width:12px;height:32px;cursor:ew-resize;pointer-events:auto}
#hud .transport .window i:before{content:"";position:absolute;left:5px;top:4px;bottom:5px;width:4px;border-radius:1px;background:#8be4d7}
#hud .transport .window i:hover:before{background:white}
#hud .transport .window i:last-child{left:auto;right:-6px;transform:scaleX(-1)}
#hud .transport .window.before i:first-child,#hud .transport .window.after i:last-child{display:none}
#hud .transport.compact .scrub{--depth:0px}
#hud .transport .hoverclock{z-index:14;bottom:35px;font:12px Consolas,monospace;color:#eefffc}
#hud .transport .backToTime{position:absolute;z-index:8;right:0;top:4px;min-height:25px;padding:0 10px;background:#193435;color:var(--a);font-size:12px;box-shadow:0 2px 6px #0005}
#hud .transport .backToTime.before{left:var(--rail);right:auto}
#hud .transport .selectionActions{position:absolute;bottom:calc(100% + 6px);right:12px;display:flex;align-items:center;gap:2px;padding:4px;background:#0d171fef;box-shadow:0 4px 18px #0005;z-index:10;animation:lift .13s ease-out}
#hud .transport .selectionActions.below{bottom:auto;top:44px}
#hud .transport .selectionActions button{font-size:12px;padding:0 9px;min-height:26px}
#hud .transport .selectionLength{font:12px Consolas,monospace;color:var(--a);padding:0 9px}
#hud .transport .selectionActions button[aria-pressed=true]{background:#69ded72b;color:var(--a)}
#hud .transport .selectionActions svg{width:15px;height:15px}
#hud .transport .lifeTip{z-index:14;max-width:calc(100vw - 20px)}
#hud .transport .tracks>div{margin:0 0 4px}
#hud .transport .tracks .moveTrack{position:absolute;left:0;top:0;bottom:0;padding:0;width:16px;cursor:grab;color:#9badbe;opacity:.5;touch-action:none;font-size:14px}
#hud .transport .tracks .trackFold{left:16px;width:21px}
#hud .transport .tracks>div:has(>.moveTrack) .railTitle{padding-left:22px;cursor:pointer}
#hud .transport .tracks>div:has(>.trackFold) .railTitle{padding-left:40px}
#hud .transport .tracks :is(.dropTrack,.narrowTrack){opacity:0;transition:opacity .13s}
#hud .transport .tracks>div:is(:hover,:focus-within) :is(.dropTrack,.narrowTrack,.moveTrack),#hud .transport .tracks .narrowTrack[aria-expanded=true]{opacity:1}
#hud .transport .tracks>div:has(.narrowTrack):not(:hover,:focus-within) .railTitle{padding-right:7px}
#hud .transport .tracks .trackChild .railTitle{padding-left:41px}
#hud .transport .tracks .trackChild .railTitle:before{left:25px}
#hud .trackContext{position:fixed;z-index:101;display:flex;flex-direction:column;min-width:150px;padding:4px;background:#0b141df7;box-shadow:0 6px 20px #0006;animation:lift .14s ease-out}
#hud .trackContext button{justify-content:flex-start;font-size:12px;min-height:28px;padding:0 10px}
#hud .tracks.wholeTracks:not(:has(.dragRow)){scroll-snap-type:none;overflow-anchor:none}
#hud .trackMenu.addTracks{width:min(310px,95vw);height:min(442px,75vh);overflow:hidden;background:#0b131bf5;padding:6px;gap:4px}
#hud .addTracks .trackHead{height:30px;flex:none}
#hud .addTracks .trackHead b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
#hud .addTracks .pickerBack{font-size:20px}
#hud .addTracks .pickerList{min-height:0;flex:1;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#b1bfcc45 transparent;overscroll-behavior:contain}
#hud .pickerSection{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.8px;color:#91acb9;padding:9px 8px 4px}
#hud .addTracks .trackChoice{width:100%;height:34px;gap:9px;justify-content:flex-start;padding:0 10px 0 8px;font-size:13px;text-align:left}
#hud .addTracks .trackChoice img,#hud .addTracks .missingArt{width:21px;height:21px;flex:none}
#hud .addTracks .trackChoice span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:auto}
#hud .addTracks .trackChoice small{color:#99abb7;font-size:11px;flex:none}
#hud .addTracks .trackChoice strong{font-size:14px;color:#a6bcce;font-weight:400}
#hud .addTracks .trackChoice:disabled{background:#87e8da0e;color:#a2e8de;opacity:1;cursor:default}
#hud .addTracks .trackChoice:disabled strong{color:var(--a)}
#hud .addTracks .browseGroup strong{font-size:21px}
#hud .addTracks .pickerEmpty{padding:18px 8px;color:var(--dim);text-align:center}
#hud .addTracks .pickerHint{font-size:11px;padding:5px 8px;color:var(--dim);box-shadow:inset 0 1px #ffffff12}
#hud .addTracks .trackHead .close{font-size:18px}
#hud .transport .momentLane button.chosen{box-shadow:inset 0 0 0 1px var(--a);background:#87e8da24}
#hud .transport.timePanning,#hud .transport.timePanning *{cursor:grabbing!important}
@container timeline (max-width:1000px){
 #hud .transport .toolbar .clockpair small,#hud .transport .zoomScale{display:none}
 #hud .transport .toolbar{gap:2px}
 #hud .transport .timelineZoom button{padding:0 5px}
}
@container timeline (max-width:825px){
 #hud .transport .central .speed,#hud .transport .toolbar .rule{display:none}
 #hud .transport .toolbar .range[aria-pressed=true]{max-width:65px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;display:block}
}
@container timeline (max-width:650px){
 #hud .transport .toolbar .range,#hud .transport .bookmarkPair{display:none}
 #hud .transport .central{gap:1px}
 #hud .transport .timelineZoom button{padding:0 3px}
}
`;
