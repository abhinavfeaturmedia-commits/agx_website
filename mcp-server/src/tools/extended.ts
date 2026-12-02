import { pool, supabase, formatSuccess, formatError, parseNumeric, ToolResult } from '../db.js';
import { withTransaction, writeAuditLogTx, generateUuid, todayDateStr, toMysqlDateTime } from '../financialSync.js';

function assertSafeUrl(raw: string): string {
  const val = String(raw || '').trim();
  if (!val) throw new Error('file_url is required.');
  const parsed = new URL(val);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// or https:// document URLs are allowed.');
  }
  return parsed.toString();
}

export async function listAgreements(params: {
  client_id?: string;
  agreement_type?: string;
  status?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('agreements').select('*').order('created_at', { ascending: false });
    if (params.client_id) q = q.eq('client_id', params.client_id);
    if (params.agreement_type) q = q.eq('agreement_type', params.agreement_type);
    if (params.status) q = q.eq('status', params.status);
    q = q.limit(Math.min(50, Math.max(1, Number(params.limit) || 20)));
    const { data, error } = await q;
    if (error) return formatError('Failed to list agreements', error);
    return formatSuccess(`Found ${data?.length || 0} agreement(s)`, data || []);
  } catch (err) {
    return formatError('Unexpected error listing agreements', err);
  }
}

export async function listDocuments(params: {
  doc_type?: string;
  client_id?: string;
  project_id?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('documents').select('*').order('created_at', { ascending: false });
    if (params.doc_type) q = q.eq('doc_type', params.doc_type);
    if (params.client_id) q = q.eq('client_id', params.client_id);
    if (params.project_id) q = q.eq('project_id', params.project_id);
    q = q.limit(Math.min(50, Math.max(1, Number(params.limit) || 25)));
    const { data, error } = await q;
    if (error) return formatError('Failed to list documents', error);
    return formatSuccess(`Found ${data?.length || 0} document(s)`, data || []);
  } catch (err) {
    return formatError('Unexpected error listing documents', err);
  }
}

export async function addDocumentLink(params: {
  title: string;
  file_url: string;
  doc_type?: string;
  client_name?: string;
  project_name?: string;
  uploaded_by?: string;
}): Promise<ToolResult> {
  try {
    if (!params.title?.trim()) return formatError('title is required.');
    const safeUrl = assertSafeUrl(params.file_url);
    let clientId: string | null = null;
    let projectId: string | null = null;

    if (params.client_name) {
      const { data: cls } = await supabase.from('clients').select('id').ilike('company', `%${params.client_name}%`).limit(1);
      if (cls?.[0]) clientId = cls[0].id;
    }
    if (params.project_name) {
      const { data: projs } = await supabase.from('projects').select('id').ilike('name', `%${params.project_name}%`).limit(1);
      if (projs?.[0]) projectId = projs[0].id;
    }

    const { data, error } = await supabase
      .from('documents')
      .insert([{
        id: generateUuid(),
        title: params.title.trim(),
        doc_type: params.doc_type || 'Specification',
        client_id: clientId,
        project_id: projectId,
        file_url: safeUrl,
        uploaded_by: params.uploaded_by || 'AGX AI Assistant'
      }])
      .select()
      .single();

    if (error) return formatError('Failed to save document link', error);
    return formatSuccess(`Document "${params.title}" saved to Documents Vault`, data);
  } catch (err) {
    return formatError('Unexpected error adding document link', err);
  }
}

