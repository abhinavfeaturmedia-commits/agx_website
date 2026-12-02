import { supabase, formatSuccess, formatError, parseNumeric, ToolResult } from '../db.js';
import {
  withTransaction,
  reconcileClientTotalValue,
  writeAuditLogTx,
  generateUuid,
  normalizeRate,
  todayDateStr,
  toMysqlDateTime,
} from '../financialSync.js';

/**
 * Executive daily briefing across follow-ups, tasks, calendar events, and overdue receivables
 */
export async function getDailyBriefing(): Promise<ToolResult> {
  try {
    const today = todayDateStr();
    const next48Hours = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

    const [tasksRes, leadsRes, eventsRes, invoicesRes, pipelineRes] = await Promise.all([
      supabase.from('tasks').select('*').lte('due_date', today).neq('status', 'COMPLETED').order('due_date', { ascending: true }).limit(10),
      supabase.from('leads').select('*').lte('next_follow_up', next48Hours).not('status', 'in', '("WON","LOST")').order('next_follow_up', { ascending: true }).limit(10),
      supabase.from('calendar_events').select('*').gte('start_time', new Date().toISOString()).lte('start_time', next48Hours).order('start_time', { ascending: true }),
      supabase.from('invoices').select('invoice_number, client_name, total, paid_amount, due_date, status'),
      supabase.from('leads').select('estimated_deal_value, status').not('status', 'in', '("LOST")'),
    ]);

    const tasksDue = tasksRes.data || [];
    const followUpsDue = leadsRes.data || [];
    const events = eventsRes.data || [];
    const overdueInvoices = (invoicesRes.data || []).filter(
      (i: any) => i.status === 'Overdue' || (i.due_date && String(i.due_date).slice(0, 10) < today && i.status !== 'Paid')
    );
    const activePipelineValue = (pipelineRes.data || [])
      .filter((l: any) => ['QUALIFIED', 'PROPOSAL SENT', 'NEGOTIATION'].includes(l.status))
      .reduce((sum: number, l: any) => sum + parseNumeric(l.estimated_deal_value, 0), 0);

    return formatSuccess(`Daily executive briefing generated for ${today}`, {
      date: today,
      summary_headline: `${followUpsDue.length} follow-ups scheduled, ${tasksDue.length} priority tasks pending, ${overdueInvoices.length} overdue bills`,
      urgent_follow_ups: followUpsDue.map((l: any) => ({
        id: l.id,
        name: l.name,
        company: l.company,
        status: l.status,
        deal_value: l.estimated_deal_value,
        next_follow_up: l.next_follow_up,
      })),
      priority_tasks: tasksDue.map((t: any) => ({
        id: t.id,
        title: t.title,
        assigned_to: t.assigned_to,
        priority: t.priority,
        due_date: t.due_date,
      })),
      upcoming_events_48h: events.map((e: any) => ({
        title: e.title,
        start_time: e.start_time,
        meeting_url: e.meeting_url,
      })),
      overdue_receivables: overdueInvoices.map((i: any) => ({
        invoice_number: i.invoice_number,
        client_name: i.client_name,
        amount_due: Math.max(0, parseNumeric(i.total, 0) - parseNumeric(i.paid_amount, 0)),
        due_date: i.due_date,
      })),
      active_pipeline_value: activePipelineValue,
    });
  } catch (err) {
    return formatError('Unexpected error generating daily briefing', err);
  }
}

/**
 * Atomically convert a WON lead into an active Client, Project, Milestones, Starter Tasks & Partner Attribution
 */
