import crypto from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import { pool, parseNumeric } from './db.js';

export const SETTLED_PAYMENT_STATUSES = ['Paid', 'PAID', 'Settled', 'Completed', 'COMPLETED'] as const;
export const SETTLED_PAYMENT_SQL = "status IN ('Paid', 'PAID', 'Settled', 'Completed', 'COMPLETED')";

export function isSettledPayment(status?: string | null): boolean {
  return SETTLED_PAYMENT_STATUSES.includes(String(status || '').trim() as any);
}

export function generateUuid(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : crypto.randomBytes(16).toString('hex');
}

export function todayDateStr(): string {
  return new Date().toISOString().split('T')[0];
}

export function toMysqlDateTime(input?: string | Date | null): string {
  const d = input ? new Date(input) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return safe.toISOString().slice(0, 19).replace('T', ' ');
}

export function normalizeRate(rate?: number | null, fallback = 0.10): number {
  const num = Number(rate);
  if (!Number.isFinite(num) || num <= 0) {
    const fb = Number(fallback);
    if (!Number.isFinite(fb) || fb <= 0) return 0.10;
    return fb >= 1 ? fb / 100 : fb;
  }
  return num >= 1 ? num / 100 : num;
}

export type TxQueryFn = (sql: string, params?: any[]) => Promise<any[]>;
export type TxExecFn = (sql: string, params?: any[]) => Promise<any>;

export async function withTransaction<T>(
  fn: (ctx: { conn: PoolConnection; query: TxQueryFn; execute: TxExecFn }) => Promise<T>
): Promise<T> {
  if (!pool) {
    throw new Error('Hostinger MySQL connection pool is not configured.');
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const txQuery: TxQueryFn = async (sql, params = []) => {
      const [rows] = await conn.query(sql, params);
      return Array.isArray(rows) ? rows : [];
    };
    const txExec: TxExecFn = async (sql, params = []) => {
      const [result] = await conn.execute(sql, params);
      return result;
    };
    const out = await fn({ conn, query: txQuery, execute: txExec });
    await conn.commit();
    return out;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // ignore rollback errors after failure
    }
    throw err;
  } finally {
    conn.release();
  }
}

export function calculatePartnerTierRate(monthlyVolume: number, customRate: number | null = null): { rate: number; tierName: string } {
  if (customRate !== null && Number.isFinite(Number(customRate)) && Number(customRate) > 0) {
    const r = normalizeRate(customRate);
    return { rate: r, tierName: 'Custom' };
  }
  const vol = Math.max(0, Number(monthlyVolume) || 0);
  if (vol > 1200000) return { rate: 0.25, tierName: 'Elite' };
  if (vol > 400000) return { rate: 0.20, tierName: 'Pro' };
  if (vol > 250000) return { rate: 0.15, tierName: 'Base' };
  return { rate: 0.10, tierName: 'Starter' };
}

export async function reconcilePartnerWallet({
  partnerId,
  query,
  execute,
}: {
  partnerId: string;
  query: TxQueryFn;
  execute: TxExecFn;
}) {
  if (!partnerId) return null;

  const refRows = await query(
    'SELECT COALESCE(SUM(commission_earned), 0) AS totalEarned FROM partner_referrals WHERE partner_id = ? AND deleted_at IS NULL',
    [partnerId]
  );
  const paidRows = await query(
    "SELECT COALESCE(SUM(amount), 0) AS paidEarned FROM partner_payouts WHERE partner_id = ? AND deleted_at IS NULL AND status IN ('Completed', 'Paid')",
    [partnerId]
  );
  const reservedRows = await query(
    "SELECT COALESCE(SUM(amount), 0) AS reservedEarned FROM partner_payouts WHERE partner_id = ? AND deleted_at IS NULL AND status IN ('Completed', 'Paid', 'Pending')",
    [partnerId]
  );

  const totalEarnings = Math.round(parseNumeric(refRows?.[0]?.totalEarned, 0));
  const paidEarnings = Math.round(parseNumeric(paidRows?.[0]?.paidEarned, 0));
  const reservedEarnings = Math.round(parseNumeric(reservedRows?.[0]?.reservedEarned, 0));
  const pendingEarnings = Math.max(0, totalEarnings - reservedEarnings);

  await execute(
    'UPDATE partners SET total_earnings = ?, paid_earnings = ?, pending_earnings = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [totalEarnings, paidEarnings, pendingEarnings, partnerId]
  );
  return { totalEarnings, paidEarnings, pendingEarnings, reservedEarnings };
}