export async function queryVaultCredentials(params: {
  platform_or_client?: string;
  environment?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    if (!pool) return formatError('MySQL connection pool unavailable.');
    const lim = Math.min(50, Math.max(1, Number(params.limit) || 20));
    const where: string[] = ['cv.deleted_at IS NULL'];
    const values: any[] = [];

    if (params.environment) {
      where.push('LOWER(COALESCE(cv.environment, "")) = LOWER(?)');
      values.push(params.environment.trim());
    }
    if (params.platform_or_client?.trim()) {
      const needle = `%${params.platform_or_client.trim()}%`;
      where.push('(LOWER(COALESCE(cv.platform_name, "")) LIKE LOWER(?) OR LOWER(COALESCE(c.company, "")) LIKE LOWER(?) OR LOWER(COALESCE(p.name, "")) LIKE LOWER(?))');
      values.push(needle, needle, needle);
    }

    const [rows]: any = await pool.query(
      `SELECT cv.id, cv.platform_name, cv.service_url, cv.username, cv.environment,
              cv.rotation_reminder_days, cv.last_rotated_at, cv.status, cv.updated_at, cv.created_at,
              c.company AS client_name, p.name AS project_name
       FROM credentials_vault cv
       LEFT JOIN clients c ON c.id = cv.client_id
       LEFT JOIN projects p ON p.id = cv.project_id
       WHERE ${where.join(' AND ')}
       ORDER BY cv.created_at DESC
       LIMIT ?`,
      [...values, lim]
    );

    const safeRecords = (rows || []).map((r: any) => {
      const threshold = Number(r.rotation_reminder_days || 90);
      const refDate = new Date(r.last_rotated_at || r.updated_at || r.created_at);
      const ageDays = Number.isNaN(refDate.getTime()) ? 0 : Math.floor((Date.now() - refDate.getTime()) / 86400000);
      return {
        id: r.id,
        platform_name: r.platform_name,
        service_url: r.service_url || null,
        username: r.username || null,
        environment: r.environment || 'Production',
        client_name: r.client_name || 'Internal',
        project_name: r.project_name || null,
        rotation_reminder_days: threshold,
        days_since_rotation: ageDays,
        rotation_due: ageDays >= threshold,
        secrets_masked: true,
        status: r.status || 'Active'
      };
    });

    return formatSuccess(
      `Retrieved ${safeRecords.length} vault metadata record(s) (secrets masked — PIN unlock required in UI)`,
      safeRecords
    );
  } catch (err) {
    return formatError('Unexpected error querying credential vault metadata', err);
  }
}

export async function getAuditLogs(params: {
  user_name?: string;
  action_type?: string;
  entity_type?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('audit_logs').select('*').order('created_at', { ascending: false });
    if (params.user_name) q = q.ilike('user_name', `%${params.user_name}%`);
    if (params.action_type) q = q.eq('action_type', params.action_type);
    if (params.entity_type) q = q.ilike('entity_type', `%${params.entity_type}%`);
    q = q.limit(Math.min(50, Math.max(1, Number(params.limit) || 20)));
    const { data, error } = await q;
    if (error) return formatError('Failed to fetch audit logs', error);
    return formatSuccess(`Found ${data?.length || 0} audit log entry(ies)`, data || []);
  } catch (err) {
    return formatError('Unexpected error querying audit logs', err);
  }
}

export async function getCompanySettings(): Promise<ToolResult> {
  try {
    if (!pool) return formatError('MySQL connection pool unavailable.');
    const [rows]: any = await pool.query(
      'SELECT settings_json, updated_by, updated_at FROM company_settings WHERE id = ? LIMIT 1',
      ['default']
    );
    if (!rows || rows.length === 0) {
      return formatSuccess('Using default AGX company profile (no DB override saved yet)', { settings: null });
    }
    let parsed = rows[0].settings_json;
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch { parsed = {}; }
    }
    return formatSuccess('Company & billing settings loaded from MySQL', {
      settings: parsed,
      updated_by: rows[0].updated_by,
      updated_at: rows[0].updated_at
    });
  } catch (err) {
    return formatError('Unexpected error loading company settings', err);
  }
}

