import { supabase, formatSuccess, formatError, parseNumeric, ToolResult } from '../db.js';
import {
  withTransaction,
  reconcilePartnerWallet,
  reconcileClientTotalValue,
  reconcilePaymentEntities,
  writeAuditLogTx,
  SETTLED_PAYMENT_SQL,
  isSettledPayment,
  generateUuid,
  todayDateStr,
  toMysqlDateTime,
} from '../financialSync.js';

/**
 * Get comprehensive business financial health metrics synced with MySQL ledger
 */
export async function getFinancialSummary(): Promise<ToolResult> {
  try {
    const [invRes, payRes, clientRes, expRes, payoutRes, leadRes] = await Promise.all([
      supabase.from('invoices').select('total, paid_amount, status'),
      supabase.from('payments').select('amount, status'),
      supabase.from('clients').select('id'),
      supabase.from('expenses').select('amount, status'),
      supabase.from('partner_payouts').select('amount, status'),
      supabase.from('leads').select('estimated_deal_value, status'),
    ]);

    const invoices = invRes.data || [];
    const payments = payRes.data || [];
    const expenses = expRes.data || [];
    const payouts = payoutRes.data || [];
    const leads = leadRes.data || [];

    const totalInvoiced = invoices.reduce((acc: number, i: any) => acc + parseNumeric(i.total, 0), 0);
    const settledFromPayments = payments
      .filter((p: any) => isSettledPayment(p.status))
      .reduce((acc: number, p: any) => acc + parseNumeric(p.amount, 0), 0);
    const totalCollected = payments.length > 0
      ? settledFromPayments
      : invoices.reduce((acc: number, i: any) => acc + parseNumeric(i.paid_amount, 0), 0);
    const overdueCount = invoices.filter((i: any) => i.status === 'Overdue').length;
    const directExpenses = expenses
      .filter((e: any) => e.status === 'Approved')
      .reduce((acc: number, e: any) => acc + parseNumeric(e.amount, 0), 0);
    const partnerPayoutsPaid = payouts
      .filter((p: any) => p.status === 'Completed' || p.status === 'Paid')
      .reduce((acc: number, p: any) => acc + parseNumeric(p.amount, 0), 0);
    const activePipelineValue = leads
      .filter((l: any) => ['QUALIFIED', 'PROPOSAL SENT', 'NEGOTIATION'].includes(l.status))
      .reduce((acc: number, l: any) => acc + parseNumeric(l.estimated_deal_value, 0), 0);

    return formatSuccess('Financial summary calculated', {
      total_invoiced: totalInvoiced,
      total_collected: totalCollected,
      total_outstanding: Math.max(0, totalInvoiced - totalCollected),
      overdue_invoices_count: overdueCount,
      total_expenses: directExpenses,
      partner_payouts_paid: partnerPayoutsPaid,
      net_margin: totalCollected - directExpenses - partnerPayoutsPaid,
      active_pipeline_value: activePipelineValue,
      active_clients_count: (clientRes.data || []).length,
    });
  } catch (err) {
    return formatError('Unexpected error calculating financial summary', err);
  }
}

/**
 * List invoices with optional filters
 */
export async function listInvoices(params: {
  status?: string;
  client_name?: string;
  limit?: number;
}): Promise<ToolResult> {
  try {
    let query = supabase.from('invoices').select('*').order('created_at', { ascending: false });
    if (params.status) query = query.eq('status', params.status);
    if (params.client_name) query = query.ilike('client_name', `%${params.client_name}%`);
    query = query.limit(params.limit || 25);

    const { data, error } = await query;
    if (error) return formatError('Failed to list invoices', error);
    return formatSuccess(`Found ${data?.length || 0} invoices`, data);
  } catch (err) {
    return formatError('Unexpected error listing invoices', err);
  }
}

/**
 * Create a GST-compliant quotation
 */
