import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles, Cpu, Terminal, CheckCircle2, Copy, Check, ExternalLink,
  Bot, RefreshCw, Zap, ShieldCheck, Database, Smartphone, Play,
  Code2, ArrowRight, Activity, Search, AlertCircle, Key, Radio, Layers,
  CheckSquare, MessageSquare, ChevronRight, CornerDownRight, Server,
  Sliders, ArrowUpRight, HelpCircle, Info, AlertTriangle, BookOpen,
  ChevronDown, CheckCheck
} from 'lucide-react';
import { useCrmStore } from '../../lib/crmStore';
import { apiClient } from '../../lib/apiClient';
import { toast } from '../../lib/toastStore';
import { BotAvatar } from 'bot-avatars';
import { ThinkingOrb } from 'thinking-orbs';
import { BorderBeam } from 'border-beam';

interface McpSettingsSectionProps {
  store: ReturnType<typeof useCrmStore>;
}

type GuideTab = 'claude' | 'antigravity' | 'cursor' | 'chatgpt' | 'gemini';

interface ConnectedAccount {
  id: GuideTab;
  name: string;
  provider: string;
  type: string;
  status: 'Active' | 'Ready' | 'Configured';
  transport: string;
  portOrPath: string;
  authMethod: string;
  activeToolsCount: number;
  iconBg: string;
  iconColor: string;
  description: string;
  capabilities: string[];
}

interface AiActivityLog {
  id: string;
  timestamp: string;
  aiPlatform: 'Claude Desktop' | 'ChatGPT' | 'Cursor' | 'Gemini' | 'Antigravity';
  toolUsed: string;
  summary: string;
  status: 'Success' | 'Failed';
}

const MCP_TOOLS_CATALOG = [
  {
    module: 'Executive Intelligence & Sales',
    badge: 'AI Strategy',
    tools: [
      { name: 'get_daily_briefing', desc: '10-second morning briefing: today\'s follow-ups, urgent tasks, and overdue receivables.', args: ['none'] },
      { name: 'convert_lead_to_client', desc: 'Deal Won pipeline: marks Won, creates client, starts project & assigns onboarding tasks.', args: ['lead_name', 'project_name', 'project_value', 'service_type'] }
    ]
  },
  {
    module: 'Leads & Pipeline',
    badge: 'CRM Core',
    tools: [
      { name: 'search_leads', desc: 'Search leads by name, company, email, phone, or pipeline stage.', args: ['query', 'status', 'priority', 'limit'] },
      { name: 'create_lead', desc: 'Capture a prospect with contact details, deal size, and priority.', args: ['name', 'company', 'estimated_deal_value', 'priority'] },
      { name: 'update_lead', desc: 'Move deal across pipeline stages (NEW -> QUALIFIED -> WON) and set follow-ups.', args: ['id', 'status', 'estimated_deal_value', 'next_follow_up'] },
      { name: 'log_lead_activity', desc: 'Log phone calls, WhatsApp messages, meeting summaries, or notes.', args: ['lead_name', 'activity_type', 'notes', 'set_next_follow_up'] }
    ]
  },
  {
    module: 'Clients & Accounts',
    badge: 'Relations',
    tools: [
      { name: 'search_clients', desc: 'Find active client profiles, lifetime values, and primary contacts.', args: ['query', 'status', 'limit'] },
      { name: 'create_client', desc: 'Convert won lead into a client profile or create a fresh client account.', args: ['name', 'company', 'email', 'total_value'] },
      { name: 'update_client', desc: 'Update contact info, billing details, status, or client account notes.', args: ['company', 'status', 'phone', 'notes'] }
    ]
  },
  {
    module: 'Projects & Sprints',
    badge: 'Operations',
    tools: [
      { name: 'list_projects', desc: 'Filter projects by status (PLANNING, IN PROGRESS, COMPLETED) or manager.', args: ['status', 'client_name', 'project_manager'] },
      { name: 'create_project', desc: 'Initialize project with scope, deadline, and commercial budget.', args: ['name', 'client_name', 'service_type', 'project_value', 'due_date'] },
      { name: 'update_project', desc: 'Update progress percentage (0-100%), status, priority, or delivery dates.', args: ['name', 'progress', 'status', 'due_date'] },
      { name: 'create_milestone', desc: 'Add a project milestone with target deadline and commercial payment amount.', args: ['project_name', 'title', 'due_date', 'amount'] },
      { name: 'update_milestone', desc: 'Update milestone progress %, completion status, or billing state.', args: ['title', 'progress', 'status', 'is_invoiced'] }
    ]
  },
  {
    module: 'Tasks & Engineering Workload',
    badge: 'Workflows',
    tools: [
      { name: 'get_tasks', desc: 'Retrieve tasks due today, urgent tasks, or filter by assignee.', args: ['status', 'priority', 'assigned_to', 'due_today'] },
      { name: 'create_task', desc: 'Create a new task linked to project, client, or sales lead.', args: ['title', 'priority', 'assigned_to', 'due_date', 'project_name'] },
      { name: 'update_task', desc: 'Mark completed or update status, actual hours, and notes.', args: ['title', 'status', 'actual_hours', 'assigned_to'] },
      { name: 'get_team_workload', desc: 'Check team capacity, open tasks, overdue counts, and estimated vs actual hours per assignee.', args: ['none'] }
    ]
  },
  {
    module: 'Finance, Invoices, Quotes & Expenses',
    badge: 'Revenue',
    tools: [
      { name: 'get_financial_summary', desc: 'Total invoiced, collected revenue, outstanding balances, and pipeline margin.', args: ['none'] },
      { name: 'list_quotations', desc: 'Search and inspect commercial proposals and quotations by client or status.', args: ['client_name', 'status', 'limit'] },
      { name: 'create_quotation', desc: '1-Click proposal quotation generator with itemized deliverables & 18% GST.', args: ['client_name', 'amount', 'items', 'valid_days'] },
      { name: 'list_invoices', desc: 'Filter and inspect client invoices by payment state (Paid, Overdue, Draft).', args: ['client_name', 'status', 'limit'] },
      { name: 'create_invoice', desc: 'Issue milestone invoice with GST calculation, due dates, and payment notes.', args: ['client_name', 'amount', 'due_days', 'notes'] },
      { name: 'issue_credit_note', desc: 'Issue a GST-aligned Credit Note document linked to a parent invoice.', args: ['invoice_number', 'credit_amount', 'reason'] },
      { name: 'get_overdue_invoices', desc: 'Overdue collectibles checker with copyable payment reminder text.', args: ['none'] },
      { name: 'record_payment', desc: 'Record received payment, mark invoice paid, and update client balance.', args: ['invoice_number', 'amount', 'payment_method'] },
      { name: 'list_expenses', desc: 'List expenses and calculate total operating spend by category.', args: ['category', 'limit'] },
      { name: 'record_expense', desc: 'Record operational expense, SaaS tool, or cloud cost with vendor details.', args: ['amount', 'description', 'category', 'vendor'] }
    ]
  },
  {
    module: 'Calendar & Schedule',
    badge: 'Meetings',
    tools: [
      { name: 'get_upcoming_events', desc: 'Fetch upcoming client meetings, demos, and deadlines for next 7-30 days.', args: ['days_ahead', 'event_type', 'limit'] },
      { name: 'schedule_event', desc: 'Schedule new client follow-up, demo call, or project deadline.', args: ['title', 'start_time', 'meeting_url', 'client_name'] }
    ]
  },
  {
    module: 'Partners, SOP Reports & Legal',
    badge: 'Channels',
    tools: [
      { name: 'calculate_partner_commissions', desc: 'Track affiliate referral revenue, tier commission calculations, and pending payouts.', args: ['partner_code', 'partner_name'] },
      { name: 'create_partner_referral', desc: 'Log a client or deal referral under an affiliate partner with commission attribution.', args: ['partner_name', 'client_name', 'deal_value', 'deal_status'] },
      { name: 'record_partner_payout', desc: 'Record a commission payout with 5% TDS Sec 194H withholding & voucher number.', args: ['partner_code', 'amount', 'transaction_ref'] },
      { name: 'list_partner_eod_reports', desc: 'List daily partner EOD reports submitted through the Partner Portal.', args: ['partner_name', 'reviewed', 'limit'] },
      { name: 'list_demo_requests', desc: 'List partner-submitted product demo requests in the Demo Queue.', args: ['status', 'partner_name', 'limit'] },
      { name: 'list_agreements', desc: 'List contracts, NDAs, MSAs, and agreements by client or status.', args: ['client_id', 'agreement_type', 'status'] }
    ]
  },
  {
    module: 'Issues & Quality Assurance',
    badge: 'Support',
    tools: [
      { name: 'create_issue', desc: 'Log internal QA bugs, UI revisions, or change requests with auto ticket numbers.', args: ['title', 'description', 'project_name', 'priority'] },
      { name: 'list_issues', desc: 'List QA issues and bug tickets filtered by status, priority, or project.', args: ['status', 'priority', 'project_name'] },
      { name: 'resolve_issue', desc: 'Mark issue resolved or closed with technical resolution notes.', args: ['ticket_number', 'resolution_notes', 'status'] }
    ]
  },
  {
    module: 'Documents, Vault, Settings & Governance',
    badge: 'Governance',
    tools: [
      { name: 'list_documents', desc: 'Search documents, contracts, and uploaded asset links in CRM.', args: ['doc_type', 'client_id', 'project_id'] },
      { name: 'add_document_link', desc: 'Save a verified specification, design, or deliverable link into Documents Vault.', args: ['title', 'file_url', 'doc_type', 'client_name'] },
      { name: 'query_vault_credentials', desc: 'Inspect credential vault metadata, environments, and rotation reminders (secrets remain masked).', args: ['platform_or_client', 'environment'] },
      { name: 'get_company_settings', desc: 'Read organization profile, GSTIN, default tax/FX rates, and remittance config.', args: ['none'] },
      { name: 'list_trash', desc: 'List soft-deleted CRM records currently recoverable from Trash & Recycle Bin.', args: ['module', 'limit'] },
      { name: 'get_audit_logs', desc: 'Query system security audit logs, data mutations, and change history.', args: ['user_name', 'action_type', 'entity_type', 'limit'] }
    ]
  }
];

