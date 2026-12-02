// ============================================================================
// AGX Server Security, RBAC & Vault Cryptography Helpers
// ============================================================================
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PLACEHOLDER_JWT_SECRETS = new Set([
  'agx_super_secure_jwt_random_key_replace_this_with_random_string',
  'your_super_secret_jwt_random_key_here',
  'changeme',
  'secret'
]);

const isProd = process.env.NODE_ENV === 'production';
const configuredJwtSecret = (process.env.JWT_SECRET || '').trim();

if (isProd && (!configuredJwtSecret || PLACEHOLDER_JWT_SECRETS.has(configuredJwtSecret) || configuredJwtSecret.length < 16)) {
  console.error('❌ FATAL: Strong JWT_SECRET (>= 16 chars, non-placeholder) must be set when NODE_ENV=production');
  process.exit(1);
}

// In local non-production dev only, derive a stable per-workspace dev secret if JWT_SECRET is omitted
const DEV_FALLBACK_SECRET = crypto
  .createHash('sha256')
  .update(`agx-dev-only:${__dirname}:${process.pid ? 'workspace' : ''}`)
  .digest('hex');

export const JWT_SECRET = configuredJwtSecret || DEV_FALLBACK_SECRET;

export const ROLE_DEFAULT_PERMISSIONS = {
  'Super Admin': {
    dashboard: true, leads: true, clients: true, projects: true, tasks: true,
    issues: true, finance: true, partners: true, documents: true, vault: true,
    calendar: true, analytics: true, audit: true, settings: true
  },
  'Admin': {
    dashboard: true, leads: true, clients: true, projects: true, tasks: true,
    issues: true, finance: true, partners: true, documents: true, vault: true,
    calendar: true, analytics: true, audit: true, settings: true
  },
  'Sales Manager': {
    dashboard: true, leads: true, clients: true, projects: false, tasks: true,
    issues: true, finance: false, partners: true, documents: true, vault: false,
    calendar: true, analytics: true, audit: false, settings: false
  },
  'Sales Executive': {
    dashboard: true, leads: true, clients: true, projects: false, tasks: true,
    issues: false, finance: false, partners: false, documents: true, vault: false,
    calendar: true, analytics: false, audit: false, settings: false
  },
  'Project Manager': {
    dashboard: true, leads: false, clients: true, projects: true, tasks: true,
    issues: true, finance: false, partners: false, documents: true, vault: true,
    calendar: true, analytics: true, audit: false, settings: false
  },
  'Developer': {
    dashboard: true, leads: false, clients: false, projects: true, tasks: true,
    issues: true, finance: false, partners: false, documents: false, vault: false,
    calendar: true, analytics: false, audit: false, settings: false
  },
  'Accountant': {
    dashboard: true, leads: false, clients: true, projects: false, tasks: false,
    issues: false, finance: true, partners: true, documents: true, vault: false,
    calendar: true, analytics: true, audit: false, settings: false
  },
  'Partnership': {
    dashboard: true, leads: true, clients: true, projects: true, tasks: true,
    issues: true, finance: true, partners: false, documents: true, vault: true,
    calendar: true, analytics: true, audit: false, settings: false
  }
};

export const TABLE_PERMISSION_MAP = {
  leads: 'leads',
  lead_activities: 'leads',
  clients: 'clients',
  projects: 'projects',
  project_milestones: 'projects',
  tasks: 'tasks',
  project_issues: 'issues',
  invoices: 'finance',
  quotations: 'finance',
  payments: 'finance',
  expenses: 'finance',
  agreements: 'documents',
  agreement_templates: 'documents',
  agreement_signers: 'documents',
  agreement_events: 'documents',
  documents: 'documents',
  credentials_vault: 'vault',
  calendar_events: 'calendar',
  partners: 'partners',
  partner_referrals: 'partners',
  partner_payouts: 'partners',
  partner_eod_reports: 'partners',
  demo_booking_requests: 'partners',
  partner_gametape_reviews: 'partners',
  audit_logs: 'audit',
  profiles: 'settings'
};

export function base64UrlEncode(str) {
  return Buffer.from(str).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function base64UrlDecode(str) {
  let padded = str.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4) padded += '=';
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signJwt(payload, expiresInSeconds = 7 * 24 * 3600) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, exp: now + expiresInSeconds, iat: now };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