export async function syncPartnerReferralsByMonthlyTiers({
  partnerId,
  targetMonths = null,
  query,
  execute,
}: {
  partnerId: string;
  targetMonths?: Set<string> | string[] | null;
  query: TxQueryFn;
  execute: TxExecFn;
}) {
  const pRows = await query('SELECT * FROM partners WHERE id = ? AND deleted_at IS NULL LIMIT 1', [partnerId]);
  const partner = pRows?.[0];
  if (!partner) return;

  const isCustomRate = Boolean(partner.is_custom_rate && Number(partner.custom_commission_rate) > 0);
  const customRate = isCustomRate ? normalizeRate(partner.custom_commission_rate) : null;

  const refs = await query(
    'SELECT id, client_id, project_id, total_paid, deal_value, commission_rate, created_at FROM partner_referrals WHERE partner_id = ? AND deleted_at IS NULL',
    [partnerId]
  );
  const monthVolumeMap = new Map<string, number>();
  const refMonthMap = new Map<string, string>();

  for (const r of refs || []) {
    const payRows = await query(
      `SELECT amount, COALESCE(DATE_FORMAT(payment_date, '%Y-%m'), LEFT(created_at, 7)) AS payMonth
       FROM payments
       WHERE deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL} AND (
         (? IS NOT NULL AND project_id = ?) OR
         (? IS NULL AND ? IS NOT NULL AND client_id = ?)
       )`,
      [r.project_id || null, r.project_id || null, r.project_id || null, r.client_id || null, r.client_id || null]
    );

    if (payRows && payRows.length > 0) {
      let latestMonth = String(r.created_at || new Date().toISOString()).slice(0, 7);
      for (const p of payRows) {
        const m = String(p.payMonth || latestMonth).slice(0, 7);
        const amt = parseNumeric(p.amount, 0);
        monthVolumeMap.set(m, (monthVolumeMap.get(m) || 0) + amt);
        if (m > latestMonth) latestMonth = m;
      }
      refMonthMap.set(r.id, latestMonth);
    } else {
      const fallbackMonth = String(r.created_at || new Date().toISOString()).slice(0, 7);
      const amt = parseNumeric(r.total_paid, 0);
      if (amt > 0) {
        monthVolumeMap.set(fallbackMonth, (monthVolumeMap.get(fallbackMonth) || 0) + amt);
      }
      refMonthMap.set(r.id, fallbackMonth);
    }
  }

  const filterSet = targetMonths
    ? targetMonths instanceof Set
      ? targetMonths
      : new Set(targetMonths)
    : null;

  for (const r of refs || []) {
    const refMonth = refMonthMap.get(r.id);
    if (filterSet && refMonth && !filterSet.has(refMonth)) continue;

    const totalPaid = parseNumeric(r.total_paid, 0);
    const vol = (refMonth ? monthVolumeMap.get(refMonth) : 0) || 0;
    const { rate: effRate } = calculatePartnerTierRate(vol, customRate);
    const commissionEarned = Math.round(totalPaid * effRate);

    await execute(
      'UPDATE partner_referrals SET commission_rate = ?, commission_earned = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [effRate, commissionEarned, r.id]
    );
  }

  await reconcilePartnerWallet({ partnerId, query, execute });
}

