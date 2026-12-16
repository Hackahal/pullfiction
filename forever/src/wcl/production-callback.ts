// The existing public PKCE client is registered at the apex. Cloudflare
// forwards the response to the same popup on the Forever origin.
export function registeredCallback(origin:string){
  return origin==="https://forever.pullfiction.com"?"https://pullfiction.com/":origin+"/";
}
export function normalizeCallback(current:URL){
  if(current.origin!=="https://forever.pullfiction.com"||current.pathname!=="/"||current.hash)return current;
  const url=new URL(registeredCallback(current.origin));
  url.search=current.search;
  return url;
}
