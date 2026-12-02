// ============================================================================
// AGX Node.js Production Server (Express + MySQL)
// Hostinger Deployment Ready for agxperience.com
// ============================================================================
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import dotenv from 'dotenv';
import db, { checkDbConnection, query, execute, withTransaction, getDbStatus } from './server/db.js';
import {
  JWT_SECRET,
  TABLE_PERMISSION_MAP,
  signJwt,
  verifyJwt,
  hashPassword,
  verifyPassword,
  getEffectivePermissions,
  hasModulePermission,
  hasModuleActionPermission,
  generateTotpSecret,
  buildOtpAuthUri,
  verifyTotpCode,
  parseCookies,
  createRateLimiter,
  encryptVaultSecret,
  decryptVaultSecret,
  sanitizeRowForTransport
} from './server/security.js';
import { ensureSchemaIntegrity } from './server/schemaMigration.js';
import {
  ensureDefaultAgreementTemplates,
  registerAgreementSigningRoutes
} from './server/agreementSigning.js';
import {
  calculatePartnerTierRate,
  reconcileClientTotalValue,
  reconcilePaymentEntities,
  reconcilePartnerWallet,
  reconcileSinglePartnerReferral
} from './server/financialSync.js';
import {
  createCrmEventHub,
  registerCrmExtensionRoutes
} from './server/routes/crmExtensions.js';

const crmEventHub = createCrmEventHub();

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.SERVER_PORT || (process.env.NODE_ENV === 'development' ? 5000 : (process.env.PORT || 3000));
const HOST = process.env.HOST || '0.0.0.0';

// Security & CORS Configuration
const allowedOrigins = [
  'https://agxperience.com',
  'https://www.agxperience.com',
  'https://agxperience.netlify.app',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173'
];

app.use(cors({
  origin: (origin, callback) => {
    if (
      !origin ||
      allowedOrigins.includes(origin) ||
      process.env.NODE_ENV !== 'production' ||
      /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)
    ) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'x-portal-token', 'x-vault-token']
}));

// HTTP Security Headers (Defense in Depth)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' https://assets.calendly.com https://accounts.google.com/gsi/client; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' https://d8j0ntlcm91z4.cloudfront.net; connect-src 'self' https://api.dicebear.com https://accounts.google.com/gsi/ https://oauth2.googleapis.com; frame-src 'self' https://calendly.com https://accounts.google.com/gsi/; object-src 'none'; base-uri 'none'; frame-ancestors 'self';"
  );
  next();
});

// Sliding-window IP rate limiter for public lead & auth forms
const publicRateBuckets = new Map();
function checkRateLimit(key, maxHits = 25, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const prev = publicRateBuckets.get(key) || [];
  const active = prev.filter((ts) => now - ts < windowMs);
  if (active.length >= maxHits) {
    publicRateBuckets.set(key, active);
    return false;
  }
  active.push(now);
  publicRateBuckets.set(key, active);
  if (publicRateBuckets.size > 5000) {
    for (const [k, list] of publicRateBuckets.entries()) {
      if (!list.some((ts) => now - ts < windowMs)) publicRateBuckets.delete(k);
    }
  }
  return true;
}

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

if (process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
  });
}

// ----------------------------------------------------------------------------
// Helper: Load Authenticated User / Partner From Token + DB
// ----------------------------------------------------------------------------
const STAFF_SESSION_COOKIE = 'agx_staff_session';
const PARTNER_SESSION_COOKIE = 'agx_partner_session';
const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 12,
  message: 'Too many failed authentication attempts. Please wait a few minutes before retrying.'
});

function buildCookieOptions(req, maxAgeSeconds = 7 * 24 * 3600) {
  const isHttps = Boolean(req?.secure || req?.headers?.['x-forwarded-proto'] === 'https');
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isHttps,
    maxAge: maxAgeSeconds * 1000
  };
}

function extractBearerToken(req, cookieName = null) {
  const authHeader = req?.headers?.authorization;
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  const cookies = parseCookies(req);
  if (cookieName === 'any') {
    return cookies[STAFF_SESSION_COOKIE] || cookies[PARTNER_SESSION_COOKIE] || null;
  }
  if (cookieName && cookies[cookieName]) {
    return cookies[cookieName];
  }
  return null;
}

async function resolveStaffUser(decoded) {
  if (!decoded || !decoded.id || decoded.role === 'partner') return null;

  const rows = await query('SELECT * FROM profiles WHERE id = ? AND deleted_at IS NULL LIMIT 1', [decoded.id]);
  if (!rows || rows.length === 0) return null;

  const user = rows[0];
  if (user.is_active === 0 || user.is_active === false) return { deactivated: true };

  const tokenTv = Number(decoded.tv ?? 1);
  const dbTv = Number(user.token_version ?? 1);
  if (tokenTv !== dbTv) return { revoked: true };

  const permissions = typeof user.permissions === 'string' ? JSON.parse(user.permissions) : (user.permissions || {});
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    avatarUrl: user.avatar_url,
    department: user.department,
    password_hash: user.password_hash,
    tokenVersion: dbTv,
    totpEnabled: Boolean(user.totp_enabled),
    permissions
  };
}

const authenticateStaff = async (req, res, next) => {
  const token = extractBearerToken(req, STAFF_SESSION_COOKIE);
  if (!token) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Staff authentication required' });
  }

  const decoded = verifyJwt(token);
  if (!decoded || !decoded.id) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Invalid or expired staff session' });
  }

  if (decoded.role === 'partner') {
    return res.status(403).json({ success: false, error: 'Forbidden: Partner accounts cannot access internal Staff CRM routes' });
  }

  try {
    const resolved = await resolveStaffUser(decoded);
    if (!resolved) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Staff account not found' });
    }
    if (resolved.revoked) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Session revoked. Please sign in again.' });
    }
    if (resolved.deactivated) {
      return res.status(403).json({ success: false, error: 'Forbidden: Staff account is deactivated' });
    }

    req.user = resolved;
    next();
  } catch (err) {
    console.error('[Auth Staff MySQL Error]', err.message);
    return res.status(503).json({ success: false, error: 'Database unavailable while verifying staff session' });
  }
};

const authenticatePartner = async (req, res, next) => {
  const token = extractBearerToken(req, PARTNER_SESSION_COOKIE);
  if (!token) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Partner authentication required' });
  }

  const decoded = verifyJwt(token);
  if (!decoded || !decoded.id || decoded.role !== 'partner') {
    return res.status(403).json({ success: false, error: 'Forbidden: Valid Partner session required' });
  }

  try {
    const rows = await query('SELECT * FROM partners WHERE id = ? AND deleted_at IS NULL LIMIT 1', [decoded.id]);
    const partner = rows?.[0] || null;

    if (!partner) {
      return res.status(404).json({ success: false, error: 'Partner account not found' });
    }
    if (partner.status === 'Suspended') {
      return res.status(403).json({ success: false, error: 'Partner account is suspended. Contact Support.' });
    }
    const tokenTv = Number(decoded.tv ?? 1);
    const dbTv = Number(partner.token_version ?? 1);
    if (tokenTv !== dbTv) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Partner session revoked. Please sign in again.' });
    }

    req.user = { ...decoded, role: 'partner' };
    req.partner = partner;
    next();
  } catch (err) {
    console.error('[Auth Partner MySQL Error]', err.message);
    return res.status(503).json({ success: false, error: 'Database unavailable while verifying partner session' });
  }
};

const authenticateStaffOrPartner = async (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Authentication token required' });
  }
  const decoded = verifyJwt(token);
  if (!decoded || !decoded.id) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Invalid or expired token' });
  }
  if (decoded.role === 'partner') {
    return authenticatePartner(req, res, next);
  }
  return authenticateStaff(req, res, next);
};

async function findProjectByPortalToken(token) {
  if (!token || !String(token).trim()) return null;
  const cleanToken = String(token).trim();

  const rows = await query(
    'SELECT * FROM projects WHERE (portal_token = ? OR client_portal_token = ?) AND deleted_at IS NULL LIMIT 1',
    [cleanToken, cleanToken]
  );
  const project = rows?.[0] ? { ...rows[0] } : null;

  if (!project) return null;
  if (project.portal_enabled === 0 || project.portal_enabled === false || project.portalEnabled === false) {
    return { disabled: true };
  }
  return project;
}

async function createInternalNotification({ title, message, type = 'info', userId = null, targetRole = null, link = null }) {
  const id = crypto.randomUUID ? crypto.randomUUID() : `notif_${crypto.randomBytes(8).toString('hex')}`;
  const notif = {
    id,
    user_id: userId,
    target_role: targetRole,
    title,
    message,
    notification_type: type,
    is_read: 0,
    link,
    created_at: new Date().toISOString()
  };
  try {
    await execute(
      'INSERT INTO notifications (id, user_id, target_role, title, message, notification_type, is_read, link) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
      [id, userId, targetRole, title, message, type, link]
    );
  } catch (err) {
    // Graceful fallback if target_role migration hasn't run on a cold test schema
    await execute(
      'INSERT INTO notifications (id, user_id, title, message, notification_type, is_read, link) VALUES (?, ?, ?, ?, ?, 0, ?)',
      [id, userId, title, message, type, link]
    ).catch((fallbackErr) => {
      console.error('[Notification MySQL Insert Error]:', fallbackErr.message || err.message);
    });
  }
  return notif;
}

async function writeServerAuditLog({ userName, userRole, actionType, entityType, entityId = null, description, beforeState = null, afterState = null }) {
  const id = crypto.randomUUID ? crypto.randomUUID() : `aud_${crypto.randomBytes(8).toString('hex')}`;
  try {
    await execute(
      `INSERT INTO audit_logs (id, user_name, user_role, action_type, entity_type, entity_id, description, before_state, after_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userName || 'System',
        userRole || 'System',
        actionType || 'UPDATE',
        entityType || 'System',
        entityId ? String(entityId) : null,
        String(description || ''),
        beforeState ? JSON.stringify(beforeState) : null,
        afterState ? JSON.stringify(afterState) : null
      ]
    );
  } catch (err) {
    console.error('[Audit Log Server Insert Error]:', err.message);
  }
}

function canUserSeeBroadcastNotification(user, targetRole) {
  if (!user) return false;
  if (user.role === 'Super Admin') return true;
  if (!targetRole) return user.role !== 'Partnership';
  if (user.role === 'Partnership') return false;
  return hasModulePermission(user, targetRole);
}

async function fetchScopedNotificationsForUser(user) {
  const uid = user?.id || '';
  try {
    const rows = await query(
      `SELECT n.*,
              CASE
                WHEN n.user_id IS NOT NULL THEN n.is_read
                WHEN nr.user_id IS NOT NULL THEN 1
                ELSE 0
              END AS resolved_is_read
       FROM notifications n
       LEFT JOIN notification_reads nr
         ON nr.notification_id = n.id AND nr.user_id = ?
       WHERE n.deleted_at IS NULL
         AND (n.user_id IS NULL OR n.user_id = ?)
       ORDER BY n.created_at DESC`,
      [uid, uid]
    );
    return (rows || [])
      .filter((r) => (r.user_id ? r.user_id === uid : canUserSeeBroadcastNotification(user, r.target_role)))
      .map((r) => {
        const clean = { ...r, is_read: Number(r.resolved_is_read ?? r.is_read ?? 0) };
        delete clean.resolved_is_read;
        return clean;
      });
  } catch {
    const rows = await query('SELECT * FROM notifications WHERE deleted_at IS NULL ORDER BY created_at DESC');
    return (rows || []).filter((r) => (r.user_id ? r.user_id === uid : canUserSeeBroadcastNotification(user, r.target_role)));
  }
}

// ----------------------------------------------------------------------------
// Helper: Server-Side Ownership Scope for 'Partnership' Role
// ----------------------------------------------------------------------------
async function getPartnershipScope(user) {
  if (!user || user.role !== 'Partnership') return null;
  const uid = String(user.id || '');
  const lowerName = String(user.fullName || '').trim().toLowerCase();

  const [allClients, allLeads] = await Promise.all([
    query('SELECT * FROM clients WHERE deleted_at IS NULL'),
    query('SELECT id, partner_id, partner_name, assigned_to FROM leads WHERE deleted_at IS NULL')
  ]);

  const visibleClients = (allClients || []).filter((c) =>
    c.partner_id === uid ||
    c.created_by_id === uid ||
    (lowerName && c.partner_name && c.partner_name.toLowerCase() === lowerName) ||
    (lowerName && c.account_manager && c.account_manager.toLowerCase() === lowerName) ||
    (lowerName && c.created_by_name && c.created_by_name.toLowerCase() === lowerName)
  );
  const clientIds = new Set(visibleClients.map((c) => c.id).filter(Boolean));
  const clientNames = new Set(visibleClients.flatMap((c) => [c.company, c.name]).filter(Boolean).map((n) => String(n).toLowerCase()));

  const visibleLeads = (allLeads || []).filter((l) =>
    l.partner_id === uid ||
    (lowerName && l.partner_name && l.partner_name.toLowerCase() === lowerName) ||
    (lowerName && l.assigned_to && l.assigned_to.toLowerCase() === lowerName)
  );
  const leadIds = new Set(visibleLeads.map((l) => l.id).filter(Boolean));

  const allProjects = await query('SELECT id, client_id, client_name FROM projects WHERE deleted_at IS NULL');
  const visibleProjects = (allProjects || []).filter((p) =>
    (p.client_id && clientIds.has(p.client_id)) ||
    (p.client_name && clientNames.has(String(p.client_name).toLowerCase()))
  );
  const projectIds = new Set(visibleProjects.map((p) => p.id).filter(Boolean));

  const allInvoices = await query('SELECT id, client_id, client_name, project_id FROM invoices WHERE deleted_at IS NULL');
  const visibleInvoices = (allInvoices || []).filter((inv) =>
    (inv.client_id && clientIds.has(inv.client_id)) ||
    (inv.project_id && projectIds.has(inv.project_id)) ||
    (inv.client_name && clientNames.has(String(inv.client_name).toLowerCase()))
  );
  const invoiceIds = new Set(visibleInvoices.map((inv) => inv.id).filter(Boolean));

  return { uid, lowerName, clientIds, clientNames, leadIds, projectIds, invoiceIds };
}

function isRowVisibleToPartnership(tableName, row, scope) {
  if (!scope || !row) return true;
  const { uid, lowerName, clientIds, clientNames, leadIds, projectIds, invoiceIds } = scope;
  const ci = (v) => Boolean(v && lowerName && String(v).toLowerCase() === lowerName);
  const inClients = (cid, cname) =>
    Boolean((cid && clientIds.has(cid)) || (cname && clientNames.has(String(cname).toLowerCase())));

  switch (tableName) {
    case 'clients':
      return clientIds.has(row.id);
    case 'leads':
      return leadIds.has(row.id) || row.partner_id === uid || ci(row.partner_name) || ci(row.assigned_to);
    case 'lead_activities':
      return leadIds.has(row.lead_id);
    case 'projects':
      return projectIds.has(row.id) || inClients(row.client_id, row.client_name);
    case 'project_milestones':
      return projectIds.has(row.project_id);
    case 'invoices':
      return invoiceIds.has(row.id) || projectIds.has(row.project_id) || inClients(row.client_id, row.client_name);
    case 'quotations':
      return inClients(row.client_id, row.client_name) || (row.project_id && projectIds.has(row.project_id)) || (row.lead_id && leadIds.has(row.lead_id));
    case 'payments':
      return (row.invoice_id && invoiceIds.has(row.invoice_id)) || (row.project_id && projectIds.has(row.project_id)) || inClients(row.client_id, row.client_name);
    case 'tasks':
      return inClients(row.client_id, row.client_name) || (row.project_id && projectIds.has(row.project_id)) || ci(row.assigned_to);
    case 'agreements':
      return inClients(row.client_id, row.client_name) || (row.project_id && projectIds.has(row.project_id)) || (row.lead_id && leadIds.has(row.lead_id));
    case 'documents':
      return (row.client_id && clientIds.has(row.client_id)) || (row.project_id && projectIds.has(row.project_id)) || (row.lead_id && leadIds.has(row.lead_id));
    case 'credentials_vault':
      return inClients(row.client_id, row.client_name) || (row.project_id && projectIds.has(row.project_id));
    case 'calendar_events': {
      let participants = row.participants || [];
      if (typeof participants === 'string') {
        try { participants = JSON.parse(participants); } catch { participants = []; }
      }
      const inParts = Array.isArray(participants) && participants.some((pt) => ci(pt));
      return (row.related_client_id && clientIds.has(row.related_client_id)) || (row.related_project_id && projectIds.has(row.related_project_id)) || inParts;
    }
    case 'project_issues':
      return (row.client_id && clientIds.has(row.client_id)) || (row.project_id && projectIds.has(row.project_id));
    case 'expenses':
      return inClients(row.client_id, row.client_name) || (row.project_id && projectIds.has(row.project_id));
    case 'partner_payouts':
      return row.partner_id === uid;
    case 'partner_referrals':
    case 'partner_eod_reports':
    case 'demo_booking_requests':
    case 'partner_gametape_reviews':
    case 'partners':
      return row.partner_id === uid || row.id === uid;
    default:
      return true;
  }
}

function filterRowsForPartnership(tableName, rows, scope) {
  if (!scope) return rows || [];
  return (rows || []).filter((r) => isRowVisibleToPartnership(tableName, r, scope));
}

// ----------------------------------------------------------------------------
// Health & Diagnostic Endpoints
// ----------------------------------------------------------------------------
app.get('/api/health', async (req, res) => {
  const dbHealth = await checkDbConnection();
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    environment: process.env.NODE_ENV || 'development',
    database: dbHealth,
    schemaTablesCount: 24,
    memoryUsage: process.memoryUsage()
  });
});

app.get('/api/db-status', authenticateStaff, (req, res) => {
  res.json(getDbStatus());
});

// ----------------------------------------------------------------------------
// Native File / Attachment Upload Endpoint (Multer Multipart + JSON Base64)
// ----------------------------------------------------------------------------
const ALLOWED_UPLOAD_BUCKETS = new Set([
  'crm-documents',
  'crm-agreements',
  'crm-invoices',
  'crm-attachments'
]);

const ALLOWED_UPLOAD_EXTS = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.zip', '.json'
]);
const INLINE_SAFE_UPLOAD_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf']);

const uploadsDir = path.resolve(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

app.get('/uploads/:bucket/:filename', async (req, res) => {
  try {
    const bucket = String(req.params.bucket || '').trim();
    const rawFileName = String(req.params.filename || '').trim();
    const baseFileName = path.basename(rawFileName);
    if (!ALLOWED_UPLOAD_BUCKETS.has(bucket) || !rawFileName || baseFileName !== rawFileName || rawFileName.includes('..')) {
      return res.status(400).json({ success: false, error: 'Invalid upload file reference' });
    }

    let authorized = false;
    const staffToken = extractBearerToken(req, STAFF_SESSION_COOKIE);
    if (staffToken) {
      const decoded = verifyJwt(staffToken);
      if (decoded?.id && decoded.role !== 'partner') {
        const staff = await resolveStaffUser(decoded).catch(() => null);
        if (staff && !staff.revoked && !staff.deactivated) authorized = true;
      }
    }
    if (!authorized) {
      const partnerToken = extractBearerToken(req, PARTNER_SESSION_COOKIE);
      if (partnerToken) {
        const decodedP = verifyJwt(partnerToken);
        if (decodedP?.id && decodedP.role === 'partner') {
          const pRows = await query('SELECT id, status, token_version FROM partners WHERE id = ? AND deleted_at IS NULL LIMIT 1', [decodedP.id]).catch(() => []);
          const partnerRow = pRows?.[0];
          if (partnerRow && partnerRow.status !== 'Suspended' && Number(decodedP.tv ?? 1) === Number(partnerRow.token_version ?? 1)) {
            authorized = true;
          }
        }
      }
    }
    if (!authorized) {
      const portalToken = req.headers['x-portal-token'] || req.query?.portalToken;
      if (portalToken) {
        const project = await findProjectByPortalToken(String(portalToken)).catch(() => null);
        if (project && !project.disabled) authorized = true;
      }
    }
    if (!authorized) {
      const signToken = req.headers['x-signing-token'] || req.query?.signingToken;
      if (signToken) {
        const sRows = await query('SELECT id FROM agreement_signers WHERE token = ? LIMIT 1', [String(signToken)]).catch(() => []);
        if (sRows && sRows.length > 0) authorized = true;
      }
    }
    if (!authorized) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Authentication required to retrieve uploaded files' });
    }

    const ext = path.extname(baseFileName).toLowerCase();
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      return res.status(403).json({ success: false, error: `Forbidden file type: ${ext || 'unknown'}` });
    }

    const bucketDir = path.resolve(uploadsDir, bucket);
    const targetFile = path.resolve(bucketDir, baseFileName);
    if (!targetFile.startsWith(bucketDir + path.sep) || !fs.existsSync(targetFile)) {
      return res.status(404).json({ success: false, error: 'Uploaded file not found' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    if (!INLINE_SAFE_UPLOAD_EXTS.has(ext)) {
      res.setHeader('Content-Disposition', `attachment; filename="${baseFileName.replace(/"/g, '')}"`);
    }
    return res.sendFile(targetFile);
  } catch (err) {
    console.error('[Secure Upload Serve Error]', err.message);
    return res.status(500).json({ success: false, error: 'Unable to retrieve uploaded file' });
  }
});

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }
});

const maybeParseMultipartUpload = (req, res, next) => {
  const ct = String(req.headers['content-type'] || '');
  if (ct.includes('multipart/form-data')) {
    return multerUpload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ success: false, error: err.message || 'Multipart upload failed' });
      }
      next();
    });
  }
  return next();
};

const authenticateUploadCaller = async (req, res, next) => {
  const token = extractBearerToken(req);
  if (token) {
    const decoded = verifyJwt(token);
    if (decoded && decoded.id) {
      if (decoded.role === 'partner') {
        return authenticatePartner(req, res, next);
      }
      return authenticateStaff(req, res, next);
    }
  }

  const portalToken = req.headers['x-portal-token'] || req.body?.portalToken || req.query?.portalToken;
  if (portalToken) {
    const project = await findProjectByPortalToken(String(portalToken));
    if (project && !project.disabled) {
      req.portalProject = project;
      return next();
    }
  }

  return res.status(401).json({ success: false, error: 'Unauthorized: Valid session or project portal token required to upload files' });
};

