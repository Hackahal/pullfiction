import {castStyle} from "./cast-style.ts";
import {subjectStyle} from "./subject-style.ts";
import {raidStyle} from "./raid-style.ts";
import {meterStyle} from "./meter-style.ts";
import {combatLogStyle} from "./combat-log-style.ts";
import {timelineStyle} from "./timeline-style.ts";
import {layerLinkStyle} from "./layer-link-style.ts";
import {layerStyle} from "./layer-style.ts";
import {studioStyle} from "./studio-style.ts";
import {graphStyle} from "./graph-style.ts";
import {characterStyle} from "./character-style.ts";
import {damageNumberStyle} from "./damage-number-style.ts";
import {settingsStyle} from "./settings-style.ts";
export const hudStyle=`
body.replay-ui>header,body.replay-ui>footer,body.replay-ui>#hint{display:none}
body.replay-ui>#stats{top:105px;bottom:auto;right:315px;pointer-events:none;z-index:91}
body.replay-ui>#status{z-index:100}
body.replay-ui>#status:not(.failed){top:48px;transform:translateX(-50%);margin:0;padding:5px 10px;font-size:12px;pointer-events:none}
#hud{--ink:#f2f6fa;--dim:#a6b3be;--a:#87e8da;--veil:#0a0e13aa;--rail:162px;color:var(--ink);font:13px/1.35 "Segoe UI",sans-serif;font-variant-numeric:tabular-nums;user-select:none;position:fixed;inset:0;pointer-events:none}
#hud>*{pointer-events:auto}
#hud button,#hud select{font:600 12px "Segoe UI",sans-serif;padding:0 10px;color:inherit;background:transparent;display:flex;align-items:center;justify-content:center;gap:7px;min-height:30px;white-space:nowrap;border-radius:0;transition:background-color .13s,color .13s,opacity .13s}
#hud button:hover,#hud select:hover{background-color:#ffffff18;color:white}
#hud button:active{background-color:#ffffff26}
#hud button[aria-pressed=true]{color:var(--a);background-color:transparent}
#hud button:disabled{opacity:.42;cursor:default}
#hud svg{width:16px;height:16px;flex-shrink:0;vertical-align:middle}
#hud canvas{position:static;inset:auto}
#hud :focus-visible{outline:2px solid var(--a);outline-offset:-2px}
#hud .smoke{background:var(--veil);backdrop-filter:blur(19px) saturate(.75);border-radius:0}
#hud .bar>button:not(.prev,.next,.options) svg,#hud .modes svg,#hud .group .head>svg,#hud .meter .head>svg{display:none}
#hud .bar>button[aria-pressed=false]{color:#a7aeb7}
#hud .bar{position:absolute;inset:0 0 auto;z-index:50;height:42px;display:flex;background:#090c10c4;backdrop-filter:blur(20px);align-items:center;gap:4px;padding:0 14px}
#hud .sigil svg{height:25px;width:25px;stroke-width:2.4;color:var(--a)}
#hud .brand{display:none}
#hud .rule{height:17px;width:1px;background:#ffffff20;margin:0 8px}
#hud .push{flex:1}
#hud .sub{color:var(--dim);font-weight:400}
#hud .chapter{position:relative;display:flex;align-items:center;gap:8px;max-width:calc(50vw - 270px);padding:0 3px;font-weight:600}
#hud .chapter b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .chapter select,#hud .encounter select,#hud .layers select{opacity:0;position:absolute;inset:0;max-width:none;width:100%;height:100%}
#hud .chapter:hover,#hud .chapter:focus-within{color:var(--a)}
#hud .kind{color:#8ed1a6;font-size:11px;font-weight:600}
#hud .wipe{color:#ff9794}
#hud .modes{position:absolute;display:flex;left:50%;transform:translateX(-50%);height:100%;isolation:isolate}
#hud .modes button{min-width:82px;font-size:13px;color:#b1bfcc}
#hud .modes button[aria-pressed=true]{background:none;color:#ecfeff}
#hud .modes:before{content:"";position:absolute;left:0;bottom:0;height:100%;width:50%;box-shadow:inset 0 -2px var(--a);transition:transform .23s cubic-bezier(.2,.8,.2,1);z-index:-1}
#hud.planning .modes:before{transform:translateX(100%)}
#hud .panel{position:absolute;overflow:hidden;z-index:15}
#hud .panel:focus-within{z-index:16}
#hud .head{height:31px;display:flex;align-items:center;gap:6px;padding:0 3px 0 9px;color:#e1e9ee;font-weight:600;font-size:12px;cursor:move;touch-action:none}
#hud .head svg{height:14px;color:#b2bfc7}
#hud .head button{width:30px;height:30px;padding:0}
#hud .group{left:16px;top:58px;width:244px;resize:both;min-width:170px;max-width:45vw;min-height:88px;max-height:calc(100vh - 276px)}
#hud .roster{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px;padding:0 5px 5px;max-height:calc(100vh - 307px);height:calc(100% - 31px);overflow:auto}
#hud .roster button,#hud .standings button{justify-content:space-between;font:600 13px Bahnschrift,"Segoe UI";position:relative;isolation:isolate;line-height:1.1;min-height:24px;border-radius:0;padding:2px 6px 0;gap:4px;background:#05091070;text-shadow:0 1px 3px #000}
#hud .roster span,#hud .standings span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .roster small,#hud .standings small{color:#f3f6fa;flex-shrink:0;font:500 12px Bahnschrift,"Segoe UI"}
#hud .standings button:before,#hud .boss i:before{content:"";position:absolute;inset:0 auto 0 0;z-index:-1;background:color-mix(in srgb,var(--c) 57%,#040608b3);width:var(--pct,0);box-sizing:border-box;transition:width .14s linear}
#hud .roster button.dead{background:#391d28a3;color:#b7aaab}
#hud .dead small,#hud .critical small{color:#ff978b}
#hud .roster button:hover,#hud .standings button:hover{background:#ffffff35}
#hud .roster button.pick,#hud .standings button.pick{outline:1px solid #fff;outline-offset:-1px}
#hud .meter{bottom:184px;right:16px;resize:both;width:296px;min-width:249px;min-height:98px;max-height:calc(100vh - 270px);height:232px}
#hud.planning .meter{bottom:calc(230px + min(110px,14vh))}
#hud .head select{font:600 12px "Segoe UI";padding:0 2px;color:#eeeef2;min-height:24px}
#hud .head .scope{color:#a7bac8;max-width:36%;font-size:11px}
#hud .standings{display:flex;flex-direction:column;gap:1px;overflow:auto;overflow-anchor:none;scrollbar-width:thin;scrollbar-color:#ffffff30 transparent;height:calc(100% - 56px);padding:0 5px}
#hud .standings button{height:24px;min-height:24px;flex-shrink:0;font-size:12px;gap:6px}
#hud .standings button:before{background:color-mix(in srgb,var(--c) 39%,transparent)}
#hud .standings span{flex:1;text-align:left}
#hud .standings em{font:11px Consolas,monospace;width:15px;text-align:right;color:#fff9}
#hud .standings small,#hud .total b{min-width:44px;text-align:right;font-size:12px;font-weight:600}
#hud .standings small:last-child{color:#bacad5}
#hud .total{display:flex;align-items:center;height:25px;padding:0 11px;color:#afbfcb;font:12px Bahnschrift,"Segoe UI"}
#hud .total .per{width:50px}
#hud .boss{position:absolute;top:58px;left:50%;transform:translateX(-50%);width:264px;padding:7px 10px 9px;display:flex;gap:10px;font:600 14px Bahnschrift,"Segoe UI";text-shadow:0 1px 2px black;pointer-events:none}
#hud .boss i{position:absolute;bottom:0;left:0;right:0;height:4px;isolation:isolate;--c:#ed8762;background:#150d0c}
#hud .boss i:before{background:#e5736f}
#hud .map{right:16px;top:58px;width:248px;padding:0 5px 5px;min-width:136px;resize:horizontal;max-width:min(48vw,calc(100vh - 240px))}
#hud .map canvas{display:block;width:100%;height:auto;aspect-ratio:1;cursor:crosshair}
#hud .map .mapWorld{position:absolute;inset:0 auto auto 0;width:200%;pointer-events:none}
#hud .map:not(.big){overflow:hidden}
#hud .map .mapInk{position:relative}
#hud .map .head{z-index:1}
#hud .map:not(.big){padding:0}
#hud .map:not(.big) .head{position:absolute;inset:0 0 auto;color:transparent;background:#080b1059}
#hud .map:not(.big) button svg{color:#eef2f5}
#hud .planTools .routeMode[aria-pressed=true]{color:var(--a);background:#87e8da24;box-shadow:inset 0 -2px var(--a)}
#hud .planTools .add{margin-right:6px}
#hud .transport .play{border-radius:0}
#hud .standings button,#hud .roster button{font-family:"Segoe UI",sans-serif;font-weight:600;font-size:12px;padding-top:0}
#hud .standings small,#hud .roster small{font-family:"Segoe UI",sans-serif;font-weight:600;font-size:11px}
#hud .standings button{height:24px}
#hud .meter .scope{width:fit-content;max-width:40%}
#hud .map.big{width:140px!important;top:60px!important;left:auto!important;right:16px!important;resize:none;padding:0}
#hud .map.big .head{cursor:default}
#hud .map.big .expand{color:var(--a);width:65px}
#hud .map.big .expand:before{content:"3D"}
#hud .map.big canvas,#hud.overhead .boss{display:none}
#hud .tactical{position:absolute;inset:0;touch-action:none}
#hud .mapTools{position:absolute;top:60px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:2px;padding:3px;z-index:14}
#hud .mapTools select{padding:0 3px}
#hud .transport{position:absolute;inset:auto auto 16px 12%;width:76%;display:flex;flex-direction:column;padding:0 11px 6px;z-index:30;background:#090d12c9}
#hud .toolbar,#hud .central,#hud .clockpair,#hud .strip,#hud .timeRow,#hud .layers>div,#hud .railTitle{display:flex;align-items:center}
#hud .toolbar{height:40px;gap:5px}
#hud .central{position:absolute;left:50%;transform:translateX(-50%);gap:10px}
#hud .central .speed{position:absolute;left:calc(100% + 10px);width:66px;padding:0 4px}
#hud .toolbar .play{height:33px;width:39px;background:var(--a);color:#082129}
#hud .toolbar .play:hover{background:#b8faff;color:#0b1c21}
#hud .toolbar .step{color:#c3d6e0;padding:0 5px}
#hud .cameraActions{display:flex;align-items:center;margin-left:5px}
#hud .cameraActions button{width:32px;padding:0;color:var(--dim)}
#hud .cameraActions button[aria-pressed=true]{color:var(--a)}
#hud .cameraActions .camToggle{width:auto;padding:0 6px;gap:6px;color:#d4dde2}
#hud .camToggle i,.cameraMenu i{display:flex}
#hud .camToggle i:last-child svg{width:12px}
#hud .cameraMenu{position:fixed;z-index:140;background:#091018ed;width:min(264px,96vw);max-height:calc(100vh - 52px);overflow:auto;padding:5px;box-shadow:0 10px 24px #0006;animation:lift .13s ease-out}
#hud .cameraMenu button{width:100%;display:flex;justify-content:flex-start;gap:12px;text-align:left;min-height:44px}
#hud .cameraMenu button[aria-pressed=true]{box-shadow:inset 2px 0 var(--a);background:#87e8da0e}
#hud .cameraMenu b,#hud .cameraMenu small{display:block}
#hud .cameraMenu small{font-size:11px;line-height:1.55;font-weight:400;color:#abb8c7;white-space:normal}
#hud .cameraMenu .camHelp{white-space:pre-line;padding:8px 10px 5px;border-top:1px solid #ffffff15;margin-top:3px}
@media(max-width:1250px){#hud .camToggle span{display:none}}
#hud .legend{font-size:11px;color:#acbdc9;display:flex;align-items:center;gap:5px}
#hud .legend i{border:4px solid transparent;border-top:6px solid #ff7c76;transform:translateY(2px)}
#hud .clockpair{gap:9px}
#hud .elapsed{font:600 16px Consolas,monospace;color:#ebf1f3;letter-spacing:.3px}
#hud .clockpair small{font:12px Consolas,monospace;color:var(--dim)}
#hud .railTitle{width:var(--rail);flex-shrink:0;font:600 12px Bahnschrift,"Segoe UI";letter-spacing:.2px;padding:0 10px;color:#b3c4d2}
#hud .scrub{flex:1;min-width:60px;height:18px;position:relative;cursor:ew-resize;touch-action:none}
#hud .scrub canvas{height:100%;width:100%}
#hud .playhead{position:absolute;left:0;top:0;bottom:0;width:1px;background:var(--a);box-shadow:0 0 5px #000;pointer-events:none;z-index:3}
#hud .playhead:before{content:"";position:absolute;left:-4px;top:0;width:9px;height:8px;clip-path:polygon(0 0,100% 0,100% 50%,50% 100%,0 50%);background:var(--a)}
#hud .window{position:absolute;top:0;bottom:0;pointer-events:none;background:#77dfeb26;border-inline:1px solid var(--a)}
#hud .hoverclock{z-index:5;position:absolute;bottom:36px;white-space:nowrap;background:#13161af5;color:white;transform:translateX(-50%);padding:6px 9px;box-shadow:0 3px 12px #0007;font-size:12px;pointer-events:none}
#hud .planTools{height:39px;display:flex;align-items:center;gap:8px;white-space:nowrap;box-shadow:inset 0 -1px #ffffff12}
#hud .remove{color:#ff998b}
#hud .planTools input,#hud .layers input{width:min(38vw,460px);color:#fff;font:inherit;background:#ffffff0b;padding:6px 9px;border:none}
#hud .layers{max-height:min(110px,14vh);overflow:auto;scrollbar-width:none;overscroll-behavior:contain}
#hud .layers>div{height:32px;margin-top:2px;background:#97bfd00c}
#hud .layers .active{background:#97bfd01c}
#hud .layers .muted .lane{opacity:.42}
#hud .layers .railTitle{padding:0 4px;gap:3px}
#hud .layers input{flex:1;min-width:0;background:transparent;padding:5px}
#hud .layers label{position:relative;bottom:auto;right:auto;background:none;padding:6px 3px}
#hud .layers .eye{width:26px;padding:0;color:#7a8a9a}
#hud .layers .eye[aria-pressed=true]{color:#e8f4ff;background:none}
#hud .lane{flex:1;height:100%;position:relative}
#hud .clip{display:block;position:absolute;inset:2px auto;min-height:0;min-width:8px;text-align:left;background:#39758c;overflow:hidden;text-overflow:ellipsis;border-inline:3px solid #68c0d0;cursor:grab;touch-action:none;padding:0 5px}
#hud .layers>div:nth-child(even) .clip{background:#655393;border-color:#a89bde}
#hud .clip:before,#hud .clip:after{content:"";position:absolute;top:0;bottom:0;width:5px;cursor:ew-resize}
#hud .clip:before{left:0}#hud .clip:after{right:0}
#hud .clip.selected{outline:1px solid #deffff;outline-offset:-1px}
#hud .flag{position:absolute;top:0;left:0;background:#8ae8ed;color:#0c1a21;font-weight:600;margin-top:-17px;max-width:320px;overflow-wrap:anywhere;white-space:normal;line-height:20px}
#hud .flag:after{position:absolute;left:50%;top:100%;height:17px;width:2px;content:"";background:#8ae8ed}
#hud .flag:hover{background:#29617c}
#hud canvas.planArt{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#hud .flag{cursor:grab;touch-action:none}
#hud .flag:active{cursor:grabbing}
#hud .planTools input{min-width:80px}
#hud .settings{position:absolute;top:48px;right:12px;width:260px;z-index:61;background:#101721e8;padding:11px;display:grid;gap:6px}
#hud .settings label{display:flex;align-items:center;justify-content:space-between;padding-left:9px}
#hud .settings button{justify-content:flex-start}
#hud .settings small{margin:5px 10px}
#hud .mini{font-size:11px;text-transform:uppercase;letter-spacing:1px;font-weight:600;color:#b8c2c9}
#hud .reveal{position:absolute;right:14px;top:10px;background:#101319bc;color:var(--a)}
#hud.clean>*:not(.reveal){display:none}
@keyframes rise{from{opacity:0;translate:0 5px}to{opacity:1;translate:0 0}}
@keyframes lift{from{opacity:.2;scale:.98}to{opacity:1;scale:1}}
#hud .panel,#hud .settings,#hud .context,#hud .planTools,#hud .mapTools,#hud .flag,#hud .layers{animation:rise .17s ease-out}
#hud .clip,#hud .central .play svg,#hud .encounter.current canvas{animation:lift .16s ease-out}
@media(prefers-reduced-motion:reduce){#hud *,#hud *:before,#hud *:after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
@media(max-height:820px){#hud .roster button{min-height:21px}#hud .meter{height:181px}#hud .map{width:206px}#hud.planning .meter{height:131px;bottom:305px}#hud.planning .map{width:188px}}
@media(max-height:670px){#hud .meter{height:131px}#hud.planning .meter{bottom:283px;height:110px}#hud.planning .map:not(.big){left:16px;right:auto;top:auto;bottom:281px}#hud.planning .group{max-height:160px}#hud.planning .roster{max-height:126px}}
@media(max-width:1260px){#hud .brand,#hud .kind{display:none}#hud .chapter{max-width:calc(50vw - 248px)}#hud .group{width:230px}}
#hud .bar>button[aria-pressed=true]{color:#f3f6fa}
@media(max-width:1060px){#hud .bar>button:not(.prev,.next,.options) svg{display:block}#hud .bar>button span,#hud .legend,#hud .context .health,#hud .topic,#hud .planTools small{display:none}#hud .group{width:203px}#hud .bar{padding:0 7px;gap:0}#hud .boss{width:190px}#hud .toolbar{gap:0}#hud .rule{margin-inline:4px}#hud .follow span{display:none}#hud .mapTools{top:100px}}
@media(max-width:860px){#hud .modes svg{display:block}#hud .modes button{min-width:40px}#hud .modes span,#hud .clockpair small,#hud .kind,#hud .toolbar .rule,#hud .instruction,#hud .bar .sigil{display:none}#hud .chapter{max-width:30vw}#hud .central{gap:4px}#hud .toolbar button{padding-inline:6px}#hud .mapTools{top:50px;left:auto;right:12px;transform:none}#hud .map.big{top:95px!important}}
#hud .runRow,#hud .tracks>div{display:flex;align-items:center;margin-bottom:2px}
#hud .runClock{font:11px Consolas,monospace;white-space:nowrap;padding:0 4px;letter-spacing:0}
#hud .overviewWrap,#hud .bossLane,#hud .trashLane{flex:1;min-width:0;position:relative;background:#b9daef0a}
#hud .overviewWrap{height:19px;margin-bottom:2px}
#hud .overview,#hud .bossLane canvas,#hud .trashLane canvas{display:block;width:100%;height:100%;cursor:pointer;touch-action:none}
#hud .viewport,#hud .needle{pointer-events:none;position:absolute;inset:0 auto 0 0;background:#ffffff22;box-shadow:inset 0 0 0 1px #effaff88}
#hud .needle{width:1px;background:white}
#hud .tracks{position:relative}
#hud .tracks .railTitle{justify-content:flex-start;min-height:24px;opacity:1;white-space:pre}
#hud .tracks .railTitle[aria-expanded=true]{color:var(--a)}
#hud .tracks .railTitle:disabled:hover{background:none;color:var(--dim)}

#hud .drawingGrips.editingPoint button.insertGrip{opacity:0}
#hud .bossLane,#hud .trashLane{overflow:auto;scrollbar-width:none;overscroll-behavior:contain}

#hud .lifeTip{position:absolute;bottom:100%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;white-space:pre;font-size:12px;padding:7px 10px;background:#091119ee;pointer-events:none}
#hud .lifeTip canvas{width:40px;height:40px}
#hud .playhead{top:calc(-1 * var(--rows,0px) - 2px)}
#hud .timelineZoom{padding:0 3px;justify-content:space-between}
#hud .timelineZoom button{min-height:26px;padding:0 8px;font-size:12px}
#hud .lane{overflow:hidden}
#hud .lane .clips{position:absolute;left:var(--origin);width:var(--extent);height:100%;background:#79bce70d}
#hud .meter{bottom:233px}
#hud.planning .meter{bottom:345px}
@media(max-height:820px){#hud .meter{height:156px}#hud.planning .meter{height:106px;bottom:330px}}
#hud .tracks canvas{position:sticky;top:0}
#hud .tracks .more:after{content:"";display:block;height:var(--overflow)}
#hud .needle,#hud .playhead{will-change:transform}
#hud .standings button:before,#hud .boss i:before{width:100%;transform-origin:left;transform:scaleX(var(--fill,0));transition:transform .14s linear}
#hud .transport{container:timeline / inline-size;background:#090e13b9;box-shadow:0 5px 25px #0003}
#hud .toolbar{cursor:grab;touch-action:none}
#hud .grip{color:#92a0a9;cursor:move;width:18px;display:grid;place-items:center}
#hud .toolbar:hover .grip{color:#e0e6ea}
#hud .transport.dragging .toolbar{cursor:grabbing}
#hud .transport.compact :is(.tracks,.context,.planTools,.layers){display:none}
#hud .transport.compact .playhead{top:0;bottom:0!important}
#hud .fold{padding:0 6px;color:#b1bfcc}
#hud .sizer{position:absolute;touch-action:none;z-index:6}
#hud .sizer.n,#hud .sizer.s{left:8px;right:8px;height:9px;cursor:ns-resize}
#hud .sizer.n{top:-5px}#hud .sizer.s{bottom:-5px}
#hud .sizer.n:after{content:"";position:absolute;left:calc(50% - 23px);width:46px;top:4px;height:2px;background:#ccdce349}
#hud .sizer.e,#hud .sizer.w{top:8px;bottom:8px;width:10px;cursor:ew-resize}
#hud .sizer.e{right:-5px}#hud .sizer.w{left:-5px}
#hud .sizer:is(.ne,.nw,.se,.sw){width:15px;height:15px;cursor:nwse-resize}
#hud .sizer.ne{right:-5px;top:-5px;cursor:nesw-resize}
#hud .sizer.nw{left:-5px;top:-5px}
#hud .sizer.se{right:-5px;bottom:-5px}
#hud .sizer.sw{left:-5px;bottom:-5px;cursor:nesw-resize}
#hud .sizer.se:before,#hud .sizer.ne:before{content:"";position:absolute;inset:1px 6px 6px 1px;border-right:2px solid #e4faff61;border-bottom:2px solid #e4faff61}
#hud .sizer.ne:before{transform:scaleY(-1);top:6px;bottom:1px}
#hud .sizer:hover:after,#hud .sizer:hover:before{border-color:var(--a)}
#hud .meter{bottom:215px}
#hud.planning .meter{bottom:308px}
#hud .lifeTip{left:50%}
@container timeline (max-width:970px){
  #hud .transport .legend,#hud .transport .follow span,#hud .toolbar .rule,#hud .health,#hud .topic,#hud .planTools small,#hud .instruction{display:none}
  #hud .toolbar{gap:2px}
  #hud .toolbar button{padding-inline:6px}
  #hud .central{gap:4px}
}
@container timeline (max-width:750px){
  #hud .transport .clockpair small,#hud .transport .reset,#hud .transport .follow,#hud .transport .speed{display:none}
  #hud .toolbar .elapsed{font-size:13px}
  #hud .toolbar .central{gap:2px}
  #hud .planTools button,#hud .planTools select{padding-inline:3px}
  #hud .planTools{gap:3px}
  #hud .planTools input{width:120px}
}

#hud .units{position:absolute;top:56px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;max-height:48vh;overflow:auto;scrollbar-width:thin;z-index:14;pointer-events:none}
#hud .unitCard{width:314px;padding:5px 7px 7px;pointer-events:auto;font:600 12px "Segoe UI";text-shadow:0 1px 3px #000;background:#070c11c7}
#hud .unitCard button{padding:0 4px;min-height:22px;gap:5px}
#hud .unitTop{display:flex;align-items:center;gap:10px;height:24px;margin-bottom:3px}
#hud .unitTop .unitName{flex:1;justify-content:flex-start;font-size:13px;overflow:hidden;text-overflow:ellipsis}
#hud .targetFrame .unitName,#hud .focusFrame .unitName{color:var(--unit)}
#hud .unitTop .pinFocus,#hud .moreAuras{color:var(--dim);font-size:11px}
#hud .bossFrame .pinFocus{display:none}
#hud .hpBar{height:4px;background:#ffffff20}
#hud .hpBar div{height:100%;background:var(--unit);transform-origin:left}
#hud .spellLine{display:flex;gap:3px;flex-wrap:wrap;margin-top:6px;align-items:center}
#hud .unitCard .auraIcon{height:24px;width:24px;min-width:24px;position:relative;padding:0;overflow:hidden;background:#080b0f99}
#hud .auraIcon img,#hud .casting img{width:24px;height:24px}
#hud .auraIcon.harmful{box-shadow:inset 0 -2px #df786d}
#hud .auraIcon.harmful img{border-bottom:2px solid #ee7664}
#hud .unitCard .auraIcon:hover{outline:1px solid white;outline-offset:0}
#hud .auraIcon b,#hud .raidEffect b,#hud .auraIcon small{position:absolute;right:1px;top:-2px;font:bold 10px "Segoe UI";text-shadow:0 0 2px #000,1px 1px 2px black,-1px -1px 2px black;color:#fff4af}
#hud .auraIcon small{bottom:0;left:0;top:auto;color:white;font-size:9px;background:#0007}
#hud .unitCard .featured{width:121px;justify-content:flex-start;font-size:11px;background:#ffffff0b}
#hud .featured span{overflow:hidden;text-overflow:ellipsis;padding-right:3px}
#hud .featured small{width:24px}
#hud .unitCard .casting{position:relative;isolation:isolate;width:100%;margin-top:5px;justify-content:flex-start;padding:0 6px 0 0;background:#141616bf}
#hud .casting small{margin-left:auto;font-size:11px}
#hud .casting i{transform-origin:left;position:absolute;inset:0;z-index:-1;background:#98743e}
#hud .raidEffect{position:relative;display:flex;width:18px;height:18px;flex:none}
#hud .raidEffect img{width:100%;height:100%}
#hud .raidCast{position:absolute;inset:auto 0 0;height:2px;background:#ffd995;transform-origin:left}
#hud .roster button>span{margin-right:auto}
#hud .roster{grid-template-columns:repeat(auto-fit,minmax(min(107px,100%),1fr))}
#hud .group{width:260px}
#hud .reference{max-width:122px;font-size:12px;padding:0 3px;color:#c2d0d8}
#hud select option{background:#121920;color:white}
#hud .events img{height:19px;width:19px;vertical-align:middle;margin-right:5px}
#hud .planTools{position:absolute;left:50%;transform:translateX(-50%);top:53px;max-width:96vw;overflow:auto;background:#080f16da;padding:3px 8px;z-index:32}
#hud.planning .units{top:102px}
#hud .planTools input{width:min(25vw,230px)}
#hud .planTools .instruction{font-size:11px;color:var(--dim)}
#hud .planTools button{padding:0 6px;flex-shrink:0}
#hud .chapter:hover{color:inherit}
@container timeline (max-width:860px){#hud .reference{max-width:96px}#hud .toolbar .clockpair small{display:none}}
@container timeline (max-width:690px){#hud .reference{max-width:76px}#hud .central{gap:1px}#hud .toolbar .speed{display:none}}

#hud .subjects{position:absolute;top:calc(58px + min(305px,100vh - 276px));left:16px;display:grid;gap:6px;max-height:calc(100vh - 440px);overflow:auto;scrollbar-width:thin;z-index:16;pointer-events:none}
#hud .unitTop{cursor:move;touch-action:none}
#hud .unitTop .unitName{flex:0 1 auto;padding-left:1px}
#hud .unitTop>b{margin-left:auto}
#hud .unitTop .closeUnit{font:19px "Segoe UI";width:24px;color:var(--dim)}
#hud .subjects .unitCard{width:260px}
#hud .subjects .unitCard .auraIcon{width:22px;min-width:22px;height:22px}
#hud .subjects .unitCard .auraIcon img{width:22px;height:22px}
#hud .focusFrame .unitName:before{content:"◆";color:var(--a);font-size:9px}
#hud .unitTop button{cursor:pointer}
#hud .meter{container-type:inline-size}
@container (max-width:245px){#hud .standings small:last-child,#hud .total .per{display:none}}
@media(max-height:820px){#hud .subjects{top:330px;max-height:calc(100vh - 474px)}}
@media(max-height:620px){#hud .subjects{top:58px;left:286px;max-height:45vh}}

#hud .units{left:0;right:0;margin-inline:auto;width:314px;transform:none;z-index:auto}
#hud .subjects{z-index:auto;display:flex;flex-direction:column;align-items:flex-start}
#hud .unitCard{position:relative;z-index:18;flex-shrink:0;max-height:70vh;overflow:auto;scrollbar-width:thin}
#hud .moveHead,body.replay-ui>#stats.moveHead{cursor:grab;touch-action:none}
body.replay-ui>#stats.moveHead{pointer-events:auto}
#hud .moveGrip{display:inline-block;flex:none;width:15px;height:24px;color:#a8bac5;opacity:.63;cursor:grab;touch-action:none;
  background:radial-gradient(circle,currentColor 1.1px,transparent 1.4px) center / 5px 5px;
  clip-path:inset(5px 3px)}
#hud .moveHead:hover>.moveGrip,#hud .moveGrip:focus-visible{opacity:1;color:#e4fffd}
#hud .moveHead:active,#hud .moveGrip:active{cursor:grabbing}
#hud .unitTop{gap:4px}
#hud .unitTop .unitName{max-width:52%}
#hud .head{padding-left:3px;gap:3px}
#hud .menuHead{display:flex;gap:6px;align-items:center;font-weight:600;margin-bottom:4px}
#hud .map.big{width:162px!important}
#hud .bar.undocked{width:min(900px,100vw);box-shadow:0 6px 22px #0005}
#hud .bar.undocked .chapter{max-width:150px}
#hud .bar.undocked .kind{display:none}
#hud .panel.undocked,#hud .undocked:not(.panel),body.replay-ui>#stats.undocked{
  position:fixed!important;left:var(--move-x)!important;top:var(--move-y)!important;right:auto!important;bottom:auto!important;transform:none!important;margin:0!important}
#hud .map.big.undocked{top:var(--move-y)!important;left:var(--move-x)!important;right:auto!important}
#hud .raised:not(.settings){z-index:55}
#hud .movingTool{z-index:65!important;box-shadow:0 7px 30px #0007}
#hud .mapTools,#hud .planTools{max-width:98vw}
#hud.overhead .units{display:none}
#hud.planning .mapTools:not(.undocked){top:97px}
#hud .meter .metric{max-width:48%}
#hud .meter .scope{min-width:50px}
#hud .bar .moveGrip{margin-left:-7px}
#hud .map.big .head{cursor:grab}

#hud .casting i,#hud .raidCast{will-change:transform;transition:none}
#hud .casting{overflow:hidden}
#hud .casting i{background:linear-gradient(90deg,#84542a,#c6903a 96%,#ffe8a0);box-shadow:1px 0 5px #ffe4a67a}
#hud .casting img{box-shadow:1px 0 2px #0e0a06}
#hud .casting small{min-width:40px;text-align:right;font-variant-numeric:tabular-nums}
#hud .unitCard,#hud .casting{animation:rise .13s ease-out}
#hud .auraIcon img{animation:lift .12s ease-out}
#hud .hpBar div{transition:transform .12s linear}

#hud .transport{--rail:184px;padding:0 12px 8px;background:#090e13d5}
@container timeline (min-width:800px){#hud .transport>*{--rail:clamp(210px,23cqw,222px)}}
#hud .toolbar{height:48px;gap:7px}
#hud .reference{font-size:13px;max-width:145px;background-color:#b1d5e910;padding-inline:8px}
#hud .runClock{font-size:12px;padding-left:9px}
#hud .overviewWrap{height:24px;margin-bottom:4px}
#hud .scrub{height:26px}
#hud .tracks .railTitle{flex-direction:column;justify-content:center;align-items:flex-start;height:auto;gap:3px;color:#e8eff5;white-space:normal;line-height:1.25;font:600 13px "Segoe UI";text-align:left}
#hud .tracks .railTitle small{display:block;color:#a7bac8;font-size:12px;font-weight:400;margin-top:3px}
#hud .tracks .railTitle.solo{flex-direction:row;align-items:center;justify-content:flex-start;gap:9px}
#hud .timelinePortrait{width:44px;height:44px;flex-shrink:0}
#hud .tracks .solo small{color:#ffb797;font-weight:600}
#hud .tracks .solo b{font-weight:600}
#hud .momentLane{position:relative;flex:1;background:#080e1459;overflow:hidden;text-align:center;align-content:center;color:#bfced9}
#hud .momentLane button{position:absolute;height:30px;justify-content:flex-start;background:#6c86bf38;padding:0;gap:5px;overflow:hidden;color:#ebf3fa}
#hud .momentLane button img,#hud .eventList img{height:26px;width:26px;margin-left:2px}
#hud .momentLane button b{position:absolute;top:0;left:0;padding:0 3px;background:#040914da;color:white;font-size:11px}
#hud .momentLane[data-mode=death] button b{position:static;background:#170910b0;flex-shrink:0;color:#ffb5ab;padding:2px 4px}
#hud .tracks .railTitle.solo b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .momentLane button span{overflow:hidden;text-overflow:ellipsis}
#hud .momentLane button:hover,#hud .eventList button:hover{background:#6688a58a}
#hud .momentLane[data-mode=death] button{padding-left:6px;border-left:3px solid #ee897d;background:#ca604f47}
#hud .momentLane i{position:absolute;pointer-events:none;height:3px;background:var(--a)}
#hud .eventList{position:absolute;z-index:6;bottom:100%;background:#0d151dfc;max-height:min(28vh,240px);overflow:auto;padding:6px;max-width:328px;box-shadow:0 5px 16px #0007}
#hud .eventList.below{top:100%;bottom:auto}
#hud .eventList button{width:100%;justify-content:flex-start}
@container timeline (max-width:920px){#hud .toolbar{gap:2px}#hud .toolbar .reference{padding-inline:3px}#hud .clockpair small,#hud .toolbar .rule{display:none}}
@container timeline (max-width:740px){#hud .timelinePortrait{width:30px;height:30px}#hud .toolbar .follow,#hud .toolbar .reset,#hud .central .speed{display:none}}


#hud .momentLane[data-mode=death] button.back{border-left:none;border-right:3px solid #ee897d;justify-content:flex-end;padding:0 6px 0 2px}
#hud .subjects{overflow:visible}
#hud .subjects .unitCard{overflow-x:hidden;max-height:min(65vh,330px)}
#hud .momentLane button:hover{background:#6688a58a}
#hud .window{top:calc(-1 * var(--rows,0px) - 2px);z-index:2}
#hud .momentLane button:focus-visible{outline:2px solid var(--a);outline-offset:-2px}


#hud .tracks{display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable;scrollbar-width:thin;scrollbar-color:#98b2c171 transparent;overscroll-behavior:contain}
#hud .tracks>div{position:relative;flex:none;margin-bottom:3px;box-shadow:0 1px #b5cfe410;animation:lift .16s ease-out}
#hud .tracks>div.dropHere{box-shadow:inset 0 2px var(--a)}
#hud .tracks .railTitle{padding-left:6px;padding-right:25px;overflow:hidden;cursor:grab;height:100%}
#hud .tracks .railTitle.solo{gap:7px}
#hud .tracks .timelinePortrait{width:37px;height:37px}
#hud .tracks .railTitle small{max-width:100%;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;margin-top:1px}
#hud .tracks .dropTrack{position:absolute;left:calc(var(--rail) - 25px);top:calc(50% - 13px);padding:0;width:24px;min-height:26px;font-size:17px;font-weight:400;color:#8da1ae}
#hud .tracks .dropTrack:hover{color:white;background:#9daeba29}
#hud .momentLane canvas{display:block;width:100%;height:100%;cursor:crosshair}
#hud .momentLane[data-mode=buff] button{background:#356e665c}
#hud .momentLane[data-mode=debuff] button{background:#903c565e}
#hud .trackMenu{position:fixed;z-index:90;display:flex;flex-direction:column;width:300px;height:min(420px,85vh);padding:8px;gap:6px;background:#090e14ed;box-shadow:0 8px 32px #0006;animation:lift .14s ease-out}
#hud .trackMenu .trackHead,#hud .commonTracks,#hud .unitTracks{display:flex;align-items:center;gap:3px}
#hud .trackHead b{margin:0 auto 0 6px}
#hud .trackMenu .done{color:var(--a)}
#hud .trackMenu button{padding:0 7px;font-size:12px;flex-shrink:0}
#hud .commonTracks button,#hud .unitTracks button{flex:1;background:#b8d7f00d}
#hud .trackMenu button[aria-pressed=true],#hud button.reference[aria-expanded=true]{background:#69ded72b;color:#9cf4e4;box-shadow:inset 0 -2px #73dacf}
#hud .trackMenu input,#hud .trackMenu select{background:#c8e8ff12;color:#e5f1f8;font:13px "Segoe UI";min-height:32px;padding:4px 9px;border:none}
#hud .trackMenu input::placeholder{color:#a7b9c9}
#hud .trackMenu select{margin-top:4px;font-weight:600}
#hud .spellTracks{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;color:#b9cad8;font-size:12px}
#hud .spellTracks button{width:100%;justify-content:flex-start;gap:8px;min-height:32px;font-weight:500;color:#e3edf5}
#hud .spellTracks button span{overflow:hidden;text-overflow:ellipsis}
#hud .spellTracks img{width:23px;height:23px}
#hud .spellTracks small{margin-left:auto;color:#adbec9;font-size:11px}
#hud .trackMenu button:hover{background:#94c2d62b}
#hud .reference{padding-inline:10px;font-size:12px}
#hud .transport.compact .eventList{display:none}


#hud .tracks .railTitle{touch-action:none}
#hud .tracks .dragRow{opacity:.55}
#hud .tracks .dragRow .railTitle{cursor:grabbing}
#hud .tracks.above{box-shadow:inset 0 7px 7px -6px #92d8ebac}
#hud .tracks.below{box-shadow:inset 0 -7px 7px -6px #92d8ebac}
#hud .tracks.above.below{box-shadow:inset 0 7px 7px -6px #92d8ebac,inset 0 -7px 7px -6px #92d8ebac}
#hud .tracks .bossLane,#hud .tracks .trashLane{overscroll-behavior:auto}
#hud .momentLane:not([data-mode=death]) button{background:linear-gradient(to right,#71e6da35 var(--span),#111a2280 var(--span));text-shadow:0 1px 3px #000}
#hud .momentLane[data-mode=cast] button{background:linear-gradient(to right,#7e9ef440 var(--span),#111a2280 var(--span))}
#hud .momentLane[data-mode=debuff] button{background:linear-gradient(to right,#df6d8550 var(--span),#111a2280 var(--span))}
#hud .momentLane:not([data-mode=death]) button:hover{background:#6688a58a}
#hud .momentLane[data-mode=cast] i{background:#a4bcff}
#hud .momentLane[data-mode=debuff] i{background:#ff99a2}


#hud .momentLane i.unknown{background:repeating-linear-gradient(90deg,#acbbc8 0 4px,transparent 4px 8px)}
#hud .momentLane:not([data-mode=death]) button.unknown:not(:hover){background:#111a2280}


#hud .tracks>div{--tint:#e59975;align-items:stretch;background:color-mix(in srgb,var(--tint) 4%,#080b10a1);margin-bottom:4px;box-shadow:none}
#hud .tracks>div[data-type=trash]{--tint:#93c4d6}
#hud .tracks>div[data-type=death]{--tint:#ff938c}
#hud .tracks>div[data-type=health]{--tint:#f5ae81}
#hud .tracks>div[data-type=buff]{--tint:#80ddbd}
#hud .tracks>div[data-type=debuff]{--tint:#fd88ab}
#hud .tracks>div[data-type=cast]{--tint:#aabfff}
#hud .tracks>div[data-type=forms]{--tint:#6dd4d6}
#hud .tracks>div[data-type=event]{--tint:#f3c780}
#hud .momentLane[data-mode=event] button{background:transparent;box-shadow:inset 2px 0 #f3c780;color:#f1d6af;font-variant-numeric:tabular-nums}
#hud .momentLane[data-mode=event] button:hover{background:#e2af5e45}
#hud .evTools .pinQuery{color:var(--a)}
#hud .tracks .railTitle{position:relative;align-self:stretch;height:auto;justify-content:center;align-items:flex-start;box-shadow:inset 2px 0 color-mix(in srgb,var(--tint) 74%,transparent);padding-left:10px;background:color-mix(in srgb,var(--tint) 10%,#10141a90);cursor:pointer}
#hud .tracks .railTitle.solo,#hud .tracks .momentRow .railTitle{flex-direction:row;align-items:center;justify-content:flex-start;gap:8px}
#hud .tracks .railTitle>div{min-width:0}
#hud .tracks .railTitle b{font-weight:600;line-height:1.24;display:block}
#hud .tracks .momentRow .railTitle b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:0}
#hud .tracks .railTitle svg,#hud .tracks .railTitle img{height:25px;width:25px;color:var(--tint);flex-shrink:0;pointer-events:none}
#hud .tracks .railTitle svg{padding:2px}
#hud .tracks .railTitle small{display:block;color:var(--tint);font-size:11.5px;line-height:1.26;letter-spacing:0}
#hud .tracks .railTitle:hover,#hud .tracks .isolated .railTitle{background:color-mix(in srgb,var(--tint) 24%,#10141aac);color:white}
#hud .tracks .trackSizer{position:absolute;height:6px;left:2px;right:0;top:-3px;z-index:4;touch-action:none;cursor:ns-resize}
#hud .tracks .trackSizer:hover,#hud .tracks .trackSizer:active{background:linear-gradient(transparent 2px,var(--tint) 2px 4px,transparent 4px)}
#hud .tracks .momentLane{background:transparent}
#hud .tracks>div.dropHere{box-shadow:inset 0 2px var(--a)}
#hud .tracks .railTitle .timelinePortrait{max-width:32px;max-height:32px}
#hud .tracks .dropTrack{color:#c0c9d4}
#hud .unitTracks button{padding-inline:4px}
#hud .unitTracks.categories{flex-wrap:wrap}
#hud .unitTracks.categories:has(button:nth-child(6)) button{flex:1 0 30%}

#hud .layers{max-height:min(185px,21vh);scrollbar-width:thin}
#hud .layers>div{height:48px;margin-top:3px;background:#a0e9fa08}
#hud .layers .railTitle{height:100%;padding:0 3px;background:#87e8da0c;box-shadow:inset 2px 0 #709992}
#hud .layers .active .railTitle{background:#87e8da1c;box-shadow:inset 2px 0 #96ffee}
#hud .layers .layerTitle{display:flex;flex-direction:column;flex:1;min-width:0}
#hud .layerTitle input,#hud .layers .timing{display:block;text-align:left;width:100%;height:21px;min-height:21px;padding:0 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .layerTitle input{color:#f2fafa;font-weight:600}
#hud .layers .timing{font:500 12px "Segoe UI";color:var(--a)}
#hud .layers .timing:before{content:"◷ ";opacity:.9}
#hud .timing.unresolved,#hud .noMatch{color:#f3be80}
#hud .noMatch{position:absolute;top:14px;left:8px;pointer-events:none}
#hud .timingPreview .noMatch,#hud .linked .clip{display:none}
#hud .clips .ruleSpan{position:absolute;inset:5px auto;min-width:4px;padding:0 6px;min-height:0;justify-content:flex-start;background:#468f874d;box-shadow:inset 3px 0 var(--a);overflow:hidden;text-overflow:ellipsis;color:#c5faf3}
#hud .clips .ruleSpan:hover{background:#68bbaa72}
#hud .clips .ruleSpan{container-type:inline-size}
#hud .clips .ruleSpan span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
@container (max-width:62px){#hud .ruleSpan i+span{display:none}}
#hud .clips .ruleSpan.preview{background:#5e9fe25c;box-shadow:inset 3px 0 #94ccff}
#hud .clips .openEnd{background-image:repeating-linear-gradient(130deg,transparent 0 6px,#fff1 6px 9px)}
#hud .timingEditor,#hud .planFiles,#hud .markPalette{position:absolute;z-index:84;background:#080e15eb;box-shadow:0 12px 32px #0006;animation:lift .13s ease-out}
#hud .timingEditor{top:105px;right:min(20vw,220px);width:min(332px,92vw);max-height:calc(100vh - 130px);overflow:auto;scrollbar-width:thin}
#hud .timingEditor .head{height:36px;font-size:13px;background:#93ccc714}
#hud .timingEditor .head button{font-size:18px}
#hud .timingBody{padding:9px 11px 11px}
#hud .timingBody :is(.methods,.chosen,.bottom,.params){display:flex;align-items:center;gap:3px}
#hud .timingBody .methods button{flex:1;background:#ffffff0b}
#hud .timingBody .methods button[aria-pressed=true]{background:#86e9db20;box-shadow:inset 0 -2px var(--a)}
#hud .timingEditor input{width:100%;margin:7px 0;padding:8px;border:0;background:#ffffff10;color:white;font:13px "Segoe UI"}
#hud .timingEditor .params{flex-wrap:wrap;gap:4px}
#hud .params label{flex:1;min-width:88px;font-size:12px;color:#acbdc8;margin-top:5px}
#hud .timingBody .choices,#hud .timingBody .matches{overflow:auto;overscroll-behavior:contain;max-height:27vh;scrollbar-width:thin;color:#b5c5ce;font-size:12px}
#hud .timingBody .choices button,#hud .timingBody .matches button{width:100%;text-align:left;justify-content:flex-start;padding:4px 5px}
#hud .choices button img{width:29px;height:29px}
#hud .timingBody small{display:block;color:#9eb4c3;font-size:11px;font-weight:400}
#hud .timingBody .description{flex:1;font-size:14px;font-weight:600}
#hud .timingBody .chosen{margin-top:8px}
#hud .timingBody .matches{max-height:17vh}
#hud .timingBody .explain{color:#bbc9d3;margin:10px 0 6px}
#hud .timingBody .bottom{margin-top:10px}
#hud .timingBody .applyRule{color:#051d1f;background:var(--a);padding-inline:19px}
#hud .timingBody .applyRule:hover{background:#bcfff2}
#hud .planFiles{display:grid;gap:3px;width:232px;padding:10px}
#hud .planFiles .planName{width:100%;min-width:0;box-sizing:border-box;padding:7px 10px;background:#ffffff0b;border:0;color:inherit;font:inherit;text-overflow:ellipsis}
#hud .planFiles .planName:focus{outline:1px solid #78dfd2}
#hud .planFiles button{justify-content:flex-start}
#hud .planFiles small,#hud .planFiles b{padding:3px 10px}
#hud .planFiles small{color:#b2cad1}
#hud .markPalette{padding:8px;display:grid;grid-template-columns:repeat(4,44px);gap:3px;max-height:53vh;overflow:auto;scrollbar-width:thin}
#hud .markPalette small{grid-column:1/-1;color:#acc3d4;padding:5px}
#hud .markPalette button{height:42px;width:44px;padding:0}
#hud i.raidMark,#hud .markPalette img,#hud .marked img,#hud .ruleSpan img{width:30px;height:30px;flex-shrink:0;display:block}
#hud i.raidMark{background:url("/icon/raid-marks.png") no-repeat;background-size:400% 400%;filter:drop-shadow(0 1px 2px #0009)}
#hud .marked.flag{color:#fff;background:#121e2ef2;box-shadow:0 0 0 2px #10141a, inset 0 0 0 1px #b3ffed;gap:6px;padding:4px 9px 4px 5px;font-weight:700;font-size:13px}
#hud .flag.marked i.raidMark{width:36px;height:36px}
#hud .flag.marked img{outline:1px solid #afffef}
#hud .flag.marked:after{width:3px;background:#afffef;box-shadow:0 0 0 2px #09151b}
#hud.comparePlanOn .flag{pointer-events:none}
#hud.comparePlanOn .flag.slotDot{animation:none;opacity:0}
#hud .bar .comparePlan{color:var(--a)}
#hud .liveCall{position:absolute;z-index:39;top:61px;left:50%;transform:translateX(-50%);width:min(440px,93vw);padding:4px 8px 4px 14px;cursor:grab;background:#091017ce;box-shadow:0 6px 26px #0003}
@media(min-width:1780px){#hud .liveCall:not(.undocked){left:calc(50% - 425px)}}
#hud .liveCall>.moveGrip{position:absolute;left:2px;top:8px}
#hud .liveCall>div{padding-left:7px;display:flex;align-items:center;gap:4px}
#hud .liveCall small{font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:var(--dim);margin-right:7px}
#hud .liveCall.onCue small{color:var(--a)}
#hud .liveCall b{flex:1;min-width:0;font-size:14px}
#hud .liveCall p{color:#e1e9ed;line-height:1.45;margin:1px 18px 9px 0}
#hud .liveCall button{font:18px "Segoe UI";color:var(--dim);padding:0 7px;min-width:26px}
#hud.actualOnly .liveCall{visibility:hidden}
#hud .planTools .marks{max-width:128px;text-overflow:ellipsis;overflow:hidden}
@media(max-width:1100px){#hud .planTools .instruction,#hud .planTools small{display:none}}


#hud .bar .comparePlan{background:#9cd9cb12;margin-right:8px}
#hud .bar .comparePlan[aria-pressed=true]{color:var(--a);box-shadow:inset 0 -2px var(--a)}
#hud .bar.undocked .comparePlan{margin-right:0}
#hud .timingEditor .head button{flex-shrink:0}
#hud .timingEditor.raised{z-index:88}
#hud .timingEditor .choices button{white-space:normal}
#hud .timingEditor .choices button span{min-width:0;overflow-wrap:anywhere}
#hud .timingEditor .matches button{overflow:hidden;text-overflow:ellipsis}
#hud .bar .comparePlan:hover{background:#9cd9cb30}
@media(max-width:1350px){#hud .planTools{max-width:calc(100vw - 460px)}#hud .planTools small,#hud .planTools .instruction{display:none}#hud .planTools input{width:128px}}
@media(max-width:1350px){#hud .planTools{max-width:96vw}#hud.planning .group:not(.undocked){top:103px}#hud.planning .subjects{top:370px}}


#hud.detached .transport{left:16px;bottom:16px;width:min(482px,94vw);padding:4px 8px 8px;resize:both;overflow:auto;min-width:320px;max-height:62vh}
#hud.detached .transport .head{height:34px}
#hud.detached .transport .head button{font-size:20px}
#hud.detached .layers{max-height:50vh;flex:1}
#hud.detached .clips{position:static;height:100%;width:100%}
#hud.detached .clip,#hud.detached .mapTools :is(.names,select){display:none}
#hud.detached .stepLabel{width:100%;height:100%;text-align:left;overflow:hidden;text-overflow:ellipsis;display:block}
#hud.detached .active .stepLabel{background:#74d4c315;color:var(--a)}
#hud.detached .planTools{max-width:96vw}
#hud.detached .bar .brand{display:inline}
#hud.detached .before,#hud.detached .after{color:var(--a)}


#hud .assignmentTool,#hud .assignmentTool.raised{position:absolute;top:104px;right:min(14vw,212px);width:min(352px,92vw);height:min(470px,64vh);min-width:min(296px,92vw);min-height:min(238px,56vh);max-width:96vw;max-height:calc(100vh - 45px);display:flex;flex-direction:column;overflow:auto;resize:both;scrollbar-width:thin;background:#080e15eb;z-index:79;box-shadow:0 12px 32px #0006;animation:lift .13s ease-out;container-type:inline-size}
#hud .assignmentTool:has(.slotName,[aria-label="Check all positions"]){height:auto;min-height:0}
#hud .assignmentTool .head{padding:0 5px;flex-shrink:0;height:36px;background:#93ccc714}
#hud .assignmentTool .head b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .closeAssignment{font-size:18px;width:32px;flex:none}
#hud .assignmentBody{padding:10px 12px 12px;display:flex;flex-direction:column;gap:7px;min-height:0;flex:1}
#hud .assignmentBody>*{flex-shrink:0}
#hud .assignmentTool .controlLine{display:flex;gap:5px;align-items:center}
#hud .assignmentTool .controlLine img{width:26px;height:26px}
#hud .assignmentTool .controlLine b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .assignmentTool small{font-size:11.5px;color:#b1bfcc;font-weight:400}
#hud .assignmentTool select,#hud .assignmentTool input{font:500 13px "Segoe UI";color:#ecf6fb;min-height:32px;padding:5px 7px;background:#c8e8ff12;border:0;min-width:0;width:100%;text-overflow:ellipsis}
#hud .assignmentTool option,#hud .assignmentTool optgroup{background:#121922;color:#ecf6fb}
#hud .assignmentTool .controlLine button{padding-inline:7px}
#hud .assignmentTool .controlLine select+select{max-width:94px}
#hud .assignmentTool .applyAssignment,#hud .assignmentTool .mapSlot,#hud .inspectPlan{background:#87e8da18;color:var(--a)}
#hud .assignmentTool .mapSlot{display:block;overflow:hidden;text-overflow:ellipsis}
#hud .assignmentTool :is(.rosterChoices,.checkResults){min-height:84px;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
#hud .assignmentTool :is(.rosterChoices,.checkResults) button{width:100%;justify-content:space-between;text-align:left;padding:4px 6px}
#hud .assignmentTool .rosterChoices button:before{content:"";width:13px;height:13px;flex:none;background:#fff1;outline:1px solid #fff3}
#hud .assignmentTool .rosterChoices button small{margin-left:auto}
#hud .assignmentTool .rosterChoices button[aria-pressed=true]:before{content:"✓";line-height:13px;text-align:center;background:var(--a);color:#082120}
#hud .assignmentTool .rosterChoices button[aria-pressed=true]{background:#76d3c71a}
#hud .assignmentTool .checkTime{margin-top:5px;background:#96c6ef15;color:#d0e7fa;font-variant-numeric:tabular-nums}
#hud .assignmentTool .checkTime:hover,#hud .assignmentTool .mapSlot:hover,#hud .assignmentTool .applyAssignment:hover{background:#9cd9cb31}
#hud .assignmentTool .reading span:first-of-type{overflow:hidden;text-overflow:ellipsis;min-width:0;margin-right:auto}
#hud .assignmentTool .reading small{width:24%;text-overflow:ellipsis;overflow:hidden;flex:none}
#hud .assignmentTool .layerResults button.reading{gap:7px;border-bottom:1px solid #fff1;min-height:32px}
#hud .assignmentTool .layerResults .checkTime{position:sticky;top:0;background:#1a2939;gap:6px;z-index:1}
#hud .assignmentTool .layerResults .checkTime:hover{background:#26435a}
#hud .assignmentTool .layerResults .reading span:last-child{flex:none;max-width:52%;font-variant-numeric:tabular-nums;font-size:12px}
#hud .assignmentTool .rosterGrid{min-height:80px;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
#hud .assignmentTool .rosterGrid label{display:grid;grid-template-columns:34% 1fr;align-items:center;gap:6px;padding:2px 6px}
#hud .assignmentTool .rosterGrid label span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .assignmentTool .rosterGrid option{color:var(--ink)}
#hud .assignmentTool .rosterGrid select.shared{box-shadow:inset 2px 0 #f4c77c}
#hud .assignmentTool .reading span:last-child{font-weight:500;white-space:normal;text-align:right}
#hud .assignmentTool .gap{padding:4px;color:#e5b481;font-size:12px}
#hud .assignmentTool .reading [data-kind=observed]{color:#87e8da}
#hud .assignmentTool .reading [data-kind=observed].outside{color:#ffad9a}
#hud .assignmentTool .reading [data-kind=interpolated]{color:#c6d9eb}
#hud .flag small{opacity:.82;font:600 11px "Segoe UI";overflow-wrap:anywhere}
#hud.actualOnly .flag,#hud.actualOnly .planArt{visibility:hidden}
#hud .assign{color:var(--a)}
@container(max-width:325px){#hud .assignmentTool .checkTime small{font-size:10px}}
@media(max-width:1530px){#hud .planTools small,#hud .planTools .instruction{display:none}#hud .planTools input{width:125px}}
@media(max-width:1410px){#hud.planning .group:not(.undocked){top:103px}#hud.planning .subjects{top:370px}}
@media(max-width:1170px){#hud .assignmentTool{right:12px}#hud .bar .inspectPlan{padding-inline:5px}}


#hud .assignmentTool:not(.undocked){height:min(470px,max(308px,100vh - 380px))}
#hud .assignmentTool:has(.slotName,[aria-label="Check all positions"]):not(.undocked){height:auto}
#hud .assignmentTool .checkTime small{white-space:normal;text-align:right}
#hud .assignmentTool .assignmentBody{overflow:auto;scrollbar-width:thin}
@media(max-width:1350px){
  #hud .assignmentTool:not(.undocked){right:16px;top:66px}
  #hud.planning .assignmentTool:not(.undocked){top:103px}
}
@media(max-height:700px){#hud .assignmentBody{gap:4px}#hud .assignmentTool .head{height:31px}}
#hud:not(.planning) .assignmentTool:not(.undocked):has(.layerResults){height:min(526px,max(310px,100vh - 337px))}
#hud .assignmentTool .layerResults{scrollbar-color:#aac3d36b transparent}
#hud .assignmentTool .layerResults .reading .gap{padding:0}
#hud .assignmentTool:has(.layerResults) .assignmentBody{padding:7px 10px 9px;gap:5px}


#hud .planTools .add{margin-right:0}
#hud .planTools .fromRaid{margin-left:-7px;min-width:23px;background:#a0c6d614;color:var(--a)}
#hud .formationMenu{width:261px}
#hud .assignmentTool select{max-width:none}
#hud .assignmentTool .controlLine small{white-space:nowrap;flex-shrink:0}
#hud .flag.formationToken{background:#121c24f5;box-shadow:inset 2px 0 var(--role),0 0 0 1px #050910bd;color:var(--role);padding:2px 6px;min-height:21px;max-width:84px;white-space:nowrap;overflow:visible;font-size:11.5px;line-height:16px;display:block;margin-top:-10px}
#hud .planRole,#hud .flag.formationToken .planRole{display:block;width:21px;height:21px;flex-shrink:0}
#hud .planRole svg{display:block;width:100%;height:100%}
#hud .flag.formationToken.roleToken{display:flex;align-items:center;gap:6px;padding:4px 8px;max-width:145px;font-size:12px;background:#0a1019ef}
#hud .flag.formationToken:after{height:10px;width:2px;background:var(--role);box-shadow:0 0 0 1px #050910b0}
#hud .flag.formationToken:is(.pickedMark,:hover){z-index:13!important;max-width:310px;outline:1px solid #d5fff6}
#hud .flag.formationToken span{display:block;overflow:hidden;text-overflow:ellipsis}
#hud .flag.formationToken:hover span{white-space:normal}


#hud .flag.formationToken.condensed:not(:hover,:focus-visible,.pickedMark){
  background:#0b141ce8;box-shadow:0 0 0 1px #0e1925,inset 0 0 0 1.5px var(--role);
  width:21px;height:20px;min-height:20px;padding:0;line-height:20px;text-align:center;border-radius:4px;
  color:var(--role);font-weight:700;font-size:10px
}
#hud .flag.formationToken.condensed:not(:hover,:focus-visible,.pickedMark) span{display:none}
#hud .flag.formationToken.condensed:not(:hover,:focus-visible,.pickedMark):before{content:attr(data-short)}


#hud .dragDistance{position:fixed;pointer-events:none;z-index:99;padding:6px 10px;color:var(--a);font-weight:600;background:#0c141bf2}
#hud .dragDistance.invalid{color:#ffd29d}

#hud .meterEntry{background:#05091070;position:relative;display:flex;isolation:isolate;min-height:24px}
#hud .meterEntry:before{content:"";position:absolute;inset:0;z-index:-1;background:color-mix(in srgb,var(--c) 39%,transparent);transform-origin:left;transform:scaleX(var(--fill,0));transition:transform .14s linear}
#hud .meterEntry button:before{display:none}
#hud .meterEntry button{background:transparent}
#hud .meterEntry button:first-child{min-width:0;flex:1}
#hud .meterEntry span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .meterEntry .amount:hover,#hud .meter .total:hover{color:var(--a);background:#03111588}
#hud .meter .total{width:100%;min-height:25px;padding:0 12px 0 9px;gap:6px;justify-content:space-between}
#hud .meter .total .per{width:56px}
#hud .investigation{position:absolute;top:64px;right:min(330px,24vw);width:min(460px,66vw);height:min(562px,max(346px,100vh - 300px));max-width:98vw;max-height:calc(100vh - 68px);min-width:min(320px,98vw);min-height:min(269px,70vh);resize:both;display:flex;flex-direction:column;container:review / size;z-index:53;--veil:#080e15de;box-shadow:0 8px 36px #0005}
#hud .investigation .head{height:36px;flex-shrink:0;padding:0 4px;background:#a0e9df0c}
#hud .investigation .head b{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .investigation button,#hud .investigation select{min-height:28px;padding:0 8px;gap:7px;flex:none}
#hud .investigation button.close{font:22px "Segoe UI";height:32px;width:32px}
#hud .investigation .evBack,#hud .investigation .head button:not(.close){color:var(--dim)}
#hud .evBody{min-height:0;display:flex;flex:1;flex-direction:column;padding:4px 10px 0}
#hud .evBody img,#hud .evBody .missingArt,#hud .evGlyph{display:inline-grid;place-items:center;object-fit:cover;height:21px;width:21px;flex-shrink:0;vertical-align:middle}
#hud .evGlyph{font-size:17px;color:var(--dim)}
#hud .evBody b,#hud .evBody small,#hud .evLine>span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;min-width:0}
#hud .evBody small,#hud .evBody .evLine>span{color:#afbbc6;font-weight:400;font-size:12px}
#hud .evBody strong{font-weight:600;font-variant-numeric:tabular-nums}
#hud .evScroll{overflow:auto;scrollbar-width:thin;scrollbar-color:#ffffff30 transparent;min-height:0;flex:1;overscroll-behavior:contain}
#hud .evBody .evEmpty{margin:18px 8px;color:var(--dim);text-align:center}
#hud .evTools,#hud .evLine,#hud .evFilters,#hud .evFoot{display:flex;align-items:center;gap:6px;flex:none;min-height:33px}
#hud .evFoot{font-size:11px;justify-content:space-between;color:#b5c3cc;padding:0 6px 0 2px;min-height:28px}
#hud .investigation .evAccent{background:var(--a);color:#08241e;padding:0 15px}
#hud .evTools input,#hud .evTools select:first-child,#hud .evFilters select{width:0;flex:1;min-width:0;max-width:none}
#hud .evBody select,#hud .evBody input{background:#ffffff0b;height:29px;font:12px "Segoe UI";color:var(--ink);border:0;outline-offset:-1px;padding:0 6px}
#hud .evBody option{background:#11181c;color:var(--ink)}
#hud .evBody input{user-select:text;color-scheme:dark;background:#03090f80}
#hud .evBody input::placeholder{color:#b6c1ca}
#hud .evTools button[aria-pressed=true]{box-shadow:inset 0 -2px var(--a);background:#87e8da0f}
#hud .evScore strong{font-size:18px;color:var(--a)}
#hud .evScore b{color:#c3ccd4}
#hud .evScore button{color:var(--a)}
#hud .evBody .evRank{height:34px;width:100%;justify-content:start;padding:0 5px 0 8px;text-align:left;background-image:linear-gradient(to right,#69c7b629 var(--share),#ffffff04 var(--share));margin-bottom:1px}
#hud .evRank small{min-width:45px;text-align:right;font-size:11px}
#hud .evRank strong{min-width:64px;text-align:right}
#hud .evRank>span:last-child{color:#95afa9;font-size:16px}
#hud .evChart{margin:5px 0}
#hud .evBars{height:clamp(34px,10cqh,72px);display:flex;align-items:end;gap:1px;cursor:crosshair;background:linear-gradient(#0b101840,#0b101880)}
#hud .evBars i{background:#77cdc0b0;flex:1;pointer-events:none}
#hud .evBars i.active{background:#cbfff5}
#hud .evChart .evLine{min-height:20px;justify-content:space-between}
#hud .evChart .evLine span{font-size:11px}
#hud .evPad{position:relative}
#hud .evRow{position:absolute;left:0;right:0;display:flex;align-items:stretch;box-shadow:inset 0 -1px #ffffff0a}
#hud .evRow:hover{background:#ffffff08}
#hud .evBody .evTime{font:11px Consolas,monospace;color:#8fdacb;padding:0 5px}
#hud .evRow .evHit{min-width:0;flex:1;text-align:left;padding:0 5px;line-height:1.28}
#hud .evCopy{min-width:0;flex:1}
#hud .evCopy small,#hud .evNumbers small{font-size:11px}
#hud .evNumbers{text-align:right}
#hud .evNumbers small{margin-top:1px}
#hud .evLethal{color:#ffb5a6;gap:8px}
#hud .evLife{margin-bottom:2px}
#hud .evFields .evLine{justify-content:space-between;box-shadow:inset 0 -1px #ffffff0c;padding:0 4px}
#hud .evFields summary{cursor:pointer;color:var(--a);padding:10px 4px;font-size:12px}
#hud .evFields pre{user-select:text;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;background:#0004;padding:8px}
@container review (max-width:390px){
  #hud .evBody{padding:3px 6px 0}
  #hud .evRank .evCount{display:none}
  #hud .evBody .evTools,#hud .evBody .evLine{gap:3px}
  #hud .evBody button{padding-inline:5px}
  #hud .evBody .evTime{padding-inline:3px}
  #hud .evBody .evHit{gap:5px}
  #hud .evLethal b{max-width:45%}
  #hud .evFoot{font-size:10px}
}
@container review (max-height:360px){#hud .evChart{display:none}#hud .evBody .evFoot{min-height:22px}}
@media(max-width:980px){#hud .investigation:not(.undocked){right:8px;width:min(460px,94vw)}}
#hud .investigation .head button:not(.close){width:auto}
#hud .investigation .head b{line-height:1.16}
#hud .investigation .head b small{display:block;color:var(--dim);font-size:11px;font-weight:400;overflow:hidden;text-overflow:ellipsis}
#hud .investigation:not(.undocked){top:min(140px,16vh);height:min(550px,max(306px,84vh - 244px))}
#hud .investigation .evRank strong{color:var(--ink)}
#hud .meter:not(.undocked){bottom:240px}
@media(max-height:690px){#hud .investigation:not(.undocked){top:53px}}
@media(max-width:1210px){#hud .investigation:not(.undocked){right:8px;width:min(460px,94vw)}}
@media(min-width:1061px) and (max-width:1160px){#hud .bar>button{padding-inline:6px}}
#hud .investigation:not(.undocked){top:var(--review-y,60px);height:var(--review-h,360px)}
#hud:has(> .investigation:not([hidden]):not(.undocked)) .transport.autoHeight{--track-limit:max(96px,calc(100vh - 484px))}
#hud .tracks.wholeTracks:not(:has(.dragRow)){scroll-snap-type:y mandatory}
#hud .tracks.wholeTracks>div{scroll-snap-align:start}
#hud .investigation.undocked{height:var(--review-h,360px)}
#hud .investigation .evFilters select{overflow:hidden;text-overflow:ellipsis}
#hud .investigation .evFoot span{white-space:nowrap}
#hud .unitCard .unitPower{position:relative;width:100%;height:8px;min-height:8px;display:block;margin:0;padding:2px 0 3px;background:linear-gradient(transparent 2px,#ffffff20 2px 5px,transparent 5px)}
#hud .unitPower i{display:block;width:100%;height:3px;transform-origin:left;transition:transform .12s linear}
#hud .unitCard .unitPower.stale{opacity:.42}
#hud .unitCard .unitPower:hover{background:#ffffff30;opacity:1}
#hud .inspectView{min-height:0;flex:1;display:flex;flex-direction:column}
#hud .inspectTabs{gap:0;justify-content:space-between}
#hud .inspectTabs button{padding-inline:6px;flex:1}
#hud .inspectView .inspectBio{padding:0 3px;font-size:12px;gap:8px}
#hud .inspectView .inspectGear{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-content:start;gap:2px}
#hud .inspectSlot{display:flex;align-items:center;gap:8px;min-width:0;background:#ffffff06;padding:5px 6px;min-height:48px}
#hud .inspectSlot:hover,#hud .inspectTrait:hover{background:#ffffff12}
#hud .inspectSlot .emptySlot,#hud .inspectSlot img,#hud .inspectSlot .missingArt{display:grid;place-items:center;flex:none;width:30px;height:30px;background:#ffffff09;color:#88949d}
#hud .inspectSlot b{font-size:12px}
#hud .inspectSlot small{font-size:11px}
#hud .inspectSlot .enchant{color:#a7cdaf}
#hud .inspectSection{padding:6px 5px;position:sticky;top:0;z-index:1;background:#1a242bf5;color:var(--a);font-weight:600;font-size:12px}
#hud .inspectTrait{padding:2px 8px;box-shadow:inset 0 -1px #ffffff0a;font-size:12px}
#hud .inspectTrait strong{color:var(--dim)}
#hud .inspectView .inspectCD{gap:3px;box-shadow:inset 0 -1px #ffffff0a;min-height:41px}
#hud .inspectCD strong{min-width:48px;text-align:right;font-size:12px;color:#c2d5dd}
#hud .inspectCD button{font-size:11px;padding-inline:5px}
#hud .inspectCD .inspectAbility{height:40px;flex:1;min-width:0;justify-content:start;padding:0 5px;text-align:left;font-size:12px}
#hud .inspectAbility img{width:24px;height:24px}
#hud .inspectCD .evCopy small{font-size:11px}
#hud .inspectView .powerTotals{display:grid;grid-template-columns:repeat(4,1fr);padding:4px 2px 6px 4px;box-shadow:inset 0 -1px #ffffff12}
#hud .powerTotals small{font-size:11px}
#hud .inspectView .powerChart{height:clamp(54px,20cqh,130px);flex:none;position:relative;background:#05090c65;cursor:crosshair;overflow:hidden}
#hud .powerChart canvas{width:100%;height:100%}
#hud .powerChart i{position:absolute;width:1px;top:0;bottom:0;background:var(--ink);opacity:.85}
#hud .inspectView>.evLine>select{min-width:0;max-width:48%;flex:0 1 auto}
#hud .inspectView .evFoot{min-height:22px;gap:3px}
@container review (max-width:390px){
  #hud .inspectTabs button{padding:0 3px;font-size:11px}
  #hud .inspectView .inspectGear{grid-template-columns:1fr}
  #hud .inspectBio small{font-size:11px}
  #hud .inspectView .evLine>span{font-size:11px}
  #hud .inspectView .evFoot{font-size:10px}
  #hud .inspectCD strong{min-width:38px;font-size:11px}
}
@container review (min-width:610px){#hud .inspectView .inspectGear{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container review (max-height:335px){#hud .inspectView .powerChart{height:37px}#hud .inspectView .powerTotals{padding:1px 3px}#hud .inspectView .evFoot{min-height:17px}}
#hud .plateLayer{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2}
#hud.overhead:not(.presenting) .plateLayer{display:none}
#hud.presenting .plateLayer{z-index:8}
#hud .settings :is(.enemyPlates,.friendlyPlates,.toggleNumbers):before{content:"";width:8px;height:8px;border:1px solid #728190;box-sizing:border-box}
#hud .settings :is(.enemyPlates,.friendlyPlates,.toggleNumbers)[aria-pressed=true]:before{background:var(--a);border-color:var(--a)}
#hud .settings :is(.enemyPlates,.friendlyPlates,.toggleNumbers) span{color:var(--dim);font-weight:500}
#hud .actorPlate{position:absolute;left:0;top:0;display:flex;flex-direction:column;justify-content:flex-end;color:#fff;text-align:left;font:600 13px/1 "Segoe UI",sans-serif;font-variant-numeric:tabular-nums;text-shadow:0 1px 2px #000,0 0 3px #000,0 0 5px #03060a;isolation:isolate;--rail-h:4px}
#hud .actorPlate .leader{position:absolute;z-index:-1;top:100%;left:50%;width:1px;height:1px;transform-origin:left center;background:white;opacity:.34}
#hud .plateHP,#hud .plateCast{box-sizing:border-box;position:relative;display:flex;align-items:center;gap:4px;flex-shrink:0;height:26px;padding:0 0 6px}
#hud .actorPlate.major .plateHP{padding-inline:6px;background:#0b0f16bf}
#hud .actorPlate.ally.major .plateHP b{color:var(--unit)}
#hud .plateHP:before,#hud .plateHP>i{content:"";position:absolute;inset:auto 0 0;height:var(--rail-h);background:#12171deb;box-shadow:0 0 0 1px #080c10b8}
#hud .actorPlate .plateHP>i{background:var(--unit);transform-origin:left;box-shadow:none}
#hud .plateHP b,#hud .plateCast span{font-weight:600;min-width:0;flex:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .plateValue,#hud .plateCast small{font-size:11px;font-weight:600;flex:none;color:#f0f3f5}
#hud .actorPlate:is(.chosen,.focused,.over){z-index:3}
#hud .actorPlate:is(.major,.chosen,.focused){--rail-h:5px}
#hud .actorPlate:is(.chosen,.focused):not(.plain) .plateHP:after{content:"";position:absolute;inset:auto -3px 0;height:var(--rail-h);border-inline:2px solid white}
#hud .actorPlate.focused .plateHP:after{border-color:#f8dca0}
#hud .actorPlate.over .plateHP>i{background:#ffdfdc}
#hud .actorPlate .plateMark{align-self:center;position:relative;width:32px;height:34px;flex:none;display:flex;justify-content:center;filter:drop-shadow(0 1px 2px #000)}
#hud .actorPlate .plateMark i.raidMark{width:28px;height:28px;display:block;filter:drop-shadow(0 0 5px color-mix(in srgb,var(--tone) 55%,transparent))}
#hud .plateMark:after{content:"";position:absolute;bottom:2px;left:12px;border-top:4px solid var(--tone);border-inline:4px solid transparent}
#hud .plateCast{--unit:#815aaa;height:21px;margin-top:1px;padding:0 5px 0 26px;background:#100e18eb;font-size:12px;isolation:isolate}
#hud .plateCast i{position:absolute;inset:0 0 0 21px;background:var(--unit);transform-origin:left;z-index:-1;box-shadow:inset -1px 0 #ffffff9e}
#hud .channel .plateCast{--unit:#317e94}
#hud .stopped .plateCast{--unit:#ba4656;background:#46171ff5}
#hud .plateCast img,#hud .plateCast .missingArt{position:absolute;width:21px;height:21px;left:0;top:0;object-fit:cover}
#hud .recordedTargets button.targetList{flex:1;align-items:flex-start;justify-content:center;flex-direction:column;gap:1px;padding:0 3px;overflow:hidden}
#hud .targetList small{font-size:11px;color:var(--dim);padding-left:12px}
#hud .recordedTargets button.copyTargets{color:var(--a);font-size:11px;padding:0 4px}
#hud .recordedTargets .objectName{display:flex;align-items:center;gap:6px}
#hud .recordedTargets button.targetSpan{position:absolute;top:3px;height:calc(100% - 6px);min-height:0;min-width:2px;justify-content:flex-start;padding:0 5px;overflow:hidden;background:color-mix(in srgb,var(--tone) 18%,#151c25);box-shadow:inset 2px 0 var(--tone)}
#hud .recordedTargets .layerHead button.targetSpan{padding:0;background:color-mix(in srgb,var(--tone) 39%,#151c25);border-block:1px solid #131c22}
#hud .recordedTargets button.targetSpan:hover{background:color-mix(in srgb,var(--tone) 54%,#151c25)}
#hud .targetSpan i.raidMark{flex:none;width:20px;height:20px;display:block}
#hud .plateBuffs{display:flex;gap:2px;height:23px}
#hud .plateBuffs:empty{display:none}
#hud .plateAura{position:relative;width:20px;height:20px;box-shadow:0 0 0 1px #07090caa}
#hud .plateAura img,#hud .plateAura .missingArt{display:block;width:100%;height:100%;object-fit:cover}
#hud .plateAura:after{content:"";position:absolute;inset:0;background:conic-gradient(#020306ac var(--elapsed),transparent 0)}
#hud .plateAura.harmful:after{border-bottom:1px solid #ee9d98}
#hud .plateAura small,#hud .plateAura b{position:absolute;z-index:1;font-size:10px;font-weight:700;line-height:11px;bottom:0;left:1px;color:white}
#hud .plateAura b{inset:-1px -1px auto auto;color:#ffdc73}
#hud .framePortrait{display:block;width:24px;height:24px;flex-shrink:0;object-fit:contain}
#hud .toolbar .follow span{max-width:105px;overflow:hidden;text-overflow:ellipsis}
#hud .evFields button.enemyLink{flex-shrink:1;justify-content:start;display:block;min-width:0;overflow:hidden;text-overflow:ellipsis}
#hud .unitTop .unitName{min-width:0;gap:4px}
#hud .unitName span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .unitName strong{flex:none;color:#fff;font-variant-numeric:tabular-nums}
#hud .bookmarkPair{display:flex;align-items:center}
#hud .toolbar .markNow{padding:0 3px 0 6px;color:#edce8f}
#hud .toolbar .markNow svg{width:18px;height:18px}
#hud .toolbar .markList{padding:0 4px;color:#9eafbf}
#hud .markList.hasMarks,#hud .markList[aria-pressed=true]{color:#ffdc94}
#hud .markList.saveError{color:#ff817a}
#hud .bookmarkTicks,#hud .overviewMarks{position:absolute;inset:0;pointer-events:none;z-index:5}
#hud .bookmarkTicks .bookmarkTick{pointer-events:auto;position:absolute;top:-3px;transform:translateX(-50%);height:15px;min-height:0;width:16px;padding:0;cursor:grab;touch-action:none;font-size:10px;font-weight:700;background:#f3cb81;color:#171514;clip-path:polygon(10% 0,90% 0,90% 72%,50% 100%,10% 72%);padding-bottom:3px}
#hud .bookmarkTicks .bookmarkTick:empty{width:12px}
#hud .bookmarkTicks .bookmarkTick:hover,#hud .bookmarkTicks .bookmarkTick:focus-visible{background:#ffeba6;color:#171514}
#hud .overviewMarks i{position:absolute;top:0;width:3px;height:7px;box-shadow:0 0 2px #000;background:#ffda8b}
#hud .notebook{display:flex;flex-direction:column;position:absolute;right:min(20vw,302px);top:56px;width:min(368px,95vw);max-width:97vw;min-width:min(310px,95vw);height:min(384px,58vh);max-height:calc(100vh - 60px);min-height:min(265px,64vh);resize:both;z-index:53;--veil:#090f16e8;box-shadow:0 10px 24px #0005}
#hud .notebook .head{height:36px;flex-shrink:0;padding:0 4px;background:#a0e9df0c}
#hud .notebook .close{font:22px "Segoe UI";height:32px;width:32px}
#hud .notebook .sub{margin-left:5px;font-weight:400}
#hud .notebook .bookItems{flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:0 7px 5px}
#hud .bookBar,#hud .bookRow,#hud .bookActions,#hud .bookFoot,#hud .bookFiles>div{display:flex;align-items:center}
#hud .bookBar{margin:6px;gap:4px}
#hud .bookBar button{background:#9cded813;flex:1;color:#a6eee0}
#hud .bookFiles{padding:6px 12px;color:#c5d0dc}
#hud .bookFiles button{padding:0 8px 0 0;color:var(--a)}
#hud .bookEmpty{color:var(--dim);line-height:1.55;padding:20px 10px}
#hud .bookChapter{font-size:11px;color:#a1afbf;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:8px 5px 3px}
#hud .bookChapter.here{color:#96e6d7}
#hud .bookRow{background:#b4d2ec09;min-height:36px;margin-top:2px}
#hud .bookRow button,#hud .bookActions button{padding:0 6px}
#hud .bookRow .goMark{flex:1;min-width:0;justify-content:flex-start;min-height:36px}
#hud .bookRow time{font:12px Consolas,monospace;color:#f1ce8b}
#hud .bookRow b{font-weight:600;overflow:hidden;text-overflow:ellipsis}
#hud .bookRow .restoreMark{color:#a7e6db}
#hud .editMark,#hud .bookFoot{color:var(--dim)}
#hud .bookRow.editing,#hud .bookDetail{background:#95b9de16}
#hud .bookDetail{padding:0 6px 3px}
#hud .markNote{box-sizing:border-box;font:13px "Segoe UI";color:white;background:#060a11b8;width:100%;height:34px;padding:0 7px;border:0}
#hud .bookActions .deleteMark,#hud .bookFoot .unsaved{color:#ffaba2}
#hud .bookFoot{min-height:32px;gap:4px;padding:0 10px;font-size:11.5px}
#hud .bookFoot>span{flex:1}
#hud .markToast{position:absolute;left:50%;top:56px;z-index:59;transform:translateX(-50%);min-height:34px;padding:0 14px;color:#ffdd9e;background:#0d141bf2}
@container timeline (max-width:860px){#hud .toolbar .reset,#hud .toolbar .follow{display:none}#hud .toolbar .range{padding-inline:3px}}
@container timeline (max-width:700px){#hud .toolbar .clockpair{min-width:74px}#hud .toolbar .markNow{padding-inline:2px}#hud .toolbar .markList{padding-inline:2px}#hud .toolbar .range{font-size:11px}#hud .toolbar .reference{padding-inline:3px}}
#hud .timeRow{position:relative}
#hud .timeRow .bookmarkTicks{left:var(--rail)}
#hud .lifeTip{width:max-content;max-width:min(440px,calc(100vw - 16px));white-space:pre-wrap;z-index:10}
#hud .lifeTip canvas{flex:none}
#hud .lifeTip span{min-width:0;overflow-wrap:break-word}
#hud.overhead .notebook:not(.undocked){top:106px;right:16px;max-height:calc(100vh - 124px)}
#hud.overhead.planning .notebook:not(.undocked){top:145px;max-height:calc(100vh - 157px)}
@media(max-width:980px){
  #hud.overhead .mapTools:not(.undocked){top:48px;left:auto;right:9px;transform:none}
  #hud.overhead.planning .mapTools:not(.undocked){top:93px}
  #hud.overhead .group:not(.undocked){top:91px}
  #hud.overhead .subjects{top:365px}
  #hud.overhead.planning .group:not(.undocked){top:137px}
  #hud.overhead.planning .subjects{top:410px}
  #hud.overhead .map.big:not(.undocked){top:91px!important}
  #hud.overhead.planning .map.big:not(.undocked){top:137px!important}
  #hud.overhead .notebook:not(.undocked){top:134px;max-height:calc(100vh - 150px)}
  #hud.overhead.planning .notebook:not(.undocked){top:178px;max-height:calc(100vh - 195px)}
}
#hud .toolbar .elapsed{font:600 16px Consolas,monospace;padding:0 2px;letter-spacing:0}
#hud .toolbar .elapsed:hover,#hud .toolbar .elapsed[aria-expanded=true]{color:var(--a)}
#hud .toolbar .loopRange,#hud .toolbar .clearRange{padding:0 4px;min-width:24px}
#hud .toolbar .loopRange[aria-pressed=true]{color:#87e8da;background:#31766766}
#hud .toolbar:has(.loopRange:not([hidden])){gap:3px}
#hud .playTools{position:absolute;width:min(322px,97vw);padding:9px;display:grid;gap:6px;--veil:#080e15f2;z-index:93;box-shadow:0 6px 26px #0006;animation:lift .15s ease-out}
#hud .playTools>div{display:flex;align-items:center;gap:4px}
#hud .playTools .stepLine button{flex:1;padding:0 6px;background:#a0bfda11}
#hud .playTools button:hover{background:#a7d8f12b}
#hud .playTools input{width:0;flex:1;height:32px;background:#0005;font:14px Consolas,monospace;padding:0 6px;border:0;color:#fff}
#hud .playTools small{color:var(--dim);padding:1px 5px}
#hud .playTools .goTime{color:var(--a)}
#hud .playTools .recordDetail{color:var(--a);font-size:12px;white-space:normal;text-align:left;justify-content:flex-start;background:#a4ecdc0d;padding:6px}
#hud .recordDetail img{height:25px;width:25px}
#hud .timeGap{position:fixed;top:8%;left:50%;transform:translateX(-50%);z-index:95;padding:9px 14px;pointer-events:none;color:#ffdca5}
@container timeline (max-width:1020px){#hud .toolbar:has(.loopRange:not([hidden])) .follow{display:none}}
@container timeline (max-width:740px){#hud .toolbar .elapsed{font-size:13px}#hud .toolbar:has(.loopRange:not([hidden])){gap:0}#hud .toolbar .range{padding:0 2px}#hud .toolbar .loopRange,#hud .toolbar .clearRange{padding:0 2px}}
#hud .runRow .backToTime{justify-content:flex-start;min-height:24px;padding-left:9px;color:var(--a);font-size:12px}
#hud .timeRow .timelineZoom .fit{padding-inline:3px}
#hud .evScore .compareAction{background:#87e8da15}
#hud .pairPage{--left:#93e5d7;--right:#efbc88}
#hud .pairPage,#hud .pairContent{display:flex;flex-direction:column;flex:1;min-height:0}
#hud .pairControls,#hud .pairOptions,#hud .pairSide,#hud .pairReadout,#hud .pairName{display:flex;align-items:center;gap:4px;min-width:0}
#hud .pairControls,#hud .pairOptions{padding-block:3px;flex-shrink:0}
#hud .pairPage select{flex:1;min-width:0;text-overflow:ellipsis;width:0;padding:0 3px}
#hud .pairPage button{padding:0 5px}
#hud .pairControls select+select,#hud .pairControls img+select{flex:1.55}
#hud .pairControls small{flex:1}
#hud .pairControls button{color:var(--dim);text-decoration:line-through}
#hud .pairControls button.pairFile{color:var(--ink);text-decoration:none}
#hud .pairControls button[aria-pressed=true]{color:var(--a);background:#87e8da0e;text-decoration:none}
#hud .pairPage .left{color:var(--left)}
#hud .pairPage .right{color:var(--right)}
#hud .pairSide{padding:2px 3px;display:grid;grid-template-columns:42px minmax(0,1fr) 91px 58px}
#hud .pairSide.left{background:#75e3d211}
#hud .pairSide.right{background:#ffb4770e}
#hud .pairSide select{width:100%;color:var(--ink);background:#0b0c0e42;font-weight:600}
#hud .pairSide .pairSum{font-size:14px;justify-content:end;font-variant-numeric:tabular-nums;padding-inline:1px}
#hud .pairSide .pairTime{grid-column:2/5;justify-content:start;padding:0;font:11px Consolas,monospace;min-height:15px;color:#b8c2c7}
#hud .pairSide .pairRate{text-align:right;font-size:11px}
#hud .pairPlot{margin:4px 1px 0}
#hud .pairBins{display:flex;height:clamp(50px,16cqh,144px);background:linear-gradient(to bottom,#0b1319aa 49%,#69707a99 49%,#69707a99 51%,#0b1319aa 51%);cursor:crosshair;touch-action:none}
#hud .pairBins>div{flex:1;position:relative}
#hud .pairBins>div.highlight{background:#ffffff24}
#hud .pairBins i{position:absolute;left:0;right:min(1px,10%);background:currentColor;opacity:.82}
#hud .pairBins .left{bottom:51%}
#hud .pairBins .right{top:51%}
#hud .pairBins .highlight i{opacity:1}
#hud .pairReadout{justify-content:space-between;font-size:11px;color:#b7c5d0;height:19px;white-space:nowrap;overflow:hidden}
#hud .pairOptions select{max-width:128px}
#hud .pairOptions button{background:#bedafa0c}
#hud .pairMeta{margin-left:auto;font-size:11px;color:#c3cfd5;white-space:nowrap}
#hud .pairRow{display:grid;grid-template-columns:minmax(0,1fr) repeat(3,minmax(0,20%));align-items:center;gap:2px;font-size:12px;min-height:31px;box-shadow:inset 0 -1px #ffffff08}
#hud .pairRow .pairName{padding-left:2px;gap:6px;color:var(--ink)}
#hud .pairRow button,#hud .pairRow>span{text-align:right;justify-content:end;padding:0 4px;min-width:0;white-space:nowrap;overflow:hidden}
#hud .pairRow button.left{--shade:#93e5d71c}
#hud .pairRow button.right{--shade:#efbc881c}
#hud .pairRow button{background-image:linear-gradient(to left,var(--shade) var(--amount),transparent var(--amount));font-size:12px}
#hud .pairRow button:hover{background:#ffffff1a}
#hud .pairLabels{font-size:11px;color:var(--dim);min-height:20px}
#hud .pairLabels>span:first-child{text-align:left}
#hud .pairRaw{white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;font:12px Consolas,monospace}
@container review (min-width:470px){
  #hud .pairSide{grid-template-columns:42px minmax(0,1fr) 84px 56px 160px}
  #hud .pairSide .pairTime{grid-column:5/6;justify-content:center}
}
@container review (max-width:396px){
  #hud .pairRow button,#hud .pairRow>span{font-size:11px;padding:0 1px}
  #hud .pairRow{grid-template-columns:minmax(0,1fr) repeat(3,21%)}
  #hud .pairSide{grid-template-columns:37px minmax(0,1fr) 75px 48px;gap:2px}
  #hud .pairSide .pairSum{font-size:12px}
  #hud .pairSide select{font-size:11px}
  #hud .pairRow .pairName{gap:3px;font-size:11px}
  #hud .pairName img,#hud .pairName .missingArt{width:16px;height:16px}
}
@container review (max-height:400px){
  #hud .pairPage button,#hud .pairPage select{min-height:23px;height:23px}
  #hud .pairSide .pairTime{min-height:12px;height:12px}
  #hud .pairSide{row-gap:0}
  #hud .pairBins{height:36px}
  #hud .pairReadout{height:16px}
}
@container review (max-height:318px){
  #hud .pairPlot{display:none}
}
#hud .investigation:has(.pairPage):not(.undocked){top:min(55px,var(--review-y));height:calc(var(--review-h,360px) + max(0px,var(--review-y,60px) - 55px))}
#hud .meter .addMeter{color:var(--a);font-size:19px;width:25px;min-width:22px}
#hud .meter .head select{min-width:0}
#hud .meter .head .close{flex-shrink:0}
#hud .meter:not(.undocked){bottom:var(--meter-base,240px);height:min(232px,var(--meter-height,100vh))}
@media(max-height:820px){#hud .meter:not(.undocked){height:min(156px,var(--meter-height,100vh))}}
#hud .secondMeter:not(.undocked){bottom:calc(var(--meter-base,240px) + var(--meter-offset,0px));right:var(--meter-edge,322px)}
#hud .meter .metric{flex:1;max-width:none;width:0}
#hud .meter .head .scope{max-width:33%}
#hud .investigation:not(.undocked){right:clamp(min(330px,24vw),var(--meter-inset,0px),max(0px,100vw - 476px))}
#hud .roster button.affected{box-shadow:inset 0 0 0 2px #ffd288}
#hud .evBody .auraChoice{background:#ffffff04}
#hud .evBody .auraChoice:hover{background:#ffffff14}
#hud .evBody .auraChoice .auraId{font-size:10px;color:#879499;text-align:left}
#hud .auraBar select,#hud .auraQuery select{min-width:0;width:0;flex:1}
#hud .evBody .auraLine{min-height:27px}
#hud .auraLine button,#hud .auraRow .auraAdd,#hud .auraQuery .auraValue{color:var(--a)}
#hud .auraList{position:relative}
#hud .auraRow{display:grid;grid-template-columns:32% auto 60px 27px;align-items:center;min-height:34px;background:#ffffff03;margin-bottom:1px}
#hud .auraRow.focused{background:#ffffff0b}
#hud .auraRow.on{background:#ffca740c;box-shadow:inset 2px 0 #f4c888}
#hud .auraRow button{min-width:0;padding:0 4px;gap:3px}
#hud .auraRow .auraWho{justify-content:start;padding-left:7px}
#hud .auraWho small{flex-shrink:0}
#hud .auraStrip{height:16px;position:relative;background:#b1d0dd0c;cursor:crosshair;overflow:hidden}
#hud .auraStrip i,#hud .auraStrip:after{position:absolute;top:3px;bottom:3px;min-width:1px;pointer-events:none}
#hud .auraStrip .possible{background:repeating-linear-gradient(120deg,#d9ba874f 0 2px,transparent 2px 4px)}
#hud .auraStrip .known{background:#76c3b4}
#hud .auraStrip:after{content:"";top:0;bottom:0;background:#ffe4a0;left:var(--now);width:1px}
#hud .auraStrip:hover{background:#b1d0dd20}
#hud .auraAmount{justify-content:end;font-variant-numeric:tabular-nums}
#hud .auraRow .auraAdd{font-size:17px}
#hud .auraNotes{font-size:12px;color:#c1cdd5;margin:6px 4px}
#hud .evBody .auraDetails{min-width:0;flex:1;text-align:left;justify-content:start}
#hud .auraHistory .outside{opacity:.68}
#hud .auraHistory .evLine{box-shadow:inset 0 -1px #ffffff08}
#hud .auraQuery{padding-top:4px;box-shadow:inset 0 1px #ffffff12}
#hud .auraQuery .auraValue{font-weight:600;background:#83dbc911}
#hud .auraList~.evFoot span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis}
@container review (max-width:380px){
  #hud .auraQuery>small,#hud .auraChoice .auraId{display:none}
  #hud .auraRow{grid-template-columns:35% auto 52px 25px}
  #hud .auraRow button{font-size:11px}
  #hud .auraBar select,#hud .auraQuery select{font-size:11px;padding-inline:2px}
  #hud .investigation .head button:not(.close){padding:0 4px}
}
#hud .casting.channeling i{background:linear-gradient(90deg,#226a73,#429384 96%,#c9fff1);box-shadow:1px 0 5px #84ffec72}
#hud .casting.cut i{background:#a84640;box-shadow:none}
#hud .casting.cut small{display:none}
#hud .casting span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
#hud .tracks>div[data-type=channel]{--tint:#81ddce}
#hud .momentLane[data-mode=channel] button{background:linear-gradient(to right,#46b9ad33 var(--span),#111a2280 var(--span))}
#hud .momentLane[data-mode=channel] i{background:#71ddcd}
#hud .evBody .castFilters select:nth-child(2){width:29%;max-width:118px}
#hud .castDetail .castStep{min-width:0;flex:1;text-align:left;min-height:44px;line-height:1.28}
#hud .castDetail .evLine{box-shadow:inset 0 -1px #ffffff0b}
#hud .castNote{margin:5px 8px;color:#bfccd5;font-size:12px}
#hud .castDetail .castHits{color:var(--a);white-space:normal;text-align:left}
#hud .castFoot span{min-width:0;overflow:hidden;text-overflow:ellipsis}
#hud .evNumbers.kicked strong{color:#ffb299}
#hud .evNumbers.cleansed strong{color:#8de3cd}
#hud .castFilters~.evList strong{font-size:12px}
#hud .evBody:has(.castDetail) .evTools{flex-wrap:wrap;gap:3px;padding:3px 0}
@container review (max-width:390px){
 #hud .castFilters~.evList .evHit img,#hud .castFilters~.evList .evHit .missingArt{width:17px;height:17px}
 #hud .castFilters~.evList .evNumbers{max-width:78px}
 #hud .castFilters~.evList .evNumbers strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 #hud .investigation .head{gap:2px}
 #hud .evBody .castTabs button,#hud .evBody:has(.castDetail) .evTools button{font-size:11px;padding-inline:4px}
}
#hud .momentLane button.stopped{color:#ffb5a6}
#hud .momentLane button.stopped::after{content:"×";position:absolute;left:17px;top:15px;width:13px;height:13px;color:white;background:#9c3938;font:700 14px/12px "Segoe UI";text-align:center}
#hud .momentLane[data-mode] i.stopped{background:#ff9484}
#hud .momentLane[data-mode=channel] button:hover{background:#6688a58a}
#hud .timingBody :is(.selectBoundary,.endRule,.endOptions){display:flex;align-items:center;justify-content:space-between;margin-top:8px;gap:4px}
#hud .timingBody :is(.description,.endDescription){flex:1;display:flex;align-items:center;gap:8px;line-height:1.28;overflow-wrap:anywhere;min-width:0;font-size:13px;font-weight:600}
#hud .timingBody :is(.description,.endDescription) img{height:28px;width:28px;flex:none}
#hud .timingBody :is(.chosen,.endRule) button{padding-inline:6px;flex:none}
#hud .timingBody .natural{font-size:18px}
#hud .timingBody .endRule{padding-top:7px;box-shadow:inset 0 1px #ffffff12}
#hud .timingBody .endOptions button{font-size:12px;padding:4px 6px;color:var(--a);background:#8ad9cf0e}
#hud .timingBody .endOptions button:hover,#hud .timingBody .endOptions button[aria-pressed=true]{background:#8ad9cf23}
#hud .timingBody .matches button{display:block;white-space:nowrap;line-height:1.4;font-variant-numeric:tabular-nums}
#hud .timingBody .matches small{overflow:hidden;text-overflow:ellipsis}
#hud .timingBody .explain small{margin-top:4px;line-height:1.35;color:#e3c697}
#hud .timingBody .selectBoundary strong{font-size:12px;font-weight:500;color:#bcd9da}
#hud .clips .ruleSpan{padding-inline:10px}
#hud .ruleEdge{position:absolute;inset:0 auto 0 0;width:8px;touch-action:none;cursor:ew-resize}
#hud .ruleEdge.end{left:auto;right:0}
#hud .ruleSpan:hover .ruleEdge{background:linear-gradient(#bffdf5,#bffdf5) center / 2px 15px no-repeat}
#hud .ruleSpan .ruleEdge:hover{background-color:#92ffee33}
@container (max-width:22px){#hud .ruleEdge{display:none}}
#hud .timingEditor{max-height:calc(100vh - 155px);min-width:min(310px,92vw);min-height:min(190px,42vh);max-width:96vw;resize:both}
#hud .timingEditor .head{position:sticky;top:0;z-index:1;background:#121d24}
#hud .timingEditor .params{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:2px 8px;align-items:end}
#hud .timingEditor .params input{margin:4px 0;padding:5px 7px}
#hud .timingEditor .bottom{position:sticky;bottom:0;background:#0c141bf5;padding:6px 3px;margin:6px -3px -6px}
@media (max-height:740px){
 #hud .timingEditor:not(.undocked){top:98px;right:12px;max-height:calc(100vh - 196px)}
 #hud .timingEditor .matches{max-height:13vh}
 #hud .timingBody .explain{margin:6px 0}
}
#hud .clips .ruleSpan{padding-inline:0;gap:4px}
#hud .clips .ruleSpan>span:first-child{margin-inline:9px}
#hud .clips .ruleSpan>i:first-child:not(.ruleEdge){margin-left:8px}
#hud .units.council{--columns:1;display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));align-items:start;gap:5px;width:min(280px,44vw)}
#hud .council .bossFrame:not(.undocked){width:100%;container-type:inline-size}
#hud .council .unitName{max-width:none}
#hud .unitCard .unitTop .unitName span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .council .bossFrame .unitTop>b{margin-left:auto}
@container (max-width:293px){
 #hud .council .unitCard .featured{width:24px}
 #hud .council .unitCard .featured>span:not(.missingArt){display:none}
}
@container (max-width:224px){
 #hud .council .spellLine{gap:2px}
 #hud .council .unitCard .auraIcon,#hud .council .unitCard .auraIcon img{width:21px;height:21px;min-width:21px}
 #hud .council .unitTop .unitName{font-size:12px}
}
#hud.overhead .units.council{display:none}
#hud .timingBody .destination{display:flex;align-items:center;color:var(--dim);gap:10px;font-size:12px;margin:0 0 7px}
#hud .timingBody .destination select{flex:1;min-width:0;max-width:none;background:#ffffff0b}
#hud .evBody button.sendPlan{background:#78dac117;color:var(--a)}
#hud .evBody button.sendPlan:hover{background:#78dac133}
#hud .units.council{grid-auto-rows:minmax(72px,auto)}
#hud .bossEffects{display:none}
#hud.planning .council .bossFrame:not(.undocked){padding:3px 5px 4px;overflow-x:hidden}
#hud.planning .council .bossFrame:not(.undocked) .unitTop{gap:2px;margin-bottom:1px}
#hud.planning .council .bossFrame:not(.undocked) .bossEffects{display:grid;place-items:center;min-width:21px;padding:0;color:var(--a)}
#hud.planning .council .bossEffects svg{transition:transform .14s ease}
#hud.planning .council .showEffects .bossEffects svg{transform:rotate(180deg)}
#hud.planning .council .bossFrame:not(.undocked,.showEffects) .spellLine{display:none}
#hud.planning .council .unitTop b{font-size:11px;font-variant-numeric:tabular-nums}
#hud.planning .units.council{grid-auto-rows:minmax(32px,auto)}
@media(min-width:886px){
 #hud .units.council{--columns:min(2,var(--boss-count));left:calc(var(--raid-width,260px) + 24px);right:204px;width:min(calc(100vw - var(--raid-width,260px) - 228px),calc(var(--columns) * 319px - 5px));min-width:0}
 #hud.planning .units.council{--columns:min(2,var(--boss-count));width:min(calc(100vw - 488px),calc(var(--columns) * 256px - 5px))}
}
@media(min-width:1100px){#hud.planning .units.council{--columns:min(3,var(--boss-count))}}
@media(min-width:1210px){#hud .units.council{--columns:min(3,var(--boss-count))}}
@media(min-width:1320px){#hud.planning .units.council{--columns:min(4,var(--boss-count))}}
@media(min-width:1480px){#hud .units.council{--columns:min(4,var(--boss-count))}}
@media(min-width:1520px){#hud.planning .units.council{--columns:min(5,var(--boss-count))}}
@media(min-width:1740px){#hud .units.council{--columns:min(5,var(--boss-count))}}
@media(max-height:670px){
 #hud.planning .map:not(.big,.undocked){top:103px;right:12px;left:auto;bottom:auto}
}
#hud .layers .timing{display:flex;align-items:center;justify-content:flex-start;gap:4px;line-height:1.15}
#hud .layers .timing:has(img,.missingArt):before{display:none}
#hud .layers .timing :is(img,.missingArt){width:17px;height:17px;flex-shrink:0;object-fit:cover}
#hud .layers .timing>span:not(.missingArt){overflow:hidden;text-overflow:ellipsis;min-width:0}
#hud .formationTool,#hud .formationTool.raised{position:absolute;top:106px;left:clamp(10px,20vw,275px);z-index:79;width:min(263px,94vw);min-width:min(238px,90vw);max-width:96vw;max-height:calc(100vh - 112px);background:#091118e8;box-shadow:0 12px 32px #0006;overflow:auto;resize:horizontal;animation:lift .13s ease-out}
#hud .formationTool .head{height:34px;padding:0 4px;display:flex;align-items:center;gap:6px;background:#a0e9df0c}
#hud .formationTool .close{font-size:20px;min-width:32px}
#hud .formationTool :is(.shapes,.dimensions,.formationFoot){display:flex;gap:6px;margin:10px 12px;align-items:center}
#hud .shapes button{flex:1;flex-direction:column;gap:2px;min-height:51px;background:#9babbd12;color:var(--dim)}
#hud .shapes button:hover{background:#ffffff1a}
#hud .shapes button[aria-pressed=true]{background:#87e8da24;color:var(--a);box-shadow:inset 0 -2px var(--a)}
#hud .shapes svg{width:30px;height:22px;fill:currentColor}
#hud .shapes svg path{fill:none;stroke:currentColor;stroke-width:1.5}
#hud .shapes svg circle{r:2.6px}
#hud .formationTool label{flex:1;min-width:0;font-size:12px;color:var(--dim)}
#hud .formationTool input{display:block;width:100%;margin-top:4px;padding:5px 6px;background:#ffffff11;color:var(--ink);border:0;font:600 14px "Segoe UI";color-scheme:dark;box-sizing:border-box}
#hud .formationTool small{display:block;color:#bbc8d3;margin:10px 12px;line-height:1.45;font-size:12px}
#hud .formationTool small.invalid{color:#ffd395}
#hud .formationFoot{justify-content:space-between}
#hud .formationFoot output{font-size:12px;color:var(--dim)}
#hud .formationFoot button{color:#0a1a1c;background:var(--a)}
#hud .formationFoot button:hover{background:#adfff0}
#hud .formationPreview{position:absolute;inset:0;pointer-events:none;z-index:16;overflow:hidden}
#hud .formationPreview svg{width:100%;height:100%;stroke:#b7fff5;stroke-dasharray:4 4;fill:none;stroke-width:1.7;filter:drop-shadow(0 1px 2px #07131d)}
#hud .formationPreview :is(span,button){position:absolute;left:0;top:0;display:grid;place-items:center;box-sizing:border-box}
#hud .formationPreview span{width:21px;height:21px;color:#0a1a1c;background:var(--a);font-size:11px;font-weight:700;box-shadow:0 0 0 1.5px #0f282c,0 2px 6px #0007;border-radius:50%}
#hud .formationPreview button{pointer-events:auto;touch-action:none;width:36px;height:36px;padding:0;cursor:grab;background:transparent;z-index:1}
#hud .formationPreview button:active{cursor:grabbing}
#hud .formationPreview button:before{content:"";width:26px;height:26px;border-radius:50%;box-shadow:0 0 0 1.5px #fff,0 0 0 3px #0b151cbf;background:#0b151c44}
#hud .formationPreview button.aim:before{width:23px;height:23px;transform:rotate(45deg);border-radius:1px}
#hud .formationPreview button:hover:before{background:#ffffff24;box-shadow:0 0 0 2px var(--a),0 0 0 4px #0b151cbf}
#hud .formationPreview.invalid button:before{box-shadow:0 0 0 2px #ffb987,0 0 0 4px #0b151cbf}
#hud.forming .flag{pointer-events:none}
#hud.forming .planTools .arrange{color:var(--a);background:#87e8da1c}
@media(max-width:1050px){#hud .formationTool{left:10px}}
@media(prefers-reduced-motion:reduce){#hud .formationTool{animation:none}}
#hud.detached .formationTool:not(.undocked){left:16px}
#hud .flag.formationToken.slotDot{background:var(--a);box-shadow:0 0 0 1.5px #0f282c,0 2px 6px #0007;border-radius:50%;width:21px;height:21px;min-height:21px;display:grid;place-items:center;padding:0;line-height:1;font-size:11px;font-weight:700;color:#0a1a1c;margin-top:10.5px}
#hud .flag.formationToken.slotDot:before{content:attr(data-short)}
#hud .flag.formationToken.slotDot:after,#hud .flag.formationToken.slotDot span{display:none}
#hud .flag.formationToken.slotDot:is(.pickedMark,:hover,:focus-visible){outline:1.5px solid white;outline-offset:2px;box-shadow:0 0 0 2px #0f282c,0 0 0 5px #0f282c77}
#hud.forming .flag.pickedMark{outline:none}
#hud.forming .flag.formationToken.slotDot.pickedMark{box-shadow:0 0 0 1.5px #0f282c}
#hud.forming .planTools .instruction{visibility:hidden}
#hud .planTools .restoreLayers{color:var(--a);background:#87e8da1c}
#hud .layers.isolated .eye{color:var(--a);background:#87e8da18}
#hud .layers.isolated .eye:hover{background:#87e8da38}
#hud.forming .flag:not(.transforming){opacity:.42}
#hud.overhead:not(.detached) .formationTool:not(.undocked){top:145px;max-height:calc(100vh - 152px)}
#hud .planTools .moreDraw{margin-left:-7px;min-width:24px;color:var(--a);background:#a0c6d614}
#hud .drawingTool,#hud .drawingTool.raised{position:absolute;top:105px;left:clamp(12px,21vw,290px);width:min(254px,96vw);min-width:min(222px,88vw);max-width:96vw;max-height:calc(100vh - 112px);overflow:auto;resize:horizontal;z-index:79;background:#091118e8;box-shadow:0 12px 32px #0006;animation:lift .13s ease-out}
#hud.detached .drawingTool:not(.undocked){left:16px}
#hud.overhead:not(.detached) .drawingTool:not(.undocked){top:145px;max-height:calc(100vh - 152px)}
#hud .drawingTool .head{height:34px;background:#a0e9df0c;padding:0 4px;gap:6px}
#hud .drawingTool .close{font-size:20px;min-width:32px}
#hud .drawingChoices{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:9px 10px 0}
#hud .drawingChoices button{color:#c6d8df;background:#ffffff0a;flex-direction:column;gap:4px;min-height:55px;padding:0 3px}
#hud .drawingChoices svg{width:21px;height:21px;stroke:currentColor;stroke-width:2;stroke-linejoin:round;stroke-linecap:round;fill:none}
#hud .drawingChoices button:hover,#hud .inkColors button:hover{background:#ffffff1a}
#hud .drawingChoices button[aria-pressed=true]{color:var(--a);background:#87e8da24;box-shadow:inset 0 -2px var(--a)}
#hud .drawingTool :is(.inkControls,.inkMeasures,.inkFinish){margin:8px 11px;display:flex;align-items:center;justify-content:space-between;gap:6px}
#hud .inkColors{display:flex}
#hud .inkColors button{width:29px;height:28px;padding:0}
#hud .inkColors button:after{content:"";width:15px;height:15px;background:var(--tone);border-radius:50%}
#hud .inkColors button[aria-pressed=true]:after{outline:1.5px solid white;outline-offset:2px}
#hud .inkControls output{color:var(--a);font:600 12px "Segoe UI";text-align:right}
#hud .drawingTool label{flex:1;min-width:0;font-size:12px;color:#c0ccd4}
#hud .drawingTool input{display:block;width:100%;margin-top:4px;padding:5px 6px;background:#ffffff11;color:var(--ink);border:0;font:600 14px "Segoe UI";color-scheme:dark;box-sizing:border-box}
#hud .drawingTool small{display:block;color:#bbc8d3;margin:10px 12px;line-height:1.45;font-size:12px}
#hud .drawingTool small.invalid{color:#ffd395}
#hud .inkFinish .finish{background:var(--a);color:#0a1a1c;min-width:76px}
#hud .inkFinish .finish:hover{background:#adfff0}
#hud .flag.inkLabel:not(.marked,.formationToken){background:#0b171ef2;color:var(--drawing-color);font-size:13px;font-weight:700;box-shadow:0 0 0 1.5px #06141c,inset 0 0 0 1px var(--drawing-color);padding:3px 9px}
#hud .flag.inkLabel:not(.marked,.formationToken):after{background:var(--drawing-color);box-shadow:0 0 0 1px #06141c}
#hud .flag.inkLabel:hover{outline:1px solid white}
#hud .drawingGrips{position:absolute;inset:0;pointer-events:none;z-index:16;overflow:hidden}
#hud .drawingGrips button{position:absolute;top:0;left:0;display:grid;place-items:center;cursor:grab;height:25px;min-height:25px;width:25px;pointer-events:auto;background:transparent;touch-action:none;padding:0}
#hud .drawingGrips button:after{content:"";width:9px;height:9px;background:#10212b;box-shadow:0 0 0 2px #e6ffff,0 0 0 3.5px #0f1721;border-radius:50%}
#hud .drawingGrips .angleGrip:after{border-radius:1px;transform:rotate(45deg);background:#ff997d}
#hud .drawingGrips button:hover:after{background:var(--a)}
#hud .drawingGrips button.insertGrip{height:20px;min-height:20px;width:20px}
#hud .drawingGrips button.insertGrip:after{width:7px;height:7px;background:#183331b0;box-shadow:0 0 0 1.5px #cffff9aa,0 0 0 2.5px #0f17217a}
#hud .drawingGrips button.insertGrip:is(:hover,:focus-visible):after,#hud .drawingGrips button.chosenPoint:after{background:var(--a);box-shadow:0 0 0 2px #0b2d32,0 0 0 3px var(--a)}
#hud .drawingGrips button.resizeGrip:after{border-radius:2px}
#hud .drawingGrips button:disabled{opacity:1;pointer-events:none}
#hud .drawingGrips button:disabled:after{width:6px;height:6px;background:var(--a);box-shadow:0 0 0 2px #0d252f}
#hud.drawing .flag{pointer-events:none}
#hud.drawing .planTools :is(.instruction,select){display:none}
#hud.actualOnly .drawingGrips{visibility:hidden}
@media(max-width:1050px){#hud .drawingTool{left:10px}}
@media(prefers-reduced-motion:reduce){#hud .drawingTool{animation:none}}
#hud .planTools .moreDraw{margin-left:0;background:transparent;color:inherit}
#hud .flag.noCaption:not(:focus-visible){opacity:0;pointer-events:none;animation:none}
#hud .drawingTool .repeatInk{font-size:11px;width:auto;padding-inline:8px;color:var(--dim)}
#hud .drawingTool .repeatInk[aria-pressed=true]{color:var(--a);background:#87e8da24}
#hud .flag:not(.formationToken){margin-top:0}
#hud .flag:not(.formationToken):after{display:none}
#hud .planTools .pickMenu{margin-left:-7px;min-width:22px;background:#a0c6d614;color:var(--a)}
#hud .planTools .pick[aria-pressed=true],#hud .planTools .transformPicked{color:var(--a);background:#87e8da1c}
#hud .selectionMenu kbd{font:inherit;font-size:11px;color:var(--dim);margin-left:auto}
#hud .selectionMenu small{line-height:1.55}
#hud .selectionBox{pointer-events:none;position:absolute;z-index:18;background:#82f6e315;outline:1px solid #99f5e6}
#hud .selectionBox:after{content:attr(data-count);position:absolute;left:0;top:-21px;padding:3px 7px;background:#10292dee;color:#b1fff1}
#hud .flag:is(.inBox,.pickedMark){outline:1.5px solid white;outline-offset:2px}
#hud.boxMode .tactical,canvas.boxMode{cursor:crosshair!important}
#hud .planTools:has(.transformPicked:not([hidden])) :is(.instruction,small){display:none}
@media(max-width:1100px){#hud .planTools:has(.transformPicked:not([hidden])) :is(.place,.arrow,.moreDraw,.marks,.arrange,.fromRaid){display:none}}
#hud .flag.fixedMark{pointer-events:none}
#hud .layers .locked .clip{cursor:pointer}
#hud .layers .locked .timing{opacity:.82}
#hud .layers .unlockLayer{padding:0 3px;color:#edce9c;min-width:20px}
#hud .layers .locked .railTitle{box-shadow:inset 2px 0 #c2a575}
#hud .layers>.layerRow{display:block;height:auto}
#hud .layerHead{display:flex;align-items:center;height:48px;position:sticky;top:0;z-index:1;background:#10181eee}
#hud .layerRow.active .layerHead{background:#17282ff5}
#hud .layers .discloseObjects{min-height:32px;width:20px;flex-shrink:0;padding:0;color:#a6c1ca}
#hud .discloseObjects svg{transition:transform .14s ease}
#hud .discloseObjects[aria-expanded=true] svg{color:var(--a);transform:rotate(90deg)}
#hud .layers:has(.layerObjects){max-height:min(350px,34vh)}
#hud .layerObjects{box-shadow:inset 2px 0 #709992;animation:lift .12s ease-out}
#hud .objectRow{display:flex;height:33px;box-shadow:inset 0 -1px #bddfff0d}
#hud .objectRow .objectName{width:var(--rail);padding:0 6px 0 24px;flex-shrink:0;justify-content:flex-start;text-align:left;overflow:hidden;background:#81b8df09}
#hud .objectName span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .objectName i,#hud .objectName i.raidMark,#hud .objectName img{font:600 11px "Segoe UI";font-style:normal;color:var(--tone);min-width:20px;width:20px;height:20px;display:grid;place-items:center}
#hud .objectName:hover,#hud .objectRow.chosen{background:#a4f5ff14}
#hud .objectRow.chosen .objectName{color:var(--tone);box-shadow:inset 2px 0 var(--tone)}
#hud .objectRow .clip{inset-block:4px;box-shadow:inset 2px 0 var(--tone)}
#hud .objectRow.chosen .clip{outline:1px solid var(--tone);outline-offset:-1px}
#hud .objectRow .inheritSpans:after{content:"";position:absolute;inset:11px 0;opacity:.27;background:var(--tone);mask-image:var(--spans,linear-gradient(transparent,transparent));pointer-events:none}
#hud .objectRow.chosen .inheritSpans:after{opacity:.68}
#hud .objectRow .objectDetail{color:var(--dim);font-weight:400;text-align:left;display:block;overflow:hidden;text-overflow:ellipsis;width:100%;height:100%}
#hud .timingPreview .layerObjects{display:none}
#hud .layers .clipTarget .lane{background:#87e8da24;box-shadow:inset 0 0 0 1px #87e8da66}
#hud .layers .clipRejected .lane{background:#ff806525}
#hud .layers .retimeActive{outline:1px solid var(--a);z-index:2}
#hud .snapGuide{pointer-events:none;position:fixed;z-index:93;width:1px;background:#ffe19b;box-shadow:0 0 4px #ffcc77}
#hud .clipTime{max-width:min(340px,96vw);font-variant-numeric:tabular-nums;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#hud .layers .clip{min-width:8px;max-width:none;padding-inline:0;container-type:inline-size}
#hud .layers .clip span{display:block;overflow:hidden;text-overflow:ellipsis;margin-inline:6px}
#hud .layers .clip.individual{background:color-mix(in srgb,var(--tone) 28%,#101a23);border-color:var(--tone);color:white;text-align:center;font-size:11px}
#hud .layers .clip.individual span{margin-inline:2px}
#hud .layers .clipBundle{position:absolute;inset-block:5px;min-width:12px;min-height:0;overflow:hidden;container-type:inline-size;gap:4px;padding:0;background:#305955;color:#d4fcf6;box-shadow:inset 2px 0 #83d9cd,inset 0 -3px #79b4ab55}
#hud .layers .clipBundle:hover{background:#386b65}
#hud .layers .clipBundle b{font-size:13px;font-weight:700}
#hud .layers .clipBundle span{font-weight:500}
#hud .linked .clipBundle{display:none}
@container (max-width:60px){#hud .layers :is(.clipBundle,.clip:not(.individual)) span{display:none}}
@container (max-width:26px){#hud .layers .clip.individual span{display:none}}
#hud.detached .layers:has(.layerObjects){max-height:50vh}
#hud .bar .conflicts{color:#ffd39e;background:#d590401c;padding-inline:8px}
#hud .planFiles.conflictList{width:min(340px,96vw);max-height:47vh;overflow:auto;scrollbar-width:thin}
#hud .conflictList :is(.wins,.loses){text-align:left;white-space:normal;padding:5px 10px;overflow-wrap:anywhere;line-height:1.45}
#hud .conflictList .wins{color:var(--a)}
#hud .conflictList .loses{color:#ffd39e}
#hud .objectRow.superseded .objectName:after{content:"!";margin-left:auto;color:#ffd39e}
#hud .flag.superseded:not(:hover,.pickedMark){opacity:.58;outline:1px dashed #ffd39e}
#hud .layers{scrollbar-color:#7c939b66 transparent}
#hud .clips .ruleSpan>b{display:none;margin:auto;font-size:12px}
#hud .clips .ruleSpan>b+span{margin-inline:9px}
@container (max-width:96px){
 #hud .clips .ruleSpan>b{display:block}
 #hud .clips .ruleSpan>b+span{display:none}
}
@container (max-width:40px){#hud .clips .ruleSpan>span:first-child{display:none}}
@container (min-width:32px) and (max-width:60px){
 #hud .layers .clip:not(.individual) span{display:block;text-overflow:clip;mask-image:linear-gradient(90deg,black 68%,transparent)}
}
#hud .planFiles.exactClip{width:min(268px,96vw);z-index:96;gap:6px}
#hud .exactClip>b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .exactClip>div,#hud .exactClip label{display:flex;align-items:center;gap:5px}
#hud .exactClip>div{justify-content:flex-end}
#hud .exactClip label{padding-left:10px;justify-content:space-between;flex:1}
#hud .exactClip input{width:111px;padding:6px 9px;border:none;background:#d6f4ff12;color:var(--ink);font:13px Consolas,monospace}
#hud .exactClip button[type=submit]{background:var(--a);color:#082623}
#hud .exactClip button:first-child{margin-right:auto}
#hud .exactClip:has(button[type=submit]:disabled) small{color:#ffd39e}
#hud .stepTool,#hud .stepTool.raised{position:absolute;top:106px;right:min(14vw,208px);width:min(354px,94vw);min-width:min(288px,94vw);max-width:96vw;max-height:calc(100vh - 116px);min-height:145px;resize:both;overflow:auto;scrollbar-width:thin;background:#080e15e6;z-index:89;box-shadow:0 12px 32px #0006;animation:lift .13s ease-out}
#hud .stepTool .head{height:36px;padding:0 5px 0 13px;background:#93ccc714;position:sticky;top:0;backdrop-filter:blur(19px);z-index:1}
#hud .stepTool .head button{font-size:18px;width:32px}
#hud .stepActions,#hud .stepRows>div{display:flex;align-items:center;padding:6px;gap:2px}
#hud .stepActions{padding:9px 10px;justify-content:space-between}
#hud .stepTool .accent,#hud .openSteps,#hud .stageControls button:nth-of-type(3){color:var(--a);background:#87e8da14}
#hud .stepTool .accent:hover,#hud .openSteps:hover,#hud .stageControls button:nth-of-type(3):hover{background:#87e8da26}
#hud .stepRows>div{box-shadow:inset 0 -1px #ffffff0f}
#hud .stepRows p{color:#becbd3;padding:16px 16px 5px;margin:0;line-height:1.55}
#hud .stepRows button{padding:0 7px;min-width:25px;color:#c5cfd7}
#hud .stepRows button.goStep{flex:1;min-width:0;gap:10px;text-align:left;justify-content:start;padding:6px 6px}
#hud .goStep>small{color:var(--a);font-size:12px}
#hud .goStep span{min-width:0;color:white}
#hud .goStep b,#hud .goStep span small{display:block;overflow:hidden;text-overflow:ellipsis}
#hud .goStep b{font-size:13px;font-weight:600}
#hud .goStep span small{color:#aec1cb;margin-top:3px;font-size:11px;font-weight:400}
#hud .stepTool form{padding:13px;display:grid;gap:11px;font-size:12px}
#hud .stepTool form>label{display:grid;gap:4px;min-width:0;color:#c4cfd6}
#hud .stepTool input:not([type=checkbox]),#hud .stepTool select{width:100%;min-width:0;max-width:none;box-sizing:border-box;font:13px "Segoe UI";height:32px;padding:0 8px;color:white;background:#bddce415;border:0}
#hud .stepTool .stepLayers{max-height:min(190px,29vh);overflow:auto;scrollbar-width:thin;margin-top:-5px}
#hud .stepLayers label{display:flex;gap:9px;min-height:28px;align-items:center;cursor:pointer;overflow-wrap:anywhere}
#hud .stepLayers label:hover{background:#ffffff0b}
#hud .stepLayers input{accent-color:var(--a)}
#hud .stepTool form .stepActions{padding:0}
#hud .stagePing{position:absolute;width:18px;height:18px;margin:-9px;box-sizing:border-box;border:2px solid #fff;box-shadow:0 0 0 2px #129987,0 0 5px #0009;border-radius:50%;z-index:102;pointer-events:none}
#hud.presenting .stagePing{pointer-events:none!important}
#hud.presenting>:not(.planArt,.flag,.tactical,.stageControls,.stagePing,.guideRail,.plateLayer),body:has(> #hud.presenting)>#stats{visibility:hidden!important;pointer-events:none!important}
#hud.presenting>:not(.stageControls,.guideRail) *{pointer-events:none!important}
#hud.presenting .flag{pointer-events:none!important;outline:0!important}
#hud.presenting .flag.noCaption{opacity:0}
#hud.presenting .stageControls{position:absolute;left:50%;transform:translateX(-50%);z-index:96;background:#060c13c9;bottom:24px;padding:6px;display:flex;gap:5px;align-items:center;transition:opacity .2s;max-width:95vw;flex-wrap:wrap;justify-content:center;width:max-content}

#hud .stageControls button:nth-of-type(-n+2){font-size:23px;width:35px}
#hud .stageControls select{max-width:none}
#hud .guideRail{--size:44px;--pad:14px;position:absolute;left:clamp(12px,1.4vw,36px);top:48%;transform:translateY(-50%);z-index:96;display:flex;flex-direction:column;gap:9px;width:clamp(320px,29vw,412px);max-height:calc(100vh - 146px);color:var(--ink);letter-spacing:normal}
#hud .guideRail section{padding:16px 19px;display:grid;gap:4px;background:linear-gradient(110deg,#102229ee,#080e16e8);flex:none}
#hud .guideRail section small{font-weight:700;font-size:11px;letter-spacing:1.75px;color:var(--a)}
#hud .guideRail strong{font:650 20px/1.2 "Segoe UI";letter-spacing:-.3px}
#hud .guideRail>div{position:relative;display:grid;grid-auto-rows:max-content;gap:7px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
#hud .guideRail button{position:relative;padding:var(--pad) 16px;gap:14px;width:100%;background:#070e16de;justify-content:start;text-align:left;white-space:normal;color:#d4dde2;line-height:1.3;transition:background-color .24s,color .2s,box-shadow .24s;isolation:isolate}
#hud .guideRail button:hover{background:#162632f5;color:white;box-shadow:inset 3px 0 #9bc0c6}
#hud .guideRail button[aria-current]{background:#0b2025f5;box-shadow:inset 3px 0 var(--a);color:white;z-index:1}
#hud .guideRail button[aria-current]:before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(105deg,#6bffde19,transparent 72%);animation:guideLight .52s ease-out}
#hud .guideRail i{position:relative;display:grid;place-items:center;flex:none;width:var(--size);height:var(--size);background:#d3fcff0d;color:#abc1ce;transition:transform .28s,box-shadow .24s,color .24s}
#hud .guideRail svg{width:62%;height:62%}
#hud .guideRail img.followUpSpell{position:absolute;width:60%;height:60%;right:-5px;bottom:-4px;box-shadow:0 0 0 2px #0b151e}
#hud .guideRail img{width:100%;height:100%;object-fit:cover;opacity:.78;transition:opacity .2s}
#hud .guideRail :is(:hover,[aria-current]) img{opacity:1}
#hud .guideRail b{font:600 16px/1.25 "Segoe UI"}
#hud .guideRail sup{margin-left:auto;align-self:flex-start;color:#9eb0c0;font:600 12px/1.7 "Segoe UI";letter-spacing:1px}
#hud .guideRail button:not([aria-current]) sup{align-self:center}
#hud .guideRail [aria-current] i{color:var(--a);align-self:flex-start;box-shadow:0 0 0 1px #87e8da99,0 0 14px #87e8da25;transform:scale(1.05)}
#hud .guideRail [aria-current] :is(b,sup){color:var(--a)}
#hud .guideRail [aria-current] b{font-size:17px}
#hud .guideRail :not([aria-current])>span>:is(small,em),#hud .guideRail em:empty{display:none}
#hud .guideRail button small,#hud .guideRail em{display:block;font:400 15px/1.43 "Segoe UI";margin-top:7px;animation:guideDetail .32s ease-out both}
#hud .guideRail em{color:#f6cb90;font-size:12px;animation-delay:.06s}
#hud .guideRail u{display:none;pointer-events:none;position:absolute;bottom:0;left:0;right:0;height:3px;transform:scaleX(0);transform-origin:left;background:var(--a)}
#hud .guideRail [aria-current] u{display:block}
@keyframes guideDetail{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@keyframes guideLight{from{opacity:0;transform:scaleX(.4);transform-origin:left}to{opacity:1;transform:scaleX(1);transform-origin:left}}
@media(max-height:840px),(max-width:1180px){
  #hud .guideRail{--size:35px;--pad:10px;width:clamp(236px,28vw,348px)}
  #hud .guideRail button{padding-inline:12px;gap:10px}
  #hud .guideRail button b,#hud .guideRail [aria-current] b{font-size:15px}
  #hud .guideRail button small{font-size:14px}
  #hud .guideRail section{padding:10px 12px}
  #hud .guideRail strong{font-size:17px}
}
@media(max-width:900px){#hud .guideRail{left:6px;width:212px}#hud .guideRail sup{display:none}#hud .guideRail button{padding:7px;gap:7px}}
@media(max-width:680px){#hud .guideRail{top:12px;transform:none;width:170px}#hud .guideRail i{display:none}}
@media(prefers-reduced-motion:reduce){#hud .guideRail *,#hud .guideRail button[aria-current]:before{animation:none!important;transition:none!important}}
#hud .guideControls a{color:#bccecf;text-decoration:none;padding:7px 12px;font-weight:600}
#hud .guideControls a:hover{color:white}
#hud .guideControls button:last-child{background:var(--a);color:#07181a}


@media(prefers-reduced-motion:reduce){#hud .stepTool{animation:none}#hud.presenting .stageControls{transition:none}}
#hud .stepTool input[type=checkbox]{min-width:0;cursor:pointer;accent-color:var(--a)}
#hud .stepTool .handout{padding:12px;display:grid;gap:12px;font-size:12px;overflow-wrap:anywhere}
#hud .handout>label{display:flex;align-items:center;gap:9px;cursor:pointer}
#hud .handout small{display:block;color:#b1c0c9;font-size:12px}
#hud .handout .stepActions{padding:0}
#hud .recipient{padding:12px;background:#a5ece710;max-height:34vh;overflow:auto;scrollbar-width:thin;line-height:1.55}
#hud .recipient>b{display:block;color:var(--a);margin-top:9px}
#hud .recipient .sensitive{color:#ffcb98}
#hud .recipient details{margin-top:8px;color:#c1d5df}
#hud .recipient summary{cursor:pointer;color:#eef6fa}
#hud .recipient details>div{padding:3px 0 3px 13px}
#hud .stepTool .stepActions button{padding-inline:7px}
#hud .investigation button.meleeOpen{display:flex;width:100%;margin:5px 0;gap:10px;padding:8px;text-align:left;background:#87e8da0e;box-shadow:inset 2px 0 #87e8da70}
#hud .meleeOpen strong{color:var(--a)}
#hud .investigation button.meleeOpen:hover{background:#87e8da20}
#hud .meleeSummary{padding-bottom:4px;box-shadow:inset 0 -1px #ffffff12}
#hud .meleeSummary button:first-of-type{background:#87e8da17;color:var(--a)}
#hud .meleeSummary button:hover{background:#87e8da2b}
#hud .meleeResult.current{background:#87e8da12;box-shadow:inset 2px 0 var(--a)}
#hud .meleeResult .evNumbers small{font-weight:400;font-size:10px}
#hud .meleeFoot span{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .meleeFoot span:first-child:before{content:"Last swing   ";color:#8edfcc}
#hud .meleeFoot span:nth-child(2){flex:none;margin-left:auto}
@container review (max-width:390px){#hud .meleeResult .evNumbers small{display:none}#hud .meleeResult .evNumbers strong{font-size:11px}#hud .meleeTabs button{padding-inline:6px}#hud .meleeFoot span:first-child:before{content:"Last   "}}
#hud button.recordedBeacon{position:absolute;top:0;left:0;z-index:3;display:flex;align-items:flex-start;height:48px;width:32px;padding:0;background:transparent;filter:drop-shadow(0 1px 2px #030609);cursor:pointer}
#hud button.recordedBeacon:hover i{filter:drop-shadow(0 0 4px var(--beacon))}
#hud .recordedBeacon:before,#hud .recordedBeacon:after{content:"";position:absolute;pointer-events:none}
#hud .recordedBeacon:before{bottom:0;height:22px;width:12px;background:linear-gradient(transparent,var(--beacon));clip-path:polygon(35% 0,65% 0,100% 100%,0 100%)}
#hud .recordedBeacon:after{bottom:-4px;width:18px;height:7px;border-radius:50%;border:2px solid var(--beacon);background:#0005}
#hud.planning .recordedBeacon{pointer-events:none}
#hud .markPalette button.copyWorld{grid-column:1/-1;width:100%;height:31px;background:#72ded924;color:#a8ffed}
#hud .markPalette button.copyWorld:disabled{background:transparent;color:var(--dim)}
#hud .momentLane i.raidMark,#hud .eventList i.raidMark,#hud .investigation i.raidMark,#hud .trackMenu i.raidMark,#hud .railTitle i.raidMark{position:static;width:24px;height:24px;margin-left:3px}
#hud .layers .timing:has(.raidMark):before{display:none}
#hud .layers .timing i.raidMark{width:18px;height:18px}
#hud .timingEditor i.raidMark{width:24px;height:24px}
#hud .momentLane .auraHistory{position:absolute;inset:0;overflow:hidden auto;scrollbar-width:thin;--ink:#69e0ca}
#hud .momentLane[data-mode=debuff] .auraHistory{--ink:#ff8fa3}
#hud .tracks .momentLane[data-mode] .auraBand{background:color-mix(in srgb,var(--ink) 12%,transparent);box-shadow:inset 1px 0 var(--ink),inset -1px 0 var(--ink);text-shadow:0 1px 3px #000;cursor:pointer}
#hud .tracks .momentLane[data-mode] .auraBand:hover{background:color-mix(in srgb,var(--ink) 30%,transparent)}
#hud .auraBand span{position:absolute;inset-block:0;display:grid;align-content:center;justify-content:end;padding-right:4px;box-sizing:border-box;font:600 12px "Segoe UI";font-variant-numeric:tabular-nums;pointer-events:none}
#hud .auraBand span:before{content:"";position:absolute;inset:auto 0 0;height:var(--level);background:color-mix(in srgb,var(--ink) 25%,transparent);box-shadow:inset 0 2px var(--ink)}
#hud .auraHistory button.auraBand{min-height:0}
#hud .auraBand strong{position:absolute;padding-left:7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;font:600 12px "Segoe UI";color:#fff}
#hud .auraBand.openEnd:after{position:absolute;right:0;width:14px;content:"?";font-weight:700;background:#18202a;color:#fff}
#hud .auraBand span{isolation:isolate;color:#fff;text-shadow:0 1px 2px #000,0 -1px 1px #000}
#hud .auraBand span:before{z-index:-1}
#hud .auraBand.openStart{border-left:2px dashed #ebedf3}
#hud .anchorMenu{width:min(282px,95vw);max-height:58vh;overflow:auto;scrollbar-width:thin}
#hud .anchorMenu :is(input,select){width:100%;min-width:0;height:32px;background:#23343e;color:#eef6fa;border:0;padding:0 10px}
#hud .anchorMenu small{white-space:normal;line-height:1.45}
#hud .followMark[aria-pressed=true]{color:var(--a);background:#87e8da1c}
#hud .anchorGap{position:absolute;left:50%;top:140px;transform:translateX(-50%);padding:6px 12px;color:#ffd691;font-size:12px;z-index:18;pointer-events:none}
#hud.planning .anchorGap{top:103px}
@media(max-width:1230px){
  #hud .planTools{gap:4px}
  #hud .planTools .pickMenu,#hud .planTools .fromRaid{margin-left:-3px}
  #hud .planTools button{padding-inline:4px}
}
@media(max-width:1100px){#hud .planTools:has(.followMark:not([hidden])) :is(.place,.arrow,.moreDraw,.marks,.arrange,.fromRaid){display:none}}
@media(max-width:980px){#hud .planTools:has(.privateNote:not([hidden])) :is(.place,.arrow,.moreDraw,.marks,.arrange,.fromRaid){display:none}}
#hud .flag.marked.dispelFirst{z-index:10;background:#241909fa;box-shadow:0 0 0 2px #ffc56c,0 3px 12px #10090099;font-size:0;gap:0}
#hud .priorityDispel{color:#ffe0a9;font-size:14px;padding-left:7px;white-space:nowrap}
#hud .flag[data-range] time{font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--drawing-color);min-width:43px}
#hud .flag[data-range].marked{background:#071019f5;padding:3px 7px 3px 3px;gap:6px}
#hud .flag.sharedAnchor{animation:none;min-height:0;padding:0;gap:0;pointer-events:auto;font-size:0;line-height:0;outline:0}
#hud .flag.sharedAnchor small{display:none}
#hud .flag.sharedAnchor:not(.marked),#hud .flag.inkLabel.sharedAnchor:not(.marked,.formationToken){background:var(--drawing-color);width:9px;height:9px;border-radius:50%;box-shadow:0 0 0 1.5px #06141c;padding:0;font-size:0}
#hud .flag.marked.sharedAnchor img,#hud .flag.marked.sharedAnchor i.raidMark{width:21px;height:21px}
#hud .flag.pickedMark.sharedAnchor{outline:none}
#hud .flag.sharedAnchor:hover{outline:2px solid white}
#hud.comparePlanOn .flag.sharedAnchor{pointer-events:none}
#hud.overhead .anchorGap{top:105px}
#hud.planning.overhead .anchorGap{top:143px}
#hud.actualOnly .anchorGap{visibility:hidden}
#hud .flag.sharedAnchor.onlyFootprint{opacity:0;pointer-events:none}
#hud .units:not(.council){overflow-x:hidden;scrollbar-color:#97bfb867 transparent}
#hud .units:not(.council) .bossFrame:not(.undocked){max-width:100%}
#hud .tracks .narrowTrack{position:absolute;left:calc(var(--rail) - 51px);top:calc(50% - 13px);padding:0;width:26px;min-height:26px;color:#a6bac9}
#hud .tracks .narrowTrack svg{width:15px;height:15px;pointer-events:none}
#hud .tracks .narrowTrack:hover,#hud .tracks .narrowTrack[aria-expanded=true]{color:var(--tint);background:#a9c5e524}
#hud .tracks>div:has(>.narrowTrack) .railTitle{padding-right:51px}
#hud .subjectMenu{position:fixed;z-index:91;display:flex;flex-direction:column;gap:6px;padding:7px;width:min(298px,93vw);max-height:min(380px,78vh);background:#090f16ef;box-shadow:0 6px 26px #0007;animation:lift .12s ease-out}
#hud .subjectMenu>div:first-child{display:flex;align-items:center;justify-content:space-between;padding-left:7px}
#hud .subjectMenu>div:first-child button{color:var(--a)}
#hud .subjectMenu input{background:#c8e8ff12;color:var(--ink);font:13px "Segoe UI";min-height:32px;padding:4px 8px;border:none}
#hud .rowSubjects{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;color:var(--dim);font-size:12px}
#hud .rowSubjects button{width:100%;justify-content:flex-start;gap:8px;font-size:12px;min-height:33px;padding:3px 7px;font-weight:500}
#hud .rowSubjects button span,#hud .subjectMenu b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .rowSubjects button small{color:#acbdc9;margin-left:auto;font-size:11px}
#hud .rowSubjects img{height:23px;width:23px}
#hud .rowSubjects button[aria-pressed=true]{color:var(--a);box-shadow:inset 2px 0 var(--a);background:#62dace20}
#hud .rowSubjects button:hover:not(:disabled){background:#94c2d62b}
#hud .timingBody .phaseBar{display:flex;align-items:center;gap:4px;margin-top:8px}
#hud .timingBody .phaseBar select{min-width:0;max-width:none;flex:1;background:#88dacc10;color:var(--a);font-weight:600}
#hud .timingBody .phaseBar button,#hud .timingBody .bottom button:not(.applyRule){padding-inline:6px;flex-shrink:0;font-size:12px}
#hud .timingBody .namePhase{color:var(--a)}
#hud .timingBody .phaseDraft{margin-top:8px;padding:8px;background:#88dacc0d;color:var(--a)}
#hud .timingBody .phaseDraft input{margin:3px 0}
#hud .timingBody .phaseDraft .warning{color:#f3b99e}
#hud .timingBody .bottom{flex-wrap:wrap}
#hud .timingBody .bottom .applyRule{padding-inline:12px}
#hud .unitTracks.filters:has(.byPhase:not([hidden])) button{flex:auto;font-size:11.5px;padding-inline:3px}
#hud .tracks>div[data-type=phase]{--tint:#c6a9ff}
#hud .tracks .momentLane[data-mode=phase] button{position:absolute;top:6px;bottom:6px;height:auto;min-height:0;justify-content:flex-start;background:#a580e139;color:#efdeff;box-shadow:inset 2px 0 #c6a9ff,inset 0 -2px #c6a9ff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0;text-indent:7px}
#hud .tracks .momentLane[data-mode=phase] button.openPhase{border-right:2px dashed #ceb3ef}
#hud .tracks .momentLane[data-mode=phase] button:hover{background:#a580e161}

/* Keep the docked roster above the timeline until manually moved. */
#hud .raidDock{display:contents;pointer-events:none}
#hud .raidDock .group{pointer-events:auto}
#hud:not(.planning){--raid-width:260px;--raid-top:58px}
#hud.overhead:not(.planning){--raid-top:91px}
#hud:not(.planning) .raidDock{position:absolute;display:flex;flex-direction:column;align-items:flex-start;gap:7px;top:var(--raid-top);left:16px;width:var(--raid-width);height:max(178px,min(var(--dock-edge,70vh),var(--bottom-timeline,100vh)) - var(--raid-top))}
#hud:not(.planning) .raidDock .group:not(.undocked,[hidden]){position:relative;display:flex;flex-direction:column;inset:auto;width:100%;max-height:100%}
#hud .raidDock .roster{scrollbar-width:thin;scrollbar-color:#97bfb867 transparent}
#hud .raidDock .group .head{flex:none}
#hud:not(.planning) .raidDock .group:not(.undocked) .roster{height:auto;max-height:none;min-height:0;flex:1}
#hud:not(.planning) .raidDock .subjects{position:static;width:100%;max-height:none;flex:none}
#hud:not(.planning) .subjects .unitCard:not(.undocked){width:100%;max-height:max(72px,var(--dock-edge,70vh) - var(--raid-top) - 96px)}
#hud:not(.planning) .subjects:has(.unitCard:not(.undocked,[hidden]) ~ .unitCard:not(.undocked,[hidden])) .unitCard:not(.undocked){max-height:max(58px,(var(--dock-edge,70vh) - var(--raid-top) - 102px)/2)}
/* Two 98px meters and a 6px gap. Leave the map above them and let the
   timeline scroll by complete tracks when vertical space runs out. */
#hud:not(.planning):has(> .meter:not([hidden],.undocked) ~ .meter:not([hidden],.undocked)):has(.map:not([hidden],.undocked,.big)) .transport.autoHeight{
 --track-limit:max(58px,calc(100vh - var(--map-space,306px) - 202px - 15px - 130px))
}
@media(max-height:820px){
 #hud:not(.planning):has(> .meter:not([hidden],.undocked) ~ .meter:not([hidden],.undocked)){--map-space:232px}
 #hud:not(.planning):has(> .meter:not([hidden],.undocked) ~ .meter:not([hidden],.undocked)) .map:not(.big,.undocked){top:52px;width:180px}
}

/* Reserve just the space used by the right-hand tools. Keep the boss
   adjacent to the ledger on laptops and centered on wide displays. */
@media(min-width:960px){
 #hud:not(.planning):has(> .investigation:not([hidden],.undocked)){
   --review-inset:clamp(204px,var(--meter-inset,0px),100vw - 600px);
   --review-width:clamp(320px,100vw - var(--review-inset) - 520px,460px);
   --boss-gap:calc(100vw - var(--review-inset) - var(--review-width) - var(--raid-width) - 32px)
 }
 #hud:not(.planning) .investigation:not(.undocked,[hidden]){width:var(--review-width);right:var(--review-inset)}
 #hud:not(.planning):has(> .investigation:not([hidden],.undocked)) .units{
   --columns:max(1,min(var(--boss-count),round(down,var(--boss-gap)/222px,1)));
   width:clamp(162px,var(--boss-gap),var(--columns)*319px - 5px);
   right:calc(var(--review-inset) + var(--review-width) + 8px);left:calc(var(--raid-width) + 24px);
   max-height:calc(var(--dock-edge,70vh) - 56px);margin-left:auto;margin-right:0
 }
 #hud:not(.planning):has(> .investigation:not([hidden],.undocked)) .units:not(.council){left:auto;right:max(50vw - 157px,var(--review-inset) + var(--review-width) + 8px);width:clamp(162px,var(--boss-gap),314px)}
}
@media(min-width:960px) and (max-width:1220px){
 #hud:not(.planning):has(> .investigation:not([hidden],.undocked)){--raid-width:clamp(196px,100vw - 804px,260px)}
 #hud:not(.planning):has(> .investigation:not([hidden],.undocked)) .meter:not(.undocked){width:249px}
 #hud .raidDock .roster{grid-template-columns:repeat(auto-fit,minmax(min(88px,100%),1fr))}
 #hud .raidDock .roster button{padding-inline:3px;gap:2px}
 #hud .subjects .unitTop .unitName{min-width:0}
 @container (max-width:260px){
   #hud .meter .head{gap:2px;padding-inline:3px}
   #hud .meter .head .scope{width:62px}
   #hud .meter .head .metric{font-size:11px;text-overflow:ellipsis}
 }
}
#hud .units:not(.council) .bossFrame:not(.undocked){container-type:inline-size}
@container (max-width:295px){
 #hud .bossFrame .featured{max-width:calc(100% - 167px)}
}
@container (max-width:236px){
 #hud .bossFrame .featured{width:24px;max-width:24px}
 #hud .bossFrame .featured>span:not(.missingArt){display:none}
 #hud .bossFrame .spellLine{gap:2px}
 #hud .bossFrame .auraIcon,#hud .bossFrame .auraIcon img{width:20px;min-width:20px;height:20px}
 #hud .bossFrame .moreAuras{padding:0 1px}
}


#hud .unitCard .locateUnit{flex:none;padding:0;width:24px;height:24px;position:relative;color:#c3d6e0;cursor:pointer}
#hud .unitCard .locateUnit svg{position:absolute;inset:4px;filter:drop-shadow(0 1px 2px #000)}
#hud .locateUnit canvas:not([hidden])+svg{opacity:0}
#hud .locateUnit:is(:hover,:focus-visible,[aria-pressed=true]) svg{opacity:1;color:var(--a)}
#hud .locateUnit:is(:hover,:focus-visible,[aria-pressed=true]) canvas{opacity:.35}
#hud .unitLocator{position:absolute;left:0;top:0;z-index:10;display:flex;align-items:center;justify-content:flex-start;gap:6px;padding:0 6px;width:144px;height:38px;pointer-events:auto;background:#091319ed;box-shadow:0 3px 12px #0006;text-align:left;cursor:pointer}
#hud .unitLocator:hover{background:#113133}
#hud .unitLocator span{display:grid;min-width:0}
#hud .unitLocator b,#hud .unitLocator small{overflow:hidden;text-overflow:ellipsis}
#hud .unitLocator i{display:grid;place-items:center;flex:none;width:24px;height:24px;color:var(--a)}
#hud .unitLocator svg{width:22px;height:22px}
#hud .unitLocator small{font-size:11px;color:var(--a)}
#hud .unitLocator:is(.compact,.here){width:34px;height:34px;justify-content:center;padding:0;border-radius:50%}
#hud .unitLocator:is(.compact,.here) span,#hud .unitLocator.here svg,#hud .unitLocator.gap i{display:none}
#hud .unitLocator.here{background:#55f9de12;box-shadow:0 0 0 2px #07100e99,inset 0 0 0 2px #98fff0,inset 0 0 0 4px #07100e99}
#hud .unitLocator.here:hover{background:#55f9de38}
#hud .unitLocator.here i{transform:none!important;border-radius:50%;box-shadow:inset 0 0 0 1px #fff9}
#hud .unitLocator.gap{width:198px;height:44px;padding:0 9px;border-left:2px solid #e8c180}
#hud .unitLocator.gap small{color:#e8c180}

#hud .unitLocator:disabled{opacity:1;cursor:default}
#hud:not(.running) :is(.meterEntry,.standings button,.boss i):before,
#hud:not(.running) :is(.hpBar div,.unitPower i){transition:none}

/* Keep the cast slot in place between casts. Only a live spell gets a
   progress fill. A separate target button selects the logged recipient. */
#hud .castSlot{display:flex;align-items:stretch;height:24px;margin-top:5px;min-width:0;background:#0b0f14c7}
#hud .castSlot .casting{flex:1;min-width:0;width:auto;margin-top:0;gap:4px;padding-right:4px}
#hud .castSlot .casting:is(.past,.idle) i{display:none}
#hud .castSlot .casting.past small{color:#acbdc7;min-width:auto}
#hud .castSlot .casting.idle{font-size:11px;color:#92a4b0;padding:0 6px;background:#ffffff05}
#hud .castSlot .casting.idle:hover{background:#ffffff16;color:var(--a)}
#hud .castSlot .castRecipient{flex:none;display:block;max-width:39%;padding:0 5px;text-align:right;font-size:11px;overflow:hidden;text-overflow:ellipsis}
#hud .castSlot .castRecipient:disabled{opacity:1;cursor:default}
#hud .castSlot .castMarks{position:absolute;inset:auto 0 0;height:5px;pointer-events:none}
#hud .castMarks u,#hud .momentLane[data-mode=channel] i u{position:absolute;bottom:0;height:5px;width:2px;background:#effffb;box-shadow:0 0 2px #0e191a}
#hud .momentLane[data-mode=channel] i u{height:6px;bottom:-1px}
#hud .subjects .unitCard{container-type:inline-size}
@container(max-width:224px){
 #hud .castSlot .casting{font-size:11px;gap:2px}
 #hud .castSlot .casting small{min-width:28px;font-size:10px}
 #hud .castSlot .castRecipient{max-width:32%;padding-inline:3px}
}

#hud .castDetail .castHits img,#hud .castDetail .castHits .missingArt{width:21px;height:21px;flex:none}
#hud .castDetail .castHits.possible{color:#ffd593}
#hud .castMarks u.possibleHit,#hud .momentLane[data-mode=channel] i u.possibleHit{background:#ffbf65;height:4px;transform:rotate(32deg)}
#hud .casting small{text-shadow:0 1px 3px #000,0 0 2px #000;color:white}
@media(max-height:820px){
 #hud:not(.planning) .subjects:has(.unitCard:not(.undocked,[hidden]) ~ .unitCard:not(.undocked,[hidden])) .unitCard:not(.undocked){padding:2px 6px 3px}
 #hud .subjects .unitTop{margin-bottom:1px}
 #hud .subjects .spellLine{margin-top:3px}
 #hud .subjects .castSlot{margin-top:3px}
}
/* Keep cell geometry independent of health, aura count and cast state. */
#hud .raidDock .group{container:raid / inline-size}
#hud .group .head .morePlayers{padding:0 4px;min-height:23px;font-size:11px;color:var(--a)}
#hud .raidDock .group .roster{overflow-x:hidden;overscroll-behavior:contain}
#hud .raidDock .roster button{min-width:0;min-height:0;overflow:hidden}
#hud .roster .raidShield,#hud .roster .raidPower,#hud .roster .raidCast{position:absolute;inset:auto 0 0;height:3px;pointer-events:none;transform-origin:left}
#hud .roster .raidShield{inset:0 0 auto;background:#a4faff}
#hud .roster .raidPower{background:#02060dab}
#hud .roster .raidPower:before{content:"";display:block;height:100%;background:var(--resource);transform-origin:left;transform:scaleX(var(--amount))}
#hud .roster .stale{opacity:.42}
#hud .roster .raidCast{height:2px;background:#02050b75}
#hud .roster .raidCast i{position:absolute;inset:0;background:#ffe19d;transform-origin:left}
#hud .roster .raidCast span{display:none}
#hud .roster.showPower .raidCast{bottom:3px}
#hud .roster.showCast .raidCast{height:16px;background:#050910ba}
#hud .roster.showCast .raidCast i{background:#cf934baf}
#hud .roster.showCast .raidCast span{position:relative;display:block;text-align:left;font:600 11px/16px "Segoe UI";color:white;padding:0 3px}
#hud .roster.showCast .raidCast img{height:14px;width:14px;vertical-align:-3px;margin-right:4px}
#hud .hpBar{position:relative}
#hud .hpBar i{position:absolute;inset:-1px 0 auto;height:3px;transform-origin:left;background:#a4faff}
#hud .hpBar .stale{opacity:.42}
#hud .roster .raidDeficit{font:600 11px "Segoe UI";color:#ffdcbb;margin-right:4px}
#hud .roster .raidDeficit:not([hidden])+small{color:#e2ebf6}
#hud .inspectView .cdFilters select{width:auto;min-width:0;max-width:31%;padding-inline:4px}
#hud .cdFilters input{width:0;min-width:0;flex:1;padding:0 6px}
#hud .inspectView .cdTimer{width:82px;justify-content:end;gap:4px;height:36px}
#hud .cdTimer img{width:18px;height:18px}
#hud .cdTimer.sharedTimer strong,#hud .cdHeading button{color:var(--a)}
#hud .cdHeading b,#hud .cdFoot span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .cdHeading small,.cdLength{font-size:11px;color:var(--dim);white-space:nowrap}
#hud .inspectView .cdUse{align-items:center}
#hud .inspectView .cdUse.cdChosen{box-shadow:inset 2px 0 var(--a),inset 0 -1px #ffffff0a}
#hud .cdUse.cdEarly small{color:#ffd090}
#hud .cdUse .evCopy small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@container review (max-width:410px){
  #hud .inspectView .cdTimer{width:60px;padding:0 2px;gap:1px}
  #hud .cdTimer img{width:14px;height:14px}
  #hud .inspectView .cdFilters select{font-size:11px}
  #hud .cdUse .cdLength{display:none}
}
#hud .inspectView .cdHeading select{max-width:95px;flex-shrink:0;padding:0 4px}
#hud .cdUse .cdClock{display:flex;flex-direction:column;gap:0;align-items:flex-start;line-height:15px}
#hud .cdClock b{font:600 11px "Segoe UI"}
#hud .cdClock small{font:11px Consolas,monospace}
#hud .cdUse .cdJump{width:22px;text-align:center;color:var(--dim)}
#hud .inspectView .cdUse .inspectAbility:disabled{opacity:.75}
#hud .tracks>div[data-type=recovery]{--tint:#8fc4ec}
#hud .tracks .momentLane[data-mode=recovery] button{top:6px;bottom:6px;height:auto;min-height:0;background:#5795ca33;color:#d9ecff;box-shadow:inset 2px 0 #91c9ef;border-bottom:2px dashed #91c9efa1;white-space:nowrap;text-indent:7px;min-width:0}
#hud .tracks .momentLane[data-mode=recovery] button:hover{background:#5795ca60}
#hud .tracks .momentLane[data-mode=recovery] button.open{border-right:2px dashed #91c9ef}
#hud .tracks .momentLane[data-mode=recovery] button.cut{border-right:3px solid #ffc680}
#hud .inspectView .cdFoot button{color:var(--a);flex-shrink:0}
#hud .formationTool :is(.arrangeMode,.lineSpacing){display:flex;align-items:center;margin:10px 12px;gap:4px}
#hud .formationTool :is(.arrangeMode,.lineSpacing) button{flex:1;background:#9babbd12;color:var(--dim);padding:0 6px;min-height:30px}
#hud .formationTool :is(.arrangeMode,.lineSpacing) button:hover{background:#ffffff1a}
#hud .formationTool :is(.arrangeMode,.lineSpacing) button[aria-pressed=true]{color:var(--a);box-shadow:inset 0 -2px var(--a);background:#87e8da24}
#hud .formationTool .lineSpacing label{display:flex;gap:6px;align-items:center;white-space:nowrap;flex:1.35;margin-left:4px}
#hud .formationTool .lineSpacing input{min-width:0;margin:0;font-size:13px}
#hud .formationPreview.lineGuide{z-index:0}
#hud .dragGuides{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;stroke-width:1.5;stroke-dasharray:4 4;fill:none;stroke:#e4fffc88;filter:drop-shadow(0 1px 1px #080f19)}
#hud .dragGuides .near{stroke:#ffe09a9c}
#hud .dragGuides .snap,#hud .dragGuides .lock{stroke:#ffdb89;stroke-dasharray:none}
#hud.actualOnly :is(.dragGuides,.formationPreview){visibility:hidden}
#hud .planTools .privateNote{width:29px;flex-shrink:0;padding:0;color:var(--dim)}
#hud .privateNote svg{width:18px;height:18px}
#hud .planTools .privateNote:is(.hasNotes,[aria-pressed=true]){color:var(--a);background:#87e8da17}
#hud .privateNote.hasNotes path{fill:#87e8da30}
#hud .planFiles small.privateWarning,#hud .noteStatus.error{color:#ffd096}
#hud .planNotes,#hud .planNotes.raised{position:absolute;top:104px;right:min(14vw,208px);width:min(350px,94vw);height:min(446px,62vh);min-width:min(274px,92vw);min-height:min(310px,64vh);max-width:96vw;max-height:calc(100vh - 46px);background:#091118ea;box-shadow:0 12px 32px #0006;z-index:79;resize:both;overflow:auto;display:flex;flex-direction:column;animation:lift .13s ease-out;container-type:size}
#hud .planNotes .head{height:35px;padding:0 5px;background:#a0e9df0c;flex-shrink:0}
#hud .planNotes .head .close{font-size:20px;min-width:32px}
#hud .planNotes button{padding-inline:7px}
#hud .noteBody{padding:10px 12px;min-height:244px;flex:1;display:flex;flex-direction:column;gap:8px}
#hud .planNotes small,#hud .planNotes time{font-size:11.5px;color:#b1bfcc;font-weight:400}
#hud .planNotes .notePrivacy{color:#a7b5c5;line-height:1.35}
#hud .planNotes :is(input,textarea){min-width:0;width:100%;user-select:text;background:#d6e8f610;border:0;box-sizing:border-box;font:13px/1.45 "Segoe UI";color:var(--ink);padding:6px 8px;display:block;resize:none}
#hud .planNotes :is(input,textarea):focus{outline:1px solid var(--a);outline-offset:-1px}
#hud .planNotes ::placeholder{color:#9eafbf}
#hud .planNotes :is(.noteIdentity,.noteLine,.noteActions){display:flex;align-items:center;gap:7px}
#hud .planNotes .noteIdentity>div{flex:1;min-width:0;text-align:left}
#hud .noteIdentity :is(img,i){width:23px;height:23px;flex:none;display:block}
#hud .planNotes :is(b,small,.noteResult>span){display:block;min-width:0;overflow:hidden;text-overflow:ellipsis}
#hud .planNotes :is(.noteIdentity b,.noteIdentity small,.noteLine b,.noteResult>span){white-space:nowrap}
#hud .planNotes :is(.noteIndex,.noteThread){min-height:75px;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
#hud .planNotes .noteThread textarea{height:75px;resize:vertical;min-height:49px;max-height:48vh}
#hud .planNotes .noteThread>.noteLine{margin:11px 0 6px}
#hud .planNotes .noteLine{justify-content:space-between}
#hud .planNotes time{flex:none}
#hud .planNotes p{white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;margin:4px 0}
#hud .planNotes article{border-top:1px solid #ffffff12;padding:7px 0 2px}
#hud .planNotes article.resolved{color:#a1afbd}
#hud .planNotes article.resolved b:before{content:"✓ ";color:var(--a)}
#hud .planNotes .noteActions{justify-content:flex-end;gap:0}
#hud .planNotes .noteActions button{min-height:25px;font-size:11px;color:var(--dim)}
#hud .planNotes :is(.noteIdentity button,.noteActions button:first-child,.noteResult strong){color:var(--a)}
#hud .noteComposer textarea{margin-bottom:5px;height:54px}
#hud .planNotes .addComment{background:#87e8da22;color:var(--a);padding:0 10px}
#hud .planNotes .noteResult{display:block;width:100%;min-height:68px;padding:7px 4px;text-align:left;border-bottom:1px solid #ffffff12}
#hud .planNotes .noteResult>span{font-weight:400;color:#bbc9d7;margin-top:3px}
@container (max-width:305px){#hud .planNotes .noteBody{padding:7px}#hud .planNotes .notePrivacy{font-size:10.5px}}
@media(prefers-reduced-motion:reduce){#hud .planNotes{animation:none}}
#hud .objectRow{position:relative}
#hud .objectRow .objectNotes{position:absolute;inset:1px auto 1px 0;width:24px;padding:0;z-index:1;color:var(--dim)}
#hud .objectRow .objectNotes.unresolved{color:var(--a)}
#hud .objectNotes svg{width:14px;height:14px}
#hud.planning:not(.detached) .planNotes:not(.undocked){
  --notes-side:204px;right:var(--notes-side);
  width:clamp(274px,calc(50vw - 165px - var(--notes-side)),360px);
  height:clamp(310px,calc(var(--dock-edge,74vh) - 104px),446px)
}
@media(max-height:820px){#hud.planning:not(.detached) .planNotes:not(.undocked){--notes-side:160px}}
@media(max-width:1290px){#hud.planning:not(.detached) .planNotes:not(.undocked){
  --notes-side:14px;top:min(254px,calc(100vh - min(310px,64vh) - 12px));
  height:clamp(310px,calc(var(--dock-edge,74vh) - 254px),446px)
}}
@media(min-width:940px) and (max-width:1290px){
  #hud.planning:not(.detached):has(> .planNotes:not([hidden],.undocked)) .transport.autoPosition{
    left:14px!important;max-width:max(580px,calc(100vw - var(--notes-width,350px) - 36px))
  }
}
#hud.planning .raidDock .group:not(.undocked,[hidden]){display:flex;flex-direction:column;max-height:max(88px,calc(var(--dock-edge,75vh) - 103px))}
#hud.planning .raidDock .group:not(.undocked) .roster{min-height:0;flex:1;height:auto}
#hud.planning.overhead:not(.detached) .planNotes:not(.undocked){--notes-side:16px;top:104px;height:clamp(310px,calc(var(--dock-edge,74vh) - 104px),446px)}
@container (max-height:380px){
  #hud .planNotes .noteBody{gap:5px;padding:6px 9px}
  #hud .planNotes .noteThread textarea{height:51px}
  #hud .planNotes .noteComposer textarea:placeholder-shown:not(:focus){height:32px;margin:0}
  #hud .planNotes .noteComposer:not(:focus-within):has(textarea:placeholder-shown) .noteLine{display:none}
  #hud .planNotes .noteThread>.noteLine{margin:5px 0}
}
#hud dialog.importPages{border:0;width:min(438px,94vw);max-height:90vh;box-sizing:border-box;padding:14px 18px 16px;color:var(--ink);background:#0b1118f2;box-shadow:0 12px 50px #0008;overflow:auto;animation:lift .15s ease-out}
#hud dialog.importPages[open]{display:flex;flex-direction:column;gap:8px}
#hud .importPages::backdrop{background:#02060a77}
#hud .importPages header,#hud .importPages section,#hud .importPages footer{position:static;padding:0;background:none;backdrop-filter:none;display:flex;align-items:center;gap:6px}
#hud .importPages header{font-size:15px;font-weight:600;justify-content:space-between}
#hud .importPages header button{font-size:20px}
#hud .importPages strong,#hud .importPages section b{color:var(--a);margin-right:auto;overflow-wrap:anywhere}
#hud .importPages small,#hud .importPages p,#hud .importPages footer span{display:block;color:var(--dim);font-size:12px;line-height:1.45;margin:0}
#hud .importPages .pageList{overflow:auto;min-height:72px;max-height:42vh;scrollbar-width:thin}
#hud .importPages label{display:flex;align-items:flex-start;gap:11px;padding:9px;cursor:pointer;background:#ffffff06;overflow-wrap:anywhere}
#hud .importPages label:has(:checked){background:#87e8da12}
#hud .importPages label:hover{background:#ffffff17}
#hud .importPages input{appearance:auto;accent-color:var(--a);width:15px;min-width:0;height:15px;flex-shrink:0;margin:2px 0}
#hud .importPages label+label{margin-top:2px}
#hud .importPages .warning{color:#ffd096}
#hud .importPages footer{justify-content:space-between;gap:16px;margin-top:6px}
#hud .importPages footer button{background:var(--a);color:#082522;min-height:34px}
#hud .importPages footer button:hover{background:#b1faed}
#hud .pairReport{display:flex;align-items:center;gap:8px;min-height:23px;flex-shrink:0;color:var(--right);font-size:11px;background:#ffb4770e;padding-left:4px}
#hud .pairReport b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
#hud .pairReport small{color:var(--dim);font-size:11px}
#hud .pairReport button{font-size:16px;min-height:23px;width:25px}
#hud .evRow span.evTime{display:grid;place-items:center}
@container review (max-height:350px){#hud .pairPage:has(.pairReport) .pairPlot{display:none}}
#hud .evBody button.queryTotals,#hud .evBody button.refineQuery[aria-pressed=true]{color:var(--a);background:#87e8da10}
#hud .evBody button.queryTotals{min-height:22px;font-size:11px;padding-inline:7px}
#hud .queryApplied{display:flex;align-items:center;background:#87e8da10;margin:2px 0 3px}
#hud .queryApplied button:first-child{min-width:0;flex:1;justify-content:start;color:var(--a)}
#hud .queryApplied button:last-child,#hud button.queryRemove{font-size:17px;width:28px;padding:0;color:var(--dim)}
#hud .queryCondition{background:#ffffff08;margin:4px 0;padding:5px 7px}
#hud .queryCondition .evFilters:empty{display:none}
#hud .queryCondition .queryPick{flex:1;min-width:0;padding:0;justify-content:start}
#hud .queryCondition .queryPick small{color:var(--dim)}
#hud .queryCondition input[type=number]{width:75px}
#hud .queryCondition select[aria-label="Check aura on"]{max-width:85px}
#hud .queryCondition input[aria-label="Minimum stacks"]{width:44px}
#hud .queryCondition input:invalid{outline:1px solid #ff967b}
#hud p.queryHelp{color:#b4c3ce;margin:9px 5px 12px;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
#hud .queryActions button{padding-inline:7px}
#hud .queryFoot .applyQuery{color:#082522;background:var(--a);min-width:70px}
#hud .querySection{padding:9px 4px;color:var(--dim)}
#hud .querySummary small,#hud .queryChoices small{flex-shrink:0;text-align:right}
#hud .querySummary small{max-width:35%;min-width:0}
#hud .querySummary .evRank strong{min-width:40px}
@container review (max-width:360px){#hud .queryCondition{padding-inline:3px}#hud .queryCondition .evFilters{gap:3px}#hud .evFilters .refineQuery{padding-inline:4px}}
@container review (max-height:335px){#hud .queryApplied button{min-height:22px}#hud .evBody:has(.queryApplied) .evFilters,#hud .evBody:has(.queryApplied) .evTools{min-height:29px}}
#hud .evBody button.queryLive{width:44px;padding-inline:0}
#hud .evRow.upcoming{opacity:.62}
#hud .evRow.upcoming:hover,#hud .evRow.upcoming:focus-within{opacity:1}
#hud .evRow.liveEdge{box-shadow:inset 0 -1px var(--a);background:#87e8da13}
#hud .evRow.liveEdge .evTime{color:#bcfff5}
#hud .evList{overflow-anchor:none}
#hud .evFields select.relatedEvents{display:block;width:100%;margin:4px 0;color:var(--a);text-align:left;background:#87e8da0c;font-weight:600}
#hud .relatedEvents optgroup{background:#11181c;color:var(--a)}
#hud .evBody .queryApplied button:first-child img,#hud .evBody .queryApplied button:first-child .missingArt{height:17px;width:17px}
#hud .tracks .railTitle small img,#hud .tracks .railTitle small .missingArt{height:13px;width:13px;vertical-align:-2px}
#hud .defenseRows .defenseRate{background:#87e8da0c;padding:0 7px;min-height:32px}
#hud .defenseRate strong{color:var(--a);font-size:15px}
#hud .defenseInfo{font-size:11px;color:#b3c5cf;padding:4px 7px 8px}
#hud .defenseInfo summary{cursor:pointer}
#hud .defenseInfo summary:hover{color:var(--a)}
#hud .defenseRows .evRank{height:30px}
#hud .defenseRows .evRank:disabled{opacity:.55}
#hud .defenseRows .evRank>span:last-child{width:9px}
#hud .defenseRows .querySection{padding:10px 7px 5px}
#hud .defenseRows .queryHelp{margin:5px 7px}
@container review (max-width:390px){#hud .evScore .takenPrefix{display:none}#hud .evScore:has(.queryTotals) b{text-transform:capitalize}#hud .evScore:has(.queryTotals) button{padding-inline:4px;font-size:11px}}
#hud .mechMenu .evRank,#hud .mechRows .evRank{height:36px;background-color:#ffffff04}
#hud .mechMenu .evRank{--share:0%}
#hud .mechInfo b{font-size:12px}
#hud .mechInfo button{font-size:11px;padding:0 6px}
#hud .mechTools select{flex:1;min-width:0;width:0;text-overflow:ellipsis}
#hud .mechNotes{color:#a7bac8;font-size:11px;margin:3px 4px;max-height:24%;overflow:auto}
#hud .mechNotes summary{cursor:pointer}
#hud .mechNotes summary:hover{color:var(--a)}
#hud .mechAll .evRank{background:#78dac115;color:var(--a);margin-block:3px}
#hud .mechAll .evRank strong{color:var(--a)}
#hud .mechAll .evRank small{min-width:0}
#hud .mechRow{gap:1px}
#hud .mechRow button.evRank{width:0;flex:1;min-width:0}
#hud .mechRow .evCopy{line-height:1.28}
#hud .mechRow .evCopy small{min-width:0;text-align:left;font-size:10.5px}
#hud .mechRow .evRank:disabled{opacity:.68}
#hud .mechRow .evRank strong{min-width:0}
#hud .investigation button.mechOpen{font-size:11px;color:#edbd86;min-height:22px}
#hud .investigation button.mechOpen[aria-pressed=true]{background:#e8bc811a}
@container review (max-width:390px){
 #hud .eventActions{gap:2px;padding:0}
 #hud .eventActions button.queryTotals{padding:0 4px}
 #hud .eventActions span:last-child{font-size:10px;font-family:Consolas,monospace}
}
#hud .mechRow.atPlayhead{box-shadow:inset 2px 0 var(--a);background:#78dac113}
#hud .mechRow.atPlayhead .evTime{color:#bcfff5}
@container review (max-width:350px){#hud .mechRows+.evFoot span:first-child{overflow:hidden;text-overflow:ellipsis}}
#hud button.runClock{min-height:20px;justify-content:start;padding:0 5px 0 9px;font:12px Consolas,monospace}
#hud button.runClock:hover,#hud button.toolbox[aria-expanded=true]{color:var(--a)}
#hud .toolMenu{position:absolute;z-index:101;--veil:#080e15eb;box-shadow:0 10px 24px #0005;padding:5px;width:192px;max-height:92vh;overflow:auto;animation:lift .13s ease-out}
#hud .toolMenu button{width:100%;height:34px;gap:11px;justify-content:flex-start}
#hud .toolMenu button[aria-pressed=false] .toolCheck{visibility:hidden}
#hud .toolMenu button:hover{background:#b3efef15}
#hud .extraPanel{z-index:42;display:flex;flex-direction:column;container:review / size;--veil:#091119db;box-shadow:0 8px 26px #0005;resize:both;max-width:98vw;max-height:calc(100vh - 54px);min-height:min(170px,60vh);min-width:min(268px,95vw);animation:lift .15s ease-out}
#hud .extraPanel .head{height:34px;gap:7px;flex:none;background:#badff509}
#hud .extraPanel .head .close{min-width:34px;font:20px/1 "Segoe UI";color:#aec0cc}
#hud .extraPanel .head .close:hover{background:#e882702b;color:white}
#hud .toolGlyph{color:var(--a);display:flex}
#hud .toolMenu button[aria-pressed=false] .toolGlyph{color:#b4c7d7}
#hud .toolBody,#hud .toolList{display:flex;flex:1;min-height:0;flex-direction:column}
#hud .toolList{overflow:auto;scrollbar-width:thin}
#hud .toolList button{width:100%;flex:none;gap:8px;box-shadow:inset 0 -1px #ffffff08}
#hud .toolList .toolCurrent{background-color:#82ebdb12;box-shadow:inset 2px 0 var(--a)}
#hud .toolList b,#hud .toolList .cause,#hud .toolList small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;text-align:left}
#hud .toolList time,#hud .toolList small,#hud .toolFoot,#hud .graphFoot,#hud .graphFilters small{font-size:11px;font-weight:400;color:#abbeca}
#hud .toolFoot,#hud .graphFoot{display:flex;justify-content:space-between;padding:5px 12px;gap:6px;align-items:center}
#hud .graphTool{top:clamp(54px,calc(60vh - 246px),410px);left:min(22.5vw,284px);width:min(482px,76vw);height:244px;min-height:min(207px,70vh)}
#hud .deathsTool{top:68px;right:16px;width:min(394px,82vw);height:min(545px,67vh,var(--dock-edge,80vh) - 78px);min-height:min(320px,64vh);min-width:min(310px,96vw)}
#hud .resourcesTool{top:64px;right:clamp(166px,15.5vw,204px);width:clamp(310px,30vw,410px);height:min(440px,56vh,var(--dock-edge,74vh) - 74px);min-height:min(290px,66vh)}
#hud .rangeTool{top:clamp(54px,29vh,300px);right:16px;width:270px;min-width:min(204px,95vw);height:min(265px,42vh)}
#hud .splitsTool{top:72px;left:min(24vw,345px);width:min(394px,74vw);height:min(527px,68vh)}
#hud .graphFilters,#hud .graphLegend,#hud .seriesRow{display:flex;align-items:center;gap:6px}
#hud .graphFilters{padding:4px 10px;flex:none}
#hud .graphFilters select,#hud .seriesRow select{min-width:0;text-overflow:ellipsis;min-height:26px;padding:0 5px;background:#a5c8de0c}
#hud .graphFilters button{font-size:11px;min-height:25px;padding:0 4px;color:var(--a)}
#hud .graphFilters button:disabled{opacity:1;color:var(--dim)}
#hud .graphLegend{padding:0 10px 6px;gap:10px}
#hud .seriesRow{min-width:0;flex:1;border-left:3px solid var(--series);padding-left:4px}
#hud .seriesRow select,#hud .rangeTool select:first-child{flex:1}
#hud .seriesRow button{min-height:24px;padding:0 2px;color:var(--series)}
#hud .seriesRow img,#hud .deathItem img,#hud .seriesRow .missingArt,#hud .deathItem .missingArt{width:20px;height:20px}
#hud .graphPlot{position:relative;min-height:28px;flex:1;margin:0 10px;cursor:crosshair;touch-action:none;background:#03090f65;overflow:hidden}
#hud .graphPlot canvas{width:100%;height:100%}
#hud .graphPlot i{position:absolute;top:0;bottom:0;background:#f2faffcb;width:1px;pointer-events:none}
#hud i.graphProbe{background:#ffffff80}
#hud i.graphBand{background:#97c8ff23;border-inline:1px solid #bddeff8c}
#hud .graphPeak{position:absolute;top:3px;left:5px;padding:1px 3px;color:#c0d0dc;font-size:10px;background:#060a0fa6;pointer-events:none}
#hud .graphFoot span:nth-child(3){color:#e2eef7;font-weight:600;white-space:pre}
#hud .deathDetail .evTools select{width:63px}
#hud .deathDetail .deathSubject{font-size:15px}
#hud .deathDetail .deathCurve{position:relative;display:block;padding:0;flex:none;width:100%;height:clamp(34px,13cqh,84px);
 background:linear-gradient(180deg,#75ddaf12,#121a2200 60%,#ff7b7014),repeating-linear-gradient(#ffffff09 0 1px,transparent 1px 25%);cursor:crosshair}
#hud .deathCurve svg{width:100%;height:100%;display:block;pointer-events:none}
#hud .deathCurve path{fill:none;stroke:#77debc;stroke-width:1.75;stroke-linejoin:round}
#hud .deathCurve path.area{fill:#63deab20;stroke:none}
#hud .deathCurve em{position:absolute;bottom:0;width:4px;margin-left:-2px;background:#ff8676c9;pointer-events:none}
#hud .deathCurve em.heal{background:#89f9a5bd}
#hud .deathCurve em.absorbed{background:#91caffbd}
#hud .deathCurve i{position:absolute;z-index:1;top:0;bottom:0;background:#fff;width:1px;box-shadow:0 0 5px #fff6}
#hud .deathCurve span{position:absolute;left:5px;bottom:3px;padding:2px 4px;background:#0b0f18ba;color:#c1e9dd;font-size:11px}
#hud .recapHits{position:absolute;top:0;left:0;z-index:18;pointer-events:none}
#hud .recapHits span{position:absolute;left:24px;bottom:0;display:flex;align-items:center;gap:5px;white-space:nowrap;
 font:800 21px/1 "Segoe UI",sans-serif;font-variant-numeric:tabular-nums;letter-spacing:-.03em;color:#ff8472;
 text-shadow:0 2px 2px #000,-1px -1px 1px #000,1px -1px 1px #000,0 0 6px #000;transform-origin:left center}
#hud .recapHits img{width:21px;height:21px;box-shadow:0 0 0 1px #000b,0 2px 6px #000c}
#hud .recapHits .benefit{left:auto;right:24px;color:#84ffad;transform-origin:right center}
#hud .recapHits .absorbed{color:#8cd7ff;font-size:16px}
#hud .recapHits [hidden]{display:none}
#hud .deathRecord.liveEdge{box-shadow:inset 2px 0 var(--a);background:#88fde418}
#hud .deathDetail .deathNumbers strong{white-space:nowrap}
#hud .deathDetail .evLethal img{height:25px;width:25px}
#hud .deathDetail .stacks{color:#ffd18d;white-space:nowrap}
#hud .deathDetail .evAccent{background:var(--a);color:#08241e;padding:0 12px;height:29px}
#hud .deathDetail .taken{color:#ff9e92}
#hud .deathDetail .healed{color:#8ae2ab}
#hud .deathDetail .shielded{color:#9dd4ff}
#hud .deathDetail .deathNumbers{justify-content:space-between;font-size:12px;flex-wrap:wrap}
#hud .deathDetail .deathTrend strong{white-space:nowrap;color:#ffc1ac}
#hud .deathLabels{display:flex;align-items:center;font-size:11px;color:var(--dim);height:24px;flex:none;background:#badff509;text-align:center}
#hud .deathLabels span:first-child,#hud .deathRecord .evTime{width:52px;flex:none}
#hud .deathLabels span:last-child{width:63px}
#hud .deathRecord .evHit{gap:7px;padding:0 3px 0 0}
#hud .deathRecord .evHit .evCopy{text-align:left}
#hud .deathRecord .deathHp{flex:none;width:52px;font:12px/21px Consolas,monospace;text-align:right;padding-right:4px;background:linear-gradient(90deg,#7ecbb339 var(--hp,0%),#96abc10a 0)}
#hud .deathDetail .evLife select{min-width:0;max-width:38%}
@container review (max-height:370px){
  #hud .deathLabels{display:none}
}
#hud .nearItem{background:linear-gradient(90deg,#8ae4ce16 var(--distance),transparent var(--distance))}
#hud .nearItem:hover{background-color:#ffffff12}
#hud .splitSummary{display:flex;justify-content:space-between;padding:7px 12px 9px}
#hud .splitSummary div{display:grid;gap:2px}
#hud .splitSummary small,#hud .splitLabels{font-size:11px;color:#afbfcb}
#hud .splitItem{display:grid;grid-template-columns:minmax(0,1fr) 34px 43px 54px;text-align:right;padding:0 10px;gap:8px;min-height:32px}
#hud .splitItem.splitLabels{align-items:center;min-height:23px;background:#a1c9eb09}
#hud .splitItem div{display:flex;align-items:center;gap:7px;min-width:0}
#hud .splitItem canvas{width:22px;height:22px;flex:none}
#hud .splitItem small,#hud .splitItem>b{text-align:right}
#hud .splitItem .gapWarn{color:#f3be80;flex:none}
#hud .splitLabels span:first-child{text-align:left}
@container review (max-width:399px){
  #hud .graphLegend{align-items:stretch;flex-direction:column;gap:4px}
  #hud .graphFilters{gap:2px;padding-inline:5px}
  #hud .graphFilters select{padding:0 2px;font-size:11px}
  #hud .graphFilters button{font-size:10px}
}
@container review (max-width:320px){
  #hud .splitItem canvas{display:none}
  #hud .splitItem{gap:4px;padding-inline:6px}
  #hud .graphFoot{font-size:10px;padding-inline:7px}
}
#hud .extraPanel.raised{z-index:56}
#hud .extraPanel .evEmpty{padding:10px 12px;color:var(--dim);font-size:12px}
#hud:has(> .resourcesTool:not([hidden],.undocked)) .graphTool:not(.undocked){
  width:clamp(290px,100vw - min(22.5vw,284px) - clamp(166px,15.5vw,204px) - clamp(310px,30vw,410px) - 10px,482px)
}
@media(max-width:1030px){
  #hud .resourcesTool{right:10px}
  #hud:has(> .resourcesTool:not([hidden],.undocked)) .graphTool:not(.undocked){left:10px;width:clamp(280px,100vw - 338px,450px)}
}
@media(max-width:620px){
  #hud .graphTool,#hud .resourcesTool,#hud .deathsTool,#hud .splitsTool,#hud .rangeTool{left:6px;right:auto;max-width:calc(100vw - 12px)}
}
#hud .toolMenu{width:218px}
#hud .toolMenu>small{display:block;color:#a6bbc9;padding:7px 10px 3px;text-transform:uppercase;letter-spacing:1.1px;font-size:10px;font-weight:600}
#hud .recentTool{left:min(284px,23vw);top:66px;width:min(594px,78vw);height:calc(103px + var(--lane-count,1)*42px);min-height:151px;max-height:min(calc(var(--dock-edge,80vh) - 176px),62vh,740px)}
#hud .unitCard .unitRecap{width:100%;margin-top:4px;color:#ffb5a6;background:#ff998b10}
#hud .recentTool.undocked{height:min(calc(103px + var(--lane-count,1)*42px),calc(var(--bottom-timeline,100vh) - var(--move-y,66px)))}
#hud .castLanes{overflow-x:hidden;scrollbar-gutter:stable}
#hud .castLane{height:42px;background:#0207113d;display:flex;align-items:center;box-shadow:inset 0 -1px #fff1}
#hud .castCompare{padding:4px 8px;min-height:36px}
#hud .castCompare input{min-width:0;flex:1;background:#ffffff0b;height:27px;font:12px "Segoe UI";color:inherit;border:0;padding:0 7px;user-select:text}
#hud button.reviewSubject{color:var(--a);max-width:44%;overflow:hidden;white-space:nowrap;display:block;text-overflow:ellipsis;min-height:25px;padding:0 5px;text-align:left;flex:none}
#hud .evBody button.reviewSubject{align-self:start;max-width:100%}
#hud .castRuler{height:24px;flex:none;display:flex;align-items:center;overflow:hidden;font-size:11px;color:var(--dim);position:relative}
#hud .castClock{color:var(--a);padding-left:9px;display:block;background:#10171e;z-index:1;line-height:24px;box-sizing:border-box}
#hud .castAxis{position:relative;flex:1;height:100%}
#hud .castAxis span{position:absolute;left:50%;margin-left:50%;transform:translateX(-50%);line-height:22px;font-size:10px}
#hud .castAxis span:after{content:"";position:absolute;bottom:-2px;left:50%;height:4px;width:1px;background:#cfe6ed66}
#hud .castLaneTitle,#hud .castCompare{display:flex;align-items:center;gap:4px}
#hud .castLaneTitle{width:26%;min-width:86px;max-width:174px;height:40px;flex-direction:column;align-items:stretch;gap:0}
#hud .castLaneTitle button.castActor,#hud .castLaneTitle button.castLaneNow{height:19px;min-height:19px;padding:0 8px;justify-content:start;display:block;overflow:hidden;text-overflow:ellipsis;text-align:left;white-space:nowrap}
#hud .castLaneTitle button.castLaneNow{font-size:11px;color:#a6b3be;font-weight:400;line-height:19px}
#hud .castLaneTitle button.castLaneNow.casting{color:white}
#hud .castLaneTitle button.castLaneNow span{position:relative}
#hud .castLaneTitle button.castLaneNow small{display:none}
#hud .castLaneStrip:after{content:"";position:absolute;left:50%;top:0;bottom:0;background:#9ce3d6c9;width:1px;pointer-events:none}
#hud .castLaneTitle select,#hud .castCompare select{min-width:0;min-height:25px;height:25px;padding:0 3px;font-size:12px;background:#e6f4ff0a;text-overflow:ellipsis}
#hud .castLaneTitle select{width:31%;max-width:180px}
#hud .castLaneTitle button{min-height:26px;height:26px;color:var(--dim);padding:0 5px}
#hud .castLaneTitle button.castActor{font-size:13px;flex-shrink:0}
#hud .castLaneTitle .castLaneNow{position:relative;min-width:0;flex:1;justify-content:space-between;color:var(--ink);gap:4px}
#hud .castLaneNow span,#hud .castLaneNow small{z-index:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 3px #010507}
#hud .castLaneNow small{font-size:11px;color:#c7d4da;flex-shrink:0}
#hud .castLaneNow.interrupted small{color:#ffa7a1}
#hud .castLaneNow i{position:absolute;inset:1px 0;background:#4fcfbf40;transform-origin:left;box-shadow:inset -1px 0 #91fff4}
#hud .castLaneStrip{position:relative;overflow:hidden;flex:1;background:linear-gradient(to right,#ffffff04 50%,#0002 50%);cursor:crosshair}
#hud .castLaneRail{position:absolute;top:0;left:50%;bottom:0;width:1px}
#hud .castLaneRail .castToken.upcoming{opacity:.55}
#hud .castLaneRail .castToken.upcoming:hover{opacity:1}
#hud .castLaneRail .castToken{position:absolute;display:block;padding:0;width:25px;height:25px;min-height:25px;box-shadow:0 1px 3px #000b}
#hud .castToken img,#hud .castToken .missingArt{display:block;height:100%;width:100%;pointer-events:none}
#hud .castToken:after{content:"";position:absolute;inset:0;box-shadow:inset 0 0 0 1px #e4ffff22}
#hud .castToken.casting:after{box-shadow:inset 0 0 0 2px var(--a)}
#hud .castToken.interrupted:after{background:linear-gradient(45deg,transparent 46%,#ff7b78 47% 54%,transparent 55%);box-shadow:inset 0 0 0 1px #f87474}
#hud .castToken.unconfirmed:after{content:"?";font-weight:700;text-shadow:0 1px 3px #000;display:grid;place-items:end;background:#0709124f}
#hud .castToken:hover:after{box-shadow:inset 0 0 0 2px white}
#hud .castGap{font-size:11px;color:#acbbc5;line-height:30px;padding:0 6px}
#hud .castCompare button{min-height:24px;padding:0 6px;color:var(--a)}
#hud .castCompare select{color:#d8e6eb}
#hud .castCompare+span{color:#93abb8}
#hud .recentTool .toolFoot{padding:2px 9px 5px;height:32px}
#hud .timersTool,#hud .responseTool{width:min(386px,78vw);height:min(395px,52vh);min-height:min(215px,55vh);top:58px;right:min(205px,17vw)}
#hud .responseTool{right:auto;left:min(284px,23vw);top:clamp(58px,15vh,156px);width:min(414px,76vw);height:min(358px,49vh)}
#hud .toolBody .watchBody{padding:1px 6px 0}
#hud .watchFilters{gap:4px;padding-bottom:4px;min-height:39px}
#hud .watchFilters select{width:34%;max-width:139px;min-width:0;text-overflow:ellipsis;padding-inline:3px}
#hud .watchFilters input{width:0;min-width:0;flex:1;border:0}
#hud .watchFilters button{padding-inline:6px;min-height:29px;font-size:11px}
#hud .watchFilters button[aria-pressed=true]{background:#69e8c217}
#hud .watchBody .evRow{align-items:center}
#hud .watchBody .evFoot{font-size:11px;gap:2px;white-space:nowrap}
#hud .watchBody .watchStar{min-height:36px;width:25px;padding:0;color:#a1b7c8;font-size:17px}
#hud .watchBody .watchStar[aria-pressed=true]{color:#ffdc91}
#hud .watchBody .watchDetail{height:40px;padding:0 4px;justify-content:start;flex:1;gap:7px;min-width:0;text-align:left}
#hud .watchDetail img,#hud .watchDetail .missingArt{height:26px;width:26px;flex:none}
#hud .watchDetail .responseAction{width:19px;height:19px}
#hud .watchCopy{min-width:0;flex:1}
#hud .watchCopy b,#hud .watchCopy small,#hud .timerState small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .watchCopy b{font-size:12px}
#hud .watchCopy small,#hud .timerState small,#hud .watchOutcome small{font-size:11px;font-weight:400;color:#aec0cd}
#hud .watchBody button.timerLast{color:#b4cfdf;font-size:11px;font-weight:400;width:51px;height:36px;padding:0}
#hud .timerState,#hud .watchOutcome{text-align:right;font-size:12px}
#hud .timerState{width:82px;padding-right:3px}
#hud .watchOutcome{width:60px}
#hud .watchOutcome small{display:block}
#hud .watchOutcome .dispel{color:#9ed1ff}
#hud .watchOutcome .interrupt{color:#ffb18e}
#hud .timerState.watchActive small{color:var(--a);font-weight:600}
#hud .watchBody .liveEdge{background:#8adfcd0e;box-shadow:inset 2px 0 var(--a)}
#hud .watchBody .upcoming{opacity:.68}
@container review (max-width:357px){
  #hud .castCompare+span,#hud .responseEntry .responseAction{display:none}
  #hud .watchBody .timerLast{display:none}
  #hud .watchBody .watchDetail{gap:4px}
  #hud .watchDetail img{height:22px;width:22px}
  #hud .watchBody .watchStar{width:23px}
  #hud .timerState{width:72px}
  #hud .watchBody .evFoot{font-size:10px;overflow:hidden}
  #hud .watchBody .evFoot span{overflow:hidden;text-overflow:ellipsis}
  #hud .watchOutcome{width:51px}
  #hud .watchBody .responseEntry .evTime{font-size:10px}
  #hud .castLaneTitle button:not(.castLaneNow){padding:0 3px}
}
@media(max-width:620px){
  #hud .recentTool,#hud .timersTool,#hud .responseTool{left:6px;right:auto;max-width:calc(100vw - 12px)}
}
#hud .watchBody .evFoot select{min-height:21px;height:21px;font-size:11px;color:#c4d6e0;min-width:0;padding:0 3px}
#hud .auraWatchTool{top:58px;right:min(205px,17vw);width:min(386px,78vw);height:min(395px,52vh);min-height:min(225px,58vh)}
#hud .auraWatchPick,#hud .auraWatchControls{gap:4px;padding-block:2px}
#hud .auraWatchPick select,#hud .auraWatchControls select{padding-inline:3px;min-width:0;text-overflow:ellipsis}
#hud .auraWatchPick select:first-of-type,#hud .auraWatchControls select:last-of-type{flex:1}
#hud .auraWatchControls select:first-of-type{width:37%}
#hud .watchIcon img,#hud .watchIcon .missingArt{width:26px;height:26px;display:block}
#hud .auraWatchList .auraRow{grid-template-columns:38% auto 55px 25px}
#hud .auraWatchList .auraWho b{overflow:hidden;text-overflow:ellipsis}
#hud .auraWatchList .auraWho small{color:#ffdc91}
#hud .auraWatchList .auraWho small:empty{display:none}
#hud .responseTool{height:min(358px,49vh,calc(var(--dock-edge,74vh) - clamp(58px,15vh,156px) - 6px))}
#hud:has(> :is(.auraWatchTool,.timersTool,.resourcesTool):not(.undocked,[hidden])) .recentTool:not(.undocked){
  width:clamp(290px,calc(100vw - min(284px,23vw) - min(205px,17vw) - 396px),437px)
}
#hud:has(> .recentTool:not(.undocked,[hidden])) .responseTool:not(.undocked){
  left:auto;right:min(205px,17vw);top:58px;width:min(386px,78vw)
}
#hud:has(> .responseTool:not(.undocked,[hidden])) .recentTool:not(.undocked){
  width:clamp(290px,calc(100vw - min(284px,23vw) - min(205px,17vw) - 396px),437px)
}
@media(min-width:1040px){
  #hud:not(.planning):has(> :is(.timersTool,.auraWatchTool,.responseTool):not(.undocked,[hidden])) .units:not(.council){
    left:auto;right:max(50vw - 157px,calc(min(205px,17vw) + 394px));width:clamp(162px,calc(100vw - min(205px,17vw) - 678px),314px)
  }
}
@media(max-width:1100px){
  #hud:has(> .recentTool:not(.undocked,[hidden])) :is(.auraWatchTool,.timersTool,.responseTool):not(.undocked){right:8px;left:auto;width:min(376px,46vw)}
  #hud:has(> :is(.auraWatchTool,.timersTool,.responseTool):not(.undocked,[hidden])) .recentTool:not(.undocked){left:8px;width:min(437px,49vw)}
}
#hud .castLaneStrip{height:41px}
#hud .castLaneRail .castToken{top:8px;transform:translateX(-50%)}
#hud .castToken small:not(:empty){position:absolute;bottom:-1px;right:-1px;z-index:1;min-width:14px;color:#fff4d8;background:#100e0ded;font-size:11px;line-height:14px;pointer-events:none}
#hud .watchBody .evFoot select{max-width:92px}
@container review (max-width:345px){#hud .responseTool .watchBody .evFoot>span:last-child{display:none}}
#hud .extraPanel{resize:none}
#hud .windowResize{position:absolute;z-index:5;touch-action:none}
#hud .windowResize.n,#hud .windowResize.s{left:10px;right:10px;height:4px;cursor:ns-resize}
#hud .windowResize.w,#hud .windowResize.e{top:10px;bottom:10px;width:4px;cursor:ew-resize}
#hud .windowResize.ne,#hud .windowResize.nw,#hud .windowResize.se,#hud .windowResize.sw{width:10px;height:10px}
#hud .windowResize:is(.n,.nw,.ne){top:0}
#hud .windowResize:is(.s,.sw,.se){bottom:0}
#hud .windowResize:is(.w,.nw,.sw){left:0}
#hud .windowResize:is(.e,.ne,.se){right:0}
#hud .windowResize:is(.nw,.se){cursor:nwse-resize}
#hud .windowResize:is(.ne,.sw){cursor:nesw-resize}
#hud .windowResize.se{box-shadow:inset -2px -2px #cfe2e54d}
#hud .windowResize:hover{background:#94e6d767}
@media(max-width:1399px),(max-height:820px){
  #hud.manyTools{--small-tool-width:clamp(268px,calc(33.333vw - 12px),386px)}
  #hud.manyTools .panel.extraPanel:is(.timersTool,.auraWatchTool,.responseTool):not(.undocked){
    min-height:178px;height:clamp(178px,(var(--dock-edge,74vh) - 66px)/2,340px);
    width:var(--small-tool-width)
  }
  #hud.manyTools .panel.extraPanel:is(.statisticsTool,.petsTool,.inspectTool,.meleeTool,.consumablesTool,.rankingsTool):not(.undocked){
    width:clamp(330px,calc(33.333vw - 12px),460px)
  }
  #hud.manyTools .panel.extraPanel.recentTool:not(.undocked){width:var(--small-tool-width);left:calc(var(--small-tool-width) + 16px);top:166px}
}
@media(min-width:950px) and (max-width:1100px){
  #hud:not(.manyTools):has(> .recentTool:not(.undocked,[hidden])) :is(.auraWatchTool,.timersTool,.responseTool):not(.undocked){
    right:8px;top:58px;width:clamp(278px,100vw - 667px,373px);height:min(357px,calc(var(--dock-edge,74vh) - 65px))
  }
  #hud:not(.manyTools):has(> :is(.auraWatchTool,.timersTool,.responseTool):not(.undocked,[hidden])) .recentTool:not(.undocked){
    left:284px;width:clamp(278px,100vw - 284px - clamp(278px,100vw - 667px,373px) - 18px,379px)
  }
}
@container review (max-height:225px){
  #hud .auraWatchControls select,#hud .auraWatchPick select{height:24px;min-height:24px}
  #hud .auraWatchControls,#hud .auraWatchPick{min-height:26px;padding:1px 0}
  #hud .auraWatchList .auraRow{min-height:28px}
  #hud .auraWatchList .auraRow button{min-height:27px}
  #hud .watchBody .evFoot{min-height:21px}
}
#hud .inspectTool,#hud .meleeTool{top:64px;left:min(250px,20vw);width:min(434px,95vw);height:min(526px,calc(var(--dock-edge,74vh) - 74px));min-height:min(278px,64vh);min-width:min(320px,96vw)}
#hud .meleeTool{left:auto;right:min(340px,22vw);width:min(394px,95vw);height:min(386px,calc(var(--dock-edge,74vh) - 74px))}
#hud :is(.inspectTool,.meleeTool) .evBody :where(button,select){min-height:28px;padding:0 7px;gap:6px}
#hud .inspectTool .inspectTabs{overflow-x:auto}
#hud .inspectTool .inspectTabs button{padding-inline:3px}
#hud .meleeTool .meleeSummary button{flex:none}
#hud .meleeTool .meleeSummary select{text-overflow:ellipsis}
#hud .meleeTool .evEmpty{margin:0}
#hud .investigation{resize:none}
@media(min-width:984px) and (max-width:1330px){
  #hud:not(.planning):has(> .investigation:not([hidden],.undocked)):has(.extraPanel:not([hidden],.undocked) ~ .extraPanel:not([hidden],.undocked)) :is(.investigation,.inspectTool,.meleeTool,.petsTool,.statisticsTool,.consumablesTool,.rankingsTool):not(.undocked){
    width:calc((100vw - 32px)/3)
  }
}
#hud .inspectTool .inspectIdentity{flex:1;min-width:0;padding:5px 0;line-height:1.35}
#hud .secondGraphTool{top:64px;left:min(22.5vw,284px);width:min(482px,76vw);height:244px;min-height:min(207px,70vh)}
@media(max-height:820px){
  #hud:has(> .graphTool:not([hidden],.undocked)):has(> .secondGraphTool:not([hidden],.undocked)) :is(.graphTool,.secondGraphTool):not(.undocked){
    height:clamp(190px,calc((var(--dock-edge,74vh) - 74px)/2),244px);min-height:min(190px,70vh)
  }
  #hud:has(> .secondGraphTool:not([hidden],.undocked)) .graphTool:not(.undocked){top:60px}
  #hud:has(> .graphTool:not([hidden],.undocked)) .secondGraphTool:not(.undocked){top:clamp(258px,calc((var(--dock-edge,74vh) + 62px)/2),312px)}
}
#hud .statisticsTool,#hud .petsTool{top:64px;left:min(282px,20vw);width:min(538px,96vw);height:min(490px,calc(var(--dock-edge,74vh) - 74px));min-height:min(260px,68vh);min-width:min(330px,96vw)}
#hud .petsTool{left:auto;right:min(225px,16vw);width:min(466px,96vw);height:min(370px,calc(var(--dock-edge,74vh) - 74px));min-height:min(213px,65vh)}
#hud .tableView{padding:4px 8px 0}
#hud .tableView button,#hud .tableView select{min-height:26px;padding:0 5px}
#hud .statFilters,#hud .statChips,#hud .statInfo{display:flex;align-items:center;gap:4px;flex:none}
#hud .statFilters{padding:1px 0 4px}
#hud .statFilters select{flex:1;min-width:0;background:#d4edff0b;text-overflow:ellipsis}
#hud .statFilters select:first-child{flex:1.42}
#hud .statFilters button,#hud .statInfo button:not(:disabled){color:var(--a);background:#87e8da0f}
#hud .statChips{overflow-x:auto;scrollbar-width:thin;padding-bottom:3px}
#hud .statChips button{max-width:70%;flex:none;gap:6px;color:#a6e7dd;background:#87e8da16}
#hud .statChips span{overflow:hidden;text-overflow:ellipsis}
#hud .statChips i{font-style:normal;font-size:15px}
#hud .statChips img{width:17px;height:17px}
#hud .statInfo{height:30px;font-size:11px;color:#afbfcb;white-space:nowrap;gap:3px}
#hud .statInfo button{font-size:11px;padding:0 4px}
#hud .statInfo button:disabled{opacity:1;color:#b1bfcb}
#hud .statInfo strong{font-size:16px;color:var(--ink);padding-left:4px}
#hud .statInfo input{min-width:0;width:clamp(72px,31cqw,180px);color:var(--ink);padding:3px 6px;border:none;background:#eef9ff0a;font:12px "Segoe UI";margin-right:6px}
#hud .statInfo input::placeholder{color:var(--dim)}
#hud .statInfo input:focus{outline:1px solid var(--a)}
#hud .statGrid,#hud .ownedRow{display:flex;align-items:center;text-align:right;font-size:12px;padding:0 3px}
#hud .statColumns{height:27px;background:#a0ccdc09;color:#afbfcb;flex:none;padding-right:8px}
#hud .statColumns button,#hud .statColumns span{font-size:11px}
#hud .statGrid>*{width:48px;flex:none;justify-content:flex-end;padding:0 4px}
#hud .statRow,#hud .ownedRow{position:absolute;left:0;right:0;box-shadow:inset 0 -1px #ffffff0a}
#hud .statRow{background:linear-gradient(90deg,#6fd6c521 var(--share),transparent var(--share))}
#hud .statGrid .statName,#hud .ownedRow .statName{flex:1;min-width:0;text-align:left;justify-content:flex-start;align-self:stretch}
#hud .statRow .statName,#hud .ownedRow .statName{gap:7px;line-height:1.25}
#hud .statGrid .statAmount,#hud .ownedRow .statAmount{flex:none;width:87px;justify-content:flex-end;align-self:stretch}
#hud .statRow .statAmount,#hud .ownedRow .statAmount{color:#a7e8dd}
#hud .statGrid .statRate,#hud .statGrid .statAverage{width:76px;color:#c3d0db}
#hud .statGrid :is(.statCrit,.statZero){width:43px}
#hud .tableView:not(.hasOutcomes) :is(.statCrit,.statZero),#hud .statGrid .statAverage{display:none}
#hud .statRow:hover,#hud .ownedRow:hover{background-color:#b9daef0d}
#hud .ownedRow .evTime,#hud .ownedRow .petSummons{font-size:11px;color:#a9bac7}
#hud .ownedRow .petSummons{width:82px}
#hud .ownedRow .evTime{width:73px;color:#abdcd7}
@container review (min-width:630px){#hud .statGrid .statAverage{display:block}#hud .statGrid button.statAverage{display:flex}}
@container review (max-width:495px){#hud .statGrid :is(.statCrit,.statZero){display:none}}
@container review (max-width:445px){#hud .ownedRow .petSummons{display:none}}
@container review (max-width:410px){
  #hud .statGrid .statRate{display:none}
  #hud .statInfo strong{font-size:13px}
  #hud .tableView .statInfo button,#hud .statInfo{font-size:10px;padding:0 2px}
  #hud .tableView .statFilters select{font-size:11px;padding:0 2px}
  #hud .statGrid .statAmount,#hud .ownedRow .statAmount{width:78px}
}
@media(max-height:660px){#hud .toolMenu button{height:30px}}
#hud .objectTool{position:absolute;top:106px;right:min(14vw,208px);display:flex;flex-direction:column;z-index:78;width:min(334px,94vw);min-width:min(263px,94vw);max-width:96vw;height:clamp(244px,calc(var(--dock-edge,74vh) - 114px),446px);min-height:min(198px,62vh);max-height:calc(100vh - 54px);box-shadow:0 10px 24px #0005;background:#0b131beb;animation:lift .13s ease-out;container:objects / inline-size}
#hud.detached .objectTool:not(.undocked){right:16px}
#hud .objectTool.raised{z-index:87}
#hud .objectTool .head{height:34px;background:#a0e9df0c;padding:0 4px;gap:6px;flex:none}
#hud .objectTool .close{font-size:20px;min-width:32px}
#hud .objectFilters{display:grid;grid-template-columns:1.35fr 1fr;padding:6px;gap:4px}
#hud .objectFilters :is(input,select){min-width:0;padding:3px 6px;background:#aecbe20d;color:var(--ink);border:0;font:12px "Segoe UI";height:27px;min-height:0;text-overflow:ellipsis}
#hud .objectFilters input{grid-column:span 2}
#hud .objectFilters input::placeholder{color:var(--dim)}
#hud .objectFilters input:focus{outline:1px solid var(--a)}
#hud .objectItem,#hud .objectFoot{display:flex;align-items:center;gap:4px;padding:0 7px;box-shadow:inset 0 -1px #ffffff0d;font-size:11px;color:var(--dim)}
#hud .objectItem{position:absolute;left:0;right:0}
#hud .objectItem button,#hud .objectFoot button{font-size:11px;padding:0 5px}
#hud .objectFoot{min-height:33px;flex:none;background:#abc6cf09}
#hud .objectFoot button:first-of-type{color:var(--a)}
#hud .objectItem .objectPick{flex:1;align-self:stretch;min-width:0;text-align:left;color:var(--ink);font-size:12px}
#hud .objectItem .objectPick[aria-pressed=true]{background:#87e8da14;box-shadow:inset 2px 0 var(--a);color:var(--a)}
#hud .objectPick :is(b,small){display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .objectPick small{font-size:11px;color:var(--dim);font-weight:400}
#hud .objectPick :is(i,img,.raidMark){display:grid;place-items:center;flex:none;width:23px;height:23px;font:600 11px "Segoe UI";color:var(--tone);background-color:#d6e0e90c}
#hud .objectTool .evEmpty{font-size:12px;color:var(--dim);text-align:center}
#hud .drawingTool .inkStyle{margin:4px 11px;font-size:12px}
#hud .inkStyle summary{cursor:pointer;color:var(--a);padding:6px 0;min-height:27px;box-shadow:inset 0 1px #ffffff10}
#hud .inkStyle summary span{float:right;color:var(--dim);font-size:11px}
#hud .inkStyle>div{display:grid;grid-template-columns:41px minmax(73px,1fr) minmax(66px,1fr);gap:7px}
#hud .drawingTool .inkStyle input{height:30px;font-size:12px;min-width:0}
#hud .inkStyle input[type=color]{padding:1px 3px;cursor:pointer}
#hud .inkStyle input.mixed{opacity:.5}
#hud .inkStyle>label{display:flex;align-items:center;gap:10px;margin-top:6px}
#hud .inkStyle select{min-width:0;flex:1;background:#ffffff11;min-height:26px}
#hud .inkStyle select:hover{background:#ffffff1a}
#hud .flag.inkLabel.marked{box-shadow:0 0 0 2px #10141a,inset 0 0 0 1.5px var(--drawing-color)}
#hud .consumablesTool{top:64px;left:min(250px,20vw);width:min(505px,95vw);height:min(555px,calc(var(--dock-edge,74vh) - 74px));min-height:min(234px,68vh);min-width:min(310px,96vw)}
#hud .supplyView{--art:22px;--unit:clamp(82px,26cqw,170px);gap:1px}
#hud .supplyView .evTools select{width:0;min-width:0;flex:1.55}
#hud .supplyView .evTools small{font-size:11px;color:var(--dim)}
#hud .supplyView :is(.evTools button,.supplyJump,.supplyEntry button){padding-inline:7px;min-height:28px}
#hud .supplyView :is(b,.supplyPlayer){white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;max-width:100%;font:600 12px "Segoe UI";text-align:left}
#hud .supplyView .supplyHeader,#hud .supplyView .supplyRow{display:grid;grid-template-columns:var(--unit) 1fr 38px;align-items:center;width:100%;padding:5px 6px;gap:4px;text-align:left;justify-items:start}
#hud .supplyView .grouped{grid-template-columns:var(--unit) 1fr 1.36fr 2.25fr 1.9fr}
#hud .supplyHeader{background:#15202b;position:sticky;top:0;z-index:2;color:#b1bfce;font-size:11px}
#hud .supplyHeader button{font:inherit;color:inherit;min-height:20px;padding:0;gap:4px}
#hud .supplyHeader button:hover{color:var(--a)}
#hud .supplyHeader small{color:var(--a);font-size:11px}
#hud .supplyView :is(.supplyRow,.supplyEntry){min-height:34px;box-shadow:inset 0 -1px #ffffff0c}
#hud .supplyIcons{display:flex;gap:3px;flex-wrap:wrap;color:var(--dim);font-size:12px}
#hud .supplyIcons>span{display:flex;position:relative}
#hud .supplyView :is(img,.missingArt){width:var(--art);height:var(--art);flex:none;outline:1px solid #fff2;border-radius:2px}
#hud .supplyIcons small{position:absolute;right:-1px;bottom:-2px;min-width:11px;font:bold 11px "Segoe UI";color:white;text-shadow:0 1px 2px black;background:#080e15cb;text-align:center}
#hud .supplyRow strong{justify-self:end;padding-right:6px;color:var(--a)}
#hud .supplyRow .noSnapshot{grid-column:2/-1;color:var(--dim);font-size:11px}
#hud .supplyView .supplyEntry{width:100%;display:flex;align-items:center;justify-content:flex-start;gap:8px;padding:4px 7px;font-size:12px}
#hud .supplyView .supplyEntry.now{background:#8fffe912;box-shadow:inset 2px 0 var(--a)}
#hud .supplyView .supplyEntry small,#hud .supplyOther summary{font-size:11px;color:#b5c3cc}
#hud .supplyView .supplySpell{min-width:0;flex:1;display:flex;gap:7px;justify-content:flex-start}
#hud .supplyView .supplyJump{color:var(--a);font-variant-numeric:tabular-nums}
#hud .supplyOther summary{padding:9px 5px;cursor:pointer}
@container review (max-width:420px){
 #hud .supplyHeader small{display:none}
 #hud .supplyView{--art:18px;padding-inline:5px}
 #hud .supplyView :is(.supplyHeader,.supplyRow,.supplyEntry){gap:2px;padding-inline:3px}
 #hud .supplyView .supplyIcons{gap:2px}
 #hud .supplyView .supplyPlayer{font-size:11px}
 #hud .supplyView :is(.evTools button,.supplyEntry button){padding-inline:4px;font-size:11px}
 #hud .supplyView .evFoot{font-size:10px}
}
#hud .rankingsTool{top:64px;left:min(266px,21vw);width:min(467px,96vw);height:min(528px,calc(var(--dock-edge,74vh) - 74px));min-height:min(264px,72vh);min-width:min(320px,96vw)}
#hud .rankView{font-size:12px;gap:3px;overflow:auto;scrollbar-width:thin}
#hud .rankLead{display:flex;align-items:center;gap:9px;padding:4px 3px 1px}
#hud .rankLead b,#hud .rankRow b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
#hud .rankLead small,#hud .rankNote,#hud .rankHelp{color:#bdcbd5;font-size:11px;line-height:1.45}
#hud .rankLead small,#hud .rankClock{flex:none}
#hud .rankClock{color:var(--a);margin-left:auto;font-variant-numeric:tabular-nums}
#hud .rankView button:not(.rankRow){min-height:26px;padding-inline:6px}
#hud .rankFields{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
#hud .rankFields select{width:100%;min-width:0}
#hud .rankHelp,#hud .rankNote{display:block;padding:3px}
#hud .rankState{background:#e5ad5d14;color:#fbd09a;padding:6px}
#hud .rankWho{font-size:11px;line-height:1.4;color:#cad7df;padding:4px;background:#a0e9df08}
#hud .rankWho div:first-child{color:var(--a);font-weight:600}
#hud .rankList{display:flex;flex-direction:column;min-height:92px;overscroll-behavior:contain}
#hud .rankList :is(.rankHead,.rankRow){flex:none;display:grid;align-items:center;text-align:right;grid-template-columns:31px minmax(0,1fr) 64px 65px 56px;gap:6px;padding:0 6px;font-variant-numeric:tabular-nums}
#hud .rankHead{order:-1;background:#16222b;color:#b1bfce;font-size:11px;height:24px;position:sticky;top:0;z-index:1}
#hud .rankHead :nth-child(2),#hud .rankRow b{text-align:left}
#hud .rankView .rankRow{height:28px;font-size:12px;box-shadow:inset 0 -1px #ffffff08}
#hud .rankRow span:first-child,#hud .rankRow span:nth-child(n+4){color:#9eafbf}
#hud .rankRow[aria-pressed=true]{background:#86e5e31a;box-shadow:inset 2px 0 var(--a)}
#hud .evFoot.rankActions{flex-wrap:wrap;gap:4px;padding-block:2px}
@container review (max-width:395px){
 #hud .rankList :is(.rankHead,.rankRow){grid-template-columns:24px minmax(0,1fr) 51px 50px 47px;gap:3px;padding:0 3px;font-size:11px}
 #hud .rankView .evTools{gap:2px}
 #hud .rankView button:not(.rankRow){font-size:11px;padding-inline:4px}
}
#hud .pinsTool{left:clamp(12px,22vw,284px);top:76px;width:min(680px,90vw);height:min(295px,47vh);min-width:min(350px,94vw);--rail:164px}
#hud .pinsTool .tracks{min-height:0;flex:1}
#hud .pinsTool .toolBody{position:relative}
#hud .pinRuler{display:flex;flex:none;margin-bottom:3px}
#hud .pinRuler .reference{width:var(--rail);max-width:var(--rail);flex:none;color:var(--a)}
#hud .pinScale{position:relative;flex:1;justify-content:space-between;font-size:11px;color:var(--dim);cursor:crosshair}
#hud .pinClock{color:var(--a)}
#hud .pinTime{position:absolute;left:0;top:0;width:1px;height:var(--pin-height);background:#9df2ddbb;z-index:3;pointer-events:none}
#hud .pinHint{position:absolute;top:0;z-index:7;color:#e3f4ff;background:#0b141df7;white-space:pre-line;pointer-events:none;padding:6px;max-width:100%}
#hud .pinsTool button.evEmpty{position:absolute;top:48%;align-self:center;color:var(--dim);white-space:normal}
#hud .pinsTool .eventList,#hud .pinsTool .eventList.below{bottom:6px;top:auto;max-height:70%}
#hud .trackMenu.encounterPicker{width:min(340px,96vw);height:min(464px,80vh);overflow-y:auto}
#hud .encounterPicker .spellTracks{min-height:82px;line-height:1.55}
#hud .encounterPicker select{max-width:none;width:100%;margin:0}
#hud .encounterPicker .categories{flex-wrap:wrap}
#hud .encounterPicker .categories button{flex:1 0 29%}
@container review (max-width:440px){
  #hud .pinsTool .toolBody{--rail:136px}
  #hud .graphFilters:has(.reviewSubject:not([hidden])) button:disabled{display:none}
  #hud .graphFilters .reviewSubject{max-width:30%}
}
#hud .inspectTool{width:min(448px,95vw);height:min(644px,calc(var(--bottom-timeline,80vh) - 64px));min-height:min(350px,70vh)}
#hud .inspectTool .gearView{display:flex;flex-direction:column;gap:4px;padding-top:4px}
#hud .gearView .inspectGear{margin-top:0}
#hud .paperDoll{position:relative;display:grid;grid-template-columns:var(--gear-size) minmax(0,1fr) var(--gear-size);grid-template-rows:minmax(0,1fr) var(--gear-size);gap:4px;flex:1;min-height:274px;--gear-size:clamp(26px,calc((100cqh - 268px)/9),47px);padding:6px;background:radial-gradient(ellipse at 50% 42%,#3e504d 0%,#1d292e 38%,#101921 66%,#070d14 100%);box-shadow:inset 0 0 0 1px #cfb28425}
#hud .modelStage{position:relative;min-width:0;min-height:0;display:grid;place-items:center}
#hud .modelStage:before{content:"";position:absolute;bottom:2.5%;width:72%;height:8%;background:radial-gradient(ellipse,#010406db,#070b0e88 36%,transparent 70%)}
#hud .modelStage canvas{position:absolute;inset:0;width:100%;height:100%;transform:scaleY(-1);cursor:grab;touch-action:none;outline-offset:-2px}
#hud .modelStage canvas:active{cursor:grabbing}
#hud .gearColumn,#hud .gearHands{display:flex;flex-direction:column;justify-content:space-between;align-items:center;gap:3px}
#hud .gearHands{flex-direction:row;grid-column:1/-1;justify-content:center;gap:6px}
#hud .paperDoll button.gearButton{position:relative;display:grid;place-items:center;width:var(--gear-size);height:var(--gear-size);min-height:0;min-width:0;flex:none;padding:2px;box-shadow:inset 0 0 0 1px var(--quality),0 1px 5px #000b;background:#05090e;font-size:10px;color:#95a6b0}
#hud .paperDoll button.gearButton img,#hud .paperDoll button.gearButton .missingArt{width:100%;height:100%;object-fit:cover}
#hud .gearButton i{position:absolute;right:2px;bottom:2px;width:6px;height:6px;background:#a4ec91;box-shadow:0 0 2px #071208;transform:rotate(45deg)}
#hud .gearButton .vacant{display:grid;place-items:center;opacity:.6}
#hud .paperDoll button.gearButton:is(:hover,:focus-visible,[aria-pressed=true]){z-index:1;box-shadow:inset 0 0 0 2px white,0 0 9px var(--quality)}
#hud .gearDetails{min-height:57px;flex:none;background:#090e1780}
#hud .gearDetails .inspectSlot{height:100%;background:transparent}
#hud .gearDetails .inspectSlot img{width:37px;height:37px}
#hud .gearDetails .inspectSlot b{font-size:13px}
#hud .gearDetails .inspectSlot .evCopy{display:flex;flex-direction:column}
#hud .gearDetails .inspectSlot .evCopy b{order:-1}
@container review (max-height:520px){
  #hud .inspectTool .inspectBio small{display:none}
  #hud .inspectTool .gearDetails{min-height:43px}
  #hud .inspectTool .gearDetails .inspectSlot{padding-block:2px}
  #hud .inspectTool .paperDoll{min-height:252px;--gear-size:clamp(23px,calc((100cqh - 226px)/9),32px)}
}
${castStyle}
${graphStyle}
${characterStyle}
#hud .timeScrubbing,#hud .timeScrubbing *{cursor:ew-resize!important;user-select:none}
#hud .timePanning,#hud .timePanning *{cursor:grabbing!important;user-select:none}
#hud .transport .tracks>div{height:var(--track-height)}
#hud .transport .tracks .railTitle :is(b,small){overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
#hud .transport .tracks .trackFold{position:absolute;left:2px;top:7px;min-height:32px;width:25px;padding:0;color:var(--tint)}
#hud .transport .tracks .trackFold svg{height:16px;width:16px;transition:transform .14s ease-out}
#hud .transport .tracks .trackFold[aria-expanded=true] svg{transform:rotate(90deg)}
#hud .transport .tracks>div:has(>.trackFold) .railTitle{padding-left:29px}
#hud .transport .tracks .trackChild .railTitle{padding-left:29px;padding-right:6px;box-shadow:inset 2px 0 color-mix(in srgb,var(--tint) 48%,transparent);background-color:#ffffff06}
#hud .transport .tracks .trackChild .railTitle:before{content:"";position:absolute;left:14px;top:0;width:8px;height:50%;border:solid #ffffff36;border-width:0 0 1px 1px}
#hud .transport .tracks .trackChild .railTitle:hover{background:#ffffff14}
${subjectStyle}
${raidStyle}
${meterStyle}
${combatLogStyle}
${timelineStyle}
${layerLinkStyle}
${studioStyle}
${damageNumberStyle}
${settingsStyle}
#hud .mapTools{padding:4px;gap:3px;background:#090f17dc;box-shadow:0 6px 22px #0005}
#hud .mapTools>i{height:16px;width:1px;background:#ffffff25;margin:0 3px}
#hud .mapTools button{padding:0 7px;min-width:30px}
#hud .mapTools button[aria-pressed=true]{background:#76e3d418;color:#90f3e7}
#hud .mapTools .fitRaid{padding:0 10px 0 7px}
#hud .mapTools :is(.out,.in){font-size:17px}
#hud .mapTools .mapScale{font:600 11px "Segoe UI",sans-serif;font-variant-numeric:tabular-nums;min-width:37px;text-align:center;color:#e5edf5}
#hud .mapTools select{color:#dbe4eb;background-color:#ffffff08;padding:0 5px}
#hud.detached .mapTools :is(.fitRaid,.playerEffects){display:none}
#hud .mapNote{position:absolute;pointer-events:none;z-index:71;max-width:310px;font-weight:600;padding:7px 10px;background:#080e15ed;box-shadow:0 4px 16px #0005}
@media(max-width:600px){#hud .mapTools{gap:0;flex-wrap:wrap;justify-content:center}#hud .mapTools>i{display:none}}
/* Confine changing counters to their positioned HUD surfaces. Overflow,
   including marker stems and hover highlights, remains visible. */
#hud .actorPlate,#hud .roster button,#hud .meterEntry{contain:layout style}
${layerStyle}
`;
