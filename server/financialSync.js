// ============================================================================
// AGX Financial Reconciliation Helpers (Deterministic SUM-Based Balances)
// Eliminates double counting, SQL left-to-right SET bugs, and stale Partner wallets.
// ============================================================================

export const SETTLED_PAYMENT_SQL = "(status IS NULL OR LOWER(status) NOT IN ('pending', 'overdue', 'refunded'))";

export function isSettledPayment(p) {
  const s = String(typeof p === 'string' ? p : (p?.status || '')).toLowerCase();
  return s !== 'pending' && s !== 'overdue' && s !== 'refunded';
}

export function calculatePartnerTierRate(volume = 0) {
  if (volume > 1200000) return 0.25;
  if (volume > 400000) return 0.20;
  if (volume > 250000) return 0.15;
  return 0.10;
}

export async function reconcilePartnerWallet({ partnerId, query, execute }) {
  if (!partnerId) return null;

  const pRows = await query('SELECT * FROM partners WHERE id = ? AND deleted_at IS NULL LIMIT 1', [partnerId]);
  const partner = pRows?.[0];
  if (!partner) return null;

  const refRows = await query(
    'SELECT COALESCE(SUM(commission_earned), 0) AS totalEarned FROM partner_referrals WHERE partner_id = ? AND deleted_at IS NULL',
    [partnerId]
  );
  const payRows = await query(
    "SELECT COALESCE(SUM(amount), 0) AS totalPaidOut FROM partner_payouts WHERE partner_id = ? AND deleted_at IS NULL AND status IN ('Completed', 'Paid')",
    [partnerId]
  );
  const reservedRows = await query(
    "SELECT COALESCE(SUM(amount), 0) AS totalReserved FROM partner_payouts WHERE partner_id = ? AND deleted_at IS NULL AND status IN ('Completed', 'Paid', 'Pending')",
    [partnerId]
  );
  const totalEarnings = Number(refRows?.[0]?.totalEarned) || 0;
  const paidEarnings = Number(payRows?.[0]?.totalPaidOut) || 0;
  const reservedEarnings = Number(reservedRows?.[0]?.totalReserved) || 0;
  const pendingEarnings = Math.max(0, totalEarnings - reservedEarnings);

  await execute(
    'UPDATE partners SET total_earnings = ?, paid_earnings = ?, pending_earnings = ? WHERE id = ?',
    [totalEarnings, paidEarnings, pendingEarnings, partnerId]
  );
  return { totalEarnings, paidEarnings, pendingEarnings, reservedEarnings };
}

/**
 * Compute monthly collected volume per calendar month (YYYY-MM) from settled payments first,
 * falling back to referral created_at (NEVER updated_at) when payments rows are absent.
 */
async function computePartnerMonthlyState({ partnerId, query }) {
  const refs = await query(
    'SELECT id, client_id, project_id, total_paid, deal_value, commission_rate, created_at FROM partner_referrals WHERE partner_id = ? AND deleted_at IS NULL',
    [partnerId]
  );
  const monthVolumeMap = new Map();
  const refMonthMap = new Map();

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
        const amt = Number(p.amount) || 0;
        monthVolumeMap.set(m, (monthVolumeMap.get(m) || 0) + amt);
        if (m > latestMonth) latestMonth = m;
      }
      refMonthMap.set(r.id, latestMonth);
    } else {
      const fallbackMonth = String(r.created_at || new Date().toISOString()).slice(0, 7);
      const amt = Number(r.total_paid) || 0;
      if (amt > 0) {
        monthVolumeMap.set(fallbackMonth, (monthVolumeMap.get(fallbackMonth) || 0) + amt);
      }
      refMonthMap.set(r.id, fallbackMonth);
    }
  }

  return { refs: refs || [], monthVolumeMap, refMonthMap };
}

/**
 * Retroactively upgrade / synchronize all referrals for a partner in affected month(s).
 */
