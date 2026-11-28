import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { db, mapUserRow } from './db.ts';
import type { UserPublic, UserRole } from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SECRET_FILE = path.join(DATA_DIR, '.session_secret');

function loadSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 24) {
    return process.env.SESSION_SECRET;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
  return generated;
}

const SESSION_SECRET = loadSessionSecret();
export const SESSION_COOKIE_NAME = 'driveease_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

let runtimeBootstrapToken: string | null = null;

export function getAdminCount(): number {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'ADMIN'").get() as { cnt: number };
  return row.cnt;
}

export function initBootstrapTokenIfNeeded(): void {
  if (getAdminCount() > 0) {
    runtimeBootstrapToken = null;
    return;
  }
  if (process.env.ADMIN_BOOTSTRAP_TOKEN && process.env.ADMIN_BOOTSTRAP_TOKEN.trim().length >= 12) {
    runtimeBootstrapToken = process.env.ADMIN_BOOTSTRAP_TOKEN.trim();
  } else {
    runtimeBootstrapToken = crypto.randomBytes(18).toString('base64url');
    console.log('');
    console.log('====================================================================');
    console.log('[PRUVO Security] No ADMIN account exists yet.');
    console.log('Create the first administrator via CLI:');
    console.log('  npm run create-admin -- --name "Admin" --email admin@pruvo.in --password "YourStrongPassword1!"');
    console.log(`Or bootstrap once via /api/auth/bootstrap-admin with token: ${runtimeBootstrapToken}`);
    console.log('====================================================================');
    console.log('');
  }
}

export function verifyBootstrapToken(candidate: string): boolean {
  if (getAdminCount() > 0) return false;
  if (!runtimeBootstrapToken || !candidate) return false;
  const a = Buffer.from(candidate.trim());
  const b = Buffer.from(runtimeBootstrapToken);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function clearBootstrapToken(): void {
  runtimeBootstrapToken = null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hexHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

interface SessionPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

export function signSessionToken(userId: string, role: UserRole, ttlMs = SESSION_TTL_MS): string {
  const payload: SessionPayload = {
    uid: userId,
    role,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.role || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function isHttpsRequest(req?: Request): boolean {
  if (process.env.NODE_ENV === 'production') return true;
  if (!req) return false;
  if (req.secure) return true;
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    const first = forwardedProto.split(',')[0].trim().toLowerCase();
    if (first === 'https') return true;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.startsWith('https://')) {
    return true;
  }
  return false;
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

export function buildSessionCookieAttributes(req?: Request, maxAgeSeconds?: number): string[] {
  const secure = isHttpsRequest(req);
  const parts = ['Path=/', 'HttpOnly'];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  if (typeof maxAgeSeconds === 'number') {
    parts.push(`Max-Age=${maxAgeSeconds}`);
  }
  return parts;
}

export function setSessionCookie(
  res: Response,
  token: string,
  req?: Request,
  rememberMe = true,
): void {
  const maxAge = rememberMe ? Math.floor(SESSION_TTL_MS / 1000) : undefined;
  const attrs = buildSessionCookieAttributes(req, maxAge);
  res.setHeader('Set-Cookie', [`${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`, ...attrs].join('; '));
}

export function clearSessionCookie(res: Response, req?: Request): void {
  const attrs = buildSessionCookieAttributes(req, 0);
  res.setHeader(
    'Set-Cookie',
    [`${SESSION_COOKIE_NAME}=`, ...attrs, 'Expires=Thu, 01 Jan 1970 00:00:00 GMT'].join('; '),
  );
}

export interface AuthenticatedRequest extends Request {
  user?: UserPublic;
  authSource?: 'bearer' | 'cookie';
}

function isSameOriginMutationAllowed(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with']) {
    return true;
  }
  const origin = req.headers.origin;
  if (!origin) {
    return true;
  }
  const expectedHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

export function attachUser(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const hasBearer = Boolean(authHeader && authHeader.startsWith('Bearer ') && authHeader.slice(7).trim());
  const token = extractTokenFromRequest(req);
  if (!token) {
    next();
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    next();
    return;
  }
  if (!hasBearer && !isSameOriginMutationAllowed(req)) {
    next();
    return;
  }
  const row = db
    .prepare('SELECT id, full_name, email, phone, role, is_active, created_at, updated_at FROM users WHERE id = ?')
    .get(payload.uid) as Record<string, unknown> | undefined;

  if (row && Boolean(row.is_active)) {
    req.user = mapUserRow(row);
    req.authSource = hasBearer ? 'bearer' : 'cookie';
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

export function requireRole(role: UserRole) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role !== role) {
      res.status(403).json({ error: `Access denied. ${role} permissions required.` });
      return;
    }
    next();
  };
}