export async function createQuotation(params: {
  client_name?: string;
  lead_name?: string;
  lead_id?: string;
  client_id?: string;
  project_name?: string;
  service_description?: string;
  amount?: number;
  valid_days?: number;
  is_gst?: boolean;
  notes?: string;
  items?: Array<{ description?: string; quantity?: number; unit_price?: number; price?: number; amount?: number }>;
}): Promise<ToolResult> {
  try {
    const clientName = params.client_name || params.lead_name || 'Prospective Client';
    const rawItems = Array.isArray(params.items) && params.items.length > 0
      ? params.items
      : [{ description: params.service_description || 'AI Automation & System Architecture', quantity: 1, unit_price: parseNumeric(params.amount, 100000) }];

    const items = rawItems.map((item) => {
      const qty = parseNumeric(item.quantity, 1);
      const price = parseNumeric(item.unit_price ?? item.price ?? item.amount, 0);
      return {
        description: item.description || 'Automation Service',
        quantity: qty,
        unit_price: price,
        total: qty * price,
      };
    });

    const subtotal = items.reduce((sum, it) => sum + it.total, 0);
    const isGst = params.is_gst !== false;
    const taxRate = isGst ? 18 : 0;
    const tax = isGst ? Math.round(subtotal * 0.18) : 0;
    const total = subtotal + tax;
    const validDays = parseNumeric(params.valid_days, 15);
    const validUntil = new Date(Date.now() + validDays * 86400 * 1000).toISOString().split('T')[0];
    const quoteNumber = `QUO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data, error } = await supabase
      .from('quotations')
      .insert([{
        quotation_number: quoteNumber,
        client_name: clientName,
        lead_name: params.lead_name || null,
        lead_id: params.lead_id || null,
        client_id: params.client_id || null,
        project_name: params.project_name || null,
        issue_date: todayDateStr(),
        valid_until: validUntil,
        items,
        subtotal,
        is_gst: isGst,
        tax_rate: taxRate,
        tax,
        igst: tax,
        total,
        status: 'Draft',
        notes: params.notes || 'Payment terms: 50% advance upon project initiation, 50% upon final sign-off and deployment.',
      }])
      .select()
      .single();

    if (error) return formatError('Failed to create quotation', error);
    return formatSuccess(`Quotation ${quoteNumber} created for "${clientName}" totaling ₹${total.toLocaleString('en-IN')}`, data);
  } catch (err) {
    return formatError('Unexpected error creating quotation', err);
  }
}

/**
 * Create a GST-compliant invoice
 */
export async function createInvoice(params: {
  client_name?: string;
  client_id?: string;
  project_id?: string;
  project_name?: string;
  service_description?: string;
  amount?: number;
  due_days?: number;
  is_gst?: boolean;
  status?: string;
  notes?: string;
  items?: Array<{ description?: string; quantity?: number; unit_price?: number; price?: number; amount?: number }>;
}): Promise<ToolResult> {
  try {
    let clientId = params.client_id || null;
    const clientName = params.client_name || 'Client';
    if (!clientId && params.client_name) {
      const { data: matchedClient } = await supabase
        .from('clients')
        .select('id')
        .or(`company.ilike.%${params.client_name}%,name.ilike.%${params.client_name}%`)
        .limit(1)
        .single();
      if (matchedClient) clientId = matchedClient.id;
    }

    const rawItems = Array.isArray(params.items) && params.items.length > 0
      ? params.items
      : [{ description: params.service_description || 'AI Automation Deliverable', quantity: 1, unit_price: parseNumeric(params.amount, 50000) }];

    const items = rawItems.map((item) => {
      const qty = parseNumeric(item.quantity, 1);
      const price = parseNumeric(item.unit_price ?? item.price ?? item.amount, 0);
      return {
        description: item.description || 'Milestone Delivery',
        quantity: qty,
        unit_price: price,
        total: qty * price,
      };
    });

    const subtotal = items.reduce((sum, it) => sum + it.total, 0);
    const isGst = params.is_gst !== false;
    const taxRate = isGst ? 18 : 0;
    const tax = isGst ? Math.round(subtotal * 0.18) : 0;
    const total = subtotal + tax;
    const dueDate = new Date(Date.now() + parseNumeric(params.due_days, 7) * 86400 * 1000).toISOString().split('T')[0];
    const invNumber = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data, error } = await supabase
      .from('invoices')
      .insert([{
        invoice_number: invNumber,
        currency: 'INR',
        client_id: clientId,
        client_name: clientName,
        project_id: params.project_id || null,
        project_name: params.project_name || null,
        issue_date: todayDateStr(),
        due_date: dueDate,
        items,
        subtotal,
        discount_amount: 0,
        is_gst: isGst,
        gst_type: 'IGST',
        tax_rate: taxRate,
        tax,
        igst: tax,
        cgst: 0,
        sgst: 0,
        hsn_sac_code: '998313',
        total,
        paid_amount: 0,
        status: params.status || 'Sent',
        notes: params.notes || 'Generated via AGX AI Assistant',
      }])
      .select()
      .single();

    if (error) return formatError('Failed to create invoice', error);
    return formatSuccess(`Invoice ${invNumber} created for "${clientName}" totaling ₹${total.toLocaleString('en-IN')}`, data);
  } catch (err) {
    return formatError('Unexpected error creating invoice', err);
  }
}

/**
 * Record an invoice payment atomically into the payments ledger and reconcile invoice, project, client & partner balances
 */
export async function recordPayment(params: {
  invoice_id?: string;
  invoice_number?: string;
  amount: number;
  payment_method?: string;
  payment_date?: string;
  transaction_id?: string;
  notes?: string;
}): Promise<ToolResult> {
  try {
    const payAmount = parseNumeric(params.amount, 0);
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      return formatError('A valid positive payment amount is required.');
    }

    const txResult = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      let invRow: any = null;
      if (params.invoice_id) {
        const rows = await txQuery('SELECT * FROM invoices WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [params.invoice_id]);
        invRow = rows?.[0] || null;
      } else if (params.invoice_number) {
        const rows = await txQuery('SELECT * FROM invoices WHERE invoice_number = ? AND deleted_at IS NULL FOR UPDATE', [params.invoice_number]);
        invRow = rows?.[0] || null;
      }
      if (!invRow) throw new Error('Invoice not found. Provide valid invoice_number or invoice_id.');

      const paymentId = generateUuid();
      const paymentDate = String(params.payment_date || todayDateStr()).slice(0, 10);
      const paymentMethod = params.payment_method || 'Bank Transfer';
      const transactionId = params.transaction_id || `TXN-${Date.now()}`;
      const notes = params.notes || `Payment recorded for ${invRow.invoice_number} via AGX MCP`;

      await txExec(
        `INSERT INTO payments (id, invoice_id, invoice_number, currency, client_id, client_name, project_id, project_name, amount, payment_date, payment_method, transaction_id, status, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Paid', ?, ?)`,
        [
          paymentId,
          invRow.id,
          invRow.invoice_number || null,
          invRow.currency || 'INR',
          invRow.client_id || null,
          invRow.client_name || null,
          invRow.project_id || null,
          invRow.project_name || null,
          payAmount,
          paymentDate,
          paymentMethod,
          transactionId,
          notes,
          toMysqlDateTime(),
        ]
      );

      const reconciled = await reconcilePaymentEntities({
        payment: {
          id: paymentId,
          invoice_id: invRow.id,
          client_id: invRow.client_id || null,
          project_id: invRow.project_id || null,
          amount: payAmount,
          payment_date: paymentDate,
          status: 'Paid',
        },
        invoiceId: invRow.id,
        projectId: invRow.project_id || null,
        clientId: invRow.client_id || null,
        query: txQuery,
        execute: txExec,
      });

      await writeAuditLogTx(txExec, {
        user_name: 'AGX AI Assistant',
        user_role: 'Super Admin',
        action_type: 'PAYMENT_RECORDED',
        entity_type: 'Payment',
        entity_id: paymentId,
        description: `Recorded payment of ₹${payAmount.toLocaleString('en-IN')} for ${invRow.invoice_number} via ${paymentMethod}`,
      });

      return {
        paymentId,
        invoiceNumber: invRow.invoice_number,
        invoice: reconciled.invoice,
      };
    });

    const nextStatus = txResult.invoice?.status || 'Partially Paid';
    const totalPaid = parseNumeric(txResult.invoice?.paid_amount, payAmount);
    return formatSuccess(
      `Payment of ₹${payAmount.toLocaleString('en-IN')} recorded into ledger for ${txResult.invoiceNumber}. Total paid: ₹${totalPaid.toLocaleString('en-IN')} (${nextStatus}).`,
      txResult
    );
  } catch (err) {
    return formatError('Failed to record payment', err);
  }
}

