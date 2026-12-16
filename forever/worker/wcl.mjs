// Standalone Cloudflare Worker. Only the OAuth exchange and renewal come
// through here. Report queries and the replay data go directly to the browser.
const origin = "https://forever.pullfiction.com";
const client = "01a17ff5-894b-721c-b29c-c1fdf84145e0"; // public PKCE client
const redirect = "https://pullfiction.com/";
const cookie = "__Host-pf-wcl";
const lifetime = 30 * 86400;
const encoding = new TextEncoder();
const context = encoding.encode([origin, client, cookie, "v1"].join("|"));

function reply(status, body, value, age = 0) {
  const headers = new Headers({"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"});
  if (value !== undefined) {
    headers.set("Set-Cookie", `${cookie}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`);
  }
  return Response.json(body, {status, headers});
}
const expired = () => reply(401, {error:"invalid_grant"}, "");
const invalid = () => reply(400, {error:"invalid_request"});
const unavailable = () => reply(503, {error:"temporarily_unavailable"});
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function open(request, key) {
  const pair = request.headers.get("Cookie")?.split(/;\s*/).find(p => p.startsWith(cookie + "="));
  if (!pair || pair.length > 4096) return;
  try {
    const data = bytes(pair.slice(cookie.length + 1));
    const plain = await crypto.subtle.decrypt(
      {name:"AES-GCM", iv:data.subarray(0,12), additionalData:context}, key, data.subarray(12)
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    // Includes old cookies after a key rotation.
    return;
  }
}

async function seal(session, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    {name:"AES-GCM", iv, additionalData:context}, key, encoding.encode(JSON.stringify(session))
  );
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(data)));
}

function access(session, now, value) {
  return reply(200, {
    access_token:session.access, token_type:"Bearer", session_version:session.version,
    expires_in:Math.min(session.until, session.expires) - now,
  }, value, session.until - now);
}

async function handle(request, env) {
  if (request.url !== origin + "/api/wcl/session") return new Response(null, {status:404});
  if (request.method !== "POST" || request.headers.get("Origin") !== origin ||
      request.headers.get("X-Pull-Fiction") !== "session" ||
      request.headers.get("Content-Type")?.split(";")[0] !== "application/x-www-form-urlencoded")
    return reply(403, {error:"forbidden"});
  // Bound streamed bodies too, even if the request has no Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return invalid();
  const data = new Uint8Array(16384);
  let length = 0;
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    if (length + value.length > data.length) return invalid();
    data.set(value, length);
    length += value.length;
  }
  const form = new URLSearchParams(new TextDecoder().decode(data.subarray(0,length)));
  const grant = form.get("grant_type");
  if (grant === "logout") return reply(200, {disconnected:true}, "");

  const key = await crypto.subtle.importKey("raw", bytes(env.WCL_SESSION_KEY), "AES-GCM", false, ["encrypt","decrypt"]);
  const now = Math.floor(Date.now()/1000);
  const params = new URLSearchParams({client_id:client});
  let previous;
  if (grant === "authorization_code") {
    const code = form.get("code"), verifier = form.get("code_verifier");
    if (form.get("client_id") !== client || form.get("redirect_uri") !== redirect ||
        !code || !verifier || !/^[\w-]{43,128}$/.test(verifier)) return invalid();
    params.set("grant_type", grant);
    params.set("redirect_uri", redirect);
    params.set("code", code);
    params.set("code_verifier", verifier);
  } else if (grant === "resume") {
    previous = await open(request, key);
    if (!previous || previous.until <= now + 30) return expired();
    // Never switch an in-flight import to another tab's new account.
    if (form.has("version") && form.get("version") !== previous.version)
      return reply(409, {error:"session_changed"});
    if (previous.access && previous.expires > now + 60 && form.get("rejected") !== previous.access)
      return access(previous, now);
    if (!previous.refresh) return expired();
    params.set("grant_type", "refresh_token");
    params.set("refresh_token", previous.refresh);
  } else return invalid();

  const upstream = await fetch("https://www.warcraftlogs.com/oauth/token", {
    method:"POST", body:params, headers:{Accept:"application/json"}, redirect:"manual",
    signal:AbortSignal.timeout(20000),
  });
  // workerd only supports manual or follow. Never forward a grant to a redirect.
  if (upstream.status >= 300 && upstream.status < 400) return unavailable();
  const result = await upstream.json();
  if (!upstream.ok) {
    if (result?.error === "invalid_grant") return previous ? expired() : invalid();
    return unavailable();
  }
  if (typeof result.access_token !== "string" || !result.access_token ||
      result.token_type?.toLowerCase() !== "bearer" ||
      !Number.isSafeInteger(result.expires_in) || result.expires_in <= 30) return unavailable();
  const session = {
    version:previous?.version ?? crypto.randomUUID(),
    access:result.access_token, refresh:result.refresh_token || previous?.refresh,
    expires:now + result.expires_in, until:previous?.until ?? now + lifetime,
  };
  if (!session.refresh) session.until = Math.min(session.until, session.expires);
  let value = await seal(session, key);
  // Long JWTs can exceed the browser cookie limit. Keep just the renewal
  // credential in that case, and obtain a fresh access token on next load.
  if (value.length > 4000 && session.refresh) value = await seal({...session, access:undefined}, key);
  if (value.length > 4000) return unavailable();
  return access(session, now, value);
}

export default {
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch { return unavailable(); } // Never echo credentials or upstream errors.
  },
};