export async function reconcileClientTotalValue({
  clientId,
  query,
  execute,
}: {
  clientId: string;
  query: TxQueryFn;
  execute: TxExecFn;
}) {
  if (!clientId) return null;

  const clientRows = await query('SELECT id, total_value, total_paid FROM clients WHERE id = ? AND deleted_at IS NULL LIMIT 1', [clientId]);
  const client = clientRows?.[0];
  if (!client) return null;

  const projRows = await query(
    'SELECT COALESCE(SUM(project_value), 0) AS projSum FROM projects WHERE client_id = ? AND deleted_at IS NULL',
    [clientId]
  );
  const directRows = await query(
    `SELECT COALESCE(SUM(amount), 0) AS directSum FROM payments WHERE client_id = ? AND project_id IS NULL AND deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL}`,
    [clientId]
  );

  const projSum = parseNumeric(projRows?.[0]?.projSum, 0);
  const directSum = parseNumeric(directRows?.[0]?.directSum, 0);
  const totalValue = Math.max(parseNumeric(client.total_value, 0), projSum + directSum);
  const totalPaid = parseNumeric(client.total_paid, 0);
  const outstandingAmount = Math.max(0, totalValue - totalPaid);

  await execute(
    'UPDATE clients SET total_value = ?, outstanding_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [totalValue, outstandingAmount, clientId]
  );
  return { totalValue, totalPaid, outstandingAmount };
}

