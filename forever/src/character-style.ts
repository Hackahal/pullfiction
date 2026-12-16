export const characterStyle=`
#hud .characterSheet{--veil:#0a1018ed;--class:var(--a);--gold:#e4c283;top:7vh;left:calc(50vw - 268px);
  width:min(536px,95vw);height:min(704px,87vh);min-width:min(350px,94vw);min-height:min(350px,75vh);font-size:12px}
#hud .characterSheet.sheetWide{inset:50px 0 auto!important;width:min(940px,97vw)!important;height:calc(100vh - 60px)!important;
  margin:auto;translate:none!important;z-index:90}
#hud .characterSheet .head{height:36px;color:#c6d1da}
#hud .characterSheet .head .toolGlyph svg{color:var(--class)}
#hud .sheetControls{display:flex;gap:3px}
#hud .sheetControls svg{stroke:currentColor;fill:none;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
#hud .sheetControl[aria-pressed=true]{background:#86e3cf16}
#hud .sheetBio{display:flex;align-items:center;justify-content:space-between;padding:11px 16px 10px 12px;gap:10px;
  background:linear-gradient(115deg,color-mix(in srgb,var(--class) 11%,transparent),transparent 75%)}
#hud .sheetTitle{min-width:0;display:grid;gap:1px}
#hud .sheetTitle select{color:var(--class);font:600 19px/1.2 "Segoe UI";letter-spacing:-.3px;max-width:100%;padding:0 12px 0 0;min-height:26px;cursor:pointer}
#hud .sheetTitle option{background:#121820;color:#f2f5fa;font-size:13px}
#hud .sheetTitle span{color:#c6d1dc;padding-left:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .sheetScore{display:grid;justify-items:end;gap:2px;white-space:nowrap;color:var(--gold)}
#hud .sheetScore b{font-weight:600;font-size:16px}
#hud .sheetScore small{color:var(--dim);font-size:11px}
#hud .sheetTabs{display:flex;flex:none;padding:0 10px;box-shadow:inset 0 -1px #ffffff10;gap:6px}
#hud .sheetTabs button{color:var(--dim);min-height:33px;padding:0 12px}
#hud .sheetTabs button[aria-pressed=true]{color:var(--class);box-shadow:inset 0 -2px var(--class)}
#hud .sheetPage{min-height:0;flex:1;display:flex;flex-direction:column;overflow:auto;scrollbar-width:thin;scrollbar-color:#516070 #0b1016;animation:lift .16s ease-out}
#hud .sheetStage{flex:1;position:relative;min-height:283px;isolation:isolate;display:flex;justify-content:center;align-items:flex-end;
  --slot:clamp(29px,min(10cqw,calc((100cqh - 292px)/8)),58px);padding:10px 14px;
  background:radial-gradient(ellipse at 50% 43%,color-mix(in srgb,var(--class) 18%,#151e28),#0d141e9c 59%,#060b11b3 95%)}
#hud .sheetStage:before{content:"";position:absolute;inset:0;z-index:-1;
  background:radial-gradient(ellipse 32% 5% at 50% calc(100% - var(--slot) - 6%),#080b11f5,transparent)}
#hud .sheetModel{position:absolute;inset:0 calc(var(--slot) + 10px) calc(var(--slot) + 12px)}
#hud .sheetModel canvas{position:absolute;inset:0;width:100%;height:100%;transform:scaleY(-1);cursor:grab;touch-action:none}
#hud .sheetModel canvas:active{cursor:grabbing}
#hud .sheetTurn{position:absolute;bottom:2px;left:50%;translate:-50% 0;font-size:11px;white-space:nowrap;
  pointer-events:none;color:#b9c9d6;text-shadow:0 1px 5px #000;opacity:0;transition:opacity .15s}
#hud .sheetModel:hover .sheetTurn,#hud .sheetModel:focus-within .sheetTurn{opacity:1}
#hud .sheetSlots{display:flex;gap:6px;justify-content:center}
#hud .sheetSlots:is(.west,.east){position:absolute;top:12px;bottom:12px;flex-direction:column;gap:clamp(3px,.85cqh,8px)}
#hud .sheetSlots.west{left:14px}
#hud .sheetSlots.east{right:14px}
#hud .sheetSlots.south{margin-bottom:3px;gap:9px}
#hud .sheetSlots .sheetSlot{position:relative;min-height:0;flex:0 1 var(--slot);height:var(--slot);width:var(--slot);
  padding:2px;background:#06090e;box-shadow:inset 0 0 0 1.5px var(--quality),0 2px 6px #0006;transition:box-shadow .12s,filter .12s}
#hud .sheetSlot img{width:100%;height:100%;object-fit:cover}
#hud .sheetSlot.vacantSlot{font-size:clamp(7px,1.9cqw,10px);color:#82919f;box-shadow:inset 0 0 0 1px #a5bedd26;background:#adbde409}
#hud .sheetSlot small{position:absolute;bottom:1px;right:1px;color:#fff;text-shadow:0 1px 3px #000;background:#050914b8;
  font:600 11px/1 "Segoe UI";padding:2px 3px}
#hud .sheetSlot i{position:absolute;left:4px;bottom:5px;width:6px;height:6px;background:#a5ec8d;box-shadow:0 0 4px #000;transform:rotate(45deg)}
#hud .sheetSlots .sheetSlot:is(:hover,:focus-visible,[aria-pressed=true]){filter:brightness(1.16);box-shadow:inset 0 0 0 2px white,0 0 12px color-mix(in srgb,var(--quality) 45%,transparent)}
#hud .sheetItem,#hud .sheetTraitInfo{display:flex;align-items:center;gap:11px;min-height:55px;flex:none;padding:8px 14px;background:#050a124f}
#hud .sheetItem img,#hud .sheetTraitInfo img{width:34px;height:34px;flex:none}
#hud .sheetItem>div,#hud .sheetTraitInfo>div{display:grid;gap:3px;min-width:0}
#hud .sheetItem b,#hud .sheetTraitInfo b{font-size:13px;font-weight:600;color:var(--gold)}
#hud .sheetItem small{font-size:11px;color:#c4d2dc;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
#hud .sheetStats{display:grid;grid-template-columns:repeat(6,1fr);padding:8px 9px}
#hud .sheetStats div{display:grid;text-align:center;gap:3px}
#hud .sheetStats small{color:var(--dim);font-size:11px}
#hud .sheetStats b{font-size:13px;font-weight:600}
#hud .sheetFoot{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 12px;flex:none;
  color:#9facbc;font-size:11px;background:#badff505;box-shadow:inset 0 1px #ffffff0c}
#hud .sheetTalentScroll{padding:10px;min-height:340px;flex:1;display:flex;justify-content:center}
#hud .sheetTrees{width:100%;max-width:845px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
#hud .sheetBranch{display:flex;flex-direction:column;background:linear-gradient(180deg,color-mix(in srgb,var(--class) 7%,#0e1621),#090e1699)}
#hud .sheetBranchTitle{display:flex;align-items:center;gap:5px;min-height:33px;padding:4px 7px;background:#ffffff06}
#hud .sheetBranchTitle img{height:19px;width:19px}
#hud .sheetBranchTitle span{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hud .sheetBranchTitle b{color:var(--gold);margin-left:auto}
#hud .sheetNodes{flex:1;position:relative;isolation:isolate;margin:2px 2px 7px}
#hud .sheetNodes svg{position:absolute;inset:0;width:100%;height:100%;z-index:-1}
#hud .sheetNodes .sheetNode{position:absolute;translate:-50% -50%;width:clamp(21px,min(6cqw,6cqh),45px);aspect-ratio:1;
  min-height:0;padding:2px;background:#070b0f;box-shadow:inset 0 0 0 1px #ffffff38}
#hud .sheetNode img{width:100%;height:100%;object-fit:cover}
#hud .sheetNode:not(.learned) img{filter:grayscale(92%) brightness(.6)}
#hud .sheetNode small{position:absolute;bottom:-6px;right:-3px;background:#070c12eb;color:#adbac6;padding:0 2px;font:600 10px/13px "Segoe UI"}
#hud .sheetNodes .sheetNode.learned{box-shadow:inset 0 0 0 1.5px #7ce195}
#hud .sheetNode.learned small{color:#89eca3}
#hud .sheetNodes .sheetNode.complete{box-shadow:inset 0 0 0 1.5px #ffda7f}
#hud .sheetNode.complete small{color:#ffda7f}
#hud .sheetNodes .sheetNode:is(:hover,:focus-visible,[aria-pressed=true]){box-shadow:inset 0 0 0 2px white,0 0 10px #ffffff35;z-index:2}
#hud .sheetTraitInfo{min-height:74px}
#hud .sheetTraitInfo span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;color:#c7d4df}
#hud .sheetFlat{display:flex;align-content:flex-start;flex-wrap:wrap;gap:12px 5px;padding:6px}
#hud .sheetFlat .sheetNode{position:relative;translate:none}
#hud .sheetWarning{color:#ebc27e;padding:5px}
#hud .sheetPrep{padding:0 16px 12px}
#hud .sheetPrep h4{margin:16px 0 7px;font-size:11px;font-weight:600;color:var(--class);text-transform:uppercase;letter-spacing:.6px}
#hud .sheetSupply,#hud .sheetTag,#hud .sheetOther,#hud .sheetUse{display:flex;align-items:center;flex-wrap:wrap;gap:7px}
#hud .sheetSupply{min-height:39px;padding:5px 0;box-shadow:inset 0 -1px #ffffff0d}
#hud .sheetTag{background:#ffffff08;padding:3px 7px 3px 3px}
#hud .sheetSupply small,#hud .sheetUse small{width:92px;color:#b8c5d0;font-size:12px;text-align:left}
#hud .sheetPrep img{height:24px;width:24px}
#hud .sheetOther img{width:28px;height:28px}
#hud .sheetMuted{color:#a7afbb;font-style:italic}
#hud .sheetPrep .sheetUse{width:100%;padding:4px 0;justify-content:flex-start}
#hud .toolMenu button small{color:#9eafbc;font-weight:400}
@container review (max-width:455px){
  #hud .sheetBranchTitle img,#hud .sheetSlot i{display:none}
  #hud .sheetBranchTitle{font-size:10px;padding:3px}
  #hud .sheetSlot small,#hud .sheetNode small{font-size:9px}
  #hud .sheetTalentScroll{padding:6px}
  #hud .sheetTrees{gap:3px}
  #hud .sheetStats small{font-size:10px}
  #hud .sheetSlots.west{left:7px}
  #hud .sheetSlots.east{right:7px}
}
`;