export async function listTrash(params: {
  module?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    if (!pool) return formatError('MySQL connection pool unavailable.');
    const sources: Array<{ module: string; table: string; titleCol: string }> = [
      { module: 'leads', table: 'leads', titleCol: 'name' },
      { module: 'clients', table: 'clients', titleCol: 'company' },
      { module: 'projects', table: 'projects', titleCol: 'name' },
      { module: 'tasks', table: 'tasks', titleCol: 'title' },
      { module: 'invoices', table: 'invoices', titleCol: 'invoice_number' },
      { module: 'quotations', table: 'quotations', titleCol: 'quotation_number' },
      { module: 'payments', table: 'payments', titleCol: 'transaction_id' },
      { module: 'expenses', table: 'expenses', titleCol: 'description' }
    ];
    const modFilter = (params.module || '').trim().toLowerCase();
    const lim = Math.min(50, Math.max(1, Number(params.limit) || 25));
    const items: any[] = [];

    for (const s of sources) {
      if (modFilter && modFilter !== 'all' && s.module !== modFilter) continue;
      const [rows]: any = await pool.query(
        `SELECT id, \`${s.titleCol}\` AS label, deleted_at FROM \`${s.table}\` WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 20`
      );
      for (const r of rows || []) {
        items.push({ module: s.module, id: r.id, label: r.label, deleted_at: r.deleted_at });
      }
    }
    items.sort((a, b) => String(b.deleted_at).localeCompare(String(a.deleted_at)));
    return formatSuccess(`Found ${items.length} soft-deleted item(s) in Trash`, items.slice(0, lim));
  } catch (err) {
    return formatError('Unexpected error listing soft-deleted trash items', err);
  }
}

export async function listPartnerEodReports(params: {
  partner_name?: string;
  reviewed?: boolean;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('partner_eod_reports').select('*').order('date', { ascending: false });
    if (params.partner_name) q = q.ilike('partner_name', `%${params.partner_name}%`);
    if (params.reviewed !== undefined) q = q.eq('reviewed_by_admin', params.reviewed ? 1 : 0);
    q = q.limit(Math.min(50, Math.max(1, Number(params.limit) || 20)));
    const { data, error } = await q;
    if (error) return formatError('Failed to list partner EOD reports', error);
    return formatSuccess(`Found ${data?.length || 0} partner EOD report(s)`, data || []);
  } catch (err) {
    return formatError('Unexpected error listing partner EOD reports', err);
  }
}

export async function listDemoRequests(params: {
  status?: string;
  partner_name?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('demo_booking_requests').select('*').order('created_at', { ascending: false });
    if (params.status) q = q.eq('status', params.status);
    if (params.partner_name) q = q.ilike('partner_name', `%${params.partner_name}%`);
    q = q.limit(Math.min(50, Math.max(1, Number(params.limit) || 20)));
    const { data, error } = await q;
    if (error) return formatError('Failed to list demo booking requests', error);
    return formatSuccess(`Found ${data?.length || 0} demo booking request(s)`, data || []);
  } catch (err) {
    return formatError('Unexpected error listing demo requests', err);
  }
}

export async function listQuotations(params: {
  client_name?: string;
  status?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('quotations').select('*').order('created_at', { ascending: false });
    if (params.client_name) q = q.ilike('client_name', `%${params.client_name}%`);
    if (params.status) q = q.eq('status', params.status);
    q = q.limit(Math.min(50, Math.max(1, Number(params.limit) || 20)));
    const { data, error } = await q;
    if (error) return formatError('Failed to list quotations', error);
    return formatSuccess(`Found ${data?.length || 0} quotation(s)`, data || []);
  } catch (err) {
    return formatError('Unexpected error listing quotations', err);
  }
}

export async function listExpenses(params: {
  category?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('expenses').select('*').order('expense_date', { ascending: false });
    if (params.category) q = q.eq('category', params.category);
    q = q.limit(Math.min(50, Math.max(1, Number(params.limit) || 25)));
    const { data, error } = await q;
    if (error) return formatError('Failed to list expenses', error);
    const total = (data || []).reduce((s: number, e: any) => s + parseNumeric(e.amount, 0), 0);
    return formatSuccess(`Found ${data?.length || 0} expense(s) totaling ₹${total.toLocaleString('en-IN')}`, {
      total_amount_inr: total,
      items: data || []
    });
  } catch (err) {
    return formatError('Unexpected error listing expenses', err);
  }
}

