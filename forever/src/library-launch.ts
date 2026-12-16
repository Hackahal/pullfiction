export type Launch={code:string;fight:number;ms?:number;actor?:number;name?:string;spell?:number;from?:number;to?:number;view?:"map"|"plan"|"review";guide?:number;opening?:"highlight"|"walkthrough";step?:number};
export function editorLink(base:string,request:Launch,duration:number){
  const q=new URLSearchParams(base.split("?")[1]);
  q.set("ms",String(Math.max(0,Math.min(duration,Math.round(request.ms||0)))));
  q.set("reviewFight",String(request.fight));
  q.set("workspace",request.view??"review");
  if(request.guide){
    q.set("guide",String(request.guide));
    if(request.step!==undefined){
      q.set("workspace","plan");
      q.set("step",String(request.step));
    }else q.set("live","1");
    if(request.opening&&request.ms===undefined){
      q.delete("ms");
      q.set("opening",request.opening);
    }
  }
  const from=Math.max(0,Math.round(request.from??0)),to=Math.min(duration,Math.round(request.to??duration));
  if(to>from&&(from>0||to<duration)){
    q.set("reviewFrom",String(from));q.set("reviewTo",String(to));
  }
  if(request.spell)q.set("reviewSpell",String(request.spell));
  if(request.actor)q.set("subject",String(request.actor));
  else if(request.name)q.set("subjectName",request.name);
  return "/?"+q;
}
export function launchRange(q:URLSearchParams,duration:number):[number,number]|undefined{
  const a=Number(q.get("reviewFrom")),b=Number(q.get("reviewTo"));
  if(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=0&&b<=duration&&a<b)return [a,b];
}
export function launchSubject(q:URLSearchParams,actors:{id:number;name:string}[]){
  const id=Number(q.get("subject")),name=q.get("subjectName")?.toLowerCase();
  const matches=actors.filter(a=>id?a.id===id:a.name.toLowerCase()===name);
  return matches.length===1?matches[0].id:0;
}
