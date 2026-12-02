import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { searchLeads, createLead, updateLead, logLeadActivity } from './tools/leads.js';
import { searchClients, createClient, updateClient } from './tools/clients.js';
import { listProjects, createProject, updateProject, updateMilestone } from './tools/projects.js';
import { getTasks, createTask, updateTask } from './tools/tasks.js';
import {
  getFinancialSummary,
  listInvoices,
  createInvoice,
  recordPayment,
  createQuotation,
  recordExpense,
  recordPartnerPayout,
} from './tools/finance.js';
import { getUpcomingEvents, scheduleEvent } from './tools/calendar.js';
import {
  getDailyBriefing,
  convertLeadToClient,
  listIssues,
  resolveIssue,
  calculatePartnerCommissions,
  createPartnerReferral,
} from './tools/operations.js';
import {
  listAgreements,
  listDocuments,
  addDocumentLink,
  queryVaultCredentials,
  getAuditLogs,
  getCompanySettings,
  listTrash,
  listPartnerEodReports,
  listDemoRequests,
  listQuotations,
  listExpenses,
  createIssue,
  createMilestone,
  getTeamWorkload,
  issueCreditNote,
  getOverdueInvoices,
} from './tools/extended.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.MCP_HTTP_PORT || process.env.PORT || 3333);
const CONFIGURED_TOKEN = (process.env.API_AUTH_TOKEN || '').trim();

const TOOL_HANDLERS: Record<string, (args: any) => Promise<any>> = {
  get_daily_briefing: () => getDailyBriefing(),
  get_financial_summary: () => getFinancialSummary(),
  search_leads: (a) => searchLeads(a || {}),
  create_lead: (a) => createLead(a || {}),
  update_lead: (a) => updateLead(a || {}),
  log_lead_activity: (a) => logLeadActivity(a || {}),
  convert_lead_to_client: (a) => convertLeadToClient(a || {}),
  search_clients: (a) => searchClients(a || {}),
  create_client: (a) => createClient(a || {}),
  update_client: (a) => updateClient(a || {}),
  list_projects: (a) => listProjects(a || {}),
  create_project: (a) => createProject(a || {}),
  update_project: (a) => updateProject(a || {}),
  update_milestone: (a) => updateMilestone(a || {}),
  get_tasks: (a) => getTasks(a || {}),
  create_task: (a) => createTask(a || {}),
  update_task: (a) => updateTask(a || {}),
  list_invoices: (a) => listInvoices(a || {}),
  create_invoice: (a) => createInvoice(a || {}),
  record_payment: (a) => recordPayment(a || {}),
  create_quotation: (a) => createQuotation(a || {}),
  record_expense: (a) => recordExpense(a || {}),
  list_issues: (a) => listIssues(a || {}),
  resolve_issue: (a) => resolveIssue(a || {}),
  calculate_partner_commissions: (a) => calculatePartnerCommissions(a || {}),
  create_partner_referral: (a) => createPartnerReferral(a || {}),
  record_partner_payout: (a) => recordPartnerPayout(a || {}),
  get_upcoming_events: (a) => getUpcomingEvents(a || {}),
  schedule_event: (a) => scheduleEvent(a || {}),
  list_agreements: (a) => listAgreements(a || {}),
  list_documents: (a) => listDocuments(a || {}),
  add_document_link: (a) => addDocumentLink(a || {}),
  query_vault_credentials: (a) => queryVaultCredentials(a || {}),
  get_audit_logs: (a) => getAuditLogs(a || {}),
  get_company_settings: () => getCompanySettings(),
  list_trash: (a) => listTrash(a || {}),
  list_partner_eod_reports: (a) => listPartnerEodReports(a || {}),
  list_demo_requests: (a) => listDemoRequests(a || {}),
  list_quotations: (a) => listQuotations(a || {}),
  list_expenses: (a) => listExpenses(a || {}),
  create_issue: (a) => createIssue(a || {}),
  create_milestone: (a) => createMilestone(a || {}),
  get_team_workload: () => getTeamWorkload(),
  issue_credit_note: (a) => issueCreditNote(a || {}),
  get_overdue_invoices: () => getOverdueInvoices(),
};