async function syncPartnerReferralsByMonthlyTiers({ partnerId, targetMonths = null, query, execute }) {
  const pRows = await query('SELECT * FROM partners WHERE id = ? LIMIT 1', [partnerId]);
  const partner = pRows?.[0];
  if (!partner) return;

  const isCustomRate = Boolean(partner.is_custom_rate && Number(partner.custom_commission_rate) > 0);
  const customRate = isCustomRate ? Number(partner.custom_commission_rate) : null;
  const { refs, monthVolumeMap, refMonthMap } = await computePartnerMonthlyState({ partnerId, query });

  for (const r of refs) {
    const refMonth = refMonthMap.get(r.id);
    if (targetMonths && !targetMonths.has(refMonth)) continue;
    const totalPaid = Number(r.total_paid) || 0;
    const commRate = isCustomRate
      ? customRate
      : calculatePartnerTierRate(monthVolumeMap.get(refMonth) || totalPaid);
    const commissionEarned = Math.round(totalPaid * commRate);

    await execute(
      'UPDATE partner_referrals SET commission_rate = ?, commission_earned = ? WHERE id = ?',
      [commRate, commissionEarned, r.id]
    );
  }
}

export async function reconcileSinglePartnerReferral({ referralId, query, execute }) {
  if (!referralId) return null;

  const refRows = await query('SELECT * FROM partner_referrals WHERE id = ? AND deleted_at IS NULL LIMIT 1', [referralId]);
  const ref = refRows?.[0];
  if (!ref) return null;

  const totalPaid = Number(ref.total_paid) || 0;
  const dealVal = Number(ref.deal_value) || 0;
  const pendingPayment = Math.max(0, dealVal - totalPaid);
  const paymentStatus = totalPaid <= 0 ? 'Pending' : (totalPaid >= dealVal && dealVal > 0 ? 'Fully Paid' : 'Partially Paid');

  await execute(
    `UPDATE partner_referrals
     SET cash_collected_amount = ?, pending_payment = ?, payment_status = ?
     WHERE id = ?`,
    [totalPaid, pendingPayment, paymentStatus, ref.id]
  );

  await syncPartnerReferralsByMonthlyTiers({ partnerId: ref.partner_id, query, execute });
  await reconcilePartnerWallet({ partnerId: ref.partner_id, query, execute });

  const finalRow = (await query('SELECT * FROM partner_referrals WHERE id = ? LIMIT 1', [ref.id]))?.[0];
  return {
    totalPaid,
    pendingPayment,
    paymentStatus,
    commRate: Number(finalRow?.commission_rate) || 0.10,
    commissionEarned: Number(finalRow?.commission_earned) || 0
  };
}

export async function reconcileClientTotalValue({ clientId, query, execute }) {
  if (!clientId) return null;
  const [cntRow] = await query(
    'SELECT COUNT(*) AS cnt, COALESCE(SUM(project_value), 0) AS sumProjVal FROM projects WHERE client_id = ? AND deleted_at IS NULL',
    [clientId]
  );
  if ((Number(cntRow?.cnt) || 0) > 0) {
    const newTotalValue = Number(cntRow.sumProjVal) || 0;
    const [clRow] = await query('SELECT total_paid FROM clients WHERE id = ? LIMIT 1', [clientId]);
    const totalPaid = Number(clRow?.total_paid) || 0;
    const outstanding = Math.max(0, newTotalValue - totalPaid);
    await execute(
      'UPDATE clients SET total_value = ?, outstanding_amount = ? WHERE id = ?',
      [newTotalValue, outstanding, clientId]
    );
    return { totalValue: newTotalValue, outstanding };
  }
  return null;
}