export async function reconcilePaymentEntities({
  payment = {},
  invoiceId,
  projectId,
  clientId,
  query,
  execute,
}: {
  payment?: Record<string, any>;
  invoiceId?: string | null;
  projectId?: string | null;
  clientId?: string | null;
  query: TxQueryFn;
  execute: TxExecFn;
}) {
  let effectiveInvoiceId = invoiceId || payment.invoice_id || null;
  let effectiveProjectId = projectId || payment.project_id || null;
  let effectiveClientId = clientId || payment.client_id || null;
  let invoiceRecord: any = null;

  if (effectiveInvoiceId) {
    const invRows = await query('SELECT * FROM invoices WHERE id = ? AND deleted_at IS NULL LIMIT 1', [effectiveInvoiceId]);
    invoiceRecord = invRows?.[0] || null;
    if (invoiceRecord) {
      effectiveProjectId = effectiveProjectId || invoiceRecord.project_id || null;
      effectiveClientId = effectiveClientId || invoiceRecord.client_id || null;

      const invPayRows = await query(
        `SELECT COALESCE(SUM(amount), 0) AS paidSum FROM payments WHERE invoice_id = ? AND deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL}`,
        [effectiveInvoiceId]
      );
      const paidAmount = parseNumeric(invPayRows?.[0]?.paidSum, 0);
      const invTotal = parseNumeric(invoiceRecord.total, 0);
      let nextStatus = invoiceRecord.status || 'Sent';
      if (invTotal > 0 && paidAmount >= invTotal) nextStatus = 'Paid';
      else if (paidAmount > 0) nextStatus = 'Partially Paid';
      else if (nextStatus === 'Paid' || nextStatus === 'Partially Paid') nextStatus = 'Sent';

      await execute(
        'UPDATE invoices SET paid_amount = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [paidAmount, nextStatus, effectiveInvoiceId]
      );
      invoiceRecord = { ...invoiceRecord, paid_amount: paidAmount, status: nextStatus };

      if (paidAmount >= invTotal && invTotal > 0) {
        if (invoiceRecord.milestone_id) {
          await execute(
            "UPDATE project_milestones SET status = 'Completed', progress = 100, is_invoiced = 1, invoice_id = ? WHERE id = ?",
            [effectiveInvoiceId, invoiceRecord.milestone_id]
          );
        } else {
          await execute(
            "UPDATE project_milestones SET status = 'Completed', progress = 100 WHERE invoice_id = ?",
            [effectiveInvoiceId]
          );
        }
        if (invoiceRecord.quotation_id) {
          await execute(
            "UPDATE quotations SET status = 'Converted', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL",
            [invoiceRecord.quotation_id]
          );
        }
      }
    }
  }

  if (effectiveProjectId) {
    const projRows = await query('SELECT id, project_value, client_id FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1', [effectiveProjectId]);
    const proj = projRows?.[0];
    if (proj) {
      effectiveClientId = effectiveClientId || proj.client_id || null;
      const projPayRows = await query(
        `SELECT COALESCE(SUM(amount), 0) AS paidSum FROM payments WHERE project_id = ? AND deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL}`,
        [effectiveProjectId]
      );
      const receivedAmount = parseNumeric(projPayRows?.[0]?.paidSum, 0);
      const pendingAmount = Math.max(0, parseNumeric(proj.project_value, 0) - receivedAmount);
      await execute(
        'UPDATE projects SET received_amount = ?, pending_amount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [receivedAmount, pendingAmount, effectiveProjectId]
      );
    }
  }

  if (effectiveClientId) {
    const clientRows = await query('SELECT id, total_value FROM clients WHERE id = ? AND deleted_at IS NULL LIMIT 1', [effectiveClientId]);
    const client = clientRows?.[0];
    if (client) {
      const clientPayRows = await query(
        `SELECT COALESCE(SUM(amount), 0) AS paidSum FROM payments WHERE client_id = ? AND deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL}`,
        [effectiveClientId]
      );
      const totalPaid = parseNumeric(clientPayRows?.[0]?.paidSum, 0);
      await execute(
        'UPDATE clients SET total_paid = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [totalPaid, effectiveClientId]
      );
      await reconcileClientTotalValue({ clientId: effectiveClientId, query, execute });
    }
  }

  // Reconcile partner referrals tied to project or client
  if (effectiveProjectId || effectiveClientId) {
    const refRows = await query(
      `SELECT * FROM partner_referrals
       WHERE deleted_at IS NULL AND (
         (? IS NOT NULL AND project_id = ?) OR
         (? IS NULL AND ? IS NOT NULL AND client_id = ?)
       )`,
      [effectiveProjectId || null, effectiveProjectId || null, effectiveProjectId || null, effectiveClientId || null, effectiveClientId || null]
    );

    const affectedPartnerIds = new Set<string>();
    for (const ref of refRows || []) {
      const refPayRows = await query(
        `SELECT COALESCE(SUM(amount), 0) AS paidSum FROM payments
         WHERE deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL} AND (
           (? IS NOT NULL AND project_id = ?) OR
           (? IS NULL AND ? IS NOT NULL AND client_id = ?)
         )`,
        [ref.project_id || null, ref.project_id || null, ref.project_id || null, ref.client_id || null, ref.client_id || null]
      );
      const totalPaid = parseNumeric(refPayRows?.[0]?.paidSum, 0);
      const dealValue = Math.max(parseNumeric(ref.deal_value, 0), totalPaid);
      const pendingPayment = Math.max(0, dealValue - totalPaid);
      const paymentStatus = totalPaid >= dealValue && dealValue > 0 ? 'Fully Paid' : totalPaid > 0 ? 'Partially Paid' : 'Pending';
      const sopStage = totalPaid > 0 ? 'Won — Advance Received' : ref.sop_stage;
      const dealStatus = totalPaid > 0 ? 'WON' : ref.deal_status;

      await execute(
        'UPDATE partner_referrals SET total_paid = ?, deal_value = ?, pending_payment = ?, payment_status = ?, sop_stage = ?, deal_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [totalPaid, dealValue, pendingPayment, paymentStatus, sopStage, dealStatus, ref.id]
      );
      if (ref.partner_id) affectedPartnerIds.add(ref.partner_id);
    }

    for (const pid of affectedPartnerIds) {
      await syncPartnerReferralsByMonthlyTiers({ partnerId: pid, query, execute });
    }
  }

  return {
    invoice: invoiceRecord,
    invoiceId: effectiveInvoiceId,
    projectId: effectiveProjectId,
    clientId: effectiveClientId,
  };
}

export async function writeAuditLogTx(
  execute: TxExecFn,
  entry: {
    user_name?: string;
    user_role?: string;
    action_type: string;
    entity_type: string;
    entity_id?: string | null;
    description: string;
  }
) {
  await execute(
    'INSERT INTO audit_logs (id, user_name, user_role, action_type, entity_type, entity_id, description) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      generateUuid(),
      entry.user_name || 'AGX AI Assistant',
      entry.user_role || 'Super Admin',
      entry.action_type,
      entry.entity_type,
      entry.entity_id || null,
      entry.description,
    ]
  );
}
