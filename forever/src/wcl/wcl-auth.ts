import * as oauth from "oauth4webapi";

// WCL documents PKCE for browser clients at https://www.warcraftlogs.com/api/docs.
// Only a public client ID belongs in the static application. The hosted
// app exchanges the grant via a Worker so JS never sees the refresh token.
const server: oauth.AuthorizationServer = {
  issuer: "https://www.warcraftlogs.com",
  authorization_endpoint: "https://www.warcraftlogs.com/oauth/authorize",
  token_endpoint: "https://www.warcraftlogs.com/oauth/token",
};
const PENDING_KEY = "pullfiction.wcl.authorization.v1";
const MAX_PENDING_AGE = 10 * 60 * 1000;
type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type WclAuthConfig = { clientId: string; redirectUri: string; hosted?: boolean };
export const hostedWcl = typeof location !== "undefined" && location.origin === "https://forever.pullfiction.com";
export const sessionHint = "pullfiction.wcl.version";

// This marker only avoids calling the Worker for anonymous visitors and
// signals account changes to other tabs. It cannot authorize a request.
export function hasSavedSession() {
  if (!hostedWcl) return false;
  try { return !!localStorage.getItem(sessionHint); } catch { return true; }
}
function remember(version?: string) {
  try {
    if (version) localStorage.setItem(sessionHint, version);
    else localStorage.removeItem(sessionHint);
  } catch { /* Cookie access may still work. */ }
}

function sessionRequest(request: typeof fetch, body: BodyInit, signal?: AbortSignal) {
  const run = async () => {
    signal?.throwIfAborted();
    const response = await request("/api/wcl/session", {
      method:"POST", credentials:"same-origin", mode:"same-origin", redirect:"error",
      cache:"no-store", referrerPolicy:"origin", body,
      headers:{"X-Pull-Fiction":"session", "Content-Type":"application/x-www-form-urlencoded"},
      signal: signal ?? AbortSignal.timeout(30000),
    });
    if (response.status === 401) {
      remember();
      throw new WclSignInRequired();
    }
    if (response.status === 409) throw new WclSignInRequired();
    if (!response.ok) throw Error("Couldn’t reach the Warcraft Logs sign-in service. Try again.");
    return response;
  };
  // Serialize cookie updates across tabs, including rotating refresh grants.
  return globalThis.navigator?.locks?.request("pullfiction.wcl.session", run) ?? run();
}

export async function forgetSession() {
  if (!hostedWcl) return;
  await sessionRequest(fetch, new URLSearchParams({grant_type:"logout"}));
  remember();
}
type Pending = {
  clientId: string;
  redirectUri: string;
  state: string;
  verifier: string;
  created: number;
  returnTo: string;
};

export class WclSignInRequired extends Error {
  constructor() {
    super("Connect Warcraft Logs to import a report.");
    this.name = "WclSignInRequired";
  }
}

