export const combatLogStyle=`
#hud .compactLog .evBody{padding:0}
#hud .compactLog .logSearch{min-width:50px;width:42%;max-width:290px;height:25px;cursor:text;border:0;border-radius:2px;background:#060a0f80;color:#edf4fa;padding:0 8px;font:inherit;font-size:12px}
#hud .compactLog .logSearch:focus{outline:1px solid #87e8da88}
#hud .compactLog .logSearch::placeholder{color:#98a6b0}
#hud .compactLog .head button.logMore{font-size:19px;padding:0 6px 6px}
#hud .compactLog .logFilters,#hud .compactLog .logChips,#hud .compactLog .logFooter{flex:none;display:flex;align-items:center;gap:3px;padding:0 6px;height:30px}
#hud .compactLog .logFilters{justify-content:space-between;background:#0002}
#hud .compactLog .logFilters button,#hud .compactLog .logFooter button,#hud .compactLog .logChips button{font-size:11px;font-weight:600;min-height:22px;height:22px;padding:0 4px;color:#b6c1cc;background:none;border:0}
#hud .compactLog .logFilters button[aria-pressed=true],#hud .compactLog .logChips button{background:#87e8da1c;color:var(--a)}
#hud .compactLog .logFilters select{display:none}
#hud .compactLog .logChips:empty{display:none}
#hud .compactLog .logChips button{display:block;max-width:48%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hud .compactLog .logRow{display:grid;grid-template-columns:56px 1fr 1.4fr 1fr 57px;align-items:center;position:absolute;left:0;right:0;padding:0 7px;column-gap:5px;font-size:12px;color:#e3eaf0}
#hud .compactLog .logRow:nth-child(2n){background:#cedcff06}
#hud .compactLog .logRow.upcoming{opacity:.52}
#hud .compactLog .logRow.liveEdge{box-shadow:inset 0 -1px #87e8dac0;background:#87e8da17}
#hud .compactLog .logRow:hover{background:#ffffff12;opacity:1}
#hud .compactLog .logRow>*{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;line-height:24px}
#hud .compactLog .logRow button{min-height:0;height:24px;padding:0;font:inherit;line-height:24px;color:inherit;background:transparent;border:0}
#hud .compactLog .logRow .logTime,#hud .compactLog .logFooter{font-size:11px;color:#a6b7c5;font-variant-numeric:tabular-nums}
#hud .compactLog .logRow .logSpell{display:flex;align-items:center;justify-content:flex-start;gap:5px}
#hud .compactLog .logSpell>span:last-child{overflow:hidden;text-overflow:ellipsis}
#hud .compactLog .logSpell :is(img,.missingArt,.raidMark){width:18px;height:18px;flex:none;border-radius:2px}
#hud .compactLog .logRow .logValue{text-align:right;font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}
#hud .compactLog .logRow .logEmpty{opacity:.35}
#hud .compactLog .evBody button:hover{background:#ffffff10;color:white}
#hud .compactLog .logFooter{gap:10px;padding-right:15px;background:#0003;white-space:nowrap}
#hud .compactLog .logLive:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
#hud .compactLog .logFooter .logLive{color:#ffd39d}
#hud .compactLog .logFooter .logLive[aria-pressed=true]{color:var(--a)}
@container review (width < 435px){
 #hud .compactLog .logPrecision{display:none}
 #hud .compactLog .logFilters button{display:none}
 #hud .compactLog .logFilters select{display:block;min-height:22px;width:100%;font-size:12px}
 #hud .compactLog .logRow{column-gap:3px;padding:0 4px;grid-template-columns:45px 1fr 1.2fr 1fr 51px;font-size:11px}
 #hud .compactLog .logFooter{gap:5px}
}
@container review (width > 590px){
 #hud .compactLog .logRow{grid-template-columns:60px 1fr 1.35fr 1fr 76px;column-gap:8px;font-size:13px}
 #hud .compactLog .logRow .logValue,#hud .compactLog .logFilters button{font-size:12px}
 #hud .compactLog .logFilters{justify-content:flex-start;gap:8px}
}
`;
