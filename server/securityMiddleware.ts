import crypto from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export const IS_PROD =
  process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);

export function isTrustedProxy(): boolean {
  return process.env.TRUST_PROXY === 'true' || Boolean(process.env.K_SERVICE);
}

export function getClientIp(req: Request): string {
  if (isTrustedProxy()) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
    if (Array.isArray(xff) && xff[0]) {
      return xff[0].split(',')[0].trim();
    }
    if (req.ip) return req.ip;
  }
  return req.socket?.remoteAddress || 'unknown';
}

// =========================================================================
// 1. HTTP SECURITY HEADERS MIDDLEWARE
// =========================================================================
const CSP_POLICY = [
  "default-src 'self' https: data: blob:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' ws: wss: https:",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Content-Security-Policy', CSP_POLICY);

  if (IS_PROD) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (req.path.startsWith('/api/') && !req.path.endsWith('/stream')) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
  }

  next();
}

// =========================================================================
// 2. COOKIE & CSRF HELPERS + ENFORCEMENT MIDDLEWARE
// =========================================================================
export const SESSION_COOKIE_NAMES = {
  staff: 'cl_staff_session',
  student: 'cl_student_session',
  parent: 'cl_parent_session',
} as const;

export const CSRF_COOKIE_NAME = 'cl_csrf';

export type SessionCookieKind = keyof typeof SESSION_COOKIE_NAMES;

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header || typeof header !== 'string') return out;

  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const rawKey = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!rawKey) continue;
    try {
      out[rawKey] = decodeURIComponent(rawVal);
    } catch {
      out[rawKey] = rawVal;
    }
  }
  return out;
}