app.post('/api/upload', maybeParseMultipartUpload, authenticateUploadCaller, async (req, res) => {
  try {
    const rawBucket = String(req.body?.bucket || 'crm-attachments').trim();
    const bucket = ALLOWED_UPLOAD_BUCKETS.has(rawBucket) ? rawBucket : 'crm-attachments';

    let originalFileName = '';
    let fileBuffer = null;

    if (req.file) {
      originalFileName = req.file.originalname || 'attachment.bin';
      fileBuffer = req.file.buffer;
    } else if (req.body?.fileData && req.body?.fileName) {
      originalFileName = String(req.body.fileName);
      const base64Content = String(req.body.fileData).replace(/^data:[^;]+;base64,/, '');
      fileBuffer = Buffer.from(base64Content, 'base64');
    }

    if (!fileBuffer || !originalFileName) {
      return res.status(400).json({
        success: false,
        error: 'Upload requires multipart form field "file" or JSON { fileData, fileName }'
      });
    }

    const ext = (path.extname(originalFileName) || '.bin').toLowerCase();
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      return res.status(400).json({ success: false, error: `Unsupported file extension: ${ext}` });
    }

    const targetDir = path.join(uploadsDir, bucket);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const cleanBase = path.basename(originalFileName, path.extname(originalFileName)).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'file';
    const safeName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${cleanBase}${ext}`;
    const filePath = path.join(targetDir, safeName);

    fs.writeFileSync(filePath, fileBuffer);

    const publicUrl = `/uploads/${bucket}/${safeName}`;
    res.json({ success: true, publicUrl, fileName: safeName, sizeBytes: fileBuffer.length });
  } catch (err) {
    console.error('[Upload Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Google Drive Partner Client Document Uploads & Retrieval (Authenticated)
// ----------------------------------------------------------------------------
const GOOGLE_DRIVE_WEBHOOK_URL = process.env.GOOGLE_DRIVE_WEBHOOK_URL || '';
if (!GOOGLE_DRIVE_WEBHOOK_URL) {
  console.warn('[Google Drive] GOOGLE_DRIVE_WEBHOOK_URL is not configured in .env. Partner document uploads will return 503 until set.');
}

async function verifyReferralOwnership(referralId, req) {
  const rows = await query(
    'SELECT * FROM partner_referrals WHERE (id = ? OR lead_id = ?) AND deleted_at IS NULL LIMIT 1',
    [referralId, referralId]
  );
  const ref = rows?.[0] || null;

  if (req.user?.role === 'partner') {
    if (!ref || ref.partner_id !== req.user.id) {
      return { allowed: false, ref };
    }
  }
  return { allowed: true, ref };
}

app.post('/api/partner/referrals/:id/documents', authenticateStaffOrPartner, async (req, res) => {
  try {
    const referralId = req.params.id;
    const { allowed, ref } = await verifyReferralOwnership(referralId, req);
    if (!allowed) {
      return res.status(403).json({ success: false, error: 'Forbidden: Referral does not belong to your partner account' });
    }

    const { fileName, fileData, mimeType, clientName, company, uploadedBy } = req.body;
    if (!fileName || !fileData) {
      return res.status(400).json({ success: false, error: 'fileName and fileData are required' });
    }
    if (!GOOGLE_DRIVE_WEBHOOK_URL) {
      return res.status(503).json({
        success: false,
        error: 'Google Drive document integration is not configured on the server (set GOOGLE_DRIVE_WEBHOOK_URL in .env).'
      });
    }

    const fileBase64 = String(fileData).replace(/^data:[^;]+;base64,/, '');

    const driveRes = await fetch(GOOGLE_DRIVE_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        clientName: clientName || ref?.client_name || 'Client',
        company: company || ref?.company || '',
        fileName,
        mimeType: mimeType || 'application/octet-stream',
        fileBase64
      }),
      redirect: 'follow'
    });

    const driveResult = await driveRes.json();
    if (!driveResult.success) {
      throw new Error(driveResult.error || 'Google Drive upload returned unsuccessful');
    }

    // Resolve valid foreign-key lead_id if it actually exists in leads table (prevent fk_documents_lead error)
    let resolvedLeadId = ref?.lead_id || null;
    if (!resolvedLeadId) {
      try {
        const lRows = await query('SELECT id FROM leads WHERE id = ? LIMIT 1', [referralId]);
        if (lRows && lRows.length > 0) resolvedLeadId = lRows[0].id;
      } catch (_) {}
    }

    const docId = crypto.randomUUID ? crypto.randomUUID() : (`doc_${crypto.randomBytes(8).toString('hex')}`);
    const fileSizeLabel = driveResult.fileSize ? `${Math.round(driveResult.fileSize / 1024)} KB` : 'Attached';
    const docItem = {
      id: docId,
      title: fileName,
      docType: 'Partner Document',
      leadId: resolvedLeadId || undefined,
      referralId,
      leadName: clientName || ref?.client_name || 'Client',
      fileUrl: driveResult.fileUrl,
      downloadUrl: driveResult.downloadUrl,
      fileSize: fileSizeLabel,
      uploadedBy: uploadedBy || (req.partner?.name || req.user?.fullName || 'Partner'),
      driveFileId: driveResult.fileId,
      driveFolderId: driveResult.folderId,
      driveFolderUrl: driveResult.folderUrl,
      createdAt: new Date().toISOString()
    };

    await execute(
      `INSERT INTO documents (id, title, doc_type, lead_id, referral_id, lead_name, file_url, download_url, file_size, uploaded_by, drive_file_id, drive_folder_id, drive_folder_url)
       VALUES (?, ?, 'Partner Document', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        docId,
        fileName,
        resolvedLeadId,
        referralId,
        docItem.leadName,
        driveResult.fileUrl,
        driveResult.downloadUrl || null,
        fileSizeLabel,
        docItem.uploadedBy,
        driveResult.fileId || null,
        driveResult.folderId || null,
        driveResult.folderUrl || null
      ]
    );

    if (driveResult.folderId || driveResult.folderUrl) {
      await execute(
        'UPDATE partner_referrals SET drive_folder_id = ?, drive_folder_url = ? WHERE id = ? OR lead_id = ?',
        [driveResult.folderId || null, driveResult.folderUrl || null, referralId, referralId]
      ).catch((e) => console.warn('[Docs Referral Sync Note]:', e.message));

      if (resolvedLeadId) {
        await execute(
          'UPDATE leads SET drive_folder_id = ?, drive_folder_url = ? WHERE id = ?',
          [driveResult.folderId || null, driveResult.folderUrl || null, resolvedLeadId]
        ).catch((e) => console.warn('[Docs Lead Sync Note]:', e.message));
      }
    }

    res.json({
      success: true,
      document: docItem,
      driveFolderUrl: driveResult.folderUrl,
      message: 'File successfully uploaded to Google Drive & saved to MySQL'
    });
  } catch (err) {
    console.error('[Google Drive Upload Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/partner/referrals/:id/documents', authenticateStaffOrPartner, async (req, res) => {
  try {
    const referralId = req.params.id;
    const { allowed } = await verifyReferralOwnership(referralId, req);
    if (!allowed) {
      return res.status(403).json({ success: false, error: 'Forbidden: Access denied' });
    }

    const docs = await query(
      `SELECT id, title, doc_type as docType, lead_id as leadId, referral_id as referralId, client_id as clientId,
              lead_name as leadName, file_url as fileUrl, download_url as downloadUrl, file_size as fileSize,
              uploaded_by as uploadedBy, drive_file_id as driveFileId, drive_folder_id as driveFolderId,
              drive_folder_url as driveFolderUrl, created_at as createdAt
       FROM documents
       WHERE (referral_id = ? OR lead_id = ? OR client_id = ?) AND deleted_at IS NULL
       ORDER BY created_at DESC`,
      [referralId, referralId, referralId]
    );

    res.json({ success: true, documents: docs || [] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Authentication API Endpoints (Staff & Partner - 100% MySQL + Strict Security)
// ----------------------------------------------------------------------------

// 1. Staff Login (Zero hardcoded backdoor passwords, rate limited + optional TOTP 2FA)
app.post('/api/auth/login', async (req, res) => {
  const { email, password, totpCode, challengeToken } = req.body || {};
  const clientIp = authRateLimiter.getClientIp(req);

  try {
    let user = null;
    let rateKey = `login:${clientIp}:challenge`;

    if (challengeToken) {
      const decodedChallenge = verifyJwt(String(challengeToken));
      if (!decodedChallenge || decodedChallenge.scope !== 'totp_login' || !decodedChallenge.id) {
        return res.status(401).json({ success: false, error: '2FA login challenge expired. Please enter email and password again.' });
      }
      rateKey = `login:${clientIp}:${decodedChallenge.id}`;
      const rlState = authRateLimiter.check(rateKey);
      if (rlState.blocked) {
        res.setHeader('Retry-After', String(rlState.retryAfterSec));
        return res.status(429).json({ success: false, error: 'Too many failed authentication attempts. Please wait before retrying.', retryAfterSeconds: rlState.retryAfterSec });
      }
      const rows = await query('SELECT * FROM profiles WHERE id = ? AND deleted_at IS NULL LIMIT 1', [decodedChallenge.id]);
      user = rows?.[0] || null;
      if (!user || Number(user.token_version ?? 1) !== Number(decodedChallenge.tv ?? 1)) {
        return res.status(401).json({ success: false, error: 'Session invalidated. Please sign in again.' });
      }
    } else {
      if (!email || !password) {
        return res.status(400).json({ success: false, error: 'Email and password are required' });
      }
      const trimmedEmail = String(email).trim().toLowerCase();
      rateKey = `login:${clientIp}:${trimmedEmail}`;
      const rlState = authRateLimiter.check(rateKey);
      if (rlState.blocked) {
        res.setHeader('Retry-After', String(rlState.retryAfterSec));
        return res.status(429).json({ success: false, error: 'Too many failed authentication attempts. Please wait before retrying.', retryAfterSeconds: rlState.retryAfterSec });
      }

      const cleanPass = String(password).trim();
      const rows = await query('SELECT * FROM profiles WHERE LOWER(email) = ? AND deleted_at IS NULL LIMIT 1', [trimmedEmail]);
      user = rows && rows.length > 0 ? rows[0] : null;

      if (!user) {
        authRateLimiter.consume(rateKey);
        await writeServerAuditLog({ userName: trimmedEmail, userRole: 'Guest', actionType: 'LOGIN_FAILED', entityType: 'Auth', description: `Failed staff login attempt for unknown email ${trimmedEmail} from ${clientIp}` });
        return res.status(401).json({ success: false, error: 'Invalid email or password' });
      }

      if (user.is_active === 0 || user.is_active === false) {
        return res.status(403).json({ success: false, error: 'Account is deactivated. Contact Super Admin.' });
      }

      if (!user.password_hash) {
        return res.status(401).json({
          success: false,
          error: 'Account password is not initialized. Contact Super Admin to set a password.'
        });
      }

      const isValid = verifyPassword(cleanPass, user.password_hash);
      if (!isValid) {
        authRateLimiter.consume(rateKey);
        await writeServerAuditLog({ userName: user.full_name || trimmedEmail, userRole: user.role || 'Staff', actionType: 'LOGIN_FAILED', entityType: 'Auth', entityId: user.id, description: `Invalid password attempt for ${trimmedEmail} from ${clientIp}` });
        return res.status(401).json({ success: false, error: 'Invalid email or password' });
      }
    }

    if (user.is_active === 0 || user.is_active === false) {
      return res.status(403).json({ success: false, error: 'Account is deactivated. Contact Super Admin.' });
    }

    if (user.totp_enabled && user.totp_secret_encrypted) {
      if (!totpCode) {
        const challenge = signJwt({ id: user.id, tv: Number(user.token_version ?? 1), scope: 'totp_login' }, 5 * 60);
        return res.json({
          success: false,
          requiresTotp: true,
          challengeToken: challenge,
          error: 'Enter the 6-digit authenticator code to finish signing in.'
        });
      }
      const secret = decryptVaultSecret(user.totp_secret_encrypted);
      if (!verifyTotpCode(secret, String(totpCode))) {
        authRateLimiter.consume(rateKey);
        await writeServerAuditLog({ userName: user.full_name || user.email, userRole: user.role || 'Staff', actionType: 'LOGIN_FAILED', entityType: 'Auth', entityId: user.id, description: `Invalid 2FA authenticator code for ${user.email} from ${clientIp}` });
        return res.status(401).json({ success: false, error: 'Invalid 6-digit authenticator code' });
      }
    }

    authRateLimiter.reset(rateKey);
    const permissions = typeof user.permissions === 'string'
      ? JSON.parse(user.permissions)
      : (user.permissions || {});
    await execute('UPDATE profiles SET last_active_at = CURRENT_TIMESTAMP WHERE id = ?', [user.id]).catch(() => {});
    const token = signJwt({ id: user.id, email: user.email, role: user.role, tv: Number(user.token_version ?? 1) });
    res.cookie(STAFF_SESSION_COOKIE, token, buildCookieOptions(req));

    res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name || user.fullName,
        role: user.role,
        avatarUrl: user.avatar_url || user.avatarUrl,
        department: user.department,
        phone: user.phone,
        totpEnabled: Boolean(user.totp_enabled),
        lastActiveAt: new Date().toISOString(),
        permissions
      },
      token
    });
  } catch (err) {
    console.error('[Auth Error]', err.message);
    res.status(500).json({ success: false, error: 'Authentication service error' });
  }
});

// 2. Staff Get Current Profile
app.get('/api/auth/me', authenticateStaff, async (req, res) => {
  execute('UPDATE profiles SET last_active_at = CURRENT_TIMESTAMP WHERE id = ?', [req.user.id]).catch(() => {});
  res.json({
    success: true,
    user: {
      id: req.user.id,
      email: req.user.email,
      fullName: req.user.fullName,
      role: req.user.role,
      avatarUrl: req.user.avatarUrl,
      department: req.user.department,
      totpEnabled: Boolean(req.user.totpEnabled),
      lastActiveAt: new Date().toISOString(),
      permissions: req.user.permissions || {}
    }
  });
});

// 3. Staff Password Update (Authenticated + Ownership + Mandatory oldPassword unless Super Admin reset)
app.post('/api/auth/update-password', authenticateStaff, async (req, res) => {
  const { userId, email, oldPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).trim().length < 8) {
    return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long' });
  }

  try {
    let rows = [];
    const targetId = userId || (!email ? req.user.id : null);
    if (targetId) {
      rows = await query('SELECT * FROM profiles WHERE id = ? AND deleted_at IS NULL LIMIT 1', [targetId]);
    } else if (email) {
      rows = await query('SELECT * FROM profiles WHERE LOWER(email) = ? AND deleted_at IS NULL LIMIT 1', [String(email).trim().toLowerCase()]);
    }

    const user = rows?.[0] || null;
    if (!user) {
      return res.status(404).json({ success: false, error: 'User profile not found' });
    }

    const isSelf = user.id === req.user.id || (user.email && req.user.email && user.email.toLowerCase() === req.user.email.toLowerCase());
    const isSuperAdmin = req.user.role === 'Super Admin';
    if (!isSelf && !isSuperAdmin) {
      return res.status(403).json({ success: false, error: 'Forbidden: You can only change your own password' });
    }

    if (isSelf || !isSuperAdmin) {
      if (!oldPassword || !verifyPassword(String(oldPassword).trim(), user.password_hash)) {
        return res.status(401).json({ success: false, error: 'Current password is required and must match' });
      }
    }

    const newHash = hashPassword(String(newPassword).trim());
    const nextTv = (Number(user.token_version ?? 1)) + 1;
    await execute('UPDATE profiles SET password_hash = ?, token_version = ? WHERE id = ?', [newHash, nextTv, user.id]);
    await writeServerAuditLog({
      userName: req.user.fullName,
      userRole: req.user.role,
      actionType: 'UPDATE',
      entityType: 'User',
      entityId: user.id,
      description: `Updated password and rotated active session tokens for ${user.full_name || user.email}`
    });

    const refreshedToken = isSelf
      ? signJwt({ id: user.id, email: user.email, role: user.role, tv: nextTv })
      : undefined;
    if (refreshedToken) {
      res.cookie(STAFF_SESSION_COOKIE, refreshedToken, buildCookieOptions(req));
    }

    res.json({ success: true, token: refreshedToken, message: 'Password updated successfully' });
  } catch (err) {
    console.error('[Staff Password Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3b. Staff Authenticator-App TOTP 2FA Management + Sign Out Other Devices
app.get('/api/auth/totp/status', authenticateStaff, async (req, res) => {
  res.json({ success: true, enabled: Boolean(req.user.totpEnabled) });
});

app.post('/api/auth/totp/setup', authenticateStaff, async (req, res) => {
  try {
    const { currentPassword } = req.body || {};
    if (req.user.password_hash) {
      if (!currentPassword || !verifyPassword(String(currentPassword).trim(), req.user.password_hash)) {
        return res.status(401).json({ success: false, error: 'Current password is required to configure 2FA' });
      }
    }
    const secret = generateTotpSecret();
    const otpauthUrl = buildOtpAuthUri({ secret, accountName: req.user.email, issuer: 'AGX Business OS' });
    const setupToken = signJwt({
      id: req.user.id,
      tv: req.user.tokenVersion,
      scope: 'totp_setup',
      secretEnc: encryptVaultSecret(secret)
    }, 10 * 60);

    res.json({ success: true, secret, otpauthUrl, setupToken });
  } catch (err) {
    console.error('[TOTP Setup Error]', err.message);
    res.status(500).json({ success: false, error: 'Failed to generate 2FA setup secret' });
  }
});

app.post('/api/auth/totp/enable', authenticateStaff, async (req, res) => {
  try {
    const { setupToken, code } = req.body || {};
    if (!setupToken || !code) {
      return res.status(400).json({ success: false, error: 'Setup token and 6-digit authenticator code are required' });
    }
    const decoded = verifyJwt(String(setupToken));
    if (!decoded || decoded.scope !== 'totp_setup' || decoded.id !== req.user.id || Number(decoded.tv ?? 1) !== Number(req.user.tokenVersion ?? 1)) {
      return res.status(401).json({ success: false, error: '2FA setup session expired. Please restart setup.' });
    }
    const secret = decryptVaultSecret(decoded.secretEnc || '');
    if (!verifyTotpCode(secret, String(code))) {
      return res.status(401).json({ success: false, error: 'Invalid 6-digit authenticator code. Check device clock and try again.' });
    }
    await execute(
      'UPDATE profiles SET totp_enabled = 1, totp_secret_encrypted = ? WHERE id = ?',
      [encryptVaultSecret(secret), req.user.id]
    );
    await writeServerAuditLog({
      userName: req.user.fullName,
      userRole: req.user.role,
      actionType: 'UPDATE',
      entityType: 'Auth',
      entityId: req.user.id,
      description: `Enabled authenticator app 2FA for ${req.user.email}`
    });
    res.json({ success: true, totpEnabled: true });
  } catch (err) {
    console.error('[TOTP Enable Error]', err.message);
    res.status(500).json({ success: false, error: 'Failed to enable 2FA' });
  }
});

app.post('/api/auth/totp/disable', authenticateStaff, async (req, res) => {
  try {
    const { currentPassword, code } = req.body || {};
    if (req.user.password_hash && (!currentPassword || !verifyPassword(String(currentPassword).trim(), req.user.password_hash))) {
      return res.status(401).json({ success: false, error: 'Current password is required to disable 2FA' });
    }
    const rows = await query('SELECT totp_enabled, totp_secret_encrypted FROM profiles WHERE id = ? LIMIT 1', [req.user.id]);
    const row = rows?.[0];
    if (row?.totp_enabled && row?.totp_secret_encrypted && code) {
      const secret = decryptVaultSecret(row.totp_secret_encrypted);
      if (!verifyTotpCode(secret, String(code))) {
        return res.status(401).json({ success: false, error: 'Invalid 6-digit authenticator code' });
      }
    }
    await execute('UPDATE profiles SET totp_enabled = 0, totp_secret_encrypted = NULL WHERE id = ?', [req.user.id]);
    await writeServerAuditLog({
      userName: req.user.fullName,
      userRole: req.user.role,
      actionType: 'UPDATE',
      entityType: 'Auth',
      entityId: req.user.id,
      description: `Disabled authenticator app 2FA for ${req.user.email}`
    });
    res.json({ success: true, totpEnabled: false });
  } catch (err) {
    console.error('[TOTP Disable Error]', err.message);
    res.status(500).json({ success: false, error: 'Failed to disable 2FA' });
  }
});

app.post('/api/auth/logout-all', authenticateStaff, async (req, res) => {
  try {
    const nextTv = Number(req.user.tokenVersion ?? 1) + 1;
    await execute('UPDATE profiles SET token_version = ? WHERE id = ?', [nextTv, req.user.id]);
    const freshToken = signJwt({ id: req.user.id, email: req.user.email, role: req.user.role, tv: nextTv });
    res.cookie(STAFF_SESSION_COOKIE, freshToken, buildCookieOptions(req));
    await writeServerAuditLog({
      userName: req.user.fullName,
      userRole: req.user.role,
      actionType: 'UPDATE',
      entityType: 'Auth',
      entityId: req.user.id,
      description: `Revoked all other active sessions for ${req.user.email}`
    });
    res.json({ success: true, token: freshToken, message: 'All other active devices have been signed out.' });
  } catch (err) {
    console.error('[Logout All Error]', err.message);
    res.status(500).json({ success: false, error: 'Failed to revoke other sessions' });
  }
});

// Helper: Format Partner Transport Object (never exposes password_hash)
function formatPartnerTransport(partner) {
  let payoutDetails = partner.payout_details;
  if (typeof payoutDetails === 'string') {
    try { payoutDetails = JSON.parse(payoutDetails); } catch { payoutDetails = {}; }
  }
  return {
    id: partner.id,
    name: partner.name,
    email: partner.email,
    company: partner.company || null,
    phone: partner.phone || null,
    referralCode: partner.referral_code,
    commissionRate: Number(partner.commission_rate) || 0.1,
    status: partner.status,
    payoutMethod: partner.payout_method || 'UPI',
    payoutDetails: payoutDetails || {},
    totalEarnings: Number(partner.total_earnings) || 0,
    paidEarnings: Number(partner.paid_earnings) || 0,
    pendingEarnings: Number(partner.pending_earnings) || 0,
    avatarUrl: partner.avatar_url || null,
    hasPassword: Boolean(partner.password_hash),
    termsAccepted: Boolean(partner.terms_accepted || payoutDetails?.termsAccepted),
    termsAcceptedAt: partner.terms_accepted_at || payoutDetails?.termsAcceptedAt || null,
    termsVersion: partner.terms_version || payoutDetails?.termsVersion || '1.0',
    isCustomRate: Boolean(partner.is_custom_rate),
    customCommissionRate: partner.custom_commission_rate != null ? Number(partner.custom_commission_rate) : undefined,
    customRateReason: partner.custom_rate_reason || undefined,
    primaryProductFocus: partner.primary_product_focus || undefined,
    secondaryProductFocus: partner.secondary_product_focus || undefined,
    sprintGoal: partner.sprint_goal || undefined,
    notes: partner.notes || null
  };
}

// 4. Partner Login (rate limited + audit logged + HttpOnly session cookie)
app.post('/api/auth/partner/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ success: false, error: 'Email and password are required' });
  }

  const clientIp = authRateLimiter.getClientIp(req);
  const trimmedEmail = String(email).trim().toLowerCase();
  const rateKey = `partner_login:${clientIp}:${trimmedEmail}`;
  const rlState = authRateLimiter.check(rateKey);
  if (rlState.blocked) {
    res.setHeader('Retry-After', String(rlState.retryAfterSec));
    return res.status(429).json({ success: false, error: 'Too many failed partner login attempts. Please wait before retrying.', retryAfterSeconds: rlState.retryAfterSec });
  }

  try {
    const cleanPass = String(password).trim();
    const rows = await query('SELECT * FROM partners WHERE LOWER(email) = ? AND deleted_at IS NULL LIMIT 1', [trimmedEmail]);
    const partner = rows?.[0] || null;

    if (!partner) {
      authRateLimiter.consume(rateKey);
      await writeServerAuditLog({ userName: trimmedEmail, userRole: 'Partner', actionType: 'LOGIN_FAILED', entityType: 'Auth', description: `Failed partner login attempt for unknown email ${trimmedEmail} from ${clientIp}` });
      return res.status(401).json({ success: false, error: 'Invalid partner email or password' });
    }
    if (partner.status === 'Suspended') {
      return res.status(403).json({ success: false, error: 'Partner account is suspended. Contact Support.' });
    }
    if (!partner.password_hash) {
      return res.status(401).json({
        success: false,
        error: 'This account uses Google Sign-In or has no password yet. Please sign in with Google and set a password in Settings.'
      });
    }

    const isValid = verifyPassword(cleanPass, partner.password_hash);
    if (!isValid) {
      authRateLimiter.consume(rateKey);
      await writeServerAuditLog({ userName: partner.name || trimmedEmail, userRole: 'Partner', actionType: 'LOGIN_FAILED', entityType: 'Auth', entityId: partner.id, description: `Invalid partner password for ${trimmedEmail} from ${clientIp}` });
      return res.status(401).json({ success: false, error: 'Invalid partner email or password' });
    }

    authRateLimiter.reset(rateKey);
    await execute('UPDATE partners SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [partner.id]).catch(() => {});

    const token = signJwt({ id: partner.id, email: partner.email, role: 'partner', referralCode: partner.referral_code, tv: Number(partner.token_version ?? 1) });
    res.cookie(PARTNER_SESSION_COOKIE, token, buildCookieOptions(req));
    res.json({ success: true, partner: formatPartnerTransport(partner), token });
  } catch (err) {
    console.error('[Partner Login Error]', err.message);
    res.status(500).json({ success: false, error: 'Partner authentication service error' });
  }
});

// 5. Partner Registration
app.post('/api/auth/partner/register', async (req, res) => {
  const { name, email, password, company, phone, referralCode, payoutMethod, payoutDetails } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ success: false, error: 'Name, email, and password are required' });
  }
  if (String(password).trim().length < 8) {
    return res.status(400).json({ success: false, error: 'Password must be at least 8 characters long' });
  }

  try {
    const trimmedEmail = String(email).trim().toLowerCase();
    const existing = await query('SELECT id FROM partners WHERE LOWER(email) = ? AND deleted_at IS NULL LIMIT 1', [trimmedEmail]);
    if (existing && existing.length > 0) {
      return res.status(409).json({ success: false, error: 'A partner account with this email already exists' });
    }

    const code = (referralCode || `AGX-${String(name).replace(/[^a-zA-Z]/g, '').substring(0, 4).toUpperCase() || 'PART'}-${Math.floor(1000 + Math.random() * 9000)}`).toUpperCase();
    const passwordHash = hashPassword(String(password).trim());
    const id = crypto.randomUUID ? crypto.randomUUID() : (`part_${crypto.randomBytes(8).toString('hex')}`);
    const payoutJson = payoutDetails ? JSON.stringify(payoutDetails) : '{}';

    const partnerRecord = {
      id,
      name: String(name).trim(),
      email: trimmedEmail,
      company: company || null,
      phone: phone || null,
      password_hash: passwordHash,
      referral_code: code,
      commission_rate: 0.1,
      status: 'Active',
      payout_method: payoutMethod || 'UPI',
      payout_details: payoutDetails || {},
      total_earnings: 0,
      paid_earnings: 0,
      pending_earnings: 0
    };

    await execute(
      `INSERT INTO partners (id, name, email, company, phone, password_hash, referral_code, commission_rate, status, payout_method, payout_details, total_earnings, paid_earnings, pending_earnings)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0.1000, 'Active', ?, ?, 0.00, 0.00, 0.00)`,
      [id, partnerRecord.name, trimmedEmail, company || null, phone || null, passwordHash, code, payoutMethod || 'UPI', payoutJson]
    );

    const token = signJwt({ id, email: trimmedEmail, role: 'partner', referralCode: code, tv: 1 });
    res.status(201).json({ success: true, partner: formatPartnerTransport(partnerRecord), token, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner Register Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5b. Partner Google OAuth Sign-In (Strictly verifies token with Google — Zero spoofing)
app.post('/api/auth/google/partner', async (req, res) => {
  const { idToken, accessToken } = req.body || {};
  if (!idToken && !accessToken) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Verified Google idToken or accessToken is required'
    });
  }

  try {
    let googleUser = null;

    if (idToken) {
      const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
      if (!verifyRes.ok) {
        return res.status(401).json({ success: false, error: 'Google ID token verification failed or expired' });
      }
      const payload = await verifyRes.json();
      const expectedAud = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
      if (expectedAud && payload.aud && payload.aud !== expectedAud) {
        return res.status(401).json({ success: false, error: 'Google token audience mismatch' });
      }
      if (payload.email_verified === 'false' || payload.email_verified === false) {
        return res.status(401).json({ success: false, error: 'Google account email is not verified' });
      }
      googleUser = {
        email: payload.email,
        name: payload.name,
        picture: payload.picture,
        sub: payload.sub
      };
    } else if (accessToken) {
      const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (!userInfoRes.ok) {
        return res.status(401).json({ success: false, error: 'Google access token verification failed or expired' });
      }
      const info = await userInfoRes.json();
      if (info.email_verified === false) {
        return res.status(401).json({ success: false, error: 'Google account email is not verified' });
      }
      googleUser = {
        email: info.email,
        name: info.name,
        picture: info.picture,
        sub: info.sub
      };
    }

    if (!googleUser?.email) {
      return res.status(401).json({ success: false, error: 'Google account did not return a verified email' });
    }

    const trimmedEmail = String(googleUser.email).trim().toLowerCase();
    const rows = await query('SELECT * FROM partners WHERE LOWER(email) = ? AND deleted_at IS NULL LIMIT 1', [trimmedEmail]);
    let partner = rows?.[0] || null;

    if (partner) {
      if (partner.status === 'Suspended') {
        return res.status(403).json({ success: false, error: 'Partner account is suspended. Contact Support.' });
      }
      const resolvedGoogleId = partner.google_id || googleUser.sub || null;
      const resolvedAvatarUrl = partner.avatar_url || googleUser.picture || null;
      const nowIso = new Date().toISOString();
      await execute(
        'UPDATE partners SET last_login_at = CURRENT_TIMESTAMP, google_id = COALESCE(google_id, ?), avatar_url = COALESCE(avatar_url, ?) WHERE id = ?',
        [googleUser.sub || null, googleUser.picture || null, partner.id]
      );
      partner = {
        ...partner,
        google_id: resolvedGoogleId,
        avatar_url: resolvedAvatarUrl,
        last_login_at: nowIso
      };
    } else {
      const baseName = (googleUser.name || trimmedEmail.split('@')[0]).trim();
      const cleanSlug = baseName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 4).toUpperCase() || 'AGX';
      const referralCode = `AGX-${cleanSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
      const id = crypto.randomUUID ? crypto.randomUUID() : (`part_${crypto.randomBytes(8).toString('hex')}`);

      partner = {
        id,
        name: baseName,
        email: trimmedEmail,
        referral_code: referralCode,
        commission_rate: 0.1,
        status: 'Active',
        payout_method: 'UPI',
        payout_details: {},
        total_earnings: 0,
        paid_earnings: 0,
        pending_earnings: 0,
        google_id: googleUser.sub || null,
        avatar_url: googleUser.picture || null
      };

      await execute(
        `INSERT INTO partners (id, name, email, referral_code, commission_rate, status, payout_method, payout_details, total_earnings, paid_earnings, pending_earnings, google_id, avatar_url, last_login_at)
         VALUES (?, ?, ?, ?, 0.1000, 'Active', 'UPI', '{}', 0.00, 0.00, 0.00, ?, ?, CURRENT_TIMESTAMP)`,
        [id, baseName, trimmedEmail, referralCode, googleUser.sub || null, googleUser.picture || null]
      );
    }

    const token = signJwt({ id: partner.id, email: partner.email, role: 'partner', referralCode: partner.referral_code, tv: Number(partner.token_version ?? 1) });
    res.json({ success: true, partner: formatPartnerTransport(partner), token, mysqlPersisted: true });
  } catch (err) {
    console.error('[Google Partner Auth Error]', err.message);
    res.status(500).json({ success: false, error: 'Google partner authentication error' });
  }
});

// 6. Partner Password Update (Authenticated Partner owning the account OR Staff Admin; mandatory oldPassword if already set)
app.post('/api/auth/partner/update-password', authenticateStaffOrPartner, async (req, res) => {
  const { partnerId, email, oldPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).trim().length < 8) {
    return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long' });
  }

  try {
    const isPartnerCaller = req.user.role === 'partner';
    const isPrivilegedStaff = !isPartnerCaller && (['Super Admin', 'Admin'].includes(req.user.role) || hasModulePermission(req.user, 'partners'));

    if (!isPartnerCaller && !isPrivilegedStaff) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient permissions' });
    }

    const targetId = isPartnerCaller ? req.user.id : (partnerId || null);
    let rows = [];
    if (targetId) {
      rows = await query('SELECT * FROM partners WHERE id = ? AND deleted_at IS NULL LIMIT 1', [targetId]);
    } else if (email && isPrivilegedStaff) {
      rows = await query('SELECT * FROM partners WHERE LOWER(email) = ? AND deleted_at IS NULL LIMIT 1', [String(email).trim().toLowerCase()]);
    }

    const partner = rows?.[0] || null;
    if (!partner) {
      return res.status(404).json({ success: false, error: 'Partner account not found' });
    }

    if (isPartnerCaller && partner.id !== req.user.id) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cannot change another partner password' });
    }

    if (isPartnerCaller && partner.password_hash) {
      if (!oldPassword || !verifyPassword(String(oldPassword).trim(), partner.password_hash)) {
        return res.status(401).json({ success: false, error: 'Current password is required and must match' });
      }
    }

    const newHash = hashPassword(String(newPassword).trim());
    const nextTv = (Number(partner.token_version ?? 1)) + 1;
    await execute('UPDATE partners SET password_hash = ?, token_version = ? WHERE id = ?', [newHash, nextTv, partner.id]);

    const refreshedToken = isPartnerCaller
      ? signJwt({ id: partner.id, email: partner.email, role: 'partner', referralCode: partner.referral_code, tv: nextTv })
      : undefined;

    res.json({ success: true, token: refreshedToken, message: 'Password updated successfully' });
  } catch (err) {
    console.error('[Partner Password Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Explicit Logout & Session Revocation (Bumps token_version + clears cookies + Clear-Site-Data)
const handleSessionLogout = async (req, res) => {
  try {
    const bearerToken = extractBearerToken(req, null);
    const cookies = parseCookies(req);
    const tokensToRevoke = [
      bearerToken,
      cookies[STAFF_SESSION_COOKIE],
      cookies[PARTNER_SESSION_COOKIE]
    ].filter(Boolean);

    for (const tok of new Set(tokensToRevoke)) {
      const decoded = verifyJwt(tok);
      if (decoded?.id) {
        if (decoded.role === 'partner') {
          await execute('UPDATE partners SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?', [decoded.id]).catch(() => {});
        } else {
          await execute('UPDATE profiles SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?', [decoded.id]).catch(() => {});
        }
      }
    }
  } catch {}
  res.clearCookie(STAFF_SESSION_COOKIE, { path: '/' });
  res.clearCookie(PARTNER_SESSION_COOKIE, { path: '/' });
  res.setHeader('Clear-Site-Data', '"cookies", "storage", "cache"');
  res.json({ success: true, message: 'Session terminated' });
};
app.post('/api/auth/logout', handleSessionLogout);
app.post('/api/auth/partner/logout', handleSessionLogout);

// 8. Partner Current Session
app.get('/api/auth/partner/me', authenticatePartner, async (req, res) => {
  res.json({ success: true, partner: formatPartnerTransport(req.partner) });
});

// ----------------------------------------------------------------------------
// Dedicated Scoped Partner Panel Endpoints (/api/partner/*)
// Enforces tenant isolation: partners only read/mutate their own records.
// ----------------------------------------------------------------------------
app.get('/api/partner/dashboard', authenticatePartner, async (req, res) => {
  const pid = req.user.id;
  const code = req.partner.referral_code;

  const parseJsonFields = (rows) => (rows || []).map((r) => {
    const item = { ...r };
    for (const [k, v] of Object.entries(item)) {
      if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
        try { item[k] = JSON.parse(v); } catch {}
      }
    }
    return item;
  });

  try {
    const [referrals, leads, payouts, eodReports, demoRequests, gametapeReviews, notifications] = await Promise.all([
      query('SELECT * FROM partner_referrals WHERE partner_id = ? AND deleted_at IS NULL ORDER BY created_at DESC', [pid]).then(parseJsonFields),
      query('SELECT * FROM leads WHERE (partner_id = ? OR partner_code = ?) AND deleted_at IS NULL ORDER BY created_at DESC', [pid, code]).then(parseJsonFields),
      query('SELECT * FROM partner_payouts WHERE partner_id = ? AND deleted_at IS NULL ORDER BY created_at DESC', [pid]).then(parseJsonFields),
      query('SELECT * FROM partner_eod_reports WHERE partner_id = ? AND deleted_at IS NULL ORDER BY created_at DESC', [pid]).then(parseJsonFields),
      query('SELECT * FROM demo_booking_requests WHERE partner_id = ? AND deleted_at IS NULL ORDER BY created_at DESC', [pid]).then(parseJsonFields),
      query('SELECT * FROM partner_gametape_reviews WHERE partner_id = ? AND deleted_at IS NULL ORDER BY created_at DESC', [pid]).then(parseJsonFields),
      query(
        "SELECT id, user_id, title, message, notification_type, target_role, is_read, link, created_at FROM notifications WHERE deleted_at IS NULL AND (user_id = ? OR target_role = 'partner') ORDER BY created_at DESC LIMIT 25",
        [pid]
      ).catch(() => [])
    ]);

    res.json({
      success: true,
      storageEngine: 'mysql',
      data: {
        partner: formatPartnerTransport(req.partner),
        referrals,
        leads,
        payouts,
        eodReports,
        demoRequests,
        gametapeReviews,
        notifications
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/partner/profile', authenticatePartner, async (req, res) => {
  const pid = req.user.id;
  const body = req.body || {};

  // Whitelist strictly non-privileged self-editable fields
  const allowed = {};
  if (body.name !== undefined) allowed.name = String(body.name).trim();
  if (body.company !== undefined) allowed.company = body.company || null;
  if (body.phone !== undefined) allowed.phone = body.phone || null;
  if (body.notes !== undefined) allowed.notes = body.notes || null;
  if (body.payoutMethod !== undefined || body.payout_method !== undefined) {
    allowed.payout_method = body.payoutMethod || body.payout_method;
  }
  if (body.payoutDetails !== undefined || body.payout_details !== undefined) {
    allowed.payout_details = body.payoutDetails || body.payout_details;
  }
  if (body.termsAccepted !== undefined || body.terms_accepted !== undefined) {
    allowed.terms_accepted = (body.termsAccepted ?? body.terms_accepted) ? 1 : 0;
  }
  if (body.termsAcceptedAt !== undefined || body.terms_accepted_at !== undefined) {
    allowed.terms_accepted_at = body.termsAcceptedAt || body.terms_accepted_at;
  }
  if (body.termsVersion !== undefined || body.terms_version !== undefined) {
    allowed.terms_version = body.termsVersion || body.terms_version;
  }
  if (body.primaryProductFocus !== undefined || body.primary_product_focus !== undefined) {
    allowed.primary_product_focus = body.primaryProductFocus ?? body.primary_product_focus;
  }
  if (body.secondaryProductFocus !== undefined || body.secondary_product_focus !== undefined) {
    allowed.secondary_product_focus = body.secondaryProductFocus ?? body.secondary_product_focus;
  }
  if (body.sprintGoal !== undefined || body.sprint_goal !== undefined) {
    allowed.sprint_goal = body.sprintGoal ?? body.sprint_goal;
  }

  try {
    const sanitized = await sanitizeAndMapPayload('partners', allowed);
    const cols = Object.keys(sanitized);
    if (cols.length > 0) {
      const sets = cols.map((c) => `\`${c}\` = ?`).join(', ');
      await execute(`UPDATE partners SET ${sets} WHERE id = ?`, [...Object.values(sanitized), pid]);
    }
    res.json({ success: true, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner Profile PUT MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/partner/referrals', authenticatePartner, async (req, res) => {
  const pid = req.user.id;
  const partner = req.partner;
  const body = req.body || {};

  if (!body.clientName && !body.client_name) {
    return res.status(400).json({ success: false, error: 'clientName is required' });
  }

  const clientName = String(body.clientName || body.client_name).trim();
  const company = String(body.company || clientName).trim();
  const leadId = body.leadId || body.lead_id || (crypto.randomUUID ? crypto.randomUUID() : `lead_${crypto.randomBytes(8).toString('hex')}`);
  const refId = body.id || (crypto.randomUUID ? crypto.randomUUID() : `ref_${crypto.randomBytes(8).toString('hex')}`);
  const dealVal = Math.max(0, Number(body.dealValue ?? body.deal_value) || 0);
  const sopStage = body.sopStage || body.sop_stage || 'Prospect Identified';
  const productCategory = body.productCategory || body.product_category || body.projectType || body.project_type || 'AI Automation';

  try {
    // Effective rate resolved server-side from custom rate or partner's monthly collected volume (never single-deal value)
    let commRate = 0.10;
    if (partner.is_custom_rate && Number(partner.custom_commission_rate) > 0) {
      commRate = Number(partner.custom_commission_rate);
    } else {
      const volRows = await query(
        `SELECT COALESCE(SUM(total_paid), 0) AS monthlyCollected FROM partner_referrals
         WHERE partner_id = ? AND deleted_at IS NULL
           AND YEAR(COALESCE(updated_at, created_at)) = YEAR(CURRENT_DATE())
           AND MONTH(COALESCE(updated_at, created_at)) = MONTH(CURRENT_DATE())`,
        [pid]
      );
      const monthlyCollected = Number(volRows?.[0]?.monthlyCollected) || 0;
      commRate = calculatePartnerTierRate(monthlyCollected);
    }

    const leadPayload = {
      id: leadId,
      name: clientName,
      company,
      phone: body.clientPhone || body.client_phone || null,
      email: body.clientEmail || body.client_email || null,
      location: body.city || null,
      interested_service: body.projectType || productCategory,
      estimated_deal_value: dealVal,
      probability: 60,
      source: `Partner Referral (${partner.name} - ${partner.referral_code})`,
      assigned_to: 'Unassigned',
      priority: 'High',
      status: body.dealStatus || body.deal_status || 'NEW',
      sop_stage: sopStage,
      product_category: productCategory,
      budget_range: body.budgetRange || body.budget_range || null,
      partner_id: pid,
      partner_name: partner.name,
      partner_code: partner.referral_code,
      notes: body.notes || `Referred by AGX Partner: ${partner.name}`
    };

    const refPayload = {
      id: refId,
      partner_id: pid,
      lead_id: leadId,
      client_name: clientName,
      client_email: body.clientEmail || body.client_email || null,
      client_phone: body.clientPhone || body.client_phone || null,
      company,
      city: body.city || null,
      project_type: body.projectType || body.project_type || productCategory,
      product_category: productCategory,
      budget_range: body.budgetRange || body.budget_range || null,
      sop_stage: sopStage,
      deal_value: dealVal,
      total_paid: 0,
      cash_collected_amount: 0,
      pending_payment: dealVal,
      deal_status: body.dealStatus || body.deal_status || 'NEW',
      payment_status: 'Pending',
      commission_rate: commRate,
      commission_earned: 0,
      commission_paid: 0,
      notes: body.notes || null
    };

    const sLead = await sanitizeAndMapPayload('leads', leadPayload);
    const lKeys = Object.keys(sLead).map((k) => `\`${k}\``).join(', ');
    await execute(`INSERT INTO leads (${lKeys}) VALUES (${Object.keys(sLead).map(() => '?').join(', ')})`, Object.values(sLead));

    const sRef = await sanitizeAndMapPayload('partner_referrals', refPayload);
    const rKeys = Object.keys(sRef).map((k) => `\`${k}\``).join(', ');
    await execute(`INSERT INTO partner_referrals (${rKeys}) VALUES (${Object.keys(sRef).map(() => '?').join(', ')})`, Object.values(sRef));

    await createInternalNotification({
      title: 'New Partner Prospect Submitted 🚀',
      message: `${partner.name} registered ${clientName} (${company}) for ${productCategory}.`,
      type: 'info',
      link: 'partners'
    });

    res.status(201).json({ success: true, lead: leadPayload, referral: refPayload, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner Referral POST MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/partner/referrals/:id', authenticatePartner, async (req, res) => {
  const { id } = req.params;
  const pid = req.user.id;
  const body = req.body || {};

  try {
    const rows = await query('SELECT * FROM partner_referrals WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    const existing = rows?.[0] || null;
    if (!existing) return res.status(404).json({ success: false, error: 'Referral not found' });
    if (existing.partner_id !== pid) return res.status(403).json({ success: false, error: 'Forbidden' });

    // Operational fields only — Corporate Finance governs cash_collected, total_paid & commissions
    const refUpdates = {};
    const mapField = (camel, snake) => {
      if (body[camel] !== undefined) refUpdates[snake] = body[camel];
      else if (body[snake] !== undefined) refUpdates[snake] = body[snake];
    };
    mapField('clientName', 'client_name');
    mapField('clientEmail', 'client_email');
    mapField('clientPhone', 'client_phone');
    mapField('company', 'company');
    mapField('city', 'city');
    mapField('projectType', 'project_type');
    mapField('productCategory', 'product_category');
    mapField('budgetRange', 'budget_range');
    mapField('sopStage', 'sop_stage');
    mapField('problemIdentified', 'problem_identified');
    mapField('currentProcess', 'current_process');
    mapField('nextAction', 'next_action');
    mapField('nextFollowUpDate', 'next_follow_up_date');
    mapField('followUpCadenceDay', 'follow_up_cadence_day');
    mapField('qualification', 'qualification');
    mapField('demoRequestId', 'demo_request_id');
    mapField('demoScheduledAt', 'demo_scheduled_at');
    mapField('dealStatus', 'deal_status');
    mapField('notes', 'notes');

    // Allow dealValue update only before corporate conversion/payments
    if ((body.dealValue !== undefined || body.deal_value !== undefined) && Number(existing.total_paid || 0) === 0) {
      const dv = Math.max(0, Number(body.dealValue ?? body.deal_value) || 0);
      refUpdates.deal_value = dv;
      refUpdates.pending_payment = dv;
    }

    // Handle structured UTR Payment Claim submission
    if (body.utrSubmission && typeof body.utrSubmission === 'object') {
      let existingUtrs = [];
      try {
        existingUtrs = Array.isArray(existing.utr_submissions)
          ? existing.utr_submissions
          : (existing.utr_submissions ? JSON.parse(existing.utr_submissions) : []);
      } catch { existingUtrs = []; }

      const claim = {
        id: crypto.randomUUID ? crypto.randomUUID() : `utr_${crypto.randomBytes(6).toString('hex')}`,
        amount: Number(body.utrSubmission.amount) || 0,
        utrNumber: String(body.utrSubmission.utrNumber || '').trim(),
        paymentDate: body.utrSubmission.paymentDate || new Date().toISOString().split('T')[0],
        notes: body.utrSubmission.notes || '',
        reportedBy: req.partner.name,
        reportedAt: new Date().toISOString(),
        status: 'Pending Verification'
      };
      refUpdates.utr_submissions = [claim, ...existingUtrs];

      await createInternalNotification({
        title: 'Client Payment Claimed (UTR) 💸',
        message: `${req.partner.name} reported ₹${claim.amount.toLocaleString('en-IN')} from ${existing.client_name} (UTR: ${claim.utrNumber}). Verify in Partners/Finance.`,
        type: 'urgent',
        link: 'partners'
      });
    }

    const sRef = await sanitizeAndMapPayload('partner_referrals', refUpdates);
    const cols = Object.keys(sRef);
    if (cols.length > 0) {
      await execute(
        `UPDATE partner_referrals SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`,
        [...Object.values(sRef), id]
      );
    }

    // Two-way sync back to linked CRM Lead
    const linkedLeadId = existing.lead_id;
    if (linkedLeadId) {
      const leadSync = {};
      if (refUpdates.client_name !== undefined) leadSync.name = refUpdates.client_name;
      if (refUpdates.company !== undefined) leadSync.company = refUpdates.company;
      if (refUpdates.client_phone !== undefined) leadSync.phone = refUpdates.client_phone;
      if (refUpdates.client_email !== undefined) leadSync.email = refUpdates.client_email;
      if (refUpdates.city !== undefined) leadSync.location = refUpdates.city;
      if (refUpdates.product_category !== undefined) {
        leadSync.product_category = refUpdates.product_category;
        leadSync.interested_service = refUpdates.product_category;
      }
      if (refUpdates.budget_range !== undefined) leadSync.budget_range = refUpdates.budget_range;
      if (refUpdates.sop_stage !== undefined) leadSync.sop_stage = refUpdates.sop_stage;
      if (refUpdates.qualification !== undefined) leadSync.qualification = refUpdates.qualification;
      if (refUpdates.problem_identified !== undefined) leadSync.problem_identified = refUpdates.problem_identified;
      if (refUpdates.current_process !== undefined) leadSync.current_process = refUpdates.current_process;
      if (refUpdates.deal_value !== undefined) leadSync.estimated_deal_value = refUpdates.deal_value;
      if (refUpdates.deal_status !== undefined && ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL SENT', 'NEGOTIATION', 'WON', 'LOST'].includes(refUpdates.deal_status)) {
        leadSync.status = refUpdates.deal_status;
      }
      if (refUpdates.notes !== undefined) leadSync.notes = refUpdates.notes;

      if (Object.keys(leadSync).length > 0) {
        const sLead = await sanitizeAndMapPayload('leads', leadSync);
        const lCols = Object.keys(sLead);
        if (lCols.length > 0) {
          await execute(
            `UPDATE leads SET ${lCols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`,
            [...Object.values(sLead), linkedLeadId]
          );
        }
      }
    }

    res.json({ success: true, id, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner Referral PUT MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/partner/referrals/:id', authenticatePartner, async (req, res) => {
  const { id } = req.params;
  const pid = req.user.id;
  try {
    const rows = await query('SELECT * FROM partner_referrals WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    const existing = rows?.[0] || null;
    if (!existing) return res.status(404).json({ success: false, error: 'Referral not found' });
    if (existing.partner_id !== pid) return res.status(403).json({ success: false, error: 'Forbidden' });

    await execute('UPDATE partner_referrals SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
    res.json({ success: true, id, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner Referral DELETE MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/partner/eod-reports', authenticatePartner, async (req, res) => {
  const pid = req.user.id;
  const body = req.body || {};
  const id = body.id || (crypto.randomUUID ? crypto.randomUUID() : `eod_${crypto.randomBytes(8).toString('hex')}`);

  const record = {
    id,
    partner_id: pid,
    partner_name: req.partner.name,
    date: body.date || new Date().toISOString().split('T')[0],
    city: body.city || null,
    primary_category: body.primary_category || body.primaryCategory || 'AI Automation',
    secondary_category: body.secondary_category || body.secondaryCategory || null,
    metrics: body.metrics || {},
    observations: body.observations || {},
    submitted_at: body.submitted_at || body.submittedAt || new Date().toISOString(),
    reviewed_by_admin: 0
  };

  try {
    const sEod = await sanitizeAndMapPayload('partner_eod_reports', record);
    const cols = Object.keys(sEod).map((c) => `\`${c}\``).join(', ');
    await execute(
      `INSERT INTO partner_eod_reports (${cols}) VALUES (${Object.keys(sEod).map(() => '?').join(', ')})`,
      Object.values(sEod)
    );
    await createInternalNotification({
      title: 'Partner Daily EOD Report Submitted 📊',
      message: `${req.partner.name} submitted their daily prospecting report for ${record.date}.`,
      type: 'info',
      link: 'partners'
    });
    res.status(201).json({ success: true, id, data: record, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner EOD POST MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/partner/eod-reports/:id', authenticatePartner, async (req, res) => {
  const { id } = req.params;
  const pid = req.user.id;
  const body = req.body || {};

  try {
    const rows = await query('SELECT * FROM partner_eod_reports WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    const existing = rows?.[0] || null;
    if (!existing) return res.status(404).json({ success: false, error: 'EOD report not found' });
    if ((existing.partner_id || existing.partnerId) !== pid) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const updates = {
      city: body.city !== undefined ? (body.city || null) : existing.city,
      primary_category: body.primary_category || body.primaryCategory || existing.primary_category,
      secondary_category: body.secondary_category !== undefined || body.secondaryCategory !== undefined
        ? (body.secondary_category ?? body.secondaryCategory ?? null)
        : existing.secondary_category,
      metrics: body.metrics ?? existing.metrics ?? {},
      observations: body.observations ?? existing.observations ?? {},
      submitted_at: body.submitted_at || body.submittedAt || new Date().toISOString()
    };

    const sEod = await sanitizeAndMapPayload('partner_eod_reports', updates);
    const cols = Object.keys(sEod);
    if (cols.length > 0) {
      await execute(
        `UPDATE partner_eod_reports SET ${cols.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ? AND partner_id = ?`,
        [...Object.values(sEod), id, pid]
      );
    }
    res.json({ success: true, id, data: { ...existing, ...updates }, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner EOD PUT MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/partner/demo-requests', authenticatePartner, async (req, res) => {
  const pid = req.user.id;
  const body = req.body || {};
  const id = body.id || (crypto.randomUUID ? crypto.randomUUID() : `demo_${crypto.randomBytes(8).toString('hex')}`);

  const record = {
    id,
    partner_id: pid,
    partner_name: req.partner.name,
    referral_id: body.referralId || body.referral_id || null,
    client_name: body.clientName || body.client_name || 'Prospect',
    company: body.company || body.clientName || 'Prospect Co.',
    phone: body.phone || null,
    city: body.city || null,
    product: body.product || 'Custom AI Automation',
    current_process: body.currentProcess || body.current_process || null,
    identified_problem: body.identifiedProblem || body.identified_problem || null,
    attendees: body.attendees || null,
    slot_preference_1: body.slotPreference1 || body.slot_preference_1 || null,
    slot_preference_2: body.slotPreference2 || body.slot_preference_2 || null,
    status: 'Requested'
  };

  try {
    const sDemo = await sanitizeAndMapPayload('demo_booking_requests', record);
    const cols = Object.keys(sDemo).map((c) => `\`${c}\``).join(', ');
    await execute(
      `INSERT INTO demo_booking_requests (${cols}) VALUES (${Object.keys(sDemo).map(() => '?').join(', ')})`,
      Object.values(sDemo)
    );

    if (record.referral_id) {
      const scheduledAt = record.slot_preference_1 || new Date().toISOString();
      await execute(
        "UPDATE partner_referrals SET demo_request_id = ?, demo_scheduled_at = ?, sop_stage = 'Demo Scheduled', deal_status = 'QUALIFIED' WHERE id = ? AND partner_id = ?",
        [id, scheduledAt, record.referral_id, pid]
      );
      const refRows = await query('SELECT lead_id FROM partner_referrals WHERE id = ? LIMIT 1', [record.referral_id]);
      const linkedLeadId = refRows?.[0]?.lead_id;
      if (linkedLeadId) {
        await execute(
          "UPDATE leads SET sop_stage = 'Demo Scheduled', status = 'QUALIFIED' WHERE id = ?",
          [linkedLeadId]
        );
      }
    }

    await createInternalNotification({
      title: 'Technical Demo Handoff Requested 📅',
      message: `${req.partner.name} requested a technical demo for ${record.client_name} (${record.company}).`,
      type: 'urgent',
      link: 'partners'
    });

    res.status(201).json({ success: true, id, data: record, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner Demo Request POST MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/partner/payouts', authenticatePartner, async (req, res) => {
  const pid = req.user.id;
  const partner = req.partner;
  const body = req.body || {};
  const amount = Math.round(Number(body.amount) || 0);

  let payoutDetails = partner.payout_details;
  if (typeof payoutDetails === 'string') {
    try { payoutDetails = JSON.parse(payoutDetails); } catch { payoutDetails = {}; }
  }
  const termsAccepted = Boolean(partner.terms_accepted || payoutDetails?.termsAccepted);
  if (!termsAccepted) {
    return res.status(400).json({ success: false, error: 'You must accept the Partner Agreement Terms before requesting a payout.' });
  }

  const pan = String(body.panTaxId || body.pan_tax_id || payoutDetails?.panTaxId || '').trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
    return res.status(400).json({ success: false, error: 'Valid 10-character Indian PAN is required before commission withdrawal (TDS Sec 194H).' });
  }

  const MIN_PAYOUT_INR = 1000;
  if (amount <= 0) {
    return res.status(400).json({ success: false, error: 'Payout amount must be greater than zero' });
  }
  if (amount < MIN_PAYOUT_INR) {
    return res.status(400).json({
      success: false,
      error: `Minimum payout withdrawal threshold is ₹${MIN_PAYOUT_INR.toLocaleString('en-IN')}.`
    });
  }

  try {
    const id = crypto.randomUUID ? crypto.randomUUID() : `pay_${crypto.randomBytes(8).toString('hex')}`;
    const tdsRate = 0.05;
    const tdsAmount = Math.round(amount * tdsRate);
    const netDisbursed = Math.max(0, amount - tdsAmount);
    const voucherNumber = `VCH-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

    const record = {
      id,
      partner_id: pid,
      amount,
      payout_date: body.payoutDate || body.payout_date || new Date().toISOString().split('T')[0],
      payment_method: body.paymentMethod || body.payment_method || partner.payout_method || 'UPI',
      transaction_ref: body.transactionRef || null,
      status: 'Pending',
      tds_rate: tdsRate,
      tds_amount: tdsAmount,
      net_disbursed: netDisbursed,
      voucher_number: voucherNumber,
      pan_tax_id: pan,
      notes: body.notes || `Partner portal withdrawal request (PAN: ${pan})`
    };

    const sPay = await sanitizeAndMapPayload('partner_payouts', record);
    const cols = Object.keys(sPay).map((c) => `\`${c}\``).join(', ');
    const vals = Object.values(sPay);

    await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      // Lock partner row to prevent concurrent double-spend race conditions
      const lockedPartners = await txQuery('SELECT id FROM partners WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [pid]);
      if (!lockedPartners || lockedPartners.length === 0) {
        const err = new Error('Partner account not found');
        err.statusCode = 404;
        throw err;
      }

      const earnedRows = await txQuery(
        'SELECT COALESCE(SUM(commission_earned), 0) AS totalEarned FROM partner_referrals WHERE partner_id = ? AND deleted_at IS NULL',
        [pid]
      );
      const reservedRows = await txQuery(
        "SELECT COALESCE(SUM(amount), 0) AS reserved FROM partner_payouts WHERE partner_id = ? AND deleted_at IS NULL AND status IN ('Completed', 'Paid', 'Pending')",
        [pid]
      );
      const availableBalance = Math.max(0, (Number(earnedRows?.[0]?.totalEarned) || 0) - (Number(reservedRows?.[0]?.reserved) || 0));

      if (amount > availableBalance) {
        const err = new Error(`Requested payout (₹${amount.toLocaleString('en-IN')}) exceeds available unlocked balance (₹${availableBalance.toLocaleString('en-IN')}).`);
        err.statusCode = 400;
        throw err;
      }

      await txExec(
        `INSERT INTO partner_payouts (${cols}) VALUES (${Object.keys(sPay).map(() => '?').join(', ')})`,
        vals
      );
      await reconcilePartnerWallet({ partnerId: pid, query: txQuery, execute: txExec });
    });

    await writeServerAuditLog({
      userName: partner.name,
      userRole: 'Partner',
      actionType: 'CREATE',
      entityType: 'Partner',
      entityId: id,
      description: `Partner withdrawal request ₹${amount.toLocaleString('en-IN')} (Net after 5% TDS: ₹${netDisbursed.toLocaleString('en-IN')})`
    });

    await createInternalNotification({
      title: 'Partner Payout Request Submitted 💰',
      message: `${partner.name} requested a ₹${amount.toLocaleString('en-IN')} commission payout (Net after 5% TDS: ₹${netDisbursed.toLocaleString('en-IN')}).`,
      type: 'urgent',
      targetRole: 'partners',
      link: 'partners'
    });
    res.status(201).json({ success: true, id, data: record, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner Payout POST MySQL Error]', err.message);
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Client Portal Public Token Access & Scoped Ticket Endpoints (/api/portal/:token)
// ----------------------------------------------------------------------------
app.get('/api/portal/:token', async (req, res) => {
  const { token } = req.params;
  if (!token || !token.trim()) return res.status(400).json({ success: false, error: 'Token is required' });
  try {
    const project = await findProjectByPortalToken(token);
    if (!project) {
      return res.status(404).json({ success: false, error: 'Project not found for this token' });
    }
    if (project.disabled) {
      return res.status(403).json({ success: false, error: 'Client Portal access is currently disabled for this project' });
    }

    for (const [k, v] of Object.entries(project)) {
      if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
        try { project[k] = JSON.parse(v); } catch {}
      }
    }

    let client = null;
    const clientId = project.client_id || project.clientId;
    if (clientId) {
      const clientRows = await query('SELECT * FROM clients WHERE id = ? AND deleted_at IS NULL LIMIT 1', [clientId]);
      client = clientRows?.[0] || null;
    }

    const msValidCols = await getValidTableColumns('project_milestones');
    const hasMsDeleted = msValidCols ? msValidCols.has('deleted_at') : false;
    const orderCol = msValidCols?.has('sort_order')
      ? 'sort_order'
      : (msValidCols?.has('order_index') ? 'order_index' : 'created_at');
    const msQuery = hasMsDeleted
      ? `SELECT * FROM \`project_milestones\` WHERE project_id = ? AND deleted_at IS NULL ORDER BY \`${orderCol}\` ASC`
      : `SELECT * FROM \`project_milestones\` WHERE project_id = ? ORDER BY \`${orderCol}\` ASC`;
    const milestones = await query(msQuery, [project.id]);

    const invoices = await query(
      "SELECT * FROM invoices WHERE (project_id = ? OR client_id = ?) AND deleted_at IS NULL AND LOWER(status) != 'draft' ORDER BY issue_date DESC",
      [project.id, clientId]
    );

    const rawIssues = await query(
      'SELECT * FROM project_issues WHERE project_id = ? AND deleted_at IS NULL ORDER BY created_at DESC',
      [project.id]
    );
    const issues = (rawIssues || []).map((iss) => {
      const copy = { ...iss };
      if (typeof copy.attachments === 'string') {
        try { copy.attachments = JSON.parse(copy.attachments); } catch { copy.attachments = []; }
      }
      return copy;
    });

    const documents = await query(
      'SELECT * FROM documents WHERE (project_id = ? OR client_id = ?) AND deleted_at IS NULL ORDER BY created_at DESC',
      [project.id, clientId]
    );

    const rawPortalAgreements = await query(
      'SELECT * FROM agreements WHERE (project_id = ? OR client_id = ?) AND deleted_at IS NULL ORDER BY created_at DESC',
      [project.id, clientId]
    );
    const portalAgreements = (rawPortalAgreements || []).map((a) => parseDbJsonFields(sanitizeRowForTransport('agreements', a)));
    const portalAgrIds = portalAgreements.map((a) => a.id).filter(Boolean);
    let portalAgreementSigners = [];
    if (portalAgrIds.length > 0) {
      const placeholders = portalAgrIds.map(() => '?').join(', ');
      const rawS = await query(
        `SELECT id, agreement_id, role_id, role_name, signer_order, name, email, company, status,
                CASE WHEN role_id = 'agx' THEN '' ELSE signing_token END AS signing_token,
                signature_data, signature_type, field_values_json, viewed_at, signed_at, declined_at, created_at
         FROM agreement_signers
         WHERE agreement_id IN (${placeholders}) AND deleted_at IS NULL
         ORDER BY signer_order ASC`,
        portalAgrIds
      );
      portalAgreementSigners = (rawS || []).map((s) => parseDbJsonFields(s));
    }

    res.json({
      success: true,
      data: {
        project,
        client,
        milestones: milestones || [],
        invoices: invoices || [],
        issues: issues || [],
        documents: documents || [],
        agreements: portalAgreements,
        agreementSigners: portalAgreementSigners
      }
    });
  } catch (err) {
    console.error('[Portal Endpoint Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/portal/:token/issues', async (req, res) => {
  try {
    const project = await findProjectByPortalToken(req.params.token);
    if (!project) return res.status(404).json({ success: false, error: 'Project portal token not found' });
    if (project.disabled) return res.status(403).json({ success: false, error: 'Client Portal is disabled for this project' });

    const body = req.body || {};
    if (!body.title || !body.description || !body.reporterName || !body.reporterEmail) {
      return res.status(400).json({ success: false, error: 'title, description, reporterName, and reporterEmail are required' });
    }

    const id = crypto.randomUUID ? crypto.randomUUID() : `iss_${crypto.randomBytes(8).toString('hex')}`;
    const ticketNumber = body.ticketNumber || `ISSUE-${Math.floor(100 + Math.random() * 900)}`;

    const record = {
      id,
      project_id: project.id,
      project_name: project.name,
      client_id: project.client_id || null,
      client_name: project.client_name || null,
      ticket_number: ticketNumber,
      title: String(body.title).trim(),
      description: String(body.description).trim(),
      issue_type: body.issueType || body.issue_type || 'Bug',
      priority: body.priority || 'Medium',
      status: 'REPORTED',
      reporter_name: String(body.reporterName).trim(),
      reporter_email: String(body.reporterEmail).trim(),
      reporter_phone: body.reporterPhone || null,
      attachments: Array.isArray(body.attachments) ? body.attachments : []
    };

    const sIss = await sanitizeAndMapPayload('project_issues', record);
    const cols = Object.keys(sIss).map((c) => `\`${c}\``).join(', ');
    await execute(
      `INSERT INTO project_issues (${cols}) VALUES (${Object.keys(sIss).map(() => '?').join(', ')})`,
      Object.values(sIss)
    );
    await createInternalNotification({
      title: `New QA Ticket ${ticketNumber} 🛠️`,
      message: `${record.reporter_name} reported "${record.title}" on ${project.name}.`,
      type: 'urgent',
      link: 'issues'
    });
    return res.status(201).json({ success: true, id, data: record, mysqlPersisted: true });
  } catch (err) {
    console.error('[Portal Issue POST MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/portal/:token/issues/:issueId', async (req, res) => {
  try {
    const project = await findProjectByPortalToken(req.params.token);
    if (!project) return res.status(404).json({ success: false, error: 'Project portal token not found' });
    if (project.disabled) return res.status(403).json({ success: false, error: 'Client Portal is disabled for this project' });

    const { issueId } = req.params;
    const body = req.body || {};

    const rows = await query('SELECT * FROM project_issues WHERE id = ? AND deleted_at IS NULL LIMIT 1', [issueId]);
    const existing = rows?.[0] || null;
    if (!existing) return res.status(404).json({ success: false, error: 'Ticket not found' });
    if ((existing.project_id || existing.projectId) !== project.id) {
      return res.status(403).json({ success: false, error: 'Forbidden: Ticket does not belong to this project portal' });
    }

    const allowedStatus = body.status === 'CLOSED' || body.status === 'REPORTED' ? body.status : existing.status;
    const resolutionNotes = body.resolutionNotes ?? body.resolution_notes ?? null;

    await execute(
      'UPDATE project_issues SET status = ?, resolution_notes = COALESCE(?, resolution_notes) WHERE id = ? AND project_id = ?',
      [allowedStatus, resolutionNotes, issueId, project.id]
    );
    if (allowedStatus === 'REPORTED') {
      await createInternalNotification({
        title: `Client Reopened Ticket ${existing.ticket_number} ⚠️`,
        message: `Client reopened "${existing.title}" on ${project.name}.`,
        type: 'urgent',
        link: 'issues'
      });
    }
    const updatedRows = await query('SELECT * FROM project_issues WHERE id = ? LIMIT 1', [issueId]);
    return res.json({ success: true, id: issueId, data: updatedRows?.[0] || { ...existing, status: allowedStatus }, mysqlPersisted: true });
  } catch (err) {
    console.error('[Portal Issue PUT MySQL Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Protected Admin CRM Helper Endpoints (Vault Verification, Notifications, Batch)
// ----------------------------------------------------------------------------
app.use('/api/crm', authenticateStaff);

// Register SSE delta stream + Company Settings + Trash + Transactional Batch API
crmEventHub.registerSseRoute(app, authenticateStaff);
registerCrmExtensionRoutes({
  app,
  query,
  execute,
  withTransaction,
  TABLE_PERMISSION_MAP,
  hasModuleActionPermission,
  getPartnershipScope,
  isRowVisibleToPartnership,
  getValidTableColumns,
  sanitizeAndMapPayload,
  writeServerAuditLog,
  broadcastEvent: crmEventHub.broadcast
});

const requireCrmModuleAccess = (moduleKey, reqMethod = 'GET') => (req, res, next) => {
  if (!req.user) return res.status(401).json({ success: false, error: 'Unauthorized' });
  if (req.user.role === 'Super Admin') return next();

  const upperMethod = String(reqMethod || req.method || 'GET').toUpperCase();

  // Reference reads needed by operational roles (e.g. Project Managers looking up client names)
  if (upperMethod === 'GET' && moduleKey === 'clients' && (hasModuleActionPermission(req.user, 'projects', 'view') || hasModuleActionPermission(req.user, 'finance', 'view'))) {
    return next();
  }
  if (upperMethod === 'GET' && moduleKey === 'partners' && req.user.role !== 'Partnership' && (hasModuleActionPermission(req.user, 'leads', 'view') || hasModuleActionPermission(req.user, 'finance', 'view'))) {
    return next();
  }
  if (moduleKey === 'notifications') return next();

  // Any authenticated staff user can write audit logs for actions they are permitted to perform
  if (moduleKey === 'audit' && upperMethod === 'POST') return next();

  // Sales roles (leads/clients) can view, create, and update quotations (never DELETE) directly from LeadsView & ClientsView
  if (
    moduleKey === 'finance' &&
    upperMethod !== 'DELETE' &&
    /\/quotations(\/|$|\?)/.test(req.originalUrl || '') &&
    (hasModuleActionPermission(req.user, 'leads', upperMethod) || hasModuleActionPermission(req.user, 'clients', upperMethod))
  ) {
    return next();
  }

  if (!hasModuleActionPermission(req.user, moduleKey, upperMethod)) {
    return res.status(403).json({
      success: false,
      error: `Forbidden: Your role (${req.user.role}) lacks "${moduleKey}" (${upperMethod}) permission`
    });
  }
  next();
};

// Vault PIN / Re-authentication Verification (rate limited + audit logged)
app.post('/api/crm/vault/verify', requireCrmModuleAccess('vault', 'POST'), async (req, res) => {
  const { passcode } = req.body || {};
  if (!passcode || !String(passcode).trim()) {
    return res.status(400).json({ success: false, error: 'Authorization passcode is required' });
  }

  const clientIp = authRateLimiter.getClientIp(req);
  const rateKey = `vault:${clientIp}:${req.user.id}`;
  const rlState = authRateLimiter.check(rateKey);
  if (rlState.blocked) {
    res.setHeader('Retry-After', String(rlState.retryAfterSec));
    return res.status(429).json({
      success: false,
      error: 'Too many failed Vault unlock attempts. Please wait a few minutes.',
      retryAfterSeconds: rlState.retryAfterSec
    });
  }

  const entered = String(passcode).trim();
  const envVaultPin = (process.env.VAULT_PIN || '').trim();
  const matchesUserPass = req.user.password_hash ? verifyPassword(entered, req.user.password_hash) : false;
  const matchesVaultPin = envVaultPin ? (entered === envVaultPin) : false;

  if (!matchesUserPass && !matchesVaultPin) {
    authRateLimiter.consume(rateKey);
    await writeServerAuditLog({
      userName: req.user.fullName,
      userRole: req.user.role,
      actionType: 'LOGIN_FAILED',
      entityType: 'Vault',
      entityId: req.user.id,
      description: `Failed Credentials Vault unlock attempt by ${req.user.email} from ${clientIp}`
    });
    return res.status(401).json({ success: false, error: 'Incorrect authorization password or Vault PIN' });
  }

  authRateLimiter.reset(rateKey);
  const vaultToken = signJwt({ sub: req.user.id, scope: 'vault' }, 5 * 60);
  res.json({ success: true, vaultToken, expiresInSeconds: 300 });
});

// Secure Vault Secret Decryption Endpoint
app.post('/api/crm/credentials/:id/reveal', requireCrmModuleAccess('vault', 'POST'), async (req, res) => {
  const vaultTokenHeader = req.headers['x-vault-token'] || req.body?.vaultToken;
  const decodedVault = verifyJwt(vaultTokenHeader ? String(vaultTokenHeader) : '');
  if (!decodedVault || decodedVault.scope !== 'vault' || decodedVault.sub !== req.user.id) {
    return res.status(403).json({ success: false, error: 'Vault unlock session required or expired' });
  }

  const { id } = req.params;
  let cred = null;
  try {
    const rows = await query('SELECT * FROM credentials_vault WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    cred = rows?.[0] || null;
  } catch (dbErr) {
    return res.status(500).json({ success: false, error: dbErr.message });
  }
  if (!cred) return res.status(404).json({ success: false, error: 'Credential not found' });

  let accessRoles = cred.access_roles || [];
  if (typeof accessRoles === 'string') {
    try { accessRoles = JSON.parse(accessRoles); } catch { accessRoles = []; }
  }
  if (req.user.role !== 'Super Admin' && Array.isArray(accessRoles) && accessRoles.length > 0 && !accessRoles.includes(req.user.role)) {
    return res.status(403).json({ success: false, error: 'Forbidden: Your role is not listed on this credential ACL' });
  }

  try {
    const password = cred.password_encrypted ? decryptVaultSecret(cred.password_encrypted) : '';
    const apiKey = cred.api_key_encrypted ? decryptVaultSecret(cred.api_key_encrypted) : '';
    await writeServerAuditLog({
      userName: req.user.fullName,
      userRole: req.user.role,
      actionType: 'REVEAL_SECRET',
      entityType: 'Credential',
      entityId: cred.id,
      description: `Decrypted vault secret for platform "${cred.platform_name}"`
    });
    res.json({ success: true, password, apiKey });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to decrypt stored secret' });
  }
});

// Scoped Notifications Retrieval & Per-User Read Status
app.get('/api/crm/notifications', async (req, res) => {
  try {
    const scoped = await fetchScopedNotificationsForUser(req.user);
    const parsed = scoped.map((r) => parseDbJsonFields(r));
    res.json({ success: true, count: parsed.length, data: parsed, storageEngine: 'mysql' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Mark All Visible Notifications Read for Current User Only
app.put('/api/crm/notifications/all/read', async (req, res) => {
  try {
    await execute(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0 AND deleted_at IS NULL',
      [req.user.id]
    );
    const visibleBroadcasts = (await fetchScopedNotificationsForUser(req.user))
      .filter((n) => !n.user_id && !n.is_read);
    for (const n of visibleBroadcasts) {
      await execute(
        'INSERT IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)',
        [n.id, req.user.id]
      ).catch(() => {});
    }
    res.json({ success: true, message: 'All visible notifications marked as read for your account', mysqlPersisted: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Mark Single Notification Read for Current User Only
app.put('/api/crm/notifications/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const rows = await query('SELECT * FROM notifications WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    const notif = rows?.[0];
    if (!notif) {
      return res.status(404).json({ success: false, error: 'Notification not found' });
    }
    if (notif.user_id) {
      if (notif.user_id !== req.user.id && req.user.role !== 'Super Admin') {
        return res.status(403).json({ success: false, error: 'Forbidden' });
      }
      await execute('UPDATE notifications SET is_read = 1 WHERE id = ?', [id]);
    } else {
      if (!canUserSeeBroadcastNotification(req.user, notif.target_role)) {
        return res.status(403).json({ success: false, error: 'Forbidden' });
      }
      await execute(
        'INSERT IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)',
        [id, req.user.id]
      ).catch(async () => {
        await execute('UPDATE notifications SET is_read = 1 WHERE id = ?', [id]);
      });
    }
    res.json({ success: true, id, data: { ...notif, is_read: 1 }, mysqlPersisted: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Staff Reject / Cancel Partner Payout Request (releases reserved wallet balance)
app.post('/api/crm/partner_payouts/:id/reject', requireCrmModuleAccess('partners', 'PUT'), async (req, res) => {
  const { id } = req.params;
  const reason = String(req.body?.reason || req.body?.notes || 'Rejected during finance verification').trim();
  try {
    const updated = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      const rows = await txQuery('SELECT * FROM partner_payouts WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [id]);
      const payout = rows?.[0];
      if (!payout) {
        const err = new Error('Payout request not found');
        err.statusCode = 404;
        throw err;
      }
      if (['Completed', 'Paid'].includes(payout.status)) {
        const err = new Error('Completed payouts cannot be rejected. Issue an adjustment instead.');
        err.statusCode = 400;
        throw err;
      }
      const nextNotes = payout.notes ? `${payout.notes}\n[Rejected: ${reason}]` : `Rejected: ${reason}`;
      await txExec("UPDATE partner_payouts SET status = 'Rejected', notes = ? WHERE id = ?", [nextNotes, id]);
      await reconcilePartnerWallet({ partnerId: payout.partner_id, query: txQuery, execute: txExec });
      const refreshed = await txQuery('SELECT * FROM partner_payouts WHERE id = ? LIMIT 1', [id]);
      return refreshed?.[0] || { ...payout, status: 'Rejected', notes: nextNotes };
    });

    await writeServerAuditLog({
      userName: req.user.fullName,
      userRole: req.user.role,
      actionType: 'UPDATE',
      entityType: 'Partner',
      entityId: id,
      description: `Rejected partner payout ₹${Number(updated.amount || 0).toLocaleString('en-IN')}. Reason: ${reason}`
    });
    res.json({ success: true, id, data: parseDbJsonFields(updated), mysqlPersisted: true });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

// Staff Verify / Reject Partner UTR Payment Claim (writes real settled payment row + reconciles commission)
app.post('/api/crm/partner_referrals/:id/verify-utr', requireCrmModuleAccess('partners', 'PUT'), async (req, res) => {
  const { id: referralId } = req.params;
  const { utrId, utrNumber, amount, paymentDate, approve, paymentId, invoiceId } = req.body || {};
  const isApproved = Boolean(approve);
  try {
    const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
    const outcome = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      const refRows = await txQuery('SELECT * FROM partner_referrals WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [referralId]);
      const ref = refRows?.[0];
      if (!ref) {
        const err = new Error('Partner referral not found');
        err.statusCode = 404;
        throw err;
      }
      if (scope && !isRowVisibleToPartnership('partner_referrals', ref, scope)) {
        const err = new Error('Forbidden: Outside your assigned partnership scope');
        err.statusCode = 403;
        throw err;
      }

      let subs = ref.utr_submissions || [];
      if (typeof subs === 'string') {
        try { subs = JSON.parse(subs); } catch { subs = []; }
      }
      if (!Array.isArray(subs)) subs = [];

      const targetSub = subs.find((s) => (utrId && s.id === utrId) || (utrNumber && s.utrNumber === utrNumber));
      if (targetSub && targetSub.status !== 'Pending Verification') {
        return {
          alreadyProcessed: true,
          referral: parseDbJsonFields(sanitizeRowForTransport('partner_referrals', ref)),
          payment: null
        };
      }

      const nowIso = new Date().toISOString();
      const updatedSubs = subs.map((s) => {
        if ((utrId && s.id === utrId) || (!utrId && utrNumber && s.utrNumber === utrNumber)) {
          return {
            ...s,
            status: isApproved ? 'Verified' : 'Rejected',
            verifiedBy: req.user.fullName,
            verifiedAt: nowIso
          };
        }
        return s;
      });

      const claimAmount = Math.round(Number(amount ?? targetSub?.amount) || 0);
      const claimUtr = String(utrNumber || targetSub?.utrNumber || '').trim();
      const claimDate = String(paymentDate || targetSub?.paymentDate || nowIso.split('T')[0]).slice(0, 10);

      await txExec(
        'UPDATE partner_referrals SET utr_submissions = ? WHERE id = ?',
        [JSON.stringify(updatedSubs), referralId]
      );

      let insertedPaymentId = null;
      if (isApproved) {
        if (claimAmount <= 0) {
          const err = new Error('Verified payment amount must be greater than zero');
          err.statusCode = 400;
          throw err;
        }

        let targetInvoiceId = invoiceId || null;
        if (!targetInvoiceId && (ref.project_id || ref.client_id)) {
          const invRows = await txQuery(
            `SELECT id FROM invoices
             WHERE deleted_at IS NULL AND status != 'Paid'
               AND ((? IS NOT NULL AND project_id = ?) OR (? IS NOT NULL AND client_id = ?))
             ORDER BY issue_date ASC LIMIT 1`,
            [ref.project_id || null, ref.project_id || null, ref.client_id || null, ref.client_id || null]
          );
          targetInvoiceId = invRows?.[0]?.id || null;
        }

        insertedPaymentId = paymentId || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
        await insertRowInTx(txExec, 'payments', {
          id: insertedPaymentId,
          invoice_id: targetInvoiceId,
          client_id: ref.client_id || null,
          project_id: ref.project_id || null,
          amount: claimAmount,
          payment_date: claimDate,
          payment_method: 'Bank Transfer',
          transaction_id: claimUtr || `UTR-${Date.now().toString().slice(-6)}`,
          status: 'Paid',
          notes: `Verified partner UTR claim (${claimUtr}) for ${ref.client_name || ref.company || referralId}`
        });

        await txExec(
          "UPDATE partner_referrals SET deal_status = 'WON', sop_stage = 'Won — Advance Received' WHERE id = ?",
          [referralId]
        );
        if (ref.lead_id) {
          await txExec(
            "UPDATE leads SET status = 'WON', sop_stage = 'Won — Advance Received', probability = 100 WHERE id = ? AND deleted_at IS NULL",
            [ref.lead_id]
          );
        }

        if (ref.client_id || ref.project_id) {
          await reconcilePaymentEntities({
            invoiceId: targetInvoiceId,
            clientId: ref.client_id || null,
            projectId: ref.project_id || null,
            query: txQuery,
            execute: txExec
          });
        } else {
          await txExec(
            'UPDATE partner_referrals SET total_paid = COALESCE(total_paid, 0) + ? WHERE id = ?',
            [claimAmount, referralId]
          );
          await reconcileSinglePartnerReferral({ referralId, query: txQuery, execute: txExec });
        }
      }

      const [refreshedRefRows, insertedPayRows] = await Promise.all([
        txQuery('SELECT * FROM partner_referrals WHERE id = ? LIMIT 1', [referralId]),
        insertedPaymentId ? txQuery('SELECT * FROM payments WHERE id = ? LIMIT 1', [insertedPaymentId]) : Promise.resolve([])
      ]);

      return {
        alreadyProcessed: false,
        partnerId: ref.partner_id,
        clientName: ref.client_name || ref.company || 'Client',
        claimAmount,
        claimUtr,
        referral: parseDbJsonFields(sanitizeRowForTransport('partner_referrals', refreshedRefRows[0])),
        payment: insertedPayRows?.[0] ? parseDbJsonFields(sanitizeRowForTransport('payments', insertedPayRows[0])) : null
      };
    });

    if (!outcome.alreadyProcessed) {
      await createInternalNotification({
        title: isApproved ? 'Client UTR Payment Verified ✅' : 'Client UTR Payment Rejected',
        message: isApproved
          ? `UTR ${outcome.claimUtr} (₹${outcome.claimAmount.toLocaleString('en-IN')}) for ${outcome.clientName} was verified and credited to your wallet.`
          : `UTR claim ${outcome.claimUtr} for ${outcome.clientName} was rejected during bank reconciliation.`,
        type: isApproved ? 'success' : 'warning',
        userId: outcome.partnerId,
        targetRole: 'partner',
        link: 'payouts'
      });

      await writeServerAuditLog({
        userName: req.user.fullName,
        userRole: req.user.role,
        actionType: isApproved ? 'PAYMENT_RECORDED' : 'UPDATE',
        entityType: isApproved ? 'Payment' : 'Partner',
        entityId: outcome.payment?.id || referralId,
        description: isApproved
          ? `Verified partner UTR ${outcome.claimUtr} (₹${outcome.claimAmount.toLocaleString('en-IN')}) into settled payments ledger for ${outcome.clientName}`
          : `Rejected partner UTR claim ${outcome.claimUtr} for ${outcome.clientName}`
      });
    }

    res.json({ success: true, id: referralId, data: outcome, mysqlPersisted: true });
  } catch (err) {
    console.error('[Partner UTR Verify Error]', err.message);
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Generic Helper for CRM Table CRUD (With RBAC, Vault Encryption & Side-Effects)
// ----------------------------------------------------------------------------
const tableColumnsCache = {};
const tableColumnMetaCache = {};

async function getTableColumnMeta(tableName) {
  if (tableColumnMetaCache[tableName]) return tableColumnMetaCache[tableName];
  const cols = await query(`DESCRIBE \`${tableName}\``);
  if (!cols || cols.length === 0) {
    throw new Error(`No column metadata returned for table \`${tableName}\``);
  }
  const metaMap = new Map();
  for (const c of cols) {
    metaMap.set(c.Field, {
      type: String(c.Type || '').toLowerCase(),
      nullable: String(c.Null || '').toUpperCase() === 'YES',
      defaultVal: c.Default
    });
  }
  tableColumnMetaCache[tableName] = metaMap;
  tableColumnsCache[tableName] = new Set(metaMap.keys());
  return metaMap;
}

async function getValidTableColumns(tableName) {
  if (tableColumnsCache[tableName]) return tableColumnsCache[tableName];
  try {
    await getTableColumnMeta(tableName);
    return tableColumnsCache[tableName];
  } catch (err) {
    console.warn(`[Schema Cache] DESCRIBE \`${tableName}\` error:`, err.message);
    return null;
  }
}

function camelToSnake(str) {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function normalizeMysqlDatetime(val) {
  if (val === null || val === undefined || String(val).trim() === '') return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00:00`;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 19).replace('T', ' ');
  }
  return null;
}

function normalizeMysqlDate(val) {
  if (val === null || val === undefined || String(val).trim() === '') return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function normalizeValueForMysqlType(rawVal, meta) {
  if (rawVal === undefined) return undefined;
  const colType = meta?.type || '';
  const nullable = meta?.nullable ?? true;

  if (rawVal === null) return null;

  if (colType.includes('datetime') || colType.includes('timestamp')) {
    return normalizeMysqlDatetime(rawVal);
  }
  if (colType === 'date') {
    return normalizeMysqlDate(rawVal);
  }
  if (colType.startsWith('tinyint') || colType === 'boolean') {
    if (rawVal === '') return nullable ? null : 0;
    if (rawVal === true || rawVal === 1 || rawVal === '1' || String(rawVal).toLowerCase() === 'true') return 1;
    if (rawVal === false || rawVal === 0 || rawVal === '0' || String(rawVal).toLowerCase() === 'false') return 0;
    return Number(rawVal) ? 1 : 0;
  }
  if (
    colType.includes('int') ||
    colType.includes('decimal') ||
    colType.includes('numeric') ||
    colType.includes('float') ||
    colType.includes('double')
  ) {
    if (rawVal === '') return nullable ? null : 0;
    const num = Number(rawVal);
    return Number.isFinite(num) ? num : (nullable ? null : 0);
  }
  if (colType === 'json') {
    if (rawVal === '') return null;
    if (typeof rawVal === 'string') return rawVal;
    return JSON.stringify(rawVal);
  }
  if (typeof rawVal === 'object') {
    return JSON.stringify(rawVal);
  }
  return rawVal;
}

async function sanitizeAndMapPayload(tableName, data) {
  const colMeta = await getTableColumnMeta(tableName);
  const sanitized = {};

  for (const [rawKey, rawVal] of Object.entries(data)) {
    if (rawVal === undefined) continue;

    let targetCol = rawKey;
    if (!colMeta.has(targetCol)) {
      const snakeKey = camelToSnake(rawKey);
      if (colMeta.has(snakeKey)) {
        targetCol = snakeKey;
      } else {
        continue;
      }
    }

    const meta = colMeta.get(targetCol);
    sanitized[targetCol] = normalizeValueForMysqlType(rawVal, meta);
  }

  return sanitized;
}

const parseDbJsonFields = (row) => {
  if (!row || typeof row !== 'object') return row;
  const item = { ...row };
  for (const [key, val] of Object.entries(item)) {
    if (typeof val === 'string' && (val.startsWith('{') || val.startsWith('['))) {
      try { item[key] = JSON.parse(val); } catch {}
    }
  }
  return item;
};

const registerCrudRoutes = (moduleName, tableName, idPrefix = '') => {
  const permKey = TABLE_PERMISSION_MAP[tableName];

  // GET all records (supports optional ?page=&limit=&q=&since= while keeping bare GET 100% backward compatible)
  app.get(`/api/crm/${moduleName}`, requireCrmModuleAccess(permKey, 'GET'), async (req, res) => {
    try {
      const validCols = await getValidTableColumns(tableName);
      const hasDeletedAt = validCols ? validCols.has('deleted_at') : true;
      const orderCol = validCols && validCols.has('created_at') ? 'created_at' : (validCols && validCols.has('id') ? 'id' : null);

      const sinceRaw = typeof req.query?.since === 'string' ? req.query.since.trim() : '';
      const qRaw = typeof req.query?.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const hasPagination = req.query?.page !== undefined || req.query?.limit !== undefined;
      const pageNum = Math.max(1, Number.parseInt(String(req.query?.page || '1'), 10) || 1);
      const limitNum = req.query?.limit !== undefined
        ? Math.min(500, Math.max(1, Number.parseInt(String(req.query.limit), 10) || 50))
        : 0;

      const conditions = [];
      const params = [];
      if (hasDeletedAt) conditions.push('deleted_at IS NULL');
      if (sinceRaw) {
        const sinceDate = new Date(sinceRaw);
        if (!Number.isNaN(sinceDate.getTime())) {
          const tsCol = validCols && validCols.has('updated_at') ? 'updated_at' : (validCols && validCols.has('created_at') ? 'created_at' : null);
          if (tsCol) {
            conditions.push(`\`${tsCol}\` >= ?`);
            params.push(sinceDate);
          }
        }
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const queryStr = `SELECT * FROM \`${tableName}\` ${whereClause} ${orderCol ? `ORDER BY \`${orderCol}\` DESC` : ''}`;

      const rows = await query(queryStr, params);
      const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
      const scopedRows = filterRowsForPartnership(tableName, rows || [], scope);
      let parsed = scopedRows.map((r) => parseDbJsonFields(sanitizeRowForTransport(tableName, r)));

      if (qRaw) {
        parsed = parsed.filter((row) =>
          Object.values(row || {}).some((v) => v !== null && v !== undefined && String(typeof v === 'object' ? JSON.stringify(v) : v).toLowerCase().includes(qRaw))
        );
      }

      const totalCount = parsed.length;
      if (hasPagination && limitNum > 0) {
        const offset = (pageNum - 1) * limitNum;
        const paged = parsed.slice(offset, offset + limitNum);
        return res.json({
          success: true,
          count: paged.length,
          totalCount,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.max(1, Math.ceil(totalCount / limitNum)),
          data: paged,
          storageEngine: 'mysql'
        });
      }

      return res.json({ success: true, count: totalCount, totalCount, data: parsed, storageEngine: 'mysql' });
    } catch (err) {
      console.error(`[CRM ${moduleName} GET] MySQL query error:`, err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // POST create record (100% MySQL, privilege & actor hardened)
  app.post(`/api/crm/${moduleName}`, requireCrmModuleAccess(permKey, 'POST'), async (req, res) => {
    const data = { ...req.body };
    if (!data.id) {
      data.id = crypto.randomUUID ? crypto.randomUUID() : (idPrefix + crypto.randomBytes(12).toString('hex'));
    }

    // Ensure every created project receives a real portal_token & enabled flag
    if (tableName === 'projects') {
      if (!data.portal_token && !data.portalToken) {
        data.portal_token = generatePortalToken();
      }
      if (data.portal_enabled === undefined && data.portalEnabled === undefined) {
        data.portal_enabled = 1;
      }
    }

    // Sequential doc number fallback for quotations & invoices when caller omits number
    if (tableName === 'quotations' && !data.quotation_number && !data.quotationNumber) {
      data.quotation_number = await generateNextDocNumberTx(query, 'quotation');
    }
    if (tableName === 'invoices' && !data.invoice_number && !data.invoiceNumber) {
      data.invoice_number = await generateNextDocNumberTx(query, 'invoice');
    }

    // Prevent non-Super Admins from creating Super Admin accounts or overriding permissions
    if (tableName === 'profiles' && req.user.role !== 'Super Admin') {
      if (data.role === 'Super Admin') {
        return res.status(403).json({ success: false, error: 'Forbidden: Only Super Admin can create Super Admin profiles' });
      }
      if (data.permissions && typeof data.permissions === 'object' && data.permissions.settings) {
        return res.status(403).json({ success: false, error: 'Forbidden: Only Super Admin can grant settings permissions' });
      }
    }

    // Derive verified actor identity server-side on audit logs (prevent impersonation via camelCase or snake_case keys)
    if (tableName === 'audit_logs') {
      delete data.userName;
      delete data.userRole;
      data.user_name = req.user.fullName || req.user.email;
      data.user_role = req.user.role;
    }

    // Bind records created by 'Partnership' staff cleanly (avoid polluting partners FK with profiles.id)
    if (req.user.role === 'Partnership') {
      const scope = await getPartnershipScope(req.user);
      if (tableName === 'leads' || tableName === 'clients') {
        const matchedPartners = await query(
          'SELECT id, name FROM partners WHERE deleted_at IS NULL AND (user_id = ? OR LOWER(email) = LOWER(?)) LIMIT 1',
          [req.user.id, req.user.email || '']
        ).catch(() => []);
        const realPartner = matchedPartners?.[0] || null;
        if (!data.partner_id && !data.partnerId && realPartner) data.partner_id = realPartner.id;
        if (!data.partner_name && !data.partnerName) data.partner_name = realPartner?.name || req.user.fullName;
        if (tableName === 'leads' && (!data.assigned_to || data.assigned_to === 'Unassigned') && (!data.assignedTo || data.assignedTo === 'Unassigned')) {
          delete data.assignedTo;
          data.assigned_to = req.user.fullName;
        }
        if (tableName === 'clients' && !data.created_by_id && !data.createdById) {
          delete data.createdById;
          delete data.createdByName;
          data.created_by_id = req.user.id;
          data.created_by_name = req.user.fullName;
        }
      } else {
        const probe = {
          ...data,
          lead_id: data.lead_id ?? data.leadId,
          client_id: data.client_id ?? data.clientId,
          client_name: data.client_name ?? data.clientName,
          project_id: data.project_id ?? data.projectId,
          invoice_id: data.invoice_id ?? data.invoiceId,
          related_client_id: data.related_client_id ?? data.relatedClientId,
          related_project_id: data.related_project_id ?? data.relatedProjectId,
          assigned_to: data.assigned_to ?? data.assignedTo,
          partner_id: data.partner_id ?? data.partnerId
        };
        const hasExplicitForeignTarget = Boolean(
          probe.lead_id || probe.client_id || probe.client_name || probe.project_id || probe.invoice_id || probe.related_client_id || probe.related_project_id
        );
        const childOwnedTables = new Set([
          'lead_activities', 'project_milestones', 'project_issues', 'tasks',
          'invoices', 'quotations', 'payments', 'expenses', 'agreements',
          'documents', 'credentials_vault', 'calendar_events'
        ]);
        if (childOwnedTables.has(tableName) && !isRowVisibleToPartnership(tableName, probe, scope)) {
          return res.status(403).json({
            success: false,
            error: `Forbidden: Cannot create ${tableName} record linked outside your partnership scope`
          });
        }
        if (tableName === 'projects' && hasExplicitForeignTarget && !isRowVisibleToPartnership('projects', probe, scope)) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: Cannot create project linked to a client outside your partnership scope'
          });
        }
      }
    }

    // Automatically PBKDF2-hash passwords on profiles & partners
    const rawPassInput = data.password_hash ?? data.passwordHash;
    if ((tableName === 'profiles' || tableName === 'partners') && rawPassInput && !String(rawPassInput).startsWith('pbkdf2:')) {
      delete data.passwordHash;
      data.password_hash = hashPassword(String(rawPassInput).trim());
    }

    // Server-side Vault encryption (never persist raw plaintext)
    if (tableName === 'credentials_vault') {
      if (data.password_encrypted && data.password_encrypted !== '__PROTECTED__') {
        data.password_encrypted = encryptVaultSecret(data.password_encrypted);
      }
      if (data.api_key_encrypted && data.api_key_encrypted !== '__PROTECTED__') {
        data.api_key_encrypted = encryptVaultSecret(data.api_key_encrypted);
      }
    }

    // Enforce consistent Partner Payout defaults, TDS & available-balance check
    if (tableName === 'partner_payouts') {
      const gross = Math.round(Number(data.amount) || 0);
      if (gross <= 0) {
        return res.status(400).json({ success: false, error: 'Payout amount must be greater than zero' });
      }
      const pid = data.partner_id || data.partnerId;
      if (!pid) {
        return res.status(400).json({ success: false, error: 'partner_id is required for payout records' });
      }
      const panInput = String(data.pan_tax_id || data.panTaxId || '').trim().toUpperCase();
      if (panInput && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panInput)) {
        return res.status(400).json({ success: false, error: 'Invalid 10-character Indian PAN format' });
      }
      const tdsRate = data.tds_rate !== undefined ? Number(data.tds_rate) : 0.05;
      data.amount = gross;
      data.tds_rate = tdsRate;
      if (data.tds_amount === undefined) data.tds_amount = Math.round(gross * tdsRate);
      if (data.net_disbursed === undefined) data.net_disbursed = Math.max(0, gross - data.tds_amount);
    }

    try {
      const sanitizedData = await sanitizeAndMapPayload(tableName, data);
      const keys = Object.keys(sanitizedData).map((k) => `\`${k}\``).join(', ');
      const placeholders = Object.keys(sanitizedData).map(() => '?').join(', ');
      const values = Object.values(sanitizedData);

      if (keys.length === 0) {
        return res.status(400).json({ success: false, error: `No valid columns supplied for ${tableName}` });
      }

      if (tableName === 'partner_payouts') {
        const pid = data.partner_id || data.partnerId;
        const gross = Number(data.amount) || 0;
        await withTransaction(async ({ query: txQuery, execute: txExec }) => {
          const pLock = await txQuery('SELECT id FROM partners WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [pid]);
          if (!pLock || pLock.length === 0) {
            const err = new Error('Partner not found');
            err.statusCode = 404;
            throw err;
          }
          const earnedRows = await txQuery(
            'SELECT COALESCE(SUM(commission_earned), 0) AS totalEarned FROM partner_referrals WHERE partner_id = ? AND deleted_at IS NULL',
            [pid]
          );
          const reservedRows = await txQuery(
            "SELECT COALESCE(SUM(amount), 0) AS reserved FROM partner_payouts WHERE partner_id = ? AND deleted_at IS NULL AND status IN ('Completed', 'Paid', 'Pending')",
            [pid]
          );
          const available = Math.max(0, (Number(earnedRows?.[0]?.totalEarned) || 0) - (Number(reservedRows?.[0]?.reserved) || 0));
          if (gross > available) {
            const err = new Error(`Payout amount (₹${gross.toLocaleString('en-IN')}) exceeds partner available balance (₹${available.toLocaleString('en-IN')}).`);
            err.statusCode = 400;
            throw err;
          }
          await txExec(`INSERT INTO \`${tableName}\` (${keys}) VALUES (${placeholders})`, values);
          await reconcilePartnerWallet({ partnerId: pid, query: txQuery, execute: txExec });
        });
      } else {
        await execute(`INSERT INTO \`${tableName}\` (${keys}) VALUES (${placeholders})`, values);
      }

      if (tableName === 'payments') {
        await reconcilePaymentEntities({
          invoiceId: data.invoice_id || data.invoiceId,
          clientId: data.client_id || data.clientId,
          projectId: data.project_id || data.projectId,
          query,
          execute
        });
      } else if (tableName === 'projects' && (data.client_id || data.clientId)) {
        await reconcileClientTotalValue({
          clientId: data.client_id || data.clientId,
          query,
          execute
        });
      } else if (tableName === 'profiles' || tableName === 'partners' || tableName === 'partner_payouts') {
        await writeServerAuditLog({
          userName: req.user.fullName,
          userRole: req.user.role,
          actionType: 'CREATE',
          entityType: tableName === 'profiles' ? 'User' : 'Partner',
          entityId: data.id,
          description: `Created ${tableName} record (ID: ${data.id})`
        });
      }

      const insertedRows = await query(`SELECT * FROM \`${tableName}\` WHERE id = ? LIMIT 1`, [data.id]);
      const finalRow = insertedRows?.[0]
        ? parseDbJsonFields(sanitizeRowForTransport(tableName, insertedRows[0]))
        : sanitizeRowForTransport(tableName, data);

      crmEventHub.broadcast({ module: moduleName, tableName, action: 'INSERT', id: data.id, actorId: req.user?.id });
      res.status(201).json({
        success: true,
        id: data.id,
        data: finalRow,
        mysqlPersisted: true
      });
    } catch (err) {
      console.error(`[CRM ${moduleName} POST] MySQL insert error:`, err.message || err.code);
      res.status(500).json({ success: false, error: err.message || 'Database write failed' });
    }
  });

  // PUT update record (100% MySQL, ownership & privilege hardened)
  app.put(`/api/crm/${moduleName}/:id`, requireCrmModuleAccess(permKey, 'PUT'), async (req, res) => {
    const { id } = req.params;
    if (tableName === 'audit_logs') {
      return res.status(403).json({ success: false, error: 'Forbidden: Audit logs are immutable' });
    }

    const data = { ...req.body };
    delete data.id;

    try {
      const existingRows = await query(`SELECT * FROM \`${tableName}\` WHERE id = ? LIMIT 1`, [id]);
      const existingRow = existingRows?.[0] || null;
      if (!existingRow) {
        return res.status(404).json({ success: false, error: 'Record not found' });
      }

      if (req.user.role === 'Partnership') {
        const scope = await getPartnershipScope(req.user);
        if (!isRowVisibleToPartnership(tableName, existingRow, scope)) {
          return res.status(403).json({ success: false, error: 'Forbidden: Outside your assigned partnership scope' });
        }
      }

      if (tableName === 'profiles') {
        if (req.user.role !== 'Super Admin') {
          if (existingRow.role === 'Super Admin' || data.role === 'Super Admin') {
            return res.status(403).json({ success: false, error: 'Forbidden: Only Super Admin can manage Super Admin profiles' });
          }
          if (data.permissions !== undefined) {
            return res.status(403).json({ success: false, error: 'Forbidden: Only Super Admin can alter role permission matrices' });
          }
        }
        const deactivating = data.is_active === 0 || data.is_active === false || data.isActive === false;
        const changingRole = data.role && data.role !== existingRow.role;
        const changingPass = Boolean(data.password_hash || data.passwordHash);
        if (deactivating || changingRole || changingPass) {
          data.token_version = (Number(existingRow.token_version ?? 1)) + 1;
        }
      }

      if (tableName === 'partners') {
        if (data.status === 'Suspended' || Boolean(data.password_hash || data.passwordHash)) {
          data.token_version = (Number(existingRow.token_version ?? 1)) + 1;
        }
      }

      const rawPutPassword = data.password_hash ?? data.passwordHash;
      if ((tableName === 'profiles' || tableName === 'partners') && rawPutPassword && !String(rawPutPassword).startsWith('pbkdf2:')) {
        delete data.passwordHash;
        data.password_hash = hashPassword(String(rawPutPassword).trim());
      }

      if (tableName === 'credentials_vault') {
        if (data.password_encrypted === '__PROTECTED__') delete data.password_encrypted;
        else if (data.password_encrypted) data.password_encrypted = encryptVaultSecret(data.password_encrypted);

        if (data.api_key_encrypted === '__PROTECTED__') delete data.api_key_encrypted;
        else if (data.api_key_encrypted) data.api_key_encrypted = encryptVaultSecret(data.api_key_encrypted);
      }

      const sanitizedData = await sanitizeAndMapPayload(tableName, data);
      const assignments = Object.keys(sanitizedData).map((k) => `\`${k}\` = ?`).join(', ');
      const values = [...Object.values(sanitizedData), id];

      if (assignments.length > 0) {
        await execute(`UPDATE \`${tableName}\` SET ${assignments} WHERE id = ?`, values);
      }

      const updatedRows = await query(`SELECT * FROM \`${tableName}\` WHERE id = ? LIMIT 1`, [id]);
      const updatedRow = updatedRows?.[0] || null;

      // Bidirectional MySQL sync & deterministic financial reconciliation
      if (tableName === 'leads') {
        const refSync = {};
        const st = data.status;
        const sop = data.sop_stage ?? data.sopStage;
        const val = data.estimated_deal_value ?? data.estimatedDealValue;
        if (st !== undefined) refSync.deal_status = st;
        if (sop !== undefined) refSync.sop_stage = sop;
        if (val !== undefined) refSync.deal_value = Number(val) || 0;
        if (Object.keys(refSync).length > 0) {
          const refSets = Object.keys(refSync).map((k) => `\`${k}\` = ?`).join(', ');
          await execute(`UPDATE partner_referrals SET ${refSets} WHERE lead_id = ?`, [...Object.values(refSync), id]);
          if (val !== undefined) {
            await execute('UPDATE partner_referrals SET pending_payment = GREATEST(0, deal_value - COALESCE(total_paid, 0)) WHERE lead_id = ?', [id]);
          }
        }
      } else if (tableName === 'partner_referrals') {
        const refRow = updatedRow || (await query('SELECT lead_id FROM partner_referrals WHERE id = ? LIMIT 1', [id]))?.[0];
        if (refRow?.lead_id) {
          const leadSync = {};
          const dSt = data.deal_status ?? data.dealStatus;
          const sop = data.sop_stage ?? data.sopStage;
          if (dSt !== undefined && ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL SENT', 'NEGOTIATION', 'WON', 'LOST'].includes(dSt)) {
            leadSync.status = dSt;
          }
          if (sop !== undefined) leadSync.sop_stage = sop;
          if (Object.keys(leadSync).length > 0) {
            const lSets = Object.keys(leadSync).map((k) => `\`${k}\` = ?`).join(', ');
            await execute(`UPDATE leads SET ${lSets} WHERE id = ?`, [...Object.values(leadSync), refRow.lead_id]);
          }
        }
        if (data.total_paid !== undefined || data.totalPaid !== undefined || data.deal_value !== undefined || data.dealValue !== undefined) {
          await reconcileSinglePartnerReferral({ referralId: id, query, execute });
        }
      } else if (tableName === 'payments') {
        await reconcilePaymentEntities({
          invoiceId: updatedRow?.invoice_id || data.invoice_id || data.invoiceId,
          clientId: updatedRow?.client_id || data.client_id || data.clientId,
          projectId: updatedRow?.project_id || data.project_id || data.projectId,
          query,
          execute
        });
      } else if (tableName === 'invoices') {
        await reconcilePaymentEntities({
          invoiceId: id,
          clientId: updatedRow?.client_id || data.client_id || existingRow.client_id,
          projectId: updatedRow?.project_id || data.project_id || existingRow.project_id,
          query,
          execute
        });
      } else if (tableName === 'projects') {
        const cid = updatedRow?.client_id || data.client_id || existingRow.client_id;
        if (cid) {
          await reconcileClientTotalValue({ clientId: cid, query, execute });
        }
        await reconcilePaymentEntities({
          clientId: cid || null,
          projectId: id,
          query,
          execute
        });
      } else if (tableName === 'partner_payouts') {
        const pid = updatedRow?.partner_id || data.partner_id || data.partnerId;
        if (pid) {
          await reconcilePartnerWallet({ partnerId: pid, query, execute });
        }
      } else if (tableName === 'demo_booking_requests') {
        const demoRow = updatedRow || existingRow;
        const confirmedSlot = data.confirmed_slot ?? data.confirmedSlot ?? demoRow?.confirmed_slot ?? demoRow?.slot_preference_1;
        let linkedRef = null;
        if (demoRow?.referral_id) {
          linkedRef = (await query('SELECT id, lead_id, client_id, project_id FROM partner_referrals WHERE id = ? LIMIT 1', [demoRow.referral_id]))?.[0] || null;
        }

        if (data.status === 'Confirmed') {
          if (demoRow?.referral_id) {
            await execute(
              "UPDATE partner_referrals SET sop_stage = 'Demo Scheduled', deal_status = 'QUALIFIED', demo_scheduled_at = COALESCE(?, demo_scheduled_at) WHERE id = ?",
              [confirmedSlot || null, demoRow.referral_id]
            );
            if (linkedRef?.lead_id) {
              await execute(
                "UPDATE leads SET sop_stage = 'Demo Scheduled', status = 'QUALIFIED' WHERE id = ?",
                [linkedRef.lead_id]
              );
            }
          }

          // Upsert linked Calendar Event so team & staff see the scheduled demo
          const parsedSlotDate = confirmedSlot ? new Date(confirmedSlot) : null;
          const fallbackStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
          const startIso = (parsedSlotDate && !Number.isNaN(parsedSlotDate.getTime()) ? parsedSlotDate : fallbackStart).toISOString();
          const endIso = new Date(new Date(startIso).getTime() + 30 * 60 * 1000).toISOString();
          const calEventId = `cal-demo-${id}`;
          const participants = [
            demoRow?.assigned_tech_lead || 'AGX Technical Lead',
            demoRow?.partner_name || 'Partner',
            demoRow?.client_name
          ].filter(Boolean);
          const sCal = await sanitizeAndMapPayload('calendar_events', {
            id: calEventId,
            title: `Demo: ${demoRow?.client_name || 'Prospect'} (${demoRow?.company || demoRow?.product || 'AGX'})`,
            event_type: 'Meeting',
            start_time: startIso,
            end_time: endIso,
            location: demoRow?.meeting_link || 'Google Meet / Online',
            participants,
            related_client_id: linkedRef?.client_id || null,
            related_project_id: linkedRef?.project_id || null,
            related_lead_id: linkedRef?.lead_id || null,
            notes: `Demo Slot: ${confirmedSlot || 'Scheduled'}\nTech Lead: ${demoRow?.assigned_tech_lead || 'AGX Team'}\n${demoRow?.demo_notes || demoRow?.identified_problem || ''}`.trim()
          });
          const cKeys = Object.keys(sCal);
          if (cKeys.length > 0) {
            const cCols = cKeys.map((k) => `\`${k}\``).join(', ');
            const cPlaceholders = cKeys.map(() => '?').join(', ');
            const cUpdates = cKeys.filter((k) => k !== 'id').map((k) => `\`${k}\` = VALUES(\`${k}\`)`).join(', ');
            await execute(
              `INSERT INTO calendar_events (${cCols}) VALUES (${cPlaceholders}) ON DUPLICATE KEY UPDATE ${cUpdates}`,
              Object.values(sCal)
            );
          }

          if (demoRow?.partner_id) {
            await createInternalNotification({
              title: 'Technical Demo Confirmed 📅',
              message: `AGX confirmed demo for ${demoRow.client_name} (${demoRow.company || 'Prospect'}) on ${confirmedSlot || 'the scheduled slot'}. Lead: ${demoRow.assigned_tech_lead || 'AGX Technical Lead'}.`,
              type: 'success',
              userId: demoRow.partner_id,
              targetRole: 'partner',
              link: 'demo-requests'
            });
          }
        } else if (data.status === 'Completed') {
          if (demoRow?.referral_id) {
            await execute("UPDATE partner_referrals SET sop_stage = 'Demo Completed' WHERE id = ?", [demoRow.referral_id]);
            if (linkedRef?.lead_id) {
              await execute("UPDATE leads SET sop_stage = 'Demo Completed' WHERE id = ?", [linkedRef.lead_id]);
            }
          }
          if (demoRow?.partner_id) {
            await createInternalNotification({
              title: 'Technical Demo Completed ✅',
              message: `30-min demo for ${demoRow.client_name} marked Completed. Prepare formal proposal next.`,
              type: 'info',
              userId: demoRow.partner_id,
              targetRole: 'partner',
              link: 'pipeline'
            });
          }
        } else if (confirmedSlot && demoRow?.referral_id) {
          await execute('UPDATE partner_referrals SET demo_scheduled_at = ? WHERE id = ?', [confirmedSlot, demoRow.referral_id]);
        }
      }

      const finalRow = updatedRow
        ? parseDbJsonFields(sanitizeRowForTransport(tableName, updatedRow))
        : sanitizeRowForTransport(tableName, { id, ...data });

      crmEventHub.broadcast({ module: moduleName, tableName, action: 'UPDATE', id, actorId: req.user?.id });
      res.json({
        success: true,
        id,
        data: finalRow,
        mysqlPersisted: true
      });
    } catch (err) {
      console.error(`[CRM ${moduleName} PUT] MySQL update error:`, err.message || err.code);
      res.status(500).json({ success: false, error: err.message || 'Database update failed' });
    }
  });

  // DELETE soft-delete record (100% MySQL, ownership & privilege hardened)
  app.delete(`/api/crm/${moduleName}/:id`, requireCrmModuleAccess(permKey, 'DELETE'), async (req, res) => {
    const { id } = req.params;
    if (tableName === 'audit_logs') {
      return res.status(403).json({ success: false, error: 'Forbidden: Audit logs are immutable' });
    }
    let deletedRowMeta = null;

    try {
      const targetRows = await query(`SELECT * FROM \`${tableName}\` WHERE id = ? LIMIT 1`, [id]);
      const targetRow = targetRows?.[0] || null;

      if (targetRow && req.user.role === 'Partnership') {
        const scope = await getPartnershipScope(req.user);
        if (!isRowVisibleToPartnership(tableName, targetRow, scope)) {
          return res.status(403).json({ success: false, error: 'Forbidden: Outside your assigned partnership scope' });
        }
      }

      if (tableName === 'profiles') {
        if (id === req.user.id) {
          return res.status(400).json({ success: false, error: 'Cannot delete your own active session profile' });
        }
        if (targetRow?.role === 'Super Admin' && req.user.role !== 'Super Admin') {
          return res.status(403).json({ success: false, error: 'Forbidden: Only Super Admin can remove a Super Admin profile' });
        }
      }

      if (tableName === 'payments') {
        deletedRowMeta = targetRow ? { invoice_id: targetRow.invoice_id, client_id: targetRow.client_id, project_id: targetRow.project_id } : null;
      } else if (tableName === 'partner_payouts') {
        deletedRowMeta = targetRow ? { partner_id: targetRow.partner_id } : null;
      }

      // Cascade hygiene when deleting entities with soft-deletes (preserving SQL FK intent)
      if (tableName === 'partners') {
        await execute('UPDATE leads SET partner_id = NULL WHERE partner_id = ?', [id]);
        await execute('UPDATE clients SET partner_id = NULL WHERE partner_id = ?', [id]);
        await execute('UPDATE partner_referrals SET deleted_at = CURRENT_TIMESTAMP WHERE partner_id = ?', [id]);
      } else if (tableName === 'invoices' && targetRow) {
        await execute('UPDATE project_milestones SET is_invoiced = 0, invoice_id = NULL WHERE invoice_id = ?', [id]);
        await execute(
          "UPDATE quotations SET status = CASE WHEN status = 'Converted' THEN 'Accepted' ELSE status END, converted_invoice_id = NULL, converted_at = NULL WHERE converted_invoice_id = ? OR id = ?",
          [id, targetRow.quotation_id || null]
        );
      } else if (tableName === 'projects' && targetRow) {
        await execute('UPDATE project_milestones SET deleted_at = CURRENT_TIMESTAMP WHERE project_id = ? AND deleted_at IS NULL', [id]);
        await execute('UPDATE project_issues SET deleted_at = CURRENT_TIMESTAMP WHERE project_id = ? AND deleted_at IS NULL', [id]);
      } else if (tableName === 'leads' && targetRow) {
        await execute('UPDATE lead_activities SET deleted_at = CURRENT_TIMESTAMP WHERE lead_id = ? AND deleted_at IS NULL', [id]);
        await execute('UPDATE partner_referrals SET deleted_at = CURRENT_TIMESTAMP WHERE lead_id = ? AND client_id IS NULL AND deleted_at IS NULL', [id]);
      }

      const validCols = await getValidTableColumns(tableName);
      if (tableName === 'profiles' || tableName === 'partners') {
        await execute(`UPDATE \`${tableName}\` SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?`, [id]).catch(() => {});
      }
      if (validCols && validCols.has('deleted_at')) {
        await execute(`UPDATE \`${tableName}\` SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?`, [id]);
      } else {
        await execute(`DELETE FROM \`${tableName}\` WHERE id = ?`, [id]);
      }

      await writeServerAuditLog({
        userName: req.user.fullName,
        userRole: req.user.role,
        actionType: 'DELETE',
        entityType: moduleName,
        entityId: id,
        description: `Soft-deleted record from ${tableName} (ID: ${id})`,
        beforeState: targetRow ? sanitizeRowForTransport(tableName, targetRow) : null
      });

      if (tableName === 'payments' && deletedRowMeta) {
        await reconcilePaymentEntities({
          invoiceId: deletedRowMeta.invoice_id,
          clientId: deletedRowMeta.client_id,
          projectId: deletedRowMeta.project_id,
          query,
          execute
        });
      } else if (tableName === 'invoices' && targetRow) {
        await reconcilePaymentEntities({
          clientId: targetRow.client_id,
          projectId: targetRow.project_id,
          query,
          execute
        });
      } else if (tableName === 'projects' && targetRow) {
        if (targetRow.client_id) {
          await reconcileClientTotalValue({ clientId: targetRow.client_id, query, execute });
        }
        await reconcilePaymentEntities({
          clientId: targetRow.client_id,
          projectId: id,
          query,
          execute
        });
      } else if (tableName === 'partner_payouts' && deletedRowMeta) {
        await reconcilePartnerWallet({
          partnerId: deletedRowMeta.partner_id,
          query,
          execute
        });
      }

      crmEventHub.broadcast({ module: moduleName, tableName, action: 'DELETE', id, actorId: req.user?.id });
      res.json({
        success: true,
        id,
        message: 'Record deleted',
        mysqlPersisted: true
      });
    } catch (err) {
      console.error(`[CRM ${moduleName} DELETE] MySQL delete error:`, err.message || err.code);
      res.status(500).json({ success: false, error: err.message || 'Database delete failed' });
    }
  });
};

// Register CRM CRUD modules (All 24 MySQL tables)
registerCrudRoutes('leads', 'leads');
registerCrudRoutes('clients', 'clients');
registerCrudRoutes('projects', 'projects');
registerCrudRoutes('tasks', 'tasks');
registerCrudRoutes('invoices', 'invoices');
registerCrudRoutes('quotations', 'quotations');
registerCrudRoutes('payments', 'payments');
registerCrudRoutes('expenses', 'expenses');
registerCrudRoutes('agreements', 'agreements');
registerCrudRoutes('agreement_templates', 'agreement_templates');
registerCrudRoutes('agreement-templates', 'agreement_templates');
registerCrudRoutes('documents', 'documents');
registerCrudRoutes('credentials', 'credentials_vault');
registerCrudRoutes('credentials_vault', 'credentials_vault');
registerCrudRoutes('partners', 'partners');
registerCrudRoutes('partner-referrals', 'partner_referrals');
registerCrudRoutes('partner_referrals', 'partner_referrals');
registerCrudRoutes('partner-payouts', 'partner_payouts');
registerCrudRoutes('partner_payouts', 'partner_payouts');
registerCrudRoutes('partner-eod-reports', 'partner_eod_reports');
registerCrudRoutes('partner_eod_reports', 'partner_eod_reports');
registerCrudRoutes('demo-booking-requests', 'demo_booking_requests');
registerCrudRoutes('demo_booking_requests', 'demo_booking_requests');
registerCrudRoutes('partner-gametape-reviews', 'partner_gametape_reviews');
registerCrudRoutes('partner_gametape_reviews', 'partner_gametape_reviews');
registerCrudRoutes('issues', 'project_issues');
registerCrudRoutes('project_issues', 'project_issues');
registerCrudRoutes('events', 'calendar_events');
registerCrudRoutes('calendar_events', 'calendar_events');
registerCrudRoutes('notifications', 'notifications');
registerCrudRoutes('audit-logs', 'audit_logs');
registerCrudRoutes('audit_logs', 'audit_logs');
registerCrudRoutes('milestones', 'project_milestones');
registerCrudRoutes('project_milestones', 'project_milestones');
registerCrudRoutes('lead-activities', 'lead_activities');
registerCrudRoutes('lead_activities', 'lead_activities');
registerCrudRoutes('profiles', 'profiles');

registerAgreementSigningRoutes({
  app,
  query,
  execute,
  withTransaction,
  requireCrmModuleAccess,
  checkRateLimit,
  createInternalNotification,
  writeServerAuditLog,
  parseDbJsonFields,
  sanitizeRowForTransport,
  getPartnershipScope,
  isRowVisibleToPartnership
});

// ----------------------------------------------------------------------------
// Custom CRM Helper Endpoints (Atomic Workflows, Sequence Numbers, Batching, Restores)
// ----------------------------------------------------------------------------
async function insertRowInTx(txExec, tableName, rawData) {
  const payload = { ...rawData };
  if (!payload.id) {
    payload.id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
  }
  const sanitized = await sanitizeAndMapPayload(tableName, payload);
  const keys = Object.keys(sanitized);
  if (keys.length === 0) throw new Error(`No valid columns supplied for ${tableName}`);
  const colsSql = keys.map((k) => `\`${k}\``).join(', ');
  const placeholders = keys.map(() => '?').join(', ');
  await txExec(`INSERT INTO \`${tableName}\` (${colsSql}) VALUES (${placeholders})`, Object.values(sanitized));
  return sanitized;
}

async function updateRowInTx(txExec, tableName, id, rawData) {
  const payload = { ...rawData };
  delete payload.id;
  const sanitized = await sanitizeAndMapPayload(tableName, payload);
  const keys = Object.keys(sanitized);
  if (keys.length === 0) return;
  const setSql = keys.map((k) => `\`${k}\` = ?`).join(', ');
  await txExec(`UPDATE \`${tableName}\` SET ${setSql} WHERE id = ?`, [...Object.values(sanitized), id]);
}

function generatePortalToken() {
  return `prj_${crypto.randomBytes(8).toString('hex')}`;
}

async function generateNextDocNumberTx(txQuery, type) {
  const year = new Date().getFullYear();
  const isQuote = type === 'quotation';
  const prefix = isQuote ? `QT-${year}-` : `INV-${year}-`;
  const table = isQuote ? 'quotations' : 'invoices';
  const col = isQuote ? 'quotation_number' : 'invoice_number';
  const rows = await txQuery(
    `SELECT \`${col}\` AS num FROM \`${table}\` WHERE \`${col}\` LIKE ? ORDER BY created_at DESC LIMIT 50`,
    [`${prefix}%`]
  );
  let maxSeq = 0;
  for (const r of rows || []) {
    const parts = String(r.num || '').split('-');
    const seq = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

app.post('/api/crm/leads/:id/convert', requireCrmModuleAccess('leads', 'POST'), async (req, res) => {
  const { id: leadId } = req.params;
  const body = req.body || {};
  try {
    const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
    const result = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      const leadRows = await txQuery('SELECT * FROM leads WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [leadId]);
      const lead = leadRows?.[0];
      if (!lead) {
        const err = new Error('Lead not found');
        err.statusCode = 404;
        throw err;
      }
      if (scope && !isRowVisibleToPartnership('leads', lead, scope)) {
        const err = new Error('Forbidden: Lead is outside your assigned partnership scope');
        err.statusCode = 403;
        throw err;
      }

      if (lead.converted_client_id) {
        const [existingClients, existingProjects] = await Promise.all([
          txQuery('SELECT * FROM clients WHERE id = ? AND deleted_at IS NULL LIMIT 1', [lead.converted_client_id]),
          lead.converted_project_id
            ? txQuery('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1', [lead.converted_project_id])
            : Promise.resolve([])
        ]);
        if (existingClients?.[0]) {
          let existingProj = existingProjects?.[0] || null;
          if (existingProj && !existingProj.portal_token) {
            const generatedTok = generatePortalToken();
            await txExec('UPDATE projects SET portal_token = ?, portal_enabled = COALESCE(portal_enabled, 1) WHERE id = ?', [generatedTok, existingProj.id]);
            existingProj = { ...existingProj, portal_token: generatedTok, portal_enabled: existingProj.portal_enabled ?? 1 };
          }
          const msRows = existingProj
            ? await txQuery('SELECT * FROM project_milestones WHERE project_id = ?', [existingProj.id])
            : [];
          return {
            alreadyConverted: true,
            lead: parseDbJsonFields(sanitizeRowForTransport('leads', lead)),
            client: parseDbJsonFields(sanitizeRowForTransport('clients', existingClients[0])),
            project: existingProj ? parseDbJsonFields(sanitizeRowForTransport('projects', existingProj)) : null,
            milestones: (msRows || []).map((m) => parseDbJsonFields(sanitizeRowForTransport('project_milestones', m))),
            tasks: [],
            partnerReferrals: [],
            agreement: null,
            invoice: null
          };
        }
      }

      // Resolve actual partner row cleanly (never conflate profiles.id with partners.id)
      let resolvedPartner = null;
      if (lead.partner_id) {
        const pRows = await txQuery('SELECT * FROM partners WHERE id = ? AND deleted_at IS NULL LIMIT 1', [lead.partner_id]);
        resolvedPartner = pRows?.[0] || null;
      }
      if (!resolvedPartner && lead.partner_code) {
        const pRows = await txQuery('SELECT * FROM partners WHERE referral_code = ? AND deleted_at IS NULL LIMIT 1', [lead.partner_code]);
        resolvedPartner = pRows?.[0] || null;
      }

      const dealVal = Number(body.dealValue ?? lead.estimated_deal_value) || 0;
      const dueDate = body.projectDueDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const accountMgr = body.accountManager || lead.assigned_to || req.user.fullName;
      const serviceType = body.serviceType || lead.interested_service || 'Custom AI Agent';
      const split = body.milestoneSplit || '50/50';
      const clientId = body.clientId || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
      const projectId = body.projectId || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
      const todayStr = new Date().toISOString().split('T')[0];

      await insertRowInTx(txExec, 'clients', {
        id: clientId,
        name: lead.name,
        company: lead.company || lead.name,
        phone: lead.phone || null,
        email: lead.email || null,
        website: '',
        address: lead.location || '',
        industry: 'AI & Digital Operations',
        account_manager: accountMgr,
        total_value: dealVal,
        total_paid: 0,
        outstanding_amount: dealVal,
        source: lead.source || null,
        partner_id: resolvedPartner?.id || null,
        partner_name: resolvedPartner?.name || lead.partner_name || null,
        partner_code: resolvedPartner?.referral_code || lead.partner_code || null,
        created_by_id: req.user.id,
        created_by_name: req.user.fullName,
        notes: `Converted from won lead. Initial deal size: ₹${dealVal.toLocaleString('en-IN')}`,
        status: 'Active'
      });

      await insertRowInTx(txExec, 'projects', {
        id: projectId,
        name: `${lead.company || lead.name} - ${serviceType}`,
        client_id: clientId,
        client_name: lead.company || lead.name,
        service_type: serviceType,
        project_manager: accountMgr,
        assigned_team: [accountMgr],
        start_date: todayStr,
        due_date: dueDate,
        project_value: dealVal,
        received_amount: 0,
        pending_amount: dealVal,
        status: 'PLANNING',
        priority: lead.priority || 'High',
        progress: 10,
        portal_token: body.portalToken || generatePortalToken(),
        portal_enabled: body.portalEnabled === false ? 0 : 1,
        description: `Implementation for ${lead.company || lead.name}. Scope: ${serviceType}`
      });

      let splitConfigs;
      if (split === '40/30/30') {
        splitConfigs = [
          { title: 'Project Architecture & Technical Blueprint', daysOffset: 7, status: 'In Progress', progress: 20, pct: 0.4 },
          { title: 'Core Implementation & Alpha Release', daysOffset: 20, status: 'Pending', progress: 0, pct: 0.3 },
          { title: 'Final Handover, QA Sign-off & Production Go-Live', daysOffset: 30, status: 'Pending', progress: 0, pct: 0.3 }
        ];
      } else if (split === '30/70') {
        splitConfigs = [
          { title: 'Advance Inception & Architecture Setup', daysOffset: 7, status: 'In Progress', progress: 20, pct: 0.3 },
          { title: 'Full Delivery, Client Verification & Handoff', daysOffset: 30, status: 'Pending', progress: 0, pct: 0.7 }
        ];
      } else if (split === '100') {
        splitConfigs = [
          { title: 'Complete Solution Delivery & Production Sign-off', daysOffset: 30, status: 'In Progress', progress: 10, pct: 1.0 }
        ];
      } else {
        splitConfigs = [
          { title: 'Project Kickoff & Architecture', daysOffset: 7, status: 'In Progress', progress: 20, pct: 0.5 },
          { title: 'Final Handover & Delivery', daysOffset: 30, status: 'Pending', progress: 0, pct: 0.5 }
        ];
      }

      const providedMilestones = Array.isArray(body.milestones) ? body.milestones : null;
      const msCols = await getValidTableColumns('project_milestones');
      const hasSortOrder = !msCols || msCols.has('sort_order');
      const hasOrderIndex = Boolean(msCols && msCols.has('order_index'));
      const milestoneIds = [];
      for (let i = 0; i < splitConfigs.length; i++) {
        const cfg = splitConfigs[i];
        const callerMs = providedMilestones?.[i] || {};
        const msId = callerMs.id || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
        milestoneIds.push(msId);
        await insertRowInTx(txExec, 'project_milestones', {
          id: msId,
          project_id: projectId,
          title: callerMs.title || cfg.title,
          due_date: callerMs.dueDate || new Date(Date.now() + cfg.daysOffset * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          status: callerMs.status || cfg.status,
          progress: callerMs.progress ?? cfg.progress,
          amount: callerMs.amount ?? Math.round(dealVal * cfg.pct),
          ...(hasSortOrder ? { sort_order: i } : {}),
          ...(hasOrderIndex ? { order_index: i } : {})
        });
      }

      await updateRowInTx(txExec, 'leads', leadId, {
        status: 'WON',
        probability: 100,
        sop_stage: 'Won — Advance Received',
        converted_client_id: clientId,
        converted_project_id: projectId,
        updated_at: new Date().toISOString()
      });

      const starterTaskDefs = [
        {
          title: 'Technical Discovery & Architecture Alignment',
          description: `Conduct technical alignment and verify third-party credentials for ${lead.company || lead.name}.`,
          priority: 'High',
          daysOffset: 3,
          estimatedHours: 6
        },
        {
          title: 'Workspace, Repository & Cloud Environment Provisioning',
          description: `Configure repository, staging endpoints, and database connection pools for ${lead.company || lead.name}.`,
          priority: 'Medium',
          daysOffset: 7,
          estimatedHours: 4
        },
        {
          title: 'Milestones & Deliverables Roadmap Sign-Off',
          description: `Lock in delivery schedule and client sign-off checkpoints for all ${splitConfigs.length} milestones.`,
          priority: 'High',
          daysOffset: 10,
          estimatedHours: 4
        }
      ];
      const callerTasks = Array.isArray(body.starterTasks) ? body.starterTasks : [];
      const insertedTaskIds = [];
      for (let i = 0; i < starterTaskDefs.length; i++) {
        const def = callerTasks[i] || {};
        const tId = def.id || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
        insertedTaskIds.push(tId);
        await insertRowInTx(txExec, 'tasks', {
          id: tId,
          title: def.title || starterTaskDefs[i].title,
          description: def.description || starterTaskDefs[i].description,
          client_id: clientId,
          project_id: projectId,
          assigned_to: def.assignedTo || accountMgr,
          priority: def.priority || starterTaskDefs[i].priority,
          status: 'TO DO',
          due_date: def.dueDate || new Date(Date.now() + starterTaskDefs[i].daysOffset * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          estimated_hours: def.estimatedHours ?? starterTaskDefs[i].estimatedHours,
          actual_hours: 0
        });
      }

      let createdAgreementId = null;
      if (body.createAgreement) {
        createdAgreementId = body.agreementId || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
        await insertRowInTx(txExec, 'agreements', {
          id: createdAgreementId,
          name: `${lead.company || lead.name} - Master Service Agreement`,
          agreement_type: 'Master Service Agreement',
          client_id: clientId,
          project_id: projectId,
          lead_id: leadId,
          start_date: todayStr,
          expiry_date: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          commercial_value: dealVal,
          status: 'Draft'
        });
      }

      let createdInvoiceId = null;
      if (body.createInitialInvoice && milestoneIds.length > 0) {
        const firstMsRows = await txQuery('SELECT * FROM project_milestones WHERE id = ? LIMIT 1', [milestoneIds[0]]);
        const firstMs = firstMsRows?.[0];
        if (firstMs) {
          createdInvoiceId = body.invoiceId || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
          const subtotal = Number(firstMs.amount) || 5000;
          const tax = Math.round(subtotal * 0.18);
          const total = subtotal + tax;
          const invNum = body.invoiceNumber || await generateNextDocNumberTx(txQuery, 'invoice');
          await insertRowInTx(txExec, 'invoices', {
            id: createdInvoiceId,
            invoice_number: invNum,
            currency: 'INR',
            client_id: clientId,
            client_name: lead.company || lead.name,
            project_id: projectId,
            issue_date: todayStr,
            due_date: firstMs.due_date || dueDate,
            items: [{
              description: `${lead.company || lead.name} - ${serviceType} - ${firstMs.title}`,
              quantity: 1,
              unitPrice: subtotal,
              total: subtotal,
              hsnSac: '998313'
            }],
            subtotal,
            discount_amount: 0,
            is_gst: true,
            gst_type: 'IGST',
            tax_rate: 18,
            tax,
            igst: tax,
            cgst: 0,
            sgst: 0,
            hsn_sac_code: '998313',
            total,
            paid_amount: 0,
            status: 'Sent',
            notes: `Generated from milestone: ${firstMs.title} (18% GST applied)`
          });
          await txExec('UPDATE project_milestones SET is_invoiced = 1, invoice_id = ? WHERE id = ?', [createdInvoiceId, firstMs.id]);
        }
      }

      // Sync or create partner_referrals row
      const matchedRefRows = await txQuery(
        'SELECT * FROM partner_referrals WHERE deleted_at IS NULL AND (lead_id = ? OR (client_email IS NOT NULL AND ? IS NOT NULL AND LOWER(client_email) = LOWER(?))) FOR UPDATE',
        [leadId, lead.email || null, lead.email || null]
      );
      const touchedRefIds = [];
      if (matchedRefRows && matchedRefRows.length > 0) {
        for (const r of matchedRefRows) {
          touchedRefIds.push(r.id);
          const pendingPay = Math.max(0, dealVal - (Number(r.total_paid) || 0));
          await txExec(
            "UPDATE partner_referrals SET client_id = ?, project_id = ?, deal_status = 'WON', sop_stage = 'Won — Advance Received', deal_value = ?, pending_payment = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            [clientId, projectId, dealVal, pendingPay, r.id]
          );
        }
      } else if (resolvedPartner) {
        const rawRate = Number(resolvedPartner.is_custom_rate && resolvedPartner.custom_commission_rate ? resolvedPartner.custom_commission_rate : resolvedPartner.commission_rate) || 0.10;
        const commRate = rawRate >= 1 ? rawRate / 100 : rawRate;
        const refId = body.referralId || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
        touchedRefIds.push(refId);
        await insertRowInTx(txExec, 'partner_referrals', {
          id: refId,
          partner_id: resolvedPartner.id,
          lead_id: leadId,
          client_id: clientId,
          project_id: projectId,
          client_name: lead.name,
          client_email: lead.email || null,
          client_phone: lead.phone || null,
          company: lead.company || lead.name,
          project_type: serviceType,
          deal_value: dealVal,
          total_paid: 0,
          pending_payment: dealVal,
          deal_status: 'WON',
          sop_stage: 'Won — Advance Received',
          payment_status: 'Pending',
          commission_rate: commRate,
          commission_earned: 0,
          commission_paid: 0,
          notes: 'Auto-linked during lead-to-client conversion.'
        });
      }

      await reconcileClientTotalValue({ clientId, query: txQuery, execute: txExec });

      const [fLead, fClient, fProj, fMs, fTasks, fRefs, fAgree, fInv] = await Promise.all([
        txQuery('SELECT * FROM leads WHERE id = ? LIMIT 1', [leadId]),
        txQuery('SELECT * FROM clients WHERE id = ? LIMIT 1', [clientId]),
        txQuery('SELECT * FROM projects WHERE id = ? LIMIT 1', [projectId]),
        txQuery('SELECT * FROM project_milestones WHERE project_id = ?', [projectId]),
        insertedTaskIds.length > 0
          ? txQuery(`SELECT * FROM tasks WHERE id IN (${insertedTaskIds.map(() => '?').join(',')})`, insertedTaskIds)
          : Promise.resolve([]),
        touchedRefIds.length > 0
          ? txQuery(`SELECT * FROM partner_referrals WHERE id IN (${touchedRefIds.map(() => '?').join(',')})`, touchedRefIds)
          : Promise.resolve([]),
        createdAgreementId ? txQuery('SELECT * FROM agreements WHERE id = ? LIMIT 1', [createdAgreementId]) : Promise.resolve([]),
        createdInvoiceId ? txQuery('SELECT * FROM invoices WHERE id = ? LIMIT 1', [createdInvoiceId]) : Promise.resolve([])
      ]);

      return {
        alreadyConverted: false,
        lead: parseDbJsonFields(sanitizeRowForTransport('leads', fLead[0])),
        client: parseDbJsonFields(sanitizeRowForTransport('clients', fClient[0])),
        project: parseDbJsonFields(sanitizeRowForTransport('projects', fProj[0])),
        milestones: (fMs || []).map((m) => parseDbJsonFields(sanitizeRowForTransport('project_milestones', m))),
        tasks: (fTasks || []).map((t) => parseDbJsonFields(sanitizeRowForTransport('tasks', t))),
        partnerReferrals: (fRefs || []).map((r) => parseDbJsonFields(sanitizeRowForTransport('partner_referrals', r))),
        agreement: fAgree?.[0] ? parseDbJsonFields(sanitizeRowForTransport('agreements', fAgree[0])) : null,
        invoice: fInv?.[0] ? parseDbJsonFields(sanitizeRowForTransport('invoices', fInv[0])) : null
      };
    });

    if (!result.alreadyConverted) {
      await writeServerAuditLog({
        userName: req.user.fullName,
        userRole: req.user.role,
        actionType: 'CONVERT_LEAD',
        entityType: 'Client',
        entityId: result.client?.id || leadId,
        description: `Converted won lead ${result.lead?.name || leadId} into client ${result.client?.company || ''} (${req.body?.milestoneSplit || '50/50'} split)`
      });
    }

    res.status(result.alreadyConverted ? 200 : 201).json({ success: true, data: result, mysqlPersisted: true });
  } catch (err) {
    console.error('[Lead Atomic Convert Error]', err.message);
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

app.post('/api/crm/milestones/:id/invoice', requireCrmModuleAccess('invoices', 'POST'), async (req, res) => {
  const { id: milestoneId } = req.params;
  const body = req.body || {};
  const isGst = body.isGst !== false;
  try {
    const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
    const outcome = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      const msRows = await txQuery('SELECT * FROM project_milestones WHERE id = ? FOR UPDATE', [milestoneId]);
      const milestone = msRows?.[0];
      if (!milestone) {
        const err = new Error('Milestone not found');
        err.statusCode = 404;
        throw err;
      }

      const projRows = await txQuery('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [milestone.project_id]);
      const project = projRows?.[0];
      if (!project) {
        const err = new Error('Parent project not found');
        err.statusCode = 404;
        throw err;
      }
      if (scope && !isRowVisibleToPartnership('projects', project, scope)) {
        const err = new Error('Forbidden: Project is outside your assigned partnership scope');
        err.statusCode = 403;
        throw err;
      }

      if (milestone.invoice_id) {
        const existingInvRows = await txQuery('SELECT * FROM invoices WHERE id = ? AND deleted_at IS NULL LIMIT 1', [milestone.invoice_id]);
        if (existingInvRows?.[0]) {
          return {
            alreadyInvoiced: true,
            invoice: parseDbJsonFields(sanitizeRowForTransport('invoices', existingInvRows[0])),
            milestone: parseDbJsonFields(sanitizeRowForTransport('project_milestones', milestone))
          };
        }
      }

      const clientRows = project.client_id
        ? await txQuery('SELECT * FROM clients WHERE id = ? AND deleted_at IS NULL LIMIT 1', [project.client_id])
        : [];
      const client = clientRows?.[0] || null;

      const invoiceId = body.invoiceId || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
      const invoiceNumber = body.invoiceNumber || await generateNextDocNumberTx(txQuery, 'invoice');
      const subtotal = Number(milestone.amount) || 5000;
      const taxRate = isGst ? 18 : 0;
      const tax = isGst ? Math.round(subtotal * 0.18) : 0;
      const total = subtotal + tax;
      const issueDate = body.issueDate || new Date().toISOString().split('T')[0];
      const dueDate = body.dueDate || milestone.due_date || new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      await insertRowInTx(txExec, 'invoices', {
        id: invoiceId,
        invoice_number: invoiceNumber,
        currency: 'INR',
        client_id: project.client_id || null,
        client_name: project.client_name || client?.company || client?.name || 'Client',
        project_id: project.id,
        issue_date: issueDate,
        due_date: dueDate,
        items: [{
          description: `${project.name} - ${milestone.title}`,
          quantity: 1,
          unitPrice: subtotal,
          total: subtotal,
          hsnSac: isGst ? '998313' : undefined
        }],
        subtotal,
        discount_amount: 0,
        is_gst: isGst,
        gst_type: isGst ? 'IGST' : 'NONE',
        tax_rate: taxRate,
        tax,
        igst: isGst ? tax : 0,
        cgst: 0,
        sgst: 0,
        client_gstin: client?.gst_tax_id || null,
        hsn_sac_code: isGst ? '998313' : null,
        total,
        paid_amount: 0,
        status: 'Sent',
        notes: body.notes || `Generated from milestone: ${milestone.title}${isGst ? ' (18% GST applied)' : ' (Non-GST)'}`
      });

      await txExec('UPDATE project_milestones SET is_invoiced = 1, invoice_id = ? WHERE id = ?', [invoiceId, milestoneId]);

      const [invRows, updatedMsRows] = await Promise.all([
        txQuery('SELECT * FROM invoices WHERE id = ? LIMIT 1', [invoiceId]),
        txQuery('SELECT * FROM project_milestones WHERE id = ? LIMIT 1', [milestoneId])
      ]);

      return {
        alreadyInvoiced: false,
        invoice: parseDbJsonFields(sanitizeRowForTransport('invoices', invRows[0])),
        milestone: parseDbJsonFields(sanitizeRowForTransport('project_milestones', updatedMsRows[0]))
      };
    });

    if (!outcome.alreadyInvoiced) {
      await writeServerAuditLog({
        userName: req.user.fullName,
        userRole: req.user.role,
        actionType: 'CREATE',
        entityType: 'Invoice',
        entityId: outcome.invoice?.id || milestoneId,
        description: `Generated invoice ${outcome.invoice?.invoice_number || ''} from milestone "${outcome.milestone?.title || milestoneId}"`
      });
    }

    res.status(outcome.alreadyInvoiced ? 200 : 201).json({ success: true, data: outcome, mysqlPersisted: true });
  } catch (err) {
    console.error('[Milestone Atomic Invoice Error]', err.message);
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

app.post('/api/crm/invoices/:id/mark-paid', requireCrmModuleAccess('invoices', 'PUT'), async (req, res) => {
  const { id: invoiceId } = req.params;
  const body = req.body || {};
  try {
    const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
    const outcome = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      const invRows = await txQuery('SELECT * FROM invoices WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [invoiceId]);
      const invoice = invRows?.[0];
      if (!invoice) {
        const err = new Error('Invoice not found');
        err.statusCode = 404;
        throw err;
      }
      if (scope && !isRowVisibleToPartnership('invoices', invoice, scope)) {
        const err = new Error('Forbidden: Invoice is outside your assigned partnership scope');
        err.statusCode = 403;
        throw err;
      }

      if (body.updates && typeof body.updates === 'object') {
        const metaUpdates = { ...body.updates };
        delete metaUpdates.status;
        delete metaUpdates.paidAmount;
        delete metaUpdates.paid_amount;
        if (Object.keys(metaUpdates).length > 0) {
          await updateRowInTx(txExec, 'invoices', invoiceId, metaUpdates);
        }
      }

      const settledRows = await txQuery(
        `SELECT COALESCE(SUM(amount), 0) AS paidTotal FROM payments WHERE invoice_id = ? AND deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL}`,
        [invoiceId]
      );
      const alreadyPaid = Number(settledRows?.[0]?.paidTotal) || 0;
      const remaining = Math.max(0, (Number(invoice.total) || 0) - alreadyPaid);

      let paymentId = null;
      if (remaining > 0) {
        paymentId = body.paymentId || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
        await insertRowInTx(txExec, 'payments', {
          id: paymentId,
          invoice_id: invoiceId,
          client_id: invoice.client_id || null,
          project_id: invoice.project_id || null,
          amount: remaining,
          payment_date: body.paymentDate || new Date().toISOString().split('T')[0],
          payment_method: body.paymentMethod || 'Bank Transfer',
          transaction_id: body.transactionId || `AUTO-REMIT-${Date.now().toString().slice(-6)}`,
          status: 'Paid',
          notes: body.notes || `[Workflow Automation] Reconciled when invoice #${invoice.invoice_number} was marked Paid.`
        });
      }

      await reconcilePaymentEntities({
        invoiceId,
        clientId: invoice.client_id,
        projectId: invoice.project_id,
        query: txQuery,
        execute: txExec
      });

      const [refreshedInvRows, insertedPayRows] = await Promise.all([
        txQuery('SELECT * FROM invoices WHERE id = ? LIMIT 1', [invoiceId]),
        paymentId ? txQuery('SELECT * FROM payments WHERE id = ? LIMIT 1', [paymentId]) : Promise.resolve([])
      ]);

      return {
        alreadyPaid: remaining === 0,
        invoice: parseDbJsonFields(sanitizeRowForTransport('invoices', refreshedInvRows[0])),
        payment: insertedPayRows?.[0] ? parseDbJsonFields(sanitizeRowForTransport('payments', insertedPayRows[0])) : null
      };
    });

    if (outcome.payment) {
      await writeServerAuditLog({
        userName: req.user.fullName,
        userRole: req.user.role,
        actionType: 'PAYMENT_RECORDED',
        entityType: 'Payment',
        entityId: outcome.payment.id,
        description: `Marked invoice ${outcome.invoice?.invoice_number || invoiceId} Paid and recorded ₹${Number(outcome.payment.amount || 0).toLocaleString('en-IN')}`
      });
    }

    res.json({ success: true, data: outcome, mysqlPersisted: true });
  } catch (err) {
    console.error('[Invoice Atomic Mark Paid Error]', err.message);
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Custom CRM Helper Endpoints (Next Sequence Numbers, Batching, Restores)
// ----------------------------------------------------------------------------
app.get('/api/crm/next-number/:type', async (req, res) => {
  const { type } = req.params;
  const year = new Date().getFullYear();
  try {
    if (type === 'invoice') {
      const rows = await query('SELECT invoice_number FROM invoices WHERE invoice_number LIKE ? ORDER BY created_at DESC LIMIT 1', [`INV-${year}-%`]);
      let nextSeq = 1;
      if (rows?.[0]?.invoice_number) {
        const parts = rows[0].invoice_number.split('-');
        const lastNum = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(lastNum)) nextSeq = lastNum + 1;
      }
      return res.json({ success: true, number: `INV-${year}-${String(nextSeq).padStart(4, '0')}` });
    }
    if (type === 'quotation') {
      const rows = await query('SELECT quotation_number FROM quotations WHERE quotation_number LIKE ? ORDER BY created_at DESC LIMIT 1', [`QT-${year}-%`]);
      let nextSeq = 1;
      if (rows?.[0]?.quotation_number) {
        const parts = rows[0].quotation_number.split('-');
        const lastNum = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(lastNum)) nextSeq = lastNum + 1;
      }
      return res.json({ success: true, number: `QT-${year}-${String(nextSeq).padStart(4, '0')}` });
    }
    res.status(400).json({ success: false, error: 'Invalid sequence type' });
  } catch (err) {
    res.json({ success: true, number: type === 'invoice' ? `INV-${year}-0001` : `QT-${year}-0001` });
  }
});

app.post('/api/crm/milestones/batch', requireCrmModuleAccess('projects', 'POST'), async (req, res) => {
  try {
    const { milestones } = req.body;
    if (!Array.isArray(milestones) || milestones.length === 0) {
      return res.status(400).json({ success: false, error: 'Milestones array is required' });
    }
    const msCols = await getValidTableColumns('project_milestones');
    const hasSortOrder = !msCols || msCols.has('sort_order');
    const hasOrderIndex = Boolean(msCols && msCols.has('order_index'));

    for (const m of milestones) {
      const id = m.id || (crypto.randomUUID ? crypto.randomUUID() : `ms_${crypto.randomBytes(8).toString('hex')}`);
      const orderIdx = Number(m.sort_order ?? m.sortOrder ?? m.order_index ?? m.orderIndex) || 0;
      const msRow = {
        id,
        project_id: m.project_id || m.projectId,
        title: m.title,
        description: m.description || null,
        amount: Number(m.amount) || 0,
        status: m.status || 'Pending',
        progress: Number(m.progress) || 0,
        due_date: m.due_date || m.dueDate || null,
        ...(hasSortOrder ? { sort_order: orderIdx } : {}),
        ...(hasOrderIndex ? { order_index: orderIdx } : {})
      };

      const sanitized = await sanitizeAndMapPayload('project_milestones', msRow);
      const keys = Object.keys(sanitized);
      if (keys.length > 0) {
        const colsSql = keys.map((k) => `\`${k}\``).join(', ');
        const placeholders = keys.map(() => '?').join(', ');
        const updatesSql = keys.filter((k) => k !== 'id').map((k) => `\`${k}\` = VALUES(\`${k}\`)`).join(', ');
        await execute(
          `INSERT INTO project_milestones (${colsSql}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${updatesSql}`,
          Object.values(sanitized)
        );
      }
    }
    res.status(201).json({
      success: true,
      count: milestones.length,
      mysqlPersisted: true
    });
  } catch (err) {
    console.error('[Milestones Batch Error]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/crm/:module/restore/:id', async (req, res) => {
  const { module, id } = req.params;
  const tableMap = {
    'leads': 'leads',
    'clients': 'clients',
    'projects': 'projects',
    'tasks': 'tasks',
    'invoices': 'invoices',
    'quotations': 'quotations',
    'payments': 'payments',
    'expenses': 'expenses',
    'agreements': 'agreements',
    'documents': 'documents',
    'credentials': 'credentials_vault',
    'credentials_vault': 'credentials_vault',
    'partners': 'partners',
    'partner-referrals': 'partner_referrals',
    'partner_referrals': 'partner_referrals',
    'partner-payouts': 'partner_payouts',
    'partner_payouts': 'partner_payouts',
    'partner-eod-reports': 'partner_eod_reports',
    'partner_eod_reports': 'partner_eod_reports',
    'demo-booking-requests': 'demo_booking_requests',
    'demo_booking_requests': 'demo_booking_requests',
    'partner-gametape-reviews': 'partner_gametape_reviews',
    'partner_gametape_reviews': 'partner_gametape_reviews',
    'issues': 'project_issues',
    'project_issues': 'project_issues',
    'events': 'calendar_events',
    'calendar_events': 'calendar_events',
    'notifications': 'notifications',
    'audit-logs': 'audit_logs',
    'audit_logs': 'audit_logs',
    'milestones': 'project_milestones',
    'project_milestones': 'project_milestones',
    'lead-activities': 'lead_activities',
    'lead_activities': 'lead_activities',
    'profiles': 'profiles'
  };
  const tableName = tableMap[module];
  if (!tableName) return res.status(400).json({ success: false, error: 'Unknown module' });
  const permKey = TABLE_PERMISSION_MAP[tableName];
  if (req.user.role !== 'Super Admin' && permKey && !hasModuleActionPermission(req.user, permKey, 'POST')) {
    return res.status(403).json({ success: false, error: 'Forbidden: Insufficient permissions to restore' });
  }
  try {
    await execute(`UPDATE \`${tableName}\` SET deleted_at = NULL WHERE id = ?`, [id]);
    crmEventHub.broadcast({ module, tableName, action: 'RESTORE', id, actorId: req.user?.id });
    res.json({ success: true, message: 'Record restored successfully', mysqlPersisted: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Bulk CRM Bootstrap Endpoint (/api/crm/all) — 100% MySQL, Permission Filtered
// ----------------------------------------------------------------------------
app.get('/api/crm/all', async (req, res) => {
  try {
    const canView = (mod) => req.user.role === 'Super Admin' || hasModuleActionPermission(req.user, mod, 'view');

    const fetchTable = async (table, allowed = true, orderCol = 'created_at', asc = false) => {
      if (!allowed) return [];
      const validCols = await getValidTableColumns(table);
      const hasDeletedAt = validCols ? validCols.has('deleted_at') : true;
      const sql = hasDeletedAt
        ? `SELECT * FROM \`${table}\` WHERE deleted_at IS NULL ORDER BY \`${orderCol}\` ${asc ? 'ASC' : 'DESC'}`
        : `SELECT * FROM \`${table}\` ORDER BY \`${orderCol}\` ${asc ? 'ASC' : 'DESC'}`;
      const rows = await query(sql);
      return (rows || []).map((r) => parseDbJsonFields(sanitizeRowForTransport(table, r)));
    };

    const allowLeads = canView('leads') || canView('partners');
    const allowClients = canView('clients') || canView('projects') || canView('finance');
    const allowProjects = canView('projects') || canView('tasks') || canView('issues');
    const allowFinance = canView('finance');
    const allowQuotations = allowFinance || canView('leads') || canView('clients');
    const allowPartners = canView('partners') || canView('finance') || (canView('leads') && req.user.role !== 'Partnership');
    const allowDocs = canView('documents') || canView('projects') || canView('clients');
    const allowVault = canView('vault');
    const allowAudit = canView('audit') || canView('settings');

    const partnershipScope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;

    const [
      profiles, rawLeads, rawLeadActivities, rawClients, rawProjects, rawMilestones, rawTasks,
      rawInvoices, rawPayments, rawExpenses, rawAgreements, rawAgreementTemplates, rawAgreementSigners, rawDocuments, rawCredentials,
      rawEvents, notifications, auditLogs, rawIssues, rawPartners, rawPartnerReferrals,
      rawPartnerPayouts, rawPartnerEodReports, rawDemoBookingRequests, rawGametapeReviews, rawQuotations
    ] = await Promise.all([
      fetchTable('profiles', true, 'created_at', true),
      fetchTable('leads', allowLeads),
      fetchTable('lead_activities', allowLeads),
      fetchTable('clients', allowClients),
      fetchTable('projects', allowProjects),
      fetchTable('project_milestones', allowProjects, 'created_at', true),
      fetchTable('tasks', canView('tasks') || canView('projects')),
      fetchTable('invoices', allowFinance),
      fetchTable('payments', allowFinance),
      fetchTable('expenses', allowFinance),
      fetchTable('agreements', allowDocs || allowFinance),
      fetchTable('agreement_templates', allowDocs || allowClients || allowLeads).catch(() => []),
      fetchTable('agreement_signers', allowDocs || allowClients || allowProjects || allowFinance, 'signer_order', true).catch(() => []),
      fetchTable('documents', allowDocs),
      fetchTable('credentials_vault', allowVault),
      fetchTable('calendar_events', canView('calendar'), 'start_time', true),
      fetchScopedNotificationsForUser(req.user).then((rows) => rows.map((r) => parseDbJsonFields(r))),
      fetchTable('audit_logs', allowAudit),
      fetchTable('project_issues', canView('issues') || canView('projects')),
      fetchTable('partners', allowPartners),
      fetchTable('partner_referrals', allowPartners),
      fetchTable('partner_payouts', allowPartners || allowFinance),
      fetchTable('partner_eod_reports', allowPartners),
      fetchTable('demo_booking_requests', allowPartners),
      fetchTable('partner_gametape_reviews', allowPartners),
      fetchTable('quotations', allowQuotations)
    ]);

    let agreementTemplates = rawAgreementTemplates;
    if ((allowDocs || allowClients || allowLeads) && (!agreementTemplates || agreementTemplates.length === 0)) {
      await ensureDefaultAgreementTemplates({ query, execute });
      agreementTemplates = await fetchTable('agreement_templates', true).catch(() => []);
    }

    const leads = filterRowsForPartnership('leads', rawLeads, partnershipScope);
    const leadActivities = filterRowsForPartnership('lead_activities', rawLeadActivities, partnershipScope);
    const clients = filterRowsForPartnership('clients', rawClients, partnershipScope);
    const projects = filterRowsForPartnership('projects', rawProjects, partnershipScope);
    const milestones = filterRowsForPartnership('project_milestones', rawMilestones, partnershipScope);
    const tasks = filterRowsForPartnership('tasks', rawTasks, partnershipScope);
    const invoices = filterRowsForPartnership('invoices', rawInvoices, partnershipScope);
    const payments = filterRowsForPartnership('payments', rawPayments, partnershipScope);
    const expenses = filterRowsForPartnership('expenses', rawExpenses, partnershipScope);
    const agreements = filterRowsForPartnership('agreements', rawAgreements, partnershipScope);
    const visibleAgreementIds = new Set(agreements.map((a) => a.id));
    const agreementSigners = (rawAgreementSigners || []).filter((s) => visibleAgreementIds.has(s.agreement_id));
    const documents = filterRowsForPartnership('documents', rawDocuments, partnershipScope);
    const credentials = filterRowsForPartnership('credentials_vault', rawCredentials, partnershipScope);
    const events = filterRowsForPartnership('calendar_events', rawEvents, partnershipScope);
    const issues = filterRowsForPartnership('project_issues', rawIssues, partnershipScope);
    const partners = filterRowsForPartnership('partners', rawPartners, partnershipScope);
    const partnerReferrals = filterRowsForPartnership('partner_referrals', rawPartnerReferrals, partnershipScope);
    const partnerPayouts = filterRowsForPartnership('partner_payouts', rawPartnerPayouts, partnershipScope);
    const partnerEodReports = filterRowsForPartnership('partner_eod_reports', rawPartnerEodReports, partnershipScope);
    const demoBookingRequests = filterRowsForPartnership('demo_booking_requests', rawDemoBookingRequests, partnershipScope);
    const gametapeReviews = filterRowsForPartnership('partner_gametape_reviews', rawGametapeReviews, partnershipScope);
    const quotations = filterRowsForPartnership('quotations', rawQuotations, partnershipScope);

    const dbStatus = await checkDbConnection();
    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      mysqlConnected: Boolean(dbStatus.connected),
      storageEngine: 'mysql',
      data: {
        profiles,
        leads,
        leadActivities,
        clients,
        projects,
        milestones,
        tasks,
        invoices,
        payments,
        expenses,
        agreements,
        agreementTemplates,
        agreementSigners,
        documents,
        credentials,
        events,
        notifications,
        auditLogs,
        issues,
        partners,
        partnerReferrals,
        partnerPayouts,
        partnerEodReports,
        demoBookingRequests,
        gametapeReviews,
        quotations
      }
    });
  } catch (err) {
    console.error('[CRM ALL] Error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Public Website Inbound Lead & ?ref= Partner Consultation Endpoint
// ----------------------------------------------------------------------------
const handleInboundLead = async (req, res) => {
  try {
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    if (!checkRateLimit(`lead:${clientIp}`, 25, 15 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Too many consultation requests. Please wait a few minutes and try again.' });
    }

    const data = { ...req.body };
    const hpTrap = data.botTrapField ?? data.bot_trap_field ?? data._hp ?? data.honeypot;
    if (hpTrap && String(hpTrap).trim().length > 0) {
      return res.status(400).json({ success: false, error: 'Invalid automated submission rejected' });
    }
    if (!data.name || !String(data.name).trim()) {
      return res.status(400).json({ success: false, error: 'Name is required' });
    }

    const leadId = data.id || (crypto.randomUUID ? crypto.randomUUID() : `lead_${crypto.randomBytes(8).toString('hex')}`);
    const refCodeRaw = (data.partnerCode || data.partner_code || data.referralCode || data.ref || '').trim().toUpperCase();

    // Resolve Partner server-side when visitor arrives via ?ref=CODE
    let matchedPartner = null;
    if (refCodeRaw) {
      const pRows = await query(
        'SELECT * FROM partners WHERE UPPER(referral_code) = ? AND deleted_at IS NULL LIMIT 1',
        [refCodeRaw]
      );
      matchedPartner = pRows?.[0] || null;
    }

    const dealValue = Number(data.estimatedDealValue || data.estimated_deal_value) || 0;
    const leadRecord = {
      id: leadId,
      name: String(data.name).trim(),
      company: (data.company && String(data.company).trim()) || 'Direct Client',
      phone: (data.phone && String(data.phone).trim()) || null,
      email: (data.email && String(data.email).trim().toLowerCase()) || null,
      whatsapp: (data.whatsapp && String(data.whatsapp).trim()) || (data.phone && String(data.phone).trim()) || null,
      location: data.location || 'Website Inbound Wizard',
      interested_service: data.interestedService || data.interested_service || data.service || 'AI Automation',
      estimated_deal_value: dealValue,
      probability: Number(data.probability) || 60,
      source: data.source || (matchedPartner ? `Partner Referral (${matchedPartner.referral_code})` : 'Website Diagnostic'),
      assigned_to: data.assignedTo || data.assigned_to || null,
      priority: data.priority || 'High',
      status: data.status || 'NEW',
      sop_stage: 'Prospect Identified',
      partner_id: matchedPartner?.id || null,
      partner_name: matchedPartner?.name || null,
      partner_code: matchedPartner?.referral_code || (refCodeRaw || null),
      notes: data.notes || null
    };

    const sanitizedLead = await sanitizeAndMapPayload('leads', leadRecord);
    const keys = Object.keys(sanitizedLead).map((k) => `\`${k}\``).join(', ');
    await execute(
      `INSERT INTO \`leads\` (${keys}) VALUES (${Object.keys(sanitizedLead).map(() => '?').join(', ')})`,
      Object.values(sanitizedLead)
    );

    // Atomically create PartnerReferral server-side when ?ref= matched a valid Partner
    let referralCreated = null;
    if (matchedPartner) {
      const refId = crypto.randomUUID ? crypto.randomUUID() : `ref_${crypto.randomBytes(8).toString('hex')}`;
      const commRate = matchedPartner.is_custom_rate && Number(matchedPartner.custom_commission_rate) > 0
        ? Number(matchedPartner.custom_commission_rate)
        : (Number(matchedPartner.commission_rate) || 0.10);

      const refRecord = {
        id: refId,
        partner_id: matchedPartner.id,
        lead_id: leadId,
        client_name: leadRecord.name,
        client_email: leadRecord.email,
        client_phone: leadRecord.phone,
        company: leadRecord.company,
        project_type: leadRecord.interested_service,
        sop_stage: 'Prospect Identified',
        deal_value: dealValue,
        total_paid: 0,
        cash_collected_amount: 0,
        pending_payment: dealValue,
        deal_status: 'NEW',
        payment_status: 'Pending',
        commission_rate: commRate,
        commission_earned: 0,
        commission_paid: 0,
        notes: `Inbound lead via ?ref=${matchedPartner.referral_code}. Service: ${leadRecord.interested_service}`
      };
      const sRef = await sanitizeAndMapPayload('partner_referrals', refRecord);
      const rKeys = Object.keys(sRef).map((k) => `\`${k}\``).join(', ');
      await execute(
        `INSERT INTO partner_referrals (${rKeys}) VALUES (${Object.keys(sRef).map(() => '?').join(', ')})`,
        Object.values(sRef)
      );
      referralCreated = refRecord;
    }

    await createInternalNotification({
      title: 'New High-Intent Diagnostic Lead ⚡',
      message: `${leadRecord.name} (${leadRecord.company}) requested blueprint for ${leadRecord.interested_service}.${matchedPartner ? ` [Partner: ${matchedPartner.name} / ${matchedPartner.referral_code}]` : ''}`,
      type: 'urgent',
      targetRole: 'leads',
      link: 'leads'
    });

    res.status(201).json({
      success: true,
      id: leadId,
      lead: leadRecord,
      referralLinked: Boolean(referralCreated),
      mysqlPersisted: true
    });
  } catch (err) {
    console.error('[Inbound Lead POST Error]:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
};

app.post('/api/leads', handleInboundLead);
app.post('/api/consultations', handleInboundLead);
app.post('/api/public/consultation', handleInboundLead);

app.post('/api/public/consultation/intent', async (req, res) => {
  const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  if (!checkRateLimit(`lead-intent:${clientIp}`, 25, 15 * 60 * 1000)) {
    return res.status(429).json({ success: false, error: 'Rate limit exceeded' });
  }
  const { leadId, channel, email, name, company, service } = req.body || {};
  const cleanChannel = channel === 'WhatsApp' ? 'WhatsApp VIP' : 'Calendly Strategy Call';
  try {
    let targetLeadId = leadId ? String(leadId).trim() : '';
    if (!targetLeadId && email) {
      const existing = await query(
        'SELECT id FROM leads WHERE LOWER(email) = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1',
        [String(email).trim().toLowerCase()]
      );
      targetLeadId = existing?.[0]?.id || '';
    }

    const intentStamp = `[${cleanChannel} Opened @ ${new Date().toISOString()}]`;
    if (targetLeadId) {
      await execute(
        'UPDATE leads SET notes = CASE WHEN notes IS NULL OR notes = "" THEN ? ELSE CONCAT(notes, "\n", ?) END WHERE id = ? AND deleted_at IS NULL',
        [intentStamp, intentStamp, targetLeadId]
      );
      const actId = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
      const sAct = await sanitizeAndMapPayload('lead_activities', {
        id: actId,
        lead_id: targetLeadId,
        user_name: 'Website Visitor',
        activity_type: 'Meeting',
        notes: `Visitor clicked ${cleanChannel} CTA from Consultation Modal.`
      });
      await execute(
        `INSERT INTO lead_activities (${Object.keys(sAct).map((k) => `\`${k}\``).join(', ')}) VALUES (${Object.keys(sAct).map(() => '?').join(', ')})`,
        Object.values(sAct)
      ).catch(() => {});
    } else if (email || name) {
      const fallbackId = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
      const sLead = await sanitizeAndMapPayload('leads', {
        id: fallbackId,
        name: String(name || 'Website Visitor').trim(),
        company: String(company || 'Direct Client').trim(),
        email: email ? String(email).trim().toLowerCase() : null,
        interested_service: String(service || 'AI Automation Consultation').trim(),
        source: `Website ${cleanChannel}`,
        priority: 'High',
        status: 'NEW',
        notes: intentStamp
      });
      await execute(
        `INSERT INTO leads (${Object.keys(sLead).map((k) => `\`${k}\``).join(', ')}) VALUES (${Object.keys(sLead).map(() => '?').join(', ')})`,
        Object.values(sLead)
      );
      targetLeadId = fallbackId;
    }

    await createInternalNotification({
      title: `${cleanChannel} Clicked 📅`,
      message: `${name || email || 'A prospect'} clicked ${cleanChannel} from the Diagnostic Wizard.`,
      type: 'info',
      targetRole: 'leads',
      link: 'leads'
    });

    res.json({ success: true, leadId: targetLeadId || null });
  } catch (err) {
    console.warn('[Consultation Intent Track Note]:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// CRM Dashboard Analytics Summary Endpoint
// ----------------------------------------------------------------------------
app.get('/api/crm/stats', authenticateStaff, async (req, res) => {
  try {
    const [leadsCount] = await query('SELECT COUNT(*) as count FROM leads WHERE deleted_at IS NULL');
    const [clientsCount] = await query('SELECT COUNT(*) as count FROM clients WHERE deleted_at IS NULL');
    const [projectsCount] = await query('SELECT COUNT(*) as count FROM projects WHERE deleted_at IS NULL');
    const [invoicesSum] = await query('SELECT COALESCE(SUM(total), 0) as totalRevenue, COALESCE(SUM(paid_amount), 0) as totalCollected FROM invoices WHERE deleted_at IS NULL');

    res.json({
      success: true,
      stats: {
        totalLeads: leadsCount ? leadsCount.count : 0,
        totalClients: clientsCount ? clientsCount.count : 0,
        activeProjects: projectsCount ? projectsCount.count : 0,
        totalRevenue: invoicesSum ? Number(invoicesSum.totalRevenue) : 0,
        totalCollected: invoicesSum ? Number(invoicesSum.totalCollected) : 0
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ----------------------------------------------------------------------------
// Catch-all 404 for unmapped API endpoints
// ----------------------------------------------------------------------------
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});

// ----------------------------------------------------------------------------
// Static Assets & Single-Page Application (SPA) Fallback
// ----------------------------------------------------------------------------
const candidatePaths = [
  path.resolve(__dirname, 'dist'),
  path.resolve(__dirname, 'public'),
  path.resolve(__dirname, 'backend', 'public')
];
const distPath = candidatePaths.find((p) => fs.existsSync(p) && fs.existsSync(path.join(p, 'index.html')))
  || (fs.existsSync(candidatePaths[0]) ? candidatePaths[0] : null);

if (distPath && fs.existsSync(distPath)) {
  app.use(express.static(distPath, {
    maxAge: '1d',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (filePath.endsWith('.mjs')) {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      }
    }
  }));

  app.use((req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
} else {
  app.use((req, res) => {
    res.status(200).send(`
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>AGX Node.js Server Active</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #07090E; color: #fff; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; text-align: center; }
          .card { background: #121620; border: 1px solid #1E2536; border-radius: 16px; padding: 40px; max-width: 520px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
          h1 { color: #CCFF00; margin-top: 0; font-size: 26px; }
          p { color: #94A3B8; font-size: 15px; line-height: 1.6; }
          .badge { display: inline-block; background: rgba(204,255,0,0.1); color: #CCFF00; border: 1px solid rgba(204,255,0,0.3); padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; margin-bottom: 16px; }
          code { background: #07090E; padding: 2px 6px; border-radius: 4px; color: #E2E8F0; font-family: monospace; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="badge">HOSTINGER DEPLOYMENT READY</div>
          <h1>AGX Server is Running</h1>
          <p>The Node.js Express server is active on <code>agxperience.com</code>.</p>
          <p>Run <code>npm run build</code> to generate the frontend bundle in <code>dist/</code>.</p>
          <p><a href="/api/health" style="color: #CCFF00; text-decoration: none; font-weight: 600;">Check API Health &amp; Database Status &rarr;</a></p>
        </div>
      </body>
      </html>
    `);
  });
}

// Start Server & Run Idempotent Schema Alignment
app.listen(PORT, HOST, async () => {
  console.log(`====================================================`);
  console.log(`🚀 AGX Node.js Server running on http://${HOST}:${PORT}`);
  console.log(`📡 Health Check: http://${HOST}:${PORT}/api/health`);
  console.log(`🌍 Target Domain: agxperience.com`);
  console.log(`====================================================`);

  try {
    const dbStatus = await checkDbConnection();
    if (dbStatus.connected) {
      await ensureSchemaIntegrity({ query, execute });
      await ensureDefaultAgreementTemplates({ query, execute });
    }
  } catch (e) {
    console.warn('[DB] Database verification notice:', e.message);
  }
});