const TOTAL_REGISTERED_MCP_TOOLS = MCP_TOOLS_CATALOG.reduce((sum, cat) => sum + cat.tools.length, 0);

const CONNECTED_ACCOUNTS: ConnectedAccount[] = [
  {
    id: 'claude',
    name: 'Claude Desktop',
    provider: 'Anthropic',
    type: 'Local Desktop Subprocess',
    status: 'Ready',
    transport: 'stdio pipe',
    portOrPath: 'mcp-server/dist/index.js',
    authMethod: 'Direct Stdio IPC',
    activeToolsCount: TOTAL_REGISTERED_MCP_TOOLS,
    iconBg: 'bg-amber-50 text-amber-600 border-amber-200',
    iconColor: '#D97706',
    description: 'Subprocess communication via stdio JSON-RPC. Look for the hammer icon to manage leads, tasks, and financials directly in chat.',
    capabilities: ['Full CRUD Access', 'Instant MySQL Sync', 'Lead & Deal Pipeline', 'Financial Analytics']
  },
  {
    id: 'antigravity',
    name: 'Google Antigravity IDE',
    provider: 'Google DeepMind',
    type: 'Built-in Agent Tooling',
    status: 'Active',
    transport: 'Stdio Process',
    portOrPath: '~/.gemini/config/mcp_config.json',
    authMethod: 'Local Stdio',
    activeToolsCount: TOTAL_REGISTERED_MCP_TOOLS,
    iconBg: 'bg-cyan-50 text-cyan-600 border-cyan-200',
    iconColor: '#0891B2',
    description: 'Native agent integration inside Antigravity. The AI pair programmer uses AGX CRM tools to query sprints, tasks, and client specs.',
    capabilities: ['Autonomous Agent Tools', 'Project Milestone Status', 'DB Schema Insights', 'Live Task Management']
  },
  {
    id: 'cursor',
    name: 'Cursor IDE',
    provider: 'Anysphere',
    type: 'Code Editor Feature',
    status: 'Ready',
    transport: 'MCP JSON-RPC 2.0',
    portOrPath: '.cursor/mcp.json',
    authMethod: 'Local Process',
    activeToolsCount: TOTAL_REGISTERED_MCP_TOOLS,
    iconBg: 'bg-blue-50 text-blue-600 border-blue-200',
    iconColor: '#2563EB',
    description: 'Integrated directly into Cursor editor settings. Query bugs, tasks, and client requirements in inline agent chat.',
    capabilities: ['Task & Bug Lookup', 'Project Milestone Status', 'Sprint Auditing', 'Inline Editor Calls']
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT Assistant',
    provider: 'OpenAI (Mobile & Web)',
    type: 'Cloud / Hosted REST Bridge',
    status: 'Ready',
    transport: 'HTTP REST / OpenAPI 3.0',
    portOrPath: 'YOUR_DOMAIN/api/tools/:name',
    authMethod: 'Bearer Token (Encrypted)',
    activeToolsCount: TOTAL_REGISTERED_MCP_TOOLS,
    iconBg: 'bg-emerald-50 text-emerald-600 border-emerald-200',
    iconColor: '#059669',
    description: 'Exposed via authenticated OpenAPI 3.0 endpoint (/api/tools/* & /mcp). Allows remote AI clients to manage leads and tasks securely with Bearer token auth.',
    capabilities: ['24/7 Cloud Available', 'Mobile Voice Dictation', 'Task & Lead CRUD', 'No Laptop Needed']
  },
  {
    id: 'gemini',
    name: 'Google Gemini & Automations',
    provider: 'Google DeepMind',
    type: 'REST API / Webhook Bridge',
    status: 'Configured',
    transport: 'Function Declarations / POST',
    portOrPath: 'POST /api/tools/:name',
    authMethod: 'Bearer Token Header',
    activeToolsCount: TOTAL_REGISTERED_MCP_TOOLS,
    iconBg: 'bg-purple-50 text-purple-600 border-purple-200',
    iconColor: '#7C3AED',
    description: 'Exposes standard REST endpoints callable from Google AI Studio, custom Python scripts, n8n, or Zapier automations.',
    capabilities: ['Automated Reporting', 'n8n & Zapier Triggers', 'Scheduled Batch Sync', 'Webhook Dispatch']
  }
];

const AI_ACTOR_PATTERN = /AI Assistant|Cloud AI|MCP|Claude|ChatGPT|OpenAI|Cursor|Gemini|Antigravity/i;

const mapAuditToAiLogs = (auditLogs: any[] = []): AiActivityLog[] => {
  return auditLogs
    .filter((log) => AI_ACTOR_PATTERN.test(String(log.userName || log.user_name || '')))
    .slice(0, 6)
    .map((log) => ({
      id: log.id || `audit-${Math.random().toString(36).slice(2)}`,
      timestamp: log.createdAt ? new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recent',
      aiPlatform: (/claude/i.test(String(log.userName || '')) ? 'Claude Desktop'
        : /chatgpt|openai/i.test(String(log.userName || '')) ? 'ChatGPT'
        : /cursor/i.test(String(log.userName || '')) ? 'Cursor'
        : /gemini/i.test(String(log.userName || '')) ? 'Gemini'
        : 'Antigravity') as AiActivityLog['aiPlatform'],
      toolUsed: String(log.action || log.actionType || 'mutation').toLowerCase().replace(/\s+/g, '_'),
      summary: String(log.details || log.description || `${log.entityType || 'CRM'} update by ${log.userName || 'AI Assistant'}`),
      status: 'Success' as const,
    }));
};

