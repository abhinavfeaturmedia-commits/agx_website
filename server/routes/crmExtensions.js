// ============================================================================
// AGX CRM Modular Route Extensions (SSE Delta Stream, Trash, Batch, Company Settings)
// ============================================================================

export function createCrmEventHub() {
  const clients = new Set();

  const broadcast = (payload) => {
    const data = `event: mutation\ndata: ${JSON.stringify({
      ...payload,
      timestamp: new Date().toISOString()
    })}\n\n`;
    for (const client of clients) {
      try {
        client.res.write(data);
      } catch {
        clients.delete(client);
      }
    }
  };

  const registerSseRoute = (app, authenticateStaff) => {
    app.get('/api/crm/stream', authenticateStaff, (req, res) => {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }

      const client = {
        userId: req.user.id,
        role: req.user.role,
        res
      };
      clients.add(client);
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, userId: req.user.id, time: new Date().toISOString() })}\n\n`);

      const heartbeat = setInterval(() => {
        try {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          clearInterval(heartbeat);
          clients.delete(client);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(heartbeat);
        clients.delete(client);
      });
    });
  };

  return { broadcast, registerSseRoute, activeClientCount: () => clients.size };
}

const CRM_MODULE_TABLE_MAP = {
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
  'milestones': 'project_milestones',
  'project_milestones': 'project_milestones',
  'lead-activities': 'lead_activities',
  'lead_activities': 'lead_activities',
  'profiles': 'profiles'
};

const TRASH_SOURCES = [
  { module: 'leads', tableName: 'leads', titleCol: 'name', subCol: 'company' },
  { module: 'clients', tableName: 'clients', titleCol: 'company', subCol: 'name' },
  { module: 'projects', tableName: 'projects', titleCol: 'name', subCol: 'client_name' },
  { module: 'tasks', tableName: 'tasks', titleCol: 'title', subCol: 'status' },
  { module: 'invoices', tableName: 'invoices', titleCol: 'invoice_number', subCol: 'client_name' },
  { module: 'quotations', tableName: 'quotations', titleCol: 'quotation_number', subCol: 'recipient_name' },
  { module: 'payments', tableName: 'payments', titleCol: 'transaction_id', subCol: 'amount' },
  { module: 'expenses', tableName: 'expenses', titleCol: 'description', subCol: 'category' },
  { module: 'agreements', tableName: 'agreements', titleCol: 'name', subCol: 'client_name' },
  { module: 'documents', tableName: 'documents', titleCol: 'title', subCol: 'doc_type' },
  { module: 'issues', tableName: 'project_issues', titleCol: 'ticket_number', subCol: 'title' },
  { module: 'partners', tableName: 'partners', titleCol: 'name', subCol: 'email' },
  { module: 'events', tableName: 'calendar_events', titleCol: 'title', subCol: 'start_time' },
  { module: 'credentials', tableName: 'credentials_vault', titleCol: 'platform_name', subCol: 'username' }
];

export function registerCrmExtensionRoutes(deps) {
  const {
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
    broadcastEvent
  } = deps;

  // 1. Company & Billing Settings Singleton
  app.get('/api/crm/company-settings', async (_req, res) => {
    try {
      const rows = await query('SELECT settings_json, updated_by, updated_at FROM company_settings WHERE id = ? LIMIT 1', ['default']);
      if (!rows || rows.length === 0) {
        return res.json({ success: true, settings: null });
      }
      let settings = rows[0].settings_json;
      if (typeof settings === 'string') {
        try { settings = JSON.parse(settings); } catch { settings = null; }
      }
      return res.json({
        success: true,
        settings,
        updatedBy: rows[0].updated_by || null,
        updatedAt: rows[0].updated_at || null
      });
    } catch (err) {
      console.error('[Company Settings GET Error]', err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/crm/company-settings', async (req, res) => {
    if (!hasModuleActionPermission(req.user, 'settings', 'edit')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Only settings administrators can update company settings' });
    }
    const payload = req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ success: false, error: 'Settings payload object is required' });
    }
    try {
      const actor = req.user.fullName || req.user.email;
      await execute(
        `INSERT INTO company_settings (id, settings_json, updated_by) VALUES ('default', ?, ?)
         ON DUPLICATE KEY UPDATE settings_json = VALUES(settings_json), updated_by = VALUES(updated_by)`,
        [JSON.stringify(payload), actor]
      );
      await writeServerAuditLog({
        userName: actor,
        userRole: req.user.role,
        actionType: 'UPDATE',
        entityType: 'CompanySettings',
        entityId: 'default',
        description: `Updated company branding, GST/tax, or multi-currency FX settings`
      });
      broadcastEvent?.({ module: 'company-settings', tableName: 'company_settings', action: 'UPDATE', id: 'default', actorId: req.user.id });
      return res.json({ success: true, settings: payload, mysqlPersisted: true });
    } catch (err) {
      console.error('[Company Settings PUT Error]', err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Unified Soft-Delete Trash & Recycle Bin Listing
  app.get('/api/crm/trash', async (req, res) => {
    try {
      const moduleFilter = String(req.query?.module || '').trim().toLowerCase();
      const searchQ = String(req.query?.q || '').trim().toLowerCase();
      const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
      const items = [];

      for (const src of TRASH_SOURCES) {
        if (moduleFilter && moduleFilter !== 'all' && src.module !== moduleFilter) continue;
        const permKey = TABLE_PERMISSION_MAP[src.tableName];
        if (!hasModuleActionPermission(req.user, permKey, 'view')) continue;

        const validCols = await getValidTableColumns(src.tableName);
        if (!validCols || !validCols.has('deleted_at')) continue;

        const rows = await query(
          `SELECT * FROM \`${src.tableName}\` WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 200`
        ).catch(() => []);

        for (const r of rows || []) {
          if (scope && !isRowVisibleToPartnership(src.tableName, r, scope)) continue;
          const title = String(r[src.titleCol] || r.name || r.title || r.id);
          const subtitle = r[src.subCol] !== undefined && r[src.subCol] !== null ? String(r[src.subCol]) : '';
          if (searchQ && !title.toLowerCase().includes(searchQ) && !subtitle.toLowerCase().includes(searchQ) && !src.module.includes(searchQ)) {
            continue;
          }
          items.push({
            id: r.id,
            module: src.module,
            tableName: src.tableName,
            title,
            subtitle,
            deletedAt: r.deleted_at,
            createdAt: r.created_at || null
          });
        }
      }

      items.sort((a, b) => new Date(b.deletedAt || 0).getTime() - new Date(a.deletedAt || 0).getTime());
      return res.json({ success: true, count: items.length, items });
    } catch (err) {
      console.error('[Trash GET Error]', err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Permanent Purge of Soft-Deleted Record (Super Admin Only)
  app.delete('/api/crm/:module/purge/:id', async (req, res) => {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ success: false, error: 'Forbidden: Only Super Admin can permanently purge trashed records' });
    }
    const { module, id } = req.params;
    const tableName = CRM_MODULE_TABLE_MAP[module];
    if (!tableName || tableName === 'audit_logs') {
      return res.status(400).json({ success: false, error: 'Unsupported module for purge' });
    }
    try {
      const validCols = await getValidTableColumns(tableName);
      if (!validCols || !validCols.has('deleted_at')) {
        return res.status(400).json({ success: false, error: 'Module does not support soft-delete trash' });
      }
      const existing = await query(`SELECT id FROM \`${tableName}\` WHERE id = ? AND deleted_at IS NOT NULL LIMIT 1`, [id]);
      if (!existing || existing.length === 0) {
        return res.status(404).json({ success: false, error: 'Trashed record not found (restore or move to trash first)' });
      }
      await execute(`DELETE FROM \`${tableName}\` WHERE id = ? AND deleted_at IS NOT NULL`, [id]);
      await writeServerAuditLog({
        userName: req.user.fullName || req.user.email,
        userRole: req.user.role,
        actionType: 'DELETE',
        entityType: tableName,
        entityId: id,
        description: `Permanently purged ${tableName} record ${id} from Trash`
      });
      broadcastEvent?.({ module, tableName, action: 'PURGE', id, actorId: req.user.id });
      return res.json({ success: true, id, message: 'Record permanently purged from MySQL' });
    } catch (err) {
      console.error('[Trash Purge Error]', err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Transactional Batch Update / Soft-Delete Endpoint (/api/crm/:module/batch)
  app.post('/api/crm/:module/batch', async (req, res) => {
    const { module } = req.params;
    const tableName = CRM_MODULE_TABLE_MAP[module];
    if (!tableName) {
      return res.status(400).json({ success: false, error: `Unknown CRM module: ${module}` });
    }
    if (tableName === 'audit_logs') {
      return res.status(403).json({ success: false, error: 'Forbidden: Audit logs are immutable' });
    }

    const { ids, action, patch } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, error: 'Non-empty array of ids is required' });
    }
    if (ids.length > 200) {
      return res.status(400).json({ success: false, error: 'Batch limit is 200 records per transaction' });
    }
    if (action !== 'update' && action !== 'delete') {
      return res.status(400).json({ success: false, error: 'Batch action must be "update" or "delete"' });
    }

    const permKey = TABLE_PERMISSION_MAP[tableName];
    const requiredMethod = action === 'delete' ? 'DELETE' : 'PUT';
    if (!hasModuleActionPermission(req.user, permKey, requiredMethod)) {
      return res.status(403).json({
        success: false,
        error: `Forbidden: Your role (${req.user.role}) lacks "${permKey}" (${requiredMethod}) permission`
      });
    }

    if (tableName === 'profiles' && req.user.role !== 'Super Admin') {
      return res.status(403).json({ success: false, error: 'Forbidden: Only Super Admin can perform batch profile mutations' });
    }

    try {
      const uniqueIds = Array.from(new Set(ids.map((v) => String(v).trim()).filter(Boolean)));
      const scope = req.user.role === 'Partnership' ? await getPartnershipScope(req.user) : null;
      const validCols = await getValidTableColumns(tableName);
      const hasDeletedAt = validCols ? validCols.has('deleted_at') : true;

      let sanitizedPatch = {};
      if (action === 'update') {
        const cleanBody = { ...(patch || {}) };
        delete cleanBody.id;
        delete cleanBody.password_hash;
        delete cleanBody.passwordHash;
        delete cleanBody.totp_secret_encrypted;
        sanitizedPatch = await sanitizeAndMapPayload(tableName, cleanBody);
        if (Object.keys(sanitizedPatch).length === 0) {
          return res.status(400).json({ success: false, error: 'No valid updatable fields in batch patch' });
        }
      }

      const affectedIds = [];
      await withTransaction(async ({ query: txQuery, execute: txExec }) => {
        for (const id of uniqueIds) {
          if (tableName === 'profiles' && action === 'delete' && id === req.user.id) {
            throw Object.assign(new Error('Cannot delete your own active session profile'), { status: 400 });
          }
          const rows = await txQuery(`SELECT * FROM \`${tableName}\` WHERE id = ? LIMIT 1`, [id]);
          const existing = rows?.[0];
          if (!existing) continue;

          if (scope && !isRowVisibleToPartnership(tableName, existing, scope)) {
            throw Object.assign(new Error(`Forbidden: Record ${id} is outside your partnership scope`), { status: 403 });
          }

          if (action === 'delete') {
            if (hasDeletedAt) {
              await txExec(`UPDATE \`${tableName}\` SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?`, [id]);
            } else {
              await txExec(`DELETE FROM \`${tableName}\` WHERE id = ?`, [id]);
            }
          } else {
            const cols = Object.keys(sanitizedPatch);
            const setSql = cols.map((c) => `\`${c}\` = ?`).join(', ');
            await txExec(
              `UPDATE \`${tableName}\` SET ${setSql} WHERE id = ?`,
              [...Object.values(sanitizedPatch), id]
            );
          }
          affectedIds.push(id);
        }
      });

      await writeServerAuditLog({
        userName: req.user.fullName || req.user.email,
        userRole: req.user.role,
        actionType: action === 'delete' ? 'DELETE' : 'UPDATE',
        entityType: tableName,
        description: `Batch ${action} applied to ${affectedIds.length} ${tableName} record(s)`
      });
      broadcastEvent?.({ module, tableName, action: action === 'delete' ? 'BATCH_DELETE' : 'BATCH_UPDATE', count: affectedIds.length, actorId: req.user.id });

      return res.json({
        success: true,
        action,
        count: affectedIds.length,
        affectedIds,
        mysqlPersisted: true
      });
    } catch (err) {
      const status = err?.status || 500;
      console.error('[Batch API Error]', err.message);
      return res.status(status).json({ success: false, error: err.message });
    }
  });
}
