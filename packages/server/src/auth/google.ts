import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

export type GoogleEndpoints = { authorizeUrl: string; tokenUrl: string };

export const GOOGLE_ENDPOINTS: GoogleEndpoints = {
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
};

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const TOKEN_TIMEOUT_MS = 10_000;

export type GoogleClient = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  endpoints: GoogleEndpoints;
  fetch: typeof fetch;
};

export type GoogleProfile = {
  sub: string;
  email: string;
  name: string;
  givenName: string | null;
  pictureUrl: string | null;
};

export type ExchangeResult =
  | { ok: true; profile: GoogleProfile }
  | { ok: false; reason: 'token-endpoint' | 'bad-token' | 'wrong-audience' | 'unverified-email' };

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Where to send the browser: the consent page, bound to this attempt by state and PKCE. */
export function authorizeUrl(client: GoogleClient, state: string, verifier: string): string {
  const url = new URL(client.endpoints.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: client.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return url.href;
}

const tokenResponseSchema = z.object({ id_token: z.string().min(1).max(16_384) });

const claimsSchema = z.object({
  iss: z.string(),
  aud: z.string(),
  exp: z.number(),
  sub: z.string().min(1).max(255),
  email: z.string().min(3).max(320),
  email_verified: z.union([z.boolean(), z.literal('true'), z.literal('false')]).optional(),
  name: z.string().max(255).optional(),
  given_name: z.string().max(255).optional(),
  picture: z.string().max(2048).optional(),
});

function readClaims(idToken: string): z.infer<typeof claimsSchema> | null {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as unknown;
    const parsed = claimsSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function httpsOrNull(raw: string | undefined): string | null {
  return raw !== undefined && URL.canParse(raw) && new URL(raw).protocol === 'https:' ? raw : null;
}

/**
 * Trades the code for the account it stands for. The ID token is read without checking its
 * signature: it arrives in the answer to our own TLS request to the token endpoint, made with
 * the client secret, so nobody else can have written it. Its audience, issuer, expiry and the
 * verified-email mark are still checked.
 */
export async function exchangeCode(
  client: GoogleClient,
  code: string,
  verifier: string,
  nowMs: number,
): Promise<ExchangeResult> {
  let body: unknown;
  try {
    const response = await client.fetch(client.endpoints.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        client_id: client.clientId,
        client_secret: client.clientSecret,
        redirect_uri: client.redirectUri,
      }).toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
    if (!response.ok) return { ok: false, reason: 'token-endpoint' };
    body = await response.json();
  } catch {
    return { ok: false, reason: 'token-endpoint' };
  }
  const token = tokenResponseSchema.safeParse(body);
  const claims = token.success ? readClaims(token.data.id_token) : null;
  if (claims === null) return { ok: false, reason: 'bad-token' };
  if (claims.aud !== client.clientId) return { ok: false, reason: 'wrong-audience' };
  if (!GOOGLE_ISSUERS.includes(claims.iss) || claims.exp * 1000 <= nowMs)
    return { ok: false, reason: 'bad-token' };
  if (claims.email_verified !== true && claims.email_verified !== 'true')
    return { ok: false, reason: 'unverified-email' };
  return {
    ok: true,
    profile: {
      sub: claims.sub,
      email: claims.email,
      name: claims.name?.trim() || claims.email,
      givenName: claims.given_name?.trim() || null,
      pictureUrl: httpsOrNull(claims.picture),
    },
  };
}