export function verifyJwt(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  try {
    const bufA = Buffer.from(signature);
    const bufB = Buffer.from(expectedSig);
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 100000, 64, 'sha512').toString('hex');
  return `pbkdf2:100000:${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !password) return false;
  const cleanPass = String(password);
  if (!String(storedHash).startsWith('pbkdf2:')) {
    return false;
  }
  const parts = String(storedHash).split(':');
  if (parts.length !== 4) return false;
  const iterations = parseInt(parts[1], 10);
  const salt = parts[2];
  const originalHash = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10000 || !salt || !originalHash) return false;
  const checkHash = crypto.pbkdf2Sync(cleanPass, salt, iterations, 64, 'sha512').toString('hex');
  const bufA = Buffer.from(originalHash);
  const bufB = Buffer.from(checkHash);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export const HTTP_METHOD_TO_ACTION = {
  GET: 'view',
  HEAD: 'view',
  OPTIONS: 'view',
  POST: 'create',
  PUT: 'edit',
  PATCH: 'edit',
  DELETE: 'delete',
};

function normalizePermissionValue(value) {
  if (typeof value === 'boolean') return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return {
      view: Boolean(value.view),
      create: Boolean(value.create),
      edit: Boolean(value.edit),
      delete: Boolean(value.delete),
    };
  }
  return undefined;
}

export function getEffectivePermissions(user) {
  if (!user) return {};
  if (user.role === 'Super Admin') {
    return { ...ROLE_DEFAULT_PERMISSIONS['Super Admin'] };
  }
  const base = ROLE_DEFAULT_PERMISSIONS[user.role] || {};
  let custom = user.permissions || {};
  if (typeof custom === 'string') {
    try { custom = JSON.parse(custom); } catch { custom = {}; }
  }
  const resolved = { ...base };
  for (const [k, v] of Object.entries(custom || {})) {
    const normalized = normalizePermissionValue(v);
    if (normalized !== undefined) {
      resolved[k] = normalized;
    }
  }
  return resolved;
}

export function hasModulePermission(user, moduleKey) {
  if (!user) return false;
  if (user.role === 'Super Admin') return true;
  if (!moduleKey) return true;
  const perms = getEffectivePermissions(user);
  const grant = perms[moduleKey];
  if (typeof grant === 'boolean') return grant;
  if (grant && typeof grant === 'object') {
    return Boolean(grant.view || grant.create || grant.edit || grant.delete);
  }
  return false;
}

export function hasModuleActionPermission(user, moduleKey, methodOrAction = 'view') {
  if (!user) return false;
  if (user.role === 'Super Admin') return true;
  if (!moduleKey) return true;
  const normalizedKey = String(methodOrAction || 'view').toUpperCase();
  const action = HTTP_METHOD_TO_ACTION[normalizedKey] || String(methodOrAction || 'view').toLowerCase();
  const perms = getEffectivePermissions(user);
  const grant = perms[moduleKey];
  if (typeof grant === 'boolean') return grant;
  if (grant && typeof grant === 'object') {
    return Boolean(grant[action]);
  }
  return false;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20) {
  return base32Encode(crypto.randomBytes(byteLength));
}

export function buildOtpAuthUri({ secret, accountName, issuer = 'AGX Business OS' }) {
  const safeIssuer = String(issuer || 'AGX Business OS');
  const safeAccount = String(accountName || 'staff@agx.local');
  const label = `${encodeURIComponent(safeIssuer)}:${encodeURIComponent(safeAccount)}`;
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(safeIssuer)}&algorithm=SHA1&digits=6&period=30`;
}

function computeHotpCode(secretBuffer, counter) {
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);
  const hmac = crypto.createHmac('sha1', secretBuffer).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(codeInt % 1000000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32, code, windowSteps = 1) {
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const secretBuffer = base32Decode(secretBase32);
  if (!secretBuffer.length) return false;
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const candidateBuf = Buffer.from(cleanCode, 'utf8');
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const expectedBuf = Buffer.from(computeHotpCode(secretBuffer, currentStep + delta), 'utf8');
    if (expectedBuf.length === candidateBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf)) {
      return true;
    }
  }
  return false;
}