export async function convertLeadToClient(params: {
  lead_id?: string;
  lead_name?: string;
  company?: string;
  project_name?: string;
  service_type?: string;
  project_manager?: string;
  project_value?: number;
  deal_value?: number;
  milestone_split?: '50/50' | '40/30/30' | '30/70' | '100';
}): Promise<ToolResult> {
  try {
    const out = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      let leadId = params.lead_id;
      if (!leadId && params.lead_name) {
        const matches = await txQuery(
          "SELECT id FROM leads WHERE deleted_at IS NULL AND LOWER(COALESCE(name, '')) LIKE LOWER(?) LIMIT 1",
          [`%${params.lead_name}%`]
        );
        if (matches?.[0]) leadId = matches[0].id;
      }
      if (!leadId) throw new Error('Lead not found. Provide lead_id or lead_name.');

      const leadRows = await txQuery('SELECT * FROM leads WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [leadId]);
      const lead = leadRows?.[0];
      if (!lead) throw new Error('Lead record not found in database.');

      if (lead.converted_client_id) {
        const existingClients = await txQuery('SELECT * FROM clients WHERE id = ? AND deleted_at IS NULL LIMIT 1', [lead.converted_client_id]);
        const existingProjects = lead.converted_project_id
          ? await txQuery('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1', [lead.converted_project_id])
          : [];
        if (existingClients?.[0]) {
          const msRows = existingProjects?.[0]
            ? await txQuery('SELECT * FROM project_milestones WHERE project_id = ?', [existingProjects[0].id])
            : [];
          return {
            alreadyConverted: true,
            companyName: existingClients[0].company || lead.company || lead.name,
            client: existingClients[0],
            project: existingProjects?.[0] || null,
            milestones: msRows,
            taskTitles: [] as string[],
          };
        }
      }

      let resolvedPartner: any = null;
      if (lead.partner_id) {
        const pRows = await txQuery('SELECT * FROM partners WHERE id = ? AND deleted_at IS NULL LIMIT 1', [lead.partner_id]);
        resolvedPartner = pRows?.[0] || null;
      }
      if (!resolvedPartner && lead.partner_code) {
        const pRows = await txQuery('SELECT * FROM partners WHERE referral_code = ? AND deleted_at IS NULL LIMIT 1', [lead.partner_code]);
        resolvedPartner = pRows?.[0] || null;
      }

      const companyName = params.company || lead.company || lead.name;
      const dealVal = parseNumeric(params.project_value ?? params.deal_value ?? lead.estimated_deal_value, 0);
      const serviceType = params.service_type || lead.interested_service || 'Workflow Automation';
      const projectManager = params.project_manager || lead.assigned_to || 'Abhinav Gaikwad';
      const projectName = params.project_name || `${companyName} - ${serviceType}`;
      const todayStr = todayDateStr();
      const dueDate30 = new Date(Date.now() + 30 * 86400 * 1000).toISOString().split('T')[0];
      const nowTs = toMysqlDateTime();

      const clientId = generateUuid();
      await txExec(
        `INSERT INTO clients (id, name, company, email, phone, address, industry, account_manager, total_value, total_paid, outstanding_amount, source, partner_id, partner_name, partner_code, created_by_name, notes, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'AI & Digital Operations', ?, ?, 0, ?, ?, ?, ?, ?, 'AGX AI Assistant', ?, 'Active', ?, ?)`,
        [
          clientId,
          lead.name,
          companyName,
          lead.email || null,
          lead.phone || null,
          lead.location || '',
          projectManager,
          dealVal,
          dealVal,
          lead.source || null,
          resolvedPartner?.id || null,
          resolvedPartner?.name || lead.partner_name || null,
          resolvedPartner?.referral_code || lead.partner_code || null,
          `Converted from Lead "${lead.name}" via AGX MCP`,
          nowTs,
          nowTs,
        ]
      );

      const projectId = generateUuid();
      await txExec(
        `INSERT INTO projects (id, name, client_id, client_name, service_type, project_manager, assigned_team, start_date, due_date, project_value, received_amount, pending_amount, status, priority, progress, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'PLANNING', ?, 10, ?, ?, ?)`,
        [
          projectId,
          projectName,
          clientId,
          companyName,
          serviceType,
          projectManager,
          JSON.stringify([projectManager]),
          todayStr,
          dueDate30,
          dealVal,
          dealVal,
          lead.priority || 'High',
          `Automated onboarding for ${companyName}. Scope: ${serviceType}`,
          nowTs,
          nowTs,
        ]
      );

      const split = params.milestone_split || '50/50';
      const splitConfigs = split === '40/30/30'
        ? [
            { title: 'Project Architecture & Technical Blueprint', days: 7, status: 'In Progress', progress: 20, pct: 0.4 },
            { title: 'Core Implementation & Alpha Release', days: 20, status: 'Pending', progress: 0, pct: 0.3 },
            { title: 'Final Handover & Production Go-Live', days: 30, status: 'Pending', progress: 0, pct: 0.3 },
          ]
        : split === '30/70'
          ? [
              { title: 'Advance Inception & Architecture Setup', days: 7, status: 'In Progress', progress: 20, pct: 0.3 },
              { title: 'Full Delivery & Client Sign-Off', days: 30, status: 'Pending', progress: 0, pct: 0.7 },
            ]
          : split === '100'
            ? [{ title: 'Complete Solution Delivery & Production Sign-Off', days: 30, status: 'In Progress', progress: 10, pct: 1.0 }]
            : [
                { title: 'Project Kickoff & Architecture', days: 7, status: 'In Progress', progress: 20, pct: 0.5 },
                { title: 'Final Handover & Delivery', days: 30, status: 'Pending', progress: 0, pct: 0.5 },
              ];

      const createdMilestones: any[] = [];
      for (let i = 0; i < splitConfigs.length; i++) {
        const cfg = splitConfigs[i];
        const msId = generateUuid();
        const msDue = new Date(Date.now() + cfg.days * 86400 * 1000).toISOString().split('T')[0];
        const msAmt = Math.round(dealVal * cfg.pct);
        await txExec(
          `INSERT INTO project_milestones (id, project_id, title, due_date, status, progress, amount, order_index)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [msId, projectId, cfg.title, msDue, cfg.status, cfg.progress, msAmt, i]
        );
        createdMilestones.push({ id: msId, title: cfg.title, amount: msAmt, due_date: msDue });
      }

      const dueDate3Days = new Date(Date.now() + 3 * 86400 * 1000).toISOString().split('T')[0];
      const dueDateWeek = new Date(Date.now() + 7 * 86400 * 1000).toISOString().split('T')[0];
      const starterTasks = [
        {
          title: `Schedule Kickoff Call with ${lead.name}`,
          description: `Discuss project architecture, milestones, and confirm stakeholders for ${projectName}.`,
          assignedTo: projectManager,
          priority: 'High',
          dueDate: dueDate3Days,
        },
        {
          title: `Collect Technical Credentials & Assets (${companyName})`,
          description: 'Request API keys, staging URLs, and brand assets for Credentials Vault.',
          assignedTo: projectManager,
          priority: 'Medium',
          dueDate: dueDateWeek,
        },
        {
          title: 'Draft & Issue Milestone 1 Advance Invoice (50%)',
          description: `Issue advance invoice (₹${Math.round(dealVal * 0.5).toLocaleString('en-IN')}) for ${projectName}.`,
          assignedTo: 'Accountant',
          priority: 'High',
          dueDate: dueDate3Days,
        },
      ];
      for (const task of starterTasks) {
        await txExec(
          `INSERT INTO tasks (id, title, description, client_id, project_id, assigned_to, priority, status, due_date, estimated_hours, actual_hours, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'TO DO', ?, 4, 0, ?, ?)`,
          [generateUuid(), task.title, task.description, clientId, projectId, task.assignedTo, task.priority, task.dueDate, nowTs, nowTs]
        );
      }

      await txExec(
        "UPDATE leads SET status = 'WON', probability = 100, sop_stage = 'Won — Advance Received', converted_client_id = ?, converted_project_id = ?, updated_at = ? WHERE id = ?",
        [clientId, projectId, nowTs, leadId]
      );

      const matchedRefs = await txQuery(
        'SELECT * FROM partner_referrals WHERE deleted_at IS NULL AND (lead_id = ? OR (client_email IS NOT NULL AND ? IS NOT NULL AND LOWER(client_email) = LOWER(?))) FOR UPDATE',
        [leadId, lead.email || null, lead.email || null]
      );
      if (matchedRefs && matchedRefs.length > 0) {
        for (const ref of matchedRefs) {
          const pendingPay = Math.max(0, dealVal - parseNumeric(ref.total_paid, 0));
          await txExec(
            "UPDATE partner_referrals SET client_id = ?, project_id = ?, deal_status = 'WON', sop_stage = 'Won — Advance Received', deal_value = ?, pending_payment = ?, updated_at = ? WHERE id = ?",
            [clientId, projectId, dealVal, pendingPay, nowTs, ref.id]
          );
        }
      } else if (resolvedPartner) {
        const commRate = normalizeRate(
          resolvedPartner.is_custom_rate && resolvedPartner.custom_commission_rate
            ? resolvedPartner.custom_commission_rate
            : resolvedPartner.commission_rate
        );
        await txExec(
          `INSERT INTO partner_referrals (id, partner_id, lead_id, client_id, project_id, client_name, client_email, client_phone, company, project_type, deal_value, total_paid, pending_payment, deal_status, sop_stage, payment_status, commission_rate, commission_earned, commission_paid, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'WON', 'Won — Advance Received', 'Pending', ?, 0, 0, 'Auto-linked via AGX MCP lead conversion.', ?, ?)`,
          [
            generateUuid(),
            resolvedPartner.id,
            leadId,
            clientId,
            projectId,
            lead.name,
            lead.email || null,
            lead.phone || null,
            companyName,
            serviceType,
            dealVal,
            dealVal,
            commRate,
            nowTs,
            nowTs,
          ]
        );
      }

      await reconcileClientTotalValue({ clientId, query: txQuery, execute: txExec });

      await txExec(
        `INSERT INTO lead_activities (id, lead_id, user_name, activity_type, notes, created_at)
         VALUES (?, ?, 'AGX AI Assistant', 'Status Change', ?, ?)`,
        [
          generateUuid(),
          leadId,
          `🎉 Deal Won! Converted to Client "${companyName}" and Project "${projectName}" with ${createdMilestones.length} milestones & ${starterTasks.length} kickoff tasks.`,
          nowTs,
        ]
      );

      await writeAuditLogTx(txExec, {
        user_name: 'AGX AI Assistant',
        user_role: 'Super Admin',
        action_type: 'CONVERT_LEAD',
        entity_type: 'Lead',
        entity_id: leadId,
        description: `Lead "${lead.name}" converted to Client "${companyName}" (₹${dealVal.toLocaleString('en-IN')})`,
      });

      const [clientRow] = await txQuery('SELECT * FROM clients WHERE id = ? LIMIT 1', [clientId]);
      const [projRow] = await txQuery('SELECT * FROM projects WHERE id = ? LIMIT 1', [projectId]);

      return {
        alreadyConverted: false,
        companyName,
        client: clientRow,
        project: projRow,
        milestones: createdMilestones,
        taskTitles: starterTasks.map((t) => t.title),
      };
    });

    return formatSuccess(
      out.alreadyConverted
        ? `Lead was already converted into "${out.companyName}". Returned existing records cleanly.`
        : `🎉 Deal Won! Onboarded "${out.companyName}" with Client, Project, ${out.milestones.length} milestones, and ${out.taskTitles.length} tasks.`,
      out
    );
  } catch (err) {
    return formatError('Failed to convert lead to client', err);
  }
}

/**
 * List client QA issues / tickets
 */
export async function listIssues(params: {
  status?: string;
  priority?: string;
  project_name?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('project_issues').select('*').order('created_at', { ascending: false });
    if (params.status) q = q.eq('status', params.status.toUpperCase());
    if (params.priority) q = q.eq('priority', params.priority);
    if (params.project_name) q = q.ilike('project_name', `%${params.project_name}%`);
    q = q.limit(params.limit || 20);

    const { data, error } = await q;
    if (error) return formatError('Failed to list issues', error);
    return formatSuccess(`Found ${data?.length || 0} project issues`, data);
  } catch (err) {
    return formatError('Unexpected error listing issues', err);
  }
}

/**
 * Resolve or update a QA issue ticket
 */
export async function resolveIssue(params: {
  ticket_number?: string;
  issue_id?: string;
  status?: 'IN REVIEW' | 'IN PROGRESS' | 'RESOLVED' | 'CLOSED';
  resolution_notes?: string;
}): Promise<ToolResult> {
  try {
    let q = supabase.from('project_issues').select('*');
    if (params.ticket_number) q = q.eq('ticket_number', params.ticket_number);
    else if (params.issue_id) q = q.eq('id', params.issue_id);
    else return formatError('Provide ticket_number or issue_id.');

    const { data: current } = await q.limit(1).single();
    if (!current) return formatError('Issue ticket not found.');

    const nextStatus = params.status || 'RESOLVED';
    const { data, error } = await supabase
      .from('project_issues')
      .update({
        status: nextStatus,
        resolution_notes: params.resolution_notes || 'Resolved via AGX AI Assistant',
        resolved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', current.id)
      .select()
      .single();

    if (error) return formatError('Failed to update issue ticket', error);
    return formatSuccess(`Ticket ${current.ticket_number} marked ${nextStatus}`, data);
  } catch (err) {
    return formatError('Unexpected error resolving issue', err);
  }
}

/**
 * Calculate partner commissions accurately from settled referral & payout ledger
 */
export async function calculatePartnerCommissions(params: {
  partner_code?: string;
  partner_name?: string;
  partner_id?: string;
}): Promise<ToolResult> {
  try {
    const partnerRef = (params.partner_code || params.partner_name || params.partner_id || '').trim();
    if (!partnerRef) return formatError('partner_code, partner_name, or partner_id is required.');

    const { data: partner } = await supabase
      .from('partners')
      .select('*')
      .or(`id.eq.${partnerRef},referral_code.ilike.%${partnerRef}%,name.ilike.%${partnerRef}%`)
      .limit(1)
      .single();

    if (!partner) return formatError(`Partner matching "${partnerRef}" not found.`);

    const [{ data: referrals }, { data: payouts }] = await Promise.all([
      supabase.from('partner_referrals').select('*').eq('partner_id', partner.id),
      supabase.from('partner_payouts').select('*').eq('partner_id', partner.id),
    ]);

    const refList = referrals || [];
    const payoutList = payouts || [];
    const totalCashCollected = refList.reduce((sum: number, r: any) => sum + parseNumeric(r.total_paid, 0), 0);
    const totalCommissionEarned = Math.round(refList.reduce((sum: number, r: any) => sum + parseNumeric(r.commission_earned, 0), 0));
    const paidCommission = Math.round(
      payoutList.filter((p: any) => p.status === 'Completed' || p.status === 'Paid').reduce((s: number, p: any) => s + parseNumeric(p.amount, 0), 0)
    );
    const reservedCommission = Math.round(
      payoutList.filter((p: any) => ['Completed', 'Paid', 'Pending'].includes(p.status)).reduce((s: number, p: any) => s + parseNumeric(p.amount, 0), 0)
    );
    const availablePayout = Math.max(0, totalCommissionEarned - reservedCommission);
    const effectiveRate = normalizeRate(
      partner.is_custom_rate && partner.custom_commission_rate ? partner.custom_commission_rate : partner.commission_rate
    );

    return formatSuccess(`Commission ledger calculated for Partner "${partner.name}"`, {
      partner_id: partner.id,
      partner_name: partner.name,
      referral_code: partner.referral_code,
      commission_rate_percentage: `${Math.round(effectiveRate * 1000) / 10}%`,
      total_referrals_count: refList.length,
      total_revenue_collected: totalCashCollected,
      total_commission_earned: totalCommissionEarned,
      commission_already_paid: paidCommission,
      commission_reserved_or_pending: reservedCommission - paidCommission,
      available_payout_balance: availablePayout,
      attributed_deals: refList.map((r: any) => ({
        client_name: r.client_name,
        company: r.company,
        deal_value: parseNumeric(r.deal_value, 0),
        cash_collected: parseNumeric(r.total_paid, 0),
        commission_earned: parseNumeric(r.commission_earned, 0),
        deal_status: r.deal_status,
      })),
    });
  } catch (err) {
    return formatError('Unexpected error calculating partner commissions', err);
  }
}

/**
 * Register a new referral for a partner
 */
export async function createPartnerReferral(params: {
  partner_id?: string;
  partner_name?: string;
  referral_code?: string;
  client_name: string;
  client_email?: string;
  client_phone?: string;
  company?: string;
  project_type?: string;
  deal_value?: number;
  deal_status?: string;
  notes?: string;
}): Promise<ToolResult> {
  try {
    if (!params.client_name) return formatError('client_name is required.');
    let partnerId = params.partner_id;
    let partnerName = params.partner_name;
    let commissionRate = 0.10;

    if (!partnerId && (params.referral_code || params.partner_name)) {
      let q = supabase.from('partners').select('*');
      if (params.referral_code) q = q.eq('referral_code', params.referral_code);
      else q = q.ilike('name', `%${params.partner_name}%`);
      const { data: rows } = await q.limit(1);
      if (rows && rows.length > 0) {
        partnerId = rows[0].id;
        partnerName = rows[0].name;
        commissionRate = normalizeRate(rows[0].is_custom_rate ? rows[0].custom_commission_rate : rows[0].commission_rate);
      }
    }
    if (!partnerId) return formatError('Valid partner_id, partner_name, or referral_code is required.');

    const dealValue = parseNumeric(params.deal_value, 0);
    const { data, error } = await supabase
      .from('partner_referrals')
      .insert([{
        partner_id: partnerId,
        client_name: params.client_name,
        client_email: params.client_email || null,
        client_phone: params.client_phone || null,
        company: params.company || null,
        project_type: params.project_type || 'AI Automation',
        deal_value: dealValue,
        total_paid: 0,
        pending_payment: dealValue,
        commission_rate: commissionRate,
        commission_earned: 0,
        commission_paid: 0,
        payment_status: 'Pending',
        deal_status: params.deal_status || 'NEW',
        sop_stage: 'Prospect Identified',
        notes: params.notes || 'Created via AGX AI Assistant',
      }])
      .select()
      .single();

    if (error) return formatError('Failed to create partner referral', error);
    return formatSuccess(
      `Partner referral for "${params.client_name}" logged under "${partnerName || partnerId}"`,
      data
    );
  } catch (err) {
    return formatError('Unexpected error creating partner referral', err);
  }
}