export async function createIssue(params: {
  title: string;
  description?: string;
  project_name?: string;
  issue_type?: string;
  priority?: string;
  assigned_to?: string;
}): Promise<ToolResult> {
  try {
    if (!params.title?.trim()) return formatError('title is required.');
    let project: any = null;
    if (params.project_name) {
      const { data: projs } = await supabase.from('projects').select('*').ilike('name', `%${params.project_name}%`).limit(1);
      if (projs?.[0]) project = projs[0];
    }
    if (!project) {
      const { data: anyProj } = await supabase.from('projects').select('*').limit(1);
      if (anyProj?.[0]) project = anyProj[0];
    }
    if (!project) return formatError('No project found to link this QA issue to.');

    const ticketNumber = `ISSUE-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
    const { data, error } = await supabase
      .from('project_issues')
      .insert([{
        id: generateUuid(),
        project_id: project.id,
        project_name: project.name,
        client_id: project.client_id || null,
        client_name: project.client_name || 'Internal',
        ticket_number: ticketNumber,
        title: params.title.trim(),
        description: params.description || 'Logged via AGX AI Assistant.',
        issue_type: params.issue_type || 'Bug',
        priority: params.priority || 'Medium',
        status: 'REPORTED',
        reporter_name: 'AGX AI Assistant',
        reporter_email: 'qa@internal.local',
        assigned_to: params.assigned_to || null
      }])
      .select()
      .single();

    if (error) return formatError('Failed to create QA issue', error);
    return formatSuccess(`Created QA Ticket #${ticketNumber}: "${params.title}"`, data);
  } catch (err) {
    return formatError('Unexpected error creating QA issue', err);
  }
}

export async function createMilestone(params: {
  project_name: string;
  title: string;
  due_date?: string;
  amount?: number;
  description?: string;
}): Promise<ToolResult> {
  try {
    if (!params.project_name?.trim() || !params.title?.trim()) {
      return formatError('project_name and title are required.');
    }
    const { data: projs } = await supabase.from('projects').select('*').ilike('name', `%${params.project_name}%`).limit(1);
    const project = projs?.[0];
    if (!project) return formatError(`Project matching "${params.project_name}" not found.`);

    const due = params.due_date || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const { data, error } = await supabase
      .from('project_milestones')
      .insert([{
        id: generateUuid(),
        project_id: project.id,
        title: params.title.trim(),
        description: params.description || null,
        due_date: due,
        status: 'Pending',
        progress: 0,
        amount: parseNumeric(params.amount, 0),
        is_invoiced: 0
      }])
      .select()
      .single();

    if (error) return formatError('Failed to create project milestone', error);
    return formatSuccess(`Added milestone "${params.title}" to project "${project.name}"`, data);
  } catch (err) {
    return formatError('Unexpected error creating milestone', err);
  }
}

export async function getTeamWorkload(): Promise<ToolResult> {
  try {
    const today = todayDateStr();
    const { data: tasks, error } = await supabase.from('tasks').select('*').neq('status', 'COMPLETED');
    if (error) return formatError('Failed to load team workload', error);

    const byMember = new Map<string, { assignee: string; open_tasks: number; overdue_tasks: number; blocked_tasks: number; estimated_hours: number; actual_hours: number }>();
    for (const t of tasks || []) {
      const name = t.assigned_to || 'Unassigned';
      const cur = byMember.get(name) || { assignee: name, open_tasks: 0, overdue_tasks: 0, blocked_tasks: 0, estimated_hours: 0, actual_hours: 0 };
      cur.open_tasks += 1;
      if (t.status === 'BLOCKED') cur.blocked_tasks += 1;
      if (t.due_date && String(t.due_date).slice(0, 10) < today) cur.overdue_tasks += 1;
      cur.estimated_hours += parseNumeric(t.estimated_hours, 0);
      cur.actual_hours += parseNumeric(t.actual_hours, 0);
      byMember.set(name, cur);
    }
    const members = Array.from(byMember.values()).sort((a, b) => b.open_tasks - a.open_tasks);
    return formatSuccess(`Workload calculated across ${members.length} team member(s)`, members);
  } catch (err) {
    return formatError('Unexpected error calculating team workload', err);
  }
}