const CAMEL_TO_SNAKE_ALIASES: Record<string, string> = {
  getdailybriefing: 'get_daily_briefing',
  getfinancialsummary: 'get_financial_summary',
  searchleads: 'search_leads',
  createlead: 'create_lead',
  updatelead: 'update_lead',
  logleadactivity: 'log_lead_activity',
  convertleadtoclient: 'convert_lead_to_client',
  searchclients: 'search_clients',
  createclient: 'create_client',
  updateclient: 'update_client',
  listprojects: 'list_projects',
  createproject: 'create_project',
  updateproject: 'update_project',
  updatemilestone: 'update_milestone',
  createmilestone: 'create_milestone',
  gettasks: 'get_tasks',
  createtask: 'create_task',
  updatetask: 'update_task',
  getteamworkload: 'get_team_workload',
  listinvoices: 'list_invoices',
  createinvoice: 'create_invoice',
  issuecreditnote: 'issue_credit_note',
  getoverdueinvoices: 'get_overdue_invoices',
  recordpayment: 'record_payment',
  createquotation: 'create_quotation',
  listquotations: 'list_quotations',
  recordexpense: 'record_expense',
  listexpenses: 'list_expenses',
  listissues: 'list_issues',
  createissue: 'create_issue',
  resolveissue: 'resolve_issue',
  calculatepartnercommissions: 'calculate_partner_commissions',
  createpartnerreferral: 'create_partner_referral',
  recordpartnerpayout: 'record_partner_payout',
  listpartnereodreports: 'list_partner_eod_reports',
  listdemorequests: 'list_demo_requests',
  listagreements: 'list_agreements',
  listdocuments: 'list_documents',
  adddocumentlink: 'add_document_link',
  queryvaultcredentials: 'query_vault_credentials',
  getauditlogs: 'get_audit_logs',
  getcompanysettings: 'get_company_settings',
  listtrash: 'list_trash',
  getupcomingevents: 'get_upcoming_events',
  scheduleevent: 'schedule_event',
};

function normalizeToolName(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/^\/?api\/tools\//i, '');
  if (TOOL_HANDLERS[cleaned]) return cleaned;
  const compact = cleaned.replace(/[-_\s]/g, '').toLowerCase();
  return CAMEL_TO_SNAKE_ALIASES[compact] || cleaned;
}

function isBearerAuthorized(authHeader?: string): boolean {
  if (!CONFIGURED_TOKEN) return false;
  const match = String(authHeader || '').match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const supplied = match[1].trim();
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(CONFIGURED_TOKEN, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const app = express();
app.use(express.json({ limit: '1mb' }));

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
        return cb(null, true);
      }
      if (origin === 'https://agxperience.netlify.app' || origin === 'https://chat.openai.com' || origin === 'https://chatgpt.com') {
        return cb(null, true);
      }
      return cb(new Error('Origin not allowed by MCP CORS policy'));
    },
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'OPTIONS'],
  })
);

function requireMcpAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!CONFIGURED_TOKEN) {
    return res.status(503).json({
      success: false,
      error: 'MCP HTTP Server misconfigured: API_AUTH_TOKEN environment variable is required.',
    });
  }
  if (!isBearerAuthorized(req.headers.authorization)) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Valid Bearer API_AUTH_TOKEN is required.',
    });
  }
  return next();
}

app.get(['/health', '/api/mcp/health'], (_req, res) => {
  res.json({
    status: 'ok',
    service: 'agx-crm-mcp-http',
    database: 'mysql',
    port: PORT,
    toolsCount: Object.keys(TOOL_HANDLERS).length,
    authConfigured: Boolean(CONFIGURED_TOKEN),
  });
});

app.get(['/openapi.json', '/openapi-auth.json'], (_req, res) => {
  const specPath = path.resolve(__dirname, '../openapi.json');
  if (!fs.existsSync(specPath)) {
    return res.status(404).json({ error: 'openapi.json not found' });
  }
  return res.type('application/json').send(fs.readFileSync(specPath, 'utf8'));
});

app.post('/api/tools/:toolName', requireMcpAuth, async (req, res) => {
  const rawToolParam = Array.isArray(req.params.toolName) ? req.params.toolName[0] : req.params.toolName;
  const toolKey = normalizeToolName(String(rawToolParam || ''));
  const handler = TOOL_HANDLERS[toolKey];
  if (!handler) {
    return res.status(404).json({
      success: false,
      error: `Unknown MCP tool: ${String(rawToolParam || '')}`,
      available_tools: Object.keys(TOOL_HANDLERS),
    });
  }
  try {
    const result = await handler(req.body || {});
    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || String(err),
    });
  }
});

app.post('/mcp', requireMcpAuth, async (req, res) => {
  const toolName = normalizeToolName(req.body?.tool || req.body?.toolName || req.body?.name || '');
  const args = req.body?.arguments || req.body?.input || req.body?.params || {};
  const handler = TOOL_HANDLERS[toolName];
  if (!handler) {
    return res.status(404).json({
      success: false,
      error: `Unknown MCP tool: ${toolName}`,
      available_tools: Object.keys(TOOL_HANDLERS),
    });
  }
  try {
    const result = await handler(args);
    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || String(err),
    });
  }
});

app.listen(PORT, () => {
  console.log(`[AGX CRM MCP HTTP Server] Listening cleanly on http://localhost:${PORT} (${Object.keys(TOOL_HANDLERS).length} canonical tools)`);
});