export function parseCookies(req) {
  const header = req?.headers?.cookie;
  const cookies = {};
  if (!header || typeof header !== 'string') return cookies;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxAttempts = 10,
  message = 'Too many attempts. Please wait and try again.',
} = {}) {
  const buckets = new Map();

  const prune = (now) => {
    if (buckets.size <= 2000) return;
    for (const [k, entry] of buckets.entries()) {
      if (entry.resetAt <= now) buckets.delete(k);
    }
  };

  const getClientIp = (req) => {
    const fwd = req?.headers?.['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
    return req?.ip || req?.socket?.remoteAddress || 'unknown';
  };

  const check = (key) => {
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      return { blocked: false, remaining: maxAttempts, retryAfterSec: 0 };
    }
    if (entry.count >= maxAttempts) {
      return {
        blocked: true,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    }
    return {
      blocked: false,
      remaining: Math.max(0, maxAttempts - entry.count),
      retryAfterSec: 0,
    };
  };

  const consume = (key) => {
    const now = Date.now();
    prune(now);
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  };

  const reset = (key) => {
    buckets.delete(key);
  };

  const middleware = (keyResolver) => (req, res, next) => {
    const key = typeof keyResolver === 'function' ? keyResolver(req) : `${getClientIp(req)}:${req.baseUrl || ''}${req.path || ''}`;
    const state = check(key);
    if (state.blocked) {
      res.setHeader('Retry-After', String(state.retryAfterSec));
      return res.status(429).json({
        success: false,
        error: message,
        retryAfterSeconds: state.retryAfterSec,
      });
    }
    req._rateLimitKey = key;
    next();
  };

  return { check, consume, reset, middleware, getClientIp };
}

// ----------------------------------------------------------------------------
// Server-Side AES-256-GCM Credentials Vault Encryption / Decryption
// ----------------------------------------------------------------------------
const VAULT_MASTER_SEED = (process.env.VAULT_MASTER_KEY || '').trim() || JWT_SECRET;

function deriveVaultKey() {
  return crypto.pbkdf2Sync(VAULT_MASTER_SEED, 'agx-server-vault-v2-salt', 100000, 32, 'sha256');
}

export function isVaultCiphertext(value) {
  return Boolean(value && (String(value).startsWith('enc:v2:') || String(value).startsWith('enc:v1:')));
}

export function encryptVaultSecret(plaintext) {
  if (!plaintext) return '';
  const trimmed = String(plaintext);
  if (trimmed === '__PROTECTED__') return '';
  if (trimmed.startsWith('enc:v2:')) return trimmed;

  const key = deriveVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v2:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptVaultSecret(ciphertext) {
  if (!ciphertext) return '';
  const val = String(ciphertext);

  if (val.startsWith('enc:v2:')) {
    const parts = val.slice('enc:v2:'.length).split(':');
    if (parts.length !== 3) return '';
    const [ivHex, tagHex, cipherHex] = parts;
    const key = deriveVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  }

  // Legacy migration support for existing enc:v1 entries stored before server-side vault upgrade
  if (val.startsWith('enc:v1:')) {
    const payload = val.slice('enc:v1:'.length);
    if (payload.startsWith('b64:')) {
      return Buffer.from(payload.slice(4), 'base64').toString('utf8');
    }
    const [ivHex, cipherHex] = payload.split(':');
    if (ivHex && cipherHex) {
      const legacySeed = process.env.LEGACY_VAULT_KEY_SEED || 'agx-os-vault-master-key-salt-2026';
      const legacyKey = crypto.pbkdf2Sync(legacySeed, 'agx-vault-crypto-salt-bytes', 100000, 32, 'sha256');
      const fullBuf = Buffer.from(cipherHex, 'hex');
      if (fullBuf.length > 16) {
        const tag = fullBuf.subarray(fullBuf.length - 16);
        const enc = fullBuf.subarray(0, fullBuf.length - 16);
        const decipher = crypto.createDecipheriv('aes-256-gcm', legacyKey, Buffer.from(ivHex, 'hex'));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
      }
    }
  }

  // Legacy plaintext record
  return val;
}

export function sanitizeRowForTransport(tableName, row) {
  if (!row || typeof row !== 'object') return row;
  const clean = { ...row };
  if (tableName === 'profiles' || tableName === 'partners') {
    clean.has_password = Boolean(clean.password_hash);
    delete clean.password_hash;
    delete clean.token_version;
  }
  if (tableName === 'profiles') {
    clean.totp_enabled = Boolean(clean.totp_enabled);
    delete clean.totp_secret_encrypted;
  }
  if (tableName === 'credentials_vault') {
    clean.has_password = Boolean(clean.password_encrypted);
    clean.has_api_key = Boolean(clean.api_key_encrypted);
    clean.password_encrypted = clean.password_encrypted ? '__PROTECTED__' : '';
    clean.api_key_encrypted = clean.api_key_encrypted ? '__PROTECTED__' : '';
  }
  return clean;
}
