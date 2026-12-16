// The same tokens are used in the palette, the arena and live playback.
export const planRoles=["Tank","Healer","Melee","Ranged"] as const;
type Role=typeof planRoles[number];
const glyphs:Record<Role,[string,string]>={
  Tank:["#87c6ff",'<path fill="currentColor" d="M12 1 22 5v6q-1 8-10 12Q3 19 2 11V5Zm0 4v14q6-3 6-9V8Z" fill-rule="evenodd"/>'],
  Healer:["#79efac",'<path fill="currentColor" d="M8.5 2h7v6.5H22v7h-6.5V22h-7v-6.5H2v-7h6.5Z"/>'],
  Melee:["#ffb08d",'<path fill="currentColor" d="m3 2 5 1 11 12-4 4L3 7Zm18 0-5 1-3 4 4 4 4-4ZM6 14l-2 2 4 4 3-3-4-4Z"/><path stroke="currentColor" stroke-width="2.4" d="m13 20 7-7m-3 4 5 5M4 13l7 7m-4-3-5 5"/>'],
  Ranged:["#e3b4ff",'<g fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="13" r="8"/><circle cx="11" cy="13" r="4"/><path d="M11 13 21 3m-4 0v4h4"/></g>'],
};
export function roleSymbol(token:string){
  const role=planRoles.find(r=>r===token);
  if(!role)return;
  const [color,art]=glyphs[role];
  const icon=document.createElement("span");
  icon.className="planRole";icon.style.color=color;
  icon.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+art+'</svg>';
  return icon;
}