export async function issueCreditNote(params: {
  invoice_number?: string;
  invoice_id?: string;
  credit_amount: number;
  reason?: string;
}): Promise<ToolResult> {
  try {
    const amount = parseNumeric(params.credit_amount, 0);
    if (amount <= 0) return formatError('credit_amount must be greater than zero.');
    if (!params.invoice_id && !params.invoice_number) {
      return formatError('invoice_id or invoice_number is required.');
    }

    const out = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      const sql = params.invoice_id
        ? 'SELECT * FROM invoices WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        : 'SELECT * FROM invoices WHERE invoice_number = ? AND deleted_at IS NULL LIMIT 1';
      const rows = await txQuery(sql, [params.invoice_id || params.invoice_number]);
      const parent = rows?.[0];
      if (!parent) throw new Error('Source invoice not found.');

      const cnId = generateUuid();
      const cnNum = `CN-${String(parent.invoice_number || '').replace(/^INV-?/i, '')}`;
      const isGst = Boolean(parent.is_gst);
      const taxRate = isGst ? parseNumeric(parent.tax_rate, 18) : 0;
      const subtotal = isGst && taxRate > 0 ? Math.round(amount / (1 + taxRate / 100)) : amount;
      const tax = amount - subtotal;
      const gstType = parent.gst_type || 'IGST';
      const cgst = isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0;
      const sgst = isGst && gstType === 'CGST_SGST' ? Math.round(tax / 2) : 0;
      const igst = isGst && gstType === 'IGST' ? tax : 0;
      const reason = params.reason || 'Commercial adjustment / scope reduction';
      const today = todayDateStr();

      await txExec(
        `INSERT INTO invoices (id, invoice_number, client_id, client_name, project_id, issue_date, due_date, items, subtotal, is_gst, gst_type, tax_rate, tax, cgst, sgst, igst, client_gstin, hsn_sac_code, currency, total, paid_amount, status, document_kind, credit_note_for_invoice_id, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Paid', 'Credit Note', ?, ?, ?)`,
        [
          cnId, cnNum, parent.client_id, parent.client_name, parent.project_id, today, today,
          JSON.stringify([{ description: `Credit Note against ${parent.invoice_number}: ${reason}`, quantity: 1, unitPrice: subtotal, total: subtotal }]),
          subtotal, isGst ? 1 : 0, gstType, taxRate, tax, cgst, sgst, igst, parent.client_gstin || null, parent.hsn_sac_code || '998313',
          parent.currency || 'INR', amount, amount, parent.id, `Credit Note against ${parent.invoice_number}. ${reason}`, toMysqlDateTime()
        ]
      );

      await writeAuditLogTx(txExec, {
        user_name: 'AGX AI Assistant',
        user_role: 'Super Admin',
        action_type: 'CREATE',
        entity_type: 'Invoice',
        entity_id: cnId,
        description: `Issued Credit Note ${cnNum} of ₹${amount.toLocaleString('en-IN')} against ${parent.invoice_number}`
      });

      return { id: cnId, invoice_number: cnNum, total: amount, credit_note_for_invoice_id: parent.id };
    });

    return formatSuccess(`Issued Credit Note ${out.invoice_number}`, out);
  } catch (err) {
    return formatError('Failed to issue credit note', err);
  }
}

export async function getOverdueInvoices(): Promise<ToolResult> {
  try {
    const today = todayDateStr();
    const { data, error } = await supabase.from('invoices').select('*').order('due_date', { ascending: true });
    if (error) return formatError('Failed to inspect overdue invoices', error);

    const overdue = (data || [])
      .filter((inv: any) => {
        if (inv.document_kind === 'Credit Note') return false;
        if (['Paid', 'Draft', 'Cancelled'].includes(inv.status)) return false;
        return inv.status === 'Overdue' || (inv.due_date && String(inv.due_date).slice(0, 10) < today);
      })
      .map((inv: any) => {
        const balance = Math.max(0, parseNumeric(inv.total, 0) - parseNumeric(inv.paid_amount, 0));
        return {
          id: inv.id,
          invoice_number: inv.invoice_number,
          client_name: inv.client_name,
          currency: inv.currency || 'INR',
          due_date: inv.due_date,
          balance_due: balance,
          status: inv.status,
          copyable_reminder: `Hi ${inv.client_name}, gentle reminder regarding invoice ${inv.invoice_number} (Due: ${inv.due_date}) for balance ${inv.currency || 'INR'} ${balance.toLocaleString('en-IN')}.`
        };
      });

    return formatSuccess(`Found ${overdue.length} overdue collectible invoice(s)`, overdue);
  } catch (err) {
    return formatError('Unexpected error loading overdue invoices', err);
  }
}