/**
 * Record an approved operating expense
 */
export async function recordExpense(params: {
  amount: number;
  category?: string;
  description?: string;
  vendor?: string;
  expense_date?: string;
  payment_method?: string;
  approved_by?: string;
}): Promise<ToolResult> {
  try {
    const amount = parseNumeric(params.amount, 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return formatError('A valid positive expense amount is required.');
    }
    const category = params.category || 'Infrastructure/Cloud';
    const { data, error } = await supabase
      .from('expenses')
      .insert([{
        category,
        amount,
        expense_date: String(params.expense_date || todayDateStr()).slice(0, 10),
        vendor: params.vendor || 'Vendor',
        description: params.description || 'Business Expense',
        payment_method: params.payment_method || 'Bank Transfer',
        approved_by: params.approved_by || 'Leadership',
        status: 'Approved',
      }])
      .select()
      .single();

    if (error) return formatError('Failed to record expense', error);
    return formatSuccess(`Expense of ₹${amount.toLocaleString('en-IN')} recorded under "${category}"`, data);
  } catch (err) {
    return formatError('Unexpected error recording expense', err);
  }
}

/**
 * Record a partner commission payout transactionally with 5% TDS, PAN check & balance lock
 */
export async function recordPartnerPayout(params: {
  partner_code?: string;
  partner_id?: string;
  amount: number;
  pan_tax_id?: string;
  payment_method?: string;
  payout_date?: string;
  transaction_ref?: string;
  status?: 'Completed' | 'Pending';
  notes?: string;
}): Promise<ToolResult> {
  try {
    const partnerRef = (params.partner_code || params.partner_id || '').trim();
    const amount = parseNumeric(params.amount, 0);
    if (!partnerRef || !Number.isFinite(amount) || amount <= 0) {
      return formatError('partner_code (or partner_id) and a positive amount are required.');
    }
    const MIN_PAYOUT_INR = 1000;
    if (amount < MIN_PAYOUT_INR) {
      return formatError(`Minimum payout threshold is ₹${MIN_PAYOUT_INR.toLocaleString('en-IN')}.`);
    }

    const txOut = await withTransaction(async ({ query: txQuery, execute: txExec }) => {
      const matchedPartners = await txQuery(
        `SELECT * FROM partners WHERE deleted_at IS NULL AND (id = ? OR LOWER(COALESCE(referral_code, '')) LIKE LOWER(?)) LIMIT 1 FOR UPDATE`,
        [partnerRef, `%${partnerRef}%`]
      );
      const partner = matchedPartners?.[0];
      if (!partner) throw new Error('Partner not found.');

      let payoutDetails = partner.payout_details;
      if (typeof payoutDetails === 'string') {
        try { payoutDetails = JSON.parse(payoutDetails); } catch { payoutDetails = {}; }
      }
      const pan = String(params.pan_tax_id || payoutDetails?.panTaxId || '').trim().toUpperCase();
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
        throw new Error('Valid 10-character Indian PAN is required before commission withdrawal (TDS Sec 194H).');
      }

      const earnedRows = await txQuery(
        'SELECT COALESCE(SUM(commission_earned), 0) AS totalEarned FROM partner_referrals WHERE partner_id = ? AND deleted_at IS NULL',
        [partner.id]
      );
      const reservedRows = await txQuery(
        "SELECT COALESCE(SUM(amount), 0) AS reserved FROM partner_payouts WHERE partner_id = ? AND deleted_at IS NULL AND status IN ('Completed', 'Paid', 'Pending')",
        [partner.id]
      );
      const availableBalance = Math.max(
        0,
        Math.round(parseNumeric(earnedRows?.[0]?.totalEarned, 0) - parseNumeric(reservedRows?.[0]?.reserved, 0))
      );
      if (amount > availableBalance) {
        throw new Error(`Requested payout (₹${amount.toLocaleString('en-IN')}) exceeds available unlocked balance (₹${availableBalance.toLocaleString('en-IN')}).`);
      }

      const payoutId = generateUuid();
      const tdsRate = 0.05;
      const tdsAmount = Math.round(amount * tdsRate);
      const netDisbursed = Math.max(0, amount - tdsAmount);
      const voucherNumber = `VCH-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
      const payoutStatus = params.status === 'Pending' ? 'Pending' : 'Completed';
      const txRef = params.transaction_ref || `TXN-${Date.now()}`;
      const method = params.payment_method || partner.payout_method || 'UPI';
      const payoutDate = String(params.payout_date || todayDateStr()).slice(0, 10);
      const notes = params.notes || `Commission Payout via AGX MCP (PAN: ${pan}, 5% TDS: ₹${tdsAmount.toLocaleString('en-IN')})`;

      await txExec(
        `INSERT INTO partner_payouts (id, partner_id, amount, payout_date, payment_method, transaction_ref, status, tds_rate, tds_amount, net_disbursed, voucher_number, pan_tax_id, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [payoutId, partner.id, amount, payoutDate, method, txRef, payoutStatus, tdsRate, tdsAmount, netDisbursed, voucherNumber, pan, notes, toMysqlDateTime()]
      );

      const wallet = await reconcilePartnerWallet({ partnerId: partner.id, query: txQuery, execute: txExec });

      await writeAuditLogTx(txExec, {
        user_name: 'AGX AI Assistant',
        user_role: 'Super Admin',
        action_type: 'CREATE',
        entity_type: 'Partner',
        entity_id: payoutId,
        description: `Recorded ${payoutStatus} payout ${voucherNumber} of ₹${amount.toLocaleString('en-IN')} (Net ₹${netDisbursed.toLocaleString('en-IN')} after 5% TDS) for Partner "${partner.name}"`,
      });

      return {
        payoutId,
        voucherNumber,
        netDisbursed,
        tdsAmount,
        status: payoutStatus,
        partnerName: partner.name,
        wallet,
      };
    });

    return formatSuccess(
      `Payout ${txOut.voucherNumber} of ₹${amount.toLocaleString('en-IN')} (Net ₹${txOut.netDisbursed.toLocaleString('en-IN')} after 5% TDS) recorded for Partner "${txOut.partnerName}".`,
      txOut
    );
  } catch (err) {
    return formatError('Failed to record partner payout', err);
  }
}

export { SETTLED_PAYMENT_SQL };
