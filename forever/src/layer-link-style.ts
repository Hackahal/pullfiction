export const layerLinkStyle=`
#hud .layers .railTitle .linkButton{width:24px;padding:0;flex:none;color:#aab8c5;cursor:grab;touch-action:none}
#hud .layers .railTitle .linkButton:is(.hasLink,:hover){color:var(--a)}
#hud .layers .railTitle .linkButton:active{cursor:grabbing}
#hud .layers .railTitle .linkButton svg{width:14px;height:14px}
#hud .linkPanel,#hud .linkNote{position:fixed;z-index:230;background:#10181ff5;box-shadow:0 12px 35px #03060773;color:#ecf2f5}
#hud .linkPanel{width:min(310px,calc(100vw - 12px));max-height:calc(100vh - 12px);overflow:auto;padding:6px 12px 10px;animation:openLayerLink .14s ease-out}
#hud .linkNote{pointer-events:none;max-width:min(420px,90vw);padding:8px 11px;font-size:12px;line-height:1.55}
#hud .linkHead,#hud .linkInfo,#hud .linkFoot,#hud .linkForm label,#hud .linkOffset{display:flex;align-items:center;gap:6px}
#hud .linkHead{justify-content:space-between;font-size:12px;color:#b1bfcb;margin-bottom:4px}
#hud .linkHead button{padding:0 7px;font:18px/1 "Segoe UI";margin-right:-6px}
#hud .linkPanel :is(strong,small){display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
#hud .linkPanel strong{color:inherit;font:600 1em/1.4 "Segoe UI",sans-serif;letter-spacing:normal}
#hud .linkPanel .linkInfo strong{color:#f3fbff}
#hud .linkPanel .linkHead strong{color:var(--a)}
#hud .linkInfo{padding-bottom:10px}
#hud .linkInfo .linkIcon{padding:0;width:36px;height:36px;flex:none}
#hud .linkInfo .linkIcon :is(img,i){width:36px;height:36px}
#hud .linkInfo .linkChange{display:block;min-width:0;padding:2px 6px;text-align:left;font-size:14px}
#hud .linkPanel small{color:#acbdc9;font:12px/1.5 "Segoe UI"}
#hud .linkPanel .linkGlyph{color:var(--a);font-size:17px}
#hud .linkForm label{font-size:12px;color:#acc0ca;margin:4px 0;justify-content:space-between}
#hud .linkForm label>*{width:215px;max-width:74%}
#hud .linkPanel :is(select,input){border:0;background:#c9e6f80d;color:#eef6fa;height:30px;padding:0 7px;min-width:0;font:12px "Segoe UI"}
#hud .linkPanel :is(select,input):hover{background:#c9e6f81b}
#hud .linkPanel option{background:#141e25}
#hud .linkOffset input{width:58px}
#hud .linkOffset select{flex:1}
#hud .linkCount{color:var(--a);font-size:12px;margin:12px 0 7px}
#hud .linkPanel :is(.warn,.linkWarn){color:#ffc480;white-space:normal}
#hud .linkFoot{gap:2px;justify-content:space-between}
#hud .linkFoot button{padding:0 6px;color:#adbec7}
#hud .linkFoot .linkSave{background:var(--a);color:#091d20;padding:0 11px}
#hud .linkPanel .linkSearch{width:100%;margin-bottom:5px}
#hud .linkList{overflow:auto;max-height:min(310px,45vh);scrollbar-width:thin;overscroll-behavior:contain}
#hud .linkList button{width:100%;justify-content:flex-start;padding:5px;text-align:left}
#hud .linkList button:is(:hover,:focus-visible){background:#87e8da17;color:var(--a)}
#hud .linkOption>div{min-width:0}
#hud .linkOption>:first-child{width:28px;height:28px;flex:none;display:grid;place-items:center}
#hud svg.linkWire{position:fixed;inset:0;width:100%;height:100%;z-index:180;pointer-events:none;stroke:var(--a);stroke-dasharray:4 4;fill:none;stroke-width:1.4;opacity:.85}
#hud .linkWire path[d]{animation:linkFlow .6s linear infinite}
#hud.aimingLink .transport .tracks>div:not(:has(.eventTarget)){opacity:.45}
#hud .transport .eventTarget{outline:1px solid #87e8da88;outline-offset:-1px}
#hud .transport .tracks .eventMatch{outline:2px solid var(--a);outline-offset:-2px;filter:brightness(1.26)}
#hud .transport .tracks button.eventMatch[data-event-at]{outline:none;color:var(--a);background:linear-gradient(to right,#87e8da30 var(--span,0px),transparent var(--span,0px))}
#hud .transport .tracks button.eventMatch[data-event-at]>img{outline:1px solid var(--a)}
#hud .transport .tracks button.eventMatch[data-event-at]+i{background:var(--a)}
#hud .clips .ruleSpan.withOffsets{--body:#357870;--fade:#29514e88;background:linear-gradient(to right,var(--fade) var(--pre),var(--body) var(--pre) var(--post),var(--fade) var(--post))}
#hud .clips .ruleSpan.preview.withOffsets{--body:#315879;--fade:#32587b66}
#hud .clips .ruleSpan.withOffsets:hover{filter:brightness(1.15)}
#hud .linkPanel:not([hidden])~.linkNote{display:none}
@media(prefers-reduced-motion:no-preference){
 #hud:has(> .linkPanel:not([hidden])) .ruleSpan.preview{animation:layerPreview .13s ease-out}
 @keyframes layerPreview{from{opacity:.6;transform:scaleY(.9)}}
}
#hud .timingPreview .noMatch{display:none}
@keyframes openLayerLink{from{opacity:0;transform:translateY(4px)}}
@keyframes linkFlow{to{stroke-dashoffset:-8}}
@media(prefers-reduced-motion:reduce){#hud .linkPanel,#hud .linkWire path[d]{animation:none}}
`;
