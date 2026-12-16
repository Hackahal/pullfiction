export function gameVersion(id:string) {
  if(id!=="forever")throw Error("Expected a WoW Forever report or plan.");
  return {id,host:"forever.warcraftlogs.com",client:"wowf-1.60"} as const;
}
