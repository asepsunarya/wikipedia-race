import { createHmac, timingSafeEqual } from 'node:crypto';

export type CookieOptions = {
  path: string;
  secure: boolean;
  /** Seconds the browser keeps the cookie; 0 removes it. */
  maxAgeSec: number;
};

/** Every cookie this server sets is kept from scripts and from cross-site subrequests. */
export function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [
    `${name}=${value}`,
    `Path=${options.path}`,
    `Max-Age=${options.maxAgeSec}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

/** The value of one cookie in a `Cookie` header; the first one wins, as browsers send it. */
export function readCookie(header: string | undefined, name: string): string | null {
  if (header === undefined) return null;
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at !== -1 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

function mac(payload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(payload).digest();
}

/** A JSON value and its HMAC, in characters a cookie may hold. */
export function sign(value: unknown, secret: string): string {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${payload}.${mac(payload, secret).toString('base64url')}`;
}

/** The value `sign` was given, or null when the text was not signed with this secret. */
export function unsign(text: string, secret: string): unknown {
  const at = text.indexOf('.');
  if (at === -1) return null;
  const payload = text.slice(0, at);
  const given = Buffer.from(text.slice(at + 1), 'base64url');
  const expected = mac(payload, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
  } catch {
    return null;
  }
}