export class WclSession {
  private readonly storage: StoragePort;
  private readonly request: typeof fetch;
  private readonly now: typeof Date.now;
  private client: oauth.Client;
  private redirect: URL;
  private tokens: oauth.TokenEndpointResponse | null = null;
  private expires = 0;
  private epoch = 0;
  private refreshing: Promise<string> | null = null;
  private readonly hosted: boolean;
  constructor(
    config: WclAuthConfig,
    storage: StoragePort,
    request: typeof fetch = fetch,
    now = Date.now,
  ) {
    this.storage = storage;
    this.hosted = config.hosted ?? hostedWcl;
    this.request = request;
    this.now = now;
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(config.clientId))
      throw new Error("A public Warcraft Logs client ID is required.");
    this.redirect = new URL(config.redirectUri);
    if (
      (this.redirect.protocol !== "https:" &&
        !(
          this.redirect.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(this.redirect.hostname)
        )) ||
      this.redirect.username ||
      this.redirect.password ||
      this.redirect.search ||
      this.redirect.hash
    )
      throw new Error("Invalid Warcraft Logs callback URL.");
    this.client = {
      client_id: config.clientId,
      token_endpoint_auth_method: "none",
    };
  }

  async begin(returnTo = "/", flow?: "forever-rankings") {
    if (
      returnTo.length > 1024 ||
      !returnTo.startsWith("/") ||
      returnTo.startsWith("//")
    )
      throw new Error("Invalid sign-in return path.");
    const destination = new URL(returnTo, this.redirect);
    if (destination.origin !== this.redirect.origin)
      throw new Error("Invalid sign-in return path.");
    const verifier = oauth.generateRandomCodeVerifier();
    const state = (flow === "forever-rankings" ? "pf-rank-" : "") + oauth.generateRandomState();
    const challenge = await oauth.calculatePKCECodeChallenge(verifier);
    const pending: Pending = {
      clientId: this.client.client_id,
      redirectUri: this.redirect.href,
      verifier,
      state,
      created: this.now(),
      returnTo: destination.pathname + destination.search + destination.hash,
    };
    // If session storage is unavailable, do not navigate to a flow we cannot finish.
    this.storage.setItem(PENDING_KEY, JSON.stringify(pending));
    const url = new URL(server.authorization_endpoint!);
    url.search = new URLSearchParams({
      client_id: this.client.client_id,
      redirect_uri: this.redirect.href,
      response_type: "code",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    }).toString();
    return url;
  }

  async finish(callback: URL, signal?: AbortSignal) {
    if (
      callback.origin !== this.redirect.origin ||
      callback.pathname !== this.redirect.pathname ||
      callback.hash
    )
      throw new Error("Unexpected Warcraft Logs callback URL.");
    const raw = this.storage.getItem(PENDING_KEY);
    this.storage.removeItem(PENDING_KEY);
    if (!raw || raw.length > 4096) throw new WclSignInRequired();
    let pending: Pending;
    try {
      pending = JSON.parse(raw);
    } catch {
      throw new WclSignInRequired();
    }
    if (
      pending?.clientId !== this.client.client_id ||
      pending.redirectUri !== this.redirect.href ||
      typeof pending.state !== "string" ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(pending.verifier) ||
      !Number.isFinite(pending.created) ||
      pending.created > this.now() ||
      this.now() - pending.created > MAX_PENDING_AGE ||
      typeof pending.returnTo !== "string" ||
      new URL(pending.returnTo, this.redirect).origin !== this.redirect.origin
    )
      throw new WclSignInRequired();
    const params = oauth.validateAuthResponse(
      server,
      this.client,
      callback,
      pending.state,
    );
    const epoch = this.epoch;
    const response = await oauth.authorizationCodeGrantRequest(
      server,
      this.client,
      oauth.None(),
      params,
      this.redirect.href,
      pending.verifier,
      this.options(signal),
    );
    const tokens = await oauth.processAuthorizationCodeResponse(
      server,
      this.client,
      response,
    );
    signal?.throwIfAborted();
    if (epoch !== this.epoch) throw new WclSignInRequired();
    this.accept(tokens);
    return pending.returnTo;
  }

  private options(signal?: AbortSignal): oauth.TokenEndpointRequestOptions {
    return {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(45000)])
        : AbortSignal.timeout(45000),
      [oauth.customFetch]: (url, options) => {
        if (this.hosted) return sessionRequest(this.request, options.body!, options.signal ?? undefined);
        return this.request.call(globalThis, url, {
          ...options,
          credentials: "omit",
          cache: "no-store",
          referrerPolicy: "no-referrer",
        });
      },
    };
  }

  private accept(tokens: oauth.TokenEndpointResponse) {
    if (tokens.token_type.toLowerCase() !== "bearer" || !tokens.expires_in)
      throw new Error("Warcraft Logs returned an unsupported access token.");
    if (this.hosted) {
      if (typeof tokens.session_version !== "string") throw new WclSignInRequired();
      remember(tokens.session_version);
    }
    this.tokens = tokens;
    this.expires = this.now() + tokens.expires_in * 1000;
  }

  async restore(signal?: AbortSignal) {
    if (!this.hosted) return false;
    const epoch = this.epoch;
    try {
      const response = await sessionRequest(this.request, new URLSearchParams({grant_type:"resume"}),
        signal && AbortSignal.any([signal, AbortSignal.timeout(30000)]));
      const tokens = await oauth.processRefreshTokenResponse(server, this.client, response);
      signal?.throwIfAborted();
      if (epoch !== this.epoch) throw new WclSignInRequired();
      this.accept(tokens);
      return true;
    } catch (error) {
      if (error instanceof WclSignInRequired) return false;
      throw error;
    }
  }

  async accessToken(signal?: AbortSignal, rejected?: string): Promise<string> {
    signal?.throwIfAborted();
    if (this.tokens && this.tokens.access_token !== rejected && this.now() < this.expires - 30000)
      return this.tokens.access_token;
    if (this.refreshing) return this.waitForToken(this.refreshing, signal);
    if (!this.tokens || (!this.hosted && !this.tokens.refresh_token)) throw new WclSignInRequired();
    const refresh = this.tokens.refresh_token;
    const version = this.tokens.session_version;
    const epoch = this.epoch;
    const operation: Promise<string> = (async () => {
      try {
        const response = this.hosted
          ? await sessionRequest(this.request, new URLSearchParams({
              grant_type:"resume", version:String(version), ...(rejected ? {rejected} : {}),
            }))
          : await oauth.refreshTokenGrantRequest(
              server,
              this.client,
              oauth.None(),
              refresh!,
              this.options(),
            );
        const tokens = await oauth.processRefreshTokenResponse(
          server,
          this.client,
          response,
        );
        if (epoch !== this.epoch) throw new WclSignInRequired();
        this.accept({
          ...tokens,
          refresh_token: tokens.refresh_token ?? refresh,
        });
        return tokens.access_token;
      } catch (error) {
        if (epoch === this.epoch && (!this.hosted || error instanceof WclSignInRequired)) this.tokens = null;
        throw error;
      }
    })().finally(() => {
      if (this.refreshing === operation) this.refreshing = null;
    });
    this.refreshing = operation;
    return this.waitForToken(operation, signal);
  }

  private async waitForToken(operation: Promise<string>, signal?: AbortSignal) {
    if (!signal) return operation;
    signal.throwIfAborted();
    let aborted!: () => void;
    const cancel = new Promise<never>((_resolve, reject) => {
      aborted = () => reject(signal.reason);
      signal.addEventListener("abort", aborted, { once: true });
    });
    try {
      return await Promise.race([operation, cancel]);
    } finally {
      signal.removeEventListener("abort", aborted);
    }
  }

  disconnect() {
    this.epoch++;
    this.tokens = null;
    this.refreshing = null;
    this.storage.removeItem(PENDING_KEY);
  }
}