function serializeCookie(
  name: string,
  value: string,
  options: { httpOnly: boolean; maxAgeSec: number }
): string {
  const segments = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${options.maxAgeSec}`,
  ];
  if (options.maxAgeSec === 0) {
    segments.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (options.httpOnly) {
    segments.push('HttpOnly');
  }
  if (IS_PROD) {
    segments.push('Secure');
  }
  return segments.join('; ');
}

export function setAuthSessionCookie(
  res: Response,
  kind: SessionCookieKind,
  token: string,
  maxAgeSec = 43200
): void {
  const cookieName = SESSION_COOKIE_NAMES[kind];
  res.append('Set-Cookie', serializeCookie(cookieName, token, { httpOnly: true, maxAgeSec }));
}

export function clearAuthSessionCookies(
  res: Response,
  scope: 'all' | SessionCookieKind = 'all'
): void {
  const targets: SessionCookieKind[] =
    scope === 'all' ? ['staff', 'student', 'parent'] : [scope];
  for (const kind of targets) {
    res.append(
      'Set-Cookie',
      serializeCookie(SESSION_COOKIE_NAMES[kind], '', { httpOnly: true, maxAgeSec: 0 })
    );
  }
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const existing = parseCookies(req)[CSRF_COOKIE_NAME];
  if (existing && /^[A-Za-z0-9_-]{24,128}$/.test(existing)) {
    return existing;
  }
  const fresh = crypto.randomBytes(24).toString('base64url');
  res.append('Set-Cookie', serializeCookie(CSRF_COOKIE_NAME, fresh, { httpOnly: false, maxAgeSec: 43200 }));
  return fresh;
}

function timingSafeStringMatch(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isOriginMatchingHost(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return true;
  const hostHeader = isTrustedProxy()
    ? (typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : req.headers.host)
    : req.headers.host;
  if (!hostHeader) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host.toLowerCase() === hostHeader.trim().toLowerCase();
  } catch {
    return false;
  }
}

const PUBLIC_OR_LOGIN_MUTATION_PATHS = new Set([
  '/api/auth/staff/login',
  '/api/auth/staff/passcode-login',
  '/api/auth/staff/google-session',
  '/api/auth/student/login',
  '/api/auth/student/google-session',
  '/api/auth/parent/login',
  '/api/auth/logout',
  '/api/admin/bootstrap',
  '/api/sessions/join',
  '/api/questions/validate',
]);

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfProtectionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.path.startsWith('/api/') || !MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  // 1. Explicit Authorization: Bearer header cannot be attached cross-site without CORS preflight
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ') && authHeader.slice(7).trim().length > 0) {
    next();
    return;
  }

  const cookies = parseCookies(req);
  const csrfCookie = cookies[CSRF_COOKIE_NAME];
  const csrfHeaderRaw = req.headers['x-csrf-token'];
  const csrfHeader = Array.isArray(csrfHeaderRaw) ? csrfHeaderRaw[0] : csrfHeaderRaw;

  // 2. Unauthenticated login / public join endpoints: verify CSRF token if provided, else verify Origin === Host
  if (PUBLIC_OR_LOGIN_MUTATION_PATHS.has(req.path)) {
    if (csrfHeader && csrfCookie) {
      if (!timingSafeStringMatch(csrfHeader, csrfCookie)) {
        res.status(403).json({
          code: 'CSRF_TOKEN_INVALID',
          error: 'Invalid CSRF token. Refresh the page and try again.',
        });
        return;
      }
      next();
      return;
    }
    if (!isOriginMatchingHost(req)) {
      res.status(403).json({
        code: 'CSRF_ORIGIN_MISMATCH',
        error: 'Cross-origin state-changing request blocked.',
      });
      return;
    }
    next();
    return;
  }

  // 3. Authenticated cookie-based state-changing request: strictly require matching X-CSRF-Token & cl_csrf cookie
  const hasAnySessionCookie = Boolean(
    cookies[SESSION_COOKIE_NAMES.staff] ||
      cookies[SESSION_COOKIE_NAMES.student] ||
      cookies[SESSION_COOKIE_NAMES.parent]
  );

  if (hasAnySessionCookie) {
    if (!timingSafeStringMatch(csrfHeader, csrfCookie)) {
      res.status(403).json({
        code: 'CSRF_TOKEN_INVALID',
        error: 'Missing or invalid CSRF token for cookie-authenticated request.',
      });
      return;
    }
    next();
    return;
  }

  if (!isOriginMatchingHost(req)) {
    res.status(403).json({
      code: 'CSRF_ORIGIN_MISMATCH',
      error: 'Cross-origin request blocked.',
    });
    return;
  }

  next();
}

// =========================================================================
// 3. BOUNDED RATE LIMITER (ZERO MEMORY LEAK)
// =========================================================================
const MAX_RATE_BUCKETS = 10_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function pruneMapIfFull<V extends { resetAt: number }>(
  map: Map<string, V>,
  maxEntries: number,
  now: number
): void {
  if (map.size < maxEntries) return;
  for (const [k, v] of map.entries()) {
    if (now > v.resetAt) {
      map.delete(k);
    }
    if (map.size < maxEntries * 0.85) break;
  }
  while (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function rateLimit(
  keyPrefix: string,
  maxRequests: number,
  windowMs: number
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      pruneMapIfFull(rateBuckets, MAX_RATE_BUCKETS, now);
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

// =========================================================================
// 4. PER-ACCOUNT BRUTE-FORCE LOCKOUT (NAT-SAFE)
// =========================================================================
const MAX_LOCKOUT_BUCKETS = 10_000;
const ACCOUNT_MAX_FAILURES = 8;
const ACCOUNT_FAILURE_WINDOW_MS = 10 * 60_000;
const ACCOUNT_LOCKOUT_DURATION_MS = 10 * 60_000;

interface AccountLockoutEntry {
  failures: number;
  resetAt: number;
  lockedUntil: number | null;
}

const accountLockoutMap = new Map<string, AccountLockoutEntry>();

export function checkAccountLockout(accountKey: string): {
  locked: boolean;
  retryAfterSec: number;
} {
  const key = accountKey.trim().toLowerCase();
  const entry = accountLockoutMap.get(key);
  if (!entry) return { locked: false, retryAfterSec: 0 };

  const now = Date.now();
  if (entry.lockedUntil !== null) {
    if (now < entry.lockedUntil) {
      return {
        locked: true,
        retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
      };
    }
    accountLockoutMap.delete(key);
    return { locked: false, retryAfterSec: 0 };
  }

  if (now > entry.resetAt) {
    accountLockoutMap.delete(key);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordAccountAuthFailure(
  accountKey: string,
  onLockoutAudit?: () => void
): { lockedNow: boolean; retryAfterSec: number } {
  const key = accountKey.trim().toLowerCase();
  const now = Date.now();
  let entry = accountLockoutMap.get(key);

  if (!entry || (entry.lockedUntil === null && now > entry.resetAt)) {
    pruneMapIfFull(accountLockoutMap, MAX_LOCKOUT_BUCKETS, now);
    entry = {
      failures: 0,
      resetAt: now + ACCOUNT_FAILURE_WINDOW_MS,
      lockedUntil: null,
    };
    accountLockoutMap.set(key, entry);
  }

  entry.failures += 1;
  if (entry.failures >= ACCOUNT_MAX_FAILURES && entry.lockedUntil === null) {
    entry.lockedUntil = now + ACCOUNT_LOCKOUT_DURATION_MS;
    entry.resetAt = entry.lockedUntil;
    if (onLockoutAudit) {
      try {
        onLockoutAudit();
      } catch {
        // Never break auth response on audit callback failure
      }
    }
    return {
      lockedNow: true,
      retryAfterSec: Math.ceil(ACCOUNT_LOCKOUT_DURATION_MS / 1000),
    };
  }

  return {
    lockedNow: entry.lockedUntil !== null && now < entry.lockedUntil,
    retryAfterSec:
      entry.lockedUntil !== null && now < entry.lockedUntil
        ? Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000))
        : 0,
  };
}

export function clearAccountAuthFailures(accountKey: string): void {
  accountLockoutMap.delete(accountKey.trim().toLowerCase());
}