export async function reconcilePaymentEntities({ invoiceId, clientId, projectId, query, execute }) {
  // 1. Invoice balance recalculation via SUM() of settled payments
  if (invoiceId) {
    const invRows = await query('SELECT total FROM invoices WHERE id = ? LIMIT 1', [invoiceId]);
    if (invRows && invRows.length > 0) {
      const total = Number(invRows[0].total) || 0;
      const sumRows = await query(
        `SELECT COALESCE(SUM(amount), 0) AS sumPaid FROM payments WHERE invoice_id = ? AND deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL}`,
        [invoiceId]
      );
      const sumPaid = Number(sumRows?.[0]?.sumPaid) || 0;
      const nextStatus = sumPaid >= total && total > 0 ? 'Paid' : (sumPaid > 0 ? 'Partially Paid' : 'Sent');
      await execute(
        'UPDATE invoices SET paid_amount = ?, status = ? WHERE id = ?',
        [sumPaid, nextStatus, invoiceId]
      );
    }
  }

  // 2. Client balance recalculation via SUM()
  if (clientId) {
    const clRows = await query('SELECT total_value FROM clients WHERE id = ? LIMIT 1', [clientId]);
    if (clRows && clRows.length > 0) {
      const totalVal = Number(clRows[0].total_value) || 0;
      const sumRows = await query(
        `SELECT COALESCE(SUM(amount), 0) AS sumPaid FROM payments WHERE client_id = ? AND deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL}`,
        [clientId]
      );
      const sumPaid = Number(sumRows?.[0]?.sumPaid) || 0;
      const outstanding = Math.max(0, totalVal - sumPaid);
      await execute(
        'UPDATE clients SET total_paid = ?, outstanding_amount = ? WHERE id = ?',
        [sumPaid, outstanding, clientId]
      );
    }
  }

  // 3. Project balance recalculation via SUM()
  if (projectId) {
    const prjRows = await query('SELECT project_value FROM projects WHERE id = ? LIMIT 1', [projectId]);
    if (prjRows && prjRows.length > 0) {
      const prjVal = Number(prjRows[0].project_value) || 0;
      const sumRows = await query(
        `SELECT COALESCE(SUM(amount), 0) AS sumPaid FROM payments WHERE project_id = ? AND deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL}`,
        [projectId]
      );
      const sumPaid = Number(sumRows?.[0]?.sumPaid) || 0;
      const pending = Math.max(0, prjVal - sumPaid);
      await execute(
        'UPDATE projects SET received_amount = ?, pending_amount = ? WHERE id = ?',
        [sumPaid, pending, projectId]
      );
    }
  }

  // 4. Linked PartnerReferral & Partner Wallet reconciliation (No multi-project double counting)
  if (clientId || projectId) {
    const refs = await query(
      `SELECT * FROM partner_referrals
       WHERE deleted_at IS NULL AND (
         (? IS NOT NULL AND project_id = ?) OR
         (? IS NOT NULL AND project_id IS NULL AND client_id = ?)
       )`,
      [projectId || null, projectId || null, clientId || null, clientId || null]
    );
    const touchedPartners = new Set();
    for (const ref of refs || []) {
      const sumRows = await query(
        `SELECT COALESCE(SUM(amount), 0) AS sumPaid FROM payments
         WHERE deleted_at IS NULL AND ${SETTLED_PAYMENT_SQL} AND (
           (? IS NOT NULL AND project_id = ?) OR
           (? IS NULL AND ? IS NOT NULL AND client_id = ?)
         )`,
        [ref.project_id || null, ref.project_id || null, ref.project_id || null, ref.client_id || null, ref.client_id || null]
      );
      const totalPaid = Number(sumRows?.[0]?.sumPaid) || 0;
      const dealVal = Number(ref.deal_value) || 0;
      const pendingPayment = Math.max(0, dealVal - totalPaid);
      const paymentStatus = totalPaid <= 0 ? 'Pending' : (totalPaid >= dealVal && dealVal > 0 ? 'Fully Paid' : 'Partially Paid');

      await execute(
        `UPDATE partner_referrals
         SET total_paid = ?, cash_collected_amount = ?, pending_payment = ?, payment_status = ?
         WHERE id = ?`,
        [totalPaid, totalPaid, pendingPayment, paymentStatus, ref.id]
      );
      touchedPartners.add(ref.partner_id);
    }

    for (const pid of touchedPartners) {
      await syncPartnerReferralsByMonthlyTiers({ partnerId: pid, query, execute });
      await reconcilePartnerWallet({ partnerId: pid, query, execute });
    }
  }
}