export const McpSettingsSection: React.FC<McpSettingsSectionProps> = ({ store }) => {
  const { leads, clients, projects, tasks, isMySQLConnected } = store;

  const [activeGuideTab, setActiveGuideTab] = useState<GuideTab>('claude');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isTestingPing, setIsTestingPing] = useState(false);
  const [pingLatency, setPingLatency] = useState<number | null>(null);
  const [pingOverrideLogs, setPingOverrideLogs] = useState<AiActivityLog[]>([]);
  const aiLogs = useMemo(() => {
    const liveLogs = mapAuditToAiLogs(store.auditLogs);
    return [...pingOverrideLogs, ...liveLogs].slice(0, 6);
  }, [pingOverrideLogs, store.auditLogs]);
  const [toolSearch, setToolSearch] = useState('');
  const [activeModuleFilter, setActiveModuleFilter] = useState<string>('All');

  const totalToolsCount = useMemo(
    () => MCP_TOOLS_CATALOG.reduce((sum, cat) => sum + cat.tools.length, 0),
    []
  );
  const moduleFilterOptions = useMemo(
    () => ['All', ...MCP_TOOLS_CATALOG.map((cat) => cat.module)],
    []
  );

  // Copy helper with feedback
  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success('Copied to Clipboard', `Configuration snippet copied.`);
    setTimeout(() => {
      setCopiedKey(null);
    }, 2500);
  };

  // Test Connection handler (checks live API health + CRM stats endpoint)
  const handleTestPing = async () => {
    setIsTestingPing(true);
    const start = performance.now();
    try {
      const [healthRes, statsRes] = await Promise.all([
        apiClient.get<any>('/health'),
        apiClient.get<any>('/crm/stats')
      ]);
      const latency = Math.max(1, Math.round(performance.now() - start));
      const healthPayload = (healthRes as any)?.data ?? healthRes;
      const isHealthy = Boolean(
        healthPayload?.status === 'healthy' ||
        healthPayload?.database?.connected ||
        (healthRes as any)?.success
      );
      if (!isHealthy) {
        throw new Error((healthRes as any)?.error || 'Backend health check returned failure');
      }
      setPingLatency(latency);
      toast.success('API & Database Healthy', `Health & CRM stats responded in ${latency}ms.`);

      const totalCount = statsRes?.data?.totalRecords ?? statsRes?.data?.leads ?? 'verified';
      const dbLabel = healthPayload?.database?.connected ? `MySQL Connected (${healthPayload?.database?.mode || 'MySQL'})` : 'DB Unreachable';
      const newLog: AiActivityLog = {
        id: `log-${Date.now()}`,
        timestamp: 'Just now',
        aiPlatform: 'Antigravity',
        toolUsed: 'health_and_stats_check',
        summary: `Verified /api/health & /api/crm/stats (${latency}ms • ${dbLabel} • records: ${totalCount})`,
        status: 'Success'
      };
      setPingOverrideLogs(prev => [newLog, ...prev.slice(0, 3)]);
    } catch (err: any) {
      const failLog: AiActivityLog = {
        id: `log-${Date.now()}`,
        timestamp: 'Just now',
        aiPlatform: 'Antigravity',
        toolUsed: 'health_and_stats_check',
        summary: `Connection check failed: ${err?.message || 'Server unreachable'}`,
        status: 'Failed'
      };
      setPingOverrideLogs(prev => [failLog, ...prev.slice(0, 3)]);
      toast.error('Connection Check Failed', err?.message || 'Could not reach backend API server.');
    } finally {
      setIsTestingPing(false);
    }
  };

  // Filtered tools
  const filteredTools = useMemo(() => {
    return MCP_TOOLS_CATALOG.filter(cat => {
      if (activeModuleFilter !== 'All' && cat.module !== activeModuleFilter) return false;
      return true;
    }).map(cat => {
      if (!toolSearch.trim()) return cat;
      const q = toolSearch.toLowerCase().trim();
      return {
        ...cat,
        tools: cat.tools.filter(t => 
          t.name.toLowerCase().includes(q) || 
          t.desc.toLowerCase().includes(q) || 
          cat.module.toLowerCase().includes(q)
        )
      };
    }).filter(cat => cat.tools.length > 0);
  }, [toolSearch, activeModuleFilter]);

  const claudeDesktopConfig = `{
  "mcpServers": {
    "agx-crm": {
      "command": "node",
      "args": [
        "<PROJECT_ROOT>/mcp-server/dist/index.js"
      ],
      "env": {
        "API_BASE_URL": "http://localhost:3000/api",
        "DATABASE_ENGINE": "mysql"
      }
    }
  }
}`;

  const antigravityMcpConfig = `{
  "mcpServers": {
    "agx-crm": {
      "command": "node",
      "args": [
        "<PROJECT_ROOT>/mcp-server/dist/index.js"
      ]
    }
  }
}`;

  const cursorMcpConfig = `{
  "mcpServers": {
    "agx-crm": {
      "command": "node",
      "args": [
        "<PROJECT_ROOT>/mcp-server/dist/index.js"
      ]
    }
  }
}`;

  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <div className="space-y-6 text-gray-900">
      {/* 1. Header Hub Overview Banner */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200/90 shadow-sm space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-gray-100 pb-6">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-black text-[#CCFF00] flex items-center justify-center font-bold shadow-md shrink-0">
              <Cpu size={28} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-gray-500">
                  Model Context Protocol
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-[#CCFF00] text-black">
                  v1.6.1 Standard
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Dual Transport (Stdio + HTTP)
                </span>
              </div>
              <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                AI & Model Context Protocol (MCP) Hub
              </h2>
              <p className="text-xs sm:text-sm text-gray-500 max-w-2xl mt-1 leading-relaxed">
                Connect <strong>Claude Desktop</strong>, <strong>ChatGPT</strong>, <strong>Gemini</strong>, and <strong>Cursor</strong> directly into your AGX CRM database. 
                Manage leads, assign tasks, review finances, and update client records simply by chatting in natural language.
              </p>
            </div>
          </div>

          {/* Test Connection Button & Ping Diagnostics */}
          <BorderBeam size="md" active={isTestingPing} colorVariant="ocean" strength={0.85}>
            <div className="flex items-center gap-3 bg-gray-50 p-2.5 rounded-2xl border border-gray-200/80 self-start lg:self-auto shrink-0">
              <div className="px-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                  <Database size={13} className="text-emerald-600" />
                  <span>MySQL Database Engine</span>
                </div>
                <span className="text-[11px] font-mono text-gray-500">
                  Latency: <strong className="text-gray-900">{pingLatency ? `${pingLatency}ms` : '--'}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={handleTestPing}
                disabled={isTestingPing}
                className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 active:scale-95 text-[#CCFF00] font-bold text-xs transition-all flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
              >
                {isTestingPing ? (
                  <ThinkingOrb state="working" size={20} theme="dark" aria-label="Testing MCP bridge..." />
                ) : (
                  <RefreshCw size={13} />
                )}
                <span>{isTestingPing ? 'Pinging...' : 'Test Connection'}</span>
              </button>
            </div>
          </BorderBeam>
        </div>

        {/* High-Contrast KPIs Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider block">Available Tools</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl font-black text-gray-900 tabular-nums">{totalToolsCount}</span>
              <span className="text-xs font-bold text-emerald-600">Across {MCP_TOOLS_CATALOG.length} Modules</span>
            </div>
            <span className="text-[11px] text-gray-500 block mt-0.5">Leads, Tasks, Finance & Calendar</span>
          </div>

          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider block">Connected AI Channels</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl font-black text-gray-900 tabular-nums">{CONNECTED_ACCOUNTS.length}</span>
              <span className="text-xs font-bold text-indigo-600">Supported</span>
            </div>
            <span className="text-[11px] text-gray-500 block mt-0.5">Claude, Antigravity, Cursor, ChatGPT, Gemini</span>
          </div>

          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider block">HTTP Bridge Port</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl font-black text-gray-900 font-mono">3333</span>
              <span className="text-xs font-bold text-gray-400">/tcp</span>
            </div>
            <span className="text-[11px] text-gray-500 block mt-0.5">REST API & OpenAPI 3.0 Ready</span>
          </div>

          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider block">Live Managed Records</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl font-black text-purple-600 tabular-nums">
                {leads.length + clients.length + projects.length + tasks.length}
              </span>
              <span className="text-xs font-bold text-purple-600">Records</span>
            </div>
            <span className="text-[11px] text-gray-500 block mt-0.5">Instant two-way reflection</span>
          </div>
        </div>
      </div>

      {/* 1.5. Non-Technical Explainer: What is MCP? */}
      <div className="bg-gradient-to-br from-neutral-900 via-black to-neutral-950 rounded-3xl p-6 sm:p-8 text-white border border-neutral-800 shadow-xl space-y-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-[#CCFF00]/5 rounded-full blur-3xl pointer-events-none" />
        
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-800 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#CCFF00] text-black flex items-center justify-center font-bold shadow-md shrink-0">
              <Zap size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#CCFF00]">
                  Beginner's Fast Track
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/10 text-neutral-300">
                  Zero Jargon
                </span>
              </div>
              <h3 className="text-xl font-black text-white tracking-tight mt-0.5">
                What is MCP? (Explained in 30 Seconds)
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-neutral-800/80 px-3.5 py-2 rounded-2xl border border-neutral-700/60 self-start md:self-auto">
            <Terminal size={14} className="text-[#CCFF00]" />
            <span className="text-xs text-neutral-300">
              Prerequisite Check: <code className="bg-black/60 px-1.5 py-0.5 rounded text-neutral-200 font-mono text-[11px]">node -v</code> (v18+)
            </span>
          </div>
        </div>

        {/* 3 Simple Pieces Visual Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-neutral-900/90 border border-neutral-800 space-y-2">
            <div className="flex items-center gap-2 text-[#CCFF00]">
              <Bot size={18} />
              <span className="text-xs font-black uppercase tracking-wider">1. The Brain (AI App)</span>
            </div>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Claude Desktop, Antigravity IDE, Cursor, or ChatGPT. It understands your natural language questions.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-neutral-900/90 border border-[#CCFF00]/30 space-y-2 relative">
            <div className="flex items-center gap-2 text-[#CCFF00]">
              <Cpu size={18} />
              <span className="text-xs font-black uppercase tracking-wider">2. The Cable (MCP Server)</span>
            </div>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Like a universal USB cable. A small helper script (<code className="text-white break-all">mcp-server/dist/index.js</code>) that gives the AI "hands" to perform real database operations.
            </p>
            <span className="absolute top-3 right-3 text-[10px] font-mono font-extrabold text-black bg-[#CCFF00] px-2 py-0.5 rounded-full">
              Bridge
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-neutral-900/90 border border-neutral-800 space-y-2">
            <div className="flex items-center gap-2 text-emerald-400">
              <Database size={18} />
              <span className="text-xs font-black uppercase tracking-wider">3. The Hands (CRM Data)</span>
            </div>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Your live MySQL / Hostinger database holding all sales leads, team tasks, projects, and invoices.
            </p>
          </div>
        </div>

        {/* Quick Tip Box */}
        <div className="p-3.5 bg-neutral-800/60 rounded-2xl border border-neutral-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-neutral-300">
            <Info size={16} className="text-[#CCFF00] shrink-0" />
            <span>
              <strong>Non-Technical Rule of Thumb:</strong> You only ever need to copy the configuration snippet once, paste it into your app's settings, and restart the app!
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleCopy('MCP_SETUP_GUIDE_FOR_BEGINNERS.md', 'offline-guide-name')}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-mono text-[11px] font-bold flex items-center gap-1.5 transition-colors self-start sm:self-auto cursor-pointer shrink-0"
          >
            <BookOpen size={13} className="text-[#CCFF00]" />
            <span>{copiedKey === 'offline-guide-name' ? 'Filename Copied!' : 'Guide: MCP_SETUP_GUIDE_FOR_BEGINNERS.md'}</span>
          </button>
        </div>
      </div>

      {/* 2. Connected AI Accounts & Assistant Cards */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
              <Bot className="text-black" size={20} />
              Connected AI Accounts & Clients via MCP
            </h3>
            <p className="text-xs text-gray-500">
              Active configuration endpoints, protocol status, and capabilities for each conversational AI client.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full self-start sm:self-auto flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {CONNECTED_ACCOUNTS.length} Adapters Configured
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CONNECTED_ACCOUNTS.map((acc) => (
            <div
              key={acc.id}
              className="bg-white border border-gray-200/90 rounded-3xl p-5 hover:border-black/40 hover:shadow-md transition-all flex flex-col justify-between space-y-4 group"
            >
              <div className="space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0">
                      {acc.id === 'claude' && <BotAvatar type="mech" state={isTestingPing ? 'working' : 'default'} size={48} />}
                      {acc.id === 'antigravity' && <BotAvatar type="droid" state="default" size={48} />}
                      {acc.id === 'cursor' && <BotAvatar type="hexagon" state="default" size={48} />}
                      {acc.id === 'chatgpt' && <BotAvatar type="star" state="default" size={48} />}
                      {acc.id === 'gemini' && <BotAvatar type="clover" state="default" size={48} />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-black text-gray-900">{acc.name}</h4>
                        <div className="flex items-center gap-1.5">
                          {acc.id === 'claude' && <ThinkingOrb state="weaving" size={20} aria-label="Claude Reasoning" />}
                          {acc.id === 'antigravity' && <ThinkingOrb state="working" size={20} aria-label="Antigravity Active" />}
                          {acc.id === 'cursor' && <ThinkingOrb state="solving" size={20} aria-label="Cursor Solving" />}
                          {acc.id === 'chatgpt' && <ThinkingOrb state="composing" size={20} aria-label="ChatGPT Composing" />}
                          {acc.id === 'gemini' && <ThinkingOrb state="connecting" size={20} aria-label="Gemini Connecting" />}
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {acc.status}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs text-gray-500 font-medium">
                        {acc.provider} • <span className="font-mono text-[11px] text-gray-600">{acc.type}</span>
                      </span>
                    </div>
                  </div>

                  <span className="text-[10px] font-mono text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-bold">
                    {acc.transport}
                  </span>
                </div>

                {/* Description */}
                <p className="text-xs text-gray-600 leading-relaxed">
                  {acc.description}
                </p>

                {/* Capabilities Pills */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {acc.capabilities.map((cap, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-lg bg-gray-100 text-gray-700 text-[10px] font-semibold border border-gray-200/60"
                    >
                      ✓ {cap}
                    </span>
                  ))}
                </div>
              </div>

              {/* Card Footer */}
              <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-gray-500 font-mono text-[11px] min-w-0">
                  <Key size={13} className="text-gray-400 shrink-0" />
                  <span className="truncate min-w-0">{acc.portOrPath}</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveGuideTab(acc.id);
                    const el = document.getElementById('setup-guide-anchor');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="font-bold text-xs text-black group-hover:text-indigo-600 flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                >
                  <span>View Setup Guide</span>
                  <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Live AI Execution Log */}
      <div className="bg-white border border-gray-200/90 rounded-3xl p-6 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <Activity className="text-black" size={18} />
            <h4 className="text-sm font-black text-gray-900">Recent AI Execution & Audit Trail</h4>
          </div>
          <span className="text-[11px] font-mono text-gray-400">Live CRM Database Event Stream</span>
        </div>

        <div className="divide-y divide-gray-100 border border-gray-100 rounded-2xl overflow-hidden bg-gray-50/50">
          {aiLogs.length === 0 ? (
            <div className="p-6 text-center text-xs text-gray-500">
              No recent CRM telemetry events logged yet. Click <strong>Test Connection</strong> above or perform a CRM mutation to stream live events.
            </div>
          ) : aiLogs.map((log) => {
            const avatarType = log.aiPlatform === 'Claude Desktop' ? 'mech'
              : log.aiPlatform === 'Antigravity' ? 'droid'
              : log.aiPlatform === 'ChatGPT' ? 'star'
              : log.aiPlatform === 'Cursor' ? 'hexagon' : 'clover';

            return (
              <div key={log.id} className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-white transition-colors">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="shrink-0 flex items-center">
                    <BotAvatar type={avatarType} state="default" size={28} />
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                    log.aiPlatform === 'Claude Desktop' ? 'bg-amber-100 text-amber-900 border border-amber-200' :
                    log.aiPlatform === 'Antigravity' ? 'bg-cyan-100 text-cyan-900 border border-cyan-200' :
                    log.aiPlatform === 'ChatGPT' ? 'bg-emerald-100 text-emerald-900 border border-emerald-200' :
                    log.aiPlatform === 'Cursor' ? 'bg-blue-100 text-blue-900 border border-blue-200' :
                    'bg-purple-100 text-purple-900 border border-purple-200'
                  }`}>
                    {log.aiPlatform}
                  </span>

                  <span className="font-mono font-bold text-gray-900 bg-white px-2 py-0.5 rounded-md border border-gray-200 text-[11px]">
                    {log.toolUsed}()
                  </span>

                  <span className="text-gray-700 font-medium">
                    {log.summary}
                  </span>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto text-[11px] font-mono text-gray-400">
                  <span className="flex items-center gap-1 text-emerald-600 font-bold">
                    <CheckCircle2 size={12} /> {log.status}
                  </span>
                  <span>•</span>
                  <span>{log.timestamp}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Complete Setup Guides for Each Assistant */}
      <div id="setup-guide-anchor" className="bg-white border border-gray-200/90 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        <div>
          <div className="flex items-center gap-2 text-[#799900]">
            <Sparkles size={16} />
            <span className="text-xs font-mono font-bold uppercase tracking-wider">Step-by-Step Integration</span>
          </div>
          <h3 className="text-xl font-black text-gray-900 mt-1">
            Connect Your Preferred AI Assistant
          </h3>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Select an assistant below to copy the ready-to-use configuration file or connection URL.
          </p>
        </div>

        {/* Clean Segmented Tab Switcher (5 AI Platforms) */}
        <div role="tablist" aria-label="AI assistant setup guides" className="flex items-center gap-2 bg-gray-100 p-1.5 rounded-2xl overflow-x-auto scrollbar-none w-full">
          {[
            { id: 'claude', name: 'Claude Desktop', icon: Bot },
            { id: 'antigravity', name: 'Google Antigravity IDE', icon: Terminal },
            { id: 'cursor', name: 'Cursor IDE', icon: Code2 },
            { id: 'chatgpt', name: 'ChatGPT (Mobile & Web)', icon: Smartphone },
            { id: 'gemini', name: 'Google Gemini & REST', icon: Sparkles }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeGuideTab === tab.id;
            return (
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                key={tab.id}
                onClick={() => setActiveGuideTab(tab.id as GuideTab)}
                className={`py-2 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap ${
                  isActive
                    ? 'bg-black text-white shadow-sm'
                    : 'text-gray-600 hover:text-black hover:bg-gray-200/70'
                }`}
              >
                <Icon size={14} className={isActive ? 'text-[#CCFF00]' : 'text-gray-500'} />
                <span>{tab.name}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Claude Desktop */}
        {activeGuideTab === 'claude' && (
          <div className="space-y-5">
            <div className="p-4 bg-amber-50/90 border border-amber-200 rounded-2xl text-xs text-amber-950 leading-relaxed flex items-start gap-3">
              <Bot className="text-amber-600 shrink-0 mt-0.5" size={18} />
              <div>
                <strong className="font-black block text-amber-900 mb-0.5">Claude Desktop Integration (Windows & Mac):</strong>
                Claude Desktop launches the AGX MCP server as a local background process on your machine. Everything you ask Claude to update (leads, tasks, projects) takes effect immediately in your live MySQL CRM database!
              </div>
            </div>

            {/* Step 1: File Paths */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-black text-[#CCFF00] flex items-center justify-center text-[10px] font-black">1</span>
                <span>Open your Claude Configuration folder (5-Second Shortcut)</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 text-xs flex items-center gap-1">
                      🪟 Windows Shortcut:
                    </span>
                    <span className="text-[10px] font-mono text-gray-500 bg-gray-200/80 px-2 py-0.5 rounded">Press Win + R</span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Press <kbd className="px-1.5 py-0.5 bg-white border border-gray-300 rounded text-[10px] font-bold">Win + R</kbd>, paste this and press Enter:
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-white p-2 rounded-xl border border-gray-200 font-mono text-[11px] text-gray-800">
                    <span className="truncate min-w-0">%APPDATA%\Claude</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('%APPDATA%\\Claude', 'win-run-path')}
                      aria-label="Copy Windows configuration path"
                      className="text-gray-500 hover:text-black cursor-pointer p-1 rounded hover:bg-gray-100 shrink-0"
                      title="Copy Windows Run command"
                    >
                      {copiedKey === 'win-run-path' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                    </button>
                  </div>
                  <span className="text-[10px] text-gray-500 block">
                    Inside that folder, open <code>claude_desktop_config.json</code> with Notepad (create it if missing).
                  </span>
                </div>

                <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 text-xs flex items-center gap-1">
                      🍎 macOS Shortcut:
                    </span>
                    <span className="text-[10px] font-mono text-gray-500 bg-gray-200/80 px-2 py-0.5 rounded">Finder Cmd+Shift+G</span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    In Finder, press <kbd className="px-1.5 py-0.5 bg-white border border-gray-300 rounded text-[10px] font-bold">Cmd + Shift + G</kbd>, paste this:
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-white p-2 rounded-xl border border-gray-200 font-mono text-[11px] text-gray-800">
                    <span className="truncate min-w-0">~/Library/Application Support/Claude</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('~/Library/Application Support/Claude', 'mac-path')}
                      aria-label="Copy macOS configuration path"
                      className="text-gray-500 hover:text-black cursor-pointer p-1 rounded hover:bg-gray-100 shrink-0"
                      title="Copy Mac path"
                    >
                      {copiedKey === 'mac-path' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                    </button>
                  </div>
                  <span className="text-[10px] text-gray-500 block">
                    Open <code>claude_desktop_config.json</code> with TextEdit.
                  </span>
                </div>
              </div>
            </div>

            {/* Step 2: Code Window */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-black text-[#CCFF00] flex items-center justify-center text-[10px] font-black shrink-0">2</span>
                  <span>Paste this exact snippet into your file</span>
                </h4>
                <button
                  type="button"
                  onClick={() => handleCopy(claudeDesktopConfig, 'claude-json')}
                  className="px-3 py-1.5 rounded-xl bg-black text-[#CCFF00] hover:bg-neutral-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 transition-all"
                >
                  {copiedKey === 'claude-json' ? <Check size={14} className="text-[#CCFF00]" /> : <Copy size={14} />}
                  <span>{copiedKey === 'claude-json' ? 'Copied!' : 'Copy Config'}</span>
                </button>
              </div>

              <div className="bg-[#0b0e14] rounded-2xl border border-gray-800 overflow-hidden shadow-lg">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-800 bg-[#07090e]">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <span className="text-[11px] font-mono text-gray-400 ml-2">claude_desktop_config.json</span>
                  </div>
                  <span className="text-[10px] font-mono text-gray-500">JSON (Forward Slashes /)</span>
                </div>
                <pre className="p-4 font-mono text-xs text-emerald-400 overflow-x-auto leading-relaxed">
                  {claudeDesktopConfig}
                </pre>
              </div>
            </div>

            {/* Step 3: Restart & Verify */}
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-950 flex items-start gap-3">
              <CheckCircle2 className="text-emerald-600 shrink-0 mt-0.5" size={18} />
              <div>
                <strong className="font-bold text-emerald-900 block mb-0.5">
                  Step 3: Completely quit and reopen Claude Desktop
                </strong>
                <span>
                  Make sure Claude is closed from your taskbar or system tray (next to the clock). When you re-open Claude, look at the bottom right corner of the chat box: a 🔨 <strong>Hammer icon</strong> will appear with all {totalToolsCount} CRM tools ready!
                </span>
              </div>
            </div>

            {/* Step 4: Real Prompts */}
            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-3">
              <h4 className="text-xs font-black text-gray-900 flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-black text-[#CCFF00] flex items-center justify-center text-[10px] font-black shrink-0">4</span>
                <span>Ready-to-Use Natural Language Prompts (Click to Copy):</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  'Add a new lead: Rajesh from TechCorp, phone +91 9876543210, value ₹2.5L, high priority.',
                  'Move Rajesh to Proposal Sent and set next follow-up for Friday 3 PM.',
                  'What are my top 5 urgent tasks due today across all client projects?',
                  'Give me a financial summary: how much revenue was collected and what invoices are overdue?'
                ].map((prompt, pIdx) => (
                  <button
                    type="button"
                    key={pIdx}
                    onClick={() => handleCopy(prompt, `prompt-${pIdx}`)}
                    className="p-3 bg-white hover:bg-gray-100 rounded-xl border border-gray-200 text-left text-gray-800 font-mono text-[11px] transition-colors cursor-pointer group flex items-start justify-between gap-2"
                  >
                    <span>💬 "{prompt}"</span>
                    <span className="shrink-0 text-gray-400 group-hover:text-black">
                      {copiedKey === `prompt-${pIdx}` ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Antigravity IDE */}
        {activeGuideTab === 'antigravity' && (
          <div className="space-y-5">
            <div className="p-4 bg-cyan-50 border border-cyan-200 rounded-2xl text-xs text-cyan-950 leading-relaxed flex items-start gap-3">
              <Terminal className="text-cyan-700 shrink-0 mt-0.5" size={18} />
              <div>
                <strong className="font-black block text-cyan-900 mb-0.5">Native Google Antigravity IDE Integration:</strong>
                Antigravity comes with built-in Model Context Protocol support. The AI agent can inspect project requirements, query tasks, and update client statuses directly while pair-programming with you!
              </div>
            </div>

            {/* Method A: UI Steps */}
            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-3 text-xs">
              <h4 className="text-xs font-black text-gray-900 flex items-center gap-1.5 uppercase tracking-wider">
                <span className="w-5 h-5 rounded-full bg-black text-[#CCFF00] flex items-center justify-center text-[10px] font-black shrink-0">1</span>
                <span>Option A: Add via Antigravity Settings UI (Click-by-Click)</span>
              </h4>
              <ol className="list-decimal list-inside space-y-1.5 text-gray-700 leading-relaxed">
                <li>In the top right or sidebar menu, click <strong>Additional Options (...) &gt; MCP Servers</strong>.</li>
                <li>Click <strong>+ Add New MCP Server</strong>.</li>
                <li>Choose <strong>Stdio (Local Command)</strong>:
                  <div className="mt-2 sm:ml-4 p-3 bg-white rounded-xl border border-gray-200 font-mono text-[11px] space-y-1 min-w-0">
                    <div><strong>Server Name:</strong> <code className="text-indigo-600">agx-crm</code></div>
                    <div><strong>Command:</strong> <code className="text-indigo-600">node</code></div>
                    <div className="min-w-0 break-all"><strong>Arguments:</strong> <code className="text-indigo-600 break-all">&lt;PROJECT_ROOT&gt;/mcp-server/dist/index.js</code></div>
                  </div>
                </li>
                <li>Click <strong>Save</strong>. The agent automatically discovers all {totalToolsCount} tools!</li>
              </ol>
            </div>

            {/* Method B: Global Config File */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-black text-[#CCFF00] flex items-center justify-center text-[10px] font-black shrink-0">2</span>
                  <span className="min-w-0 break-all">Option B: Add to Global Config File (<code>~/.gemini/config/mcp_config.json</code>)</span>
                </h4>
                <button
                  type="button"
                  onClick={() => handleCopy(antigravityMcpConfig, 'antigravity-json')}
                  className="px-3 py-1.5 rounded-xl bg-black text-[#CCFF00] hover:bg-neutral-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 transition-all shrink-0"
                >
                  {copiedKey === 'antigravity-json' ? <Check size={14} className="text-[#CCFF00]" /> : <Copy size={14} />}
                  <span>{copiedKey === 'antigravity-json' ? 'Copied!' : 'Copy Config'}</span>
                </button>
              </div>

              <div className="bg-[#0b0e14] rounded-2xl border border-gray-800 overflow-hidden shadow-lg">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-800 bg-[#07090e]">
                  <span className="text-[11px] font-mono text-gray-400">~/.gemini/config/mcp_config.json</span>
                  <span className="text-[10px] font-mono text-gray-500">JSON</span>
                </div>
                <pre className="p-4 font-mono text-xs text-cyan-400 overflow-x-auto leading-relaxed">
                  {antigravityMcpConfig}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Cursor IDE */}
        {activeGuideTab === 'cursor' && (
          <div className="space-y-4">
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl text-xs text-blue-950 leading-relaxed flex items-start gap-3">
              <Code2 className="text-blue-600 shrink-0 mt-0.5" size={18} />
              <div>
                <strong className="font-black block text-blue-900 mb-0.5">Cursor IDE Integration:</strong>
                Configure Cursor to query active engineering tickets, client requirements, and database tables straight from your code editor chat.
              </div>
            </div>

            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-2.5 text-xs">
              <h4 className="text-xs font-black text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-black text-[#CCFF00] flex items-center justify-center text-[10px] font-black shrink-0">1</span>
                <span>Visual Setup via Cursor Settings</span>
              </h4>
              <ol className="list-decimal list-inside space-y-1.5 text-gray-700 leading-relaxed">
                <li>Click the <strong>Gear icon ⚙️</strong> in Cursor top-right to open Settings.</li>
                <li>In the left sidebar, click <strong>Features &gt; MCP Servers</strong>.</li>
                <li>Click <strong>+ Add New MCP Server</strong>:
                  <ul className="list-disc list-inside mt-1 sm:ml-4 space-y-1 text-gray-600 font-mono text-[11px] min-w-0">
                    <li><strong>Name:</strong> agx-crm</li>
                    <li><strong>Type:</strong> command</li>
                    <li className="min-w-0 break-all"><strong>Command:</strong> node &quot;&lt;PROJECT_ROOT&gt;/mcp-server/dist/index.js&quot;</li>
                  </ul>
                </li>
                <li>A green dot will appear indicating the server is <strong>Connected</strong>!</li>
              </ol>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-black text-[#CCFF00] flex items-center justify-center text-[10px] font-black shrink-0">2</span>
                  <span>Alternative: Project <code>.cursor/mcp.json</code> file</span>
                </h4>
                <button
                  type="button"
                  onClick={() => handleCopy(cursorMcpConfig, 'cursor-json')}
                  className="px-3 py-1.5 rounded-xl bg-black text-[#CCFF00] hover:bg-neutral-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 transition-all"
                >
                  {copiedKey === 'cursor-json' ? <Check size={14} className="text-[#CCFF00]" /> : <Copy size={14} />}
                  <span>{copiedKey === 'cursor-json' ? 'Copied!' : 'Copy Config'}</span>
                </button>
              </div>

              <div className="bg-[#0b0e14] rounded-2xl border border-gray-800 overflow-hidden shadow-lg">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-800 bg-[#07090e]">
                  <span className="text-[11px] font-mono text-gray-400">.cursor/mcp.json</span>
                  <span className="text-[10px] font-mono text-gray-500">JSON</span>
                </div>
                <pre className="p-4 font-mono text-xs text-blue-400 overflow-x-auto leading-relaxed">
                  {cursorMcpConfig}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: ChatGPT */}
        {activeGuideTab === 'chatgpt' && (
          <div className="space-y-5">
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-950 leading-relaxed flex items-start gap-3">
              <Smartphone className="text-emerald-600 shrink-0 mt-0.5" size={18} />
              <div>
                <strong className="font-black block text-emerald-900 mb-0.5">24/7 Cloud Access via Netlify Serverless:</strong>
                Because your site is hosted on <strong>Netlify (agxperience.netlify.app)</strong>, your MCP API runs 24/7 in the cloud as a serverless function! 
                You can use the <strong>ChatGPT iPhone/Android app</strong> to speak voice memos, update lead stages, and check financials without needing your laptop powered on.
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-2.5 min-w-0">
                <span className="font-black text-gray-900 block text-xs uppercase tracking-wider">
                  Step 1: Your Live Netlify OpenAPI Schema
                </span>
                <p className="text-gray-600 leading-relaxed">
                  Your OpenAPI schema is live and public at your Netlify domain. Copy this URL:
                </p>
                <div className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-gray-200 font-mono text-[11px] text-gray-900 shadow-2xs min-w-0">
                  <span className="truncate min-w-0">https://agxperience.netlify.app/openapi.json</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('https://agxperience.netlify.app/openapi.json', 'netlify-openapi')}
                    aria-label="Copy OpenAPI schema URL"
                    className="text-gray-500 hover:text-black cursor-pointer p-1 rounded hover:bg-gray-100 shrink-0"
                    title="Copy URL"
                  >
                    {copiedKey === 'netlify-openapi' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  </button>
                </div>
                <div className="flex items-center gap-2 pt-1 text-[11px] text-emerald-700 font-semibold">
                  <CheckCircle2 size={13} />
                  <span>Hosted directly on Netlify (No ngrok required!)</span>
                </div>
              </div>

              <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-3 min-w-0">
                <span className="font-black text-gray-900 block text-xs uppercase tracking-wider">
                  Step 2: Connect into Custom GPT (2 Easy Options)
                </span>

                <div className="space-y-2 text-gray-600 leading-relaxed text-xs">
                  <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-emerald-950 space-y-1">
                    <span className="font-bold text-emerald-900 block text-[11px] uppercase tracking-wider">
                      ⚡ Option A: Zero Configuration (Recommended)
                    </span>
                    <p className="text-[11px] leading-relaxed">
                      1. In ChatGPT Actions, click <strong>Import from URL</strong> & paste schema URL.<br />
                      2. Under <strong>Authentication</strong>, select <strong>API Key</strong>.<br />
                  3. Auth Type: <strong>Bearer</strong> &bull; API Key: Your <code>API_AUTH_TOKEN</code>.<br />
                      3. Ready! No API key needed, zero 403 errors, works instantly.
                    </p>
                  </div>

                  <div className="p-2.5 rounded-xl bg-blue-50/80 border border-blue-200 text-blue-950 space-y-1">
                    <span className="font-bold text-blue-900 block text-[11px] uppercase tracking-wider">
                      🔒 Option B: Bearer Token Authentication
                    </span>
                    <p className="text-[11px] leading-relaxed">
                      1. In ChatGPT Actions &gt; <strong>Authentication</strong>, select <strong>API Key</strong>.<br />
                      2. Auth Type: choose <strong>Bearer</strong>.<br />
                      3. API Key: paste your configured <code className="bg-white px-1.5 py-0.5 rounded font-mono font-bold text-blue-700">&lt;MCP_AUTH_TOKEN&gt;</code> from server environment settings and click Save.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleCopy('https://agxperience.netlify.app/openapi.json', 'btn-schema-url')}
                    className="px-3 py-1.5 rounded-xl bg-black text-[#CCFF00] hover:bg-neutral-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 transition-all"
                  >
                    {copiedKey === 'btn-schema-url' ? <Check size={14} className="text-[#CCFF00]" /> : <Copy size={14} />}
                    <span>{copiedKey === 'btn-schema-url' ? 'URL Copied!' : 'Copy Schema URL'}</span>
                  </button>
                </div>

                {/* 403 Troubleshooting Tip */}
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                  <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>Seeing "403 Status Code - No API Key or Invalid Key"?</strong><br />
                    This happens when ChatGPT has an empty or outdated API key in its session. Click <strong>Authentication</strong> above your Actions list, select <strong>API Key &rarr; Bearer</strong>, re-paste your configured <code>API_AUTH_TOKEN</code>, and click <strong>Save</strong>!
                  </div>
                </div>
              </div>
            </div>

            {/* Voice Prompt Examples for Phone */}
            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-2.5">
              <h4 className="text-xs font-black text-gray-900 flex items-center gap-1.5">
                <Smartphone size={14} className="text-emerald-600" />
                <span>Voice Prompts to Try on Your iPhone or Android Phone:</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 bg-white rounded-xl border border-gray-200 text-gray-800 font-mono text-[11px]">
                  🎙️ "Hey, I just left a meeting with Dr. Sameer. Mark his lead as WON and create a client profile."
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-gray-200 text-gray-800 font-mono text-[11px]">
                  🎙️ "Log a quick call note for Nexa: agreed to deliver phase 1 by next Tuesday."
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-gray-200 text-gray-800 font-mono text-[11px]">
                  🎙️ "Add a high priority task: Send revised invoice to Bloom Health due tomorrow."
                </div>
                <div className="p-2.5 bg-white rounded-xl border border-gray-200 text-gray-800 font-mono text-[11px]">
                  🎙️ "What is our current active pipeline value and cash collected this month?"
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 5: Gemini */}
        {activeGuideTab === 'gemini' && (
          <div className="space-y-4 text-xs">
            <div className="p-4 bg-purple-50 border border-purple-200 rounded-2xl text-purple-950 leading-relaxed flex items-start gap-3">
              <Sparkles className="text-purple-600 shrink-0 mt-0.5" size={18} />
              <div>
                <strong className="font-black block text-purple-900 mb-0.5">Google Gemini, n8n, & Webhook Automations:</strong>
                Execute any AGX CRM tool via standard HTTP POST calls. Perfect for multi-modal Gemini tasks, automated morning WhatsApp summaries, or webhook dispatches.
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-gray-900 block text-xs">Example: cURL / Python POST Request</span>
                <button
                  type="button"
                  onClick={() => handleCopy(`curl -X POST http://localhost:3333/api/tools/create_lead \\
  -H "Authorization: Bearer <your-mcp-secret-token>" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "Priya Sharma", "company": "Horizon Health", "estimated_deal_value": 250000, "priority": "High"}'`, 'curl-sample')}
                  className="px-2.5 py-1 rounded-lg bg-black text-white hover:bg-neutral-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'curl-sample' ? <Check size={12} className="text-[#CCFF00]" /> : <Copy size={12} />}
                  <span>Copy cURL</span>
                </button>
              </div>

              <div className="bg-[#0b0e14] rounded-2xl border border-gray-800 overflow-hidden shadow-lg">
                <pre className="p-4 font-mono text-xs text-purple-400 overflow-x-auto leading-relaxed">
{`curl -X POST http://localhost:3333/api/tools/create_lead \\
  -H "Authorization: Bearer <your-mcp-secret-token>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "Priya Sharma",
    "company": "Horizon Health",
    "estimated_deal_value": 250000,
    "priority": "High"
  }'`}
                </pre>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4.5. The 5 Golden Rules of MCP JSON (Avoid Common Mistakes) */}
      <div className="bg-white border border-gray-200/90 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-center gap-2 text-rose-600">
          <AlertTriangle size={18} />
          <h3 className="text-base font-black text-gray-900">
            The 5 Golden Rules of MCP JSON (Avoid Common Non-Technical Pitfalls)
          </h3>
        </div>
        <p className="text-xs text-gray-500">
          If an MCP configuration fails to load, 99% of the time it is due to one of these small syntax errors:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {/* Rule 1 */}
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-2.5">
            <span className="font-extrabold text-gray-900 block text-xs">
              1. Forward Slashes Only (<code className="text-emerald-600 font-bold">/</code>)
            </span>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              Windows paths use backslashes (<code className="text-rose-500">\</code>), but JSON requires forward slashes (<code className="text-emerald-600">/</code>).
            </p>
            <div className="space-y-1 font-mono text-[10px]">
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                ❌ "C:\workspace\agx_website\..."
              </div>
              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                ✅ "C:/workspace/agx_website/..."
              </div>
            </div>
          </div>

          {/* Rule 2 */}
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-2.5">
            <span className="font-extrabold text-gray-900 block text-xs">
              2. No Trailing Commas (<code className="text-rose-500 font-bold">,</code>)
            </span>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              Never put a comma after the last item in a list or block. JSON files will crash if an extra comma is present.
            </p>
            <div className="space-y-1 font-mono text-[10px]">
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                ❌ "args": ["path"], &#125;
              </div>
              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                ✅ "args": ["path"] &#125;
              </div>
            </div>
          </div>

          {/* Rule 3 */}
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-2.5">
            <span className="font-extrabold text-gray-900 block text-xs">
              3. Always Use Double Quotes (<code className="text-emerald-600 font-bold">""</code>)
            </span>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              Single quotes (<code className="text-rose-500">'</code>) or unquoted words are not allowed in JSON.
            </p>
            <div className="space-y-1 font-mono text-[10px]">
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                ❌ command: 'node'
              </div>
              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                ✅ "command": "node"
              </div>
            </div>
          </div>
        </div>

        {/* Rules 4 & 5 Highlight */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
          <div className="p-3 bg-neutral-900 text-white rounded-2xl flex items-center gap-3">
            <RefreshCw size={18} className="text-[#CCFF00] shrink-0" />
            <div>
              <strong className="block text-[#CCFF00]">Rule 4: Always Restart Desktop AI Apps</strong>
              <span className="text-neutral-300 text-[11px]">Claude & Cursor only read your configuration file when they first start up.</span>
            </div>
          </div>

          <div className="p-3 bg-neutral-900 text-white rounded-2xl flex items-center gap-3">
            <CheckCheck size={18} className="text-emerald-400 shrink-0" />
            <div>
              <strong className="block text-emerald-400">Rule 5: Verify the Server File Exists</strong>
              <span className="text-neutral-300 text-[11px]">Ensure <code className="break-all">mcp-server/dist/index.js</code> exists (already compiled for you!).</span>
            </div>
          </div>
        </div>
      </div>

      {/* 4.6. 60-Second Troubleshooting Checklist & FAQ */}
      <div className="bg-white border border-gray-200/90 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <HelpCircle size={18} className="text-black" />
          <h3 className="text-base font-black text-gray-900">
            🩺 60-Second Troubleshooting & FAQ (Non-Technical Quick Fixes)
          </h3>
        </div>

        <div className="divide-y divide-gray-100 border border-gray-100 rounded-2xl overflow-hidden bg-gray-50/40 text-xs">
          {[
            {
              q: 'Why don\'t I see the 🔨 hammer icon in Claude Desktop?',
              a: 'Claude only loads tools during a cold startup. Completely quit Claude (check your Windows taskbar tray by the clock or press Cmd+Q on Mac) and re-open it. Also verify that you used forward slashes ("/") in the path.'
            },
            {
              q: 'Claude gave an error saying "Invalid JSON file on startup"?',
              a: 'This means there is a typo in your claude_desktop_config.json file—usually an extra comma at the end of a line or a missing quote. Copy the clean code block from Tab 1 above and paste it over your entire file.'
            },
            {
              q: 'Can I manage my CRM from my phone when my laptop is turned off?',
              a: 'YES! Because the AGX website is hosted 24/7 on Netlify serverless, the ChatGPT mobile app connects directly to the cloud without needing your laptop powered on.'
            },
            {
              q: 'How do I test if my connection works right now?',
              a: 'Click the "Test Connection" button at the very top of this page. If the MySQL database responds in green, your database credentials and API bridge are 100% operational.'
            }
          ].map((item, idx) => (
            <div key={idx} className="p-4 bg-white hover:bg-gray-50/60 transition-colors">
              <button
                type="button"
                aria-expanded={openFaq === idx}
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full flex items-center justify-between text-left font-bold text-gray-900 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-black shrink-0" />
                  <span>{item.q}</span>
                </span>
                <ChevronDown size={14} className={`text-gray-400 transition-transform shrink-0 ${openFaq === idx ? 'rotate-180 text-black' : ''}`} />
              </button>
              {openFaq === idx && (
                <p className="mt-2 text-gray-600 leading-relaxed pl-3.5 border-l-2 border-black/20 text-[11px] pt-1">
                  {item.a}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 5. Filterable MCP Tool Catalog */}
      <div className="bg-white border border-gray-200/90 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h3 className="text-base font-black text-gray-900 flex items-center gap-2">
              <Layers className="text-black" size={20} />
              Registered MCP Tool Directory ({totalToolsCount} Tools)
            </h3>
            <p className="text-xs text-gray-500">
              Interactive schema documentation of all CRM tools callable by AI assistants across {MCP_TOOLS_CATALOG.length} modules.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search tools or parameters..."
              value={toolSearch}
              onChange={(e) => setToolSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-black font-medium transition-colors"
            />
          </div>
        </div>

        {/* Module Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1">
          {moduleFilterOptions.map((mod) => (
            <button
              type="button"
              key={mod}
              onClick={() => setActiveModuleFilter(mod)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeModuleFilter === mod
                  ? 'bg-black text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:text-black hover:bg-gray-200'
              }`}
            >
              {mod}
            </button>
          ))}
        </div>

        {/* Tools Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {filteredTools.length === 0 ? (
            <div className="col-span-full bg-gray-50 rounded-2xl p-10 text-center border border-dashed border-gray-200 text-xs text-gray-500 space-y-2">
              <p>No MCP tools match your search query or selected module.</p>
              <button
                type="button"
                onClick={() => {
                  setToolSearch('');
                  setActiveModuleFilter('All');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-black text-[#CCFF00] font-bold text-xs cursor-pointer"
              >
                Show All {totalToolsCount} Tools
              </button>
            </div>
          ) : (
            filteredTools.map((cat, idx) => (
              <div key={idx} className="border border-gray-200/90 rounded-2xl p-4 bg-gray-50/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-black" />
                    {cat.module}
                  </span>
                  <span className="text-[10px] font-mono font-bold text-gray-500 bg-white px-2 py-0.5 rounded-md border border-gray-200">
                    {cat.tools.length} Tools
                  </span>
                </div>

                <div className="space-y-2">
                  {cat.tools.map((t) => (
                    <div
                      key={t.name}
                      className="p-3 bg-white rounded-xl border border-gray-200/80 hover:border-black/30 transition-all shadow-2xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-extrabold text-gray-950 bg-gray-100 px-2 py-0.5 rounded border border-gray-200 break-all">
                          {t.name}()
                        </span>
                        <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-bold shrink-0">
                          RPC Tool
                        </span>
                      </div>

                      <p className="text-[11px] text-gray-600 leading-relaxed">
                        {t.desc}
                      </p>

                      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-gray-100 text-[10px] font-mono">
                        <span className="text-gray-400">Args:</span>
                        {t.args.map((arg, aIdx) => (
                          <span key={aIdx} className="bg-gray-100 text-gray-700 px-1.5 py-0.5 rounded">
                            {arg}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
